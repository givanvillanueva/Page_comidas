'use strict';
/* Comidas del equipo — frontend sin dependencias */

// ============================================================ utilidades
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtN = (n) => new Intl.NumberFormat('es-MX').format(n);
const fmtMoney = (n) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 }).format(n);
const parseDate = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const isoDate = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addDays = (s, n) => { const d = parseDate(s); d.setDate(d.getDate() + n); return isoDate(d); };
const fmtFecha = (s, opts = { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) => (s ? parseDate(s).toLocaleDateString('es-MX', opts) : '—');
const daysBetween = (a, b) => Math.round((parseDate(b) - parseDate(a)) / 864e5);
const titleCase = (s) => String(s || '').toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase());
const normKey = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const niceLabel = (s) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.charAt(0).toUpperCase() + t.slice(1).toLowerCase(); };

// ---- identidad visual: avatares, colores de lugar, confeti
const hashHue = (s) => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h % 360; };
const initials = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const avatar = (n, cls = '') => `<span class="avatar ${cls}" style="--h:${hashHue(n)}" title="${esc(titleCase(n))}">${esc(initials(n))}</span>`;
const whoCell = (n) => `<span class="who-cell">${avatar(n)}${esc(titleCase(n))}</span>`;
// color fijo por lugar según su posición en Ajustes (8 colores; después se repiten)
function lugarColor(l) {
  const i = (state.config?.lugares || []).indexOf(l);
  return `var(--c${((i >= 0 ? i : hashHue(l)) % 8) + 1})`;
}
const lugarTag = (l) => `<span class="lugar-tag" style="--c:${lugarColor(l)}">${esc(titleCase(l))}</span>`;
const prefersReducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function confetti(from, emojis = ['🍗', '🥗', '🌮', '🍝', '🥑', '🎉', '✨']) {
  if (prefersReducedMotion()) return;
  const r = from?.getBoundingClientRect?.() || { left: innerWidth / 2, top: innerHeight / 2, width: 0, height: 0 };
  const x0 = r.left + r.width / 2, y0 = r.top + r.height / 2;
  for (let i = 0; i < 18; i++) {
    const el = document.createElement('span');
    el.textContent = emojis[i % emojis.length];
    const ang = Math.random() * Math.PI * 2, dist = 90 + Math.random() * 160;
    el.style.left = x0 + 'px'; el.style.top = y0 + 'px';
    el.style.setProperty('--dx', Math.cos(ang) * dist + 'px');
    el.style.setProperty('--dy', Math.sin(ang) * dist - 60 + 'px');
    el.style.setProperty('--rot', (Math.random() * 540 - 270) + 'deg');
    $('#fx').appendChild(el);
    setTimeout(() => el.remove(), 1400);
  }
}
const emptyState = (emoji, text) => `<div class="empty"><span class="big">${emoji}</span>${esc(text)}</div>`;

const state = {
  config: null,
  admin: false,
  pin: sessionStorage.getItem('adminPin') || '',
  me: localStorage.getItem('me') || '',
  hoy: null, // fecha del servidor
  dia: null, // fecha visible en "Pedido de hoy"
  estado: null,
  pedidosDia: [],
  editId: null,
  historico: null,
  tiendaFecha: null,
  tienda: [],
  tandas: null,
};

async function api(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json', ...(state.pin ? { 'X-Admin-Pin': state.pin } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Error ${res.status}`);
  return data;
}

function toast(msg, type = '') {
  const el = document.createElement('div');
  el.className = 'toast ' + type;
  el.textContent = msg;
  $('#toasts').appendChild(el);
  setTimeout(() => el.remove(), type === 'error' ? 5000 : 2800);
}
const fail = (e) => toast(e.message, 'error');

function fillSelect(sel, items, { placeholder, value, format = (x) => x } = {}) {
  sel.innerHTML = (placeholder !== undefined ? `<option value="">${esc(placeholder)}</option>` : '') +
    items.map((x) => `<option value="${esc(x)}">${esc(format(x))}</option>`).join('');
  if (value !== undefined) sel.value = value;
}

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); toast('Copiado al portapapeles ✅'); }
  catch {
    const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
    document.execCommand('copy'); ta.remove(); toast('Copiado ✅');
  }
}

// ============================================================ tooltip
const tip = $('#tooltip');
function showTip(e, html) {
  tip.innerHTML = html; tip.hidden = false;
  const r = tip.getBoundingClientRect();
  let x = e.clientX + 14, y = e.clientY + 14;
  if (x + r.width > innerWidth - 8) x = e.clientX - r.width - 14;
  if (y + r.height > innerHeight - 8) y = e.clientY - r.height - 14;
  tip.style.left = x + 'px'; tip.style.top = y + 'px';
}
const hideTip = () => { tip.hidden = true; };

// ============================================================ gráficas (SVG, una sola serie)
const SVGNS = 'http://www.w3.org/2000/svg';
const roundedTopBar = (x, y, w, h, r) => { // barra vertical, extremo redondeado arriba, anclada a la base
  r = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
};
const roundedRightBar = (x, y, w, h, r) => { // barra horizontal, extremo redondeado a la derecha
  r = Math.min(r, h / 2, w);
  return `M${x},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h - r}Q${x + w},${y + h} ${x + w - r},${y + h}H${x}Z`;
};
function niceMax(v) {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}
function attachTips(svg, data, unit) {
  svg.querySelectorAll('g.mark').forEach((g) => {
    const d = data[+g.dataset.i];
    g.addEventListener('mousemove', (e) => showTip(e, `${esc(d.tip || d.label)}<br><b>${fmtN(d.value)}</b> ${unit}`));
    g.addEventListener('mouseleave', hideTip);
  });
}

function hbarChart(el, data, { unit = 'órdenes', max = 10 } = {}) {
  data = data.slice(0, max);
  if (!data.length) { el.innerHTML = '<div class="empty">Sin datos para este filtro</div>'; return; }
  const W = 520, rowH = 26, gap = 8, labelW = 170, valW = 44, top = 4;
  const H = top + data.length * (rowH + gap);
  const vmax = Math.max(...data.map((d) => d.value));
  const scale = (v) => (v / vmax) * (W - labelW - valW);
  let s = `<svg viewBox="0 0 ${W} ${H}" xmlns="${SVGNS}" role="img">`;
  s += `<line class="baseline" x1="${labelW}" x2="${labelW}" y1="0" y2="${H - gap}"/>`;
  data.forEach((d, i) => {
    const y = top + i * (rowH + gap), w = Math.max(2, scale(d.value));
    const label = d.label.length > 24 ? d.label.slice(0, 23) + '…' : d.label;
    s += `<g class="mark" data-i="${i}">
      <rect class="bar-hit" x="0" y="${y - gap / 2}" width="${W}" height="${rowH + gap}"/>
      <text class="axis-label" x="${labelW - 8}" y="${y + rowH / 2 + 4}" text-anchor="end">${esc(label)}</text>
      <path class="bar" d="${roundedRightBar(labelW, y + 4, w, rowH - 8, 4)}"${d.color ? ` style="fill:${d.color}"` : ''}/>
      <text class="val" x="${labelW + w + 6}" y="${y + rowH / 2 + 4}">${fmtN(d.value)}</text>
    </g>`;
  });
  s += '</svg>';
  el.innerHTML = s;
  attachTips(el.querySelector('svg'), data, unit);
}

