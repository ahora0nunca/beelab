// Reglas compartidas por el servidor y el navegador.
const TIPOS = {
  ingrediente: {lista: 'ingredientes', uno: 'Ingrediente', varios: 'Ingredientes'},
  producto: {lista: 'productos', uno: 'Producto', varios: 'Productos'},
  enfermedad: {lista: 'enfermedades', uno: 'Tema de bienestar', varios: 'Temas de bienestar'},
  pais: {lista: 'paises', uno: 'País', varios: 'Países'},
};

// Comprueba y limpia un catálogo, venga del archivo, del navegador o de una importación.
function normalizarCatalogo(c) {
  if (!c || typeof c !== 'object') throw new Error('El archivo no contiene un catálogo.');
  const textos = v => Array.isArray(v) ? v.map(String).filter(Boolean) : [];
  const sal = {nombre: String(c.nombre || 'BeeLab'), version: Number(c.version) || 1};
  for (const {lista} of Object.values(TIPOS)) {
    if (!Array.isArray(c[lista])) throw new Error(`Falta la lista «${lista}» en el archivo.`);
    const vistos = new Set();
    sal[lista] = c[lista].map(x => {
      if (!x || !x.id || !x.nombre) throw new Error(`Hay un elemento sin nombre en «${lista}».`);
      const id = String(x.id);
      if (vistos.has(id)) throw new Error(`El identificador «${id}» está repetido en «${lista}».`);
      vistos.add(id);
      const o = {id, nombre: String(x.nombre)};
      if (lista !== 'paises') o.descripcion = String(x.descripcion || '');
      if (lista === 'ingredientes' || lista === 'enfermedades') { o.alias = textos(x.alias); o.precauciones = textos(x.precauciones); }
      if (lista === 'ingredientes') o.propiedades = textos(x.propiedades);
      if (lista === 'enfermedades') o.ingredientes = textos(x.ingredientes);
      if (lista === 'productos') for (const k of ['beneficios', 'ingredientes', 'enfermedades', 'paises']) o[k] = textos(x[k]);
      return o;
    });
  }
  const existe = k => { const s = new Set(sal[k].map(x => x.id)); return id => s.has(id); };
  const ing = existe('ingredientes'), enf = existe('enfermedades'), pa = existe('paises');
  sal.enfermedades.forEach(e => e.ingredientes = e.ingredientes.filter(ing));
  sal.productos.forEach(p => {
    p.ingredientes = p.ingredientes.filter(ing);
    p.enfermedades = p.enfermedades.filter(enf);
    p.paises = p.paises.filter(pa);
  });
  return sal;
}

// Con false no se pide ni se muestra la tienda virtual (ni su código QR). Ponlo en true para recuperarla.
const TIENDA = false;

// Acepta direcciones con o sin https:// y devuelve null si no son válidas.
function urlTienda(s) {
  try {
    s = s.trim();
    const u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : 'https://' + s);
    return /^https?:$/.test(u.protocol) && u.hostname.includes('.') ? u.href : null;
  } catch { return null; }
}

// Devuelve {perfil} o {campo, error}.
function validarPerfil(d) {
  const nombre = String(d.nombre || '').trim().slice(0, 80), telefono = String(d.telefono || '').trim().slice(0, 30);
  const tienda = urlTienda(String(d.tienda || '').slice(0, 400));
  if (!nombre) return {campo: 'nombre', error: 'Escribe tu nombre.'};
  if (telefono.replace(/\D/g, '').length < 7) return {campo: 'telefono', error: 'Escribe un teléfono con al menos 7 dígitos.'};
  if (!tienda && (TIENDA || d.tienda)) return {campo: 'tienda', error: 'Escribe una dirección web válida, como www.mitienda.com.'};
  return {perfil: {nombre, telefono, tienda: tienda || ''}};
}
const CLAVE_MIN = 8;

if (typeof module !== 'undefined') module.exports = {normalizarCatalogo, validarPerfil, CLAVE_MIN};
