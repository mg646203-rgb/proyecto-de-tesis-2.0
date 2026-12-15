// Gastos del recinto con comprobante (foto o PDF).
// El funcionario o el dueño registran; solo el dueño aprueba o rechaza.
import { query } from './db.js';
import { broadcast } from './events.js';
import { HttpError, getCancha } from './reservas.js';
import { todayIso } from './time.js';

export const CATEGORIAS = {
  mantencion: 'Mantención',
  reparacion: 'Reparación',
  aseo: 'Aseo y limpieza',
  insumos: 'Insumos (balones, mallas, etc.)',
  servicios_basicos: 'Luz, agua o internet',
  gastos_comunes: 'Gastos comunes',
  otros: 'Otros',
};
const MEDIOS = ['efectivo', 'transferencia', 'tarjeta'];
const MAX_BYTES = 4 * 1024 * 1024;

// Revisa el tipo real del archivo por su contenido (no se confía en lo que diga el navegador).
function tipoReal(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.length > 12 && buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP') return 'image/webp';
  if (buf.length > 5 && buf.subarray(0, 5).toString() === '%PDF-') return 'application/pdf';
  return null;
}

const mapGasto = (g) => ({
  id: g.id_gasto,
  fecha: g.fecha,
  categoria: g.categoria,
  categoriaTexto: CATEGORIAS[g.categoria] || g.categoria,
  descripcion: g.descripcion,
  monto: g.monto,
  medioPago: g.medio_pago,
  tieneComprobante: !!g.comprobante_tipo,
  comprobanteTipo: g.comprobante_tipo,
  estado: g.estado,
  notaRevision: g.nota_revision,
  registradoPor: g.registrado_por,
  revisadoPor: g.revisado_por_nombre,
  creadoEn: g.creado_en,
  revisadoEn: g.revisado_en,
});

export async function crearGasto(user, body = {}) {
  const cancha = await getCancha();
  const fecha = String(body.fecha || '');
  const monto = Number(body.monto);
  const descripcion = String(body.descripcion || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || fecha > todayIso()) throw new HttpError(400, 'La fecha del gasto no puede ser futura.');
  if (!CATEGORIAS[body.categoria]) throw new HttpError(400, 'Elige una categoría válida.');
  if (descripcion.length < 3 || descripcion.length > 160) throw new HttpError(400, 'Describe el gasto (3 a 160 caracteres).');
  if (!Number.isInteger(monto) || monto <= 0 || monto > 50_000_000) throw new HttpError(400, 'El monto debe ser un número entero positivo (CLP).');
  if (!MEDIOS.includes(body.medioPago)) throw new HttpError(400, 'Elige cómo se pagó (efectivo, transferencia o tarjeta).');

  let archivo = null;
  let tipo = null;
  if (body.comprobante) {
    const base64 = String(body.comprobante).replace(/^data:[^;]+;base64,/, '');
    archivo = Buffer.from(base64, 'base64');
    if (!archivo.length || archivo.length > MAX_BYTES) throw new HttpError(400, 'El comprobante debe pesar menos de 4 MB.');
    tipo = tipoReal(archivo);
    if (!tipo) throw new HttpError(400, 'El comprobante debe ser una foto (JPG, PNG, WEBP) o un PDF.');
  }

  const { rows } = await query(
    `INSERT INTO gasto (id_cancha, fecha, categoria, descripcion, monto, medio_pago, comprobante, comprobante_tipo, id_usuario)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id_gasto`,
    [cancha.id, fecha, body.categoria, descripcion, monto, body.medioPago, archivo, tipo, user.sub]
  );
  broadcast('gasto', { id: rows[0].id_gasto }, { onlyStaff: true });
  return obtenerGasto(rows[0].id_gasto);
}

async function obtenerGasto(id) {
  const { rows } = await query(
    `SELECT g.id_gasto, to_char(g.fecha, 'YYYY-MM-DD') AS fecha, g.categoria, g.descripcion, g.monto, g.medio_pago,
            g.comprobante_tipo, g.estado, g.nota_revision, g.creado_en, g.revisado_en,
            u.nombre AS registrado_por, r.nombre AS revisado_por_nombre
     FROM gasto g LEFT JOIN usuario u ON u.id_usuario = g.id_usuario LEFT JOIN usuario r ON r.id_usuario = g.revisado_por
     WHERE g.id_gasto = $1`,
    [Number(id)]
  );
  if (!rows[0]) throw new HttpError(404, 'El gasto no existe.');
  return mapGasto(rows[0]);
}