function vbarChart(el, data, { unit = 'órdenes', labelEvery = 1, showValues = true } = {}) {
  if (!data.length) { el.innerHTML = '<div class="empty">Sin datos para este filtro</div>'; return; }
  const W = 1000, H = 260, padL = 36, padB = 26, padT = 18;
  const plotW = W - padL, plotH = H - padB - padT;
  const vmax = niceMax(Math.max(...data.map((d) => d.value)));
  const step = plotW / data.length, bw = Math.max(4, Math.min(48, step - 2 - step * 0.25));
  let s = `<svg viewBox="0 0 ${W} ${H}" xmlns="${SVGNS}" role="img">`;
  for (let t = 0; t <= 4; t++) {
    const v = (vmax / 4) * t, y = padT + plotH - (v / vmax) * plotH;
    s += `<line class="${t ? 'gridline' : 'baseline'}" x1="${padL}" x2="${W}" y1="${y}" y2="${y}"/>`;
    s += `<text class="axis-label" x="${padL - 6}" y="${y + 4}" text-anchor="end">${fmtN(Math.round(v))}</text>`;
  }
  data.forEach((d, i) => {
    const h = (d.value / vmax) * plotH, x = padL + i * step + (step - bw) / 2, y = padT + plotH - h;
    s += `<g class="mark" data-i="${i}">
      <rect class="bar-hit" x="${padL + i * step}" y="${padT}" width="${step}" height="${plotH + padB}"/>
      ${d.value ? `<path class="bar" d="${roundedTopBar(x, y, bw, h, 4)}"/>` : ''}
      ${showValues && d.value ? `<text class="val" x="${x + bw / 2}" y="${y - 5}" text-anchor="middle">${fmtN(d.value)}</text>` : ''}
      ${i % labelEvery === 0 ? `<text class="axis-label" x="${x + bw / 2}" y="${H - 6}" text-anchor="middle">${esc(d.label)}</text>` : ''}
    </g>`;
  });
  s += '</svg>';
  el.innerHTML = s;
  attachTips(el.querySelector('svg'), data, unit);
}

// ============================================================ navegación
const VIEWS = ['hoy', 'historico', 'tiendita', 'tandas', 'ajustes'];
function showView() {
  const v = VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'hoy';
  VIEWS.forEach((x) => { $('#view-' + x).hidden = x !== v; });
  document.body.dataset.view = v;
  $$('.tabs a').forEach((a) => a.classList.toggle('active', a.dataset.tab === v));
  ({ hoy: loadDia, historico: loadHistorico, tiendita: loadTienda, tandas: loadTandas, ajustes: renderAjustes })[v]();
}

// ============================================================ config / identidad / admin
function applyConfig() {
  const c = state.config;
  $('#equipo').textContent = c.equipo;
  if (c.version) $('#app-version').textContent = c.version;
  document.title = `Comidas · ${c.equipo}`;
  $('#tab-tiendita').textContent = c.tiendita.nombre || 'Tiendita';
  $('#tiendita-nombre').textContent = c.tiendita.nombre || 'Tiendita';

  const everyone = [...new Set([...c.colaboradores, ...c.tandaParticipantes])].sort((a, b) => a.localeCompare(b, 'es'));
  fillSelect($('#me'), everyone, { placeholder: '— elige —', value: state.me, format: titleCase });

  const f = $('#form-pedido');
  fillSelect(f.nombre, c.colaboradores, { placeholder: 'Elige tu nombre', format: titleCase });
  fillSelect(f.lugar, c.lugares, { placeholder: 'Elige lugar', format: titleCase });
  $('#lugar-chips').innerHTML = c.lugares.map((l) => `<button type="button" class="chip" data-lugar="${esc(l)}" style="--c:${lugarColor(l)}">${esc(titleCase(l))}</button>`).join('');
  fillSelect(f.orden, c.tamanos);
  fillSelect(f.pago, c.pagos);
  if (state.me && c.colaboradores.includes(state.me)) f.nombre.value = state.me;

  $('#dl-colab').innerHTML = everyone.map((n) => `<option value="${esc(titleCase(n))}">`).join('');
  const t = $('#form-tienda');
  fillSelect(t.tipo, Object.keys(c.tiendita.precios), { format: (k) => `${k} (${fmtMoney(c.tiendita.precios[k])})` });
  fillSelect(t.torta, c.tiendita.menu, { placeholder: 'Elige tu torta' });
  if (state.me) t.nombre.value = titleCase(state.me);
  $('#tienda-precios').innerHTML = Object.entries(c.tiendita.precios).map(([k, v]) => `<div class="price-tag"><small>${esc(k)}</small><b>${fmtMoney(v)}</b></div>`).join('');
  $('#menu-cards').innerHTML = c.tiendita.menu.map((m) => {
    const [nombre, detalle] = m.split(/\s*\((.*)\)\s*$/);
    return `<button type="button" class="menu-card" data-torta="${esc(m)}"><span class="mc-ico">${tortaEmoji(m)}</span><span><b>${esc(nombre)}</b>${detalle ? `<small>${esc(detalle)}</small>` : ''}</span></button>`;
  }).join('');

  fillSelect($('#form-tanda').nombre, c.tandaParticipantes, { placeholder: 'Elige', format: titleCase });
}

function tortaEmoji(t) {
  const k = normKey(t);
  return k.includes('pollo') ? '🍗' : k.includes('hamburguesa') ? '🍔' : k.includes('huevo') || k.includes('cubana') ? '🍳'
    : k.includes('queso') ? '🧀' : k.includes('jamon') || k.includes('pierna') || k.includes('salami') ? '🥓'
    : k.includes('carne') ? '🥩' : k.includes('ensalada') ? '🥗' : '🥖';
}
const greeting = () => { const h = new Date().getHours(); return h < 12 ? '¡Buenos días' : h < 19 ? '¡Buenas tardes' : '¡Buenas noches'; };

function setAdmin(on) {
  state.admin = on;
  document.body.classList.toggle('is-admin', on);
  $('#btn-admin').textContent = on ? '🔓' : '🔒';
  $('#btn-admin').title = on ? 'Salir de modo admin' : 'Modo administrador';
}

$('#btn-admin').addEventListener('click', async () => {
  if (!state.config.adminRequerido) return toast('No hay PIN configurado: todos tienen permisos de admin.');
  if (state.admin) { state.pin = ''; sessionStorage.removeItem('adminPin'); setAdmin(false); return showView(); }
  const pin = prompt('PIN de administrador');
  if (!pin) return;
  state.pin = pin;
  const r = await api('POST', '/api/admin/check').catch((e) => ({ ok: false, error: e.message }));
  if (r.ok) { sessionStorage.setItem('adminPin', pin); setAdmin(true); toast('Modo admin activado'); showView(); }
  else { state.pin = ''; toast(r.error || 'PIN incorrecto', 'error'); }
});

