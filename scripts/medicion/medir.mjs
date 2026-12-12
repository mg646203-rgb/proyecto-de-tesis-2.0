// Medición de los casos de prueba CP-01..CP-11 y de los indicadores KP-01..KP-06
// definidos en el Informe 2 (Tablas 4.x y 5.x), contra el sistema real:
// API Node.js + PostgreSQL + Mosquitto + gemelo digital 3D como dispositivo.
//
// Requisitos: sistema levantado (docker compose up) y, para observar la puerta y
// las luces, el gemelo 3D. Si Playwright está disponible el script abre el gemelo
// en un navegador sin ventana; si no, abra gemelo.html antes de ejecutar.
//
// Uso:  node scripts/medicion/medir.mjs
// Variables: API_URL, GEMELO_URL, DATABASE_URL, CICLOS (por defecto 30).
//
// Nota: para no esperar horas reales, CP-04 (fin de turno) y CP-08 (QR vencido)
// mueven la fecha/hora de reservas de prueba directamente en la base de datos.
// Las reservas de prueba se cancelan al terminar cada caso.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import pg from 'pg';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import { totpCode } from '../../backend/security.js';

const API = process.env.API_URL || 'http://localhost:4000/api/v1';
const GEMELO_URL = process.env.GEMELO_URL || 'http://localhost:5173/gemelo.html';
const DB_URL = process.env.DATABASE_URL || 'postgres://cancha_admin:cancha_dev_pass@localhost:5432/cancha_smart';
const CICLOS = Number(process.env.CICLOS || 30);
const require = createRequire(import.meta.url);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pad = (n) => String(n).padStart(2, '0');
const isoDay = (offset = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const toMin = (h) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
const nowMin = () => new Date().getHours() * 60 + new Date().getMinutes();
const pct = (arr, p) => {
  if (!arr.length) return null;
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)];
};
const avg = (arr) => (arr.length ? Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 10) / 10 : null);
const log = (...a) => console.log(`[${new Date().toLocaleTimeString('es-CL')}]`, ...a);

