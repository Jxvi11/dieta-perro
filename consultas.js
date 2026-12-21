// Módulo de consultas: citas (veterinario, nutricionista), analíticas, pruebas de imagen y urgencias,
// con valores de laboratorio y archivos adjuntos (bucket privado "documentos").
import {
  TIPOS_CONSULTA, ESTADOS_CONSULTA, hoyISO, sumarDias, fechaBonita, fechaCorta, hhmm, fmt,
  estadoValor, claveParam, tamano,
} from './datos.js?v=8';

let ctx; // { sb, toast, errorMsg, nombreUsuario, irADia }
const $ = (s) => document.querySelector(s);
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const st = {
  lista: [],
  adjuntos: {}, // consulta_id -> [adjunto]
  filtro: 'todas',
  form: null,   // { id, original, tipo, estado, pendientes: [File], adjuntos: [] }
};

const FILTROS = {
  todas: { txt: 'Todas', tipos: null },
  citas: { txt: '🩺 Citas', tipos: ['veterinario', 'nutricionista', 'urgencia'] },
  pruebas: { txt: '🧪 Pruebas', tipos: ['analitica', 'imagen'] },
  nutri: { txt: '🥗 Nutrición', tipos: ['nutricionista'] },
};

/* ---------------------------------------------------------------------
   Inicialización
   --------------------------------------------------------------------- */
export function initConsultas(c) {
  ctx = c;
  $('#btn-nueva-consulta').addEventListener('click', () => abrir());
  $('#con-filtro').addEventListener('click', (e) => {
    const b = e.target.closest('[data-filtro]');
    if (!b) return;
    st.filtro = b.dataset.filtro;
    pintarLista();
  });
  const abrirDesde = (e) => {
    const it = e.target.closest('[data-consulta]');
    if (it) abrir(st.lista.find((x) => x.id === +it.dataset.consulta) || null, +it.dataset.consulta);
  };
  $('#con-proximas').addEventListener('click', abrirDesde);
  $('#con-historial').addEventListener('click', abrirDesde);
  $('#citas-dia').addEventListener('click', abrirDesde);

  // Diálogo
  $('#con-form').addEventListener('submit', guardar);
  $('#con-cerrar').addEventListener('click', cerrar);
  $('#con-dialog').addEventListener('click', (e) => {
    const dlg = $('#con-dialog');
    const r = dlg.getBoundingClientRect();
    if (e.target === dlg && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) return cerrar();
    const f = st.form;
    if (!f) return;
    const t = e.target.closest('[data-con-tipo]');
    const s = e.target.closest('[data-con-estado]');
    if (t) { f.tipo = t.dataset.conTipo; pintarChipsForm(); }
    if (s) { f.estado = s.dataset.conEstado; pintarChipsForm(); }
  });
  $('#con-add-valor').addEventListener('click', () => { anadirFilaValor(); });
  $('#con-valores-filas').addEventListener('click', (e) => {
    const b = e.target.closest('[data-quitar-valor]');
    if (b) b.closest('.valor-fila').remove();
  });
  $('#con-archivos').addEventListener('change', (e) => {
    if (!st.form) return;
    for (const file of e.target.files) {
      if (file.size > 50 * 1024 * 1024) { alert(`"${file.name}" pesa ${tamano(file.size)} y el máximo es 50 MB. Comprímelo (por ejemplo en ilovepdf.com) y vuelve a adjuntarlo.`); continue; }
      st.form.pendientes.push(file);
    }
    e.target.value = '';
    pintarAdjuntosForm();
  });
  $('#con-adjuntos').addEventListener('click', async (e) => {
    const qp = e.target.closest('[data-quitar-pendiente]');
    const bo = e.target.closest('[data-borrar-adjunto]');
    if (qp) { st.form.pendientes.splice(+qp.dataset.quitarPendiente, 1); pintarAdjuntosForm(); }
    if (bo) {
      const a = st.form.adjuntos.find((x) => x.id === +bo.dataset.borrarAdjunto);
      if (!a || !confirm(`¿Borrar el archivo "${a.nombre}"? No se puede deshacer.`)) return;
      const { error } = await ctx.sb.from('adjuntos').delete().eq('id', a.id);
      if (error) return ctx.errorMsg(error);
      await ctx.sb.storage.from('documentos').remove([a.path]);
      st.form.adjuntos = st.form.adjuntos.filter((x) => x.id !== a.id);
      pintarAdjuntosForm();
      ctx.toast('Archivo borrado');
      cargarConsultas();
    }
  });
  $('#con-borrar').addEventListener('click', borrar);
  $('#con-ir-dia').addEventListener('click', () => {
    const fecha = $('#con-fecha').value;
    if (!fecha) return;
    cerrar();
    ctx.irADia(fecha);
  });
}