$('#me').addEventListener('change', (e) => {
  state.me = e.target.value;
  localStorage.setItem('me', state.me);
  const f = $('#form-pedido');
  if (!state.editId && state.config.colaboradores.includes(state.me)) f.nombre.value = state.me;
  if (state.me) $('#form-tienda').nombre.value = titleCase(state.me);
  showView();
});

function initTheme() {
  const saved = localStorage.getItem('theme');
  if (saved) document.documentElement.dataset.theme = saved;
  $('#btn-theme').addEventListener('click', () => {
    const dark = document.documentElement.dataset.theme
      ? document.documentElement.dataset.theme === 'dark'
      : matchMedia('(prefers-color-scheme: dark)').matches;
    document.documentElement.dataset.theme = dark ? 'light' : 'dark';
    localStorage.setItem('theme', document.documentElement.dataset.theme);
  });
}

// ============================================================ PEDIDO DEL DÍA
async function loadDia() {
  if (!state.dia) state.dia = state.hoy;
  $('#hoy-fecha').value = state.dia;
  try {
    const [estado, pedidos] = await Promise.all([
      api('GET', `/api/estado?fecha=${state.dia}`),
      api('GET', `/api/pedidos?fecha=${state.dia}`),
    ]);
    state.estado = estado; state.pedidosDia = pedidos; state.hoy = estado.hoy; state.estadoAt = new Date();
    renderDia();
  } catch (e) { fail(e); }
  ensureHistorico().then(fillSuggestions).catch(() => {});
}

function renderDia() {
  const { estado, pedidosDia: rows } = state;
  const pill = $('#hoy-estado');
  pill.className = 'pill ' + (estado.cerrado ? 'closed' : 'open');
  pill.textContent = estado.cerrado ? '🔒 Pedido cerrado' : 'Pedido abierto';
  $('#hoy-saludo').textContent = `${greeting()}${state.me ? ', ' + titleCase(state.me).split(' ')[0] : ''}! 👋`;
  syncLugarChips();
  pill.title = estado.motivo;
  $('#hoy-toggle').textContent = estado.cerrado ? 'Reabrir pedido' : 'Cerrar pedido';
  updateCountdown();

  const form = $('#form-pedido');
  const locked = estado.cerrado && !state.admin;
  form.classList.toggle('locked', locked);
  $('#btn-guardar-pedido').disabled = locked;
  $('#btn-repetir').disabled = locked;
  $('#form-pedido-hint').textContent = locked
    ? `El pedido de este día está cerrado (${estado.motivo.toLowerCase()}).`
    : estado.fecha === estado.hoy ? `Los pedidos cierran a las ${estado.horaCierre}.` : estado.motivo;

  // tabla
  const tbody = $('#tabla-hoy tbody');
  $('#hoy-count').textContent = `(${rows.length})`;
  tbody.innerHTML = rows.length ? rows.map((r) => `
    <tr class="${r.nombre === state.me ? 'mine' : ''}">
      <td>${whoCell(r.nombre)}</td>
      <td>${lugarTag(r.lugar)}</td>
      <td>${esc(r.orden)}</td>
      <td>${esc(r.comida)}${r.notas ? `<br><small class="muted">📝 ${esc(r.notas)}</small>` : ''}</td>
      <td>${esc(r.complemento)}</td>
      <td>${esc(r.pago)}</td>
      <td><button class="toggle ${r.pagado === 'si' ? 'on' : ''}" data-pagado="${r.id}">${r.pagado === 'si' ? '✓ Pagado' : 'Pendiente'}</button></td>
      <td class="row-actions">${locked ? '' : `<button data-edit="${r.id}" title="Editar">✏️</button><button data-del="${r.id}" title="Eliminar">🗑️</button>`}</td>
    </tr>`).join('') : `<tr><td colspan="8">${emptyState('🍗', 'Nadie ha pedido todavía. ¡Sé el primero!')}</td></tr>`;

  // quién falta (solo hoy)
  const pidieron = new Set(rows.map((r) => r.nombre));
  if (estado.fecha === estado.hoy && rows.length) {
    const habituales = habitualesSinPedido(pidieron);
    $('#hoy-faltan').textContent = habituales.length ? `Suelen pedir y aún no: ${habituales.map(titleCase).join(', ')}` : '';
  } else $('#hoy-faltan').textContent = '';

  // KPIs
  const pend = rows.filter((r) => r.pagado !== 'si').length;
  const porPago = groupCount(rows, (r) => r.pago);
  $('#hoy-kpis').innerHTML = [
    kpi('Pedidos', rows.length, '', '🍽️'),
    kpi('Lugares', new Set(rows.map((r) => r.lugar)).size, '', '📍'),
    ...Object.entries(porPago).map(([k, v]) => kpi(k, v, '', /efectivo/i.test(k) ? '💵' : '💳')),
    kpi('Por pagar', pend, '', '⏳'),
  ].join('');

  // resumen por lugar
  const byLugar = groupBy(rows, (r) => r.lugar);
  $('#hoy-resumen').innerHTML = Object.keys(byLugar).length ? Object.entries(byLugar).map(([lugar, list]) => {
    const items = agruparItems(list);
    return `<div class="resumen-lugar" style="--c:${lugarColor(lugar)}">
      <h4><span>${lugarTag(lugar)} <span class="muted">· ${list.length} orden${list.length === 1 ? '' : 'es'}</span></span><button class="btn sm ghost" data-copy="${esc(lugar)}" title="Copiar solo ${esc(titleCase(lugar))}">📋 Copiar</button></h4>
      <ul>${Object.entries(items).map(([k, l]) => {
        const [orden, comida, comp] = k.split('|');
        return `<li><b>${l.length}×</b> ${esc(comida)}${comp ? ` con ${esc(comp.toLowerCase())}` : ''} <span class="muted">(${esc(orden.toLowerCase())})</span>
          <div class="avatars">${l.map((r) => avatar(r.nombre, 'xs')).join('')}</div>
          ${l.some((r) => r.notas) ? `<div class="who">${l.filter((r) => r.notas).map((r) => `📝 ${esc(titleCase(r.nombre))}: ${esc(r.notas)}`).join(' · ')}</div>` : ''}</li>`;
      }).join('')}</ul></div>`;
  }).join('') : emptyState('🧾', 'El resumen aparecerá aquí conforme lleguen los pedidos.');
}

function syncLugarChips() {
  const v = $('#form-pedido').lugar.value;
  $$('#lugar-chips .chip').forEach((c) => c.classList.toggle('on', c.dataset.lugar === v));
}

const agruparItems = (list) => groupBy(list, (r) => [r.orden, niceLabel(r.comida), niceLabel(r.complemento)].join('|'));

