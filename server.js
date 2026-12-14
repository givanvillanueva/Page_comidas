// Comidas del equipo: servidor sin dependencias (Node >= 18).
// Guarda todo en archivos CSV/JSON dentro de DATA_DIR (por defecto ./data).
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'));
const SEED_DIR = path.join(__dirname, 'seed');
const PUBLIC_DIR = path.join(__dirname, 'public');
const ADMIN_PIN = process.env.ADMIN_PIN || '';
const PKG = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8'));
const VERSION = PKG.versionNombre || PKG.version; // se muestra al pie de la página

const TABLES = {
  pedidos: ['id', 'fecha', 'nombre', 'orden', 'comida', 'complemento', 'pago', 'lugar', 'pagado', 'notas', 'creado'],
  tandas: ['id', 'fecha', 'nombre', 'que_dio', 'votos', 'notas', 'creado'],
  tiendita: ['id', 'fecha', 'nombre', 'tipo', 'torta', 'cantidad', 'precio', 'pagado', 'notas', 'creado'],
};

// ---------------------------------------------------------------- almacenamiento
fs.mkdirSync(DATA_DIR, { recursive: true });
for (const f of ['config.json', 'pedidos.csv', 'tandas.csv', 'tiendita.csv']) {
  const dest = path.join(DATA_DIR, f);
  if (!fs.existsSync(dest) && fs.existsSync(path.join(SEED_DIR, f))) {
    fs.copyFileSync(path.join(SEED_DIR, f), dest);
    console.log(`[init] ${f} copiado desde seed/`);
  }
}

function writeAtomic(file, text) {
  const tmp = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, text, 'utf8');
  fs.renameSync(tmp, file);
}

// ---------------------------------------------------------------- logs
// Una línea por evento en DATA_DIR/logs/app.log. Rota a app.log.1 al pasar de 5 MB.
// Nunca se registran PINs ni cuerpos de peticiones.
const LOG_DIR = path.join(DATA_DIR, 'logs');
const LOG_FILE = path.join(LOG_DIR, 'app.log');
const LOG_MAX = 5 * 1024 * 1024;
fs.mkdirSync(LOG_DIR, { recursive: true });
function log(level, msg) {
  const line = `${new Date().toISOString()} ${level.padEnd(5)} ${String(msg).replace(/[\r\n]+/g, ' ')}\n`;
  try {
    if (fs.existsSync(LOG_FILE) && fs.statSync(LOG_FILE).size > LOG_MAX) fs.renameSync(LOG_FILE, LOG_FILE + '.1');
    fs.appendFileSync(LOG_FILE, line, 'utf8');
  } catch (e) { console.error('No se pudo escribir el log:', e.message); }
  if (level !== 'INFO') process.stdout.write(line);
}
const evento = (req, msg) => { req._evt = msg; };

function parseCSV(text) {
  const rows = [];
  let row = [], field = '', q = false;
  text = text.replace(/^﻿/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else q = false;
      } else field += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows;
}

const csvCell = (v) => {
  const s = v == null ? '' : String(v);
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};
const toCSV = (cols, rows, cell = csvCell) =>
  [cols.join(','), ...rows.map((r) => cols.map((c) => cell(r[c])).join(','))].join('\n') + '\n';
// Para archivos que se abrirán en Excel: neutraliza fórmulas (=, +, -, @, tab, CR al inicio)
const safeCell = (v) => { const s = v == null ? '' : String(v); return csvCell(/^[=+\-@\t\r]/.test(s) ? "'" + s : s); };

const cache = {};
function load(name) {
  if (cache[name]) return cache[name];
  const file = path.join(DATA_DIR, name + '.csv');
  let rows = [];
  if (fs.existsSync(file)) {
    const [head, ...body] = parseCSV(fs.readFileSync(file, 'utf8'));
    if (head) rows = body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
  }
  return (cache[name] = rows);
}
function save(name) {
  writeAtomic(path.join(DATA_DIR, name + '.csv'), toCSV(TABLES[name], cache[name]));
}

function readJSON(file, fallback) {
  try { return JSON.parse(fs.readFileSync(path.join(DATA_DIR, file), 'utf8')); } catch { return fallback; }
}
const writeJSON = (file, obj) => writeAtomic(path.join(DATA_DIR, file), JSON.stringify(obj, null, 2));

