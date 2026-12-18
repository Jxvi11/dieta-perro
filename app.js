import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js?v=5';
import {
  INGREDIENTES, FASES, CONSISTENCIA, COLORES, CONTENIDO_VOMITO, APETITO, TOMAS,
  num, r1, hhmm, hoyISO, horaAhora, sumarDias, diffDias, lunesDe, finDeMes, fechaBonita,
  rango, rangoTxt, unidadDe, objetivoMin, nutricion, totales, detalleEvento,
  COLOR_FASE, faseDeFecha, planAutomatico, textoFase, fechaCorta,
} from './datos.js?v=5';
import { generarInforme } from './informe.js?v=5';
import { initConsultas, cargarConsultas, avisoCitas, consultaAbierta } from './consultas.js?v=5';

export const VERSION = '5 · 18 dic 2026';
window.__appOk = true;

const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// Cualquier error inesperado se muestra en pantalla en vez de "no hacer nada"
window.addEventListener('error', (e) => toast('⚠️ ' + (e.message || 'Error inesperado')));
window.addEventListener('unhandledrejection', (e) => toast('⚠️ ' + (e.reason?.message || 'Error inesperado')));

/* =====================================================================
   ESTADO
   ===================================================================== */
const state = {
  user: null,
  fecha: hoyISO(),
  plan: [],
  calMes: hoyISO().slice(0, 7),
  comidas: [],
  eventos: [],
  seg: null,
  apetito: null,
  toma: 1,
  editId: null,
  extras: new Set(),
  vista: 'hoy',
  ev: null, // formulario de caca/vómito abierto
  informe: { tipo: 'semana', resultado: null },
};
let segEditando = false;

/* =====================================================================
   UTILIDADES DE INTERFAZ
   ===================================================================== */
const $ = (s) => document.querySelector(s);
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Fase planificada para una fecha y fase realmente usada ese día
function infoFase(f = state.fecha) {
  return faseDeFecha(state.plan, f);
}
function faseEfectiva() {
  return state.seg?.fase_hecha ?? infoFase().fase;
}
function nombreUsuario() {
  const u = state.user;
  return u?.user_metadata?.nombre || (u?.email ? u.email.split('@')[0] : '¿?');
}
function toast(msg) {
  const t = $('#toast');
  // Si hay un diálogo abierto, el aviso tiene que ir dentro para verse por encima
  const dlg = document.querySelector('dialog[open]');
  const destino = dlg && !dlg.classList.contains('visor') ? dlg : document.body;
  if (t.parentElement !== destino) destino.appendChild(t);
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('show'), 2400);
}
function errorMsg(e) {
  console.error(e);
  toast('⚠️ ' + (e?.message || 'Error inesperado'));
}

/* ---------- Fotos ---------- */
const urlCache = new Map(); // path -> { url, caduca }
async function urlsFirmadas(paths) {
  const ahora = Date.now();
  const faltan = [...new Set(paths)].filter((p) => !(urlCache.get(p)?.caduca > ahora));
  if (faltan.length) {
    const { data, error } = await sb.storage.from('fotos').createSignedUrls(faltan, 3600);
    if (error) console.warn(error);
    (data || []).forEach((d) => d.signedUrl && urlCache.set(d.path, { url: d.signedUrl, caduca: ahora + 50 * 60 * 1000 }));
  }
  return Object.fromEntries(paths.map((p) => [p, urlCache.get(p)?.url]));
}

async function comprimirImagen(file, max = 1600, calidad = 0.8) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new Error('No se pudo leer la imagen'));
      i.src = url;
    });
    const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * s);
    c.height = Math.round(img.naturalHeight * s);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return await new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('No se pudo comprimir la foto'))), 'image/jpeg', calidad));
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function borrarFoto(path) {
  if (!path) return;
  const { error } = await sb.storage.from('fotos').remove([path]);
  if (error) console.warn('No se pudo borrar la foto', error);
  urlCache.delete(path);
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
    initConsultas({
      sb, toast, errorMsg, nombreUsuario,
      irADia: (f) => { irAFecha(f); cambiarVista('hoy'); },
      alGuardar: () => avisoCitas(state.fecha),
    });
    suscribirTiempoReal();
  }
  await cargarPlan();
  await cargarDia();
}

/* =====================================================================
   CARGA DE DATOS
   ===================================================================== */
async function cargarPlan() {
  const { data, error } = await sb.from('plan_fases').select('*').order('inicio');
  if (error) return errorMsg(error);
  state.plan = data || [];
  pintarCabecera();
  pintarPlan();
}

async function cargarDia() {
  const f = state.fecha;
  const [c, ev, s] = await Promise.all([
    sb.from('comidas').select('*').eq('fecha', f).order('toma').order('hora'),
    sb.from('eventos').select('*').eq('fecha', f).order('hora'),
    sb.from('seguimiento').select('*').eq('fecha', f).maybeSingle(),
  ]);
  for (const r of [c, ev, s]) if (r.error) return errorMsg(r.error);
  if (f !== state.fecha) return; // cambió de día mientras cargaba
  state.comidas = c.data || [];
  state.eventos = ev.data || [];
  state.seg = s.data || null;
  if (!segEditando) state.apetito = state.seg?.apetito ?? null;
  if (!state.editId) state.toma = siguienteToma();
  pintarHoy();
  avisoCitas(f);
}

function siguienteToma() {
  const hechas = new Set(state.comidas.map((c) => c.toma));
  return TOMAS.find((t) => !hechas.has(t)) || TOMAS[TOMAS.length - 1];
}

function suscribirTiempoReal() {
  const recargar = () => { cargarDia(); if (state.vista === 'historial') cargarHistorial(); };
  sb.channel('dieta-mika')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'comidas' }, recargar)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'eventos' }, recargar)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'seguimiento' }, () => { if (!segEditando) recargar(); })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'plan_fases' }, () => cargarPlan().then(cargarDia))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'consultas' }, () => {
      avisoCitas(state.fecha);
      if (state.vista === 'consultas' && !consultaAbierta()) cargarConsultas();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'adjuntos' }, () => {
      if (state.vista === 'consultas' && !consultaAbierta()) cargarConsultas();
    })
    .subscribe((status) => $('#sync').classList.toggle('off', status !== 'SUBSCRIBED'));
}

/* =====================================================================
   CABECERA
   ===================================================================== */