/* ---------------------------------------------------------------------
   Carga y listado
   --------------------------------------------------------------------- */
export async function cargarConsultas() {
  const [c, a] = await Promise.all([
    ctx.sb.from('consultas').select('*').order('fecha', { ascending: false }).order('hora', { ascending: false }),
    ctx.sb.from('adjuntos').select('*').order('created_at'),
  ]);
  if (c.error) return ctx.errorMsg(c.error);
  if (a.error) return ctx.errorMsg(a.error);
  st.lista = c.data || [];
  st.adjuntos = {};
  (a.data || []).forEach((x) => (st.adjuntos[x.consulta_id] ||= []).push(x));
  pintarLista();
}

function pintarLista() {
  $('#con-filtro').innerHTML = Object.entries(FILTROS).map(([k, f]) =>
    `<button type="button" data-filtro="${k}" class="${st.filtro === k ? 'active' : ''}">${f.txt}</button>`).join('');
  const tipos = FILTROS[st.filtro].tipos;
  const visibles = st.lista.filter((c) => !tipos || tipos.includes(c.tipo));
  const hoy = hoyISO();
  const proximas = visibles.filter((c) => c.estado === 'programada' && c.fecha >= hoy).sort((a, b) => (a.fecha + (a.hora || '')).localeCompare(b.fecha + (b.hora || '')));
  const historial = visibles.filter((c) => !proximas.includes(c));

  // Revisiones pendientes indicadas en consultas realizadas
  const revisiones = st.lista.filter((c) => c.proxima && c.proxima >= hoy && c.estado === 'realizada'
    && !st.lista.some((o) => o.estado === 'programada' && o.fecha === c.proxima));

  $('#con-proximas').innerHTML = proximas.length || revisiones.length
    ? proximas.map(item).join('') + revisiones.map((c) =>
      `<div class="con-item aviso-rev" data-consulta="${c.id}"><div class="con-fecha"><b>${new Date(c.proxima + 'T12:00:00').getDate()}</b><small>${fechaCorta(c.proxima).split(' ')[1] || ''}</small></div>
        <div class="con-body"><h3>🔔 Revisión indicada</h3><p>Desde: ${esc(c.titulo)} (${fechaCorta(c.fecha)}). Aún sin cita programada.</p></div></div>`).join('')
    : '<p class="vacio">No hay citas programadas.</p>';
  $('#con-historial').innerHTML = historial.length ? historial.map(item).join('') : '<p class="vacio">Sin registros.</p>';
  pintarEvolucion();
}

function item(c) {
  const T = TIPOS_CONSULTA[c.tipo] || TIPOS_CONSULTA.otro;
  const adj = st.adjuntos[c.id]?.length || 0;
  const malos = (c.valores || []).filter((v) => ['alto', 'bajo'].includes(estadoValor(v)));
  const d = new Date(c.fecha + 'T12:00:00');
  const mes = d.toLocaleDateString('es-ES', { month: 'short' }).replace('.', '');
  const tags = [
    c.estado !== 'realizada' ? `<span class="tag ${c.estado === 'cancelada' ? '' : 'bien'}">${ESTADOS_CONSULTA[c.estado]}</span>` : '',
    adj ? `<span class="tag">📎 ${adj}</span>` : '',
    c.valores?.length ? `<span class="tag">${c.valores.length} valores</span>` : '',
    ...malos.slice(0, 4).map((v) => `<span class="tag mal">${esc(v.param)} ${esc(v.valor)} ${estadoValor(v) === 'alto' ? '↑' : '↓'}</span>`),
    malos.length > 4 ? `<span class="tag mal">+${malos.length - 4}</span>` : '',
    c.peso ? `<span class="tag">${fmt(c.peso, 2)} kg</span>` : '',
  ].join('');
  return `<div class="con-item ${c.estado === 'cancelada' ? 'cancelada' : ''}" data-consulta="${c.id}">
    <div class="con-fecha"><b>${d.getDate()}</b><small>${mes} ${String(d.getFullYear()).slice(2)}</small></div>
    <div class="con-body">
      <h3>${T.emoji} ${esc(c.titulo)}</h3>
      <p>${T.txt}${c.hora ? ' · ' + hhmm(c.hora) : ''}${c.profesional ? ' · ' + esc(c.profesional) : ''}${c.centro ? ' · ' + esc(c.centro) : ''}</p>
      ${c.resumen ? `<p class="con-resumen">${esc(c.resumen)}</p>` : ''}
      <div class="tags">${tags}</div>
    </div></div>`;
}