const DEFAULT_CONFIG = {
  equipo: 'Mi equipo', horaCierre: '11:00', zonaHoraria: 'America/Merida',
  colaboradores: [], lugares: [], tamanos: ['Media orden', 'Orden Completa'], pagos: ['Transferencia', 'Efectivo'],
  tiendita: { nombre: 'Tiendita', menu: [], precios: { Interno: 20, Externo: 10 } },
  tandaParticipantes: [],
};
let config = { ...DEFAULT_CONFIG, ...readJSON('config.json', {}) };
let estado = readJSON('estado.json', {}); // { "YYYY-MM-DD": { cerrado: bool, por: "manual" } }

// ---------------------------------------------------------------- utilidades
const newId = () => crypto.randomBytes(6).toString('hex');
const nowISO = () => new Date().toISOString();
const clean = (v, max = 200) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s);

function localNow() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: config.zonaHoraria || 'America/Merida',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date());
  const p = Object.fromEntries(parts.map((x) => [x.type, x.value]));
  return { fecha: `${p.year}-${p.month}-${p.day}`, hora: `${p.hour}:${p.minute}` };
}

function estadoDe(fecha) {
  const { fecha: hoy, hora } = localNow();
  const manual = estado[fecha];
  let cerrado, motivo;
  if (manual && typeof manual.cerrado === 'boolean') {
    cerrado = manual.cerrado; motivo = cerrado ? 'Cerrado manualmente' : 'Reabierto manualmente';
  } else if (fecha < hoy) { cerrado = true; motivo = 'Día pasado'; }
  else if (fecha > hoy) { cerrado = false; motivo = 'Pedido anticipado'; }
  else { cerrado = hora >= config.horaCierre; motivo = cerrado ? `Cerró a las ${config.horaCierre}` : `Cierra a las ${config.horaCierre}`; }
  return { fecha, cerrado, motivo, horaCierre: config.horaCierre, hoy, hora };
}

// ---- PIN de admin con bloqueo por intentos fallidos (anti fuerza bruta)
const MAX_FALLOS = 5, BLOQUEO_MS = 15 * 60 * 1000;
const fallos = new Map(); // ip -> { n, hasta }
const clientIp = (req) =>
  (process.env.TRUST_PROXY ? String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() : '') || req.socket.remoteAddress || '?';
const bloqueado = (req) => { const f = fallos.get(clientIp(req)); return !!(f && f.hasta > Date.now()); };

function isAdmin(req) {
  if (!ADMIN_PIN) return true;
  if ('_admin' in req) return req._admin; // se evalúa una vez por petición
  const pin = String(req.headers['x-admin-pin'] || '');
  let ok = false;
  if (pin && !bloqueado(req)) {
    const a = crypto.createHash('sha256').update(pin).digest();
    const b = crypto.createHash('sha256').update(ADMIN_PIN).digest();
    ok = crypto.timingSafeEqual(a, b);
    const ip = clientIp(req);
    if (ok) fallos.delete(ip);
    else {
      const f = fallos.get(ip) || { n: 0, hasta: 0 };
      f.n++;
      log('WARN', `PIN de admin incorrecto ip=${ip} intento=${f.n}`);
      if (f.n >= MAX_FALLOS) { f.hasta = Date.now() + BLOQUEO_MS; f.n = 0; log('WARN', `PIN bloqueado 15 min ip=${ip}`); }
      fallos.set(ip, f);
    }
  } else if (pin) log('WARN', `Intento de PIN durante bloqueo ip=${clientIp(req)}`);
  return (req._admin = ok);
}
setInterval(() => { const now = Date.now(); for (const [ip, f] of fallos) if (f.hasta < now && f.n === 0) fallos.delete(ip); }, 60e3).unref();

class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const need = (cond, msg, status = 400) => { if (!cond) throw new HttpError(status, msg); };

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
};

function send(res, status, body, headers = {}) {
  const isStr = typeof body === 'string' || Buffer.isBuffer(body);
  res.writeHead(status, {
    ...SECURITY_HEADERS,
    'Content-Type': isStr ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(isStr ? body : JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const MAX = 1e6;
    if (Number(req.headers['content-length']) > MAX) { req.resume(); return reject(new HttpError(413, 'Cuerpo demasiado grande (máx. 1 MB)')); }
    let size = 0, excedido = false; const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX) excedido = true; // se sigue leyendo (sin guardar) para poder responder 413
      else chunks.push(c);
    });
    req.on('end', () => {
      if (excedido) return reject(new HttpError(413, 'Cuerpo demasiado grande (máx. 1 MB)'));
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch { reject(new HttpError(400, 'JSON inválido')); }
    });
    req.on('error', reject);
  });
}

