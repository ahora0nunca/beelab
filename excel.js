// Lee y crea libros de Excel (.xlsx) sin bibliotecas: un .xlsx es un ZIP con archivos XML.
const HOJAS = {
  paises: {titulo: 'Países', columnas: {nombre: 'Nombre'}},
  ingredientes: {titulo: 'Ingredientes', columnas: {nombre: 'Nombre', alias: 'Otros nombres', descripcion: 'Descripción', propiedades: 'Propiedades', precauciones: 'Precauciones'}},
  enfermedades: {titulo: 'Temas de bienestar', columnas: {nombre: 'Nombre', alias: 'Otros nombres', descripcion: 'Descripción', ingredientes: 'Ingredientes que ayudan', precauciones: 'Cuándo consultar al médico'}},
  productos: {titulo: 'Productos', columnas: {nombre: 'Nombre', descripcion: 'Descripción', beneficios: 'Beneficios', ingredientes: 'Ingredientes', enfermedades: 'Temas de bienestar', paises: 'Países'}},
};
const RELACIONES = {enfermedades: ['ingredientes'], productos: ['ingredientes', 'enfermedades', 'paises']};
const MAX_LIBRO = 60 * 1024 * 1024;

// ---------- Leer ----------
async function abrirZip(datos) {
  const v = new DataView(datos), b = new Uint8Array(datos), txt = new TextDecoder();
  let fin = b.length - 22;
  while (fin >= 0 && v.getUint32(fin, true) !== 0x06054b50) fin--;
  if (fin < 0) throw new Error('El archivo no es un libro de Excel (.xlsx).');
  const entradas = new Map();
  let total = 0;
  for (let i = v.getUint32(fin + 16, true), n = v.getUint16(fin + 10, true); n--;) {
    const largo = v.getUint16(i + 28, true);
    total += v.getUint32(i + 24, true);
    entradas.set(txt.decode(b.subarray(i + 46, i + 46 + largo)), {metodo: v.getUint16(i + 10, true), tam: v.getUint32(i + 20, true), inicio: v.getUint32(i + 42, true)});
    i += 46 + largo + v.getUint16(i + 30, true) + v.getUint16(i + 32, true);
  }
  if (total > MAX_LIBRO) throw new Error('El libro es demasiado grande.');
  return async nombre => {
    const e = entradas.get(nombre);
    if (!e) return null;
    const d = e.inicio + 30 + v.getUint16(e.inicio + 26, true) + v.getUint16(e.inicio + 28, true), parte = new Blob([b.subarray(d, d + e.tam)]);
    const texto = await (e.metodo ? new Response(parte.stream().pipeThrough(new DecompressionStream('deflate-raw'))) : parte).text();
    return new DOMParser().parseFromString(texto, 'application/xml');
  };
}
const nodos = (x, n) => x ? [...x.getElementsByTagNameNS('*', n)] : [];
const textoXml = x => nodos(x, 't').filter(t => t.parentNode.localName !== 'rPh').map(t => t.textContent).join('');

// Devuelve {título de la hoja: [[celda, …], …]}.
async function leerExcel(archivo) {
  let abrir, libro;
  try { abrir = await abrirZip(await archivo.arrayBuffer()); libro = await abrir('xl/workbook.xml'); }
  catch (e) { throw e instanceof RangeError ? new Error('El archivo está dañado.') : e; }
  if (!libro) throw new Error('El archivo no es un libro de Excel (.xlsx).');
  const destinos = new Map(nodos(await abrir('xl/_rels/workbook.xml.rels'), 'Relationship').map(r => [r.getAttribute('Id'), r.getAttribute('Target')]));
  const comunes = nodos(await abrir('xl/sharedStrings.xml'), 'si').map(textoXml);
  const hojas = {};
  for (const h of nodos(libro, 'sheet')) {
    const id = [...h.attributes].find(a => a.localName === 'id' && a.name !== 'sheetId')?.value, destino = destinos.get(id) || '';
    const x = await abrir(destino.startsWith('/') ? destino.slice(1) : 'xl/' + destino);
    hojas[h.getAttribute('name')] = nodos(x, 'row').map(fila => {
      const celdas = [];
      for (const c of nodos(fila, 'c')) {
        const letras = /^[A-Z]+/.exec(c.getAttribute('r') || '')?.[0];
        const col = letras ? [...letras].reduce((n, l) => n * 26 + l.charCodeAt(0) - 64, 0) - 1 : celdas.length;
        const tipo = c.getAttribute('t'), valor = nodos(c, 'v')[0]?.textContent || '';
        if (col < 100) celdas[col] = (tipo === 's' ? comunes[valor] : tipo === 'inlineStr' ? textoXml(c) : tipo === 'e' ? '' : valor) || '';
      }
      return Array.from(celdas, c => (c || '').trim());
    });
  }
  return hojas;
}