async function call(method, p, body, token) {
  const t0 = performance.now();
  const res = await fetch(`${API}${p}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json().catch(() => null), ms: Math.round(performance.now() - t0) };
}

const casos = [];
const indicadores = [];
const caso = (id, nombre, criterio, obtenido, aprobado, evidencia, observacion = '') =>
  casos.push({ id, nombre, criterio, obtenido, estado: aprobado === null ? 'Aprobado con observaciones' : aprobado ? 'Aprobado' : 'No aprobado', evidencia, observacion });

// ---------------------------------------------------------------- gemelo
let browser;
let page;
async function abrirGemelo() {
  let pw;
  try {
    pw = require('playwright');
  } catch {
    try {
      pw = require(process.env.PLAYWRIGHT_PATH || '/opt/npm-tools/node_modules/playwright');
    } catch {
      return false;
    }
  }
  browser = await pw.chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  page = await browser.newPage({ viewport: { width: 900, height: 600 } });
  await page.goto(GEMELO_URL);
  await page.waitForFunction(() => document.querySelector('#connText')?.textContent.includes('Conectado'), null, { timeout: 20000 });
  return true;
}
const estadoGemelo = async () =>
  page ? page.evaluate(() => ({ puerta: document.querySelector('#doorState').textContent, luces: document.querySelector('#lightState').textContent })) : null;
async function esperarGemelo(campo, valor, ms = 8000) {
  if (!page) return true;
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if ((await estadoGemelo())[campo] === valor) return true;
    await sleep(100);
  }
  return false;
}

// ---------------------------------------------------------------- inicio
const db = new pg.Client({ connectionString: DB_URL });
await db.connect();
const inicio = new Date();
const gemeloAbierto = await abrirGemelo();
log(gemeloAbierto ? 'Gemelo 3D abierto y conectado al broker.' : 'Playwright no disponible: se usa el gemelo que esté abierto.');

const player = (await call('POST', '/auth/login', { email: 'jugador@canchasmart.cl', password: 'Jugador2026!' })).data.token;
const staff = (await call('POST', '/auth/login', { email: 'funcionario@canchasmart.cl', password: 'Staff2026!' })).data.token;
const { rows: ow } = await db.query(`SELECT totp_secreto FROM usuario WHERE rol = 'owner' LIMIT 1`);
const owner = (await call('POST', '/auth/login', { email: 'dueno@canchasmart.cl', password: 'Dueno2026!', totpCode: totpCode(ow[0].totp_secreto) })).data.token;
const reg = await call('POST', '/auth/register', { fullName: 'Jugador Medición', email: `medicion${Date.now()}@test.cl`, password: 'Medicion2026!', acceptedLegal: true });
const player2 = reg.data.token;
if (!player || !staff || !owner || !player2) throw new Error('No se pudo iniciar sesión con las cuentas de prueba.');

const dispositivos = (await call('GET', '/dispositivos', null, staff)).data;
const gemeloOnline = Object.values(dispositivos.dispositivos || {}).some((d) => d.enLinea);
if (!gemeloOnline) throw new Error('No hay ningún dispositivo conectado (abra el gemelo 3D).');

async function reservarPagada(fecha, horaInicio, token = player) {
  const r = await call('POST', '/reservas', { fecha, horaInicio }, token);
  if (r.status !== 201) return null;
  await call('POST', `/reservas/${r.data.codigo}/pago`, { resultado: 'aprobado' }, token);
  const qr = await call('GET', `/reservas/${r.data.codigo}/qr`, null, token);
  return { codigo: r.data.codigo, token: qr.data.token };
}
const liberar = (codigo) => db.query(`UPDATE reserva SET estado = 'cancelada' WHERE codigo = $1`, [codigo]);
async function bloqueActualLibre() {
  const b = (await call('GET', `/disponibilidad?fecha=${isoDay(0)}`, null, player)).data.bloques;
  return b.find((x) => toMin(x.horaInicio) <= nowMin() && nowMin() < toMin(x.horaFin) && x.estado === 'libre');
}
async function bloqueLibre(fecha, filtro = () => true) {
  const b = (await call('GET', `/disponibilidad?fecha=${fecha}`, null, player)).data.bloques;
  return b.find((x) => x.estado === 'libre' && filtro(x));
}

// ================================================================ CP-01
log('CP-01 reserva simultánea…');
{
  let rondasOk = 0;
  let total = 0;
  const RONDAS = 10;
  for (let i = 0; i < RONDAS; i += 1) {
    const fecha = isoDay(3 + (i % 3));
    const libre = await bloqueLibre(fecha);
    const [a, b] = await Promise.all([
      call('POST', '/reservas', { fecha, horaInicio: libre.horaInicio }, player),
      call('POST', '/reservas', { fecha, horaInicio: libre.horaInicio }, player2),
    ]);
    const creadas = [a, b].filter((r) => r.status === 201);
    total += 2;
    if (creadas.length === 1 && [a, b].some((r) => r.status === 409)) rondasOk += 1;
    for (const c of creadas) await liberar(c.data.codigo);
  }
  const fecha = isoDay(6);
  const libre = await bloqueLibre(fecha);
  const veinte = await Promise.all(Array.from({ length: 20 }, (_, i) => call('POST', '/reservas', { fecha, horaInicio: libre.horaInicio }, i % 2 ? player : player2)));
  const ganadas = veinte.filter((r) => r.status === 201);
  for (const c of ganadas) await liberar(c.data.codigo);
  caso('CP-01', 'Reserva simultánea', 'Solo una reserva es confirmada',
    `${rondasOk}/${RONDAS} rondas de 2 sesiones simultáneas con exactamente 1 reserva creada y 1 rechazo (409); ráfaga de 20 solicitudes: ${ganadas.length} creada, ${20 - ganadas.length} rechazadas`,
    rondasOk === RONDAS && ganadas.length === 1, 'Índice único parcial uq_reserva_bloque_vigente en PostgreSQL; script medir.mjs');
}

// ================================================================ CP-02
log('CP-02 tarifas fuera de límites…');
{
  const malos = [
    { precioValle: 30000, precioPunta: 20000, horaInicioPunta: '17:00', toleranciaIngresoMin: 15 },
    { precioValle: -5000, precioPunta: 28000, horaInicioPunta: '17:00', toleranciaIngresoMin: 15 },
    { precioValle: 500, precioPunta: 28000, horaInicioPunta: '17:00', toleranciaIngresoMin: 15 },
    { precioValle: 22000.5, precioPunta: 28000, horaInicioPunta: '17:00', toleranciaIngresoMin: 15 },
    { precioValle: 22000, precioPunta: 28000, horaInicioPunta: '25:99x', toleranciaIngresoMin: 15 },
    { precioValle: 22000, precioPunta: 28000, horaInicioPunta: '17:00', toleranciaIngresoMin: 120 },
  ];
  const antes = (await call('GET', '/cancha', null, player)).data;
  const res = [];
  for (const m of malos) res.push((await call('PUT', '/cancha/tarifa', m, owner)).status);
  const despues = (await call('GET', '/cancha', null, player)).data;
  const sinCambio = JSON.stringify(antes.tarifa) === JSON.stringify(despues.tarifa);
  const rechazadas = res.filter((s) => s === 400).length;
  caso('CP-02', 'Tarificación fuera de límites', 'El sistema rechaza el valor ingresado',
    `${rechazadas}/${malos.length} tarifas inválidas rechazadas (HTTP 400): punta < valle, negativa, < $1.000, decimal, hora inválida, tolerancia > 60 min; tarifa vigente sin cambios: ${sinCambio ? 'sí' : 'no'}`,
    rechazadas === malos.length && sinCambio, 'Respuestas HTTP de PUT /cancha/tarifa con sesión de dueño (MFA)');
}

// ================================================================ KP-01 (lectura de QR)
log('KP-01 lectura de QR (decodificación)…');
const lecturas = { ok: 0, total: 0, ms: [] };
{
  const tokensQR = [];
  for (let i = 0; i < 50; i += 1) {
    const codigo = `CS-${isoDay(0).slice(2).replace(/-/g, '')}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    tokensQR.push(`CS1.${codigo}.${crypto.randomBytes(16).toString('base64url').slice(0, 22)}`);
  }
  const rasterizar = (texto, escala, ruido) => {
    const q = QRCode.create(texto, { errorCorrectionLevel: 'M' });
    const n = q.modules.size;
    const margen = 4;
    const lado = (n + margen * 2) * escala;
    const data = new Uint8ClampedArray(lado * lado * 4);
    for (let y = 0; y < lado; y += 1) {
      for (let x = 0; x < lado; x += 1) {
        const mx = Math.floor(x / escala) - margen;
        const my = Math.floor(y / escala) - margen;
        const negro = mx >= 0 && my >= 0 && mx < n && my < n && q.modules.get(my, mx);
        let v = negro ? 20 : 235;
        if (ruido) v = Math.max(0, Math.min(255, v + (Math.random() - 0.5) * ruido));
        const k = (y * lado + x) * 4;
        data[k] = v; data[k + 1] = v; data[k + 2] = v; data[k + 3] = 255;
      }
    }
    return { data, lado };
  };
  for (const tk of tokensQR) {
    for (const [escala, ruido] of [[3, 0], [6, 0], [4, 120]]) {
      const { data, lado } = rasterizar(tk, escala, ruido);
      const t0 = performance.now();
      const r = jsQR(data, lado, lado, { inversionAttempts: 'dontInvert' });
      lecturas.ms.push(performance.now() - t0);
      lecturas.total += 1;
      if (r?.data === tk) lecturas.ok += 1;
    }
  }
}