// ---------------------------------------------------------------- pedidos
function pedidoDesde(body, base = {}) {
  const p = {
    ...base,
    fecha: isDate(body.fecha) ? body.fecha : base.fecha || localNow().fecha,
    nombre: clean(body.nombre ?? base.nombre, 60).toUpperCase(),
    orden: clean(body.orden ?? base.orden, 60),
    comida: clean(body.comida ?? base.comida),
    complemento: clean(body.complemento ?? base.complemento),
    pago: clean(body.pago ?? base.pago, 40),
    lugar: clean(body.lugar ?? base.lugar, 60).toUpperCase(),
    notas: clean(body.notas ?? base.notas),
    pagado: (body.pagado ?? base.pagado) === 'si' || body.pagado === true ? 'si' : 'no',
  };
  need(p.nombre, 'Falta el nombre');
  need(p.orden, 'Falta el tamaño de orden');
  need(p.comida, 'Falta la comida');
  need(p.pago, 'Falta la forma de pago');
  need(p.lugar, 'Falta el lugar');
  return p;
}

function puedeEditarDia(req, fecha) {
  need(!estadoDe(fecha).cerrado || isAdmin(req), 'El pedido de ese día ya está cerrado. Pide a un admin que lo reabra.', 409);
}

// ---------------------------------------------------------------- rutas
const routes = [];
const route = (method, pattern, handler) => {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => (keys.push(k), '([^/]+)')) + '$');
  routes.push({ method, re, keys, handler });
};
const adminOnly = (req) => need(isAdmin(req), 'Se requiere PIN de administrador', 403);

route('GET', '/api/config', () => ({ ...config, adminRequerido: !!ADMIN_PIN, version: VERSION }));
route('PUT', '/api/config', async (req) => {
  adminOnly(req);
  const b = await readBody(req);
  const list = (v, up) => (Array.isArray(v) ? v : []).map((x) => clean(x, 120)).filter(Boolean).map((x) => (up ? x.toUpperCase() : x));
  const hora = /^\d{2}:\d{2}$/.test(b.horaCierre) ? b.horaCierre : config.horaCierre;
  let zona = clean(b.zonaHoraria, 60) || config.zonaHoraria;
  try { new Intl.DateTimeFormat('en', { timeZone: zona }); } catch { throw new HttpError(400, 'Zona horaria inválida'); }
  const precios = {};
  for (const [k, v] of Object.entries(b.tiendita?.precios || {})) if (clean(k)) precios[clean(k, 30)] = Number(v) || 0;
  config = {
    equipo: clean(b.equipo, 80) || config.equipo,
    horaCierre: hora,
    zonaHoraria: zona,
    colaboradores: list(b.colaboradores, true),
    lugares: list(b.lugares, true),
    tamanos: list(b.tamanos),
    pagos: list(b.pagos),
    tiendita: { nombre: clean(b.tiendita?.nombre, 60) || 'Tiendita', menu: list(b.tiendita?.menu), precios },
    tandaParticipantes: list(b.tandaParticipantes, true),
  };
  writeJSON('config.json', config);
  evento(req, `ajustes guardados (colaboradores=${config.colaboradores.length}, lugares=${config.lugares.length}, cierre=${config.horaCierre})`);
  return { ...config, adminRequerido: !!ADMIN_PIN, version: VERSION };
});

route('POST', '/api/admin/check', (req) => {
  const ok = isAdmin(req);
  need(ok || !bloqueado(req), 'Demasiados intentos. Espera 15 minutos.', 429);
  return { ok, adminRequerido: !!ADMIN_PIN };
});

route('GET', '/api/estado', (req, { query }) => estadoDe(isDate(query.fecha) ? query.fecha : localNow().fecha));
route('POST', '/api/estado', async (req) => {
  adminOnly(req);
  const b = await readBody(req);
  need(isDate(b.fecha), 'Fecha inválida');
  if (b.cerrado === null || b.cerrado === undefined) delete estado[b.fecha];
  else estado[b.fecha] = { cerrado: !!b.cerrado, cuando: nowISO() };
  writeJSON('estado.json', estado);
  evento(req, `pedido del ${b.fecha} ${b.cerrado ? 'CERRADO' : b.cerrado === false ? 'REABIERTO' : 'vuelve a automático'}`);
  return estadoDe(b.fecha);
});