function pintarEvolucion() {
  const porParam = {};
  [...st.lista].filter((c) => c.estado === 'realizada').sort((a, b) => a.fecha.localeCompare(b.fecha)).forEach((c) => {
    (c.valores || []).forEach((v) => {
      if (!v.param || v.valor === '' || v.valor == null) return;
      const k = claveParam(v.param);
      (porParam[k] ||= { nombre: v.param, unidad: v.unidad, datos: [] }).datos.push({ ...v, fecha: c.fecha, id: c.id });
    });
  });
  const params = Object.values(porParam).sort((a, b) => b.datos.length - a.datos.length || a.nombre.localeCompare(b.nombre));
  if (!params.length) {
    $('#con-valores').innerHTML = '<p class="vacio">Añade valores en las analíticas para ver su evolución.</p>';
    return;
  }
  $('#con-valores').innerHTML = params.map((p) => {
    const ult = p.datos[p.datos.length - 1];
    return `<div class="evo-fila">
      <div class="evo-nombre"><b>${esc(p.nombre)}</b><small>${esc(p.unidad || '')}${ult.ref ? ' · ref ' + esc(ult.ref) : ''}</small></div>
      <div class="evo-datos">${p.datos.map((d) => {
        const e = estadoValor(d);
        return `<span class="evo-dato ${e === 'alto' || e === 'bajo' ? 'mal' : e === 'ok' ? 'bien' : ''}" data-consulta="${d.id}">
          <small>${fechaCorta(d.fecha)}${d.fecha.slice(0, 4) !== hoyISO().slice(0, 4) ? ' ' + d.fecha.slice(2, 4) : ''}</small>${esc(d.valor)}${e === 'alto' ? ' ↑' : e === 'bajo' ? ' ↓' : ''}</span>`;
      }).join('')}</div></div>`;
  }).join('');
  $('#con-valores').onclick = (e) => {
    const it = e.target.closest('[data-consulta]');
    if (it) abrir(st.lista.find((x) => x.id === +it.dataset.consulta));
  };
}

/* ---------------------------------------------------------------------
   Aviso en la vista Hoy
   --------------------------------------------------------------------- */
export async function avisoCitas(fecha) {
  const hoy = hoyISO();
  const hasta = fecha === hoy ? sumarDias(hoy, 7) : fecha;
  const { data, error } = await ctx.sb.from('consultas').select('*').gte('fecha', fecha).lte('fecha', hasta).order('fecha').order('hora');
  const cont = $('#citas-dia');
  if (error || !data?.length) { cont.innerHTML = ''; return; }
  const lista = data.filter((c) => c.fecha === fecha || c.estado === 'programada');
  cont.innerHTML = lista.length ? `<article class="card citas-card"><div class="card-body">
    ${lista.map((c) => {
      const T = TIPOS_CONSULTA[c.tipo] || TIPOS_CONSULTA.otro;
      const cuando = c.fecha === fecha ? (c.hora ? hhmm(c.hora) : 'este día') : `${fechaBonita(c.fecha)}${c.hora ? ' ' + hhmm(c.hora) : ''}`;
      return `<div class="cita-linea" data-consulta="${c.id}">${T.emoji} <b>${esc(c.titulo)}</b> <span class="muted">· ${cuando}${c.estado !== 'realizada' ? ' · ' + ESTADOS_CONSULTA[c.estado].toLowerCase() : ''}</span></div>`;
    }).join('')}</div></article>` : '';
  // Para que el clic abra la consulta aunque no esté cargada la lista
  lista.forEach((c) => { if (!st.lista.some((x) => x.id === c.id)) st.lista.push(c); });
}

/* ---------------------------------------------------------------------
   Formulario
   --------------------------------------------------------------------- */
