const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const vista = $('#vista'), dialogo = $('#dialogo');
let paisActivo = '', reloj;
const esAdmin = () => LOCAL ? !!usuario && !!guardado('editor') : usuario?.rol === 'admin';

function avisar(t) { $('#aviso').textContent = t; clearTimeout(reloj); reloj = setTimeout(() => $('#aviso').textContent = '', 4000); }
function descargar(archivo) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(archivo); a.download = archivo.name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
const trazo = d => `<svg class="icono" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const ICONOS = {
  ingrediente: trazo('<path d="M5 19C4 10 9 4 20 4c0 11-6 16-15 15zM5 19c3-5 6-8 10-10"/>'),
  enfermedad: trazo('<path d="M12 20S4 15 4 9.5A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8 2.5C20 15 12 20 12 20z"/>'),
  producto: trazo('<path d="M8 3h8v4H8zM7 7h10a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1zM6 12h12M6 17h12"/>'),
  volver: trazo('<path d="M15 5l-7 7 7 7"/>')
};
const TIPOS_FICHA = ['ingrediente', 'enfermedad', 'producto'];
const ruta = (tipo, id) => `#/${tipo}/${encodeURIComponent(id)}`;
// ---------- Consulta ----------
const htmlEnlaces = (lista, tipo) => `<ul class="enlaces ${tipo}">${lista.map(e =>
  `<li><a href="${ruta(e.tipo, e.id)}"><span>${esc(e.nombre)}</span>${e.nota ? `<small>${esc(e.nota)}</small>` : ''}</a></li>`).join('')}</ul>`;

function htmlSeccion(s) {
  const lista = s.vinetas || s.enlaces || s.grupos;
  let c;
  if (s.texto) c = `<p class="texto">${esc(s.texto)}</p>`;
  else if (!lista.length) c = `<p class="nota">${esc(s.vacio)}</p>`;
  else if (s.vinetas) c = `<ul class="vinetas">${s.vinetas.map(v => `<li>${esc(v)}</li>`).join('')}</ul>`;
  else if (s.enlaces) c = htmlEnlaces(s.enlaces, s.tipo);
  else c = `<div class="paises">${s.grupos.map(g => `<div class="pais"><h3>${esc(g.nombre)}</h3>${htmlEnlaces(g.items, 'producto')}</div>`).join('')}</div>`;
  return `<section class="seccion${s.tipo ? ' ' + s.tipo : ''}"><h2>${esc(s.titulo)}</h2>${c}</section>`;
}
const htmlFiltro = () => `<fieldset class="filtro"><legend>Mostrar productos de</legend><div class="fila">${
  [{id: '', nombre: 'Todos los países'}, ...cat.paises].map(p =>
    `<label class="chip"><input type="radio" name="pais" value="${esc(p.id)}" ${p.id === paisActivo ? 'checked' : ''}><span>${esc(p.nombre)}</span></label>`).join('')}</div></fieldset>`;

// Dibuja y vuelve a dibujar al cambiar de país; el PDF usa la misma página.
function mostrarPagina(caja, crear, cabeza) {
  const dibujar = () => {
    const p = crear();
    caja.innerHTML = cabeza(p) + (p.filtraPais ? htmlFiltro() : '') + p.secciones.map(htmlSeccion).join('');
    const b = $('[data-compartir]', caja);
    if (b) b.onclick = () => compartir(crear());
    $$('[name=pais]', caja).forEach(r => r.onchange = () => {
      paisActivo = r.value; dibujar();
      $('[name=pais]:checked', caja).focus();
    });
  };
  dibujar();
}
const BOTON = '<button class="boton fuerte" data-compartir>Compartir en PDF</button>';