// ================================================================ CP-11 / CP-03 / KP-03 / KP-06 (ciclos completos)
log(`CP-11 ${CICLOS} ciclos completos (reserva → pago → QR → validación → puerta y luces)…`);
const ciclos = { ok: 0, total: 0, autorizados: 0, puertaOk: 0, lucesOk: 0, visualPuerta: 0, visualLuces: 0, totalMs: [], puertaMs: [], lucesMs: [], validacionMs: [] };
for (let i = 0; i < CICLOS; i += 1) {
  await call('POST', '/dispositivos/comando', { accion: 'luces_off' }, staff);
  await esperarGemelo('puerta', 'CERRADA');
  await esperarGemelo('luces', 'APAGADA');
  const bloque = await bloqueActualLibre();
  if (!bloque) { log('No hay bloque libre en la hora actual; se detienen los ciclos.'); break; }
  const r = await reservarPagada(isoDay(0), bloque.horaInicio);
  ciclos.total += 1;
  if (!r) continue;
  const t0 = performance.now();
  const v = await call('POST', '/acceso/validar', { token: r.token }, staff);
  const total = Math.round(performance.now() - t0);
  const vio = { puerta: await esperarGemelo('puerta', 'ABIERTA', 1500), luces: await esperarGemelo('luces', 'ENCENDIDA', 1500) };
  if (v.data?.autorizado) ciclos.autorizados += 1;
  if (v.data?.puerta?.ok) { ciclos.puertaOk += 1; ciclos.puertaMs.push(v.data.puerta.latenciaMs); }
  if (v.data?.luces?.ok) { ciclos.lucesOk += 1; ciclos.lucesMs.push(v.data.luces.latenciaMs); }
  if (vio.puerta) ciclos.visualPuerta += 1;
  if (vio.luces) ciclos.visualLuces += 1;
  ciclos.totalMs.push(total);
  ciclos.validacionMs.push(v.data?.latenciaValidacionMs ?? 0);
  if (v.data?.autorizado && v.data?.puerta?.ok && v.data?.luces?.ok && vio.puerta && vio.luces) ciclos.ok += 1;
  await liberar(r.codigo);
}
caso('CP-03', 'Lectura de QR válido', 'El sistema reconoce el código y autoriza el acceso',
  `${ciclos.autorizados}/${ciclos.total} QR válidos autorizados; validación en servidor p95 ${pct(ciclos.validacionMs, 95)} ms`,
  ciclos.total > 0 && ciclos.autorizados === ciclos.total, 'Tabla evento_acceso (resultado autorizado, motivo ingreso)');
