// Gestión del dueño: cierre de horarios, reporte mensual y cuadre de caja.
import { query } from './db.js';
import { broadcast } from './events.js';
import { HttpError, buildBlocks, getCancha } from './reservas.js';
import { todayIso, toMinutes } from './time.js';
import { totalesGastosMes } from './gastos.js';

const PAGADAS = ['confirmada', 'en_curso', 'finalizada', 'no_asistio'];
const MEDIOS = { pasarela_simulada: 'En línea (pasarela de pago)', efectivo: 'Efectivo', transferencia: 'Transferencia' };
const esFecha = (f) => /^\d{4}-\d{2}-\d{2}$/.test(String(f || ''));
const esHora = (h) => /^\d{2}:\d{2}$/.test(String(h || ''));

// ---------------------------------------------------------------------------
// Cierre de horarios (mantención, lluvia, eventos)
// ---------------------------------------------------------------------------
export async function listarBloqueos(desde = todayIso()) {
  if (!esFecha(desde)) throw new HttpError(400, 'Fecha inválida.');
  const cancha = await getCancha();
  const { rows } = await query(
    `SELECT b.id_bloqueo AS id, to_char(b.fecha, 'YYYY-MM-DD') AS fecha,
            to_char(b.hora_inicio, 'HH24:MI') AS "horaInicio", to_char(b.hora_fin, 'HH24:MI') AS "horaFin",
            b.motivo, u.nombre AS "creadoPor", b.creado_en AS "creadoEn"
     FROM bloqueo_horario b LEFT JOIN usuario u ON u.id_usuario = b.id_usuario
     WHERE b.id_cancha = $1 AND b.fecha >= $2
     ORDER BY b.fecha, b.hora_inicio LIMIT 200`,
    [cancha.id, desde]
  );
  return rows;
}

export async function crearBloqueo(user, { fecha, horaInicio, horaFin, motivo }) {
  const cancha = await getCancha();
  const texto = String(motivo || '').trim();
  if (!esFecha(fecha) || fecha < todayIso()) throw new HttpError(400, 'Elige una fecha desde hoy en adelante.');
  if (!esHora(horaInicio) || !esHora(horaFin) || toMinutes(horaFin) <= toMinutes(horaInicio)) {
    throw new HttpError(400, 'La hora de término debe ser posterior a la de inicio.');
  }
  const bloques = buildBlocks(cancha);
  const valido = bloques.some((b) => b.horaInicio === horaInicio) && bloques.some((b) => b.horaFin === horaFin);
  if (!valido) {
    throw new HttpError(400, `Usa horas de bloque completas dentro del horario de atención (${cancha.horaApertura}–${cancha.horaCierre}).`);
  }
  if (texto.length < 3 || texto.length > 80) throw new HttpError(400, 'Indica el motivo (3 a 80 caracteres).');

  // No se cierra un horario que ya tiene una reserva vigente: primero hay que resolverla con el cliente.
  const { rows: choques } = await query(
    `SELECT codigo, to_char(hora_inicio, 'HH24:MI') AS hora FROM reserva
     WHERE id_cancha = $1 AND fecha = $2 AND estado IN ('pendiente_pago', 'confirmada', 'en_curso')
       AND hora_inicio < $4 AND hora_fin > $3
     ORDER BY hora_inicio`,
    [cancha.id, fecha, horaInicio, horaFin]
  );
  if (choques.length) {
    throw new HttpError(409, `Hay reservas en ese horario (${choques.map((c) => `${c.hora} ${c.codigo}`).join(', ')}). Contacta al cliente o cancélalas antes de cerrar.`);
  }
  const { rows: solapados } = await query(
    `SELECT 1 FROM bloqueo_horario WHERE id_cancha = $1 AND fecha = $2 AND hora_inicio < $4 AND hora_fin > $3`,
    [cancha.id, fecha, horaInicio, horaFin]
  );
  if (solapados.length) throw new HttpError(409, 'Ya existe un cierre que se superpone con ese horario.');

  const { rows } = await query(
    `INSERT INTO bloqueo_horario (id_cancha, fecha, hora_inicio, hora_fin, motivo, id_usuario)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING id_bloqueo AS id`,
    [cancha.id, fecha, horaInicio, horaFin, texto, user.sub]
  );
  broadcast('reserva', { fecha, cierre: true });
  return { id: rows[0].id, fecha, horaInicio, horaFin, motivo: texto };
}