// Cada día se destaca un ingrediente distinto, el mismo para todos.
function delDia() {
  const lista = cat.ingredientes.filter(x => x.descripcion), hoy = new Date();
  return lista[Math.floor(Date.UTC(hoy.getFullYear(), hoy.getMonth(), hoy.getDate()) / 864e5) % lista.length];
}
function htmlPortada() {
  const accesos = TIPOS_FICHA.map(k => {
    const n = cat[TIPOS[k].lista].length;
    return `<a class="acceso ${k}" href="#/lista/${k}"><span class="sello">${ICONOS[k]}</span><span><strong>${TIPOS[k].varios}</strong><small>${n} ${n === 1 ? 'ficha' : 'fichas'}</small></span></a>`;
  }).join('');
  const x = delDia(), enlace = (tipo, o) => ({tipo, id: o.id, nombre: o.nombre});
  const temas = [...cat.enfermedades].sort(porNombre).slice(0, 6);
  // Destacados: los ingredientes con más fichas relacionadas.
  const destacados = cat.ingredientes.map(i => ({i, n: relacionados('ingrediente', i).length})).sort((p, q) => q.n - p.n || porNombre(p.i, q.i)).slice(0, 6).map(d => d.i);
  const paises = cat.paises.map(p => ({p, n: cat.productos.filter(o => o.paises.includes(p.id)).length})).filter(r => r.n);
  const bloque = (tipo, titulo, lista) => lista.length ? `<section class="${tipo}"><h2>${titulo}</h2>${htmlEnlaces(lista.map(o => enlace(tipo, o)), tipo)}<a class="todos" href="#/lista/${tipo}">Ver todos</a></section>` : '';
  return `<nav class="accesos" aria-label="Explorar">${accesos}</nav>
    ${x ? `<a class="del-dia" href="${ruta('ingrediente', x.id)}"><span class="nota">Tu aprendizaje de hoy</span><strong>${esc(x.nombre)}</strong><span>${esc(x.descripcion)}</span><span class="ir">Ver la ficha</span></a>` : ''}
    <div class="descubre">${bloque('enfermedad', 'Temas de bienestar', temas)}${bloque('ingrediente', 'Ingredientes destacados', destacados)}</div>
    ${paises.length ? `<section class="seccion producto"><h2>Productos por país</h2><div class="fila">${paises.map(({p, n}) => `<a class="boton" href="#/lista/producto?pais=${encodeURIComponent(p.id)}">${esc(p.nombre)} (${n})</a>`).join('')}</div></section>` : ''}
    <section class="como"><h2>Cómo funciona</h2><ol><li><strong>Busca</strong>Escribe un ingrediente, un producto o lo que quieres mejorar.</li><li><strong>Revisa</strong>Lee para qué se usa, sus precauciones y los productos de cada país.</li><li><strong>Comparte</strong>Envía la ficha en PDF con tu nombre y tu teléfono.</li></ol></section>`;
}
function verLista(tipo, pais) {
  if (!TIPOS_FICHA.includes(tipo)) return verNoExiste();
  if (pais && buscarId('pais', pais)) paisActivo = pais;
  document.title = `${TIPOS[tipo].varios} | BeeLab`;
  vista.innerHTML = `${volverA('#/', 'Inicio')}<div class="titulo ${tipo}"><span class="sello">${ICONOS[tipo]}</span><h1>${TIPOS[tipo].varios}</h1></div><div id="lista"></div>`;
  const caja = $('#lista'), filtra = tipo === 'producto';
  const dibujar = () => {
    const letras = new Map();
    for (const x of cat[TIPOS[tipo].lista].filter(x => !filtra || !paisActivo || x.paises.includes(paisActivo)).sort(porNombre)) {
      const l = sinAcentos(x.nombre)[0].toUpperCase();
      letras.set(l, [...(letras.get(l) || []), {tipo, id: x.id, nombre: x.nombre, nota: x.descripcion}]);
    }
    const grupos = [...letras];
    caja.innerHTML = (filtra ? htmlFiltro() : '') + (grupos.length > 5 ? `<nav class="letras" aria-label="Ir a la letra">${grupos.map(([l]) => `<button type="button" data-letra="${esc(l)}">${esc(l)}</button>`).join('')}</nav>` : '')
      + (grupos.map(([l, v]) => `<section class="letra" data-grupo="${esc(l)}" tabindex="-1"><h2>${esc(l)}</h2>${htmlEnlaces(v, tipo)}</section>`).join('') || '<p class="nota seccion">No hay fichas para mostrar.</p>');
    $$('[data-letra]', caja).forEach((b, i) => b.onclick = () => { const g = $$('[data-grupo]', caja)[i]; g.scrollIntoView(); g.focus({preventScroll: true}); });
    $$('[name=pais]', caja).forEach(r => r.onchange = () => { paisActivo = r.value; dibujar(); $('[name=pais]:checked', caja).focus(); });
  };
  dibujar();
}
const volverA = (href, texto) => `<a class="volver" href="${href}">${ICONOS.volver}${texto}</a>`;

function verInicio(q) {
  vista.innerHTML = `<div class="inicio"><div class="saludo"><p class="lema">Aprende y comparte.</p><h1>¿Qué quieres descubrir hoy?</h1></div>
    <div class="buscador" role="search"><label for="q">Busca un ingrediente, un producto o un tema de bienestar</label>
    <input id="q" type="search" autocomplete="off" placeholder="Por ejemplo: jengibre" value="${esc(q)}"></div>${$('#marca svg').outerHTML}</div>
    <div id="res"></div>`;
  const campo = $('#q'), res = $('#res');
  const pintar = () => {
    const t = campo.value;
    $('.inicio').classList.toggle('buscando', !!t.trim());
    if (!t.trim()) {
      res.innerHTML = htmlPortada();
      return;
    }
    if (!paginaBusqueda(t, '').total) {
      const s = sugerencia(t);
      res.innerHTML = `<div class="resultados"><p>Todavía no hay nada sobre «${esc(t.trim())}». Prueba con otra palabra.</p>${s ? `<p>¿Buscabas <a href="#/?q=${encodeURIComponent(s)}">${esc(s)}</a>?</p>` : ''}</div>`;
      return;
    }
    res.innerHTML = '<div class="resultados"></div>';
    mostrarPagina(res.firstChild, () => paginaBusqueda(t, paisActivo), p => `<div class="cabeza"><p role="status">${p.total} ${p.total === 1 ? 'resultado' : 'resultados'}</p>${BOTON}</div>`);
  };
  campo.oninput = () => {
    history.replaceState(null, '', campo.value.trim() ? '#/?q=' + encodeURIComponent(campo.value) : '#/');
    pintar();
  };
  pintar();
  if (matchMedia('(hover:hover)').matches) { campo.focus(); campo.setSelectionRange(campo.value.length, campo.value.length); }
}

function verFicha(tipo, id) {
  if (!buscarId(tipo, id)) return verNoExiste();
  document.title = `${buscarId(tipo, id).nombre} | BeeLab`;
  vista.innerHTML = '<article></article>';
  mostrarPagina(vista.firstChild, () => paginaFicha(tipo, id, paisActivo), p => `${volverA('#/lista/' + tipo, TIPOS[tipo].varios)}<div class="cabeza ficha ${tipo}"><div><p class="tipo">${ICONOS[tipo]}${TIPOS[tipo].uno}</p><h1>${esc(p.titulo)}</h1>${p.alias.length ? `<p class="nota">También: ${esc(p.alias.join(', '))}</p>` : ''}</div>${BOTON}</div>`);
}
function verNoExiste() { vista.innerHTML = '<h1>Esta ficha no existe</h1><p class="seccion"><a href="#/">Volver al buscador</a></p>'; }

