// Versión sin servidor (GitHub Pages): responde lo mismo que el servidor, pero desde este navegador.
// El catálogo publicado es catalogo.json. Los datos del vendedor y el borrador nunca salen del dispositivo.
const CAJA = {perfil: 'beelab-perfil', borrador: 'beelab-borrador', editor: 'beelab-editor'};
const guardado = k => { try { return JSON.parse(localStorage.getItem(CAJA[k])); } catch { return null; } };
function guardar(k, v) {
  try { if (v == null) localStorage.removeItem(CAJA[k]); else localStorage.setItem(CAJA[k], JSON.stringify(v)); }
  catch { throw new Error('Este navegador no permite guardar datos. Sal del modo privado e intenta de nuevo.'); }
}
const hayBorrador = () => !!guardado('borrador');
const resumen = t => { let h = t.length; for (let i = 0; i < t.length; i++) h = Math.imul(h, 31) + t.charCodeAt(i) | 0; return h; };

async function catalogoLocal(v) {
  const propio = guardado('editor') && guardado('borrador');
  let texto;
  try {
    const r = await fetch('catalogo.json', {cache: 'no-cache'});
    if (!r.ok) throw new Error();
    texto = JSON.stringify(normalizarCatalogo(await r.json()));
  } catch {
    if (!propio) throw new Error('No se pudo abrir el catálogo. Revisa tu conexión e intenta de nuevo.');
  }
  if (propio) {
    const t = JSON.stringify(normalizarCatalogo(propio));
    if (t === texto) guardar('borrador', null); // ya está publicado
    texto = t;
  }
  const version = resumen(texto);
  return String(version) === v ? null : {version, catalogo: JSON.parse(texto)};
}
async function apiLocal(metodo, ruta, datos) {
  const [que, consulta] = ruta.split('?'), p = guardado('perfil');
  switch (`${metodo} ${que}`) {
    case 'GET sesion': return {usuario: p && validarPerfil(p).perfil || null};
    case 'PUT perfil': guardar('perfil', datos); return {usuario: datos};
    case 'DELETE perfil': Object.keys(CAJA).forEach(k => guardar(k, null)); return {};
    case 'GET catalogo': return catalogoLocal(new URLSearchParams(consulta).get('v'));
    case 'PUT catalogo': guardar('borrador', datos.catalogo); return {version: resumen(JSON.stringify(normalizarCatalogo(datos.catalogo)))};
  }
  throw new Error('Esta función necesita el servidor.');
}

// ---------- Pantallas propias ----------
function verBienvenida() {
  vista.innerHTML = `${portada()}<h1>Escribe tus datos</h1><p class="nota">${TIENDA ? 'Tu nombre, teléfono y tienda' : 'Tu nombre y teléfono'} aparecen en cada PDF que compartes. Se guardan solo en este dispositivo.</p>
    <form class="formulario" novalidate>${camposPerfil()}${pieForm('Empezar')}</form>`;
  alEnviar($('form'), async () => { await iniciar((await api('PUT', 'perfil', leerPerfil())).usuario); location.hash = '#/'; enrutar(); });
}
function verDatosLocal() {
  vista.innerHTML = `<h1>Mis datos</h1><p class="nota">Aparecen en cada PDF que compartes.${TIENDA ? ' El código QR lleva a tu tienda.' : ''}</p>
    <div id="tarjeta">${tarjeta(usuario)}</div>
    <form class="formulario" id="f-perfil" novalidate>${camposPerfil(usuario)}${pieForm('Guardar')}</form>
    <section class="respaldo"><h2>Borrar mis datos</h2><p class="nota">Tus datos están solo en este dispositivo. Si usas otro, escríbelos también ahí.</p><button class="boton peligro" id="borrar">Borrar mis datos</button></section>`;
  alEnviar($('#f-perfil'), async () => {
    usuario = (await api('PUT', 'perfil', leerPerfil())).usuario;
    if (TIENDA) $('#tienda').value = usuario.tienda; $('#tarjeta').innerHTML = tarjeta(usuario); avisar('Datos guardados');
  });
  $('#borrar').onclick = async () => {
    if (!confirm(`¿Borrar tus datos de este dispositivo?${hayBorrador() ? ' También se pierden los cambios del catálogo sin publicar.' : ''}`)) return;
    try { await api('DELETE', 'perfil'); } catch (e) { return avisar(e.message); }
    usuario = cat = null; location.hash = '#/'; enrutar(); avisar('Datos borrados');
  };
}
function verPrivacidadLocal() {
  document.title = 'Aviso de privacidad | BeeLab';
  const parte = (t, c) => `<section class="seccion"><h2>${t}</h2><p class="texto">${c}</p></section>`;
  vista.innerHTML = `${volverA('#/', 'Inicio')}<h1>Aviso de privacidad</h1>
    ${parte('Tus datos se quedan en tu dispositivo', `${TIENDA ? 'Tu nombre, teléfono y tienda' : 'Tu nombre y teléfono'} se guardan solo en este navegador. BeeLab no los recibe ni los envía a nadie.`)}
    ${parte('Para qué se usan', `Para ponerlos${TIENDA ? ', junto con un código QR,' : ''} en los PDF que tú decides compartir. Quien recibe un PDF puede ver esos datos.`)}
    ${parte('Cómo borrarlos', 'En «Mis datos» puedes corregirlos o borrarlos cuando quieras. También se borran si eliminas los datos de este sitio en tu navegador.')}
    ${parte('Visitas a la página', 'BeeLab no usa cookies, publicidad ni rastreadores. La página está alojada en GitHub, que puede registrar datos técnicos de cada visita, como la dirección IP. <a href="https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement" target="_blank" rel="noopener">Privacidad de GitHub</a>')}`;
}
const htmlPublicar = () => `<section class="aviso-editor"><h2>${hayBorrador() ? 'Tienes cambios sin publicar' : 'Editor del catálogo'}</h2>
  <p class="nota">${hayBorrador() ? 'Solo se ven en este navegador. Para publicarlos, descarga el archivo y súbelo a tu repositorio de GitHub con el mismo nombre: catalogo.json.' : 'Los cambios que hagas quedan en este navegador hasta que los publiques.'}</p>
  <div class="fila">${hayBorrador() ? '<button class="boton fuerte" id="p-bajar">Descargar catalogo.json</button><button class="boton" id="p-descartar">Descartar cambios</button>' : ''}<button class="boton" id="p-salir">Salir del editor</button></div></section>`;
function activarPublicar() {
  const b = $('#p-bajar'), d = $('#p-descartar');
  const recargar = async hash => { try { await cargarCatalogo(); } catch (e) { avisar(e.message); } location.hash = hash; enrutar(); };
  if (b) b.onclick = () => descargar(new File([JSON.stringify(cat, null, 2) + '\n'], 'catalogo.json', {type: 'application/json'}));
  if (d) d.onclick = () => { if (confirm('¿Descartar los cambios sin publicar? No se puede deshacer.')) { guardar('borrador', null); recargar('#/catalogo'); } };
  $('#p-salir').onclick = () => { guardar('editor', null); recargar('#/'); };
}