function bloqueLugar(lugar, list) {
  let t = `📍 *${titleCase(lugar)}* · ${list.length} orden${list.length === 1 ? '' : 'es'}\n`;
  t += Object.entries(agruparItems(list)).map(([k, l]) => {
    const [orden, comida, comp] = k.split('|');
    return `• ${l.length}× ${comida}${comp ? ` con ${comp.toLowerCase()}` : ''} (${orden.toLowerCase()})`;
  }).join('\n');
  t += '\n\n_Detalle_\n' + list.map((r, i) =>
    `${i + 1}. ${titleCase(r.nombre)}: ${r.orden} — ${r.comida}${r.complemento ? ` con ${r.complemento}` : ''}${r.notas ? ` (${r.notas})` : ''} · ${r.pago}`).join('\n');
  const pagos = groupCount(list, (r) => r.pago);
  t += '\n\n💳 ' + Object.entries(pagos).map(([k, v]) => `${v} ${k.toLowerCase()}`).join(' · ') + '\n';
  return t;
}

// lugar = undefined → todos los lugares
function resumenTexto(lugar) {
  const byLugar = groupBy(state.pedidosDia, (r) => r.lugar);
  const lugares = lugar ? [lugar] : Object.keys(byLugar);
  const head = `🍽️ *Pedido ${state.config.equipo}* — ${fmtFecha(state.dia, { weekday: 'long', day: 'numeric', month: 'long' })}\n\n`;
  return head + lugares.filter((l) => byLugar[l]).map((l) => bloqueLugar(l, byLugar[l])).join('\n————————\n\n');
}

function renderCopyMenu() {
  const byLugar = groupBy(state.pedidosDia, (r) => r.lugar);
  const n = state.pedidosDia.length;
  $('#copy-menu').innerHTML = n
    ? `<button data-copy="__all">📋 Todos los lugares <span class="muted">${n}</span></button>` +
      Object.entries(byLugar).map(([l, list]) => `<button data-copy="${esc(l)}">📍 ${esc(titleCase(l))} <span class="muted">${list.length}</span></button>`).join('')
    : '<div class="muted" style="padding:.5rem .75rem">No hay pedidos para copiar</div>';
}

function habitualesSinPedido(pidieron) {
  if (!state.historico) return [];
  const desde = addDays(state.hoy, -30);
  const cnt = groupCount(state.historico.filter((r) => r.fecha >= desde && r.fecha < state.hoy), (r) => r.nombre);
  return Object.entries(cnt).filter(([n, c]) => c >= 3 && !pidieron.has(n)).sort((a, b) => b[1] - a[1]).map(([n]) => n).slice(0, 8);
}

function updateCountdown() {
  const el = $('#hoy-countdown');
  const e = state.estado;
  if (!e || e.cerrado || e.fecha !== e.hoy) { el.textContent = ''; $('#hoy-progress').style.width = '0'; return; }
  const now = new Date();
  const [h, m] = e.horaCierre.split(':').map(Number);
  // diferencia calculada con la hora del servidor como referencia
  const [sh, sm] = e.hora.split(':').map(Number);
  const mins = h * 60 + m - (sh * 60 + sm) - Math.floor((now - state.estadoAt) / 60000);
  if (mins <= 0) { el.textContent = ''; loadDia(); return; }
  el.textContent = `⏰ Cierra en ${mins >= 60 ? Math.floor(mins / 60) + ' h ' : ''}${mins % 60} min`;
  // barra: avance del día desde las 8:00 hasta la hora de cierre
  const start = 8 * 60, end = h * 60 + m, nowMin = end - mins;
  $('#hoy-progress').style.width = Math.max(4, Math.min(100, ((nowMin - start) / Math.max(1, end - start)) * 100)) + '%';
}

function fillSuggestions() {
  const f = $('#form-pedido');
  const lugar = f.lugar.value;
  const src = (state.historico || []).filter((r) => !lugar || r.lugar === lugar);
  const top = (key) => {
    const m = new Map();
    for (const r of src) {
      const k = normKey(r[key]);
      if (!k) continue;
      const cur = m.get(k) || { label: niceLabel(r[key]), n: 0 };
      cur.n++; m.set(k, cur);
    }
    return [...m.values()].sort((a, b) => b.n - a.n).slice(0, 40).map((x) => `<option value="${esc(x.label)}">`).join('');
  };
  $('#dl-comidas').innerHTML = top('comida');
  $('#dl-complementos').innerHTML = top('complemento');
}

function resetPedidoForm() {
  const f = $('#form-pedido');
  state.editId = null;
  f.comida.value = f.complemento.value = f.notas.value = '';
  $('#form-pedido-titulo').innerHTML = '<span class="h-ico">📝</span>Haz tu pedido';
  $('#btn-guardar-pedido').textContent = 'Agregar pedido';
  $('#btn-cancelar-edicion').hidden = true;
}

function initDia() {
  const f = $('#form-pedido');
  f.lugar.addEventListener('change', () => { fillSuggestions(); syncLugarChips(); });
  $('#lugar-chips').addEventListener('click', (e) => {
    const c = e.target.closest('[data-lugar]'); if (!c || f.classList.contains('locked')) return;
    f.lugar.value = c.dataset.lugar; syncLugarChips(); fillSuggestions();
  });
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(f));
    body.fecha = state.dia;
    if (!state.editId && state.pedidosDia.some((r) => r.nombre === body.nombre) &&
        !confirm(`${titleCase(body.nombre)} ya tiene un pedido este día. ¿Agregar otro?`)) return;
    try {
      if (state.editId) await api('PUT', `/api/pedidos/${state.editId}`, body);
      else await api('POST', '/api/pedidos', body);
      if (!state.editId) confetti($('#btn-guardar-pedido'));
      toast(state.editId ? 'Pedido actualizado' : '¡Pedido agregado! 🍽️');
      if (!state.me) { state.me = body.nombre; localStorage.setItem('me', body.nombre); $('#me').value = body.nombre; }
      resetPedidoForm();
      state.historico = null;
      loadDia();
    } catch (err) { fail(err); }
  });
  $('#btn-cancelar-edicion').addEventListener('click', resetPedidoForm);
  $('#btn-repetir').addEventListener('click', async () => {
    const who = f.nombre.value || state.me;
    if (!who) return toast('Primero elige tu nombre', 'error');
    await ensureHistorico();
    const last = [...state.historico].reverse().find((r) => r.nombre === who && r.fecha < state.dia);
    if (!last) return toast('No encontré pedidos anteriores tuyos');
    for (const k of ['lugar', 'orden', 'pago']) if ([...f[k].options].some((o) => o.value === last[k])) f[k].value = last[k];
    f.comida.value = last.comida; f.complemento.value = last.complemento; f.notas.value = last.notas || '';
    fillSuggestions(); syncLugarChips();
    toast(`Cargado tu pedido del ${fmtFecha(last.fecha, { day: 'numeric', month: 'short' })}`);
  });

  $('#tabla-hoy').addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    try {
      if (b.dataset.pagado) {
        const r = state.pedidosDia.find((x) => x.id === b.dataset.pagado);
        Object.assign(r, await api('PATCH', `/api/pedidos/${r.id}/pagado`, { pagado: r.pagado !== 'si' }));
        renderDia();
      } else if (b.dataset.edit) {
        const r = state.pedidosDia.find((x) => x.id === b.dataset.edit);
        state.editId = r.id;
        for (const k of ['nombre', 'lugar', 'orden', 'pago', 'comida', 'complemento', 'notas']) f[k].value = r[k];
        $('#form-pedido-titulo').innerHTML = `<span class="h-ico">✏️</span>Editando pedido de ${esc(titleCase(r.nombre))}`;
        syncLugarChips();
        $('#btn-guardar-pedido').textContent = 'Guardar cambios';
        $('#btn-cancelar-edicion').hidden = false;
        f.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else if (b.dataset.del) {
        const r = state.pedidosDia.find((x) => x.id === b.dataset.del);
        if (!confirm(`¿Eliminar el pedido de ${titleCase(r.nombre)}?`)) return;
        await api('DELETE', `/api/pedidos/${r.id}`);
        toast('Pedido eliminado'); state.historico = null; loadDia();
      }
    } catch (err) { fail(err); }
  });

  $('#hoy-fecha').addEventListener('change', (e) => { if (e.target.value) { state.dia = e.target.value; resetPedidoForm(); loadDia(); } });
  $$('[data-day]').forEach((b) => b.addEventListener('click', () => { state.dia = addDays(state.dia, +b.dataset.day); resetPedidoForm(); loadDia(); }));
  $('#hoy-ir').addEventListener('click', () => { state.dia = state.hoy; resetPedidoForm(); loadDia(); });
  $('#hoy-toggle').addEventListener('click', async () => {
    try {
      state.estado = await api('POST', '/api/estado', { fecha: state.dia, cerrado: !state.estado.cerrado });
      state.estadoAt = new Date();
      toast(state.estado.cerrado ? 'Pedido cerrado 🔒' : 'Pedido reabierto 🔓');
      renderDia();
    } catch (err) { fail(err); }
  });
  const menu = $('#copy-menu');
  $('#btn-copiar-resumen').addEventListener('click', (e) => {
    e.stopPropagation();
    renderCopyMenu();
    menu.hidden = !menu.hidden;
  });
  document.addEventListener('click', () => { menu.hidden = true; });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') menu.hidden = true; });
  const onCopy = (e) => {
    const b = e.target.closest('[data-copy]');
    if (!b) return;
    e.stopPropagation();
    menu.hidden = true;
    copyText(resumenTexto(b.dataset.copy === '__all' ? undefined : b.dataset.copy));
  };
  menu.addEventListener('click', onCopy);
  $('#hoy-resumen').addEventListener('click', onCopy);
  setInterval(updateCountdown, 30000);
}

