// Informe PDF (semanal, mensual o por fechas) generado en el propio navegador con pdf-lib.
import {
  INGREDIENTES, FASES, CONSISTENCIA, APETITO, nutricion, totales, rango, rangoTxt, unidadDe,
  fmt, hhmm, sumarDias, hoyISO, fechaLarga, detalleEvento, objetivoMin, faseDeFecha,
  TIPOS_CONSULTA, ESTADOS_CONSULTA, estadoValor, fechaCorta, fotosDe, ESTADOS_MED, VIAS, medActivoEn,
} from './datos.js?v=8';

const PDF_LIB_URL = 'https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/+esm';

const C = {
  texto: [0.18, 0.16, 0.15],
  gris: [0.54, 0.5, 0.46],
  linea: [0.9, 0.87, 0.83],
  suave: [0.97, 0.94, 0.9],
  primario: [0.85, 0.47, 0.29],
  verde: [0.36, 0.55, 0.42],
  rojo: [0.8, 0.3, 0.24],
};

/* ---------------------------------------------------------------------
   Pequeño motor de maquetación sobre pdf-lib
   --------------------------------------------------------------------- */
class Lienzo {
  constructor(pdf, lib, fonts) {
    this.pdf = pdf;
    this.lib = lib;
    this.f = fonts.regular;
    this.b = fonts.bold;
    this.W = 595.28;
    this.H = 841.89;
    this.M = 40;
    this.ok = new Map(); // caracteres que la fuente puede escribir
    this.nuevaPagina();
  }
  col(c) { return this.lib.rgb(c[0], c[1], c[2]); }
  get ancho() { return this.W - 2 * this.M; }

  nuevaPagina() {
    this.page = this.pdf.addPage([this.W, this.H]);
    this.y = this.H - this.M;
  }
  espacio(h) {
    if (this.y - h < this.M + 18) { this.nuevaPagina(); return true; }
    return false;
  }

  // Quita lo que la fuente estándar (WinAnsi) no puede escribir: emojis, ≈, ✓...
  limpiar(t) {
    const s = String(t ?? '').replace(/≈/g, '~').replace(/[✓✔]/g, 'x').replace(/→/g, '->').replace(/[‘’]/g, "'").replace(/[“”]/g, '"');
    let r = '';
    for (const ch of s) {
      if (ch === '\n') { r += ch; continue; }
      if (!this.ok.has(ch)) {
        try { this.f.widthOfTextAtSize(ch, 10); this.b.widthOfTextAtSize(ch, 10); this.ok.set(ch, true); }
        catch { this.ok.set(ch, false); }
      }
      if (this.ok.get(ch)) r += ch;
    }
    return r.replace(/ {2,}/g, ' ');
  }
  medir(t, size, bold) { return (bold ? this.b : this.f).widthOfTextAtSize(t, size); }

  partir(t, size, bold, maxW) {
    const out = [];
    for (const parrafo of this.limpiar(t).split('\n')) {
      let linea = '';
      for (const palabra of parrafo.split(' ')) {
        const prueba = linea ? linea + ' ' + palabra : palabra;
        if (this.medir(prueba, size, bold) <= maxW) { linea = prueba; continue; }
        if (linea) out.push(linea);
        // palabra más larga que la línea: cortarla
        let p = palabra;
        while (this.medir(p, size, bold) > maxW && p.length > 1) {
          let i = p.length;
          while (i > 1 && this.medir(p.slice(0, i), size, bold) > maxW) i--;
          out.push(p.slice(0, i));
          p = p.slice(i);
        }
        linea = p;
      }
      out.push(linea);
    }
    return out;
  }

  texto(t, { size = 10, bold = false, color = C.texto, x = this.M, maxW = this.ancho, gap = 1.35, after = 0 } = {}) {
    for (const l of this.partir(t, size, bold, maxW)) {
      this.espacio(size * gap);
      this.page.drawText(l, { x, y: this.y - size, size, font: bold ? this.b : this.f, color: this.col(color) });
      this.y -= size * gap;
    }
    this.y -= after;
  }

  rect(x, y, w, h, color) {
    this.page.drawRectangle({ x, y, width: w, height: h, color: this.col(color) });
  }