async function abrir(c = null, id = null) {
  if (!c && id) {
    const { data } = await ctx.sb.from('consultas').select('*').eq('id', id).maybeSingle();
    c = data;
  }
  st.form = {
    id: c?.id ?? null,
    original: c,
    tipo: c?.tipo ?? 'veterinario',
    estado: c?.estado ?? 'realizada',
    pendientes: [],
    adjuntos: [],
  };
  $('#con-titulo-dlg').textContent = c ? 'Consulta' : 'Nueva consulta o prueba';
  $('#con-fecha').value = c?.fecha ?? hoyISO();
  $('#con-hora').value = hhmm(c?.hora) || '';
  $('#con-titulo').value = c?.titulo ?? '';
  $('#con-profesional').value = c?.profesional ?? '';
  $('#con-centro').value = c?.centro ?? '';
  $('#con-resumen').value = c?.resumen ?? '';
  $('#con-indicaciones').value = c?.indicaciones ?? '';
  $('#con-peso').value = c?.peso ?? '';
  $('#con-proxima').value = c?.proxima ?? '';
  $('#con-valores-filas').innerHTML = '';
  (c?.valores || []).forEach((v) => anadirFilaValor(v));
  $('#con-borrar').classList.toggle('hidden', !c);
  $('#con-ir-dia').classList.toggle('hidden', !c);
  $('#con-autor').textContent = c ? `Registrado por ${c.autor || '¿?'}${c.updated_at ? ' · última modificación ' + new Date(c.updated_at).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' }) : ''}` : '';
  pintarChipsForm();
  pintarAdjuntosForm();
  $('#con-dialog').showModal();
  $('#con-dialog').scrollTop = 0;
  if (c) {
    const { data, error } = await ctx.sb.from('adjuntos').select('*').eq('consulta_id', c.id).order('created_at');
    if (!error && st.form?.id === c.id) {
      st.form.adjuntos = data || [];
      pintarAdjuntosForm();
    }
  }
}

function cerrar() {
  $('#con-dialog').close();
  st.form = null;
}

function pintarChipsForm() {
  const f = st.form;
  $('#con-tipo').innerHTML = Object.entries(TIPOS_CONSULTA).map(([k, t]) =>
    `<button type="button" data-con-tipo="${k}" class="${f.tipo === k ? 'active' : ''}">${t.emoji} ${t.txt}</button>`).join('');
  $('#con-estado').innerHTML = Object.entries(ESTADOS_CONSULTA).map(([k, t]) =>
    `<button type="button" data-con-estado="${k}" class="${f.estado === k ? 'active' : ''}">${t}</button>`).join('');
  $('#con-titulo').placeholder = {
    veterinario: 'Ej.: Revisión con el veterinario', nutricionista: 'Ej.: Revisión de dieta', analitica: 'Ej.: Analítica de control (ALT)',
    imagen: 'Ej.: Ecografía abdominal', urgencia: 'Ej.: Urgencia por vómitos', otro: 'Título',
  }[f.tipo];
  $('#con-bloque-valores').classList.toggle('abierto', ['analitica', 'urgencia'].includes(f.tipo) || $('#con-valores-filas').children.length > 0);
}

function anadirFilaValor(v = {}) {
  const div = document.createElement('div');
  div.className = 'valor-fila';
  div.innerHTML = `
    <input type="text" class="form-control" data-v="param" placeholder="Parámetro (ALT)" value="${esc(v.param || '')}">
    <input type="text" class="form-control" data-v="valor" placeholder="Valor" inputmode="decimal" value="${esc(v.valor || '')}">
    <input type="text" class="form-control" data-v="unidad" placeholder="Unidad" value="${esc(v.unidad || '')}">
    <input type="text" class="form-control" data-v="ref" placeholder="Rango (0–153)" value="${esc(v.ref || '')}">
    <button type="button" class="quitar-valor" data-quitar-valor aria-label="Quitar"><i class="bi bi-x-lg"></i></button>`;
  $('#con-valores-filas').appendChild(div);
  $('#con-bloque-valores').classList.add('abierto');
  if (!v.param) div.querySelector('input').focus();
}

function leerValores() {
  return [...document.querySelectorAll('#con-valores-filas .valor-fila')].map((el) => {
    const o = {};
    el.querySelectorAll('[data-v]').forEach((i) => (o[i.dataset.v] = i.value.trim()));
    return o;
  }).filter((v) => v.param || v.valor);
}