// ============================================================ helpers de datos
function groupBy(rows, fn) { const o = {}; for (const r of rows) (o[fn(r)] ||= []).push(r); return o; }
function groupCount(rows, fn) { const o = {}; for (const r of rows) { const k = fn(r); if (k) o[k] = (o[k] || 0) + 1; } return o; }
const kpi = (label, value, sub = '', icon = '') => `<div class="kpi">${icon ? `<div class="k-ico">${icon}</div>` : ''}<div class="label">${esc(label)}</div><div class="value">${typeof value === 'number' ? fmtN(value) : esc(value)}</div>${sub ? `<div class="sub" title="${esc(sub)}">${esc(sub)}</div>` : ''}</div>`;
async function ensureHistorico() {
  if (!state.historico) state.historico = await api('GET', '/api/pedidos');
  return state.historico;
}

// ============================================================ HISTÓRICO
const hist = { rango: '365', limit: 50 };

async function loadHistorico() {
  try { await ensureHistorico(); } catch (e) { return fail(e); }
  const all = state.historico;
  const lugares = [...new Set(all.map((r) => r.lugar).filter(Boolean))].sort();
  const personas = [...new Set(all.map((r) => r.nombre).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
  const lv = $('#hist-lugar').value, pv = $('#hist-persona').value;
  fillSelect($('#hist-lugar'), lugares, { placeholder: 'Todos', value: lv, format: titleCase });
  fillSelect($('#hist-persona'), personas, { placeholder: 'Todas', value: pv, format: titleCase });
  if (!$('#hist-desde').value) setRango(hist.rango);
  renderHistorico();
}

function setRango(r) {
  hist.rango = r;
  $$('#hist-rango button').forEach((b) => b.classList.toggle('active', b.dataset.r === r));
  const all = state.historico || [];
  $('#hist-hasta').value = state.hoy;
  $('#hist-desde').value = r === 'all' ? (all[0]?.fecha || state.hoy) : addDays(state.hoy, -Number(r));
}

function renderHistorico() {
  const desde = $('#hist-desde').value, hasta = $('#hist-hasta').value;
  const lugar = $('#hist-lugar').value, persona = $('#hist-persona').value;
  const rows = state.historico.filter((r) => (!desde || r.fecha >= desde) && (!hasta || r.fecha <= hasta) &&
    (!lugar || r.lugar === lugar) && (!persona || r.nombre === persona));

  // KPIs
  const dias = new Set(rows.map((r) => r.fecha)).size;
  const topOf = (fn) => Object.entries(groupCount(rows, fn)).sort((a, b) => b[1] - a[1])[0];
  const tl = topOf((r) => r.lugar), tc = topOf((r) => normKey(r.comida));
  const tcLabel = tc ? niceLabel(rows.find((r) => normKey(r.comida) === tc[0]).comida) : '—';
  $('#hist-kpis').innerHTML = [
    kpi('Órdenes', rows.length, `${fmtFecha(desde, { day: 'numeric', month: 'short', year: '2-digit' })} – ${fmtFecha(hasta, { day: 'numeric', month: 'short', year: '2-digit' })}`, '🍽️'),
    kpi('Días con pedido', dias, '', '📅'),
    kpi('Promedio por día', dias ? (rows.length / dias).toFixed(1) : '0', 'órdenes por día con pedido', '📈'),
    kpi('Personas', new Set(rows.map((r) => r.nombre)).size, 'distintas', '👥'),
    kpi('Lugar favorito', tl ? titleCase(tl[0]) : '—', tl ? `${fmtN(tl[1])} órdenes (${Math.round((tl[1] / rows.length) * 100)}%)` : '', '📍'),
    kpi('Platillo estrella', tc ? `${fmtN(tc[1])}` : '—', tcLabel, '⭐'),
  ].join('');

  // por mes (continuo, incluye meses en cero)
  const porMes = groupCount(rows, (r) => r.fecha.slice(0, 7));
  const meses = [];
  if (rows.length) {
    let d = parseDate(desde.slice(0, 7) + '-01');
    const end = hasta.slice(0, 7);
    while (isoDate(d).slice(0, 7) <= end) { meses.push(isoDate(d).slice(0, 7)); d.setMonth(d.getMonth() + 1); }
  }
  const mesData = meses.map((m) => {
    const dt = parseDate(m + '-01');
    return {
      label: dt.toLocaleDateString('es-MX', { month: 'short' }).replace('.', '') + (dt.getMonth() === 0 || meses.length <= 14 ? ` ${String(dt.getFullYear()).slice(2)}` : ''),
      tip: dt.toLocaleDateString('es-MX', { month: 'long', year: 'numeric' }),
      value: porMes[m] || 0,
    };
  });
  vbarChart($('#ch-mes'), mesData, { labelEvery: Math.ceil(mesData.length / 16), showValues: mesData.length <= 24 });

  const toSorted = (obj, labelFn = (k) => k) => Object.entries(obj).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ label: labelFn(k), value: v }));
  hbarChart($('#ch-lugar'), Object.entries(groupCount(rows, (r) => r.lugar)).sort((a, b) => b[1] - a[1])
    .map(([k, v]) => ({ label: titleCase(k), value: v, color: lugarColor(k) })));

  const comidaLabels = {};
  rows.forEach((r) => { const k = normKey(r.comida); if (k && !comidaLabels[k]) comidaLabels[k] = niceLabel(r.comida); });
  hbarChart($('#ch-comida'), toSorted(groupCount(rows, (r) => normKey(r.comida)), (k) => comidaLabels[k]).map((d) => ({ ...d, tip: d.label })));
  hbarChart($('#ch-persona'), toSorted(groupCount(rows, (r) => r.nombre), titleCase));

  const DOW = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
  const DOWL = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  const dow = groupCount(rows, (r) => String(parseDate(r.fecha).getDay()));
  vbarChart($('#ch-dia'), [1, 2, 3, 4, 5, 6, 0].filter((d) => d < 6 && d > 0 || dow[d]).map((d) => ({ label: DOW[d], tip: DOWL[d], value: dow[d] || 0 })));

  // tabla
  const q = normKey($('#hist-buscar').value);
  const filtered = (q ? rows.filter((r) => normKey([r.nombre, r.comida, r.complemento, r.lugar].join(' ')).includes(q)) : rows).slice().reverse();
  $('#hist-count').textContent = `(${fmtN(filtered.length)})`;
  $('#tabla-hist tbody').innerHTML = filtered.slice(0, hist.limit).map((r) => `
    <tr><td style="white-space:nowrap">${esc(fmtFecha(r.fecha, { day: '2-digit', month: 'short', year: 'numeric' }))}</td>
    <td>${whoCell(r.nombre)}</td><td>${lugarTag(r.lugar)}</td><td>${esc(r.orden)}</td>
    <td>${esc(r.comida)}</td><td>${esc(r.complemento)}</td><td>${esc(r.pago)}</td></tr>`).join('') ||
    '<tr><td colspan="7" class="empty">Sin registros</td></tr>';
  $('#hist-mas').hidden = filtered.length <= hist.limit;
}