  titulo(t, { size = 13, color = C.primario, before = 10 } = {}) {
    this.y -= before;
    this.espacio(size * 2.6);
    this.texto(t, { size, bold: true, color, after: 4 });
  }

  bandaDia(t) {
    this.y -= 12;
    this.espacio(60);
    const h = 22;
    this.rect(this.M, this.y - h, this.ancho, h, C.suave);
    this.rect(this.M, this.y - h, 4, h, C.primario);
    this.page.drawText(this.limpiar(t), { x: this.M + 12, y: this.y - 15, size: 11, font: this.b, color: this.col(C.texto) });
    this.y -= h + 8;
  }

  cajas(items) {
    const gap = 8;
    const w = (this.ancho - gap * (items.length - 1)) / items.length;
    const h = 46;
    this.espacio(h + 6);
    items.forEach(([valor, etiqueta], i) => {
      const x = this.M + i * (w + gap);
      this.rect(x, this.y - h, w, h, C.suave);
      const v = this.limpiar(valor);
      const vw = this.medir(v, 15, true);
      this.page.drawText(v, { x: x + (w - vw) / 2, y: this.y - 22, size: 15, font: this.b, color: this.col(C.texto) });
      const lines = this.partir(etiqueta, 7.5, false, w - 8).slice(0, 2);
      lines.forEach((l, j) => {
        const lw = this.medir(l, 7.5, false);
        this.page.drawText(l, { x: x + (w - lw) / 2, y: this.y - 33 - j * 9, size: 7.5, font: this.f, color: this.col(C.gris) });
      });
    });
    this.y -= h + 8;
  }

  // cols: [{ t: 'Título', w: fracción, align: 'left'|'right' }]
  tabla(cols, filas, { size = 8.5 } = {}) {
    const pad = 4;
    const lh = size * 1.25;
    const ws = cols.map((c) => c.w * this.ancho);
    const cabecera = () => {
      const h = lh + pad * 2;
      this.espacio(h + lh + pad * 2);
      this.rect(this.M, this.y - h, this.ancho, h, C.primario);
      let x = this.M;
      cols.forEach((c, i) => {
        const t = this.partir(c.t, size, true, ws[i] - pad * 2)[0] || '';
        const tx = c.align === 'right' ? x + ws[i] - pad - this.medir(t, size, true) : x + pad;
        this.page.drawText(t, { x: tx, y: this.y - pad - size, size, font: this.b, color: this.lib.rgb(1, 1, 1) });
        x += ws[i];
      });
      this.y -= h;
    };
    cabecera();
    filas.forEach((fila, n) => {
      const celdas = fila.map((v, i) => this.partir(v ?? '', size, false, ws[i] - pad * 2));
      const h = Math.max(...celdas.map((l) => l.length)) * lh + pad * 2;
      if (this.espacio(h)) cabecera();
      if (n % 2 === 1) this.rect(this.M, this.y - h, this.ancho, h, C.suave);
      let x = this.M;
      celdas.forEach((lineas, i) => {
        lineas.forEach((l, j) => {
          const tx = cols[i].align === 'right' ? x + ws[i] - pad - this.medir(l, size, false) : x + pad;
          this.page.drawText(l, { x: tx, y: this.y - pad - size - j * lh, size, font: this.f, color: this.col(C.texto) });
        });
        x += ws[i];
      });
      this.page.drawLine({ start: { x: this.M, y: this.y - h }, end: { x: this.M + this.ancho, y: this.y - h }, thickness: 0.5, color: this.col(C.linea) });
      this.y -= h;
    });
    this.y -= 6;
  }

