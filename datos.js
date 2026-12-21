/* =====================================================================
   DATOS DE LA DIETA (pauta GourmVet · Ornella Ceresi, dic 2026)
   Valores por 100 g de alimento COCIDO (aprox., tablas USDA).
   ===================================================================== */
export const INGREDIENTES = {
  pollo:     { nombre: 'Pechuga de pollo', emoji: '🍗', kcal: 151, grasa: 3.0, prot: 30.5 },
  zanahoria: { nombre: 'Zanahoria',        emoji: '🥕', kcal: 35,  grasa: 0.2, prot: 0.8 },
  calabaza:  { nombre: 'Calabaza',         emoji: '🎃', kcal: 20,  grasa: 0.1, prot: 0.7 },
  patata:    { nombre: 'Patata',           emoji: '🥔', kcal: 86,  grasa: 0.1, prot: 1.7 },
  higado:    { nombre: 'Hígado de pollo',  emoji: '🟤', kcal: 167, grasa: 6.5, prot: 24.5 },
  corazon:   { nombre: 'Corazón de pollo', emoji: '❤️', kcal: 185, grasa: 7.9, prot: 26.4, unidad: 'ud', gPorUd: 6 },
  sopamoro:  { nombre: 'Sopa de moro',     emoji: '🍲', kcal: 30,  grasa: 0.2, prot: 0.7 },
};

// objetivo: número fijo o [mínimo, máximo] (total diario, en cocinado)
export const FASES = {
  1: { titulo: 'Fase 1', dur: [1, 2], durTxt: '1–2 días',
       objetivo: { pollo: 160, zanahoria: 30, calabaza: 50, patata: 40 },
       notas: ['De momento sin vísceras.', 'Las 3 tomas no tienen que ser iguales: si por la mañana come menos, se compensa en las otras.'] },
  2: { titulo: 'Fase 2', dur: [1, 2], durTxt: '1–2 días',
       objetivo: { pollo: 170, zanahoria: 30, calabaza: 50, patata: 50 },
       notas: ['Sin vísceras todavía.'] },
  3: { titulo: 'Fase 3', dur: [2, 3], durTxt: '2–3 días',
       objetivo: { pollo: 180, zanahoria: 50, calabaza: 50, patata: 50 },
       notas: ['Sin vísceras todavía.'] },
  4: { titulo: 'Fase 4', dur: [2, 3], durTxt: '2–3 días (+ reintroducción)',
       objetivo: { pollo: 180, zanahoria: 50, calabaza: 50, patata: 50, higado: [5, 10] },
       opcionales: { corazon: [0, 2] },
       notas: ['Hígado 5 g/día durante 2–3 días; después subir a 10 g/día.', 'Si todo va bien, introducir corazones: 1 al día (si lo tolera, hasta 2).'] },
  5: { titulo: 'Fase 5', dur: [7, 7], durTxt: '1 semana',
       objetivo: { pollo: [160, 170], zanahoria: 50, calabaza: 50, patata: 50, higado: 10, corazon: [1, 2] },
       notas: ['Si no hay corazones algún día, no pasa nada.', 'Si todo va bien, pasar al protector hepático.'] },
  6: { titulo: 'Protector hepático', dur: [28, 32], durTxt: '≈ 4–5 semanas',
       objetivo: { pollo: [160, 170], zanahoria: 50, calabaza: 50, patata: 50, higado: 10, corazon: [1, 2] },
       protector: true,
       notas: ['Prolivet: ½ comprimido cada 2 días durante 1 semana.', 'Si va bien: ½ al día 3–4 días, luego 1 al día durante 3 semanas.',
               'Alternativa: Cardo Mariano + Diente de león y alcachofa (Natural Elements): ½ al día 1 semana y luego 1 al día 3 semanas.',
               'Al terminar: analítica de ALT y revisión con la nutricionista.'] },
};

export const CONSISTENCIA = {
  1: { txt: 'Líquida',    emoji: '💧' },
  2: { txt: 'Muy blanda', emoji: '🫗' },
  3: { txt: 'Blanda',     emoji: '☁️' },
  4: { txt: 'Formada',    emoji: '✅' },
  5: { txt: 'Dura',       emoji: '🪨' },
};
export const COLORES = { normal: 'Marrón normal', oscura: 'Oscura', clara: 'Clara', amarilla: 'Amarillenta', negra: 'Negra' };
export const CONTENIDO_VOMITO = { comida: 'Comida', bilis: 'Bilis / amarillo', espuma: 'Espuma / líquido', hierba: 'Hierba' };
export const COLOR_FASE = { 1: '#efb08f', 2: '#ecc675', 3: '#b7cf8c', 4: '#7fbf9a', 5: '#86afd3', 6: '#b9a0d6' };
export const APETITO = { 1: 'Poco', 2: 'Normal', 3: 'Muy bueno' };
export const TOMAS = [1, 2, 3];