function initHistorico() {
  $$('#hist-rango button').forEach((b) => b.addEventListener('click', () => { setRango(b.dataset.r); hist.limit = 50; renderHistorico(); }));
  ['#hist-desde', '#hist-hasta'].forEach((s) => $(s).addEventListener('change', () => {
    hist.rango = null; $$('#hist-rango button').forEach((b) => b.classList.remove('active')); renderHistorico();
  }));
  ['#hist-lugar', '#hist-persona'].forEach((s) => $(s).addEventListener('change', () => { hist.limit = 50; renderHistorico(); }));
  let t; $('#hist-buscar').addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { hist.limit = 50; renderHistorico(); }, 200); });
  $('#hist-mas').addEventListener('click', () => { hist.limit += 100; renderHistorico(); });
}

// ============================================================ TIENDITA
async function loadTienda() {
  if (!state.tiendaFecha) state.tiendaFecha = state.hoy;
  $('#tienda-fecha').value = state.tiendaFecha;
  try { state.tienda = await api('GET', `/api/tiendita?fecha=${state.tiendaFecha}`); renderTienda(); } catch (e) { fail(e); }
}

function renderTienda() {
  const rows = state.tienda;
  const total = (r) => Number(r.precio) * Number(r.cantidad);
  const sum = (list) => list.reduce((a, r) => a + total(r), 0);
  const tortas = rows.reduce((a, r) => a + Number(r.cantidad), 0);
  const cobrado = sum(rows.filter((r) => r.pagado === 'si'));
  $('#tienda-count').textContent = `(${rows.length})`;
  $('#tienda-kpis').innerHTML = [kpi('Tortas', tortas, '', '🥖'), kpi('Total', fmtMoney(sum(rows)), '', '💰'), kpi('Cobrado', fmtMoney(cobrado), '', '✅'), kpi('Pendiente', fmtMoney(sum(rows) - cobrado), '', '⏳')].join('');

  const porTorta = {};
  rows.forEach((r) => { porTorta[r.torta] = (porTorta[r.torta] || 0) + Number(r.cantidad); });
  $('#tienda-resumen').innerHTML = rows.length
    ? `<div class="resumen-lugar" style="--c:var(--c3)"><ul>${Object.entries(porTorta).sort((a, b) => b[1] - a[1]).map(([t, n]) => `<li>${tortaEmoji(t)} <b>${n}×</b> ${esc(t)}</li>`).join('')}</ul></div>`
    : emptyState('🥖', 'Aún no hay pedidos para esta fecha.');

  $('#tabla-tienda tbody').innerHTML = rows.length ? rows.map((r, i) => `
    <tr class="${r.nombre === state.me ? 'mine' : ''}">
      <td>${i + 1}</td><td>${whoCell(r.nombre)}</td><td><span class="badge">${esc(r.tipo)}</span></td>
      <td>${tortaEmoji(r.torta)} ${esc(r.torta)}${r.notas ? `<br><small class="muted">📝 ${esc(r.notas)}</small>` : ''}</td>
      <td class="num">${fmtN(Number(r.cantidad) || 0)}</td><td class="num">${fmtMoney(total(r))}</td>
      <td><button class="toggle ${r.pagado === 'si' ? 'on' : ''}" data-pagado="${r.id}">${r.pagado === 'si' ? '✓ Pagado' : 'Pendiente'}</button></td>
      <td class="row-actions"><button data-del="${r.id}" title="Eliminar">🗑️</button></td>
    </tr>`).join('') : `<tr><td colspan="8">${emptyState('🥖', 'Sin pedidos. ¿Se te antoja una torta?')}</td></tr>`;
  updateSubtotal();
}

function updateSubtotal() {
  const f = $('#form-tienda');
  const p = state.config.tiendita.precios[f.tipo.value] || 0;
  $('#tienda-subtotal').textContent = `Subtotal: ${fmtMoney(p * (Number(f.cantidad.value) || 1))}`;
}