// ---------- Compartir ----------
const tarjeta = p => `<div class="tarjeta">${TIENDA ? svgQR(p.tienda) : ''}<div><strong>${esc(p.nombre)}</strong><br>${esc(p.telefono)}${TIENDA ? `<br><a href="${esc(p.tienda)}" target="_blank" rel="noopener">${esc(urlCorta(p.tienda))}</a>` : ''}</div></div>`;

function compartir(pagina) {
  let archivo;
  try { archivo = crearPDF(pagina, usuario); }
  catch (e) { console.error(e); return avisar('No se pudo crear el PDF.'); }
  const puede = !!navigator.canShare?.({files: [archivo]});
  dialogo.innerHTML = `<h2 id="dlg-titulo">${esc(pagina.titulo)}</h2><p class="nota">Comparte este descubrimiento. El PDF lleva esta información y tus datos:</p>${tarjeta(usuario)}
    <div class="fila">${puede ? '<button class="boton fuerte" id="c-enviar">Compartir</button>' : ''}
    <button class="boton ${puede ? '' : 'fuerte'}" id="c-bajar">Descargar PDF</button><button class="boton" id="c-cerrar">Cerrar</button></div>`;
  if (puede) $('#c-enviar').onclick = async () => {
    try { await navigator.share({files: [archivo], title: pagina.titulo}); dialogo.close(); }
    catch (e) { if (e.name !== 'AbortError') avisar('No se pudo compartir. Descarga el PDF y envíalo.'); }
  };
  $('#c-bajar').onclick = () => { descargar(archivo); dialogo.close(); avisar('PDF descargado'); };
  $('#c-cerrar').onclick = () => dialogo.close();
  dialogo.showModal();
}

// ---------- Formularios ----------
function mostrarError(id, texto, form) {
  const campo = id && $('#' + id), e = $('.error', form || campo?.closest('form') || vista);
  e.textContent = texto; e.hidden = false;
  if (campo) campo.focus();
}
// Envía un formulario una sola vez y muestra el error junto a él.
function alEnviar(form, accion) {
  form.onsubmit = async ev => {
    ev.preventDefault();
    const boton = $('.fuerte', form);
    if (boton.disabled) return;
    $('.error', form).hidden = true; boton.disabled = true;
    try { await accion(); }
    catch (e) { if (!sesionVencida(e)) mostrarError(e.campo && $('#' + e.campo) ? e.campo : '', e.message, form); }
    finally { boton.disabled = false; }
  };
}
function sesionVencida(e) {
  if (e.estado !== 401 || !usuario) return false;
  usuario = cat = null; enrutar(); avisar('Tu sesión terminó. Entra de nuevo.');
  return true;
}
const entrada = (id, titulo, tipo, valor = '', extra = '', nota = '') =>
  `<div class="campo"><label for="${id}">${titulo}</label>${nota ? `<p class="nota">${nota}</p>` : ''}<input id="${id}" type="${tipo}" value="${esc(valor)}" ${extra}></div>`;
const pieForm = texto => `<p class="error" role="alert" hidden></p><div class="fila"><button class="boton fuerte">${texto}</button></div>`;
const camposPerfil = (p = {}) => entrada('nombre', 'Nombre', 'text', p.nombre, 'autocomplete="name" maxlength="80"')
  + entrada('telefono', 'Teléfono', 'tel', p.telefono, 'autocomplete="tel" maxlength="30"')
  + (TIENDA ? entrada('tienda', 'Dirección de tu tienda virtual', 'url', p.tienda, 'inputmode="url" maxlength="400" placeholder="www.mitienda.com"') : '');
function leerPerfil() {
  const v = validarPerfil({nombre: $('#nombre').value, telefono: $('#telefono').value, tienda: TIENDA ? $('#tienda').value : usuario?.tienda});
  if (v.error) throw Object.assign(new Error(v.error), {campo: v.campo});
  return v.perfil;
}
const MIN = `Al menos ${CLAVE_MIN} caracteres.`;

// ---------- Acceso ----------
const portada = () => `<div class="portada">${$('#marca svg').outerHTML}<div><p class="portada-nombre">BeeLab</p><p>Conocimiento que cobra vida.</p></div></div>`;
async function iniciar(u) { await cargarCatalogo(); usuario = u; }

function verEntrar() {
  vista.innerHTML = `${portada()}<h1>Entrar</h1><form class="formulario" novalidate>
    ${entrada('correo', 'Correo', 'email', '', 'autocomplete="username"')}${entrada('clave', 'Contraseña', 'password', '', 'autocomplete="current-password"')}${pieForm('Entrar')}</form>
    <p class="nota seccion">Para crear una cuenta, abre el enlace de invitación que te envió el administrador. Si olvidaste tu contraseña, pídele una nueva.</p>`;
  alEnviar($('form'), async () => {
    const r = await api('POST', 'entrar', {correo: $('#correo').value, clave: $('#clave').value});
    await iniciar(r.usuario); enrutar();
  });
}
function verRegistro(codigo) {
  vista.innerHTML = `${portada()}<h1>Crea tu cuenta</h1><p class="nota">${TIENDA ? 'Tu nombre, teléfono y tienda' : 'Tu nombre y teléfono'} aparecen en cada PDF que compartes.</p><form class="formulario" novalidate>
    ${camposPerfil()}${entrada('correo', 'Correo', 'email', '', 'autocomplete="username" maxlength="200"', 'Lo usarás para entrar.')}${entrada('clave', 'Contraseña', 'password', '', 'autocomplete="new-password"', MIN)}${`<p class="nota">Antes de crear tu cuenta, lee el <a href="#/privacidad" target="_blank">aviso de privacidad</a>.</p>` + pieForm('Crear cuenta')}</form>
    <p class="seccion"><a href="#/">Ya tengo cuenta</a></p>`;
  alEnviar($('form'), async () => {
    const r = await api('POST', 'registro', {...leerPerfil(), correo: $('#correo').value, clave: $('#clave').value, codigo});
    await iniciar(r.usuario); location.hash = '#/';
  });
}