function pintarCabecera() {
  const i = infoFase(hoyISO());
  const F = FASES[i.fase];
  let txt;
  if (i.sinPlan) txt = 'Sin plan de fases';
  else if (i.antesDelPlan) txt = `Fase ${i.fase} · empieza ${fechaBonita(i.empieza).toLowerCase()}`;
  else if (i.enPlan) txt = `${F.titulo} · día ${i.dia} de ${i.total}`;
  else txt = `${F.titulo} · plan terminado`;
  $('#fase-badge').textContent = txt;
  $('#fase-badge').style.background = i.antesDelPlan || i.sinPlan ? '' : COLOR_FASE[i.fase];
  $('#fase-badge').style.color = i.antesDelPlan || i.sinPlan ? '' : '#2f2a25';
}

function pintarFaseDia() {
  const i = infoFase();
  const hecha = state.seg?.fase_hecha ?? null;
  const ef = faseEfectiva();
  $('#fase-dia-card').style.setProperty('--fase-color', COLOR_FASE[ef]);
  $('#fase-dia-plan').textContent = 'Plan: ' + textoFase(i);
  $('#fase-hecha-chips').innerHTML = Object.entries(FASES).map(([k, F]) => {
    const n = +k;
    const activa = hecha ? n === hecha : n === i.fase;
    return `<button type="button" data-fase-hecha="${n}" class="${activa ? 'active' : ''} ${n === i.fase ? 'plan' : ''}"
      style="${activa ? `background:${COLOR_FASE[n]};border-color:${COLOR_FASE[n]};color:#2f2a25` : ''}">${n === 6 ? 'Protector' : F.titulo}</button>`;
  }).join('');
  const est = $('#fase-dia-estado');
  if (hecha && hecha !== i.fase) { est.textContent = `Hecha: ${FASES[hecha].titulo} ≠ plan`; est.className = 'chip aviso'; }
  else if (hecha) { est.textContent = '✓ Según plan'; est.className = 'chip ok'; }
  else { est.textContent = 'Según plan'; est.className = 'chip'; }
}

async function marcarFaseHecha(n) {
  const i = infoFase();
  const actual = state.seg?.fase_hecha ?? null;
  // Tocar la fase ya marcada la desmarca (vuelve a la del plan)
  const nueva = actual === n ? null : n;
  const fase = nueva ?? i.fase;
  const { error } = await sb.from('seguimiento').upsert(
    { fecha: state.fecha, fase_hecha: nueva, autor: nombreUsuario(), updated_at: new Date().toISOString() },
    { onConflict: 'fecha' },
  );
  if (error) return errorMsg(error);
  // Las tomas de ese día pasan a la fase hecha
  if (state.comidas.some((c) => c.fase !== fase)) {
    const r = await sb.from('comidas').update({ fase }).eq('fecha', state.fecha);
    if (r.error) return errorMsg(r.error);
  }
  toast(`${FASES[fase].titulo} para ${fechaBonita(state.fecha).toLowerCase()} ✓`);
  cargarDia();
}

/* =====================================================================
   VISTA HOY
   ===================================================================== */
function pintarHoy() {
  $('#fecha-texto').textContent = fechaBonita(state.fecha);
  $('#fecha-input').value = state.fecha;

  pintarFaseDia();
  const fase = faseEfectiva();
  const F = FASES[fase];
  $('#fase-dia').textContent = `${F.titulo} · ${state.comidas.length}/3 tomas`;

  const tot = totales(state.comidas);
  const n = nutricion(tot);
  const nObj = nutricion(objetivoMin(F));
  $('#resumen-nutri').innerHTML = `
    <div class="nutri-box"><b>${Math.round(n.kcal)}</b><small>kcal · obj ≈ ${Math.round(nObj.kcal)}</small></div>
    <div class="nutri-box"><b>${n.grasa} g</b><small>grasa · ${n.pctGrasa}% kcal</small></div>
    <div class="nutri-box"><b>${n.prot} g</b><small>proteína</small></div>`;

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
  pintarEventos();
  pintarSeguimiento();
  pintarAlerta();
}

/* ---------- Tomas ---------- */
function faseFormulario() {
  if (state.editId) return state.comidas.find((c) => c.id === state.editId)?.fase ?? faseEfectiva();
  return faseEfectiva();
}