function initTienda() {
  const f = $('#form-tienda');
  f.tipo.addEventListener('change', updateSubtotal);
  f.cantidad.addEventListener('input', updateSubtotal);
  const syncMenu = () => $$('#menu-cards .menu-card').forEach((c) => c.classList.toggle('on', c.dataset.torta === f.torta.value));
  f.torta.addEventListener('change', syncMenu);
  $('#menu-cards').addEventListener('click', (e) => {
    const c = e.target.closest('[data-torta]'); if (!c) return;
    f.torta.value = c.dataset.torta; syncMenu();
  });
  $('#tienda-fecha').addEventListener('change', (e) => { state.tiendaFecha = e.target.value || state.hoy; loadTienda(); });
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('POST', '/api/tiendita', { ...Object.fromEntries(new FormData(f)), fecha: state.tiendaFecha });
      confetti(f.querySelector('.btn.primary'), ['🥖', '🧀', '🥓', '🌶️', '✨']);
      toast('Torta agregada 🥖');
      f.cantidad.value = 1; f.notas.value = '';
      loadTienda();
    } catch (err) { fail(err); }
  });
  $('#tabla-tienda').addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    try {
      if (b.dataset.pagado) {
        const r = state.tienda.find((x) => x.id === b.dataset.pagado);
        Object.assign(r, await api('PATCH', `/api/tiendita/${r.id}/pagado`, { pagado: r.pagado !== 'si' }));
        renderTienda();
      } else if (b.dataset.del) {
        const r = state.tienda.find((x) => x.id === b.dataset.del);
        if (!confirm(`¿Eliminar la torta de ${titleCase(r.nombre)}?`)) return;
        await api('DELETE', `/api/tiendita/${r.id}`); loadTienda();
      }
    } catch (err) { fail(err); }
  });
  $('#btn-copiar-tienda').addEventListener('click', () => {
    const rows = state.tienda;
    if (!rows.length) return toast('No hay pedidos para copiar');
    const porTorta = {};
    rows.forEach((r) => { porTorta[r.torta] = (porTorta[r.torta] || 0) + Number(r.cantidad); });
    let t = `🥖 *${state.config.tiendita.nombre}* — ${fmtFecha(state.tiendaFecha, { weekday: 'long', day: 'numeric', month: 'long' })}\n\n`;
    t += Object.entries(porTorta).map(([k, n]) => `• ${n}× ${k}`).join('\n');
    t += `\n\n*Detalle*\n` + rows.map((r, i) => `${i + 1}. ${titleCase(r.nombre)}: ${r.cantidad}× ${r.torta}${r.notas ? ` (${r.notas})` : ''}`).join('\n');
    t += `\n\nTotal: ${fmtMoney(rows.reduce((a, r) => a + r.precio * r.cantidad, 0))}`;
    copyText(t);
  });
}

// ============================================================ TANDAS
const avgVotos = (v) => { const vals = Object.values(v || {}); return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null; };

async function loadTandas() {
  try { state.tandas = await api('GET', '/api/tandas'); renderTandas(); } catch (e) { fail(e); }
}

function starsHTML(t) {
  const avg = avgVotos(t.votos);
  const mine = state.me ? t.votos[state.me] : undefined;
  const own = state.me === t.nombre;
  const shown = Math.round(mine ?? avg ?? 0);
  const btns = [1, 2, 3, 4, 5].map((n) => `<button data-voto="${t.id}" data-pts="${n}" class="${n <= shown ? 'on' : ''} ${mine ? 'mine' : ''}" title="${own ? 'Es tu tanda' : n + ' estrella' + (n > 1 ? 's' : '')}" ${own ? 'disabled' : ''}>★</button>`).join('');
  const n = Object.keys(t.votos).length;
  return `<span class="stars ${own ? 'readonly' : ''}">${btns}</span> <span class="avg">${avg ? avg.toFixed(1) : '—'} · ${n} voto${n === 1 ? '' : 's'}</span>`;
}

function renderTandas() {
  const { participantes, tandas } = state.tandas;
  const hoy = state.hoy;
  const porPersona = groupBy(tandas, (t) => t.nombre);

  const filas = participantes.map((n, i) => {
    const list = (porPersona[n] || []).slice().sort((a, b) => (a.fecha || '').localeCompare(b.fecha || ''));
    const last = list[list.length - 1];
    const fechada = [...list].reverse().find((t) => t.fecha);
    const avgs = list.map((t) => avgVotos(t.votos)).filter((x) => x != null);
    return {
      n, i, list, last,
      fecha: fechada?.fecha || '',
      dias: fechada ? daysBetween(fechada.fecha, hoy) : null,
      avg: avgs.length ? avgs.reduce((a, b) => a + b, 0) / avgs.length : null,
    };
  });

  // Turno: primero quien nunca ha dado (en orden de la lista), luego quien tiene más días sin dar
  const cola = filas.slice().sort((a, b) => {
    if (!a.list.length !== !b.list.length) return a.list.length ? 1 : -1;
    if (!a.list.length) return a.i - b.i;
    if (!a.fecha !== !b.fecha) return a.fecha ? 1 : -1;
    return (a.fecha || '').localeCompare(b.fecha || '') || a.i - b.i;
  });
  const next = cola[0];
  $('#tanda-turno').innerHTML = next ? `
    <div class="turno">${avatar(next.n, 'lg')}
      <div><div class="turno-nombre">${esc(titleCase(next.n))}</div>
      <div class="turno-info">${next.list.length ? `Su última tanda fue hace ${next.dias ?? '?'} días` : 'Todavía no ha dado tanda 👀'}</div></div>
    </div>` : '<div class="turno-info">Agrega participantes en Ajustes</div>';
  $('#tanda-cola').innerHTML = cola.length > 1 ? `<div class="cola-title">Después siguen</div>
    <ol class="cola">${cola.slice(1, 5).map((f, i) => `<li><span class="pos">${i + 2}</span>${avatar(f.n, 'xs')}${esc(titleCase(f.n))}${f.list.length ? '' : '<span class="debe">debe</span>'}</li>`).join('')}</ol>` : '';

  // Top / bottom por promedio de estrellas
  const rated = tandas.map((t) => ({ ...t, avg: avgVotos(t.votos) })).filter((t) => t.avg != null);
  const rankLi = (t) => `<li><b>${esc(titleCase(t.nombre))}</b> · <span class="star-on">${'★'.repeat(Math.round(t.avg))}</span><span class="muted">${'★'.repeat(5 - Math.round(t.avg))}</span> <span class="avg">${t.avg.toFixed(1)}</span><span class="que">${esc(t.que_dio)}</span></li>`;
  const sorted = rated.slice().sort((a, b) => b.avg - a.avg || (b.fecha || '').localeCompare(a.fecha || ''));
  const top = sorted.slice(0, 3);
  const MEDAL = ['🥇', '🥈', '🥉'];
  $('#tanda-top').innerHTML = top.length ? [1, 0, 2].filter((i) => top[i]).map((i) => `
    <div class="step s${i + 1}">
      <div class="medal">${MEDAL[i]}</div>${avatar(top[i].nombre)}
      <div class="pname">${esc(titleCase(top[i].nombre))}</div>
      <div class="que">${esc(top[i].que_dio)}</div>
      <div class="block">★ ${top[i].avg.toFixed(1)}</div>
    </div>`).join('') : emptyState('🏆', 'Aún no hay calificaciones');
  $('#tanda-bottom').innerHTML = sorted.length > 3 ? sorted.slice(-Math.min(3, sorted.length - 3)).reverse().map(rankLi).join('') : '<li class="muted">Aún no hay suficientes calificaciones</li>';

  // Historial
  const histList = tandas.slice().sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));
  $('#tanda-hist').innerHTML = histList.map((t) => `
    <li>${avatar(t.nombre)}<div class="info"><b>${esc(titleCase(t.nombre))}</b> — ${esc(t.que_dio)}<br>
      <small>${t.fecha ? fmtFecha(t.fecha) : esc(t.notas || 'Sin fecha')}</small></div>
      <div>${starsHTML(t)}</div>
      ${state.admin ? `<div class="row-actions"><button data-deltanda="${t.id}" title="Eliminar">🗑️</button></div>` : ''}
    </li>`).join('') || '<li class="empty">Sin tandas registradas</li>';

  // Tabla de participantes (en orden de turno)
  $('#tabla-tandas tbody').innerHTML = cola.map((f, i) => `
    <tr class="${f.n === state.me ? 'mine' : ''}">
      <td>${i + 1}</td>
      <td>${whoCell(f.n)} ${f.list.length ? '' : '<span class="badge bad">debe tanda</span>'}</td>
      <td>${f.fecha ? esc(fmtFecha(f.fecha, { day: 'numeric', month: 'short', year: 'numeric' })) : f.list.length ? esc(f.last.notas || 'Sin fecha') : '—'}</td>
      <td class="num">${f.dias ?? '—'}</td>
      <td>${f.last ? esc(f.last.que_dio) : '—'}</td>
      <td class="num">${f.list.length}</td>
      <td>${f.avg != null ? `<span class="star-on">${'★'.repeat(Math.round(f.avg))}</span><span class="muted">${'★'.repeat(5 - Math.round(f.avg))}</span> <span class="avg">${f.avg.toFixed(1)}</span>` : '<span class="muted">—</span>'}</td>
    </tr>`).join('');

  const ft = $('#form-tanda');
  if (!ft.fecha.value) ft.fecha.value = hoy;
  if (!ft.nombre.value && next) ft.nombre.value = next.n;
}

