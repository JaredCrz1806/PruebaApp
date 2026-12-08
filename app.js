const CLAVE = 'milana-v1';
const nuevoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
const base = () => ({ movs: [], deudas: [], config: { pNec: 50, pDeu: 20, pAho: 20, meta: 0, metaNombre: '' } });
let S, conf;
try { S = JSON.parse(localStorage.getItem(CLAVE)); } catch (e) {}
S = S || base();
try { conf = JSON.parse(localStorage.getItem(CLAVE + '-sync')); } catch (e) {}
conf = conf || { url: '', token: '', equipo: nuevoId(), pendiente: false, ultima: '', error: '' };

let vista = 'inicio', semana = lunes(iso(new Date()));
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const mx = c => (c / 100).toLocaleString('es-MX', { style: 'currency', currency: 'MXN' });
const centavos = v => Math.round(parseFloat(String(v).replace(',', '.')) * 100) || 0;
const corta = s => fecha(s).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' });

const guardaConf = () => localStorage.setItem(CLAVE + '-sync', JSON.stringify(conf));
function guarda() {
  localStorage.setItem(CLAVE, JSON.stringify(S));
  conf.pendiente = true; guardaConf(); pinta(); programaSync();
}

// ---------- Sincronización ----------
let reloj, enviando = false, version = 0;
function programaSync() { version++; clearTimeout(reloj); reloj = setTimeout(sincroniza, 1200); }
async function llama(cuerpo) {
  // text/plain evita la verificación CORS previa, que Apps Script no admite
  const r = await fetch(conf.url, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ token: conf.token, equipo: conf.equipo, ...cuerpo }) });
  const j = await r.json();
  if (!j.ok) throw new Error(j.error);
  return j;
}
async function sincroniza(forzar) {
  if (!conf.url || !conf.pendiente || enviando || !navigator.onLine) return estadoSync();
  enviando = true; const v = version; estadoSync();
  try {
    await llama({ accion: 'guardar', datos: S, forzar: forzar === true });
    conf.pendiente = v !== version; conf.error = ''; conf.ultima = new Date().toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
  } catch (e) { conf.error = e.message; }
  enviando = false; guardaConf(); estadoSync();
  if (conf.pendiente && !conf.error) programaSync();
}
function estadoSync() {
  $('#sync').textContent = !conf.url ? 'Solo en este iPhone' : enviando ? 'Sincronizando…' : conf.error ? '⚠️ Error de sincronización' : conf.pendiente ? 'Pendiente de enviar' : '✓ Sheets ' + conf.ultima;
}

// ---------- Bandeja de Atajos ----------
let porRevisar = [], trayendo = false;
async function quita(ids) { try { await llama({ accion: 'quitar', ids }); } catch (e) {} }
async function traeBandeja() {
  if (!conf.url || trayendo || !navigator.onLine || document.hidden) return;
  trayendo = true;
  try {
    const { items = [] } = await llama({ accion: 'bandeja' });
    conf.descartados = conf.descartados || [];
    const visto = x => conf.descartados.includes(x.id) || S.movs.some(m => m.id === x.id);
    const listos = items.filter(visto).map(x => x.id);
    const directos = items.filter(x => x.auto && !visto(x));
    for (const { id, tipo, monto, categoria, nota, fecha } of directos) S.movs.push({ id, tipo, monto, categoria, nota, fecha, deudaId: '' });
    porRevisar = items.filter(x => !x.auto && !visto(x));
    if (directos.length) guarda(); else pinta();
    const fuera = [...listos, ...directos.map(x => x.id)];
    if (fuera.length) await quita(fuera);
  } catch (e) {}   // script antiguo o sin conexión: se intenta al volver a abrir
  trayendo = false;
}
function tarjetaRevisar() {
  const lista = porRevisar.filter(x => !S.movs.some(m => m.id === x.id));
  if (!lista.length) return '';
  return `<h2>Por revisar (${lista.length})</h2><div class="card">${lista.map(x => `<div class="item"><div class="row"><span>${x.tipo === 'ingreso' ? 'Ingreso' : 'Gasto'} detectado</span><b>${mx(x.monto)}</b></div>
  <small>${corta(x.fecha)} · ${esc(x.nota)}</small><div class="actions"><button class="primary" data-a="aceptar" data-id="${esc(x.id)}">Revisar</button><button data-a="descartar" data-id="${esc(x.id)}">Descartar</button></div></div>`).join('')}</div>`;
}

