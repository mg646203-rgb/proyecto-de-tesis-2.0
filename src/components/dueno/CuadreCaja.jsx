import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { formatClp, formatFecha, formatHora, gestionApi, todayIso } from '../../services/api';
import ui from '../../pages/ui.module.css';

// Cuadre de caja diario: lo que el sistema registró como cobrado contra lo que realmente llegó.
export function CuadreCaja() {
  const [fecha, setFecha] = useState(todayIso());
  const [caja, setCaja] = useState(null);
  const [monto, setMonto] = useState('');
  const [obs, setObs] = useState('');
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');

  const cargar = useCallback(async () => {
    setError('');
    try {
      const c = await gestionApi.caja(fecha);
      setCaja(c);
      setMonto(c.cierre ? String(c.cierre.montoDeclarado) : '');
      setObs(c.cierre?.observacion || '');
    } catch (e) {
      setError(e.message);
    }
  }, [fecha]);

  useEffect(() => {
    setAviso('');
    cargar();
  }, [cargar]);

  const diferencia = monto === '' || !caja ? null : Number(monto) - caja.totalSistema;

  const cerrar = async (e) => {
    e.preventDefault();
    setError('');
    setAviso('');
    try {
      const c = await gestionApi.cerrarCaja({ fecha, montoDeclarado: Number(monto), observacion: obs });
      setCaja(c);
      setAviso(c.cierre.diferencia === 0 ? 'Caja cerrada: cuadra exacto.' : `Caja cerrada con diferencia de ${formatClp(c.cierre.diferencia)}.`);
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className={ui.grid2}>
      <section className={ui.card}>
        <div className={ui.between} style={{ marginBottom: 10 }}>
          <h2 className={ui.cardTitle}>Cobros registrados por el sistema</h2>
          <input type="date" className={ui.input} max={todayIso()} value={fecha} onChange={(e) => setFecha(e.target.value)} style={{ width: 170 }} />
        </div>
        {error && <div className={ui.alertError}>{error}</div>}
        {caja && (
          <>
            <table className={ui.table}>
              <thead><tr><th>Medio de pago</th><th>Pagos</th><th>Total</th></tr></thead>
              <tbody>
                {caja.porMedio.length === 0 && <tr><td colSpan={3} className={ui.muted}>Sin pagos aprobados este día.</td></tr>}
                {caja.porMedio.map((m) => (
                  <tr key={m.medio}><td>{m.etiqueta}</td><td>{m.cantidad}</td><td>{formatClp(m.total)}</td></tr>
                ))}
                <tr><td><b>Total del sistema</b></td><td /><td><b>{formatClp(caja.totalSistema)}</b></td></tr>
              </tbody>
            </table>
            <div className={ui.kpis} style={{ marginTop: 14 }}>
              <div className={ui.kpi}><span>Reservas del día</span><b>{caja.reservasDelDia}</b><small>{formatClp(caja.montoReservasDelDia)} en juego</small></div>
              <div className={ui.kpi}><span>Asistieron</span><b>{caja.asistieron}</b><small>{caja.noAsistieron} no asistieron</small></div>
              <div className={ui.kpi}><span>Pagos rechazados</span><b>{caja.pagosRechazados}</b><small>no suman a la caja</small></div>
            </div>
            <p className={ui.cardSub} style={{ marginTop: 10 }}>
              Los cobros se cuentan el día en que se pagaron, aunque la reserva sea para otra fecha.
            </p>
          </>
        )}
      </section>

      <section className={ui.card}>
        <h2 className={ui.cardTitle}>Cerrar la caja del {formatFecha(fecha)}</h2>
        <p className={ui.cardSub}>Ingresa lo que realmente recibiste (según la cartola o el reporte de la pasarela). El sistema calcula la diferencia.</p>
        {aviso && <div className={ui.alertOk}>{aviso}</div>}
        {caja?.cierre && (
          <div className={caja.cierre.diferencia === 0 ? ui.alertOk : ui.alertWarn}>
            <CheckCircle2 size={14} /> Cerrada por {caja.cierre.cerradoPor} el {formatFecha(String(caja.cierre.cerradoEn).slice(0, 10))} a las {formatHora(caja.cierre.cerradoEn)} · diferencia {formatClp(caja.cierre.diferencia)}
          </div>
        )}
        <form onSubmit={cerrar} style={{ display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'stretch' }}>
          <label className={ui.label} htmlFor="c-monto">Monto recibido (CLP)</label>
          <input id="c-monto" type="number" min="0" step="1" className={ui.input} value={monto} onChange={(e) => setMonto(e.target.value)} required />
          {diferencia !== null && (
            <p className={ui.cardSub} style={{ marginTop: 6 }}>
              Diferencia: <b className={diferencia === 0 ? ui.ok : ui.warning}>{formatClp(diferencia)}</b> {diferencia === 0 ? '(cuadra)' : diferencia > 0 ? '(sobra dinero)' : '(falta dinero)'}
            </p>
          )}
          <label className={ui.label} htmlFor="c-obs">Observación {diferencia ? '(obligatoria si hay diferencia)' : '(opcional)'}</label>
          <input id="c-obs" className={ui.input} maxLength={200} value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Ej: comisión de la pasarela descontada" />
          <button type="submit" className={ui.btnPrimary} style={{ marginTop: 10, alignSelf: 'flex-start' }}>{caja?.cierre ? 'Actualizar cierre' : 'Cerrar caja'}</button>
        </form>
      </section>
    </div>
  );
}