// ---------- Mis datos ----------
function verDatos() {
  vista.innerHTML = `<h1>Mis datos</h1><p class="nota">Aparecen en cada PDF que compartes.${TIENDA ? ' El código QR lleva a tu tienda.' : ''}</p>
    <div id="tarjeta">${tarjeta(usuario)}</div>
    <form class="formulario" id="f-perfil" novalidate>${camposPerfil(usuario)}${pieForm('Guardar')}</form>
    <section class="respaldo"><h2>Cambiar contraseña</h2><form class="formulario" id="f-clave" novalidate>
    <input type="text" autocomplete="username" value="${esc(usuario.correo)}" hidden>
    ${entrada('actual', 'Contraseña actual', 'password', '', 'autocomplete="current-password"')}${entrada('nueva', 'Contraseña nueva', 'password', '', 'autocomplete="new-password"', MIN)}${pieForm('Cambiar contraseña')}</form></section>
    <section class="respaldo"><p class="nota">Entraste como ${esc(usuario.correo)}.</p><button class="boton" id="salir">Cerrar sesión</button></section>
    ${esAdmin() ? '' : '<section class="respaldo"><h2>Eliminar mi cuenta</h2><p class="nota">Se borran tu nombre, teléfono, correo, contraseña y los demás datos de tu cuenta. Los PDF que ya compartiste no cambian.</p><button class="boton peligro" id="borrar">Eliminar mi cuenta</button></section>'}`;
  if (!esAdmin()) $('#borrar').onclick = () => {
    dialogo.innerHTML = `<h2 id="dlg-titulo">¿Eliminar tu cuenta?</h2><p class="nota">No se puede deshacer. Para confirmar, escribe tu contraseña.</p>
      <form class="formulario" novalidate>${entrada('borrar-clave', 'Contraseña', 'password', '', 'autocomplete="current-password"')}<p class="error" role="alert" hidden></p>
      <div class="fila"><button class="boton peligro fuerte">Eliminar cuenta</button><button type="button" class="boton" id="b-no">Cancelar</button></div></form>`;
    $('#b-no').onclick = () => dialogo.close();
    alEnviar($('form', dialogo), async () => {
      await api('DELETE', 'perfil', {clave: $('#borrar-clave').value});
      usuario = cat = null; location.hash = '#/'; enrutar(); avisar('Tu cuenta se eliminó');
    });
    dialogo.showModal();
  };
  alEnviar($('#f-perfil'), async () => {
    usuario = (await api('PUT', 'perfil', leerPerfil())).usuario;
    if (TIENDA) $('#tienda').value = usuario.tienda; $('#tarjeta').innerHTML = tarjeta(usuario);
    avisar('Datos guardados');
  });
  alEnviar($('#f-clave'), async () => {
    await api('PUT', 'clave', {actual: $('#actual').value, nueva: $('#nueva').value});
    $('#f-clave').reset(); avisar('Contraseña cambiada');
  });
  $('#salir').onclick = async () => {
    try { await api('POST', 'salir'); } catch (e) { return avisar(e.message); }
    usuario = cat = null; location.hash = '#/'; enrutar();
  };
}