/* =====================================================================
   UTILIDADES
   ===================================================================== */
export const num = (v) => { const n = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };
export const r1 = (n) => Math.round(n * 10) / 10;
export const fmt = (n, d = 1) => Number(n || 0).toLocaleString('es-ES', { maximumFractionDigits: d });
export const hhmm = (t) => (t ? String(t).slice(0, 5) : '');

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const hoyISO = () => iso(new Date());
export function horaAhora() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
export function sumarDias(f, n) {
  const d = new Date(f + 'T12:00:00');
  d.setDate(d.getDate() + n);
  return iso(d);
}
export const diffDias = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 86400000);
export function lunesDe(f) {
  const d = new Date(f + 'T12:00:00');
  return sumarDias(f, -((d.getDay() + 6) % 7));
}
export function finDeMes(mes /* YYYY-MM */) {
  const [y, m] = mes.split('-').map(Number);
  return iso(new Date(y, m, 0, 12));
}
export function fechaLarga(f) {
  const t = new Date(f + 'T12:00:00').toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  return t.charAt(0).toUpperCase() + t.slice(1);
}
export function fechaBonita(f, corta = false) {
  const h = hoyISO();
  if (f === h) return 'Hoy';
  if (f === sumarDias(h, -1)) return 'Ayer';
  if (f === sumarDias(h, 1)) return 'Mañana';
  return new Date(f + 'T12:00:00').toLocaleDateString('es-ES',
    corta ? { weekday: 'short', day: 'numeric', month: 'short' } : { weekday: 'long', day: 'numeric', month: 'long' });
}

export const rango = (obj) => (Array.isArray(obj) ? obj : [obj, obj]);
export const unidadDe = (k) => INGREDIENTES[k]?.unidad || 'g';
export function rangoTxt(obj, unidad = 'g') {
  const [a, b] = rango(obj);
  return a === b ? `${a} ${unidad}` : `${a}–${b} ${unidad}`;
}
export function objetivoMin(F) {
  return Object.fromEntries(Object.entries(F.objetivo).map(([k, v]) => [k, rango(v)[0]]));
}

export function nutricion(ings) {
  let kcal = 0, grasa = 0, prot = 0;
  for (const [k, v] of Object.entries(ings || {})) {
    const ing = INGREDIENTES[k];
    if (!ing) continue;
    const g = ing.unidad === 'ud' ? num(v) * ing.gPorUd : num(v);
    kcal += (g * ing.kcal) / 100;
    grasa += (g * ing.grasa) / 100;
    prot += (g * ing.prot) / 100;
  }
  return { kcal: r1(kcal), grasa: r1(grasa), prot: r1(prot), pctGrasa: kcal ? Math.round((grasa * 9 * 100) / kcal) : 0 };
}
export function totales(comidas) {
  const t = {};
  for (const c of comidas) for (const [k, v] of Object.entries(c.ingredientes || {})) t[k] = (t[k] || 0) + num(v);
  return t;
}

// Texto de detalle de una caca o vómito (sin emojis, sirve también para el PDF)
export function detalleEvento(e) {
  const p = [];
  if (e.tipo === 'heces') {
    if (e.consistencia) p.push(CONSISTENCIA[e.consistencia].txt);
    if (e.color) p.push(COLORES[e.color] || e.color);
    if (e.moco) p.push('moco');
  } else if (e.contenido) {
    p.push(CONTENIDO_VOMITO[e.contenido] || e.contenido);
  }
  if (e.sangre) p.push('sangre');
  return p.join(' · ');
}

