// QR y PDF.
function matrizQR(texto) {
  const q = qrcode(0, 'M');
  q.addData(texto);
  q.make();
  return q;
}
function svgQR(texto) {
  const q = matrizQR(texto), n = q.getModuleCount();
  let d = '';
  for (let f = 0; f < n; f++) for (let c = 0; c < n; c++) if (q.isDark(f, c)) d += `M${c + 4} ${f + 4}h1v1h-1z`;
  return `<svg class="qr" role="img" aria-label="Código QR de la tienda" viewBox="0 0 ${n + 8} ${n + 8}" shape-rendering="crispEdges"><path d="${d}"/></svg>`;
}

// Las fuentes estándar del PDF cubren español; lo que no exista en ellas se omite.
const paraPDF = s => String(s).normalize('NFC').replace(/[–—]/g, '-').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/…/g, '...').replace(/•/g, '-').replace(/[^\n\x20-\x7e\xa0-\xff]/g, '');

function crearPDF(pagina, perfil) {
  const doc = new jspdf.jsPDF({unit: 'mm', format: 'letter'});
  const ANCHO = 216, ALTO = 279, M = 18, FIN = ALTO - 24, UTIL = ANCHO - 2 * M;
  const COLOR = {ingrediente: [14, 107, 107], producto: [29, 80, 168], enfermedad: [169, 58, 31]};
  const TINTA = [22, 36, 43], GRIS = [85, 102, 110];
  let y = M;
  const franja = () => { doc.setFillColor(30, 122, 69); doc.rect(0, 0, ANCHO, 3, 'F'); doc.setFillColor(246, 184, 26); doc.rect(0, 3, ANCHO, 0.8, 'F'); };
  franja();
  const espacio = h => { if (y + h > FIN) { doc.addPage(); franja(); y = M; } };
  const poner = (txt, {t = 11, color = TINTA, negrita = false, x = M, ancho = ANCHO - M - x, despues = 0} = {}) => {
    const estilo = () => { doc.setFont('helvetica', negrita ? 'bold' : 'normal'); doc.setFontSize(t); doc.setTextColor(...color); };
    estilo();
    const alto = t * 0.3528 * 1.35;
    for (const l of doc.splitTextToSize(paraPDF(txt), ancho)) {
      espacio(alto); estilo();
      doc.text(l, x, y + t * 0.3528);
      y += alto;
    }
    y += despues;
  };

  // Datos de contacto y, si la tienda está activa, su QR
  const url = perfil.tienda, QR = TIENDA ? 34 : 0, xT = TIENDA ? M + QR + 7 : M;
  if (TIENDA) {
    const q = matrizQR(url), n = q.getModuleCount(), m = QR / n;
    doc.setFillColor(0, 0, 0);
    for (let f = 0; f < n; f++) for (let c = 0; c < n; c++) if (q.isDark(f, c)) doc.rect(M + c * m, M + f * m, m + 0.02, m + 0.02, 'F');
    doc.link(M, M, QR, QR, {url});
  }
  y = M + 3;
  poner(perfil.nombre, {t: 17, negrita: true, x: xT, despues: 1.5});
  poner(`Teléfono: ${perfil.telefono}`, {x: xT, despues: .5});
  if (TIENDA) {
    const y0 = y;
    poner(`Tienda: ${urlCorta(url)}`, {x: xT, color: COLOR.producto});
    doc.link(xT, y0, ANCHO - M - xT, y - y0, {url});
    poner('Escanea el código para visitar la tienda.', {x: xT, t: 9, color: GRIS});
  }
  y = Math.max(y, M + QR) + 6;
  doc.setDrawColor(...TINTA); doc.setLineWidth(.4); doc.line(M, y, ANCHO - M, y);
  y += 8;

  // Contenido de la pantalla
  if (pagina.tipo) poner(TIPOS[pagina.tipo].uno, {negrita: true, color: COLOR[pagina.tipo]});
  poner(pagina.titulo, {t: 22, negrita: true, despues: 1});
  if (pagina.alias?.length) poner(`También: ${pagina.alias.join(', ')}`, {color: GRIS});
  const enlaces = (lista, x) => lista.forEach(e => {
    espacio(11);
    poner(e.nombre, {negrita: true, x});
    if (e.nota) poner(e.nota, {t: 10, color: GRIS, x});
    y += 1.8;
  });
  for (const s of pagina.secciones) {
    y += 6; espacio(20);
    poner(s.titulo, {t: 14, negrita: true, color: COLOR[s.tipo] || TINTA, despues: 1.5});
    const lista = s.vinetas || s.enlaces || s.grupos;
    if (s.texto) poner(s.texto);
    else if (!lista.length) poner(s.vacio, {color: GRIS});
    else if (s.vinetas) s.vinetas.forEach(v => { espacio(6); doc.setFont('helvetica', 'normal'); doc.setFontSize(11); doc.setTextColor(...TINTA); doc.text('-', M, y + 3.88); poner(v, {x: M + 4, despues: .6}); });
    else if (s.enlaces) enlaces(s.enlaces, M);
    else s.grupos.forEach(g => {
      espacio(19);
      doc.setFillColor(247, 240, 222); doc.rect(M, y, UTIL, 7.5, 'F');
      y += 1.4; poner(g.nombre, {negrita: true, x: M + 3}); y += 3;
      enlaces(g.items, M + 3);
      y += 2;
    });
  }

  const total = doc.getNumberOfPages();
  for (let i = 1; i <= total; i++) {
    doc.setPage(i); doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...GRIS);
    doc.text('Información de referencia. No sustituye el diagnóstico ni el tratamiento de un profesional de la salud.', M, ALTO - 14);
    const contacto = doc.splitTextToSize(paraPDF(`${perfil.nombre}, ${perfil.telefono}`), UTIL - 75)[0];
    doc.text(contacto, M, ALTO - 9.5);
    doc.text(`BeeLab · Aprende y comparte  |  Página ${i} de ${total}`, ANCHO - M, ALTO - 9.5, {align: 'right'});
  }
  const nombre = sinAcentos(pagina.titulo).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'informacion';
  return new File([doc.output('blob')], nombre + '.pdf', {type: 'application/pdf'});
}