// ---------- Vistas ----------
function barra(nombre, plan, real, verbo) {
  const pct = plan ? Math.min(100, Math.max(0, real / plan * 100)) : real > 0 ? 100 : 0;
  const gasto = verbo === 'gastado';
  return `<div class="item"><div class="row"><span>${nombre}</span><b>${mx(plan)}</b></div>
  <div class="bar"><i class="${gasto && real > plan ? 'over' : ''}" style="width:${pct}%"></i></div>
  <small>${mx(real)} ${verbo} · ${real > plan ? (gasto ? 'te pasaste por ' : 'extra ') : 'faltan '}${mx(Math.abs(plan - real))}</small></div>`;
}
function filaMov(m) {
  const d = S.deudas.find(x => x.id === m.deudaId);
  const titulo = { gasto: m.categoria, ingreso: 'Ingreso', abono: 'Abono: ' + (d ? d.nombre : 'deuda'), ahorro: 'Ahorro apartado', retiro: 'Retiro de ahorro' }[m.tipo];
  const entra = m.tipo === 'ingreso' || m.tipo === 'retiro';
  return `<div class="item row"><div>${esc(titulo)}<br><small>${corta(m.fecha)}${m.nota ? ' · ' + esc(m.nota) : ''}</small></div>
  <div class="row"><b class="${entra ? 'ok' : ''}">${entra ? '+' : '−'}${mx(m.monto)}</b><button class="link" data-a="editar" data-id="${m.id}" aria-label="Editar">✎</button></div></div>`;
}
const recientes = () => [...S.movs].sort((a, b) => b.fecha.localeCompare(a.fecha));

