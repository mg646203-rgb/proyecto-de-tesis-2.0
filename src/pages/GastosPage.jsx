import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, Check, FileText, Save, X } from 'lucide-react';
import { AppShell } from '../components/layout/AppShell';
import { useAuth } from '../context/AuthContext';
import { useLiveStream } from '../hooks/useLiveStream';
import { formatClp, formatFecha, gastosApi, todayIso } from '../services/api';
import ui from './ui.module.css';

const CATEGORIAS = {
  mantencion: 'Mantención',
  reparacion: 'Reparación',
  aseo: 'Aseo y limpieza',
  insumos: 'Insumos (balones, mallas, etc.)',
  servicios_basicos: 'Luz, agua o internet',
  gastos_comunes: 'Gastos comunes',
  otros: 'Otros',
};
const MEDIOS = { efectivo: 'Efectivo', transferencia: 'Transferencia', tarjeta: 'Tarjeta' };
const ESTADO = {
  pendiente: { label: 'Pendiente de revisión', tone: 'warning' },
  aprobado: { label: 'Aprobado', tone: 'ok' },
  rechazado: { label: 'Rechazado', tone: 'danger' },
};
const FORM_VACIO = { fecha: todayIso(), categoria: 'mantencion', descripcion: '', monto: '', medioPago: 'efectivo' };

// Achica la foto del celular antes de subirla (máx. 1600 px, JPEG) para que pese poco.
function comprimirFoto(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const escala = Math.min(1, 1600 / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * escala);
      canvas.height = Math.round(img.height * escala);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('No se pudo leer la imagen. Prueba con otra foto.'));
    };
    img.src = url;
  });
}

const leerArchivo = (file) =>
  new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(new Error('No se pudo leer el archivo.'));
    r.readAsDataURL(file);
  });