// ---------- Privacidad ----------
async function verPrivacidad() {
  document.title = 'Aviso de privacidad | BeeLab';
  vista.innerHTML = `${volverA('#/', 'Inicio')}<h1>Aviso de privacidad</h1><p class="nota seccion" id="carga">Cargando…</p>`;
  const titulo = $('h1'); let r;
  try { r = await api('GET', 'responsable'); }
  catch (e) { if (titulo.isConnected) $('#carga').textContent = e.message; return; }
  if (!titulo.isConnected) return;
  const correo = r.correo ? `<a href="mailto:${esc(r.correo)}">${esc(r.correo)}</a>` : 'el administrador de BeeLab';
  const parte = (t, c) => `<section class="seccion"><h2>${t}</h2>${c}</section>`, lista = v => `<ul class="vinetas">${v.map(x => `<li>${x}</li>`).join('')}</ul>`;
  vista.innerHTML = `${volverA('#/', 'Inicio')}<h1>Aviso de privacidad</h1>
    ${parte('Quién cuida tus datos', r.nombre ? `<p class="texto">${esc(r.nombre)}, con domicilio en ${esc(r.domicilio)}. Contacto: ${correo}.</p>` : `<p class="texto">Los datos del responsable aún no están publicados.${esAdmin() ? ' Complétalos al final de esta página antes de invitar a vendedores.' : ''}</p>`)}
    ${parte('Qué datos guardamos', lista([TIENDA ? 'Nombre, teléfono y dirección de tu tienda virtual.' : 'Nombre y teléfono.', 'Correo, para entrar a tu cuenta.', 'Tu contraseña, cifrada: nadie puede leerla.']))}
    ${parte('Para qué los usamos', lista(['Crear tu cuenta y permitirte entrar.', `Poner tu nombre${TIENDA ? ', teléfono y código QR' : ' y teléfono'} en los PDF que tú decides compartir.`, 'Que el administrador pueda gestionar las cuentas de vendedores.']) + '<p class="texto">No usamos tus datos para publicidad ni los vendemos. BeeLab no usa rastreadores ni guarda lo que buscas.</p>')}
    ${parte('Quién los ve', `<p class="texto">El administrador ve tu nombre, correo${TIENDA ? ', teléfono y tienda' : ' y teléfono'}. Las personas que reciben tus PDF ven tu nombre${TIENDA ? ', teléfono y tienda' : ' y teléfono'}. El servicio de hospedaje guarda la información por nuestra cuenta.</p>`)}
    ${parte('Cookies', '<p class="texto">Usamos una sola cookie, necesaria para mantener tu sesión abierta hasta 30 días. Se borra al cerrar sesión.</p>')}
    ${parte('Tus derechos', `<p class="texto">En «Mis datos» puedes ver y corregir tu información, y eliminar tu cuenta cuando quieras. Al eliminarla, tus datos se borran de inmediato y desaparecen de las copias de seguridad en unos 7 días. Para acceder a tus datos, corregirlos, cancelarlos u oponerte a su uso, escribe a ${correo}.</p>`)}
    ${esAdmin() ? `<section class="respaldo"><h2>Datos del responsable</h2><p class="nota">Solo tú ves este formulario. Lo que escribas aparece en el aviso.</p><form class="formulario" id="f-resp" novalidate>
      ${entrada('r-nombre', 'Persona o empresa responsable', 'text', r.nombre, 'maxlength="120"')}${entrada('r-domicilio', 'Domicilio', 'text', r.domicilio, 'maxlength="300"')}${entrada('r-correo', 'Correo de contacto', 'email', r.correo, 'maxlength="200"')}${pieForm('Guardar')}</form></section>` : ''}`;
  if (esAdmin()) alEnviar($('#f-resp'), async () => {
    await api('PUT', 'responsable', {nombre: $('#r-nombre').value, domicilio: $('#r-domicilio').value, correo: $('#r-correo').value});
    await verPrivacidad(); scrollTo(0, 0); avisar('Aviso actualizado');
  });
}

// ---------- Vendedores (administrador) ----------
async function verVendedores() {
  vista.innerHTML = '<h1>Vendedores</h1><p class="nota seccion" id="carga">Cargando…</p>';
  const titulo = vista.firstChild;
  let d;
  try { d = await api('GET', 'vendedores'); }
  catch (e) { if (!sesionVencida(e) && titulo.isConnected) $('#carga').textContent = e.message; return; }
  if (!titulo.isConnected) return;
  const enlace = `${location.origin}/#/registro?codigo=${encodeURIComponent(d.codigo)}`;
  vista.innerHTML = `<h1>Vendedores</h1><section class="seccion"><h2>Enlace de invitación</h2>
    <p class="nota texto">Envíalo a quien quieras dar acceso. Cualquiera que lo tenga puede crear una cuenta de vendedor.</p>
    <div class="formulario"><input type="text" id="enlace" aria-label="Enlace de invitación" readonly value="${esc(enlace)}">
    <div class="fila"><button class="boton fuerte" id="copiar">Copiar enlace</button><button class="boton" id="renovar">Crear otro enlace</button></div></div></section>
    <section class="seccion"><h2>Cuentas (${d.vendedores.length})</h2>${d.vendedores.length ? `<ul class="cuentas">${d.vendedores.map(v => `<li data-id="${v.id}"><div><strong>${esc(v.nombre)}</strong>${v.activo ? '' : ' <span class="error">Suspendida</span>'}<br><span class="nota">${esc(v.correo)}<br>${esc(v.telefono)}${TIENDA && v.tienda ? '<br>' + esc(urlCorta(v.tienda)) : ''}</span></div>
      <div class="fila"><button class="boton" data-clave>Nueva contraseña</button><button class="boton ${v.activo ? 'peligro' : ''}" data-activo="${v.activo ? 0 : 1}">${v.activo ? 'Suspender' : 'Reactivar'}</button><button class="boton peligro" data-borrar>Eliminar</button></div></li>`).join('')}</ul>` : '<p class="nota">Todavía no hay vendedores. Comparte el enlace para que se registren.</p>'}</section>`;
  const hacer = async f => { try { await f(); } catch (e) { if (!sesionVencida(e)) avisar(e.message); } };
  $('#copiar').onclick = async () => {
    try { await navigator.clipboard.writeText(enlace); avisar('Enlace copiado'); }
    catch { $('#enlace').select(); avisar('Copia el enlace seleccionado.'); }
  };
  $('#renovar').onclick = () => confirm('El enlace actual dejará de funcionar. Las cuentas ya creadas no cambian. ¿Continuar?') && hacer(async () => { await api('POST', 'invitacion'); await verVendedores(); avisar('Enlace nuevo creado'); });
  $$('.cuentas li').forEach((li, i) => {
    const v = d.vendedores[i];
    $('[data-activo]', li).onclick = ev => {
      const activo = ev.target.dataset.activo === '1';
      if (!activo && !confirm(`¿Suspender a ${v.nombre}? No podrá entrar hasta que reactives su cuenta.`)) return;
      hacer(async () => { await api('PUT', 'vendedores/' + v.id, {activo}); await verVendedores(); avisar(activo ? 'Cuenta reactivada' : 'Cuenta suspendida'); });
    };
    $('[data-borrar]', li).onclick = () => confirm(`¿Eliminar la cuenta de ${v.nombre}? Se borran sus datos y no se puede deshacer.`) && hacer(async () => { await api('DELETE', 'vendedores/' + v.id); await verVendedores(); avisar('Cuenta eliminada'); });
    $('[data-clave]', li).onclick = () => confirm(`¿Crear una contraseña nueva para ${v.nombre}? La actual dejará de funcionar.`) && hacer(async () => {
      const {clave} = await api('POST', `vendedores/${v.id}/clave`);
      dialogo.innerHTML = `<h2 id="dlg-titulo">Contraseña nueva de ${esc(v.nombre)}</h2><p class="nota">Envíasela ahora: no se volverá a mostrar. Puede cambiarla en «Mis datos».</p><p class="clave">${esc(clave)}</p><button class="boton fuerte">Listo</button>`;
      $('button', dialogo).onclick = () => dialogo.close();
      dialogo.showModal();
    });
  });
}