const VISTAS = {
  inicio() {
    const t = totales(S.movs), p = planSemanal(S, lunes(iso(new Date())));
    const debo = S.deudas.reduce((a, d) => a + pendiente(d, S.movs), 0);
    const gastado = p.real.necesidades + p.real.libre;
    return tarjetaRevisar() + `<div class="card hero"><small>Disponible</small><div class="big">${mx(t.disponible)}</div><small>Sin contar lo que ya apartaste</small></div>
    <div class="grid"><div class="card"><small>Ingreso semanal</small><br><b class="ok">${mx(p.ingreso)}</b></div><div class="card"><small>Gasto semanal</small><br><b>${mx(gastado)}</b></div>
    <div class="card"><small>Ahorrado</small><br><b>${mx(t.ahorrado)}</b></div><div class="card"><small>Debo</small><br><b class="${debo ? 'bad' : ''}">${mx(debo)}</b></div></div>
    <h2>Últimos movimientos</h2><div class="card">${recientes().slice(0, 6).map(filaMov).join('') || '<span class="mut">Toca + y registra tu primer ingreso.</span>'}</div>`;
  },
  historial() {
    return `<div class="card">${recientes().map(filaMov).join('') || '<span class="mut">Aún no hay movimientos.</span>'}</div>`;
  },
  plan() {
    const p = planSemanal(S, semana), t = totales(S.movs), c = S.config;
    let meta = '';
    if (c.meta) {
      const resta = Math.max(0, c.meta - t.ahorrado);
      meta = `<h2>Meta: ${esc(c.metaNombre || 'mi ahorro')}</h2><div class="card"><div class="row"><span>${mx(t.ahorrado)}</span><b>${mx(c.meta)}</b></div>
      <div class="bar"><i style="width:${Math.min(100, Math.max(0, t.ahorrado / c.meta * 100))}%"></i></div>
      <small>${!resta ? '¡Meta cumplida! 🎉' : p.ahorro ? `Con ${mx(p.ahorro)} por semana llegas en ${Math.ceil(resta / p.ahorro)} semanas` : 'Registra un ingreso para estimar el tiempo'}</small></div>`;
    }
    return `<div class="row"><button data-a="sem" data-n="-7">‹</button><b>${corta(p.inicio)} – ${corta(p.fin)}</b><button data-a="sem" data-n="7">›</button></div>
    <div class="card hero" style="margin-top:12px"><small>Ingreso de la semana</small><div class="big">${mx(p.ingreso)}</div></div>
    ${p.falta ? `<div class="card bad">⚠️ Para cumplir tus fechas límite faltan ${mx(p.falta)} esta semana. Revisa tus deudas.</div>` : ''}
    <div class="card">${p.ingreso ? barra('🏠 Necesidades', p.necesidades, p.real.necesidades, 'gastado') + barra('💳 Deudas', p.deudas, p.real.deudas, 'abonado') + barra('🐷 Ahorro', p.ahorro, p.real.ahorro, 'apartado') + barra('🎉 Libre', p.libre, p.real.libre, 'gastado') : '<span class="mut">Registra el ingreso de esta semana y aquí aparece tu plan.</span>'}
    <div class="actions"><button class="primary" data-a="mov" data-t="ahorro" data-m="${Math.max(0, p.ahorro - p.real.ahorro)}">Apartar ahorro</button><button data-a="mov" data-t="retiro">Retirar</button></div></div>${meta}`;
  },
  deudas() {
    return `<button class="primary" data-a="deuda" style="width:100%;margin-bottom:12px">Nueva deuda</button>` + (S.deudas.map(d => {
      const p = pendiente(d, S.movs);
      return `<div class="card"><div class="row"><b>${esc(d.nombre)}</b><span class="${p ? 'bad' : 'ok'}">${p ? mx(p) : 'Pagada ✓'}</span></div>
      <div class="bar"><i style="width:${(d.total - p) / d.total * 100}%"></i></div><small>De ${mx(d.total)}${d.limite ? ' · vence ' + corta(d.limite) : ''}</small>
      <div class="actions">${p ? `<button class="primary" data-a="mov" data-t="abono" data-d="${d.id}">Abonar</button>` : ''}<button data-a="deuda" data-id="${d.id}">Editar</button></div></div>`;
    }).join('') || '<div class="card mut">Sin deudas registradas.</div>');
  },
  ajustes() {
    const c = S.config;
    return `<h2>Mi plan</h2><form class="card" id="fPlan"><label>Necesidades %<input name="pNec" type="number" min="0" max="100" value="${c.pNec}"></label>
    <label>Deudas %<input name="pDeu" type="number" min="0" max="100" value="${c.pDeu}"></label><label>Ahorro %<input name="pAho" type="number" min="0" max="100" value="${c.pAho}"></label>
    <small>Lo que sobre es dinero libre.</small><label style="margin-top:12px">Nombre de tu meta<input name="metaNombre" value="${esc(c.metaNombre)}" placeholder="Laptop"></label>
    <label>Monto de la meta<input name="meta" inputmode="decimal" value="${c.meta ? c.meta / 100 : ''}"></label><button class="primary">Guardar plan</button></form>
    <h2>Google Sheets</h2><form class="card" id="fSync"><label>URL de la aplicación web<input name="url" type="url" value="${esc(conf.url)}" placeholder="https://script.google.com/macros/s/…/exec"></label>
    <label>Clave secreta<input name="token" type="password" value="${esc(conf.token)}"></label>${conf.error ? `<p class="bad">${esc(conf.error)}</p>` : ''}
    <button class="primary">Conectar y sincronizar</button><div class="actions"><button type="button" data-a="restaurar">Traer de Sheets</button><button type="button" data-a="forzar">Reemplazar Sheets</button></div></form>
    <h2>Respaldo local</h2><div class="card"><div class="actions" style="margin:0"><button data-a="exportar">Exportar</button><button data-a="importar">Importar</button></div><input type="file" id="archivo" accept=".json" hidden></div>`;
  }
};
const PESTANAS = [['inicio', '🏠', 'Inicio'], ['historial', '🧾', 'Historial'], ['plan', '🐷', 'Plan'], ['deudas', '💳', 'Deudas'], ['ajustes', '⚙️', 'Ajustes']];
function pinta() {
  $('#titulo').textContent = PESTANAS.find(p => p[0] === vista)[2];
  $('#vista').innerHTML = VISTAS[vista]();
  $('#nav').innerHTML = PESTANAS.map(([id, i, n]) => `<button data-a="ir" data-v="${id}" class="${id === vista ? 'on' : ''}"><b>${i}</b>${n}</button>`).join('');
  $('#fab').hidden = vista === 'ajustes';
  estadoSync();
}

