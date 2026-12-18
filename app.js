import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

/* =====================================================================
   DATOS DE LA DIETA (pauta GourmVet · Ornella Ceresi, dic 2026)
   Valores por 100 g de alimento COCIDO (aprox., tablas USDA).
   ===================================================================== */
const INGREDIENTES = {
  pollo:     { nombre: 'Pechuga de pollo', emoji: '🍗', kcal: 151, grasa: 3.0, prot: 30.5 },
  zanahoria: { nombre: 'Zanahoria',        emoji: '🥕', kcal: 35,  grasa: 0.2, prot: 0.8 },
  calabaza:  { nombre: 'Calabaza',         emoji: '🎃', kcal: 20,  grasa: 0.1, prot: 0.7 },
  patata:    { nombre: 'Patata',           emoji: '🥔', kcal: 86,  grasa: 0.1, prot: 1.7 },
  higado:    { nombre: 'Hígado de pollo',  emoji: '🟤', kcal: 167, grasa: 6.5, prot: 24.5 },
  corazon:   { nombre: 'Corazón de pollo', emoji: '❤️', kcal: 185, grasa: 7.9, prot: 26.4, unidad: 'ud', gPorUd: 6 },
  sopamoro:  { nombre: 'Sopa de moro',     emoji: '🍲', kcal: 30,  grasa: 0.2, prot: 0.7 },
};

// objetivo: número fijo o [mínimo, máximo] (total diario, en cocinado)
const FASES = {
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

const HECES = { 1: '💧 Líquida', 2: '🫗 Muy blanda', 3: '☁️ Blanda', 4: '✅ Formada', 5: '🪨 Dura' };
const APETITO = { 1: 'Poco', 2: 'Normal', 3: 'Muy bueno' };
const TOMAS = [1, 2, 3];

/* =====================================================================
   ESTADO
   ===================================================================== */
const state = {
  user: null,
  fecha: hoyISO(),
  ajustes: { fase: 1, fase_inicio: '2026-12-19' },
  comidas: [],
  seg: null,
  segForm: { heces: null, apetito: null },
  toma: 1,
  editId: null,
  extras: new Set(),
  vista: 'hoy',
};

/* =====================================================================
   UTILIDADES
   ===================================================================== */
const $ = (s) => document.querySelector(s);
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (v) => { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) ? n : 0; };
const r1 = (n) => Math.round(n * 10) / 10;

function hoyISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function sumarDias(iso, n) {
  const d = new Date(iso + 'T12:00:00');
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function diffDias(a, b) {
  return Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 86400000);
}
function fechaBonita(iso, corta = false) {
  const h = hoyISO();
  if (iso === h) return 'Hoy';
  if (iso === sumarDias(h, -1)) return 'Ayer';
  if (iso === sumarDias(h, 1)) return 'Mañana';
  return new Date(iso + 'T12:00:00').toLocaleDateString('es-ES',
    corta ? { weekday: 'short', day: 'numeric', month: 'short' } : { weekday: 'long', day: 'numeric', month: 'long' });
}
function rango(obj) { return Array.isArray(obj) ? obj : [obj, obj]; }
function rangoTxt(obj, unidad = 'g') {
  const [a, b] = rango(obj);
  return a === b ? `${a} ${unidad}` : `${a}–${b} ${unidad}`;
}
function unidadDe(k) { return INGREDIENTES[k]?.unidad || 'g'; }

function nutricion(ings) {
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
function totales(comidas) {
  const t = {};
  for (const c of comidas) for (const [k, v] of Object.entries(c.ingredientes || {})) t[k] = (t[k] || 0) + num(v);
  return t;
}
function faseDelDia(comidas) {
  return comidas.length ? comidas[comidas.length - 1].fase : state.ajustes.fase;
}
function nombreUsuario() {
  const u = state.user;
  return u?.user_metadata?.nombre || (u?.email ? u.email.split('@')[0] : '¿?');
}
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('show'), 2200);
}
function errorMsg(e) {
  console.error(e);
  toast('⚠️ ' + (e?.message || 'Error inesperado'));
}

/* =====================================================================
   AUTENTICACIÓN
   ===================================================================== */