// Gastos del recinto: el funcionario registra con foto del voucher y el dueño los revisa.
export function GastosPage() {
  const { role } = useAuth();
  const esDueno = role === 'owner';
  const [mes, setMes] = useState(todayIso().slice(0, 7));
  const [datos, setDatos] = useState(null);
  const [form, setForm] = useState(FORM_VACIO);
  const [comprobante, setComprobante] = useState(null); // { dataUrl, nombre, esPdf }
  const [enviando, setEnviando] = useState(false);
  const [visor, setVisor] = useState(null);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const inputArchivo = useRef(null);

  const cargar = useCallback(async () => {
    try {
      setDatos(await gastosApi.listar(mes));
    } catch (e) {
      setError(e.message);
    }
  }, [mes]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  useLiveStream({ gasto: () => cargar(), poll: () => cargar() });

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const elegirArchivo = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      if (file.type === 'application/pdf') {
        if (file.size > 4 * 1024 * 1024) throw new Error('El PDF debe pesar menos de 4 MB.');
        setComprobante({ dataUrl: await leerArchivo(file), nombre: file.name, esPdf: true });
      } else if (file.type.startsWith('image/')) {
        setComprobante({ dataUrl: await comprimirFoto(file), nombre: file.name, esPdf: false });
      } else {
        throw new Error('Sube una foto o un PDF del comprobante.');
      }
    } catch (err) {
      setError(err.message);
      setComprobante(null);
    }
  };

  const guardar = async (e) => {
    e.preventDefault();
    setError('');
    setAviso('');
    setEnviando(true);
    try {
      const g = await gastosApi.crear({ ...form, monto: Number(form.monto), comprobante: comprobante?.dataUrl || null });
      setAviso(`Gasto registrado: ${g.descripcion} por ${formatClp(g.monto)}.${esDueno ? '' : ' Queda pendiente hasta que el dueño lo revise.'}`);
      setForm({ ...FORM_VACIO, fecha: todayIso() });
      setComprobante(null);
      if (inputArchivo.current) inputArchivo.current.value = '';
      if (form.fecha.slice(0, 7) !== mes) setMes(form.fecha.slice(0, 7));
      else cargar();
    } catch (err) {
      setError(err.message);
    } finally {
      setEnviando(false);
    }
  };

  const verComprobante = async (g) => {
    setError('');
    try {
      const c = await gastosApi.comprobanteUrl(g.id);
      if (c.tipo === 'application/pdf') window.open(c.url, '_blank', 'noopener');
      else setVisor(c.url);
    } catch (err) {
      setError(err.message);
    }
  };

  const cerrarVisor = () => {
    if (visor) URL.revokeObjectURL(visor);
    setVisor(null);
  };

  const revisar = async (g, estado) => {
    setError('');
    setAviso('');
    let nota = '';
    if (estado === 'rechazado') {
      nota = window.prompt('Motivo del rechazo (por ejemplo: comprobante ilegible, monto no coincide):') || '';
      if (!nota.trim()) return;
    }
    try {
      await gastosApi.revisar(g.id, estado, nota);
      setAviso(estado === 'aprobado' ? `Gasto aprobado: ${g.descripcion}.` : `Gasto rechazado: ${g.descripcion}.`);
      cargar();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <AppShell
      title="Gastos del recinto"
      subtitle={esDueno ? 'Revisa los gastos registrados por el personal y su comprobante.' : 'Registra los gastos con la foto del voucher o boleta.'}
      actions={<input type="month" className={ui.input} value={mes} onChange={(e) => setMes(e.target.value)} style={{ width: 170 }} />}
    >
      {error && <div className={ui.alertError}>{error}</div>}
      {aviso && <div className={ui.alertOk}>{aviso}</div>}

      {datos && (
        <div className={ui.kpis} style={{ marginBottom: 18 }}>
          <div className={ui.kpi}><span>Gastos aprobados</span><b>{formatClp(datos.totalAprobado)}</b><small>en el mes</small></div>
          <div className={ui.kpi}><span>Por revisar</span><b>{datos.pendientes}</b><small>{formatClp(datos.totalPendiente)} pendientes</small></div>
          <div className={ui.kpi}><span>Registros</span><b>{datos.gastos.length}</b><small>en el mes</small></div>
          <div className={ui.kpi}><span>Donde más se gastó</span><b style={{ fontSize: 15 }}>{datos.porCategoria.slice().sort((a, b) => b.total - a.total)[0]?.texto || '—'}</b><small>{formatClp(datos.porCategoria.slice().sort((a, b) => b.total - a.total)[0]?.total || 0)}</small></div>
        </div>
      )}

      <div className={ui.grid2}>
        <section className={ui.card}>
          <h2 className={ui.cardTitle}>Gastos de {mes}</h2>
          {!datos || datos.gastos.length === 0 ? (
            <p className={ui.cardSub}>No hay gastos registrados este mes.</p>
          ) : (
            <table className={ui.table}>
              <thead><tr><th>Fecha</th><th>Detalle</th><th>Monto</th><th>Estado</th><th /></tr></thead>
              <tbody>
                {datos.gastos.map((g) => (
                  <tr key={g.id}>
                    <td>{formatFecha(g.fecha)}</td>
                    <td>
                      <b>{g.descripcion}</b>
                      <div className={ui.muted} style={{ fontSize: 11.5 }}>
                        {g.categoriaTexto} · {MEDIOS[g.medioPago]} · registró {g.registradoPor || '—'}
                        {g.notaRevision ? ` · nota: ${g.notaRevision}` : ''}
                      </div>
                    </td>
                    <td>{formatClp(g.monto)}</td>
                    <td><span className={`${ui.badge} ${ui[ESTADO[g.estado].tone]}`}>{ESTADO[g.estado].label}</span></td>
                    <td>
                      <div className={ui.row} style={{ gap: 6, flexWrap: 'nowrap' }}>
                        {g.tieneComprobante ? (
                          <button type="button" className={ui.btnGhost} onClick={() => verComprobante(g)} title="Ver comprobante"><FileText size={14} /> Ver</button>
                        ) : (
                          <span className={ui.muted} style={{ fontSize: 11 }}>sin foto</span>
                        )}
                        {esDueno && g.estado === 'pendiente' && (
                          <>
                            <button type="button" className={ui.btn} onClick={() => revisar(g, 'aprobado')} title="Aprobar"><Check size={14} /></button>
                            <button type="button" className={ui.btnDanger} onClick={() => revisar(g, 'rechazado')} title="Rechazar"><X size={14} /></button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className={ui.card}>
          <h2 className={ui.cardTitle}>Registrar un gasto</h2>
          <p className={ui.cardSub}>Desde el celular puedes sacar la foto del voucher directamente.</p>
          <form onSubmit={guardar} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div className={ui.formGrid}>
              <div>
                <label className={ui.label} htmlFor="g-fecha">Fecha</label>
                <input id="g-fecha" type="date" className={ui.input} max={todayIso()} value={form.fecha} onChange={set('fecha')} required />
              </div>
              <div>
                <label className={ui.label} htmlFor="g-monto">Monto (CLP)</label>
                <input id="g-monto" type="number" min="1" step="1" className={ui.input} value={form.monto} onChange={set('monto')} required />
              </div>
              <div>
                <label className={ui.label} htmlFor="g-cat">Categoría</label>
                <select id="g-cat" className={ui.input} value={form.categoria} onChange={set('categoria')}>
                  {Object.entries(CATEGORIAS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </div>
              <div>
                <label className={ui.label} htmlFor="g-medio">Pagado con</label>
                <select id="g-medio" className={ui.input} value={form.medioPago} onChange={set('medioPago')}>
                  {Object.entries(MEDIOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </div>
            </div>
            <label className={ui.label} htmlFor="g-desc">Descripción</label>
            <input id="g-desc" className={ui.input} maxLength={160} placeholder="Ej: cambio de ampolleta del foco 3" value={form.descripcion} onChange={set('descripcion')} required />

            <label className={ui.label} htmlFor="g-foto">Comprobante (foto o PDF)</label>
            <input ref={inputArchivo} id="g-foto" type="file" accept="image/*,application/pdf" onChange={elegirArchivo} style={{ display: 'none' }} />
            <div className={ui.row}>
              <button type="button" className={ui.btn} onClick={() => inputArchivo.current?.click()}>
                <Camera size={15} /> {comprobante ? 'Cambiar foto' : 'Sacar o subir foto'}
              </button>
              {comprobante && (
                <button type="button" className={ui.btnGhost} onClick={() => { setComprobante(null); if (inputArchivo.current) inputArchivo.current.value = ''; }}>
                  Quitar
                </button>
              )}
            </div>
            {comprobante && (comprobante.esPdf
              ? <p className={ui.cardSub}><FileText size={14} /> {comprobante.nombre}</p>
              : <img src={comprobante.dataUrl} alt="Vista previa del comprobante" className={ui.thumb} />)}

            <button type="submit" className={ui.btnPrimary} disabled={enviando} style={{ alignSelf: 'flex-start', marginTop: 6 }}>
              <Save size={15} /> {enviando ? 'Guardando…' : 'Guardar gasto'}
            </button>
          </form>
        </section>
      </div>

      {visor && (
        <div className={ui.visor} onClick={cerrarVisor} role="dialog" aria-label="Comprobante">
          <button type="button" className={`${ui.btn} ${ui.visorCerrar}`} onClick={cerrarVisor}><X size={15} /> Cerrar</button>
          <img src={visor} alt="Comprobante del gasto" onClick={(e) => e.stopPropagation()} />
        </div>
      )}
    </AppShell>
  );
}