// ---------- Formularios ----------
function abre(html, alGuardar, alBorrar) {
  const d = $('#dlg');
  d.innerHTML = `<form>${html}<div class="actions"><button type="button" id="cancela">Cancelar</button><button class="primary">Guardar</button></div>${alBorrar ? '<div class="actions"><button type="button" id="borra" class="bad">Eliminar</button></div>' : ''}</form>`;
  d.querySelector('form').onsubmit = e => { e.preventDefault(); if (alGuardar(Object.fromEntries(new FormData(e.target))) !== false) { d.close(); guarda(); } };
  d.querySelector('#cancela').onclick = () => d.close();
  if (alBorrar) d.querySelector('#borra').onclick = () => { if (confirm('¿Eliminar?') && alBorrar() !== false) { d.close(); guarda(); } };
  d.showModal();
}
function formMov(m, previo) {
  const x = m || previo || { tipo: 'gasto', fecha: iso(new Date()) };
  const fijo = x.tipo === 'abono' || x.tipo === 'ahorro' || x.tipo === 'retiro';
  const opt = (v, t, sel) => `<option value="${v}" ${v === sel ? 'selected' : ''}>${t}</option>`;
  abre(`<h3>${{ abono: 'Abono a deuda', ahorro: 'Apartar ahorro', retiro: 'Retirar ahorro' }[x.tipo] || 'Movimiento'}</h3>
    ${fijo ? '' : `<label>Tipo<select name="tipo">${opt('gasto', 'Gasto', x.tipo)}${opt('ingreso', 'Ingreso', x.tipo)}</select></label>`}
    <label>Monto<input name="monto" inputmode="decimal" required value="${x.monto ? x.monto / 100 : ''}"></label>
    ${fijo ? '' : `<label id="cat">Categoría (solo gastos)<select name="categoria">${[...NECESIDADES, ...GUSTOS].map(c => opt(c, c, x.categoria)).join('')}</select></label>`}
    <label>Fecha<input name="fecha" type="date" required value="${x.fecha}"></label><label>Nota<input name="nota" maxlength="200" value="${esc(x.nota)}"></label>`,
    f => {
      const monto = centavos(f.monto), tipo = f.tipo || x.tipo;
      if (monto <= 0) { alert('Escribe un monto mayor a 0'); return false; }
      if (tipo === 'abono') {
        const d = S.deudas.find(y => y.id === x.deudaId);
        const max = pendiente(d, S.movs.filter(y => y.id !== x.id));
        if (monto > max) { alert('El abono supera lo que debes: ' + mx(max)); return false; }
      }
      if (tipo === 'retiro') {
        const max = totales(S.movs.filter(y => y.id !== x.id)).ahorrado;
        if (monto > max) { alert('Solo tienes ahorrado ' + mx(max)); return false; }
      }
      const n = { id: m ? m.id : x.id || nuevoId(), tipo, monto, fecha: f.fecha, nota: f.nota.trim(), categoria: tipo === 'gasto' ? f.categoria : '', deudaId: x.deudaId || '' };
      if (m) Object.assign(m, n); else S.movs.push(n);
      if (!m && x.id) quita([x.id]);
    }, m && (() => { S.movs = S.movs.filter(y => y.id !== m.id); }));
  const t = $('#dlg [name=tipo]');
  if (t) (t.onchange = () => { $('#cat').hidden = t.value !== 'gasto'; })();
}
function formDeuda(d) {
  abre(`<h3>${d ? 'Editar' : 'Nueva'} deuda</h3><label>¿A quién o de qué?<input name="nombre" required value="${esc(d?.nombre)}"></label>
    <label>Monto total<input name="total" inputmode="decimal" required value="${d ? d.total / 100 : ''}"></label>
    <label>Fecha límite (opcional)<input name="limite" type="date" value="${d?.limite || ''}"></label>`,
    f => {
      const total = centavos(f.total);
      if (total <= 0) { alert('Escribe un monto mayor a 0'); return false; }
      const n = { id: d ? d.id : nuevoId(), nombre: f.nombre.trim(), total, limite: f.limite };
      if (d) Object.assign(d, n); else S.deudas.push(n);
    }, d && (() => {
      if (S.movs.some(m => m.deudaId === d.id)) { alert('Esta deuda tiene abonos. Elimina primero esos abonos desde el Historial.'); return false; }
      S.deudas = S.deudas.filter(y => y.id !== d.id);
    }));
}
const valido = d => d && Array.isArray(d.movs) && Array.isArray(d.deudas) && d.config;