async function iniciar() {
  if (SUPABASE_URL.includes('TU-PROYECTO')) {
    document.body.innerHTML = '<div class="login"><div class="login-card"><div class="logo">⚙️</div><h1>Falta configurar</h1><p class="muted">Edita <b>config.js</b> con la URL y la clave pública de tu proyecto de Supabase.</p></div></div>';
    return;
  }
  const { data } = await sb.auth.getSession();
  sb.auth.onAuthStateChange((_ev, session) => {
    // setTimeout evita el bloqueo de supabase-js al llamar a la BD dentro de este callback
    setTimeout(() => {
      const antes = state.user?.id;
      state.user = session?.user || null;
      if (state.user && antes !== state.user.id) entrarApp();
      if (!state.user) mostrarLogin();
    }, 0);
  });
  state.user = data.session?.user || null;
  state.user ? entrarApp() : mostrarLogin();
}

function mostrarLogin() {
  $('#app').classList.add('hidden');
  $('#login').classList.remove('hidden');
}

$('#login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('#login-error').textContent = '';
  const btn = e.target.querySelector('button');
  btn.disabled = true;
  try {
    const { error } = await sb.auth.signInWithPassword({
      email: $('#login-email').value.trim(),
      password: $('#login-pass').value,
    });
    if (error) {
      console.error(error);
      const m = error.message || '';
      $('#login-error').textContent =
        /invalid login/i.test(m) ? 'Email o contraseña incorrectos' :
        /not confirmed/i.test(m) ? 'El usuario no está confirmado (marca Auto Confirm User en Supabase)' :
        /api key|apikey|jwt/i.test(m) ? 'Clave de Supabase incorrecta en config.js' :
        'Error: ' + m;
    }
  } catch (err) {
    console.error(err);
    $('#login-error').textContent = 'No se pudo conectar con Supabase. Revisa la URL de config.js';
  } finally {
    btn.disabled = false;
  }
});

let appIniciada = false;
async function entrarApp() {
  $('#login').classList.add('hidden');
  $('#app').classList.remove('hidden');
  if (!appIniciada) {
    appIniciada = true;
    prepararUI();
    suscribirTiempoReal();
  }
  await cargarAjustes();
  await cargarDia();
}

/* =====================================================================
   CARGA DE DATOS
   ===================================================================== */
async function cargarAjustes() {
  const { data, error } = await sb.from('ajustes').select('*').eq('id', 1).maybeSingle();
  if (error) return errorMsg(error);
  if (data) state.ajustes = data;
  pintarCabecera();
  pintarPlan();
}

async function cargarDia() {
  const f = state.fecha;
  const [c, s] = await Promise.all([
    sb.from('comidas').select('*').eq('fecha', f).order('toma').order('created_at'),
    sb.from('seguimiento').select('*').eq('fecha', f).maybeSingle(),
  ]);
  if (c.error) return errorMsg(c.error);
  if (s.error) return errorMsg(s.error);
  if (f !== state.fecha) return; // el usuario cambió de día mientras cargaba
  state.comidas = c.data || [];
  state.seg = s.data || null;
  if (!segEditando) state.segForm = { heces: state.seg?.heces ?? null, apetito: state.seg?.apetito ?? null };
  if (!state.editId) state.toma = siguienteToma();
  pintarHoy();
}

function siguienteToma() {
  const hechas = new Set(state.comidas.map((c) => c.toma));
  return TOMAS.find((t) => !hechas.has(t)) || TOMAS[TOMAS.length - 1];
}

let canal;
function suscribirTiempoReal() {
  canal = sb.channel('dieta-mika')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'comidas' }, () => { cargarDia(); if (state.vista === 'historial') cargarHistorial(); })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'seguimiento' }, () => { if (!segEditando) cargarDia(); })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'ajustes' }, () => cargarAjustes().then(cargarDia))
    .subscribe((status) => $('#sync').classList.toggle('off', status !== 'SUBSCRIBED'));
}

/* =====================================================================
   PINTAR: CABECERA
   ===================================================================== */