function pintarFormToma() {
  const hechas = new Set(state.comidas.filter((c) => c.id !== state.editId).map((c) => c.toma));
  $('#toma-chips').innerHTML = TOMAS.map((t) =>
    `<button type="button" data-toma="${t}" class="${t === state.toma ? 'active' : ''} ${hechas.has(t) ? 'hecha' : ''}">Toma ${t}${hechas.has(t) ? ' ✓' : ''}</button>`).join('');
  if (!$('#toma-hora').value) $('#toma-hora').value = horaAhora();

  const previos = leerFormToma();
  const F = FASES[faseFormulario()];
  const keys = [...new Set([...Object.keys(F.objetivo), ...Object.keys(F.opcionales || {}), ...state.extras])];
  $('#ingredientes-form').innerHTML = keys.map((k) => {
    const ing = INGREDIENTES[k];
    const objetivo = F.objetivo[k] ?? F.opcionales?.[k];
    const sub = objetivo !== undefined ? `día: ${rangoTxt(objetivo, unidadDe(k))}` : 'extra';
    const quitar = state.extras.has(k) ? `<button type="button" class="quitar" data-quitar="${k}">✕</button>` : `<small>${sub}</small>`;
    return `<div class="ing-input">
      <div class="ing-name"><span>${ing.emoji} ${ing.nombre}</span>${quitar}</div>
      <div class="input-unit"><input type="number" min="0" step="1" inputmode="decimal"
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

function limpiarFormToma() {
  state.editId = null;
  state.extras.clear();
  document.querySelectorAll('#ingredientes-form input').forEach((i) => (i.value = ''));
  $('#toma-notas').value = '';
  $('#toma-hora').value = horaAhora();
}

function actualizarPreview() {
  const n = nutricion(leerFormToma());
  $('#toma-preview').textContent = n.kcal ? `Esta toma: ≈ ${Math.round(n.kcal)} kcal · ${n.grasa} g grasa` : '';
}

function rellenarSugerido() {
  const F = FASES[faseFormulario()];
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
    return `<div class="toma-item">
      <div><h3>Toma ${c.toma} <small class="muted">· ${hhmm(c.hora)} · ${Math.round(c.kcal || 0)} kcal · ${c.grasa ?? 0} g grasa</small></h3>
        <p>${det || 'Sin ingredientes'}</p>
        <p>${esc(c.autor)}${c.notas ? ' · ' + esc(c.notas) : ''}</p></div>
      <div class="acciones"><button data-editar="${c.id}" aria-label="Editar">✏️</button><button data-borrar="${c.id}" aria-label="Borrar">🗑️</button></div>
    </div>`;
  }).join('');
}

/* ---------- Cacas y vómitos ---------- */
function pintarEventos() {
  const hz = state.eventos.filter((e) => e.tipo === 'heces').length;
  const vm = state.eventos.filter((e) => e.tipo === 'vomito').length;
  $('#eventos-chip').textContent = `${hz} 💩 · ${vm} 🤢`;

  if (!state.eventos.length) {
    $('#lista-eventos').innerHTML = '<p class="vacio">Sin registros este día.</p>';
    return;
  }
  $('#lista-eventos').innerHTML = state.eventos.map((e) => {
    const esCaca = e.tipo === 'heces';
    const tags = [];
    if (esCaca && e.consistencia) {
      const C = CONSISTENCIA[e.consistencia];
      tags.push(`<span class="tag ${e.consistencia <= 3 ? 'mal' : e.consistencia === 4 ? 'bien' : ''}">${C.emoji} ${C.txt}</span>`);
    }
    if (esCaca && e.color) tags.push(`<span class="tag">${esc(COLORES[e.color] || e.color)}</span>`);
    if (!esCaca && e.contenido) tags.push(`<span class="tag">${esc(CONTENIDO_VOMITO[e.contenido] || e.contenido)}</span>`);
    if (e.moco) tags.push('<span class="tag mal">Moco</span>');
    if (e.sangre) tags.push('<span class="tag mal">Sangre</span>');
    const thumb = e.foto_path
      ? `<button class="ev-thumb" data-foto="${esc(e.foto_path)}" data-pie="${esc(hhmm(e.hora) + ' · ' + (esCaca ? 'Caca' : 'Vómito'))}"><img alt="" data-path="${esc(e.foto_path)}"></button>`
      : `<div class="ev-thumb">${esCaca ? '💩' : '🤢'}</div>`;
    return `<div class="ev-item">
      ${thumb}
      <div class="ev-body">
        <h3>${esCaca ? 'Caca' : 'Vómito'} · ${hhmm(e.hora)}</h3>
        <div class="tags">${tags.join('')}</div>
        <p>${esc(e.autor)}${e.notas ? ' · ' + esc(e.notas) : ''}</p>
      </div>
      <div class="acciones"><button data-ev-editar="${e.id}" aria-label="Editar">✏️</button><button data-ev-borrar="${e.id}" aria-label="Borrar">🗑️</button></div>
    </div>`;
  }).join('');

  const paths = state.eventos.map((e) => e.foto_path).filter(Boolean);
  if (paths.length) {
    urlsFirmadas(paths).then((urls) => {
      document.querySelectorAll('#lista-eventos img[data-path]').forEach((img) => {
        if (urls[img.dataset.path]) img.src = urls[img.dataset.path];
      });
    });
  }
}

function abrirEvento(tipo, ev = null) {
  state.ev = {
    id: ev?.id ?? null,
    original: ev,
    tipo: ev?.tipo ?? tipo,
    consistencia: ev?.consistencia ?? null,
    color: ev?.color ?? null,
    contenido: ev?.contenido ?? null,
    fotoFile: null,
    fotoQuitar: false,
  };
  $('#ev-hora').value = ev ? hhmm(ev.hora) : (state.fecha === hoyISO() ? horaAhora() : '12:00');
  $('#ev-moco').checked = !!ev?.moco;
  $('#ev-sangre').checked = !!ev?.sangre;
  $('#ev-notas').value = ev?.notas ?? '';
  $('#ev-foto').value = '';
  $('#ev-borrar').classList.toggle('hidden', !ev);
  const prev = $('#ev-foto-preview');
  prev.classList.add('hidden');
  prev.removeAttribute('src');
  if (ev?.foto_path) {
    urlsFirmadas([ev.foto_path]).then((u) => {
      if (state.ev?.id === ev.id && !state.ev.fotoFile && !state.ev.fotoQuitar && u[ev.foto_path]) {
        prev.src = u[ev.foto_path];
        prev.classList.remove('hidden');
      }
    });
  }
  pintarFormEvento();
  $('#ev-dialog').showModal();
}

function pintarFormEvento() {
  const f = state.ev;
  const esCaca = f.tipo === 'heces';
  $('#ev-titulo').textContent = `${f.id ? 'Editar' : 'Nuevo'} registro · ${fechaBonita(f.original?.fecha || state.fecha)}`;
  $('#ev-tipo').innerHTML = `<button type="button" data-tipo="heces" class="${esCaca ? 'active' : ''}">💩 Caca</button>
    <button type="button" data-tipo="vomito" class="${!esCaca ? 'active' : ''}">🤢 Vómito</button>`;
  $('#ev-campos-heces').classList.toggle('hidden', !esCaca);
  $('#ev-campos-vomito').classList.toggle('hidden', esCaca);
  $('#ev-wrap-moco').classList.toggle('hidden', !esCaca);
  $('#ev-consistencia').innerHTML = Object.entries(CONSISTENCIA).map(([v, c]) =>
    `<button type="button" data-cons="${v}" class="${f.consistencia == v ? 'active' : ''}">${c.emoji} ${c.txt}</button>`).join('');
  $('#ev-color').innerHTML = Object.entries(COLORES).map(([v, t]) =>
    `<button type="button" data-color="${v}" class="${f.color === v ? 'active' : ''}">${t}</button>`).join('');
  $('#ev-contenido').innerHTML = Object.entries(CONTENIDO_VOMITO).map(([v, t]) =>
    `<button type="button" data-cont="${v}" class="${f.contenido === v ? 'active' : ''}">${t}</button>`).join('');
  const hayFoto = f.fotoFile || (f.original?.foto_path && !f.fotoQuitar);
  $('#ev-foto-quitar').classList.toggle('hidden', !hayFoto);
}

async function guardarEvento(e) {
  e.preventDefault();
  const f = state.ev;
  if (!f) return;
  const esCaca = f.tipo === 'heces';
  if (esCaca && !f.consistencia) return toast('Elige la consistencia');
  const hora = $('#ev-hora').value;
  if (!hora) return toast('Indica la hora');

  const btn = $('#ev-guardar');
  btn.disabled = true;
  btn.textContent = f.fotoFile ? 'Subiendo foto…' : 'Guardando…';
  const fecha = f.original?.fecha || state.fecha;
  const fotoVieja = f.original?.foto_path || null;
  let fotoNueva = null;
  try {
    let foto_path = fotoVieja;
    if (f.fotoFile) {
      const blob = await comprimirImagen(f.fotoFile);
      fotoNueva = `${fecha}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
      const { error } = await sb.storage.from('fotos').upload(fotoNueva, blob, { contentType: 'image/jpeg' });
      if (error) { fotoNueva = null; throw error; }
      foto_path = fotoNueva;
    } else if (f.fotoQuitar) {
      foto_path = null;
    }

    const fila = {
      fecha, hora, tipo: f.tipo,
      consistencia: esCaca ? f.consistencia : null,
      color: esCaca ? f.color : null,
      contenido: esCaca ? null : f.contenido,
      moco: esCaca && $('#ev-moco').checked,
      sangre: $('#ev-sangre').checked,
      notas: $('#ev-notas').value.trim() || null,
      foto_path,
      updated_at: new Date().toISOString(),
    };
    const res = f.id
      ? await sb.from('eventos').update(fila).eq('id', f.id)
      : await sb.from('eventos').insert({ ...fila, autor: nombreUsuario() });
    if (res.error) throw res.error;

    if (fotoVieja && fotoVieja !== foto_path) await borrarFoto(fotoVieja);
    $('#ev-dialog').close();
    toast(f.id ? 'Registro actualizado ✓' : `${esCaca ? 'Caca' : 'Vómito'} guardado ✓`);
    state.ev = null;
    cargarDia();
  } catch (err) {
    if (fotoNueva) await borrarFoto(fotoNueva);
    errorMsg(err);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Guardar';
  }
}