export function fechaCorta(f) {
  return new Date(f + 'T12:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
}

/* =====================================================================
   PLAN DE FASES POR FECHAS
   plan = [{ fase, inicio, fin }]
   ===================================================================== */
export function faseDeFecha(plan, f) {
  const ord = [...(plan || [])].sort((a, b) => a.inicio.localeCompare(b.inicio) || a.fase - b.fase);
  if (!ord.length) return { fase: 1, enPlan: false, sinPlan: true };
  const dentro = ord.filter((p) => p.inicio <= f && f <= p.fin).pop();
  if (dentro) {
    return { fase: dentro.fase, enPlan: true, dia: diffDias(dentro.inicio, f) + 1,
             total: diffDias(dentro.inicio, dentro.fin) + 1, inicio: dentro.inicio, fin: dentro.fin };
  }
  const antes = ord.filter((p) => p.inicio <= f).pop();
  if (!antes) return { fase: ord[0].fase, enPlan: false, antesDelPlan: true, empieza: ord[0].inicio };
  return { fase: antes.fase, enPlan: false, despuesDelPlan: f > ord[ord.length - 1].fin };
}

// Reparte las fases seguidas desde una fecha. modo: 'min' (duración corta) o 'max' (larga)
export function planAutomatico(inicio, modo = 'max') {
  let f = inicio;
  return Object.entries(FASES).map(([k, F]) => {
    const d = modo === 'min' ? F.dur[0] : F.dur[1];
    const fila = { fase: +k, inicio: f, fin: sumarDias(f, d - 1) };
    f = sumarDias(f, d);
    return fila;
  });
}

export function textoFase(info) {
  const F = FASES[info.fase];
  if (info.sinPlan) return `${F.titulo} · sin planificar`;
  if (info.enPlan) return `${F.titulo} · día ${info.dia} de ${info.total} (${fechaCorta(info.inicio)} – ${fechaCorta(info.fin)})`;
  if (info.antesDelPlan) return `Antes del plan · empieza el ${fechaCorta(info.empieza)}`;
  return `${F.titulo} · fuera de las fechas del plan`;
}

/* =====================================================================
   CONSULTAS Y PRUEBAS
   ===================================================================== */
export const TIPOS_CONSULTA = {
  veterinario:   { txt: 'Veterinario',   emoji: '🩺' },
  nutricionista: { txt: 'Nutricionista', emoji: '🥗' },
  analitica:     { txt: 'Analítica',     emoji: '🧪' },
  imagen:        { txt: 'Imagen (rx/eco)', emoji: '📷' },
  urgencia:      { txt: 'Urgencia / hospital', emoji: '🚑' },
  otro:          { txt: 'Otro',          emoji: '📌' },
};
export const ESTADOS_CONSULTA = { programada: 'Programada', realizada: 'Realizada', cancelada: 'Cancelada' };

// "1.000" -> 1000 · "0,57" -> 0.57 · ">1.000" -> 1000 · "<0,4" -> 0.4
export function parseNum(v) {
  let t = String(v ?? '').replace(/[<>≤≥~*\s]/g, '').replace(/[^\d.,-]/g, '');
  if (!t) return null;
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
  else t = t.replace(',', '.');
  const n = parseFloat(t);
  return Number.isFinite(n) ? n : null;
}
// "0–153", "3,75 – 10,396", "0-88" -> [min, max]
export function parseRango(ref) {
  const partes = String(ref ?? '').split(/\s*[–—-]\s*/).filter((x) => x.trim() !== '');
  if (partes.length !== 2) return null;
  const a = parseNum(partes[0]), b = parseNum(partes[1]);
  return a === null || b === null ? null : [a, b];
}
// 'alto' | 'bajo' | 'ok' | null
export function estadoValor(v) {
  const r = parseRango(v.ref);
  const n = parseNum(v.valor);
  if (!r || n === null) return null;
  const txt = String(v.valor);
  if (n > r[1] || (txt.includes('>') && n >= r[1])) return 'alto';
  if (n < r[0] || (txt.includes('<') && n <= r[0] && r[0] > 0)) return 'bajo';
  return 'ok';
}
export const claveParam = (p) => String(p || '').trim().toUpperCase().replace(/\s+/g, ' ');
export function tamano(bytes) {
  if (!bytes) return '';
  return bytes > 1048576 ? `${fmt(bytes / 1048576)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/* =====================================================================
   MEDICACIÓN
   ===================================================================== */
export const ESTADOS_MED = {
  pendiente:  { txt: 'Pendiente de empezar', corto: 'Pendiente' },
  activo:     { txt: 'En tratamiento',       corto: 'Activo' },
  finalizado: { txt: 'Finalizado',           corto: 'Finalizado' },
  suspendido: { txt: 'Suspendido',           corto: 'Suspendido' },
};
export const VIAS = { oral: 'Oral', ocular: 'Ocular', otica: 'Ótica', topica: 'Tópica', inyectable: 'Inyectable', otra: 'Otra' };

// ¿Estaba en tratamiento ese día?
export function medActivoEn(m, f) {
  if (m.estado === 'pendiente') return false;
  if (!m.inicio) return m.estado === 'activo';
  if (f < m.inicio) return false;
  if (m.fin) return f <= m.fin;
  return m.estado === 'activo';
}

// Número escrito con coma o punto -> texto con coma para mostrar en un campo
export const aCampo = (v) => (v === null || v === undefined || v === '' ? '' : String(v).replace('.', ','));
// Fotos de un evento (compatibilidad con la v2, que guardaba una sola)
export const fotosDe = (e) => (e?.fotos?.length ? e.fotos : e?.foto_path ? [e.foto_path] : []);