function pintarCabecera() {
  const { fase, fase_inicio } = state.ajustes;
  const F = FASES[fase];
  const dia = diffDias(fase_inicio, hoyISO()) + 1;
  let txt = F.titulo;
  if (dia >= 1) txt += ` · día ${dia}`;
  else txt += ` · empieza ${fechaBonita(fase_inicio).toLowerCase()}`;
  if (dia > F.dur[1] && FASES[fase + 1]) txt += ' · ¿pasar a la siguiente?';
  $('#fase-badge').textContent = txt;
}

/* =====================================================================
   PINTAR: VISTA HOY
   ===================================================================== */
function pintarHoy() {
  $('#fecha-texto').textContent = fechaBonita(state.fecha);
  $('#fecha-input').value = state.fecha;

  const fase = faseDelDia(state.comidas);
  const F = FASES[fase];
  $('#fase-dia').textContent = `${F.titulo} · ${state.comidas.length}/3 tomas`;

  // Resumen nutricional
  const tot = totales(state.comidas);
  const n = nutricion(tot);
  const nObj = nutricion(Object.fromEntries(Object.entries(F.objetivo).map(([k, v]) => [k, rango(v)[0]])));
  $('#resumen-nutri').innerHTML = `
    <div class="nutri-box"><b>${Math.round(n.kcal)}</b><small>kcal · obj ≈ ${Math.round(nObj.kcal)}</small></div>
    <div class="nutri-box"><b>${n.grasa} g</b><small>grasa · ${n.pctGrasa}% kcal</small></div>
    <div class="nutri-box"><b>${n.prot} g</b><small>proteína</small></div>`;

  // Barras de progreso por ingrediente
  const claves = [...Object.keys(F.objetivo), ...Object.keys(F.opcionales || {}),
    ...Object.keys(tot).filter((k) => !(k in F.objetivo) && !(k in (F.opcionales || {})))];
  $('#progreso').innerHTML = [...new Set(claves)].map((k) => {
    const ing = INGREDIENTES[k];
    if (!ing) return '';
    const u = unidadDe(k);
    const objetivo = F.objetivo[k] ?? F.opcionales?.[k];
    const v = r1(tot[k] || 0);
    if (objetivo === undefined) {
      return `<div class="prog"><div class="prog-top"><span>${ing.emoji} ${ing.nombre}</span><span>${v} ${u} · fuera de pauta</span></div>
              <div class="bar"><div class="high" style="width:100%"></div></div></div>`;
    }
    const [min, max] = rango(objetivo);
    const opcional = !(k in F.objetivo);
    const pct = max ? Math.min(100, (v / max) * 100) : (v ? 100 : 0);
    const cls = v > max * 1.1 ? 'high' : v >= min * 0.9 ? 'ok' : '';
    const falta = v < min ? `<span class="falta"> · faltan ${r1(min - v)}</span>` : '';
    return `<div class="prog"><div class="prog-top"><span>${ing.emoji} ${ing.nombre}${opcional ? ' <small class="muted">(opcional)</small>' : ''}</span>
            <span>${v} / ${rangoTxt(objetivo, u)}${falta}</span></div>
            <div class="bar"><div class="${cls}" style="width:${pct}%"></div></div></div>`;
  }).join('');

  pintarFormToma();
  pintarListaTomas();
  pintarSeguimiento();
  pintarAlerta();
}

function ingredientesForm() {
  const F = FASES[state.editId ? (state.comidas.find((c) => c.id === state.editId)?.fase ?? state.ajustes.fase) : faseDelDia(state.comidas)];
  return [...new Set([...Object.keys(F.objetivo), ...Object.keys(F.opcionales || {}), ...state.extras])];
}