async function borrarEvento(ev) {
  if (!ev || !confirm(`¿Borrar ${ev.tipo === 'heces' ? 'la caca' : 'el vómito'} de las ${hhmm(ev.hora)}${ev.foto_path ? ' y su foto' : ''}?`)) return false;
  const { error } = await sb.from('eventos').delete().eq('id', ev.id);
  if (error) { errorMsg(error); return false; }
  await borrarFoto(ev.foto_path);
  toast('Registro borrado');
  cargarDia();
  return true;
}

/* ---------- Resumen del día ---------- */
function pintarSeguimiento() {
  const s = state.seg || {};
  $('#apetito-chips').innerHTML = Object.entries(APETITO).map(([v, t]) =>
    `<button type="button" data-apetito="${v}" class="${state.apetito == v ? 'active' : ''}">${t}</button>`).join('');
  if (!segEditando) {
    $('#seg-protector').checked = !!s.protector;
    $('#seg-peso').value = s.peso ?? '';
    $('#seg-notas').value = s.notas ?? '';
  }
  const conProtector = FASES[faseEfectiva()].protector || s.protector;
  $('#wrap-protector').classList.toggle('hidden', !conProtector);
  $('#btn-borrar-seg').classList.toggle('hidden', !state.seg);
  $('#seg-autor').textContent = state.seg ? `Último cambio: ${state.seg.autor || ''} · ${new Date(state.seg.updated_at).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' })}` : '';
}

function pintarAlerta() {
  const vom = state.eventos.filter((e) => e.tipo === 'vomito');
  const cons = state.eventos.filter((e) => e.tipo === 'heces' && e.consistencia).map((e) => e.consistencia);
  const peor = cons.length ? Math.min(...cons) : null;
  let html = '';
  if (vom.length) {
    html = `<b>🤢 ${vom.length === 1 ? '1 vómito' : vom.length + ' vómitos'} hoy</b>Ayuno, retirar suplementos y dieta de rescate en tomas pequeñas (sopa de moro). Si sigue vomitando, a la clínica.`;
  } else if (peor && peor <= 2) {
    html = '<b>💧 Heces líquidas o sin forma</b>Ayuno mínimo 8 h y después solo sopa de moro (400–600 g de zanahoria cocida) en 4–5 tomas. Si mejora, al día siguiente ½ dieta sin vísceras + ½ de la sopa.';
  } else if (peor === 3) {
    html = '<b>☁️ Heces blandas</b>Añadir sopa de moro a la comida unos días (pollo 100–150 g + sopa 200–250 g) e ir reduciéndola poco a poco.';
  }
  const a = $('#alerta');
  a.innerHTML = html;
  a.classList.toggle('hidden', !html);
}

/* =====================================================================
   HISTORIAL
   ===================================================================== */
