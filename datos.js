// Conexión con el servidor, catálogo en memoria y búsqueda.
const sinAcentos = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const porNombre = (a, b) => a.nombre.localeCompare(b.nombre, 'es');

// Sin servidor (GitHub Pages) las mismas peticiones las responde local.js.
const LOCAL = document.documentElement.hasAttribute('data-local');
let cat = null, catVersion = 0, usuario = null;

async function api(metodo, ruta, datos) {
  if (LOCAL) return apiLocal(metodo, ruta, datos);
  let r;
  try {
    r = await fetch('/api/' + ruta, {method: metodo, headers: metodo === 'GET' ? {} : {'Content-Type': 'application/json'}, body: metodo === 'GET' ? undefined : JSON.stringify(datos || {})});
  } catch { throw new Error('No hay conexión con el servidor. Intenta de nuevo.'); }
  if (r.status === 204) return null;
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || 'El servidor no pudo completar la operación.'), {estado: r.status, campo: j.campo});
  return j;
}
// Trae el catálogo si cambió. Devuelve true cuando hay una versión nueva.
async function cargarCatalogo() {
  const r = await api('GET', 'catalogo?v=' + (cat ? catVersion : 0));
  if (!r) return false;
  cat = normalizarCatalogo(r.catalogo); catVersion = r.version;
  return true;
}
// Aplica un cambio y lo guarda en el servidor; si falla, deja el catálogo como estaba.
async function cambiarCatalogo(cambio) {
  const previo = structuredClone(cat);
  try {
    cambio();
    catVersion = (await api('PUT', 'catalogo', {version: catVersion, catalogo: cat})).version;
  } catch (e) {
    cat = previo;
    if (e.estado === 409) await cargarCatalogo();
    throw e;
  }
}

const buscarId = (tipo, id) => cat[TIPOS[tipo].lista].find(x => x.id === id);

function nuevoId(tipo, nombre) {
  const base = sinAcentos(nombre).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'x';
  let id = base, n = 2;
  while (buscarId(tipo, id)) id = `${base}-${n++}`;
  return id;
}

function eliminar(tipo, id) {
  const {lista} = TIPOS[tipo];
  cat[lista] = cat[lista].filter(x => x.id !== id);
  for (const x of [...cat.productos, ...cat.enfermedades])
    if (Array.isArray(x[lista])) x[lista] = x[lista].filter(i => i !== id);
}

// Relaciones directas de una ficha, con el motivo que se muestra en los resultados.
function relacionados(tipo, x) {
  const r = [], add = (t, o, nota) => r.push({tipo: t, x: o, nota});
  const de = (t, ids, nota) => ids.forEach(i => { const o = buscarId(t, i); if (o) add(t, o, nota); });
  if (tipo === 'ingrediente') {
    cat.productos.filter(p => p.ingredientes.includes(x.id)).forEach(p => add('producto', p, `Contiene ${x.nombre}`));
    cat.enfermedades.filter(e => e.ingredientes.includes(x.id)).forEach(e => add('enfermedad', e, `Ingrediente que ayuda: ${x.nombre}`));
  } else if (tipo === 'producto') {
    de('ingrediente', x.ingredientes, `Presente en ${x.nombre}`);
    de('enfermedad', x.enfermedades, `Producto recomendado: ${x.nombre}`);
  } else {
    de('ingrediente', x.ingredientes, `Ayuda en: ${x.nombre}`);
    cat.productos.filter(p => p.enfermedades.includes(x.id)).forEach(p => add('producto', p, `Recomendado para: ${x.nombre}`));
  }
  return r;
}

// Busca por nombre y sinónimos, luego por relaciones y al final dentro de los textos.
function buscar(consulta) {
  const palabras = sinAcentos(consulta).split(/\s+/).filter(Boolean);
  const hallados = new Map();
  if (!palabras.length) return [];
  const tiene = txt => { const t = sinAcentos(txt); return palabras.every(p => p.length < 4 ? (' ' + t.replace(/[^a-z0-9]+/g, ' ')).includes(' ' + p) : t.includes(p)); };
  const add = (tipo, x, nota, orden) => {
    const k = tipo + '/' + x.id;
    if (!hallados.has(k)) hallados.set(k, {tipo, x, nota, orden});
  };
  const tipos = ['ingrediente', 'producto', 'enfermedad'], directos = [];
  for (const t of tipos) for (const x of cat[TIPOS[t].lista]) {
    const alias = (x.alias || []).find(tiene);
    if (tiene(x.nombre) || alias) {
      const empieza = sinAcentos(x.nombre).startsWith(palabras[0]);
      add(t, x, tiene(x.nombre) ? x.descripcion : `También: ${alias}`, empieza ? 0 : 1);
      directos.push([t, x]);
    }
  }
  for (const [t, x] of directos) for (const r of relacionados(t, x)) add(r.tipo, r.x, r.nota, 2);
  for (const t of tipos) for (const x of cat[TIPOS[t].lista])
    if (tiene([x.nombre, x.descripcion, ...(x.propiedades || []), ...(x.beneficios || [])].join(' '))) add(t, x, x.descripcion, 3);
  return [...hallados.values()].sort((a, b) => a.orden - b.orden || porNombre(a.x, b.x));
}

function distancia(a, b) {
  let f = [...Array(b.length + 1).keys()];
  for (let i = 1; i <= a.length; i++) {
    const g = [i];
    for (let j = 1; j <= b.length; j++) g[j] = Math.min(f[j] + 1, g[j - 1] + 1, f[j - 1] + (a[i - 1] !== b[j - 1]));
    f = g;
  }
  return f[b.length];
}
function sugerencia(consulta) {
  const q = sinAcentos(consulta);
  if (q.length < 4) return null;
  let mejor = null, d = 3;
  for (const t of ['ingrediente', 'producto', 'enfermedad']) for (const x of cat[TIPOS[t].lista])
    for (const n of [x.nombre, ...(x.alias || [])]) {
      const k = distancia(q, sinAcentos(n));
      if (k < d) { d = k; mejor = n; }
    }
  return mejor;
}

const urlCorta = u => u.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