function pintarFormToma() {
  const hechas = new Set(state.comidas.filter((c) => c.id !== state.editId).map((c) => c.toma));
  $('#toma-chips').innerHTML = TOMAS.map((t) =>
    `<button type="button" data-toma="${t}" class="${t === state.toma ? 'active' : ''} ${hechas.has(t) ? 'hecha' : ''}">Toma ${t}${hechas.has(t) ? ' ✓' : ''}</button>`).join('');

  // Conservar lo que ya estuviera escrito
  const previos = leerFormToma();
  const keys = ingredientesForm();
  const F = FASES[faseDelDia(state.comidas)];
  $('#ingredientes-form').innerHTML = keys.map((k) => {
    const ing = INGREDIENTES[k];
    const objetivo = F.objetivo[k] ?? F.opcionales?.[k];
    const sub = objetivo !== undefined ? `día: ${rangoTxt(objetivo, unidadDe(k))}` : 'extra';
    const quitar = state.extras.has(k) ? `<button type="button" class="quitar" data-quitar="${k}">✕</button>` : `<small>${sub}</small>`;
    return `<div class="ing-input">
      <div class="ing-name"><span>${ing.emoji} ${ing.nombre}</span>${quitar}</div>
      <div class="input-unit"><input type="number" min="0" step="${ing.unidad === 'ud' ? 1 : 1}" inputmode="decimal"
        data-ing="${k}" value="${previos[k] ?? ''}" placeholder="0"><span class="unit">${unidadDe(k)}</span></div></div>`;
  }).join('');

  const fuera = Object.keys(INGREDIENTES).filter((k) => !keys.includes(k));
  $('#extra-ing').innerHTML = '<option value="">Elegir ingrediente...</option>' + fuera.map((k) => `<option value="${k}">${INGREDIENTES[k].emoji} ${INGREDIENTES[k].nombre}</option>`).join('');
  $('#btn-extra').classList.toggle('hidden', fuera.length === 0);

  $('#form-titulo').textContent = state.editId ? 'Editar toma' : 'Registrar toma';
  $('#btn-guardar-toma').textContent = state.editId ? 'Guardar cambios' : 'Guardar toma';
  $('#cancelar-edicion').classList.toggle('hidden', !state.editId);
  actualizarPreview();
}

function leerFormToma() {
  const r = {};
  document.querySelectorAll('#ingredientes-form input[data-ing]').forEach((i) => {
    if (i.value !== '') r[i.dataset.ing] = num(i.value);
  });
  return r;
}

function actualizarPreview() {
  const n = nutricion(leerFormToma());
  $('#toma-preview').textContent = n.kcal ? `Esta toma: ≈ ${Math.round(n.kcal)} kcal · ${n.grasa} g grasa` : '';
}

function rellenarSugerido() {
  const F = FASES[faseDelDia(state.comidas)];
  const otras = state.comidas.filter((c) => c.id !== state.editId);
  const tot = totales(otras);
  const restantes = Math.max(1, TOMAS.length - new Set(otras.map((c) => c.toma)).size);
  document.querySelectorAll('#ingredientes-form input[data-ing]').forEach((i) => {
    const k = i.dataset.ing;
    const objetivo = F.objetivo[k];
    if (objetivo === undefined) return;
    const falta = Math.max(0, rango(objetivo)[0] - (tot[k] || 0));
    const v = unidadDe(k) === 'ud' ? Math.ceil(falta / restantes) : Math.round(falta / restantes);
    i.value = v || '';
  });
  actualizarPreview();
}

function pintarListaTomas() {
  if (!state.comidas.length) {
    $('#lista-tomas').innerHTML = '<p class="vacio">Aún no hay tomas este día.</p>';
    return;
  }
  $('#lista-tomas').innerHTML = state.comidas.map((c) => {
    const det = Object.entries(c.ingredientes).filter(([, v]) => num(v) > 0)
      .map(([k, v]) => `${INGREDIENTES[k]?.emoji || ''} ${v} ${unidadDe(k)}`).join(' · ');
    const hora = new Date(c.created_at).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
    return `<div class="toma-item">
      <div><h3>Toma ${c.toma} <small class="muted">· ${Math.round(c.kcal || 0)} kcal · ${c.grasa ?? 0} g grasa</small></h3>
        <p>${det || 'Sin ingredientes'}</p>
        <p>${esc(c.autor)} · ${hora}${c.notas ? ' · ' + esc(c.notas) : ''}</p></div>
      <div class="acciones"><button data-editar="${c.id}" aria-label="Editar">✏️</button><button data-borrar="${c.id}" aria-label="Borrar">🗑️</button></div>
    </div>`;
  }).join('');
}