async function cargarHistorial() {
  const desde = sumarDias(hoyISO(), -29);
  const [c, ev, s] = await Promise.all([
    sb.from('comidas').select('fecha,toma,fase,ingredientes').gte('fecha', desde).order('fecha', { ascending: false }),
    sb.from('eventos').select('fecha,tipo,consistencia,moco,sangre').gte('fecha', desde),
    sb.from('seguimiento').select('*').gte('fecha', desde),
  ]);
  for (const r of [c, ev, s]) if (r.error) return errorMsg(r.error);

  const porDia = {};
  const dia = (f) => (porDia[f] ||= { comidas: [], eventos: [], seg: null });
  c.data.forEach((r) => dia(r.fecha).comidas.push(r));
  ev.data.forEach((r) => dia(r.fecha).eventos.push(r));
  s.data.forEach((r) => (dia(r.fecha).seg = r));
  const dias = Object.keys(porDia).sort().reverse();

  if (!dias.length) {
    $('#grafico').innerHTML = '';
    $('#lista-historial').innerHTML = '<p class="vacio">Todavía no hay registros.</p>';
    return;
  }

  const malo = (d) => d && d.eventos.some((e) => e.tipo === 'vomito' || (e.tipo === 'heces' && e.consistencia && e.consistencia <= 3));
  const ult = Array.from({ length: 14 }, (_, i) => sumarDias(hoyISO(), i - 13));
  const kcals = ult.map((f) => nutricion(totales(porDia[f]?.comidas || [])).kcal);
  const maxK = Math.max(300, ...kcals);
  $('#grafico').innerHTML = `<div class="grafico">${ult.map((f, i) =>
    `<div class="${malo(porDia[f]) ? 'mal' : ''}" style="height:${(kcals[i] / maxK) * 100}%" title="${f}: ${Math.round(kcals[i])} kcal"></div>`).join('')}</div>
    <div class="grafico-leyenda"><span>kcal · últimos 14 días</span><span>rojo = heces blandas / vómitos</span></div>`;

  $('#lista-historial').innerHTML = dias.map((f) => {
    const d = porDia[f];
    const n = nutricion(totales(d.comidas));
    const hz = d.eventos.filter((e) => e.tipo === 'heces');
    const vm = d.eventos.filter((e) => e.tipo === 'vomito').length;
    const cons = hz.map((e) => e.consistencia).filter(Boolean);
    const extra = [
      FASES[d.seg?.fase_hecha ?? (d.comidas[0]?.fase || faseDeFecha(state.plan, f).fase)]?.titulo,
      `${new Set(d.comidas.map((x) => x.toma)).size} tomas`,
      hz.length ? `${hz.length} 💩${cons.length ? ' (peor: ' + CONSISTENCIA[Math.min(...cons)].txt.toLowerCase() + ')' : ''}` : null,
      hz.some((e) => e.moco) ? 'moco' : null,
      d.eventos.some((e) => e.sangre) ? 'sangre' : null,
      vm ? `${vm} 🤢` : null,
      d.seg?.peso ? `${d.seg.peso} kg` : null,
      d.seg?.protector ? '💊' : null,
    ].filter(Boolean).join(' · ');
    return `<div class="hist-item" data-ir="${f}">
      <span class="f">${fechaBonita(f, true)}</span><span class="k">${Math.round(n.kcal)} kcal · ${n.grasa} g</span>
      <span class="d">${extra}</span></div>`;
  }).join('');
}

async function exportarCSV() {
  const [c, ev, s] = await Promise.all([
    sb.from('comidas').select('*').order('fecha').order('toma'),
    sb.from('eventos').select('*').order('fecha').order('hora'),
    sb.from('seguimiento').select('*').order('fecha'),
  ]);
  for (const r of [c, ev, s]) if (r.error) return errorMsg(r.error);
  const ks = Object.keys(INGREDIENTES);
  const cab = ['fecha', 'hora', 'registro', 'fase', 'toma', ...ks.map((k) => `${k}_${unidadDe(k)}`), 'kcal', 'grasa_g',
    'detalle', 'apetito', 'peso_kg', 'protector', 'foto', 'autor', 'notas'];
  const vacioIng = ks.map(() => '');
  const filas = [
    ...c.data.map((r) => [r.fecha, hhmm(r.hora), 'toma', r.fase, r.toma, ...ks.map((k) => r.ingredientes?.[k] ?? ''), r.kcal, r.grasa, '', '', '', '', '', r.autor, r.notas]),
    ...ev.data.map((r) => [r.fecha, hhmm(r.hora), r.tipo === 'heces' ? 'caca' : 'vómito', '', '', ...vacioIng, '', '', detalleEvento(r), '', '', '', r.foto_path ? 'sí' : '', r.autor, r.notas]),
    ...s.data.map((r) => [r.fecha, '', 'resumen día', '', '', ...vacioIng, '', '', '', r.apetito ? APETITO[r.apetito] : '', r.peso ?? '', r.protector ? 'sí' : '', '', r.autor, r.notas]),
  ].sort((a, b) => (a[0] + a[1]).localeCompare(b[0] + b[1]));
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const blob = new Blob(['\ufeff' + [cab, ...filas].map((f) => f.map(q).join(';')).join('\n')], { type: 'text/csv;charset=utf-8' });
  descargar(blob, `dieta-mika-${hoyISO()}.csv`);
}

function descargar(blob, nombre) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

/* ---------- Informe PDF ---------- */
function periodoInforme() {
  const t = state.informe.tipo;
  if (t === 'semana') {
    const d = $('#inf-dia').value || hoyISO();
    const desde = lunesDe(d);
    const hasta = sumarDias(desde, 6);
    const fmtC = (f) => new Date(f + 'T12:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
    return { desde, hasta, titulo: `semana del ${fmtC(desde)} al ${fmtC(hasta)}` };
  }
  if (t === 'mes') {
    const m = $('#inf-mes-input').value || hoyISO().slice(0, 7);
    const nombre = new Date(m + '-15T12:00:00').toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });
    return { desde: `${m}-01`, hasta: finDeMes(m), titulo: `informe mensual de ${nombre}` };
  }
  const desde = $('#inf-desde').value || sumarDias(hoyISO(), -6);
  const hasta = $('#inf-hasta').value || hoyISO();
  return desde <= hasta
    ? { desde, hasta, titulo: 'informe por fechas' }
    : { desde: hasta, hasta: desde, titulo: 'informe por fechas' };
}

function pintarInforme() {
  const t = state.informe.tipo;
  document.querySelectorAll('#inf-tipo button').forEach((b) => b.classList.toggle('active', b.dataset.inf === t));
  ['semana', 'mes', 'rango'].forEach((k) => $(`#inf-${k}`).classList.toggle('hidden', k !== t));
  const p = periodoInforme();
  const fmtL = (f) => new Date(f + 'T12:00:00').toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  $('#inf-periodo').textContent = `Periodo: ${fmtL(p.desde)} → ${fmtL(p.hasta)}`;
}

async function crearInforme() {
  const btn = $('#btn-informe');
  const p = periodoInforme();
  btn.disabled = true;
  $('#inf-listo').classList.add('hidden');
  state.informe.resultado = null;
  try {
    const { bytes, nombre, fotos, fotosFallidas } = await generarInforme(sb, {
      ...p,
      conFotos: $('#inf-fotos').checked,
      progreso: (t) => ($('#inf-estado').textContent = t),
    });
    const blob = new Blob([bytes], { type: 'application/pdf' });
    state.informe.resultado = { blob, nombre };
    $('#inf-estado').textContent = `✅ ${nombre} · ${fotos} foto${fotos === 1 ? '' : 's'} · ${Math.max(1, Math.round(blob.size / 1024))} KB`
      + (fotosFallidas ? ` · ⚠️ ${fotosFallidas} foto(s) no se pudieron descargar` : '');
    $('#inf-listo').classList.remove('hidden');
    const archivo = new File([blob], nombre, { type: 'application/pdf' });
    $('#inf-compartir').classList.toggle('hidden', !(navigator.canShare && navigator.canShare({ files: [archivo] })));
    descargar(blob, nombre);
  } catch (err) {
    $('#inf-estado').textContent = '';
    errorMsg(err);
  } finally {
    btn.disabled = false;
  }
}

