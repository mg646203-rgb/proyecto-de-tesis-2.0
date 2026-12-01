import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Calculator,
  CheckCircle2,
  Flame,
  ShieldAlert,
  Sliders,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { AppShell } from '../components/layout/AppShell';
import { useReservas } from '../context/ReservasContext';
import { analyticsApi, formatClp, pricingApi } from '../services/api';
import styles from './OwnerDashboardPage.module.css';

const TABS = [
  { id: 'kpis', label: 'Mapa de Calor y KPIs', icon: BarChart3 },
  { id: 'pricing', label: 'Reglas de Tarificación', icon: Sliders },
  { id: 'simulator', label: 'Simulador Valle (Offline)', icon: Calculator },
  { id: 'alerts', label: 'Alertas IoT y SLA', icon: ShieldAlert },
];

export function OwnerDashboardPage() {
  const {
    courts,
    allBookings,
    priceRulesMap,
    hardwareSnapshot,
    incidents,
    savePriceRule,
    resolveIncident,
  } = useReservas();

  const [activeTab, setActiveTab] = useState('kpis');
  const [selectedCourtId, setSelectedCourtId] = useState(
    () => courts[0]?.id || 'crt_piloto_1'
  );
  const [isBrowserOffline, setIsBrowserOffline] = useState(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );

  useEffect(() => {
    const onOnline = () => setIsBrowserOffline(false);
    const onOffline = () => setIsBrowserOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const selectedCourt = useMemo(
    () => courts.find((c) => c.id === selectedCourtId) || courts[0],
    [courts, selectedCourtId]
  );

  const currentRule = useMemo(
    () => priceRulesMap[selectedCourt?.id] || pricingApi.getRuleForCourt(selectedCourt),
    [priceRulesMap, selectedCourt]
  );

  // Estado del formulario de tarificación dinámica (UC06 / HU-08 / CP-02)
  const [ruleForm, setRuleForm] = useState(() => ({
    precioBaseValle: currentRule.precioBaseValle,
    precioBasePico: currentRule.precioBasePico,
    precioMin: currentRule.precioMin,
    precioMax: currentRule.precioMax,
    descuentoVallePct: currentRule.descuentoVallePct || 0,
    cancelacionSinCostoHoras: currentRule.cancelacionSinCostoHoras || 12,
    vigenteDesde: currentRule.vigenteDesde || '2026-11-01',
  }));
  const [ruleError, setRuleError] = useState('');
  const [ruleSavedMsg, setRuleSavedMsg] = useState('');

  useEffect(() => {
    setRuleForm({
      precioBaseValle: currentRule.precioBaseValle,
      precioBasePico: currentRule.precioBasePico,
      precioMin: currentRule.precioMin,
      precioMax: currentRule.precioMax,
      descuentoVallePct: currentRule.descuentoVallePct || 0,
      cancelacionSinCostoHoras: currentRule.cancelacionSinCostoHoras || 12,
      vigenteDesde: currentRule.vigenteDesde || '2026-11-01',
    });
    setRuleError('');
    setRuleSavedMsg('');
  }, [currentRule]);

  // Estado del simulador financiero offline (UC08 / HU-10 / HU-15)
  const [simDiscountPct, setSimDiscountPct] = useState(15);
  const [simElasticity, setSimElasticity] = useState(1.2);
  const [simStaffSaved, setSimStaffSaved] = useState(0); // 0, 300000, 600000, 900000
  const [simPlan, setSimPlan] = useState('owner'); // 'owner' | 'startup'

  const dashboard = useMemo(
    () => analyticsApi.getOwnerDashboardMetrics(allBookings, currentRule),
    [allBookings, currentRule]
  );

  const simResult = useMemo(() => {
    const valleyBasePrice = currentRule.precioBaseValle;
    const peakPrice = currentRule.precioBasePico;
    const discountedValley = Math.max(
      currentRule.precioMin,
      Math.round(valleyBasePrice * (1 - simDiscountPct / 100))
    );

    const baseValleyOcc = 0.3; // 30% línea base informe (Tabla 10 K2)
    const occLift = (simDiscountPct / 100) * simElasticity;
    const newValleyOcc = Math.min(0.85, baseValleyOcc * (1 + occLift));

    const valleyHoursMonth = 10 * 30;
    const peakHoursMonth = 5 * 30;
    const peakOcc = 0.86;

    const valleyReservations = Math.round(valleyHoursMonth * newValleyOcc);
    const peakReservations = Math.round(peakHoursMonth * peakOcc);
    const totalResYear = (valleyReservations + peakReservations) * 12;

    const annualGross =
      (valleyReservations * discountedValley + peakReservations * peakPrice) * 12;

    const baseCosts = 46270000 - simStaffSaved * 12;
    const platformFee =
      simPlan === 'owner'
        ? 2400000 + Math.round(annualGross * 0.1)
        : 1428000 + totalResYear * 300;

    const annualNetFlow = annualGross - baseCosts - platformFee;
    const paybackYears = annualNetFlow > 0 ? (60000000 / annualNetFlow).toFixed(1) : '∞';
    const predError = Number((Math.abs(newValleyOcc - 0.4) * 22).toFixed(1));

    return {
      discountedValley,
      newValleyOccPct: Math.round(newValleyOcc * 100),
      totalResMonth: valleyReservations + peakReservations,
      annualGross,
      platformFee,
      annualNetFlow,
      paybackYears,
      predError,
      exceedsMinLimit:
        Math.round(valleyBasePrice * (1 - simDiscountPct / 100)) < currentRule.precioMin,
    };
  }, [currentRule, simDiscountPct, simElasticity, simStaffSaved, simPlan]);

  const handleSaveRule = (e) => {
    e.preventDefault();
    setRuleError('');
    setRuleSavedMsg('');
    try {
      savePriceRule({
        courtId: selectedCourt.id,
        ...ruleForm,
      });
      setRuleSavedMsg(
        `Regla aplicada para ${selectedCourt.venueName} · ${selectedCourt.name}.`
      );
    } catch (err) {
      setRuleError(err.message || 'No se pudo guardar la regla.');
    }
  };

  const openIncidentsCount = incidents.filter((i) => i.status !== 'Resuelta').length;

  return (
    <AppShell
      title="Panel del Dueño X — Gestión Inteligente"
      subtitle="Control de tarificación dinámica por franja, mapa de calor de ocupación, KPIs SMART, simulador financiero offline y alertas IoT/SLA."
      actions={
        <div className={styles.topControls}>
          <span
            className={`${styles.connBadge} ${
              isBrowserOffline ? styles.connOffline : styles.connOnline
            }`}
          >
            {isBrowserOffline ? <WifiOff size={13} /> : <Wifi size={13} />}
            <span>{isBrowserOffline ? 'Modo Offline PWA (HU-15)' : 'En línea · MFA Activo'}</span>
          </span>
          <select
            aria-label="Seleccionar cancha a gestionar"
            className={styles.courtSelect}
            value={selectedCourt?.id || ''}
            onChange={(e) => setSelectedCourtId(e.target.value)}
          >
            {courts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.venueName} · {c.name}
              </option>
            ))}
          </select>
        </div>
      }
    >
      {/* Tabs de navegación interna */}
      <div className={styles.tabsBar} role="tablist" aria-label="Vistas del Dueño X">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={`${styles.tabBtn} ${isActive ? styles.tabBtnActive : ''}`}
              onClick={() => setActiveTab(tab.id)}
            >
              <Icon size={15} />
              <span>{tab.label}</span>
              {tab.id === 'alerts' && openIncidentsCount > 0 && (
                <span className={styles.alertCount}>{openIncidentsCount}</span>
              )}
            </button>
          );
        })}
      </div>

      {/* TAB 1: KPIs SMART y Mapa de Calor */}
      {activeTab === 'kpis' && (
        <div className={styles.sectionStack}>
          <section className={styles.kpiGrid} aria-label="Indicadores KPI SMART">
            {dashboard.kpis.map((kpi) => (
              <article key={kpi.id} className={styles.kpiCard}>
                <div className={styles.kpiTop}>
                  <span className={styles.kpiId}>{kpi.id}</span>
                  <span
                    className={`${styles.kpiStatus} ${
                      kpi.met ? styles.kpiMet : styles.kpiWarn
                    }`}
                  >
                    {kpi.met ? 'META CUMPLIDA' : 'POR CALIBRAR'}
                  </span>
                </div>
                <strong className={styles.kpiValue}>{kpi.value}</strong>
                <span className={styles.kpiName}>{kpi.name}</span>
                <span className={styles.kpiMeta}>
                  Meta: {kpi.target} · {kpi.detail}
                </span>
              </article>
            ))}
          </section>

          <section className={styles.panel}>
            <div className={styles.panelHeader}>
              <div>
                <span className={styles.kicker}>UC07 / HU-07 · MAPA DE CALOR POR FRANJA</span>
                <h3>Ocupación Semanal por Hora (Valle 08–18h vs Pico 18–23h)</h3>
              </div>
              <div className={styles.heatLegend}>
                <span>Baja (&lt;35%)</span>
                <span className={styles.heatSwatchLow} />
                <span className={styles.heatSwatchMid} />
                <span className={styles.heatSwatchHigh} />
                <span>Alta (≥80%)</span>
              </div>
            </div>

            <div className={styles.heatmapWrap}>
              <table className={styles.heatmapTable}>
                <thead>
                  <tr>
                    <th>Franja</th>
                    <th>Tipo</th>
                    {dashboard.days.map((d) => (
                      <th key={d}>{d}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {dashboard.heatmap.map((row) => (
                    <tr key={row.slotId}>
                      <td className={styles.monoCell}>{row.label}</td>
                      <td>
                        <span
                          className={`${styles.bandPill} ${
                            row.bandType === 'pico' ? styles.bandPico : styles.bandValle
                          }`}
                        >
                          {row.bandType.toUpperCase()}
                        </span>
                      </td>
                      {row.cells.map((cell) => {
                        const cls =
                          cell.occupancyPct >= 80
                            ? styles.cellHigh
                            : cell.occupancyPct >= 45
                              ? styles.cellMid
                              : styles.cellLow;
                        return (
                          <td key={cell.day} className={`${styles.heatCell} ${cls}`}>
                            {cell.occupancyPct}%
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: Reglas de Tarificación Dinámica */}
      {activeTab === 'pricing' && (
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div>
              <span className={styles.kicker}>UC06 / HU-08 / CP-02 · REGLA_PRECIO</span>
              <h3>Definir Precios Base, Límites y Regla de Cancelación</h3>
            </div>
            <span className={styles.monoTag}>
              Vigente desde: {currentRule.vigenteDesde}
            </span>
          </div>

          {ruleError && (
            <div className={styles.errorBox} role="alert">
              <AlertTriangle size={16} />
              <span>{ruleError}</span>
            </div>
          )}

          {ruleSavedMsg && (
            <div className={styles.successBox} role="status">
              <CheckCircle2 size={16} />
              <span>{ruleSavedMsg}</span>
            </div>
          )}

          <form className={styles.pricingForm} onSubmit={handleSaveRule}>
            <div className={styles.formGrid}>
              <div className={styles.field}>
                <label htmlFor="rule-min">Precio mínimo permitido (CLP)</label>
                <input
                  id="rule-min"
                  type="number"
                  step="500"
                  value={ruleForm.precioMin}
                  onChange={(e) =>
                    setRuleForm((prev) => ({ ...prev, precioMin: e.target.value }))
                  }
                />
              </div>
              <div className={styles.field}>
                <label htmlFor="rule-max">Precio máximo permitido (CLP)</label>
                <input
                  id="rule-max"
                  type="number"
                  step="500"
                  value={ruleForm.precioMax}
                  onChange={(e) =>
                    setRuleForm((prev) => ({ ...prev, precioMax: e.target.value }))
                  }
                />
              </div>
              <div className={styles.field}>
                <label htmlFor="rule-valle">Precio base horario VALLE (08:00–18:00)</label>
                <input
                  id="rule-valle"
                  type="number"
                  step="500"
                  value={ruleForm.precioBaseValle}
                  onChange={(e) =>
                    setRuleForm((prev) => ({ ...prev, precioBaseValle: e.target.value }))
                  }
                />
              </div>
              <div className={styles.field}>
                <label htmlFor="rule-pico">Precio base horario PICO (18:00–23:00)</label>
                <input
                  id="rule-pico"
                  type="number"
                  step="500"
                  value={ruleForm.precioBasePico}
                  onChange={(e) =>
                    setRuleForm((prev) => ({ ...prev, precioBasePico: e.target.value }))
                  }
                />
              </div>
              <div className={styles.field}>
                <label htmlFor="rule-disc">Rebaja activa en horario valle (%)</label>
                <input
                  id="rule-disc"
                  type="number"
                  min="0"
                  max="60"
                  value={ruleForm.descuentoVallePct}
                  onChange={(e) =>
                    setRuleForm((prev) => ({ ...prev, descuentoVallePct: e.target.value }))
                  }
                />
              </div>
              <div className={styles.field}>
                <label htmlFor="rule-cancel">Anticipación cancelación sin costo (horas)</label>
                <input
                  id="rule-cancel"
                  type="number"
                  min="1"
                  max="72"
                  value={ruleForm.cancelacionSinCostoHoras}
                  onChange={(e) =>
                    setRuleForm((prev) => ({
                      ...prev,
                      cancelacionSinCostoHoras: e.target.value,
                    }))
                  }
                />
              </div>
            </div>

            <div className={styles.formFooter}>
              <p className={styles.hintText}>
                Validación CP-02: El sistema rechaza automáticamente cualquier tarifa base o
                rebaja que caiga fuera de [{formatClp(Number(ruleForm.precioMin) || 0)} –{' '}
                {formatClp(Number(ruleForm.precioMax) || 0)}].
              </p>
              <button type="submit" className={styles.primaryBtn}>
                Guardar regla de precio
              </button>
            </div>
          </form>
        </section>
      )}

      {/* TAB 3: Simulador de Rebaja en Valle (Modo Offline HU-15) */}
      {activeTab === 'simulator' && (
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div>
              <span className={styles.kicker}>
                UC08 / HU-10 / HU-15 · SIMULADOR FINANCIERO OFFLINE
              </span>
              <h3>Simular Rebaja en Horario Valle y Flujo Neto Anual</h3>
            </div>
            <span className={styles.monoTag}>Inversión base: $60.000.000 · Tasa 12%</span>
          </div>

          <div className={styles.simGrid}>
            <div className={styles.simControls}>
              <div className={styles.sliderField}>
                <div className={styles.sliderTop}>
                  <label htmlFor="sim-discount">Rebaja en franja valle</label>
                  <strong>{simDiscountPct}%</strong>
                </div>
                <input
                  id="sim-discount"
                  type="range"
                  min="0"
                  max="45"
                  step="5"
                  value={simDiscountPct}
                  onChange={(e) => setSimDiscountPct(Number(e.target.value))}
                />
              </div>

              <div className={styles.sliderField}>
                <div className={styles.sliderTop}>
                  <label htmlFor="sim-elasticity">Elasticidad estimada de demanda</label>
                  <strong>{simElasticity.toFixed(1)}x</strong>
                </div>
                <input
                  id="sim-elasticity"
                  type="range"
                  min="0.5"
                  max="2.5"
                  step="0.1"
                  value={simElasticity}
                  onChange={(e) => setSimElasticity(Number(e.target.value))}
                />
              </div>

              <div className={styles.field}>
                <label htmlFor="sim-staff">Escenario automatización de personal (Anexo A)</label>
                <select
                  id="sim-staff"
                  value={simStaffSaved}
                  onChange={(e) => setSimStaffSaved(Number(e.target.value))}
                >
                  <option value={0}>Mantener dotación actual ($26.400.000/año)</option>
                  <option value={300000}>Eliminar 1 part-time (-$300.000/mes · +$3,6M/año)</option>
                  <option value={600000}>Eliminar 2 part-time (-$600.000/mes · +$7,2M/año)</option>
                  <option value={900000}>
                    Eliminar 1 full + 1 part-time (-$900.000/mes · +$10,8M/año)
                  </option>
                </select>
              </div>

              <div className={styles.field}>
                <label htmlFor="sim-plan">Modelo de cobro SaaS</label>
                <select
                  id="sim-plan"
                  value={simPlan}
                  onChange={(e) => setSimPlan(e.target.value)}
                >
                  <option value="owner">Propuesta Dueño X ($200.000/mes + 10%)</option>
                  <option value="startup">Plan Emprendimiento ($119.000/mes + $300/reserva)</option>
                </select>
              </div>
            </div>

            <div className={styles.simResults}>
              <div className={styles.simMetric}>
                <span>Tarifa valle simulada</span>
                <strong>{formatClp(simResult.discountedValley)}</strong>
                {simResult.exceedsMinLimit && (
                  <small className={styles.warnText}>
                    Acotada al mínimo ({formatClp(currentRule.precioMin)})
                  </small>
                )}
              </div>
              <div className={styles.simMetric}>
                <span>Ocupación valle proyectada (Meta ≥ 40%)</span>
                <strong>{simResult.newValleyOccPct}%</strong>
                <small>{simResult.totalResMonth} reservas/mes totales</small>
              </div>
              <div className={styles.simMetric}>
                <span>Ingreso bruto anual estimado</span>
                <strong>{formatClp(simResult.annualGross)}</strong>
                <small>Comisión SaaS: {formatClp(simResult.platformFee)}/año</small>
              </div>
              <div className={styles.simMetricAccent}>
                <span>Flujo neto anual / Recuperación</span>
                <strong>{formatClp(simResult.annualNetFlow)}</strong>
                <small>
                  Payback: {simResult.paybackYears} años · Error pred.: {simResult.predError}%
                </small>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* TAB 4: Alertas IoT, SLA e Incidencias */}
      {activeTab === 'alerts' && (
        <div className={styles.sectionStack}>
          <section className={styles.slaGrid}>
            <article className={styles.panel}>
              <span className={styles.kicker}>SLA-1 · PLATAFORMA RESERVAS Y PAGOS</span>
              <h3>Disponibilidad 24/7 ≥ 99,9%</h3>
              <p className={styles.slaDesc}>
                Consulta &lt; 2s (p95) · RTO 4 horas · Restablecimiento ante caídas de VM Cloud.
              </p>
              <div className={styles.slaBadgeOk}>
                <Activity size={14} />
                <span>Operativo · 99,94% mensual</span>
              </div>
            </article>

            <article className={styles.panel}>
              <span className={styles.kicker}>SLA-2 · ACCESO QR E ILUMINACIÓN ESP32</span>
              <h3>Horario 08:00–23:00 ≥ 99,5%</h3>
              <p className={styles.slaDesc}>
                Apertura &lt; 3s · Enlace actual:{' '}
                <strong>{hardwareSnapshot.networkMode.toUpperCase()}</strong> · Broker{' '}
                {hardwareSnapshot.mqttConnected ? 'Conectado' : 'Modo Respaldo Local'}.
              </p>
              <div
                className={
                  hardwareSnapshot.mqttConnected ? styles.slaBadgeOk : styles.slaBadgeWarn
                }
              >
                <Flame size={14} />
                <span>
                  {hardwareSnapshot.mqttConnected
                    ? 'MQTT TLS :8883 En línea'
                    : 'Operando en Respaldo Local (UC10)'}
                </span>
              </div>
            </article>
          </section>

          <section className={styles.panel}>
            <div className={styles.panelHeader}>
              <div>
                <span className={styles.kicker}>UC12 / HU-12 · BITÁCORA DE INCIDENCIAS (TABLA 18)</span>
                <h3>Alertas de Falla y Tickets del Predio</h3>
              </div>
            </div>

            <ul className={styles.incidentList}>
              {incidents.map((inc) => (
                <li key={inc.id} className={styles.incidentItem}>
                  <div className={styles.incidentMain}>
                    <div className={styles.incidentTop}>
                      <span
                        className={`${styles.sevBadge} ${
                          styles[`sev_${inc.severity.toLowerCase().replace('í', 'i')}`] || ''
                        }`}
                      >
                        {inc.severity}
                      </span>
                      <strong>{inc.title}</strong>
                      <span className={styles.incStatus}>{inc.status}</span>
                    </div>
                    <p>{inc.description}</p>
                    <span className={styles.incMeta}>
                      Reportó: {inc.reportedBy} · Respuesta SLA: {inc.slaResponse} · Resolución:{' '}
                      {inc.slaResolution}
                    </span>
                  </div>
                  {inc.status !== 'Resuelta' && (
                    <button
                      type="button"
                      className={styles.resolveBtn}
                      onClick={() => resolveIncident(inc.id)}
                    >
                      Marcar resuelta
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </AppShell>
  );
}