// ---------- Catálogo ----------
function verCatalogo(tipo = 'producto') {
  if (!TIPOS[tipo]) return verNoExiste();
  const lista = [...cat[TIPOS[tipo].lista]].sort(porNombre);
  const detalle = x => tipo === 'producto' ? (x.paises.map(p => buscarId('pais', p).nombre).join(', ') || 'Sin país asignado')
    : tipo === 'pais' ? `Productos: ${cat.productos.filter(p => p.paises.includes(x.id)).length}` : x.descripcion;
  vista.innerHTML = `<h1>Catálogo</h1>${LOCAL ? htmlPublicar() : ''}
    <nav class="pestanas" aria-label="Secciones del catálogo">${['producto', 'ingrediente', 'enfermedad', 'pais'].map(t => `<a href="#/catalogo/${t}" ${t === tipo ? 'aria-current="page"' : ''}>${TIPOS[t].varios} (${cat[TIPOS[t].lista].length})</a>`).join('')}</nav>
    <div class="fila"><a class="boton fuerte" href="#/editar/${tipo}">Agregar ${TIPOS[tipo].uno.toLowerCase()}</a></div>
    <ul class="enlaces ${tipo} seccion">${lista.map(x => `<li><a href="#/editar/${tipo}/${encodeURIComponent(x.id)}"><span>${esc(x.nombre)}</span><small>${esc(detalle(x))}</small></a></li>`).join('') || '<li class="nota">La lista está vacía.</li>'}</ul>
    <section class="respaldo"><h2>Cargar desde Excel</h2><p class="nota">Descarga el Excel, edítalo y vuelve a cargarlo. Las fichas con el mismo nombre se actualizan, las nuevas se agregan y ninguna se borra. Separa varios valores con punto y coma; las precauciones, una por renglón dentro de la celda.</p>
    <div class="fila"><button class="boton" id="excel-bajar">Descargar Excel</button><button class="boton" id="excel-subir">Cargar Excel</button><input type="file" id="excel" accept=".xlsx" hidden></div></section>
    <section class="respaldo"><h2>Copia del catálogo</h2><p class="nota">Descárgala antes de hacer cambios grandes. Al cargar una copia se reemplaza ${LOCAL ? 'todo el catálogo' : 'el catálogo de todos los vendedores'}.</p>
    <div class="fila"><button class="boton" id="exportar">Descargar catálogo</button><button class="boton" id="importar">Cargar catálogo</button><input type="file" id="archivo" accept=".js,.json" hidden></div></section>`;
  if (LOCAL) activarPublicar();
  $('#excel-bajar').onclick = () => descargar(new File(crearExcel(cat), 'catalogo-beelab.xlsx', {type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
  $('#excel-subir').onclick = () => $('#excel').click();
  $('#excel').onchange = async ev => {
    const f = ev.target.files[0]; ev.target.value = '';
    if (!f) return;
    try { const hojas = await leerExcel(f); revisarExcel(mezclarExcel(cat, hojas).resumen, hojas); }
    catch (e) { alert('No se pudo leer el Excel. ' + e.message); }
  };
  $('#exportar').onclick = () => descargar(new File([`window.CATALOGO = ${JSON.stringify(cat, null, 2)};\n`], 'catalogo.js', {type: 'text/javascript'}));
  $('#importar').onclick = () => $('#archivo').click();
  $('#archivo').onchange = async ev => {
    const f = ev.target.files[0]; ev.target.value = '';
    if (!f) return;
    try {
      // Se lee como JSON; el archivo nunca se ejecuta.
      const nuevo = normalizarCatalogo(JSON.parse((await f.text()).replace(/^﻿?\s*window\.CATALOGO\s*=\s*/, '').replace(/;\s*$/, '')));
      if (!confirm(`El archivo tiene ${nuevo.productos.length} productos, ${nuevo.ingredientes.length} ingredientes y ${nuevo.enfermedades.length} temas de bienestar. Reemplazará ${LOCAL ? 'todo el catálogo' : 'el catálogo de todos los vendedores'}. ¿Continuar?`)) return;
      await cambiarCatalogo(() => { cat = nuevo; }); enrutar(); avisar('Catálogo cargado');
    } catch (e) { if (!sesionVencida(e)) alert('No se pudo cargar el catálogo. ' + (e instanceof SyntaxError ? 'El archivo no tiene el formato correcto.' : e.message)); }
  };
}

// Muestra lo que va a cambiar antes de guardar nada.
function revisarExcel(r, hojas) {
  const cuenta = (n, a, b) => `${n} ${n === 1 ? a : b}`;
  const aviso = (t, v) => v.length ? `<p class="nota">${t}</p><ul class="vinetas">${v.slice(0, 12).map(x => `<li>${esc(x)}</li>`).join('')}${v.length > 12 ? `<li>y ${v.length - 12} más</li>` : ''}</ul>` : '';
  dialogo.innerHTML = `<h2 id="dlg-titulo">Cargar Excel</h2><p>${cuenta(r.nuevos, 'ficha nueva', 'fichas nuevas')} y ${cuenta(r.actualizados, 'ficha actualizada', 'fichas actualizadas')}.</p>
    ${aviso('Se mencionan pero no tienen fila propia. Se crearán vacías; revisa que no sean errores de escritura:', r.creados)}${aviso('Productos sin país. No aparecerán al filtrar por país:', r.sinPais)}
    <form class="formulario"><p class="error" role="alert" hidden></p><div class="fila"><button class="boton fuerte">Guardar cambios</button><button type="button" class="boton" id="x-no">Cancelar</button></div></form>`;
  $('#x-no').onclick = () => dialogo.close();
  alEnviar($('form', dialogo), async () => {
    await cambiarCatalogo(() => { cat = normalizarCatalogo(mezclarExcel(cat, hojas).catalogo); });
    dialogo.close(); enrutar(); avisar('Catálogo actualizado');
  });
  dialogo.showModal();
}

const campoLineas = (id, titulo, valores) => `<div class="campo"><label for="${id}">${titulo}</label><p class="nota">Uno por línea.</p><textarea id="${id}">${esc((valores || []).join('\n'))}</textarea></div>`;
const opcion = (valor, nombre, marcada, nueva) => `<label><input type="checkbox" value="${esc(valor)}" ${marcada ? 'checked' : ''} ${nueva ? 'data-nueva' : ''}><span>${esc(nombre)}</span></label>`;
const selector = (id, tipo, titulo, elegidos = []) => `<fieldset class="campo selector" id="${id}" data-tipo="${tipo}"><legend>${titulo}</legend>
  <input type="text" aria-label="Filtrar o agregar: ${titulo}" placeholder="Filtrar o escribir uno nuevo">
  <button type="button" class="boton agregar" hidden></button>
  <div class="lista-op">${[...cat[TIPOS[tipo].lista]].sort((a, b) => elegidos.includes(b.id) - elegidos.includes(a.id) || porNombre(a, b)).map(x => opcion(x.id, x.nombre, elegidos.includes(x.id))).join('')}</div></fieldset>`;

function activarSelector(caja) {
  const campo = $('input[type=text]', caja), boton = $('.agregar', caja), lista = $('.lista-op', caja);
  const filtrar = () => {
    const t = sinAcentos(campo.value); let igual = false;
    $$('label', lista).forEach(l => { const n = sinAcentos(l.textContent); l.hidden = !n.includes(t); igual ||= n === t; });
    boton.hidden = !t || igual;
    boton.textContent = `Agregar «${campo.value.trim()}»`;
  };
  const agregar = () => { lista.insertAdjacentHTML('afterbegin', opcion(campo.value.trim(), campo.value.trim(), true, true)); campo.value = ''; filtrar(); campo.focus(); };
  campo.oninput = filtrar;
  campo.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); if (!boton.hidden) agregar(); } };
  boton.onclick = agregar;
}
// Devuelve los ids elegidos y crea las fichas nuevas escritas en el selector.
function leerSelector(id) {
  const caja = $('#' + id), tipo = caja.dataset.tipo;
  return $$('input:checked', caja).map(i => {
    if (!('nueva' in i.dataset)) return i.value;
    const ya = cat[TIPOS[tipo].lista].find(o => sinAcentos(o.nombre) === sinAcentos(i.value));
    if (ya) return ya.id;
    const x = {id: nuevoId(tipo, i.value), nombre: i.value};
    if (tipo !== 'pais') Object.assign(x, {descripcion: '', alias: []});
    if (tipo === 'ingrediente') x.propiedades = [];
    if (tipo === 'enfermedad') x.ingredientes = [];
    cat[TIPOS[tipo].lista].push(x);
    return x.id;
  });
}