function initTandas() {
  const f = $('#form-tanda');
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('POST', '/api/tandas', Object.fromEntries(new FormData(f)));
      confetti(f.querySelector('.btn.primary'), ['🍩', '🎂', '🍪', '🍦', '🎉']);
      toast('Tanda registrada 🎉'); f.que_dio.value = ''; f.nombre.value = ''; loadTandas();
    } catch (err) { fail(err); }
  });
  $('#tanda-hist').addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    try {
      if (b.dataset.voto) {
        if (!state.me) return toast('Elige tu nombre en «Soy» (arriba) para votar', 'error');
        await api('POST', `/api/tandas/${b.dataset.voto}/voto`, { votante: state.me, puntos: +b.dataset.pts });
        toast('¡Gracias por calificar! ⭐'); loadTandas();
      } else if (b.dataset.deltanda) {
        if (!confirm('¿Eliminar esta tanda?')) return;
        await api('DELETE', `/api/tandas/${b.dataset.deltanda}`); loadTandas();
      }
    } catch (err) { fail(err); }
  });
}

// ============================================================ AJUSTES
function renderAjustes() {
  const c = state.config, f = $('#form-ajustes');
  f.equipo.value = c.equipo; f.horaCierre.value = c.horaCierre; f.zonaHoraria.value = c.zonaHoraria;
  for (const k of ['colaboradores', 'lugares', 'tamanos', 'pagos', 'tandaParticipantes']) f[k].value = c[k].join('\n');
  f.menu.value = c.tiendita.menu.join('\n');
  f.tiendaNombre.value = c.tiendita.nombre;
  f.precios.value = Object.entries(c.tiendita.precios).map(([k, v]) => `${k} = ${v}`).join('\n');
  const ro = !state.admin;
  $$('input, textarea', f).forEach((el) => { el.readOnly = ro; });
  $('#ajustes-aviso').textContent = ro ? '🔒 Solo lectura. Entra en modo admin para editar.' : '';
  $('#admin-aviso').textContent = ro ? '🔒 Entra en modo admin para descargar.' : '';
}

// Descarga con el PIN en la cabecera (un <a href> normal no puede enviarlo)
async function descargar(url) {
  try {
    const res = await fetch(url, { headers: state.pin ? { 'X-Admin-Pin': state.pin } : {} });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Error ${res.status}`);
    const nombre = (res.headers.get('Content-Disposition') || '').match(/filename="([^"]+)"/)?.[1] || 'descarga';
    const a = document.createElement('a');
    a.href = URL.createObjectURL(await res.blob());
    a.download = nombre;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast(`Descargado ${nombre}`);
  } catch (e) { fail(e); }
}

function initAjustes() {
  $$('[data-descarga]').forEach((b) => b.addEventListener('click', () => descargar(b.dataset.descarga)));
  const f = $('#form-ajustes');
  const lines = (s) => s.split('\n').map((x) => x.trim()).filter(Boolean);
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const precios = {};
    lines(f.precios.value).forEach((l) => { const [k, v] = l.split('='); if (k && v) precios[k.trim()] = Number(v.trim()) || 0; });
    try {
      state.config = await api('PUT', '/api/config', {
        equipo: f.equipo.value, horaCierre: f.horaCierre.value, zonaHoraria: f.zonaHoraria.value,
        colaboradores: lines(f.colaboradores.value), lugares: lines(f.lugares.value),
        tamanos: lines(f.tamanos.value), pagos: lines(f.pagos.value), tandaParticipantes: lines(f.tandaParticipantes.value),
        tiendita: { nombre: f.tiendaNombre.value, menu: lines(f.menu.value), precios },
      });
      applyConfig(); renderAjustes(); toast('Ajustes guardados ✅');
    } catch (err) { fail(err); }
  });
}

// ============================================================ registro de cambios
// Markdown mínimo: títulos, listas, negritas y código (el texto se escapa primero)
function miniMarkdown(md) {
  const inline = (t) => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`(.+?)`/g, '<code>$1</code>');
  let html = '', inList = false;
  for (const line of md.split(/\r?\n/)) {
    const li = line.match(/^\s*[-*]\s+(.*)/);
    if (li) { if (!inList) { html += '<ul>'; inList = true; } html += `<li>${inline(li[1])}</li>`; continue; }
    if (inList) { html += '</ul>'; inList = false; }
    const h = line.match(/^(#{1,3})\s+(.*)/);
    if (h) html += `<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`;
    else if (line.trim()) html += `<p>${inline(line)}</p>`;
  }
  return html + (inList ? '</ul>' : '');
}
function initCambios() {
  const dlg = $('#dlg-cambios');
  $('#btn-cambios').addEventListener('click', async () => {
    dlg.showModal();
    try {
      const res = await fetch('/api/cambios');
      if (!res.ok) throw new Error('No se pudo cargar el registro de cambios');
      $('#dlg-cambios-body').innerHTML = miniMarkdown(await res.text());
    } catch (e) { $('#dlg-cambios-body').textContent = e.message; }
  });
  $('#dlg-cambios-cerrar').addEventListener('click', () => dlg.close());
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
}

// ============================================================ arranque
(async function init() {
  initTheme();
  try {
    state.config = await api('GET', '/api/config');
    const est = await api('GET', '/api/estado');
    state.hoy = est.hoy; state.estadoAt = new Date();
  } catch (e) { return fail(e); }
  applyConfig();
  if (!state.config.adminRequerido) setAdmin(true);
  else if (state.pin) setAdmin((await api('POST', '/api/admin/check').catch(() => ({}))).ok === true);
  initDia(); initHistorico(); initTienda(); initTandas(); initAjustes(); initCambios();
  window.addEventListener('hashchange', showView);
  showView();
})();