route('GET', '/api/pedidos', (req, { query }) => {
  let rows = load('pedidos');
  if (isDate(query.fecha)) rows = rows.filter((r) => r.fecha === query.fecha);
  if (isDate(query.desde)) rows = rows.filter((r) => r.fecha >= query.desde);
  if (isDate(query.hasta)) rows = rows.filter((r) => r.fecha <= query.hasta);
  return rows;
});
route('POST', '/api/pedidos', async (req) => {
  const p = pedidoDesde(await readBody(req));
  puedeEditarDia(req, p.fecha);
  const row = { ...p, id: newId(), creado: nowISO() };
  load('pedidos').push(row); save('pedidos');
  evento(req, `pedido creado id=${row.id} ${row.fecha} ${row.nombre} · ${row.lugar} · ${row.comida}`);
  return row;
});
route('PUT', '/api/pedidos/:id', async (req, { params }) => {
  const rows = load('pedidos');
  const i = rows.findIndex((r) => r.id === params.id);
  need(i >= 0, 'Pedido no encontrado', 404);
  puedeEditarDia(req, rows[i].fecha);
  const b = await readBody(req);
  if (isDate(b.fecha) && b.fecha !== rows[i].fecha) puedeEditarDia(req, b.fecha);
  rows[i] = pedidoDesde(b, rows[i]);
  save('pedidos');
  evento(req, `pedido editado id=${rows[i].id} ${rows[i].fecha} ${rows[i].nombre}`);
  return rows[i];
});
// marcar pagado no depende de que el día esté abierto
route('PATCH', '/api/pedidos/:id/pagado', async (req, { params }) => {
  const rows = load('pedidos');
  const r = rows.find((x) => x.id === params.id);
  need(r, 'Pedido no encontrado', 404);
  const b = await readBody(req);
  r.pagado = b.pagado ? 'si' : 'no'; save('pedidos');
  evento(req, `pedido ${r.pagado === 'si' ? 'PAGADO' : 'pendiente'} id=${r.id} ${r.nombre}`);
  return r;
});
route('DELETE', '/api/pedidos/:id', (req, { params }) => {
  const rows = load('pedidos');
  const i = rows.findIndex((r) => r.id === params.id);
  need(i >= 0, 'Pedido no encontrado', 404);
  puedeEditarDia(req, rows[i].fecha);
  evento(req, `pedido eliminado id=${rows[i].id} ${rows[i].fecha} ${rows[i].nombre} · ${rows[i].comida}`);
  rows.splice(i, 1); save('pedidos');
  return { ok: true };
});

// ---- tiendita
route('GET', '/api/tiendita', (req, { query }) => {
  let rows = load('tiendita');
  if (isDate(query.fecha)) rows = rows.filter((r) => r.fecha === query.fecha);
  return rows;
});
route('POST', '/api/tiendita', async (req) => {
  const b = await readBody(req);
  const tipo = clean(b.tipo, 30) || Object.keys(config.tiendita.precios)[0] || 'Interno';
  const row = {
    id: newId(),
    fecha: isDate(b.fecha) ? b.fecha : localNow().fecha,
    nombre: clean(b.nombre, 60).toUpperCase(),
    tipo,
    torta: clean(b.torta),
    cantidad: Math.max(1, Math.min(50, parseInt(b.cantidad, 10) || 1)),
    precio: Object.hasOwn(config.tiendita.precios, tipo) ? Number(config.tiendita.precios[tipo]) || 0 : 0,
    pagado: b.pagado ? 'si' : 'no',
    notas: clean(b.notas),
    creado: nowISO(),
  };
  need(row.nombre, 'Falta el nombre');
  need(row.torta, 'Elige una torta');
  need(Object.hasOwn(config.tiendita.precios, tipo), 'Tipo de precio inválido');
  load('tiendita').push(row); save('tiendita');
  evento(req, `torta pedida id=${row.id} ${row.fecha} ${row.nombre} ${row.cantidad}× ${row.torta} (${row.tipo})`);
  return row;
});
route('PATCH', '/api/tiendita/:id/pagado', async (req, { params }) => {
  const r = load('tiendita').find((x) => x.id === params.id);
  need(r, 'No encontrado', 404);
  r.pagado = (await readBody(req)).pagado ? 'si' : 'no'; save('tiendita');
  evento(req, `torta ${r.pagado === 'si' ? 'PAGADA' : 'pendiente'} id=${r.id} ${r.nombre}`);
  return r;
});
route('DELETE', '/api/tiendita/:id', (req, { params }) => {
  const rows = load('tiendita');
  const i = rows.findIndex((r) => r.id === params.id);
  need(i >= 0, 'No encontrado', 404);
  need(rows[i].fecha >= localNow().fecha || isAdmin(req), 'Solo un admin puede borrar pedidos de días pasados', 403);
  evento(req, `torta eliminada id=${rows[i].id} ${rows[i].fecha} ${rows[i].nombre} · ${rows[i].torta}`);
  rows.splice(i, 1); save('tiendita');
  return { ok: true };
});