  fotos(lista /* [{img, pie}] */, porFila = 3) {
    const gap = 10;
    const w = (this.ancho - gap * (porFila - 1)) / porFila;
    const hImg = w * 0.75;
    for (let i = 0; i < lista.length; i += porFila) {
      this.espacio(hImg + 22);
      lista.slice(i, i + porFila).forEach(({ img, pie }, j) => {
        const x = this.M + j * (w + gap);
        this.rect(x, this.y - hImg, w, hImg, C.suave);
        const s = Math.min(w / img.width, hImg / img.height);
        const iw = img.width * s, ih = img.height * s;
        this.page.drawImage(img, { x: x + (w - iw) / 2, y: this.y - hImg + (hImg - ih) / 2, width: iw, height: ih });
        const p = this.partir(pie, 7.5, false, w)[0] || '';
        this.page.drawText(p, { x, y: this.y - hImg - 11, size: 7.5, font: this.f, color: this.col(C.gris) });
      });
      this.y -= hImg + 22;
    }
  }

  pies(texto) {
    const pages = this.pdf.getPages();
    pages.forEach((p, i) => {
      const t = this.limpiar(`${texto}  ·  Página ${i + 1} de ${pages.length}`);
      p.drawText(t, { x: this.M, y: 22, size: 7.5, font: this.f, color: this.col(C.gris) });
    });
  }
}

/* ---------------------------------------------------------------------
   Generar informe
   --------------------------------------------------------------------- */
