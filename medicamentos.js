// Módulo de medicación: medicamentos recetados con dosis, frecuencia, instrucciones de uso,
// fotos del medicamento y receta/prospecto (bucket privado "documentos", tabla adjuntos).
import {
  ESTADOS_MED, VIAS, TIPOS_CONSULTA, hoyISO, fechaCorta, medActivoEn, tamano,
} from './datos.js?v=8';

let ctx; // { sb, toast, errorMsg, nombreUsuario, alGuardar }
const $ = (s) => document.querySelector(s);
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const esImagen = (a) => /^image\//i.test(a.mime || '') || /\.(jpe?g|png|webp|heic)$/i.test(a.nombre || '');

const st = {
  lista: [],
  adjuntos: {}, // medicamento_id -> [adjunto]
  form: null,   // { id, original, estado, via, adjuntos: [], pendientes: [{file, categoria, url}] }
  urls: {},
};

/* ---------------------------------------------------------------------
   Inicialización
   --------------------------------------------------------------------- */
export function initMedicacion(c) {
  ctx = c;
  $('#btn-nuevo-med').addEventListener('click', () => abrir());
  const abrirDesde = (e) => {
    const it = e.target.closest('[data-med]');
    if (it) abrir(+it.dataset.med);
  };
  $('#med-activos').addEventListener('click', abrirDesde);
  $('#med-historial').addEventListener('click', abrirDesde);
  $('#meds-dia').addEventListener('click', abrirDesde);

  $('#med-form').addEventListener('submit', guardar);
  $('#med-cerrar').addEventListener('click', cerrar);
  $('#med-dialog').addEventListener('click', (e) => {
    const dlg = $('#med-dialog');
    const r = dlg.getBoundingClientRect();
    if (e.target === dlg && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) return cerrar();
    const f = st.form;
    if (!f) return;
    const es = e.target.closest('[data-med-estado]');
    const vi = e.target.closest('[data-med-via]');
    if (es) {
      f.estado = es.dataset.medEstado;
      // Al marcar como finalizado/suspendido, proponer hoy como fecha de fin
      if (['finalizado', 'suspendido'].includes(f.estado) && !$('#med-fin').value) $('#med-fin').value = hoyISO();
      if (f.estado === 'activo' && !$('#med-inicio').value) $('#med-inicio').value = hoyISO();
      pintarChips();
    }
    if (vi) { f.via = f.via === vi.dataset.medVia ? null : vi.dataset.medVia; pintarChips(); }
  });
  const anadir = (categoria) => (e) => {
    if (!st.form) return;
    for (const file of e.target.files || []) {
      if (file.size > 50 * 1024 * 1024) { alert(`"${file.name}" pesa ${tamano(file.size)} y el máximo es 50 MB.`); continue; }
      st.form.pendientes.push({ file, categoria, url: /^image\//.test(file.type) ? URL.createObjectURL(file) : null });
    }
    e.target.value = '';
    pintarAdjuntos();
  };
  $('#med-fotos-input').addEventListener('change', anadir('foto'));
  $('#med-receta-input').addEventListener('change', anadir('receta'));
  $('#med-adjuntos').addEventListener('click', async (e) => {
    const f = st.form;
    if (!f) return;
    const qp = e.target.closest('[data-quitar-pendiente]');
    const bo = e.target.closest('[data-borrar-adjunto]');
    if (qp) {
      const [p] = f.pendientes.splice(+qp.dataset.quitarPendiente, 1);
      if (p?.url) URL.revokeObjectURL(p.url);
      pintarAdjuntos();
    }
    if (bo) {
      const a = f.adjuntos.find((x) => x.id === +bo.dataset.borrarAdjunto);
      if (!a || !confirm(`¿Borrar "${a.nombre}"? No se puede deshacer.`)) return;
      const { error } = await ctx.sb.from('adjuntos').delete().eq('id', a.id);
      if (error) return ctx.errorMsg(error);
      await ctx.sb.storage.from('documentos').remove([a.path]);
      f.adjuntos = f.adjuntos.filter((x) => x.id !== a.id);
      pintarAdjuntos();
      ctx.toast('Archivo borrado');
      cargarMedicacion();
    }
  });
  $('#med-borrar').addEventListener('click', borrar);
}

/* ---------------------------------------------------------------------
   Carga y listado
   --------------------------------------------------------------------- */
export async function cargarMedicacion() {
  const [m, a] = await Promise.all([
    ctx.sb.from('medicamentos').select('*').order('inicio', { ascending: false }).order('created_at', { ascending: false }),
    ctx.sb.from('adjuntos').select('*').not('medicamento_id', 'is', null).order('created_at'),
  ]);
  if (m.error) return ctx.errorMsg(m.error);
  if (a.error) return ctx.errorMsg(a.error);
  st.lista = m.data || [];
  st.adjuntos = {};
  (a.data || []).forEach((x) => (st.adjuntos[x.medicamento_id] ||= []).push(x));
  await firmar(Object.values(st.adjuntos).flat().filter(esImagen).map((x) => x.path));
  pintarLista();
}

async function firmar(paths) {
  const faltan = [...new Set(paths)].filter((p) => !st.urls[p]);
  if (!faltan.length) return;
  const { data } = await ctx.sb.storage.from('documentos').createSignedUrls(faltan, 3600);
  (data || []).forEach((d) => d.signedUrl && (st.urls[d.path] = d.signedUrl));
}

function pintarLista() {
  const orden = { activo: 0, pendiente: 1, suspendido: 2, finalizado: 3 };
  const actuales = st.lista.filter((m) => m.estado === 'activo' || m.estado === 'pendiente')
    .sort((a, b) => orden[a.estado] - orden[b.estado]);
  const pasados = st.lista.filter((m) => !actuales.includes(m));
  $('#med-activos').innerHTML = actuales.length ? actuales.map(item).join('') : '<p class="vacio">Ningún medicamento en curso.</p>';
  $('#med-historial').innerHTML = pasados.length ? pasados.map(item).join('') : '<p class="vacio">Sin medicamentos anteriores.</p>';
}

function item(m) {
  const adj = st.adjuntos[m.id] || [];
  const foto = adj.find(esImagen);
  const recetas = adj.filter((a) => a.categoria !== 'foto').length;
  const fechas = m.inicio ? `${fechaCorta(m.inicio)}${m.fin ? ' – ' + fechaCorta(m.fin) : ' – …'}` : '';
  const estadoCls = { activo: 'bien', pendiente: 'aviso', suspendido: 'mal', finalizado: '' }[m.estado];
  return `<div class="med-item" data-med="${m.id}">
    <div class="med-thumb">${foto && st.urls[foto.path] ? `<img src="${st.urls[foto.path]}" alt="">` : '💊'}</div>
    <div class="med-body">
      <h3>${esc(m.nombre)}</h3>
      <p>${[m.dosis, m.frecuencia, m.via ? VIAS[m.via] : null].filter(Boolean).map(esc).join(' · ') || 'Sin pauta indicada'}</p>
      <div class="tags">
        <span class="tag ${estadoCls}">${ESTADOS_MED[m.estado].corto}</span>
        ${fechas ? `<span class="tag">📅 ${fechas}</span>` : ''}
        ${recetas ? `<span class="tag">📄 ${recetas}</span>` : ''}
        ${adj.length - recetas > 0 ? `<span class="tag">📷 ${adj.length - recetas}</span>` : ''}
      </div>
      ${m.prescrito_por ? `<p class="med-pres">Recetado por ${esc(m.prescrito_por)}</p>` : ''}
    </div></div>`;
}

/* ---------------------------------------------------------------------
   Aviso en la vista Hoy
   --------------------------------------------------------------------- */
export async function avisoMedicacion(fecha) {
  const { data, error } = await ctx.sb.from('medicamentos').select('*').in('estado', ['activo', 'pendiente', 'finalizado', 'suspendido']);
  const cont = $('#meds-dia');
  if (error || !data) { cont.innerHTML = ''; return; }
  const activos = data.filter((m) => medActivoEn(m, fecha));
  const pendientes = fecha === hoyISO() ? data.filter((m) => m.estado === 'pendiente') : [];
  if (!activos.length && !pendientes.length) { cont.innerHTML = ''; return; }
  cont.innerHTML = `<article class="card meds-card"><div class="card-body">
    <p class="label" style="margin-top:0">💊 Medicación ${fecha === hoyISO() ? 'de hoy' : 'ese día'}</p>
    ${activos.map((m) => `<div class="cita-linea" data-med="${m.id}"><b>${esc(m.nombre)}</b> <span class="muted">· ${[m.dosis, m.frecuencia].filter(Boolean).map(esc).join(' · ')}</span></div>`).join('')}
    ${pendientes.map((m) => `<div class="cita-linea" data-med="${m.id}"><b>${esc(m.nombre)}</b> <span class="muted">· pendiente de empezar</span></div>`).join('')}
  </div></article>`;
  data.forEach((m) => { if (!st.lista.some((x) => x.id === m.id)) st.lista.push(m); });
}

/* ---------------------------------------------------------------------
   Formulario
   --------------------------------------------------------------------- */
async function abrir(id = null) {
  let m = null;
  if (id) {
    m = st.lista.find((x) => x.id === id) || null;
    const { data } = await ctx.sb.from('medicamentos').select('*').eq('id', id).maybeSingle();
    if (data) m = data;
  }
  st.form = { id: m?.id ?? null, original: m, estado: m?.estado ?? 'activo', via: m?.via ?? 'oral', adjuntos: [], pendientes: [] };
  $('#med-titulo-dlg').textContent = m ? 'Medicamento' : 'Nuevo medicamento';
  $('#med-nombre').value = m?.nombre ?? '';
  $('#med-principio').value = m?.principio ?? '';
  $('#med-dosis').value = m?.dosis ?? '';
  $('#med-frecuencia').value = m?.frecuencia ?? '';
  $('#med-inicio').value = m?.inicio ?? (m ? '' : hoyISO());
  $('#med-fin').value = m?.fin ?? '';
  $('#med-motivo').value = m?.motivo ?? '';
  $('#med-instrucciones').value = m?.instrucciones ?? '';
  $('#med-prescrito').value = m?.prescrito_por ?? '';
  $('#med-notas').value = m?.notas ?? '';
  $('#med-borrar').classList.toggle('hidden', !m);
  $('#med-autor').textContent = m ? `Registrado por ${m.autor || '¿?'}${m.updated_at ? ' · última modificación ' + new Date(m.updated_at).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' }) : ''}` : '';
  pintarChips();
  pintarAdjuntos();
  $('#med-dialog').showModal();
  $('#med-dialog').scrollTop = 0;

  // Consultas para vincular
  const { data: cons } = await ctx.sb.from('consultas').select('id,fecha,titulo,tipo').order('fecha', { ascending: false });
  if (st.form?.id !== (m?.id ?? null)) return;
  $('#med-consulta').innerHTML = '<option value="">— Sin vincular —</option>' + (cons || []).map((c) =>
    `<option value="${c.id}" ${m?.consulta_id === c.id ? 'selected' : ''}>${fechaCorta(c.fecha)} ${c.fecha.slice(2, 4)} · ${(TIPOS_CONSULTA[c.tipo] || TIPOS_CONSULTA.otro).emoji} ${esc(c.titulo)}</option>`).join('');

  if (m) {
    const { data, error } = await ctx.sb.from('adjuntos').select('*').eq('medicamento_id', m.id).order('created_at');
    if (!error && st.form?.id === m.id) {
      st.form.adjuntos = data || [];
      pintarAdjuntos();
    }
  }
}

function cerrar() {
  st.form?.pendientes.forEach((p) => p.url && URL.revokeObjectURL(p.url));
  $('#med-dialog').close();
  st.form = null;
}

function pintarChips() {
  const f = st.form;
  $('#med-estado').innerHTML = Object.entries(ESTADOS_MED).map(([k, e]) =>
    `<button type="button" data-med-estado="${k}" class="${f.estado === k ? 'active' : ''}">${e.corto}</button>`).join('');
  $('#med-via').innerHTML = Object.entries(VIAS).map(([k, t]) =>
    `<button type="button" data-med-via="${k}" class="${f.via === k ? 'active' : ''}">${t}</button>`).join('');
}

async function pintarAdjuntos() {
  const f = st.form;
  if (!f) return;
  const paths = f.adjuntos.map((a) => a.path);
  let urls = {};
  if (paths.length) {
    const { data } = await ctx.sb.storage.from('documentos').createSignedUrls(paths, 3600);
    (data || []).forEach((d) => d.signedUrl && (urls[d.path] = d.signedUrl));
  }
  if (st.form !== f) return;
  const fotos = f.adjuntos.filter(esImagen);
  const docs = f.adjuntos.filter((a) => !esImagen(a));
  const fotosPend = f.pendientes.map((p, i) => ({ ...p, i })).filter((p) => p.url);
  const docsPend = f.pendientes.map((p, i) => ({ ...p, i })).filter((p) => !p.url);

  const grid = [
    ...fotos.map((a) => `<div class="foto-mini">
      <a href="${urls[a.path] || '#'}" target="_blank" rel="noopener"><img src="${urls[a.path] || ''}" alt=""></a>
      <button type="button" data-borrar-adjunto="${a.id}" aria-label="Borrar foto"><i class="bi bi-x-lg"></i></button>
      ${a.categoria === 'receta' ? '<span class="foto-cat">Receta</span>' : ''}</div>`),
    ...fotosPend.map((p) => `<div class="foto-mini nueva"><img src="${p.url}" alt="">
      <button type="button" data-quitar-pendiente="${p.i}" aria-label="Quitar"><i class="bi bi-x-lg"></i></button>
      ${p.categoria === 'receta' ? '<span class="foto-cat">Receta</span>' : ''}</div>`),
  ].join('');
  const lista = [
    ...docs.map((a) => `<div class="adj-item">
      <span class="adj-ico">📄</span>
      <div class="adj-body"><b>${esc(a.nombre)}</b><small>${a.categoria === 'receta' ? 'Receta / prospecto · ' : ''}${tamano(a.bytes)}</small></div>
      ${urls[a.path] ? `<a class="btn ghost small" href="${urls[a.path]}" target="_blank" rel="noopener">Abrir</a>` : ''}
      <button type="button" class="btn ghost small acc-del" data-borrar-adjunto="${a.id}" aria-label="Borrar"><i class="bi bi-trash3"></i></button></div>`),
    ...docsPend.map((p) => `<div class="adj-item pendiente">
      <span class="adj-ico">📄</span>
      <div class="adj-body"><b>${esc(p.file.name)}</b><small>${tamano(p.file.size)} · se subirá al guardar</small></div>
      <button type="button" class="btn ghost small" data-quitar-pendiente="${p.i}" aria-label="Quitar"><i class="bi bi-x-lg"></i></button></div>`),
  ].join('');
  $('#med-adjuntos').innerHTML = (grid ? `<div class="fotos-grid">${grid}</div>` : '') + lista
    || '<p class="vacio">Sin fotos ni recetas.</p>';
}

function nombreSeguro(nombre) {
  const limpio = nombre.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/_+/g, '_');
  return limpio.slice(-80) || 'archivo';
}

async function prepararArchivo(file) {
  if (!/^image\/(jpeg|png|webp)$/i.test(file.type) || file.size < 1.5 * 1024 * 1024) return { blob: file, tipo: file.type || 'application/octet-stream', nombre: file.name };
  try {
    const url = URL.createObjectURL(file);
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    URL.revokeObjectURL(url);
    const s = Math.min(1, 2400 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * s);
    c.height = Math.round(img.naturalHeight * s);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.85));
    if (!blob) throw new Error('toBlob');
    return { blob, tipo: 'image/jpeg', nombre: file.name.replace(/\.\w+$/, '') + '.jpg' };
  } catch {
    return { blob: file, tipo: file.type, nombre: file.name };
  }
}