function verEditar(tipo, id) {
  if (!TIPOS[tipo] || (id && !buscarId(tipo, id))) return verNoExiste();
  const x = id ? buscarId(tipo, id) : {}, uno = TIPOS[tipo].uno.toLowerCase();
  let c = `<div class="campo"><label for="nombre">Nombre</label><input id="nombre" type="text" maxlength="120" value="${esc(x.nombre)}"></div>`;
  if (x.alias || tipo === 'ingrediente' || tipo === 'enfermedad') c += campoLineas('alias', 'Otros nombres', x.alias);
  if (tipo !== 'pais') c += `<div class="campo"><label for="descripcion">Descripción</label><textarea id="descripcion">${esc(x.descripcion)}</textarea></div>`;
  if (tipo === 'ingrediente') c += campoLineas('propiedades', 'Propiedades', x.propiedades) + campoLineas('precauciones', 'Precauciones', x.precauciones) + '<p class="nota">Para relacionarlo, elígelo al editar un producto o un tema de bienestar.</p>';
  if (tipo === 'producto') c += campoLineas('beneficios', 'Beneficios', x.beneficios) + selector('paises', 'pais', 'Países donde se encuentra', x.paises) + selector('ingredientes', 'ingrediente', 'Ingredientes que contiene', x.ingredientes) + selector('enfermedades', 'enfermedad', 'Temas de bienestar en los que ayuda', x.enfermedades);
  if (tipo === 'enfermedad') c += campoLineas('precauciones', 'Cuándo consultar al médico', x.precauciones) + selector('ingredientes', 'ingrediente', 'Ingredientes que ayudan', x.ingredientes) + '<p class="nota">Los productos recomendados se asignan al editar cada producto.</p>';
  const volver = `#/catalogo/${tipo}`;
  vista.innerHTML = `<h1>${id ? 'Editar' : 'Agregar'} ${uno}</h1><form class="formulario" novalidate>${c}<p class="error" role="alert" hidden></p>
    <div class="fila"><button class="boton fuerte">Guardar</button><a class="boton" href="${volver}">Cancelar</a>${id ? '<button type="button" class="boton peligro" id="eliminar">Eliminar</button>' : ''}</div></form>`;
  $$('.selector').forEach(activarSelector);
  alEnviar($('form'), async () => {
    const nombre = $('#nombre').value.trim();
    if (!nombre) return mostrarError('nombre', 'Escribe un nombre.');
    if (cat[TIPOS[tipo].lista].some(o => o.id !== id && sinAcentos(o.nombre) === sinAcentos(nombre))) return mostrarError('nombre', `Ya existe «${nombre}» en ${TIPOS[tipo].varios.toLowerCase()}.`);
    if (tipo === 'producto' && !$('#paises input:checked')) { mostrarError('', 'Elige al menos un país para el producto.'); return $('#paises input').focus(); }
    const o = {id: id || nuevoId(tipo, nombre), nombre};
    if ($('#descripcion')) o.descripcion = $('#descripcion').value.trim();
    for (const k of ['alias', 'propiedades', 'precauciones', 'beneficios']) if ($('#' + k)) o[k] = $('#' + k).value.split('\n').map(s => s.trim()).filter(Boolean);
    await cambiarCatalogo(() => {
      for (const k of ['paises', 'ingredientes', 'enfermedades']) if ($('#' + k)) o[k] = leerSelector(k);
      const lista = cat[TIPOS[tipo].lista], i = lista.findIndex(e => e.id === o.id);
      if (i >= 0) lista[i] = o; else lista.push(o);
    });
    location.hash = volver; avisar('Guardado');
  });
  if (id) $('#eliminar').onclick = async () => {
    const usos = tipo === 'pais' ? cat.productos.filter(p => p.paises.includes(id)).length : relacionados(tipo, x).length;
    if (!confirm(`¿Eliminar «${x.nombre}»? No se puede deshacer.${usos ? ` También se quitará de las fichas relacionadas (${usos}).` : ''}`)) return;
    try { await cambiarCatalogo(() => eliminar(tipo, id)); }
    catch (e) { if (!sesionVencida(e)) mostrarError('', e.message); return; }
    if (paisActivo === id) paisActivo = '';
    location.hash = volver; avisar('Eliminado');
  };
}