export async function eliminarBloqueo(id) {
  const { rows } = await query(`DELETE FROM bloqueo_horario WHERE id_bloqueo = $1 RETURNING to_char(fecha, 'YYYY-MM-DD') AS fecha`, [Number(id)]);
  if (!rows[0]) throw new HttpError(404, 'El cierre no existe.');
  broadcast('reserva', { fecha: rows[0].fecha, cierre: false });
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Reporte mensual
// ---------------------------------------------------------------------------
function rangoMes(mes) {
  if (!/^\d{4}-\d{2}$/.test(String(mes || ''))) throw new HttpError(400, 'Mes inválido (formato AAAA-MM).');
  const [y, m] = mes.split('-').map(Number);
  const dias = new Date(y, m, 0).getDate();
  const ant = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
  return { desde: `${mes}-01`, hasta: `${mes}-${String(dias).padStart(2, '0')}`, dias, anterior: ant };
}

async function totalesMes(idCancha, desde, hasta) {
  const { rows } = await query(
    `SELECT COUNT(*) FILTER (WHERE estado = ANY($4))::int AS reservas,
            COALESCE(SUM(precio) FILTER (WHERE estado = ANY($4)), 0)::int AS ingresos
     FROM reserva WHERE id_cancha = $1 AND fecha BETWEEN $2 AND $3`,
    [idCancha, desde, hasta, PAGADAS]
  );
  return rows[0];
}

export async function reporteMensual(mes) {
  const cancha = await getCancha();
  const { desde, hasta, dias, anterior } = rangoMes(mes);
  const { rows: porDia } = await query(
    `SELECT to_char(fecha, 'YYYY-MM-DD') AS fecha,
            COUNT(*) FILTER (WHERE estado = ANY($4))::int AS reservas,
            COALESCE(SUM(precio) FILTER (WHERE estado = ANY($4)), 0)::int AS ingresos,
            COUNT(*) FILTER (WHERE estado = ANY($4) AND tipo_tarifa = 'punta')::int AS punta,
            COUNT(*) FILTER (WHERE estado = ANY($4) AND tipo_tarifa = 'valle')::int AS valle,
            COUNT(*) FILTER (WHERE estado = 'no_asistio')::int AS "noAsistio",
            COUNT(*) FILTER (WHERE estado = 'cancelada')::int AS canceladas
     FROM reserva WHERE id_cancha = $1 AND fecha BETWEEN $2 AND $3
     GROUP BY fecha`,
    [cancha.id, desde, hasta, PAGADAS]
  );
  const { rows: porHora } = await query(
    `SELECT to_char(hora_inicio, 'HH24:MI') AS hora, COUNT(*)::int AS reservas
     FROM reserva WHERE id_cancha = $1 AND fecha BETWEEN $2 AND $3 AND estado = ANY($4)
     GROUP BY hora_inicio`,
    [cancha.id, desde, hasta, PAGADAS]
  );
  const { rows: cerr } = await query(
    `SELECT COALESCE(SUM(EXTRACT(EPOCH FROM (hora_fin - hora_inicio)) / 60), 0)::int AS minutos
     FROM bloqueo_horario WHERE id_cancha = $1 AND fecha BETWEEN $2 AND $3`,
    [cancha.id, desde, hasta]
  );

  const bloques = buildBlocks(cancha);
  const mapaDia = new Map(porDia.map((d) => [d.fecha, d]));
  const diasMes = Array.from({ length: dias }, (_, i) => {
    const f = `${desde.slice(0, 8)}${String(i + 1).padStart(2, '0')}`;
    return mapaDia.get(f) || { fecha: f, reservas: 0, ingresos: 0, punta: 0, valle: 0, noAsistio: 0, canceladas: 0 };
  });
  const mapaHora = new Map(porHora.map((h) => [h.hora, h.reservas]));
  const horas = bloques.map((b) => ({ hora: b.horaInicio, reservas: mapaHora.get(b.horaInicio) || 0 }));

  const sum = (k) => diasMes.reduce((a, d) => a + d[k], 0);
  const reservas = sum('reservas');
  const ingresos = sum('ingresos');
  const bloquesCerrados = Math.round(cerr[0].minutos / cancha.duracionBloqueMin);
  const capacidad = Math.max(1, bloques.length * dias - bloquesCerrados);
  const conDemanda = horas.filter((h) => h.reservas > 0);
  const masDemandada = conDemanda.length ? conDemanda.reduce((a, b) => (b.reservas > a.reservas ? b : a)) : null;
  const menosDemandada = horas.reduce((a, b) => (b.reservas < a.reservas ? b : a), horas[0]);
  const mejorDia = diasMes.reduce((a, b) => (b.ingresos > a.ingresos ? b : a), diasMes[0]);
  const ant = await totalesMes(cancha.id, ...Object.values(rangoMes(anterior)).slice(0, 2));
  const variacion = (actual, previo) => (previo ? Math.round(((actual - previo) / previo) * 1000) / 10 : null);
  const gastos = await totalesGastosMes(cancha.id, desde, hasta);

  return {
    mes,
    cancha: cancha.nombre,
    totales: {
      reservas,
      ingresos,
      ticketPromedio: reservas ? Math.round(ingresos / reservas) : 0,
      ocupacionPct: Math.round((reservas / capacidad) * 1000) / 10,
      capacidadBloques: capacidad,
      bloquesCerrados,
      punta: sum('punta'),
      valle: sum('valle'),
      noAsistio: sum('noAsistio'),
      canceladas: sum('canceladas'),
      tasaNoShowPct: reservas ? Math.round((sum('noAsistio') / reservas) * 1000) / 10 : 0,
    },
    destacados: {
      horaMasDemandada: masDemandada,
      horaMenosDemandada: menosDemandada,
      mejorDia: mejorDia.ingresos ? mejorDia : null,
    },
    gastos: { ...gastos, resultado: ingresos - gastos.aprobados },
    mesAnterior: { mes: anterior, ...ant, variacionIngresosPct: variacion(ingresos, ant.ingresos), variacionReservasPct: variacion(reservas, ant.reservas) },
    dias: diasMes,
    horas,
  };
}

// CSV compatible con Excel en español (separador ; y BOM UTF-8).
export async function reporteMensualCsv(mes) {
  const r = await reporteMensual(mes);
  const lineas = [
    [`Reporte mensual ${r.cancha}`, r.mes],
    [],
    ['Fecha', 'Reservas pagadas', 'Ingresos (CLP)', 'Punta', 'Valle', 'No asistió', 'Canceladas'],
    ...r.dias.map((d) => [d.fecha, d.reservas, d.ingresos, d.punta, d.valle, d.noAsistio, d.canceladas]),
    ['TOTAL', r.totales.reservas, r.totales.ingresos, r.totales.punta, r.totales.valle, r.totales.noAsistio, r.totales.canceladas],
    [],
    ['Ocupación (%)', String(r.totales.ocupacionPct).replace('.', ',')],
    ['Ticket promedio (CLP)', r.totales.ticketPromedio],
    ['Tasa de inasistencia (%)', String(r.totales.tasaNoShowPct).replace('.', ',')],
    [],
    ['Gastos aprobados (CLP)', r.gastos.aprobados],
    ['Gastos pendientes de revisión (CLP)', r.gastos.pendientes],
    ['Resultado del mes (ingresos - gastos aprobados)', r.gastos.resultado],
    ...r.gastos.porCategoria.map((c) => [`  ${c.texto}`, c.total]),
    [],
    ['Hora', 'Reservas en el mes'],
    ...r.horas.map((h) => [h.hora, h.reservas]),
  ];
  return '﻿' + lineas.map((l) => l.join(';')).join('\r\n');
}

// ---------------------------------------------------------------------------
// Cuadre de caja diario
// ---------------------------------------------------------------------------
export async function cuadreCaja(fecha) {
  if (!esFecha(fecha)) throw new HttpError(400, 'Fecha inválida.');
  const cancha = await getCancha();
  const { rows: medios } = await query(
    `SELECT p.medio, COUNT(*)::int AS cantidad, COALESCE(SUM(p.monto), 0)::int AS total
     FROM pago p JOIN reserva r ON r.id_reserva = p.id_reserva
     WHERE r.id_cancha = $1 AND p.estado = 'aprobado' AND p.creado_en::date = $2
     GROUP BY p.medio ORDER BY p.medio`,
    [cancha.id, fecha]
  );
  const { rows: rech } = await query(
    `SELECT COUNT(*)::int AS n FROM pago p JOIN reserva r ON r.id_reserva = p.id_reserva
     WHERE r.id_cancha = $1 AND p.estado = 'rechazado' AND p.creado_en::date = $2`,
    [cancha.id, fecha]
  );
  const { rows: uso } = await query(
    `SELECT COUNT(*) FILTER (WHERE estado = ANY($3))::int AS "reservasDelDia",
            COUNT(*) FILTER (WHERE estado IN ('en_curso', 'finalizada'))::int AS asistieron,
            COUNT(*) FILTER (WHERE estado = 'no_asistio')::int AS "noAsistieron",
            COALESCE(SUM(precio) FILTER (WHERE estado = ANY($3)), 0)::int AS "montoReservasDelDia"
     FROM reserva WHERE id_cancha = $1 AND fecha = $2`,
    [cancha.id, fecha, PAGADAS]
  );
  const { rows: cierre } = await query(
    `SELECT c.total_sistema AS "totalSistema", c.monto_declarado AS "montoDeclarado", c.diferencia, c.observacion,
            c.cerrado_en AS "cerradoEn", u.nombre AS "cerradoPor"
     FROM cierre_caja c LEFT JOIN usuario u ON u.id_usuario = c.id_usuario
     WHERE c.id_cancha = $1 AND c.fecha = $2`,
    [cancha.id, fecha]
  );
  const totalSistema = medios.reduce((a, m) => a + m.total, 0);
  return {
    fecha,
    porMedio: medios.map((m) => ({ ...m, etiqueta: MEDIOS[m.medio] || m.medio })),
    totalSistema,
    pagosRechazados: rech[0].n,
    ...uso[0],
    cierre: cierre[0] || null,
  };
}

export async function cerrarCaja(user, { fecha, montoDeclarado, observacion }) {
  const monto = Number(montoDeclarado);
  if (!esFecha(fecha) || fecha > todayIso()) throw new HttpError(400, 'Solo se puede cerrar la caja de hoy o de días anteriores.');
  if (!Number.isInteger(monto) || monto < 0) throw new HttpError(400, 'El monto recibido debe ser un número entero (CLP).');
  const obs = String(observacion || '').trim().slice(0, 200) || null;
  const c = await cuadreCaja(fecha);
  const diferencia = monto - c.totalSistema;
  if (diferencia !== 0 && !obs) throw new HttpError(400, 'Hay diferencia: explica el motivo en la observación.');
  const cancha = await getCancha();
  await query(
    `INSERT INTO cierre_caja (id_cancha, fecha, total_sistema, monto_declarado, diferencia, observacion, id_usuario)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (id_cancha, fecha) DO UPDATE SET total_sistema = EXCLUDED.total_sistema,
       monto_declarado = EXCLUDED.monto_declarado, diferencia = EXCLUDED.diferencia,
       observacion = EXCLUDED.observacion, id_usuario = EXCLUDED.id_usuario, cerrado_en = NOW()`,
    [cancha.id, fecha, c.totalSistema, monto, diferencia, obs, user.sub]
  );
  return cuadreCaja(fecha);
}