/* ---------- Seguimiento ---------- */
let segEditando = false;
function pintarSeguimiento() {
  const s = state.seg || {};
  $('#heces-chips').innerHTML = Object.entries(HECES).map(([v, t]) =>
    `<button type="button" data-heces="${v}" class="${state.segForm.heces == v ? 'active' : ''}">${t}</button>`).join('') +
    `<button type="button" data-heces="" class="${state.segForm.heces == null && state.seg ? 'active' : ''}">Sin deposición</button>`;
  $('#apetito-chips').innerHTML = Object.entries(APETITO).map(([v, t]) =>
    `<button type="button" data-apetito="${v}" class="${state.segForm.apetito == v ? 'active' : ''}">${t}</button>`).join('');
  if (!segEditando) {
    $('#seg-moco').checked = !!s.moco;
    $('#seg-vomitos').checked = !!s.vomitos;
    $('#seg-protector').checked = !!s.protector;
    $('#seg-peso').value = s.peso ?? '';
    $('#seg-notas').value = s.notas ?? '';
  }
  const conProtector = FASES[faseDelDia(state.comidas)].protector || FASES[state.ajustes.fase].protector;
  $('#wrap-protector').classList.toggle('hidden', !conProtector);
  $('#seg-autor').textContent = state.seg ? `Último cambio: ${state.seg.autor || ''} · ${new Date(state.seg.updated_at).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' })}` : '';
}

function pintarAlerta() {
  const s = state.seg;
  const a = $('#alerta');
  let html = '';
  if (s?.vomitos) {
    html = '<b>🤢 Vómitos registrados</b>Ayuno, retirar suplementos y dieta de rescate en tomas pequeñas (sopa de moro). Si sigue vomitando, a la clínica.';
  } else if (s?.heces && s.heces <= 2) {
    html = '<b>💧 Heces líquidas o sin forma</b>Ayuno mínimo 8 h y después solo sopa de moro (400–600 g de zanahoria cocida) en 4–5 tomas. Si mejora, al día siguiente ½ dieta sin vísceras + ½ de la sopa.';
  } else if (s?.heces === 3) {
    html = '<b>☁️ Heces blandas</b>Añadir sopa de moro a la comida unos días (pollo 100–150 g + sopa 200–250 g) e ir reduciéndola poco a poco.';
  }
  a.innerHTML = html;
  a.classList.toggle('hidden', !html);
}

/* =====================================================================
   HISTORIAL
   ===================================================================== */
async function cargarHistorial() {
  const desde = sumarDias(hoyISO(), -29);
  const [c, s] = await Promise.all([
    sb.from('comidas').select('fecha,toma,fase,ingredientes').gte('fecha', desde).order('fecha', { ascending: false }),
    sb.from('seguimiento').select('*').gte('fecha', desde),
  ]);
  if (c.error) return errorMsg(c.error);
  if (s.error) return errorMsg(s.error);

  const porDia = {};
  for (const r of c.data) (porDia[r.fecha] ||= { comidas: [], seg: null }).comidas.push(r);
  for (const r of s.data) (porDia[r.fecha] ||= { comidas: [], seg: null }).seg = r;
  const dias = Object.keys(porDia).sort().reverse();

  if (!dias.length) {
    $('#grafico').innerHTML = '';
    $('#lista-historial').innerHTML = '<p class="vacio">Todavía no hay registros.</p>';
    return;
  }

  // Gráfico de kcal de los últimos 14 días
  const ult = Array.from({ length: 14 }, (_, i) => sumarDias(hoyISO(), i - 13));
  const kcals = ult.map((f) => nutricion(totales(porDia[f]?.comidas || [])).kcal);
  const maxK = Math.max(300, ...kcals);
  $('#grafico').innerHTML = `<div class="grafico">${ult.map((f, i) => {
    const sg = porDia[f]?.seg;
    const mal = sg && (sg.vomitos || (sg.heces && sg.heces <= 3));
    return `<div class="${mal ? 'mal' : ''}" style="height:${(kcals[i] / maxK) * 100}%" title="${f}: ${Math.round(kcals[i])} kcal"></div>`;
  }).join('')}</div><div class="grafico-leyenda"><span>kcal · últimos 14 días</span><span>rojo = heces blandas / vómitos</span></div>`;

  $('#lista-historial').innerHTML = dias.map((f) => {
    const d = porDia[f];
    const n = nutricion(totales(d.comidas));
    const fase = d.comidas[0]?.fase;
    const sg = d.seg;
    const extra = [
      fase ? FASES[fase]?.titulo : null,
      `${new Set(d.comidas.map((x) => x.toma)).size} tomas`,
      sg?.heces ? HECES[sg.heces] : null,
      sg?.moco ? 'moco' : null,
      sg?.vomitos ? '🤢 vómitos' : null,
      sg?.peso ? `${sg.peso} kg` : null,
      sg?.protector ? '💊 protector' : null,
    ].filter(Boolean).join(' · ');
    return `<div class="hist-item" data-ir="${f}">
      <span class="f">${fechaBonita(f, true)}</span><span class="k">${Math.round(n.kcal)} kcal · ${n.grasa} g</span>
      <span class="d">${extra}</span></div>`;
  }).join('');
}