async function pintarAdjuntosForm() {
  const f = st.form;
  if (!f) return;
  const paths = f.adjuntos.map((a) => a.path);
  let urls = {};
  if (paths.length) {
    const { data } = await ctx.sb.storage.from('documentos').createSignedUrls(paths, 3600);
    (data || []).forEach((d) => d.signedUrl && (urls[d.path] = d.signedUrl));
  }
  if (st.form !== f) return;
  const icono = (mime, nombre) => (/pdf/i.test(mime || '') || /\.pdf$/i.test(nombre) ? '📄' : '🖼️');
  $('#con-adjuntos').innerHTML = [
    ...f.adjuntos.map((a) => `<div class="adj-item">
      <span class="adj-ico">${icono(a.mime, a.nombre)}</span>
      <div class="adj-body"><b>${esc(a.nombre)}</b><small>${tamano(a.bytes)}${a.autor ? ' · ' + esc(a.autor) : ''}</small></div>
      ${urls[a.path] ? `<a class="btn ghost small" href="${urls[a.path]}" target="_blank" rel="noopener">Abrir</a>` : ''}
      <button type="button" class="btn ghost small acc-del" data-borrar-adjunto="${a.id}" aria-label="Borrar"><i class="bi bi-trash3"></i></button></div>`),
    ...f.pendientes.map((p, i) => `<div class="adj-item pendiente">
      <span class="adj-ico">${icono(p.type, p.name)}</span>
      <div class="adj-body"><b>${esc(p.name)}</b><small>${tamano(p.size)} · se subirá al guardar</small></div>
      <button type="button" class="btn ghost small" data-quitar-pendiente="${i}" aria-label="Quitar"><i class="bi bi-x-lg"></i></button></div>`),
  ].join('') || '<p class="vacio">Sin archivos adjuntos.</p>';
}

function nombreSeguro(nombre) {
  const limpio = nombre.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/_+/g, '_');
  return limpio.slice(-80) || 'archivo';
}

// Fotos de documentos: reducir a 2400 px (se sigue leyendo bien). PDF y otros: tal cual.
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
  const titulo = $('#con-titulo').value.trim();
  const fecha = $('#con-fecha').value;
  if (!titulo) return ctx.toast('Pon un título');
  if (!fecha) return ctx.toast('Pon la fecha');
  const peso = $('#con-peso').value;
  const fila = {
    fecha,
    hora: $('#con-hora').value || null,
    tipo: f.tipo,
    estado: f.estado,
    titulo,
    profesional: $('#con-profesional').value.trim() || null,
    centro: $('#con-centro').value.trim() || null,
    resumen: $('#con-resumen').value.trim() || null,
    indicaciones: $('#con-indicaciones').value.trim() || null,
    valores: leerValores(),
    peso: peso === '' ? null : parseFloat(String(peso).replace(',', '.')),
    proxima: $('#con-proxima').value || null,
    updated_at: new Date().toISOString(),
  };
  const btn = $('#con-guardar');
  btn.disabled = true;
  btn.textContent = 'Guardando…';
  try {
    let id = f.id;
    if (id) {
      const { error } = await ctx.sb.from('consultas').update(fila).eq('id', id);
      if (error) throw error;
    } else {
      const { data, error } = await ctx.sb.from('consultas').insert({ ...fila, autor: ctx.nombreUsuario() }).select('id').single();
      if (error) throw error;
      id = data.id;
      f.id = id;
    }

    // Subir adjuntos pendientes
    let n = 0;
    const fallos = [];
    while (f.pendientes.length) {
      const file = f.pendientes[0];
      btn.textContent = `Subiendo archivo ${++n}…`;
      const { blob, tipo, nombre } = await prepararArchivo(file);
      const path = `${id}/${Date.now()}-${nombreSeguro(nombre)}`;
      const up = await ctx.sb.storage.from('documentos').upload(path, blob, { contentType: tipo });
      if (up.error) { fallos.push(`${file.name}: ${up.error.message}`); f.pendientes.shift(); continue; }
      const ins = await ctx.sb.from('adjuntos').insert({ consulta_id: id, nombre, path, mime: tipo, bytes: blob.size, autor: ctx.nombreUsuario() });
      if (ins.error) { await ctx.sb.storage.from('documentos').remove([path]); fallos.push(`${file.name}: ${ins.error.message}`); }
      f.pendientes.shift();
    }
    if (fallos.length) {
      alert('No se pudieron subir algunos archivos:\n' + fallos.join('\n'));
    }
    ctx.toast('Consulta guardada ✓');
    cerrar();
    cargarConsultas();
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
  if (!confirm(`¿Borrar "${f.original?.titulo}"${adj ? ` y sus ${adj} archivo(s)` : ''}? No se puede deshacer.`)) return;
  const paths = f.adjuntos.map((a) => a.path);
  const { error } = await ctx.sb.from('consultas').delete().eq('id', f.id);
  if (error) return ctx.errorMsg(error);
  if (paths.length) await ctx.sb.storage.from('documentos').remove(paths);
  ctx.toast('Consulta borrada');
  cerrar();
  cargarConsultas();
  ctx.alGuardar?.();
}

export const consultaAbierta = () => !!st.form;