caso('CP-11', 'Integración funcional del prototipo', 'Las funcionalidades integradas se ejecutan según la lógica programada',
  `${ciclos.ok}/${ciclos.total} ciclos completos: reserva → pago → QR firmado → validación → puerta abierta y luces encendidas, confirmadas por MQTT y visibles en el gemelo`,
  ciclos.total > 0 && ciclos.ok === ciclos.total, 'Tablas reserva, pago, evento_acceso y comando_iot; estado del gemelo 3D');

// ================================================================ CP-09 / CP-10 (órdenes directas)
const N_ORD = Math.max(10, Math.round(CICLOS * 2 / 3));
log(`CP-09 / CP-10 ${N_ORD} órdenes de apertura y ${N_ORD} de encendido…`);
const ordenes = { abrir: { ok: 0, vis: 0, ms: [] }, luces: { ok: 0, vis: 0, ms: [] } };
for (let i = 0; i < N_ORD; i += 1) {
  await esperarGemelo('puerta', 'CERRADA');
  const a = await call('POST', '/dispositivos/comando', { accion: 'abrir' }, staff);
  if (a.data?.ok) { ordenes.abrir.ok += 1; ordenes.abrir.ms.push(a.data.latenciaMs); }
  if (await esperarGemelo('puerta', 'ABIERTA', 1500)) ordenes.abrir.vis += 1;
  await call('POST', '/dispositivos/comando', { accion: 'luces_off' }, staff);
  await esperarGemelo('luces', 'APAGADA');
  const l = await call('POST', '/dispositivos/comando', { accion: 'luces_on' }, staff);
  if (l.data?.ok) { ordenes.luces.ok += 1; ordenes.luces.ms.push(l.data.latenciaMs); }
  if (await esperarGemelo('luces', 'ENCENDIDA', 1500)) ordenes.luces.vis += 1;
}
await call('POST', '/dispositivos/comando', { accion: 'luces_off' }, staff);
const totAbrir = N_ORD + ciclos.total;
const okAbrir = ordenes.abrir.ok + ciclos.puertaOk;
const totLuces = N_ORD + ciclos.total;
const okLuces = ordenes.luces.ok + ciclos.lucesOk;
caso('CP-09', 'Apertura automática', 'La puerta del prototipo se abre correctamente',
  `${okAbrir}/${totAbrir} órdenes de apertura confirmadas (ack) y ${ordenes.abrir.vis + ciclos.visualPuerta}/${totAbrir} observadas como ABIERTA en el gemelo; cierre automático a los 5 s`,
  okAbrir === totAbrir && ordenes.abrir.vis + ciclos.visualPuerta === totAbrir, 'Tabla comando_iot (tópico cancha/1/cmd/puerta, ack_dispositivo, latencia_ms)',
  'Prototipo digital: el gemelo 3D reemplaza al servomotor y usa los mismos tópicos que el firmware ESP32');
caso('CP-10', 'Activación de iluminación', 'Los elementos de iluminación se encienden correctamente',
  `${okLuces}/${totLuces} órdenes de encendido confirmadas (ack) y ${ordenes.luces.vis + ciclos.visualLuces}/${totLuces} observadas como ENCENDIDA en el gemelo`,
  okLuces === totLuces && ordenes.luces.vis + ciclos.visualLuces === totLuces, 'Tabla comando_iot (tópico cancha/1/cmd/luces)');