async function exportarCSV() {
  const [c, s] = await Promise.all([
    sb.from('comidas').select('*').order('fecha').order('toma'),
    sb.from('seguimiento').select('*').order('fecha'),
  ]);
  if (c.error || s.error) return errorMsg(c.error || s.error);
  const segPorFecha = Object.fromEntries(s.data.map((x) => [x.fecha, x]));
  const ks = Object.keys(INGREDIENTES);
  const cab = ['fecha', 'fase', 'toma', ...ks.map((k) => `${k}_${unidadDe(k)}`), 'kcal', 'grasa_g', 'autor', 'notas_toma', 'heces', 'moco', 'vomitos', 'apetito', 'peso_kg', 'protector', 'notas_dia'];
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const filas = c.data.map((r) => {
    const sg = segPorFecha[r.fecha] || {};
    return [r.fecha, r.fase, r.toma, ...ks.map((k) => r.ingredientes?.[k] ?? ''), r.kcal, r.grasa, r.autor, r.notas,
      sg.heces ? HECES[sg.heces].replace(/^\S+\s/, '') : '', sg.moco ? 'sí' : '', sg.vomitos ? 'sí' : '',
      sg.apetito ? APETITO[sg.apetito] : '', sg.peso ?? '', sg.protector ? 'sí' : '', sg.notas].map(q).join(';');
  });
  // días con seguimiento pero sin comidas
  const conComida = new Set(c.data.map((r) => r.fecha));
  for (const sg of s.data.filter((x) => !conComida.has(x.fecha))) {
    filas.push([sg.fecha, '', '', ...ks.map(() => ''), '', '', sg.autor, '', sg.heces ? HECES[sg.heces].replace(/^\S+\s/, '') : '',
      sg.moco ? 'sí' : '', sg.vomitos ? 'sí' : '', sg.apetito ? APETITO[sg.apetito] : '', sg.peso ?? '', sg.protector ? 'sí' : '', sg.notas].map(q).join(';'));
  }
  const blob = new Blob(['\ufeff' + [cab.join(';'), ...filas].join('\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `dieta-mika-${hoyISO()}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

/* =====================================================================
   PLAN
   ===================================================================== */
function pintarPlan() {
  const { fase, fase_inicio } = state.ajustes;
  $('#fase-select').innerHTML = Object.entries(FASES).map(([k, F]) => `<option value="${k}" ${+k === fase ? 'selected' : ''}>${F.titulo} (${F.durTxt})</option>`).join('');
  $('#fase-inicio').value = fase_inicio;
  $('#nombre-input').value = nombreUsuario();

  $('#plan-fases').innerHTML = Object.entries(FASES).map(([k, F]) => {
    const filas = [...Object.entries(F.objetivo), ...Object.entries(F.opcionales || {})].map(([ing, obj]) => {
      const I = INGREDIENTES[ing];
      const op = F.opcionales && ing in F.opcionales ? ' (opcional)' : '';
      return `<tr><td>${I.emoji} ${I.nombre}${op}</td><td>${rangoTxt(obj, unidadDe(ing))}</td></tr>`;
    }).join('');
    const n = nutricion(Object.fromEntries(Object.entries(F.objetivo).map(([i, v]) => [i, rango(v)[0]])));
    return `<article class="card fase-card ${+k === fase ? 'actual' : ''}">
      <div class="card-head"><h2>${F.titulo}</h2><span class="chip">${F.durTxt}</span></div>
      <table>${filas}</table>
      <p class="hint">≈ ${Math.round(n.kcal)} kcal · ${n.grasa} g grasa al día · repartir en 3 tomas</p>
      <ul>${F.notas.map((x) => `<li>${x}</li>`).join('')}</ul></article>`;
  }).join('');
}

/* =====================================================================
   EVENTOS
   ===================================================================== */
function cambiarVista(v) {
  state.vista = v;
  document.querySelectorAll('.view').forEach((el) => el.classList.toggle('hidden', el.id !== `view-${v}`));
  document.querySelectorAll('.bottom-nav button').forEach((b) => b.classList.toggle('active', b.dataset.view === v));
  window.scrollTo({ top: 0 });
  if (v === 'historial') cargarHistorial();
}

function irAFecha(f) {
  state.fecha = f;
  state.editId = null;
  state.extras.clear();
  segEditando = false;
  document.querySelectorAll('#ingredientes-form input').forEach((i) => (i.value = ''));
  $('#toma-notas').value = '';
  cargarDia();
}

function prepararUI() {
  // Navegación
  document.querySelectorAll('.bottom-nav button').forEach((b) => b.addEventListener('click', () => cambiarVista(b.dataset.view)));
  $('#dia-prev').addEventListener('click', () => irAFecha(sumarDias(state.fecha, -1)));
  $('#dia-next').addEventListener('click', () => irAFecha(sumarDias(state.fecha, 1)));
  $('#fecha-input').addEventListener('change', (e) => e.target.value && irAFecha(e.target.value));

  // Formulario de toma
  $('#toma-chips').addEventListener('click', (e) => {
    const b = e.target.closest('[data-toma]');
    if (!b) return;
    state.toma = +b.dataset.toma;
    pintarFormToma();
  });
  $('#ingredientes-form').addEventListener('input', actualizarPreview);
  $('#ingredientes-form').addEventListener('click', (e) => {
    const b = e.target.closest('[data-quitar]');
    if (!b) return;
    state.extras.delete(b.dataset.quitar);
    pintarFormToma();
  });
  $('#btn-sugerido').addEventListener('click', rellenarSugerido);
  $('#btn-extra').addEventListener('click', () => $('#extra-select').classList.toggle('hidden'));
  $('#extra-ing').addEventListener('change', (e) => {
    if (!e.target.value) return;
    state.extras.add(e.target.value);
    $('#extra-select').classList.add('hidden');
    pintarFormToma();
  });
  $('#cancelar-edicion').addEventListener('click', () => {
    state.editId = null;
    state.extras.clear();
    document.querySelectorAll('#ingredientes-form input').forEach((i) => (i.value = ''));
    $('#toma-notas').value = '';
    state.toma = siguienteToma();
    pintarFormToma();
  });

  $('#toma-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const ings = leerFormToma();
    if (!Object.values(ings).some((v) => v > 0)) return toast('Introduce al menos un ingrediente');
    const n = nutricion(ings);
    const repetida = state.comidas.find((c) => c.toma === state.toma && c.id !== state.editId);
    if (repetida && !confirm(`Ya hay una toma ${state.toma} este día. ¿Guardar otra igualmente?`)) return;

    const fila = {
      fecha: state.fecha, toma: state.toma, ingredientes: ings, kcal: n.kcal, grasa: n.grasa,
      notas: $('#toma-notas').value.trim() || null, autor: nombreUsuario(),
    };
    const btn = $('#btn-guardar-toma');
    btn.disabled = true;
    const res = state.editId
      ? await sb.from('comidas').update(fila).eq('id', state.editId)
      : await sb.from('comidas').insert({ ...fila, fase: state.ajustes.fase });
    btn.disabled = false;
    if (res.error) return errorMsg(res.error);

    toast(state.editId ? 'Toma actualizada ✓' : `Toma ${state.toma} guardada ✓`);
    state.editId = null;
    state.extras.clear();
    document.querySelectorAll('#ingredientes-form input').forEach((i) => (i.value = ''));
    $('#toma-notas').value = '';
    await cargarDia();
  });

  // Editar / borrar tomas
  $('#lista-tomas').addEventListener('click', async (e) => {
    const ed = e.target.closest('[data-editar]');
    const bo = e.target.closest('[data-borrar]');
    if (ed) {
      const c = state.comidas.find((x) => x.id === +ed.dataset.editar);
      if (!c) return;
      state.editId = c.id;
      state.toma = c.toma;
      const F = FASES[c.fase];
      state.extras = new Set(Object.keys(c.ingredientes).filter((k) => !(k in F.objetivo) && !(k in (F.opcionales || {}))));
      pintarFormToma();
      document.querySelectorAll('#ingredientes-form input[data-ing]').forEach((i) => (i.value = c.ingredientes[i.dataset.ing] ?? ''));
      $('#toma-notas').value = c.notas || '';
      actualizarPreview();
      $('#toma-form').scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    if (bo) {
      const c = state.comidas.find((x) => x.id === +bo.dataset.borrar);
      if (!c || !confirm(`¿Borrar la toma ${c.toma}?`)) return;
      const { error } = await sb.from('comidas').delete().eq('id', c.id);
      if (error) return errorMsg(error);
      if (state.editId === c.id) state.editId = null;
      toast('Toma borrada');
      cargarDia();
    }
  });

  // Seguimiento
  $('#heces-chips').addEventListener('click', (e) => {
    const b = e.target.closest('[data-heces]');
    if (!b) return;
    segEditando = true;
    state.segForm.heces = b.dataset.heces === '' ? null : +b.dataset.heces;
    pintarSeguimiento();
  });
  $('#apetito-chips').addEventListener('click', (e) => {
    const b = e.target.closest('[data-apetito]');
    if (!b) return;
    segEditando = true;
    state.segForm.apetito = +b.dataset.apetito;
    pintarSeguimiento();
  });
  $('#seg-form').addEventListener('input', () => (segEditando = true));
  $('#seg-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const peso = $('#seg-peso').value;
    const fila = {
      fecha: state.fecha,
      heces: state.segForm.heces,
      apetito: state.segForm.apetito,
      moco: $('#seg-moco').checked,
      vomitos: $('#seg-vomitos').checked,
      protector: $('#seg-protector').checked,
      peso: peso === '' ? null : num(peso),
      notas: $('#seg-notas').value.trim() || null,
      autor: nombreUsuario(),
      updated_at: new Date().toISOString(),
    };
    const { error } = await sb.from('seguimiento').upsert(fila, { onConflict: 'fecha' });
    if (error) return errorMsg(error);
    segEditando = false;
    toast('Seguimiento guardado ✓');
    cargarDia();
  });

  // Historial
  $('#lista-historial').addEventListener('click', (e) => {
    const it = e.target.closest('[data-ir]');
    if (!it) return;
    irAFecha(it.dataset.ir);
    cambiarVista('hoy');
  });
  $('#btn-csv').addEventListener('click', exportarCSV);

  // Plan
  $('#fase-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fila = { id: 1, fase: +$('#fase-select').value, fase_inicio: $('#fase-inicio').value || hoyISO(), updated_at: new Date().toISOString() };
    const { error } = await sb.from('ajustes').upsert(fila);
    if (error) return errorMsg(error);
    toast(`${FASES[fila.fase].titulo} guardada ✓`);
    await cargarAjustes();
    cargarDia();
  });
  $('#nombre-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const nombre = $('#nombre-input').value.trim();
    if (!nombre) return;
    const { data, error } = await sb.auth.updateUser({ data: { nombre } });
    if (error) return errorMsg(error);
    state.user = data.user;
    toast('Nombre guardado ✓');
  });
  $('#btn-logout').addEventListener('click', async () => {
    await sb.auth.signOut();
    location.reload();
  });

  // Al volver a la app (móvil), refrescar
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && state.user) {
      pintarCabecera();
      cargarDia();
    }
  });
}

iniciar();