// Suma las hojas a una copia del catálogo: actualiza por nombre, agrega lo nuevo y no borra nada.
function mezclarExcel(base, hojas) {
  const c = structuredClone(base), r = {nuevos: 0, actualizados: 0, creados: [], sinPais: []};
  // Las precauciones son frases que pueden llevar punto y coma: solo se separan por renglón.
  const partes = (t, k) => [...new Set(String(t || '').split(k === 'precauciones' ? /\n/ : /[;\n]/).map(s => s.trim()).filter(Boolean))];
  const buscarNombre = (lista, n) => c[lista].find(x => sinAcentos(x.nombre) === sinAcentos(n)) || c[lista].find(x => (x.alias || []).some(a => sinAcentos(a) === sinAcentos(n)));
  const crear = (lista, nombre) => {
    const raiz = sinAcentos(nombre).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'x';
    let id = raiz;
    for (let n = 2; c[lista].some(x => x.id === id); n++) id = `${raiz}-${n}`;
    const x = {id, nombre};
    for (const k of Object.keys(HOJAS[lista].columnas)) if (k !== 'nombre') x[k] = k === 'descripcion' ? '' : [];
    c[lista].push(x);
    return x;
  };
  const porTitulo = new Map(Object.entries(hojas).map(([t, f]) => [sinAcentos(t), f])), pendientes = [], tocados = new Set();
  let reconocidas = 0;
  // Primero todas las fichas y después sus relaciones, para que el orden de las hojas no importe.
  for (const [lista, {titulo, columnas}] of Object.entries(HOJAS)) {
    const filas = porTitulo.get(sinAcentos(titulo));
    if (!filas) continue;
    const i0 = filas.findIndex(f => f.some(x => sinAcentos(x) === 'nombre'));
    if (i0 < 0) { if (filas.some(f => f.some(Boolean))) throw new Error(`En la hoja «${titulo}» falta la columna «Nombre».`); continue; }
    reconocidas++;
    const cabeza = filas[i0].map(sinAcentos), pos = {};
    for (const [k, t] of Object.entries(columnas)) { const p = cabeza.indexOf(sinAcentos(t)); if (p >= 0) pos[k] = p; }
    for (const f of filas.slice(i0 + 1)) {
      const nombre = (f[pos.nombre] || '').slice(0, 120);
      if (!nombre) continue;
      let x = c[lista].find(o => sinAcentos(o.nombre) === sinAcentos(nombre));
      if (!tocados.has(x)) r[x ? 'actualizados' : 'nuevos']++;
      x ||= crear(lista, nombre);
      tocados.add(x);
      for (const [k, p] of Object.entries(pos)) {
        if (k === 'nombre') continue;
        if ((RELACIONES[lista] || []).includes(k)) pendientes.push([x, k, partes(f[p])]);
        else x[k] = k === 'descripcion' ? f[p] || '' : partes(f[p], k);
      }
    }
  }
  if (!reconocidas) throw new Error(`No encontré hojas con los nombres esperados: ${Object.values(HOJAS).map(h => h.titulo).join(', ')}.`);
  for (const [x, k, nombres] of pendientes) x[k] = [...new Set(nombres.map(n => (buscarNombre(k, n) || (r.creados.push(n), crear(k, n))).id))];
  r.sinPais = c.productos.filter(p => tocados.has(p) && !p.paises.length).map(p => p.nombre);
  return {catalogo: c, resumen: r};
}