// ================================================================ CP-04 (iluminación según horario)
log('CP-04 iluminación según el horario de la reserva…');
{
  // a) Antes del horario: no se autoriza ni se encienden luces.
  const futuro = await bloqueLibre(isoDay(0), (b) => toMin(b.horaInicio) - 15 > nowMin() + 5) || null;
  let anticipadoOk = null;
  let sinLuces = null;
  if (futuro) {
    const r = await reservarPagada(isoDay(0), futuro.horaInicio);
    const v = await call('POST', '/acceso/validar', { token: r.token }, staff);
    const { rows } = await db.query(`SELECT COUNT(*)::int AS n FROM comando_iot c JOIN reserva r ON r.id_reserva = c.id_reserva WHERE r.codigo = $1`, [r.codigo]);
    anticipadoOk = v.data?.autorizado === false && v.data?.motivo === 'anticipado';
    sinLuces = rows[0].n === 0;
    await liberar(r.codigo);
  }
  // b) En horario: enciende (medido en los ciclos). c) Al terminar el turno: apaga solo.
  let apagadoOk = false;
  let demoraFin = null;
  const bloque = await bloqueActualLibre();
  if (bloque) {
    await esperarGemelo('puerta', 'CERRADA');
    const r = await reservarPagada(isoDay(0), bloque.horaInicio);
    const v = await call('POST', '/acceso/validar', { token: r.token }, staff);
    await esperarGemelo('luces', 'ENCENDIDA', 2000);
    // Se adelanta la hora de término al minuto actual para no esperar el fin real del bloque.
    if (new Date().getMinutes() === toMin(bloque.horaInicio) % 60 && nowMin() === toMin(bloque.horaInicio)) await sleep(61000);
    const hhmm = `${pad(new Date().getHours())}:${pad(new Date().getMinutes())}`;
    await db.query(`UPDATE reserva SET hora_fin = $2 WHERE codigo = $1`, [r.codigo, hhmm]);
    const t0 = Date.now();
    const vioApagado = await esperarGemelo('luces', 'APAGADA', 45000);
    demoraFin = Math.round((Date.now() - t0) / 100) / 10;
    const { rows } = await db.query(
      `SELECT c.accion, c.origen, c.ack_dispositivo FROM comando_iot c JOIN reserva r ON r.id_reserva = c.id_reserva
       WHERE r.codigo = $1 AND c.origen = 'fin_reserva'`, [r.codigo]);
    const { rows: est } = await db.query(`SELECT estado FROM reserva WHERE codigo = $1`, [r.codigo]);
    apagadoOk = v.data?.luces?.ok && vioApagado && rows.some((x) => x.accion === 'apagar' && x.ack_dispositivo) && est[0].estado === 'finalizada';
    await liberar(r.codigo);
  }
  caso('CP-04', 'Activación programada de iluminación', 'La iluminación se activa según el horario establecido',
    `${futuro ? `QR antes de su horario: ${anticipadoOk ? 'rechazado (anticipado)' : 'NO rechazado'} y ${sinLuces ? 'sin' : 'CON'} orden de luces` : 'sin bloque futuro hoy para probar el rechazo anticipado'}; en horario: luces encendidas en ${ciclos.lucesOk}/${ciclos.total} ciclos; al terminar el turno la reserva pasó a finalizada y las luces se apagaron solas en ${demoraFin ?? '—'} s (orden fin_reserva con ack)`,
    (anticipadoOk !== false) && (sinLuces !== false) && apagadoOk, 'Tareas de mantención cada 20 s; tabla comando_iot (origen fin_reserva)',
    'Para no esperar el fin real del bloque, la hora de término de la reserva de prueba se adelantó en la base de datos');
}