async function guardar(e) {
  e.preventDefault();
  const f = st.form;
  if (!f) return;
  const nombre = $('#med-nombre').value.trim();
  if (!nombre) return ctx.toast('Pon el nombre del medicamento');
  const inicio = $('#med-inicio').value || null;
  const fin = $('#med-fin').value || null;
  if (inicio && fin && fin < inicio) return ctx.toast('La fecha de fin es anterior al inicio');
  const fila = {
    nombre,
    principio: $('#med-principio').value.trim() || null,
    estado: f.estado,
    via: f.via,
    dosis: $('#med-dosis').value.trim() || null,
    frecuencia: $('#med-frecuencia').value.trim() || null,
    inicio, fin,
    motivo: $('#med-motivo').value.trim() || null,
    instrucciones: $('#med-instrucciones').value.trim() || null,
    prescrito_por: $('#med-prescrito').value.trim() || null,
    consulta_id: $('#med-consulta').value ? +$('#med-consulta').value : null,
    notas: $('#med-notas').value.trim() || null,
    updated_at: new Date().toISOString(),
  };
  const btn = $('#med-guardar');
  btn.disabled = true;
  btn.textContent = 'Guardando…';
  try {
    let id = f.id;
    if (id) {
      const { error } = await ctx.sb.from('medicamentos').update(fila).eq('id', id);
      if (error) throw error;
    } else {
      const { data, error } = await ctx.sb.from('medicamentos').insert({ ...fila, autor: ctx.nombreUsuario() }).select('id').single();
      if (error) throw error;
      id = data.id;
      f.id = id;
    }
    const fallos = [];
    let n = 0;
    while (f.pendientes.length) {
      const p = f.pendientes[0];
      btn.textContent = `Subiendo archivo ${++n}…`;
      const { blob, tipo, nombre: nom } = await prepararArchivo(p.file);
      const path = `med-${id}/${Date.now()}-${nombreSeguro(nom)}`;
      const up = await ctx.sb.storage.from('documentos').upload(path, blob, { contentType: tipo });
      if (up.error) { fallos.push(`${p.file.name}: ${up.error.message}`); f.pendientes.shift(); continue; }
      const ins = await ctx.sb.from('adjuntos').insert({ medicamento_id: id, categoria: p.categoria, nombre: nom, path, mime: tipo, bytes: blob.size, autor: ctx.nombreUsuario() });
      if (ins.error) { await ctx.sb.storage.from('documentos').remove([path]); fallos.push(`${p.file.name}: ${ins.error.message}`); }
      if (p.url) URL.revokeObjectURL(p.url);
      f.pendientes.shift();
    }
    if (fallos.length) alert('No se pudieron subir algunos archivos:\n' + fallos.join('\n'));
    ctx.toast('Medicamento guardado ✓');
    cerrar();
    cargarMedicacion();
    ctx.alGuardar?.();
  } catch (err) {
    ctx.errorMsg(err);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Guardar';
  }
}

async function borrar() {
  const f = st.form;
  if (!f?.id) return;
  const adj = f.adjuntos.length;
  if (!confirm(`¿Borrar "${f.original?.nombre}"${adj ? ` y sus ${adj} archivo(s)` : ''}? No se puede deshacer.`)) return;
  const paths = f.adjuntos.map((a) => a.path);
  const { error } = await ctx.sb.from('medicamentos').delete().eq('id', f.id);
  if (error) return ctx.errorMsg(error);
  if (paths.length) await ctx.sb.storage.from('documentos').remove(paths);
  ctx.toast('Medicamento borrado');
  cerrar();
  cargarMedicacion();
  ctx.alGuardar?.();
}

export const medAbierta = () => !!st.form;