/* =====================================================================
   PLAN
   ===================================================================== */
function pintarPlan() {
  const hoyInfo = infoFase(hoyISO());
  $('#nombre-input').value = nombreUsuario();
  $('#version').textContent = `Versión ${VERSION}`;
  if (!$('#plan-auto-inicio').value) $('#plan-auto-inicio').value = state.plan[0]?.inicio || '2026-12-19';
  pintarFilasPlan(state.plan);

  $('#plan-fases').innerHTML = Object.entries(FASES).map(([k, F]) => {
    const filas = [...Object.entries(F.objetivo), ...Object.entries(F.opcionales || {})].map(([ing, obj]) => {
      const I = INGREDIENTES[ing];
      const op = F.opcionales && ing in F.opcionales ? ' (opcional)' : '';
      return `<tr><td>${I.emoji} ${I.nombre}${op}</td><td>${rangoTxt(obj, unidadDe(ing))}</td></tr>`;
    }).join('');
    const n = nutricion(objetivoMin(F));
    const p = state.plan.find((x) => x.fase === +k);
    const fechas = p ? `${fechaCorta(p.inicio)} – ${fechaCorta(p.fin)}` : F.durTxt;
    return `<article class="card fase-card ${hoyInfo.enPlan && +k === hoyInfo.fase ? 'actual' : ''}">
      <div class="card-head"><h2><span class="dot-fase" style="background:${COLOR_FASE[k]}"></span>${F.titulo}</h2><span class="chip">${fechas}</span></div>
      <table>${filas}</table>
      <p class="hint">≈ ${Math.round(n.kcal)} kcal · ${n.grasa} g grasa al día · repartir en 3 tomas · duración pautada: ${F.durTxt}</p>
      <ul>${F.notas.map((x) => `<li>${x}</li>`).join('')}</ul></article>`;
  }).join('');
  if (state.vista === 'plan') pintarCalendario();
}

function pintarFilasPlan(plan) {
  $('#plan-filas').innerHTML = Object.entries(FASES).map(([k, F]) => {
    const p = plan.find((x) => x.fase === +k) || {};
    const dias = p.inicio && p.fin ? diffDias(p.inicio, p.fin) + 1 : null;
    return `<div class="plan-fila" data-fase="${k}">
      <div class="plan-nombre"><span><span class="dot-fase" style="background:${COLOR_FASE[k]}"></span>${F.titulo}</span>
        <small>${dias ? `${dias} día${dias > 1 ? 's' : ''} · ` : ''}pauta: ${F.durTxt}</small></div>
      <label>Inicio <input type="date" data-plan="inicio" value="${p.inicio || ''}"></label>
      <label>Fin <input type="date" data-plan="fin" value="${p.fin || ''}"></label>
    </div>`;
  }).join('');
  const ult = [...plan].sort((a, b) => a.fin.localeCompare(b.fin)).pop();
  $('#plan-resumen').textContent = ult ? `El plan termina el ${fechaCorta(ult.fin)}. Después: analítica de ALT y revisión.` : 'Aún no hay plan guardado.';
}

function leerFilasPlan() {
  return [...document.querySelectorAll('#plan-filas .plan-fila')].map((el) => ({
    fase: +el.dataset.fase,
    inicio: el.querySelector('[data-plan="inicio"]').value,
    fin: el.querySelector('[data-plan="fin"]').value,
  }));
}

async function guardarPlan(e) {
  e.preventDefault();
  const filas = leerFilasPlan();
  const completas = filas.filter((f) => f.inicio && f.fin);
  const malas = filas.filter((f) => (f.inicio && !f.fin) || (!f.inicio && f.fin) || (f.inicio && f.fin && f.fin < f.inicio));
  if (malas.length) return toast(`Revisa las fechas de ${malas.map((f) => FASES[f.fase].titulo).join(', ')}`);
  const ord = [...completas].sort((a, b) => a.inicio.localeCompare(b.inicio));
  for (let i = 1; i < ord.length; i++) {
    if (ord[i].inicio <= ord[i - 1].fin && !confirm(`${FASES[ord[i - 1].fase].titulo} y ${FASES[ord[i].fase].titulo} se solapan. ¿Guardar igualmente?`)) return;
  }
  const ahora = new Date().toISOString();
  if (completas.length) {
    const { error } = await sb.from('plan_fases').upsert(completas.map((f) => ({ ...f, updated_at: ahora })), { onConflict: 'fase' });
    if (error) return errorMsg(error);
  }
  const vacias = filas.filter((f) => !f.inicio && !f.fin).map((f) => f.fase);
  if (vacias.length) {
    const { error } = await sb.from('plan_fases').delete().in('fase', vacias);
    if (error) return errorMsg(error);
  }
  toast('Plan guardado ✓');
  await cargarPlan();
  cargarDia();
}