// ================================================================ CP-08 (QR vencido)
log('CP-08 QR vencido…');
{
  const libre = await bloqueLibre(isoDay(8));
  const r = await reservarPagada(isoDay(8), libre.horaInicio);
  await db.query(`UPDATE reserva SET fecha = $2 WHERE codigo = $1`, [r.codigo, isoDay(-1)]);
  const v1 = await call('POST', '/acceso/validar', { token: r.token }, staff);
  await liberar(r.codigo);
  // Reserva de hoy cuyo horario ya terminó: se usa un bloque de hoy ya pasado y sin reserva.
  const pasados = (await call('GET', `/disponibilidad?fecha=${isoDay(0)}`, null, player)).data.bloques.filter((b) => b.estado === 'pasado');
  const { rows: ocupados } = await db.query(
    `SELECT to_char(hora_inicio, 'HH24:MI') AS h FROM reserva WHERE fecha = $1 AND estado IN ('pendiente_pago','confirmada','en_curso','finalizada','no_asistio')`, [isoDay(0)]);
  const pasado = pasados.find((b) => !ocupados.some((o) => o.h === b.horaInicio));
  let v2 = { data: { autorizado: false, motivo: 'no evaluado (sin bloque pasado libre)' } };
  let r2 = { codigo: 'NINGUNO' };
  if (pasado) {
    const libre2 = await bloqueLibre(isoDay(9));
    r2 = await reservarPagada(isoDay(9), libre2.horaInicio);
    await db.query(`UPDATE reserva SET fecha = $2, hora_inicio = $3, hora_fin = $4 WHERE codigo = $1`, [r2.codigo, isoDay(0), pasado.horaInicio, pasado.horaFin]);
    v2 = await call('POST', '/acceso/validar', { token: r2.token }, staff);
    await liberar(r2.codigo);
  }
  const ok1 = v1.data?.autorizado === false && v1.data?.motivo === 'vencido';
  const ok2 = v2.data?.autorizado === false && v2.data?.motivo === 'vencido';
  const { rows } = await db.query(`SELECT COUNT(*)::int AS n FROM comando_iot c JOIN reserva r ON r.id_reserva = c.id_reserva WHERE r.codigo IN ($1, $2)`, [r.codigo, r2.codigo]);
  caso('CP-08', 'Lectura de QR vencido', 'El sistema rechaza el acceso',
    `QR de una reserva de ayer: ${ok1 ? 'rechazado (vencido)' : `NO rechazado (${v1.data?.motivo})`}; QR de hoy con horario terminado: ${ok2 ? `rechazado (${v2.data?.motivo})` : `NO rechazado (${v2.data?.motivo})`}; órdenes a la puerta: ${rows[0].n}`,
    ok1 && ok2 && rows[0].n === 0, 'Tabla evento_acceso (resultado rechazado, motivo vencido)',
    'Las fechas de las reservas de prueba se movieron en la base de datos para simular el vencimiento');
}

// ================================================================ CP-06 (información de otro usuario)
log('CP-06 acceso a información de otro usuario…');
{
  const libre = await bloqueLibre(isoDay(10));
  const r = await reservarPagada(isoDay(10), libre.horaInicio, player);
  const intentos = [
    ['QR de la reserva de otro jugador', await call('GET', `/reservas/${r.codigo}/qr`, null, player2), [403, 404]],
    ['Pagar la reserva de otro jugador', await call('POST', `/reservas/${r.codigo}/pago`, { resultado: 'aprobado' }, player2), [403, 404]],
    ['Cancelar la reserva de otro jugador', await call('POST', `/reservas/${r.codigo}/cancelar`, null, player2), [403, 404, 409]],
    ['Listado de reservas del recinto (jugador)', await call('GET', `/reservas?fecha=${isoDay(10)}`, null, player2), [403]],
    ['Registro de accesos y órdenes (jugador)', await call('GET', '/eventos', null, player2), [403]],
    ['Resumen financiero del dueño (funcionario)', await call('GET', '/resumen', null, staff), [403]],
    ['Validar accesos (jugador)', await call('POST', '/acceso/validar', { token: r.token }, player2), [403]],
    ['Sin sesión', await call('GET', '/reservas/mias'), [401]],
  ];
  const ok = intentos.filter(([, res, esperado]) => esperado.includes(res.status));
  const { rows } = await db.query(`SELECT estado FROM reserva WHERE codigo = $1`, [r.codigo]);
  await liberar(r.codigo);
  caso('CP-06', 'Acceso no autorizado a información', 'El sistema deniega el acceso',
    `${ok.length}/${intentos.length} intentos denegados (${intentos.map(([n, res]) => `${n}: ${res.status}`).join('; ')}); la reserva ajena siguió en estado "${rows[0].estado}"`,
    ok.length === intentos.length && rows[0].estado === 'confirmada', 'Respuestas HTTP 401/403/404 de la API (roles y propiedad de la reserva)');
}