// ---------- Rutas ----------
function enrutar() {
  if (dialogo.open) dialogo.close();
  const [camino, consulta] = (location.hash.slice(1) || '/').split('?');
  let partes;
  try { partes = camino.split('/').filter(Boolean).map(decodeURIComponent); } catch { partes = ['?']; }
  const [a, b, c] = partes;
  const params = new URLSearchParams(consulta || '');
  document.title = 'BeeLab';
  vuela();
  if (LOCAL && a === 'editor') { try { guardar('editor', true); } catch (e) { avisar(e.message); } return void (location.hash = '#/catalogo'); }
  $('.barra nav').hidden = !usuario;
  $$('[data-admin]').forEach(n => n.hidden = !esAdmin() || (LOCAL && n.dataset.nav === 'vendedores'));
  if (a === 'privacidad') { scrollTo(0, 0); $$('[data-nav]').forEach(n => n.removeAttribute('aria-current')); return void (LOCAL ? verPrivacidadLocal() : verPrivacidad()); }
  if (!usuario && LOCAL) return verBienvenida();
  if (!usuario) return a === 'registro' ? verRegistro(params.get('codigo') || '') : verEntrar();
  if (a === 'registro') return void (location.hash = '#/');
  if (['catalogo', 'editar', 'vendedores'].includes(a) && (!esAdmin() || (LOCAL && a === 'vendedores'))) return verNoExiste();
  if (paisActivo && !buscarId('pais', paisActivo)) paisActivo = '';
  const nav = a === 'datos' || a === 'vendedores' ? a : a === 'catalogo' || a === 'editar' ? 'catalogo' : 'buscar';
  $$('[data-nav]').forEach(n => n.dataset.nav === nav ? n.setAttribute('aria-current', 'page') : n.removeAttribute('aria-current'));
  scrollTo(0, 0);
  if (!a) return verInicio(params.get('q') || '');
  if (a === 'datos') LOCAL ? verDatosLocal() : verDatos();
  else if (a === 'vendedores') verVendedores();
  else if (a === 'lista') verLista(b, params.get('pais'));
  else if (a === 'catalogo') verCatalogo(b);
  else if (a === 'editar') verEditar(b, c);
  else if (['ingrediente', 'producto', 'enfermedad'].includes(a)) verFicha(a, b);
  else verNoExiste();
  vista.focus({preventScroll: true});
}
// La abeja aletea y el contenido aparece al cambiar de sección.
function vuela() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  for (const el of [$('#marca'), vista]) { el.classList.remove('vuela'); void el.offsetWidth; el.classList.add('vuela'); }
}
$('.saltar').onclick = e => { e.preventDefault(); vista.focus(); };
addEventListener('hashchange', enrutar);

// Al volver a la aplicación se revisa si el administrador cambió el catálogo.
document.addEventListener('visibilitychange', async () => {
  if (document.hidden || !usuario || dialogo.open || /^#\/(editar|datos|vendedores|privacidad)/.test(location.hash)) return;
  try { if (await cargarCatalogo()) enrutar(); } catch (e) { sesionVencida(e); }
});
(async () => {
  try {
    const s = await api('GET', 'sesion');
    if (s.usuario) await iniciar(s.usuario);
    enrutar();
  } catch (e) {
    vista.innerHTML = `<h1>No se pudo abrir la aplicación</h1><p class="seccion">${esc(e.message)}</p>`;
  }
})();