async function pintarCalendario() {
  const mes = state.calMes;
  const [y, m] = mes.split('-').map(Number);
  const desde = `${mes}-01`;
  const hasta = finDeMes(mes);
  $('#cal-titulo').textContent = new Date(y, m - 1, 15).toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });

  const [c, ev, s] = await Promise.all([
    sb.from('comidas').select('fecha').gte('fecha', desde).lte('fecha', hasta),
    sb.from('eventos').select('fecha').gte('fecha', desde).lte('fecha', hasta),
    sb.from('seguimiento').select('fecha,fase_hecha').gte('fecha', desde).lte('fecha', hasta),
  ]);
  for (const r of [c, ev, s]) if (r.error) return errorMsg(r.error);
  if (mes !== state.calMes) return;
  const conDatos = new Set([...c.data, ...ev.data].map((x) => x.fecha));
  const hechas = Object.fromEntries(s.data.filter((x) => x.fase_hecha).map((x) => [x.fecha, x.fase_hecha]));

  const offset = (new Date(y, m - 1, 1).getDay() + 6) % 7;
  const nDias = +hasta.slice(8);
  const hoy = hoyISO();
  let html = ['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((d) => `<div class="dow">${d}</div>`).join('');
  html += '<button class="vacio" disabled></button>'.repeat(offset);
  for (let d = 1; d <= nDias; d++) {
    const f = `${mes}-${String(d).padStart(2, '0')}`;
    const info = faseDeFecha(state.plan, f);
    const hecha = hechas[f];
    const fase = hecha ?? (info.enPlan ? info.fase : null);
    const cls = [f === hoy ? 'hoy' : '', hecha && info.enPlan && hecha !== info.fase ? 'distinta' : ''].join(' ');
    const titulo = `${f}${info.enPlan ? ' · plan: ' + FASES[info.fase].titulo : ''}${hecha ? ' · hecha: ' + FASES[hecha].titulo : ''}`;
    html += `<button class="${cls}" data-cal="${f}" title="${titulo}" style="${fase ? `background:${COLOR_FASE[fase]}` : ''}">${d}${conDatos.has(f) ? '<span class="reg">●</span>' : ''}</button>`;
  }
  $('#cal').innerHTML = html;
  $('#cal-leyenda').innerHTML = Object.entries(FASES).map(([k, F]) =>
    `<span><span class="dot-fase" style="background:${COLOR_FASE[k]}"></span>${F.titulo}</span>`).join('');
}

/* =====================================================================
   EVENTOS DE LA INTERFAZ
   ===================================================================== */
function cambiarVista(v) {
  state.vista = v;
  document.querySelectorAll('.view').forEach((el) => el.classList.toggle('hidden', el.id !== `view-${v}`));
  document.querySelectorAll('.bottom-nav button').forEach((b) => b.classList.toggle('active', b.dataset.view === v));
  window.scrollTo({ top: 0 });
  if (v === 'historial') { pintarInforme(); cargarHistorial(); }
  if (v === 'plan') pintarCalendario();
  if (v === 'consultas') cargarConsultas();
}

function irAFecha(f) {
  state.fecha = f;
  limpiarFormToma();
  segEditando = false;
  cargarDia();
}