export async function listarGastos(mes) {
  if (!/^\d{4}-\d{2}$/.test(String(mes || ''))) throw new HttpError(400, 'Mes inválido (formato AAAA-MM).');
  const cancha = await getCancha();
  const { rows } = await query(
    `SELECT g.id_gasto, to_char(g.fecha, 'YYYY-MM-DD') AS fecha, g.categoria, g.descripcion, g.monto, g.medio_pago,
            g.comprobante_tipo, g.estado, g.nota_revision, g.creado_en, g.revisado_en,
            u.nombre AS registrado_por, r.nombre AS revisado_por_nombre
     FROM gasto g LEFT JOIN usuario u ON u.id_usuario = g.id_usuario LEFT JOIN usuario r ON r.id_usuario = g.revisado_por
     WHERE g.id_cancha = $1 AND to_char(g.fecha, 'YYYY-MM') = $2
     ORDER BY g.fecha DESC, g.id_gasto DESC`,
    [cancha.id, mes]
  );
  const gastos = rows.map(mapGasto);
  const suma = (filtro) => gastos.filter(filtro).reduce((a, g) => a + g.monto, 0);
  const porCategoria = Object.entries(CATEGORIAS)
    .map(([id, texto]) => ({ categoria: id, texto, total: suma((g) => g.estado === 'aprobado' && g.categoria === id) }))
    .filter((c) => c.total > 0);
  return {
    mes,
    categorias: CATEGORIAS,
    totalAprobado: suma((g) => g.estado === 'aprobado'),
    totalPendiente: suma((g) => g.estado === 'pendiente'),
    pendientes: gastos.filter((g) => g.estado === 'pendiente').length,
    porCategoria,
    gastos,
  };
}

export async function comprobanteGasto(id) {
  const { rows } = await query(`SELECT comprobante, comprobante_tipo FROM gasto WHERE id_gasto = $1`, [Number(id)]);
  if (!rows[0]) throw new HttpError(404, 'El gasto no existe.');
  if (!rows[0].comprobante) throw new HttpError(404, 'Este gasto no tiene comprobante.');
  return { datos: rows[0].comprobante, tipo: rows[0].comprobante_tipo };
}

export async function revisarGasto(user, id, { estado, nota }) {
  if (!['aprobado', 'rechazado'].includes(estado)) throw new HttpError(400, 'Estado inválido.');
  const texto = String(nota || '').trim().slice(0, 160) || null;
  if (estado === 'rechazado' && !texto) throw new HttpError(400, 'Indica el motivo del rechazo.');
  const { rowCount } = await query(
    `UPDATE gasto SET estado = $2, nota_revision = $3, revisado_por = $4, revisado_en = NOW() WHERE id_gasto = $1`,
    [Number(id), estado, texto, user.sub]
  );
  if (!rowCount) throw new HttpError(404, 'El gasto no existe.');
  broadcast('gasto', { id: Number(id), estado }, { onlyStaff: true });
  return obtenerGasto(id);
}

// Totales del mes para el reporte del dueño.
export async function totalesGastosMes(idCancha, desde, hasta) {
  const { rows } = await query(
    `SELECT COALESCE(SUM(monto) FILTER (WHERE estado = 'aprobado'), 0)::int AS aprobados,
            COALESCE(SUM(monto) FILTER (WHERE estado = 'pendiente'), 0)::int AS pendientes,
            COUNT(*) FILTER (WHERE estado = 'pendiente')::int AS "cantidadPendientes"
     FROM gasto WHERE id_cancha = $1 AND fecha BETWEEN $2 AND $3`,
    [idCancha, desde, hasta]
  );
  const { rows: cat } = await query(
    `SELECT categoria, SUM(monto)::int AS total FROM gasto
     WHERE id_cancha = $1 AND fecha BETWEEN $2 AND $3 AND estado = 'aprobado'
     GROUP BY categoria ORDER BY total DESC`,
    [idCancha, desde, hasta]
  );
  return { ...rows[0], porCategoria: cat.map((c) => ({ ...c, texto: CATEGORIAS[c.categoria] || c.categoria })) };
}