// ---- tandas
const parseVotos = (s) => Object.fromEntries(String(s || '').split('|').filter(Boolean).map((x) => {
  const k = x.lastIndexOf(':'); return [x.slice(0, k), Number(x.slice(k + 1))];
}));
const fmtVotos = (o) => Object.entries(o).map(([k, v]) => `${k.replace(/[|:]/g, ' ')}:${v}`).join('|');

route('GET', '/api/tandas', () => ({
  participantes: config.tandaParticipantes,
  tandas: load('tandas').map((t) => ({ ...t, votos: parseVotos(t.votos) })),
}));
route('POST', '/api/tandas', async (req) => {
  const b = await readBody(req);
  const row = {
    id: newId(), fecha: isDate(b.fecha) ? b.fecha : localNow().fecha,
    nombre: clean(b.nombre, 60).toUpperCase(), que_dio: clean(b.que_dio), votos: '', notas: clean(b.notas), creado: nowISO(),
  };
  need(row.nombre, 'Falta el nombre');
  need(row.que_dio, 'Cuenta qué trajo 🙂');
  load('tandas').push(row); save('tandas');
  evento(req, `tanda registrada id=${row.id} ${row.fecha} ${row.nombre}: ${row.que_dio}`);
  return { ...row, votos: {} };
});
route('POST', '/api/tandas/:id/voto', async (req, { params }) => {
  const t = load('tandas').find((x) => x.id === params.id);
  need(t, 'Tanda no encontrada', 404);
  const b = await readBody(req);
  const quien = clean(b.votante, 60).toUpperCase();
  const pts = parseInt(b.puntos, 10);
  need(quien, 'Elige tu nombre para votar');
  need(pts >= 1 && pts <= 5, 'Calificación de 1 a 5');
  need(quien !== t.nombre, 'No puedes calificar tu propia tanda 😉');
  const v = parseVotos(t.votos); v[quien] = pts; t.votos = fmtVotos(v); save('tandas');
  evento(req, `voto ${quien} → tanda de ${t.nombre} (${pts}★)`);
  return { ...t, votos: v };
});
route('DELETE', '/api/tandas/:id', (req, { params }) => {
  adminOnly(req);
  const rows = load('tandas');
  const i = rows.findIndex((r) => r.id === params.id);
  need(i >= 0, 'Tanda no encontrada', 404);
  evento(req, `tanda eliminada id=${rows[i].id} ${rows[i].nombre}: ${rows[i].que_dio}`);
  rows.splice(i, 1); save('tandas');
  return { ok: true };
});

// ---- exportar
route('GET', '/api/export/:name', (req, { params }) => {
  const name = params.name.replace(/\.csv$/, '');
  need(TABLES[name], 'Tabla desconocida', 404);
  return {
    __raw: '\uFEFF' + toCSV(TABLES[name], load(name), safeCell),
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${name}-${localNow().fecha}.csv"`,
    },
  };
});