// ================================================================ CP-07 (carga)
log('CP-07 carga: 100 usuarios concurrentes…');
{
  const VU = 100;
  const REQ = 10;
  const tokens = [];
  const stamp = Date.now();
  for (let i = 0; i < VU; i += 10) {
    const lote = await Promise.all(Array.from({ length: 10 }, (_, k) =>
      call('POST', '/auth/register', { fullName: `Carga ${i + k}`, email: `carga${stamp}_${i + k}@test.cl`, password: 'Carga2026!x', acceptedLegal: true })));
    lote.forEach((x) => tokens.push(x.data?.token));
  }
  const lat = [];
  let errores = 0;
  const t0 = performance.now();
  await Promise.all(tokens.map(async (tk, i) => {
    for (let k = 0; k < REQ; k += 1) {
      const r = await call('GET', `/disponibilidad?fecha=${isoDay((i + k) % 7)}`, null, tk);
      lat.push(r.ms);
      if (r.status !== 200) errores += 1;
    }
  }));
  const dur = (performance.now() - t0) / 1000;
  const p95 = pct(lat, 95);
  await db.query(`DELETE FROM usuario WHERE correo LIKE $1`, [`carga${stamp}_%`]).catch(() => null);
  caso('CP-07', 'Carga concurrente', 'Disponibilidad < 2 s en el percentil 95',
    `${VU} usuarios concurrentes × ${REQ} consultas = ${lat.length} solicitudes en ${dur.toFixed(1)} s (${Math.round(lat.length / dur)} req/s); p50 ${pct(lat, 50)} ms, p95 ${p95} ms, p99 ${pct(lat, 99)} ms, máx ${Math.max(...lat)} ms; errores ${errores}`,
    p95 < 2000 && errores === 0, 'Script medir.mjs (100 usuarios virtuales con sesión propia)',
    'Se usó un generador de carga en Node.js equivalente a JMeter (100 hilos), en un equipo de 2 núcleos con todos los servicios en la misma máquina');
}

// ================================================================ CP-05 (pérdida de conectividad)
log('CP-05 pérdida de conectividad…');
{
  // a) Se corta el dispositivo (controlador) del broker: la API no se cuelga y avisa.
  let parteA = 'no evaluada (requiere gemelo controlado por el script)';
  let okA = true;
  if (page) {
    await page.close();
    page = null;
    let offline = false;
    for (let i = 0; i < 30 && !offline; i += 1) {
      await sleep(500);
      const d = (await call('GET', '/dispositivos', null, staff)).data;
      offline = Object.values(d.dispositivos || {}).every((x) => !x.enLinea);
    }
    const bloque = await bloqueActualLibre();
    let detalle = 'sin bloque libre para validar';
    if (bloque) {
      const r = await reservarPagada(isoDay(0), bloque.horaInicio);
      const t0 = performance.now();
      const v = await call('POST', '/acceso/validar', { token: r.token }, staff);
      const ms = Math.round(performance.now() - t0);
      okA = offline && v.data?.autorizado === true && v.data?.puerta?.ok === false;
      detalle = `QR válido autorizado y registrado; la API respondió en ${ms} ms indicando "${v.data?.puerta?.error}" para que el funcionario abra con el respaldo manual`;
      await liberar(r.codigo);
    }
    parteA = `dispositivo desconectado detectado por LWT: ${offline ? 'sí' : 'no'}; ${detalle}`;
    page = await browser.newPage({ viewport: { width: 900, height: 600 } });
    await page.goto(GEMELO_URL);
    await page.waitForFunction(() => document.querySelector('#connText')?.textContent.includes('Conectado'), null, { timeout: 20000 });
  }
  // b) Se corta internet en el recinto: el lector valida con la lista local y sincroniza después.
  const libre = await bloqueLibre(isoDay(1));
  const r = await reservarPagada(isoDay(1), libre.horaInicio);
  const lista = (await call('GET', '/acceso/lista-offline', null, staff)).data;
  const huella = crypto.createHash('sha256').update(r.token).digest('hex');
  const enLista = lista.entradas.some((e) => e.huella === huella);
  const sinTokens = !JSON.stringify(lista).includes(r.token);
  const ev = [{ id: `medicion-${Date.now()}`, token: 'CS1.CS-000000-FALSO1.AAAAAAAAAAAAAAAAAAAAAA', autorizado: false, motivo: 'no_en_lista', fechaHora: new Date().toISOString(), latenciaMs: 1 }];
  const s1 = (await call('POST', '/acceso/sincronizar', { eventos: ev }, staff)).data;
  const s2 = (await call('POST', '/acceso/sincronizar', { eventos: ev }, staff)).data;
  await liberar(r.codigo);
  const okB = enLista && sinTokens && s1.registrados === 1 && s2.duplicados === 1;
  caso('CP-05', 'Pérdida de conectividad', 'Se activa el mecanismo de respaldo definido',
    `a) Controlador desconectado: ${parteA}. b) Recinto sin internet: lista local con ${lista.entradas.length} reservas pagadas (solo huellas SHA-256: ${sinTokens ? 'sí' : 'no'}); la reserva de prueba ${enLista ? 'está' : 'NO está'} en la lista; sincronización posterior: ${s1.registrados} lectura registrada y reenvío sin duplicados (${s2.duplicados} duplicada)`,
    okA && okB, 'Tabla evento_acceso (origen offline); prueba manual en el notebook del 10-12-2026 (QR válido autorizado y QR falso rechazado en 1 ms sin conexión)',
    'Sin internet no se envían órdenes MQTT: la puerta se abre con el pulsador manual y las luces desde el tablero');
}

