// Cada pantalla se describe una sola vez y de ahí salen tanto la vista como el PDF.
const aEnlace = r => ({tipo: r.tipo, id: r.x.id, nombre: r.x.nombre, nota: r.nota});

function seccionProductos(titulo, lista, pais) {
  // lista: [{x: producto, nota}]
  const grupos = cat.paises
    .filter(p => !pais || p.id === pais)
    .map(p => ({nombre: p.nombre, items: lista.filter(r => r.x.paises.includes(p.id)).map(r => aEnlace({...r, tipo: 'producto'}))}))
    .filter(g => g.items.length);
  const sin = lista.filter(r => !r.x.paises.length);
  if (sin.length && !pais) grupos.push({nombre: 'Sin país asignado', items: sin.map(r => aEnlace({...r, tipo: 'producto'}))});
  const nombrePais = pais && buscarId('pais', pais)?.nombre;
  return {titulo, tipo: 'producto', grupos, vacio: lista.length && nombrePais ? `No hay productos disponibles en ${nombrePais}.` : 'Aún no hay productos registrados.'};
}

// tipo «precaucion» solo da el estilo de aviso.
const precauciones = (titulo, vinetas, vacio) => ({titulo, tipo: 'precaucion', vinetas, vacio});

function paginaFicha(tipo, id, pais) {
  const x = buscarId(tipo, id);
  if (!x) return null;
  const rel = relacionados(tipo, x);
  const enlaces = (titulo, t, vacio) => ({titulo, tipo: t, vacio, enlaces: rel.filter(r => r.tipo === t).sort((a, b) => porNombre(a.x, b.x)).map(r => aEnlace({...r, nota: r.x.descripcion}))});
  const productos = titulo => seccionProductos(titulo, rel.filter(r => r.tipo === 'producto').sort((a, b) => porNombre(a.x, b.x)).map(r => ({x: r.x, nota: r.x.descripcion})), pais);
  const s = [];
  if (tipo === 'ingrediente') s.push(
    {titulo: 'Qué es', texto: x.descripcion || 'Sin descripción.'},
    {titulo: 'Propiedades', vinetas: x.propiedades, vacio: 'Aún no hay propiedades registradas.'},
    precauciones('Precauciones', x.precauciones, 'Aún no hay precauciones registradas. Pregunta a un profesional de la salud.'),
    productos('Productos que lo contienen'),
    enlaces('Temas de bienestar en los que ayuda', 'enfermedad', 'Aún no hay temas relacionados.'));
  if (tipo === 'producto') s.push(
    {titulo: 'Descripción', texto: x.descripcion || 'Sin descripción.'},
    {titulo: 'Beneficios', vinetas: x.beneficios, vacio: 'Aún no hay beneficios registrados.'},
    precauciones('Precauciones de sus ingredientes', x.ingredientes.map(i => buscarId('ingrediente', i)).flatMap(i => i.precauciones.map(p => `${i.nombre}: ${p}`)), 'Aún no hay precauciones registradas. Revisa la etiqueta y pregunta a un profesional de la salud.'),
    enlaces('Ingredientes que contiene', 'ingrediente', 'Aún no hay ingredientes registrados.'),
    enlaces('Temas de bienestar en los que ayuda', 'enfermedad', 'Aún no hay temas relacionados.'),
    {titulo: 'Países donde se encuentra', vinetas: x.paises.map(p => buscarId('pais', p).nombre), vacio: 'Sin país asignado.'});
  if (tipo === 'enfermedad') s.push(
    {titulo: 'Qué es', texto: x.descripcion || 'Sin descripción.'},
    precauciones('Cuándo consultar al médico', x.precauciones, 'Si tienes dudas o los síntomas no mejoran, consulta a un profesional de la salud.'),
    enlaces('Ingredientes que ayudan', 'ingrediente', 'Aún no hay ingredientes relacionados.'),
    productos('Productos recomendados'));
  return {tipo, id, titulo: x.nombre, alias: x.alias || [], secciones: s, filtraPais: tipo !== 'producto' && rel.some(r => r.tipo === 'producto')};
}

function paginaBusqueda(consulta, pais) {
  const res = buscar(consulta);
  const de = t => res.filter(r => r.tipo === t);
  const s = [];
  for (const t of ['ingrediente', 'enfermedad'])
    if (de(t).length) s.push({titulo: TIPOS[t].varios, tipo: t, enlaces: de(t).map(aEnlace)});
  if (de('producto').length) s.push(seccionProductos('Productos', de('producto'), pais));
  return {titulo: `Resultados de «${consulta.trim()}»`, secciones: s, filtraPais: de('producto').length > 0,
    total: res.filter(r => r.tipo !== 'producto' || !pais || r.x.paises.includes(pais)).length};
}