// ---- descargas de administración (logs y reporte de pruebas)
route('GET', '/api/admin/logs', (req) => {
  adminOnly(req);
  const partes = [LOG_FILE + '.1', LOG_FILE].filter((f) => fs.existsSync(f)).map((f) => fs.readFileSync(f, 'utf8'));
  evento(req, 'logs descargados');
  return {
    __raw: partes.join('') || '(sin eventos todavía)\n',
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Content-Disposition': `attachment; filename="logs-comidas-${localNow().fecha}.log"` },
  };
});
route('GET', '/api/admin/pruebas', (req) => {
  adminOnly(req);
  const f = path.join(__dirname, 'docs', 'pruebas.md');
  need(fs.existsSync(f), 'No se encontró docs/pruebas.md', 404);
  evento(req, 'reporte de pruebas descargado');
  return {
    __raw: fs.readFileSync(f, 'utf8'),
    headers: { 'Content-Type': 'text/markdown; charset=utf-8', 'Content-Disposition': 'attachment; filename="pruebas.md"' },
  };
});

// ---- registro de cambios (público)
route('GET', '/api/cambios', () => {
  const f = path.join(__dirname, 'docs', 'CAMBIOS.md');
  need(fs.existsSync(f), 'No se encontró docs/CAMBIOS.md', 404);
  return { __raw: fs.readFileSync(f, 'utf8'), headers: { 'Content-Type': 'text/markdown; charset=utf-8' } };
});

route('GET', '/healthz', () => ({ ok: true, version: VERSION }));

// ---------------------------------------------------------------- estáticos
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
function serveStatic(req, res, pathname) {
  let file = path.normalize(path.join(PUBLIC_DIR, decodeURIComponent(pathname)));
  if (file !== PUBLIC_DIR && !file.startsWith(PUBLIC_DIR + path.sep)) return send(res, 403, 'Prohibido');
  if (pathname === '/' || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(PUBLIC_DIR, 'index.html');
  res.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
  fs.createReadStream(file).pipe(res);
}

// ---------------------------------------------------------------- servidor
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const t0 = Date.now();
  // Se registran las llamadas a la API (no los archivos estáticos ni las lecturas sin errores, para no llenar el log)
  res.on('finish', () => {
    if (!url.pathname.startsWith('/api/')) return;
    if (req.method === 'GET' && res.statusCode < 400 && !req._evt) return;
    const level = res.statusCode >= 500 ? 'ERROR' : res.statusCode >= 400 ? 'WARN' : 'INFO';
    const quien = req._admin ? ' admin' : '';
    log(level, `${req.method} ${url.pathname} ${res.statusCode} ${Date.now() - t0}ms ip=${clientIp(req)}${quien}${req._evt ? ' | ' + req._evt : ''}${req._err ? ' | ' + req._err : ''}`);
  });
  try {
    if (url.pathname.startsWith('/api/') || url.pathname === '/healthz') {
      // Anti-CSRF: las escrituras deben ser JSON. Esto obliga al navegador a hacer preflight CORS
      // desde otro sitio, y como no enviamos cabeceras CORS, la petición se bloquea.
      if (['POST', 'PUT', 'PATCH'].includes(req.method) && !/^application\/json\b/i.test(req.headers['content-type'] || '')) {
        return send(res, 415, { error: 'Content-Type debe ser application/json' });
      }
      for (const r of routes) {
        if (r.method !== req.method) continue;
        const m = url.pathname.match(r.re);
        if (!m) continue;
        const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
        const out = await r.handler(req, { params, query: Object.fromEntries(url.searchParams) });
        if (out && out.__raw) return send(res, 200, out.__raw, out.headers);
        return send(res, 200, out);
      }
      return send(res, 404, { error: 'Ruta no encontrada' });
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Método no permitido');
    serveStatic(req, res, url.pathname);
  } catch (e) {
    const status = e.status || 500;
    req._err = status === 500 ? (e.stack || e.message) : e.message;
    send(res, status, { error: status === 500 ? 'Error interno' : e.message });
  }
});

server.listen(PORT, () => {
  log('INFO', `servidor iniciado versión=${VERSION} puerto=${PORT} datos=${DATA_DIR} pin=${ADMIN_PIN ? 'sí' : 'NO'}`);
  console.log(`🍽️  Comidas listo en http://localhost:${PORT}`);
  console.log(`   Datos en: ${DATA_DIR}`);
  if (!ADMIN_PIN) console.log('   ⚠️  ADMIN_PIN no está definido: cualquiera puede cerrar pedidos y editar ajustes.');
  else if (ADMIN_PIN.length < 6) console.log('   ⚠️  ADMIN_PIN es corto; usa al menos 6 caracteres.');
});

for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { log('INFO', `servidor detenido (${sig})`); process.exit(0); });