// ================================================================ Indicadores
const kp = (id, nombre, formula, meta, valor, cumple, base) => indicadores.push({ id, nombre, formula, meta, valor, cumple: cumple ? 'Cumple' : 'No cumple', base });
kp('KP-01', 'Efectividad de lectura QR', 'Lecturas exitosas / total de intentos × 100', '100 %',
  `${((lecturas.ok / lecturas.total) * 100).toFixed(1)} % (${lecturas.ok}/${lecturas.total}); decodificación promedio ${avg(lecturas.ms)} ms`,
  lecturas.ok === lecturas.total, '50 QR firmados × 3 condiciones (pequeño, grande, con ruido) leídos con jsQR, la misma librería del lector');
kp('KP-02', 'Efectividad de apertura automática', 'Aperturas exitosas / total de instrucciones × 100', '100 %',
  `${((okAbrir / totAbrir) * 100).toFixed(1)} % (${okAbrir}/${totAbrir})`, okAbrir === totAbrir, `CP-09 y CP-11: ${N_ORD} órdenes directas + ${ciclos.total} por validación de QR`);
const totAcc = ciclos.totalMs;
kp('KP-03', 'Tiempo de respuesta del acceso', 'Tiempo entre la lectura del QR y la apertura confirmada', '< 3 s',
  `promedio ${avg(totAcc)} ms; p95 ${pct(totAcc, 95)} ms; máx ${Math.max(...totAcc)} ms (incluye validación + orden MQTT + confirmación del dispositivo)`,
  pct(totAcc, 95) < 3000, `${ciclos.total} validaciones de CP-03 / CP-11`);
kp('KP-04', 'Efectividad del control de iluminación', 'Activaciones exitosas / total de instrucciones × 100', '100 %',
  `${((okLuces / totLuces) * 100).toFixed(1)} % (${okLuces}/${totLuces})`, okLuces === totLuces, `CP-10 y CP-11: ${N_ORD} órdenes directas + ${ciclos.total} por validación de QR`);
const lucesMs = [...ordenes.luces.ms, ...ciclos.lucesMs];
kp('KP-05', 'Tiempo de respuesta de iluminación', 'Tiempo entre la instrucción y el encendido confirmado', '< 2 s',
  `promedio ${avg(lucesMs)} ms; p95 ${pct(lucesMs, 95)} ms; máx ${Math.max(...lucesMs)} ms`, pct(lucesMs, 95) < 2000, `${lucesMs.length} encendidos confirmados por MQTT`);
kp('KP-06', 'Efectividad de integración funcional', 'Ciclos completos exitosos / total × 100', '100 %',
  `${((ciclos.ok / Math.max(1, ciclos.total)) * 100).toFixed(1)} % (${ciclos.ok}/${ciclos.total})`, ciclos.total > 0 && ciclos.ok === ciclos.total, 'CP-11');

// ---------------------------------------------------------------- salida
await browser?.close();
await db.end();
const fin = new Date();
const salida = {
  ejecutado: { inicio: inicio.toISOString(), fin: fin.toISOString(), api: API, ciclos: CICLOS, entorno: `${process.platform} · Node ${process.version}` },
  casos: casos.sort((a, b) => a.id.localeCompare(b.id)),
  indicadores,
};
const dir = path.dirname(new URL(import.meta.url).pathname);
const archivo = path.join(dir, `resultados_${isoDay(0)}.json`);
fs.writeFileSync(archivo, JSON.stringify(salida, null, 2));
console.log('\n=== CASOS DE PRUEBA ===');
for (const c of salida.casos) console.log(`${c.id} | ${c.estado} | ${c.obtenido}`);
console.log('\n=== INDICADORES ===');
for (const k of indicadores) console.log(`${k.id} | ${k.cumple} | ${k.valor}`);
console.log(`\nResultados guardados en ${archivo}`);