export async function generarInforme(sb, { desde, hasta, titulo, conFotos = true, progreso = () => {} }) {
  progreso('Cargando librería PDF…');
  const lib = await import(PDF_LIB_URL);
  const { PDFDocument, StandardFonts } = lib;

  progreso('Cargando registros…');
  const [c, e, s, pl, cs, md] = await Promise.all([
    sb.from('comidas').select('*').gte('fecha', desde).lte('fecha', hasta).order('fecha').order('toma').order('hora'),
    sb.from('eventos').select('*').gte('fecha', desde).lte('fecha', hasta).order('fecha').order('hora'),
    sb.from('seguimiento').select('*').gte('fecha', desde).lte('fecha', hasta).order('fecha'),
    sb.from('plan_fases').select('*').order('inicio'),
    sb.from('consultas').select('*').gte('fecha', desde).lte('fecha', hasta).order('fecha').order('hora'),
    sb.from('medicamentos').select('*').order('inicio'),
  ]);
  for (const r of [c, e, s, pl, cs, md]) if (r.error) throw r.error;
  const comidas = c.data, eventos = e.data, segs = s.data, plan = pl.data, consultas = cs.data;
  let adjuntos = [];
  if (consultas.length) {
    const r = await sb.from('adjuntos').select('consulta_id,nombre').in('consulta_id', consultas.map((x) => x.id));
    if (!r.error) adjuntos = r.data;
  }

  // Días futuros solo si ya tienen algo registrado
  const conDatos = new Set([...comidas, ...eventos, ...segs, ...consultas].map((x) => x.fecha));
  const hoy = hoyISO();
  const dias = [];
  for (let f = desde; f <= hasta; f = sumarDias(f, 1)) if (f <= hoy || conDatos.has(f)) dias.push(f);
  if (!dias.length) dias.push(desde);
  const fin = dias[dias.length - 1];

  const pdf = await PDFDocument.create();
  pdf.setTitle(`Informe Mika ${desde} a ${fin}`);
  pdf.setAuthor('Dieta de Mika');
  const L = new Lienzo(pdf, lib, {
    regular: await pdf.embedFont(StandardFonts.Helvetica),
    bold: await pdf.embedFont(StandardFonts.HelveticaBold),
  });

  // Fotos (varias por caca/vómito)
  const imagenes = new Map(); // id evento -> [imagen]
  const fallidas = new Map(); // id evento -> nº de fotos que fallaron
  let totalFotos = 0;
  if (conFotos) {
    const cola = eventos.flatMap((ev) => fotosDe(ev).map((path, i) => ({ ev, path, i })));
    const total = cola.length;
    const porEvento = {};
    let hechas = 0;
    const trabajador = async () => {
      while (cola.length) {
        const { ev, path, i } = cola.shift();
        try {
          const { data, error } = await sb.storage.from('fotos').download(path);
          if (error) throw error;
          const bytes = new Uint8Array(await data.arrayBuffer());
          const esPng = bytes[0] === 0x89 && bytes[1] === 0x50;
          (porEvento[ev.id] ||= [])[i] = esPng ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes);
          totalFotos++;
        } catch (err) {
          fallidas.set(ev.id, (fallidas.get(ev.id) || 0) + 1);
          console.warn('Foto no incluida', path, err);
        }
        progreso(`Descargando fotos ${++hechas}/${total}…`);
      }
    };
    await Promise.all([trabajador(), trabajador(), trabajador()]);
    Object.entries(porEvento).forEach(([id, arr]) => imagenes.set(+id, arr.filter(Boolean)));
  }

  // Agrupar por día
  const porDia = Object.fromEntries(dias.map((f) => [f, { comidas: [], eventos: [], seg: null }]));
  comidas.forEach((x) => porDia[x.fecha]?.comidas.push(x));
  eventos.forEach((x) => porDia[x.fecha]?.eventos.push(x));
  segs.forEach((x) => { if (porDia[x.fecha]) porDia[x.fecha].seg = x; });

  // Fase de cada día: la marcada como hecha, si no la de las tomas, si no la del plan
  const faseInfo = Object.fromEntries(dias.map((f) => {
    const d = porDia[f];
    const p = faseDeFecha(plan, f);
    const plano = p.enPlan ? p.fase : null;
    const hecha = d.seg?.fase_hecha ?? d.comidas[0]?.fase ?? null;
    return [f, { plan: plano, hecha, fase: hecha ?? plano }];
  }));
  const faseTxt = (f) => {
    const i = faseInfo[f];
    if (!i.fase) return '';
    const t = FASES[i.fase].titulo;
    return i.plan && i.hecha && i.plan !== i.hecha ? `${t} (plan: ${FASES[i.plan].titulo})` : t;
  };

  progreso('Maquetando PDF…');

  /* ---------- Cabecera ---------- */
  L.texto('INFORME DE SEGUIMIENTO', { size: 9, bold: true, color: C.primario });
  L.texto(`Mika · ${titulo}`, { size: 20, bold: true, after: 2 });
  L.texto(`${fechaLarga(desde)} — ${fechaLarga(fin)}`, { size: 10, color: C.gris });
  L.texto('Paciente: Mika · canino mestizo, macho castrado · antecedentes de pancreatitis · pauta GourmVet (Ornella Ceresi)', { size: 8.5, color: C.gris });
  L.texto(`Generado el ${new Date().toLocaleString('es-ES', { dateStyle: 'long', timeStyle: 'short' })}`, { size: 8.5, color: C.gris, after: 6 });
  L.page.drawLine({ start: { x: L.M, y: L.y }, end: { x: L.M + L.ancho, y: L.y }, thickness: 1, color: L.col(C.linea) });
  L.y -= 6;

  /* ---------- Resumen del periodo ---------- */
  const diasCom = dias.filter((f) => porDia[f].comidas.length);
  const nutriDia = Object.fromEntries(dias.map((f) => [f, nutricion(totales(porDia[f].comidas))]));
  const media = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0);
  const heces = eventos.filter((x) => x.tipo === 'heces');
  const vomitos = eventos.filter((x) => x.tipo === 'vomito');
  const pesos = segs.filter((x) => x.peso != null);

  L.titulo('Resumen del periodo', { before: 4 });
  L.cajas([
    [fmt(media(diasCom.map((f) => nutriDia[f].kcal)), 0), 'kcal/día de media'],
    [`${fmt(media(diasCom.map((f) => nutriDia[f].grasa)))} g`, 'grasa/día de media'],
    [String(heces.length), `deposiciones (${fmt(heces.length / Math.max(1, dias.length))}/día)`],
    [String(vomitos.length), 'vómitos'],
    [pesos.length ? `${fmt(pesos[pesos.length - 1].peso, 2)} kg` : '-', 'último peso'],
  ]);

  const porCons = Object.entries(CONSISTENCIA)
    .map(([k, v]) => [v.txt, heces.filter((x) => x.consistencia === +k).length])
    .filter(([, n]) => n).map(([t, n]) => `${t}: ${n}`).join(' · ');
  const fasesPeriodo = [...new Set(dias.map((f) => faseInfo[f].fase).filter(Boolean))].map((f) => FASES[f]?.titulo).join(', ');
  const distintas = dias.filter((f) => faseInfo[f].plan && faseInfo[f].hecha && faseInfo[f].plan !== faseInfo[f].hecha);
  const lineasResumen = [
    `Días del periodo: ${dias.length} · días con comidas registradas: ${diasCom.length} · tomas registradas: ${comidas.length}`,
    fasesPeriodo ? `Fases: ${fasesPeriodo}${distintas.length ? ` · días con fase distinta a la planificada: ${distintas.length}` : ''}` : null,
    `Deposiciones por consistencia: ${porCons || 'sin registros'}`,
    `Con moco: ${heces.filter((x) => x.moco).length} · con sangre: ${eventos.filter((x) => x.sangre).length} · días con vómitos: ${new Set(vomitos.map((x) => x.fecha)).size}`,
    pesos.length > 1 ? `Peso: ${fmt(pesos[0].peso, 2)} kg (${pesos[0].fecha}) -> ${fmt(pesos[pesos.length - 1].peso, 2)} kg (${pesos[pesos.length - 1].fecha})` : null,
    segs.some((x) => x.protector) ? `Días con protector hepático: ${segs.filter((x) => x.protector).length}` : null,
  ].filter(Boolean);
  lineasResumen.forEach((t) => L.texto(t, { size: 9 }));

  /* ---------- Tabla diaria ---------- */
  L.titulo('Resumen diario');
  L.tabla(
    [
      { t: 'Fecha', w: 0.14 }, { t: 'Fase', w: 0.1 }, { t: 'Tomas', w: 0.07, align: 'right' },
      { t: 'kcal', w: 0.08, align: 'right' }, { t: 'Grasa', w: 0.08, align: 'right' },
      { t: 'Cacas', w: 0.07, align: 'right' }, { t: 'Consistencias', w: 0.2 }, { t: 'Vóm.', w: 0.06, align: 'right' },
      { t: 'Apetito', w: 0.11 }, { t: 'Peso', w: 0.09, align: 'right' },
    ],
    dias.map((f) => {
      const d = porDia[f];
      const n = nutriDia[f];
      const hz = d.eventos.filter((x) => x.tipo === 'heces');
      return [
        new Date(f + 'T12:00:00').toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' }),
        faseTxt(f).replace(/Protector hepático/g, 'Protector') || '-',
        String(d.comidas.length),
        d.comidas.length ? fmt(n.kcal, 0) : '-',
        d.comidas.length ? `${fmt(n.grasa)} g` : '-',
        String(hz.length),
        hz.map((x) => (x.consistencia ? CONSISTENCIA[x.consistencia].txt : '?')).join(', ') || '-',
        String(d.eventos.filter((x) => x.tipo === 'vomito').length),
        d.seg?.apetito ? APETITO[d.seg.apetito] : '-',
        d.seg?.peso != null ? `${fmt(d.seg.peso, 2)} kg` : '-',
      ];
    }),
    { size: 8 },
  );

  /* ---------- Medicación ---------- */
  const meds = md.data.filter((m) => m.estado === 'pendiente' || dias.some((f) => medActivoEn(m, f)));
  const medsDia = (f) => md.data.filter((m) => medActivoEn(m, f));
  if (meds.length) {
    L.titulo('Medicación en el periodo');
    L.tabla(
      [{ t: 'Medicamento', w: 0.24 }, { t: 'Dosis y frecuencia', w: 0.24 }, { t: 'Vía', w: 0.09 },
       { t: 'Periodo', w: 0.17 }, { t: 'Estado', w: 0.12 }, { t: 'Recetado por', w: 0.14 }],
      meds.map((m) => [
        m.nombre + (m.principio ? ` (${m.principio})` : ''),
        [m.dosis, m.frecuencia].filter(Boolean).join(' · '),
        m.via ? VIAS[m.via] || m.via : '',
        m.inicio ? `${fechaCorta(m.inicio)} – ${m.fin ? fechaCorta(m.fin) : '...'}` : '',
        ESTADOS_MED[m.estado]?.corto || m.estado,
        m.prescrito_por || '',
      ]),
      { size: 8 },
    );
    meds.filter((m) => m.instrucciones || m.motivo).forEach((m) => {
      L.texto(`${m.nombre}: ${[m.motivo ? 'Motivo: ' + m.motivo : null, m.instrucciones ? 'Uso: ' + m.instrucciones : null].filter(Boolean).join(' · ')}`, { size: 8.5, color: C.gris, after: 2 });
    });
  }

  /* ---------- Consultas y pruebas ---------- */
  if (consultas.length) {
    L.titulo('Consultas y pruebas del periodo');
    for (const k of consultas) {
      const T = TIPOS_CONSULTA[k.tipo] || TIPOS_CONSULTA.otro;
      L.espacio(40);
      L.texto(`${fechaCorta(k.fecha)}${k.hora ? ' ' + hhmm(k.hora) : ''} · ${T.txt} · ${k.titulo}${k.estado !== 'realizada' ? ' (' + ESTADOS_CONSULTA[k.estado].toLowerCase() + ')' : ''}`, { size: 10, bold: true, after: 1 });
      const meta = [k.profesional, k.centro, k.peso != null ? `peso ${fmt(k.peso, 2)} kg` : null, k.proxima ? `próxima revisión: ${fechaCorta(k.proxima)}` : null].filter(Boolean).join(' · ');
      if (meta) L.texto(meta, { size: 8.5, color: C.gris });
      if (k.resumen) L.texto(k.resumen, { size: 9 });
      if (k.indicaciones) L.texto(`Indicaciones: ${k.indicaciones}`, { size: 9 });
      if (k.valores?.length) {
        L.y -= 3;
        L.tabla(
          [{ t: 'Parámetro', w: 0.3 }, { t: 'Resultado', w: 0.18, align: 'right' }, { t: 'Unidad', w: 0.15 }, { t: 'Referencia', w: 0.22 }, { t: '', w: 0.15 }],
          k.valores.map((v) => {
            const est = estadoValor(v);
            return [v.param, v.valor, v.unidad || '', v.ref || '', est === 'alto' ? 'ALTO' : est === 'bajo' ? 'BAJO' : ''];
          }),
          { size: 8 },
        );
      }
      const adj = adjuntos.filter((a) => a.consulta_id === k.id).map((a) => a.nombre);
      if (adj.length) L.texto(`Adjuntos (en la app): ${adj.join(', ')}`, { size: 8.5, color: C.gris });
      L.y -= 6;
    }
  }

  /* ---------- Detalle por día ---------- */
  L.nuevaPagina();
  L.texto('Detalle por día', { size: 15, bold: true, color: C.primario, after: 2 });

  for (const f of dias) {
    const d = porDia[f];
    const fase = faseInfo[f].fase;
    L.bandaDia(`${fechaLarga(f)}${fase ? '  ·  ' + faseTxt(f) : ''}`);

    const mDia = medsDia(f);
    if (mDia.length) {
      L.texto(`Medicación: ${mDia.map((m) => [m.nombre, m.dosis, m.frecuencia].filter(Boolean).join(' ')).join(' | ')}`, { size: 9, color: C.verde, after: 2 });
    }
    const consDia = consultas.filter((k) => k.fecha === f);
    if (consDia.length) {
      L.texto(`Consultas: ${consDia.map((k) => `${(TIPOS_CONSULTA[k.tipo] || TIPOS_CONSULTA.otro).txt} · ${k.titulo}`).join(' | ')} (detalle arriba)`, { size: 9, color: C.verde, after: 2 });
    }
    if (!d.comidas.length && !d.eventos.length && !d.seg) {
      L.texto('Sin registros este día.', { size: 9, color: C.gris });
      continue;
    }

    // Alimentación
    L.texto('Alimentación', { size: 10, bold: true, after: 2 });
    if (d.comidas.length) {
      L.tabla(
        [{ t: 'Toma', w: 0.07 }, { t: 'Hora', w: 0.08 }, { t: 'Ingredientes (g cocinado)', w: 0.4 },
         { t: 'kcal', w: 0.08, align: 'right' }, { t: 'Grasa', w: 0.08, align: 'right' }, { t: 'Registró / notas', w: 0.29 }],
        d.comidas.map((x) => [
          String(x.toma), hhmm(x.hora),
          Object.entries(x.ingredientes || {}).filter(([, v]) => +v > 0)
            .map(([k, v]) => `${INGREDIENTES[k]?.nombre || k} ${fmt(v)} ${unidadDe(k)}`).join(', '),
          fmt(x.kcal, 0), `${fmt(x.grasa)} g`, [x.autor, x.notas].filter(Boolean).join(' · '),
        ]),
      );
      const tot = totales(d.comidas);
      const F = FASES[fase] || FASES[1];
      const n = nutriDia[f];
      const claves = [...new Set([...Object.keys(F.objetivo), ...Object.keys(tot)])];
      const comp = claves.map((k) => {
        const obj = F.objetivo[k] ?? F.opcionales?.[k];
        return `${INGREDIENTES[k]?.nombre || k}: ${fmt(tot[k] || 0)}${obj !== undefined ? ' / ' + rangoTxt(obj, unidadDe(k)) : ` ${unidadDe(k)} (fuera de pauta)`}`;
      }).join(' · ');
      const nObj = nutricion(objetivoMin(F));
      L.texto(`Total vs pauta — ${comp}`, { size: 8.5, color: C.gris });
      L.texto(`Energía: ${fmt(n.kcal, 0)} kcal (pauta ~ ${fmt(nObj.kcal, 0)}) · grasa ${fmt(n.grasa)} g (${n.pctGrasa} % kcal) · proteína ${fmt(n.prot)} g`, { size: 8.5, color: C.gris, after: 4 });
    } else {
      L.texto('Sin tomas registradas.', { size: 9, color: C.gris, after: 4 });
    }

    // Cacas y vómitos
    L.texto('Deposiciones y vómitos', { size: 10, bold: true, after: 2 });
    if (d.eventos.length) {
      L.tabla(
        [{ t: 'Hora', w: 0.08 }, { t: 'Tipo', w: 0.12 }, { t: 'Detalle', w: 0.3 }, { t: 'Notas', w: 0.32 }, { t: 'Registró', w: 0.12 }, { t: 'Foto', w: 0.06 }],
        d.eventos.map((x) => [hhmm(x.hora), x.tipo === 'heces' ? 'Caca' : 'Vómito', detalleEvento(x), x.notas || '', x.autor || '',
          !fotosDe(x).length ? '' : fallidas.has(x.id) ? `${fotosDe(x).length} (${fallidas.get(x.id)} error)` : String(fotosDe(x).length)]),
      );
    } else {
      L.texto('Sin deposiciones ni vómitos registrados.', { size: 9, color: C.gris, after: 4 });
    }

    // Resumen del día
    if (d.seg) {
      const p = [
        d.seg.apetito ? `Apetito: ${APETITO[d.seg.apetito]}` : null,
        d.seg.peso != null ? `Peso: ${fmt(d.seg.peso, 2)} kg` : null,
        d.seg.protector ? 'Protector hepático: dado' : null,
        d.seg.notas ? `Notas: ${d.seg.notas}` : null,
      ].filter(Boolean);
      if (p.length) L.texto(p.join('  ·  '), { size: 9, after: 4 });
    }

    // Fotos
    const fotos = d.eventos.filter((x) => imagenes.get(x.id)?.length).flatMap((x) => {
      const arr = imagenes.get(x.id);
      return arr.map((img, i) => ({
        img,
        pie: `${hhmm(x.hora)} · ${x.tipo === 'heces' ? 'Caca' : 'Vómito'}${arr.length > 1 ? ` (${i + 1}/${arr.length})` : ''}${detalleEvento(x) ? ' · ' + detalleEvento(x) : ''}`,
      }));
    });
    if (fotos.length) L.fotos(fotos);
  }

  L.pies(`Informe Mika · ${desde} a ${fin} · valores nutricionales aproximados (tablas USDA, alimentos cocidos)`);

  progreso('Guardando PDF…');
  const bytes = await pdf.save();
  return { bytes, nombre: `informe-mika-${desde}_${fin}.pdf`, fotos: totalFotos, fotosFallidas: [...fallidas.values()].reduce((a, b) => a + b, 0) };
}
