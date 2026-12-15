import { useCallback, useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { formatClp, gestionApi, todayIso } from '../../services/api';
import ui from '../../pages/ui.module.css';

const pct = (v) => (v === null || v === undefined ? '—' : `${v > 0 ? '+' : ''}${String(v).replace('.', ',')}%`);

// Reporte del mes: ingresos y ocupación por día, demanda por hora y comparación con el mes anterior.
export function ReporteMensual() {
  const [mes, setMes] = useState(todayIso().slice(0, 7));
  const [rep, setRep] = useState(null);
  const [error, setError] = useState('');

  const cargar = useCallback(async () => {
    setError('');
    try {
      setRep(await gestionApi.reporteMes(mes));
    } catch (e) {
      setError(e.message);
    }
  }, [mes]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const descargar = async () => {
    try {
      await gestionApi.descargarReporte(mes);
    } catch (e) {
      setError(e.message);
    }
  };

  const maxDia = Math.max(1, ...(rep?.dias || []).map((d) => d.ingresos));
  const maxHora = Math.max(1, ...(rep?.horas || []).map((h) => h.reservas));

  return (
    <div className={ui.stack}>
      <div className={ui.between}>
        <div className={ui.row}>
          <label className={ui.label} htmlFor="rep-mes" style={{ margin: 0 }}>Mes</label>
          <input id="rep-mes" type="month" className={ui.input} value={mes} onChange={(e) => setMes(e.target.value)} style={{ width: 170 }} />
        </div>
        <button type="button" className={ui.btn} onClick={descargar}><Download size={15} /> Descargar Excel (CSV)</button>
      </div>
      {error && <div className={ui.alertError}>{error}</div>}

      {rep && (
        <>
          <div className={ui.kpis}>
            <div className={ui.kpi}><span>Ingresos del mes</span><b>{formatClp(rep.totales.ingresos)}</b><small>{pct(rep.mesAnterior.variacionIngresosPct)} vs. {rep.mesAnterior.mes}</small></div>
            <div className={ui.kpi}><span>Reservas pagadas</span><b>{rep.totales.reservas}</b><small>{pct(rep.mesAnterior.variacionReservasPct)} vs. mes anterior</small></div>
            <div className={ui.kpi}><span>Ocupación</span><b>{String(rep.totales.ocupacionPct).replace('.', ',')}%</b><small>de {rep.totales.capacidadBloques} horas disponibles</small></div>
            <div className={ui.kpi}><span>Ticket promedio</span><b>{formatClp(rep.totales.ticketPromedio)}</b><small>{rep.totales.punta} punta · {rep.totales.valle} valle</small></div>
            <div className={ui.kpi}><span>Inasistencia</span><b>{String(rep.totales.tasaNoShowPct).replace('.', ',')}%</b><small>{rep.totales.noAsistio} no asistieron</small></div>
            <div className={ui.kpi}><span>Canceladas</span><b>{rep.totales.canceladas}</b><small>{rep.totales.bloquesCerrados} horas cerradas por el recinto</small></div>
            <div className={ui.kpi}><span>Hora más pedida</span><b>{rep.destacados.horaMasDemandada?.hora ?? '—'}</b><small>{rep.destacados.horaMasDemandada ? `${rep.destacados.horaMasDemandada.reservas} ${rep.destacados.horaMasDemandada.reservas === 1 ? 'reserva' : 'reservas'}` : 'sin reservas'}</small></div>
            <div className={ui.kpi}><span>Hora menos pedida</span><b>{rep.destacados.horaMenosDemandada?.hora ?? '—'}</b><small>candidata a precio valle</small></div>
          </div>

          <section className={ui.card}>
            <h2 className={ui.cardTitle}>Resultado del mes</h2>
            <p className={ui.cardSub}>Lo que entró por reservas menos los gastos aprobados (mantención, insumos, servicios, etc.).</p>
            <div className={ui.kpis}>
              <div className={ui.kpi}><span>Ingresos</span><b>{formatClp(rep.totales.ingresos)}</b><small>reservas pagadas</small></div>
              <div className={ui.kpi}><span>Gastos aprobados</span><b>{formatClp(rep.gastos.aprobados)}</b><small>{rep.gastos.cantidadPendientes ? `${rep.gastos.cantidadPendientes} por revisar (${formatClp(rep.gastos.pendientes)})` : 'sin gastos por revisar'}</small></div>
              <div className={ui.kpi}><span>Resultado</span><b className={rep.gastos.resultado >= 0 ? ui.ok : ui.danger} style={{ border: 'none' }}>{formatClp(rep.gastos.resultado)}</b><small>ingresos − gastos</small></div>
              <div className={ui.kpi}><span>Donde más se gastó</span><b style={{ fontSize: 15 }}>{rep.gastos.porCategoria[0]?.texto || '—'}</b><small>{rep.gastos.porCategoria[0] ? formatClp(rep.gastos.porCategoria[0].total) : 'sin gastos aprobados'}</small></div>
            </div>
          </section>

          <section className={ui.card}>
            <h2 className={ui.cardTitle}>Ingresos por día</h2>
            <p className={ui.cardSub}>
              {rep.destacados.mejorDia ? `Mejor día: ${rep.destacados.mejorDia.fecha} con ${formatClp(rep.destacados.mejorDia.ingresos)}.` : 'Aún no hay ingresos este mes.'}
            </p>
            <div className={ui.bars}>
              {rep.dias.map((d) => (
                <div
                  key={d.fecha}
                  className={`${ui.bar} ${d.ingresos ? '' : ui.barEmpty}`}
                  style={{ height: `${d.ingresos ? Math.max(4, (d.ingresos / maxDia) * 100) : 2}%` }}
                  title={`${d.fecha}: ${formatClp(d.ingresos)} · ${d.reservas} reservas`}
                />
              ))}
            </div>
            <div className={ui.barLabels}>
              {rep.dias.map((d, i) => <span key={d.fecha}>{i % 5 === 0 ? Number(d.fecha.slice(8)) : ''}</span>)}
            </div>
          </section>

          <section className={ui.card}>
            <h2 className={ui.cardTitle}>Demanda por hora</h2>
            <p className={ui.cardSub}>Reservas pagadas del mes en cada bloque. Sirve para decidir precios valle y promociones.</p>
            {rep.horas.map((h) => (
              <div key={h.hora} className={ui.hbar}>
                <span className={ui.mono}>{h.hora}</span>
                <div className={ui.hbarTrack}><div className={ui.hbarFill} style={{ width: `${(h.reservas / maxHora) * 100}%` }} /></div>
                <b>{h.reservas}</b>
              </div>
            ))}
          </section>
        </>
      )}
    </div>
  );
}