// ---------- Crear ----------
function crc32(b) {
  let c = ~0;
  for (const x of b) { c ^= x; for (let k = 8; k--;) c = c >>> 1 ^ (c & 1 ? 0xedb88320 : 0); }
  return ~c >>> 0;
}
function crearZip(archivos) {
  const cod = new TextEncoder(), partes = [], central = [];
  let pos = 0;
  for (const [nombre, texto] of archivos) {
    const n = cod.encode(nombre), d = cod.encode(texto), crc = crc32(d);
    const cab = (firma, extra) => {
      const v = new DataView(new ArrayBuffer(extra ? 46 : 30)); let o = 0;
      const p2 = x => { v.setUint16(o, x, true); o += 2; }, p4 = x => { v.setUint32(o, x, true); o += 4; };
      p4(firma); if (extra) p2(20); p2(20); p2(0x800); p2(0); p2(0); p2(0x21); p4(crc); p4(d.length); p4(d.length); p2(n.length); p2(0);
      if (extra) { p2(0); p2(0); p2(0); p4(0); p4(pos); }
      return v.buffer;
    };
    central.push(cab(0x02014b50, true), n);
    partes.push(cab(0x04034b50, false), n, d);
    pos += 30 + n.length + d.length;
  }
  const tam = central.reduce((s, x) => s + x.byteLength, 0), v = new DataView(new ArrayBuffer(22));
  v.setUint32(0, 0x06054b50, true); v.setUint16(8, archivos.length, true); v.setUint16(10, archivos.length, true);
  v.setUint32(12, tam, true); v.setUint32(16, pos, true);
  return [...partes, ...central, v.buffer];
}
function crearExcel(c) {
  const x = s => String(s).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '').replace(/[&<>"]/g, t => `&#${t.charCodeAt(0)};`);
  const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', P = 'http://schemas.openxmlformats.org/', T = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
  const listas = ['productos', 'ingredientes', 'enfermedades', 'paises'];
  const celda = (t, s) => `<c t="inlineStr" s="${s}"><is><t xml:space="preserve">${x(t)}</t></is></c>`;
  const hoja = lista => {
    const ks = Object.keys(HOJAS[lista].columnas);
    const valor = (o, k) => (RELACIONES[lista] || []).includes(k) ? o[k].map(id => c[k].find(y => y.id === id)?.nombre).filter(Boolean).join('; ') : Array.isArray(o[k]) ? o[k].join(k === 'precauciones' ? '\n' : '; ') : o[k] || '';
    return `${XML}<worksheet xmlns="${P}spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="1" width="28" customWidth="1"/><col min="2" max="${Math.max(2, ks.length)}" width="42" customWidth="1"/></cols><sheetData><row>${ks.map(k => celda(HOJAS[lista].columnas[k], 1)).join('')}</row>${c[lista].map(o => `<row>${ks.map(k => celda(valor(o, k), 2)).join('')}</row>`).join('')}</sheetData></worksheet>`;
  };
  return crearZip([
    ['[Content_Types].xml', `${XML}<Types xmlns="${P}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${T}sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${T}styles+xml"/>${listas.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${T}worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', `${XML}<Relationships xmlns="${P}package/2006/relationships"><Relationship Id="rId1" Type="${P}officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${XML}<workbook xmlns="${P}spreadsheetml/2006/main" xmlns:r="${P}officeDocument/2006/relationships"><sheets>${listas.map((l, i) => `<sheet name="${HOJAS[l].titulo}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${XML}<Relationships xmlns="${P}package/2006/relationships">${listas.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${P}officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId9" Type="${P}officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', `${XML}<styleSheet xmlns="${P}spreadsheetml/2006/main"><fonts count="2"><font><sz val="12"/><name val="Calibri"/></font><font><b/><sz val="12"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf xfId="0"/><xf fontId="1" applyFont="1" xfId="0"/><xf applyAlignment="1" xfId="0"><alignment vertical="top" wrapText="1"/></xf></cellXfs></styleSheet>`],
    ...listas.map((l, i) => [`xl/worksheets/sheet${i + 1}.xml`, hoja(l)]),
  ]);
}