function prepararUI() {
  // Navegación
  document.querySelectorAll('.bottom-nav button').forEach((b) => b.addEventListener('click', () => cambiarVista(b.dataset.view)));
  $('#dia-prev').addEventListener('click', () => irAFecha(sumarDias(state.fecha, -1)));
  $('#dia-next').addEventListener('click', () => irAFecha(sumarDias(state.fecha, 1)));
  $('#fecha-input').addEventListener('change', (e) => e.target.value && irAFecha(e.target.value));

  /* ---------- Tomas ---------- */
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
    limpiarFormToma();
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
      fecha: state.fecha, toma: state.toma, hora: $('#toma-hora').value || horaAhora(),
      ingredientes: ings, kcal: n.kcal, grasa: n.grasa, notas: $('#toma-notas').value.trim() || null,
    };
    const btn = $('#btn-guardar-toma');
    btn.disabled = true;
    const editando = state.editId;
    const res = editando
      ? await sb.from('comidas').update(fila).eq('id', editando)
      : await sb.from('comidas').insert({ ...fila, fase: faseEfectiva(), autor: nombreUsuario() });
    btn.disabled = false;
    if (res.error) return errorMsg(res.error);

    toast(editando ? 'Toma actualizada ✓' : `Toma ${state.toma} guardada ✓`);
    limpiarFormToma();
    await cargarDia();
  });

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
      $('#toma-hora').value = hhmm(c.hora) || horaAhora();
      actualizarPreview();
      $('#toma-form').scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    if (bo) {
      const c = state.comidas.find((x) => x.id === +bo.dataset.borrar);
      if (!c || !confirm(`¿Borrar la toma ${c.toma}?`)) return;
      const { error } = await sb.from('comidas').delete().eq('id', c.id);
      if (error) return errorMsg(error);
      if (state.editId === c.id) limpiarFormToma();
      toast('Toma borrada');
      cargarDia();
    }
  });

  /* ---------- Cacas y vómitos ---------- */
  $('#btn-nueva-caca').addEventListener('click', () => abrirEvento('heces'));
  $('#btn-nuevo-vomito').addEventListener('click', () => abrirEvento('vomito'));
  $('#lista-eventos').addEventListener('click', (e) => {
    const ed = e.target.closest('[data-ev-editar]');
    const bo = e.target.closest('[data-ev-borrar]');
    const ft = e.target.closest('[data-foto]');
    if (ed) abrirEvento(null, state.eventos.find((x) => x.id === +ed.dataset.evEditar));
    if (bo) borrarEvento(state.eventos.find((x) => x.id === +bo.dataset.evBorrar));
    if (ft) {
      urlsFirmadas([ft.dataset.foto]).then((u) => {
        if (!u[ft.dataset.foto]) return toast('No se pudo cargar la foto');
        $('#foto-grande').src = u[ft.dataset.foto];
        $('#foto-pie').textContent = ft.dataset.pie || '';
        $('#foto-dialog').showModal();
      });
    }
  });
  $('#foto-dialog').addEventListener('click', () => $('#foto-dialog').close());

  $('#ev-form').addEventListener('submit', guardarEvento);
  $('#ev-cerrar').addEventListener('click', () => { $('#ev-dialog').close(); state.ev = null; });
  $('#ev-dialog').addEventListener('click', (e) => {
    const dlg = $('#ev-dialog');
    const r = dlg.getBoundingClientRect();
    if (e.target === dlg && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) {
      dlg.close(); // toque fuera del diálogo
      state.ev = null;
      return;
    }
    const f = state.ev;
    if (!f) return;
    const t = e.target.closest('[data-tipo]');
    const cs = e.target.closest('[data-cons]');
    const co = e.target.closest('[data-color]');
    const ct = e.target.closest('[data-cont]');
    if (t) f.tipo = t.dataset.tipo;
    if (cs) f.consistencia = +cs.dataset.cons;
    if (co) f.color = f.color === co.dataset.color ? null : co.dataset.color;
    if (ct) f.contenido = f.contenido === ct.dataset.cont ? null : ct.dataset.cont;
    if (t || cs || co || ct) pintarFormEvento();
  });
  $('#ev-foto').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file || !state.ev) return;
    state.ev.fotoFile = file;
    state.ev.fotoQuitar = false;
    const prev = $('#ev-foto-preview');
    if (prev.src?.startsWith('blob:')) URL.revokeObjectURL(prev.src);
    prev.src = URL.createObjectURL(file);
    prev.classList.remove('hidden');
    pintarFormEvento();
  });
  $('#ev-foto-quitar').addEventListener('click', () => {
    if (!state.ev) return;
    state.ev.fotoFile = null;
    state.ev.fotoQuitar = true;
    $('#ev-foto').value = '';
    $('#ev-foto-preview').classList.add('hidden');
    pintarFormEvento();
  });
  $('#ev-borrar').addEventListener('click', async () => {
    if (await borrarEvento(state.ev?.original)) { $('#ev-dialog').close(); state.ev = null; }
  });

  /* ---------- Resumen del día ---------- */
  $('#apetito-chips').addEventListener('click', (e) => {
    const b = e.target.closest('[data-apetito]');
    if (!b) return;
    segEditando = true;
    state.apetito = state.apetito === +b.dataset.apetito ? null : +b.dataset.apetito;
    pintarSeguimiento();
  });
  $('#seg-form').addEventListener('input', () => (segEditando = true));
  $('#seg-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const peso = $('#seg-peso').value;
    const fila = {
      fecha: state.fecha,
      apetito: state.apetito,
      protector: $('#seg-protector').checked,
      peso: peso === '' ? null : num(peso),
      notas: $('#seg-notas').value.trim() || null,
      autor: nombreUsuario(),
      updated_at: new Date().toISOString(),
    };
    const { error } = await sb.from('seguimiento').upsert(fila, { onConflict: 'fecha' });
    if (error) return errorMsg(error);
    segEditando = false;
    toast('Resumen guardado ✓');
    cargarDia();
  });
  $('#btn-borrar-seg').addEventListener('click', async () => {
    if (!state.seg || !confirm('¿Borrar el resumen de este día (apetito, peso, notas y fase hecha)?')) return;
    const { error } = await sb.from('seguimiento').delete().eq('fecha', state.fecha);
    if (error) return errorMsg(error);
    segEditando = false;
    state.apetito = null;
    toast('Resumen borrado');
    cargarDia();
  });

  /* ---------- Historial e informe ---------- */
  $('#lista-historial').addEventListener('click', (e) => {
    const it = e.target.closest('[data-ir]');
    if (!it) return;
    irAFecha(it.dataset.ir);
    cambiarVista('hoy');
  });
  $('#btn-csv').addEventListener('click', exportarCSV);

  $('#inf-dia').value = hoyISO();
  $('#inf-mes-input').value = hoyISO().slice(0, 7);
  $('#inf-desde').value = sumarDias(hoyISO(), -6);
  $('#inf-hasta').value = hoyISO();
  $('#inf-tipo').addEventListener('click', (e) => {
    const b = e.target.closest('[data-inf]');
    if (!b) return;
    state.informe.tipo = b.dataset.inf;
    pintarInforme();
  });
  ['#inf-dia', '#inf-mes-input', '#inf-desde', '#inf-hasta'].forEach((s) => $(s).addEventListener('change', pintarInforme));
  $('#btn-informe').addEventListener('click', crearInforme);
  $('#inf-descargar').addEventListener('click', () => {
    const r = state.informe.resultado;
    if (r) descargar(r.blob, r.nombre);
  });
  $('#inf-compartir').addEventListener('click', async () => {
    const r = state.informe.resultado;
    if (!r) return;
    try {
      await navigator.share({ files: [new File([r.blob], r.nombre, { type: 'application/pdf' })], title: 'Informe Mika' });
    } catch (err) {
      if (err.name !== 'AbortError') errorMsg(err);
    }
  });

  /* ---------- Plan ---------- */
  $('#btn-plan-auto').addEventListener('click', () => {
    const inicio = $('#plan-auto-inicio').value;
    if (!inicio) return toast('Elige la fecha de inicio');
    pintarFilasPlan(planAutomatico(inicio, $('#plan-auto-modo').value));
    toast('Fechas rellenadas. Revisa y pulsa "Guardar plan"');
  });
  $('#plan-filas').addEventListener('change', (e) => {
    // Actualizar los días de esa fila y, si cambia el fin, proponer el inicio de la siguiente
    const fila = e.target.closest('.plan-fila');
    if (!fila) return;
    const ini = fila.querySelector('[data-plan="inicio"]').value;
    const fin = fila.querySelector('[data-plan="fin"]').value;
    const F = FASES[fila.dataset.fase];
    const dias = ini && fin && fin >= ini ? diffDias(ini, fin) + 1 : null;
    fila.querySelector('small').textContent = `${dias ? `${dias} día${dias > 1 ? 's' : ''} · ` : ''}pauta: ${F.durTxt}`;
    const sig = fila.nextElementSibling;
    if (e.target.dataset.plan === 'fin' && fin && sig && !sig.querySelector('[data-plan="inicio"]').value) {
      sig.querySelector('[data-plan="inicio"]').value = sumarDias(fin, 1);
    }
  });
  $('#plan-form').addEventListener('submit', guardarPlan);
  $('#cal-prev').addEventListener('click', () => {
    const [y, m] = state.calMes.split('-').map(Number);
    state.calMes = new Date(y, m - 2, 15).toISOString().slice(0, 7);
    pintarCalendario();
  });
  $('#cal-next').addEventListener('click', () => {
    const [y, m] = state.calMes.split('-').map(Number);
    state.calMes = new Date(y, m, 15).toISOString().slice(0, 7);
    pintarCalendario();
  });
  $('#cal').addEventListener('click', (e) => {
    const b = e.target.closest('[data-cal]');
    if (!b) return;
    irAFecha(b.dataset.cal);
    cambiarVista('hoy');
  });
  $('#fase-hecha-chips').addEventListener('click', (e) => {
    const b = e.target.closest('[data-fase-hecha]');
    if (b) marcarFaseHecha(+b.dataset.faseHecha);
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
    if (document.visibilityState === 'visible' && state.user && !$('#ev-dialog').open && !consultaAbierta()) {
      pintarCabecera();
      cargarDia();
    }
  });
}

iniciar();