// ---------- Eventos ----------
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-a]');
  if (e.target.closest('#fab')) return formMov();
  if (!b) return;
  const { a, id, v, n, t, d, m } = b.dataset;
  if (a === 'ir') { vista = v; pinta(); scrollTo(0, 0); }
  if (a === 'sem') { semana = sumaDias(semana, +n); pinta(); }
  if (a === 'aceptar') { const x = porRevisar.find(y => y.id === id); formMov(null, { id: x.id, tipo: x.tipo, monto: x.monto, categoria: x.categoria, nota: x.nota, fecha: x.fecha }); }
  if (a === 'descartar' && confirm('¿Descartar este aviso?')) {
    conf.descartados = [...(conf.descartados || []), id].slice(-200); guardaConf();
    porRevisar = porRevisar.filter(y => y.id !== id); pinta(); quita([id]);
  }
  if (a === 'editar') formMov(S.movs.find(x => x.id === id));
  if (a === 'mov') formMov(null, { tipo: t, deudaId: d, monto: +m || 0, fecha: iso(new Date()) });
  if (a === 'deuda') formDeuda(S.deudas.find(x => x.id === id));
  if (a === 'forzar' && conf.url && confirm('Los datos de la hoja se reemplazarán por los de este iPhone. ¿Continuar?')) { conf.pendiente = true; await sincroniza(true); pinta(); }
  if (a === 'restaurar' && conf.url && confirm('Los datos de este iPhone se reemplazarán por los de la hoja. ¿Continuar?')) {
    try {
      const r = await llama({ accion: 'leer' });
      if (!valido(r.datos)) throw new Error('La hoja todavía no tiene datos');
      S = r.datos; localStorage.setItem(CLAVE, JSON.stringify(S)); conf.pendiente = false; conf.error = ''; guardaConf(); pinta(); alert('Datos recuperados');
    } catch (err) { alert(err.message); }
  }
  if (a === 'exportar') {
    const enlace = document.createElement('a');
    enlace.href = URL.createObjectURL(new Blob([JSON.stringify(S)], { type: 'application/json' }));
    enlace.download = `milana-${iso(new Date())}.json`; enlace.click();
  }
  if (a === 'importar') {
    $('#archivo').onchange = async ev => {
      try {
        const datos = JSON.parse(await ev.target.files[0].text());
        if (!valido(datos)) throw 0;
        if (confirm('¿Reemplazar los datos actuales con este respaldo?')) { S = datos; guarda(); }
      } catch (_) { alert('El archivo no es un respaldo válido'); }
    };
    $('#archivo').click();
  }
});
document.addEventListener('submit', async e => {
  if (e.target.id !== 'fPlan' && e.target.id !== 'fSync') return;
  e.preventDefault();
  const f = Object.fromEntries(new FormData(e.target));
  if (e.target.id === 'fPlan') {
    const [pNec, pDeu, pAho] = [f.pNec, f.pDeu, f.pAho].map(x => Math.max(0, +x || 0));
    if (pNec + pDeu + pAho > 100) return alert('Los porcentajes suman más de 100');
    S.config = { pNec, pDeu, pAho, metaNombre: f.metaNombre.trim(), meta: Math.max(0, centavos(f.meta)) };
    guarda(); alert('Plan guardado');
  } else {
    const url = f.url.trim();
    if (url && !url.startsWith('https://script.google.com/')) return alert('La URL debe empezar con https://script.google.com/');
    Object.assign(conf, { url, token: f.token.trim(), pendiente: true, error: '' }); guardaConf();
    await sincroniza(); pinta();
  }
});
addEventListener('online', () => { sincroniza(); traeBandeja(); });
document.addEventListener('visibilitychange', () => { sincroniza(); traeBandeja(); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
navigator.storage?.persist?.();
pinta(); sincroniza(); traeBandeja();
