import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Calculator,
  CheckCircle2,
  ClipboardCheck,
  DollarSign,
  Flame,
  Play,
  PlusCircle,
  ShieldAlert,
  Sliders,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { AppShell } from '../components/layout/AppShell';
import { useReservas } from '../context/ReservasContext';
import {
  CMDB_ITEMS,
  CONTINUITY_PROCEDURES,
  PROTOTYPE_INDICATORS,
  REPORT_BUDGET_DATA,
  REPORT_ECONOMICS_DATA,
  SECURITY_CONTROLS,
  TEST_CASES_SPEC,
  analyticsApi,
  calculateFinancialMetrics,
  formatClp,
  pricingApi,
  runLiveTestSuite,
} from '../services/api';
import styles from './OwnerDashboardPage.module.css';

const TABS = [
  { id: 'kpis', label: 'Mapa de Calor y KPIs', icon: BarChart3 },
  { id: 'pricing', label: 'Tarificación', icon: Sliders },
  { id: 'simulator', label: 'Simulador Offline', icon: Calculator },
  { id: 'economics', label: 'Evaluación Económica', icon: DollarSign },
  { id: 'courts', label: 'Alta de Cancha (HU-11)', icon: PlusCircle },
  { id: 'qa', label: 'Pruebas y Calidad', icon: ClipboardCheck },
  { id: 'alerts', label: 'Alertas IoT y SLA', icon: ShieldAlert },
];

export function OwnerDashboardPage() {
  const {
    venues,
    courts,
    allBookings,
    priceRulesMap,
    hardwareSnapshot,
    incidents,
    savePriceRule,
    addCustomCourt,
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
    const fin = calculateFinancialMetrics(annualNetFlow);
    const paybackYears = fin.paybackYears !== null ? String(fin.paybackYears) : '∞';
    const predError = Number((Math.abs(newValleyOcc - 0.4) * 22).toFixed(1));

    return {
      discountedValley,
      newValleyOccPct: Math.round(newValleyOcc * 100),
      totalResMonth: valleyReservations + peakReservations,
      annualGross,
      platformFee,
      annualNetFlow,
      paybackYears,
      van: fin.van,
      roi5YearsPct: fin.roi5YearsPct,
      predError,
      exceedsMinLimit:
        Math.round(valleyBasePrice * (1 - simDiscountPct / 100)) < currentRule.precioMin,
    };
  }, [currentRule, simDiscountPct, simElasticity, simStaffSaved, simPlan]);

  // Estado HU-11: Alta y configuración inicial de cancha
  const [newCourtForm, setNewCourtForm] = useState({
    venueId: venues[0]?.id || 'ven_piloto_chillan',
    name: '',
    roofType: 'Descubierta',
    surface: 'Pasto sintético',
    dimensions: '30m x 45m · Futbolito / Baby Fútbol',
    lightingPowerKw: '0.5',
    valleyPriceClp: '22000',
    peakPriceClp: '28000',
    deviceId: 'ESP32-PILOTO-02',
  });
  const [courtErr, setCourtErr] = useState('');
  const [courtOk, setCourtOk] = useState('');

  // Estado suite de pruebas Cap. 5
  const [testResults, setTestResults] = useState(null);
  const [lastTestRunAt, setLastTestRunAt] = useState('');

  const handleCreateCourt = (e) => {
    e.preventDefault();
    setCourtErr('');
    setCourtOk('');
    try {
      const created = addCustomCourt(newCourtForm);
      setSelectedCourtId(created.id);
      setNewCourtForm((prev) => ({ ...prev, name: '' }));
      setCourtOk(`Cancha "${created.name}" creada con dispositivo ${created.deviceId}. Ya aparece en Recintos y Reservar.`);
    } catch (err) {
      setCourtErr(err.message || 'No se pudo dar de alta la cancha.');
    }
  };

  const handleRunTestSuite = () => {
    const res = runLiveTestSuite();
    setTestResults(res);
    setLastTestRunAt(new Date().toLocaleTimeString('es-CL', { hour12: false }));
  };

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
                <span>Flujo neto anual / VAN (12%)</span>
                <strong>{formatClp(simResult.annualNetFlow)}</strong>
                <small>
                  VAN: {formatClp(simResult.van)} · Payback: {simResult.paybackYears} años · ROI 5a:{' '}
                  {simResult.roi5YearsPct}% · Error pred.: {simResult.predError}%
                </small>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* TAB 4: Evaluación Económica Completa (Anexo A y B) */}
      {activeTab === 'economics' && (
        <div className={styles.sectionStack}>
          <section className={styles.econCompareGrid} aria-label="Comparación de escenarios anuales (Tabla 2.8)">
            <article className={styles.kpiCard}>
              <div className={styles.kpiTop}>
                <span className={styles.kpiId}>ESCENARIO BASE (SIN PLATAFORMA)</span>
                <span className={`${styles.kpiStatus} ${styles.kpiMet}`}>LÍNEA BASE</span>
              </div>
              <strong className={styles.kpiValue}>{formatClp(48000000)}/año</strong>
              <span className={styles.kpiName}>Utilidad actual ($4.000.000/mes)</span>
              <span className={styles.kpiMeta}>VAN (12%, 5a): +$130.052.063 · Payback: 1,2 años</span>
            </article>

            <article className={styles.kpiCard}>
              <div className={styles.kpiTop}>
                <span className={styles.kpiId}>PROPUESTA DUEÑO X</span>
                <span className={`${styles.kpiStatus} ${styles.kpiWarn}`}>-24,64%</span>
              </div>
              <strong className={styles.kpiValue}>{formatClp(36173000)}/año</strong>
              <span className={styles.kpiName}>$200.000/mes + 10% por reserva</span>
              <span className={styles.kpiMeta}>Costo SaaS: $11.827.000 · VAN: +$87.418.375 · ROI 201%</span>
            </article>

            <article className={styles.kpiCard}>
              <div className={styles.kpiTop}>
                <span className={styles.kpiId}>PROPUESTA DEL EQUIPO</span>
                <span className={`${styles.kpiStatus} ${styles.kpiMet}`}>RECOMENDADO</span>
              </div>
              <strong className={styles.kpiValue}>{formatClp(45312000)}/año</strong>
              <span className={styles.kpiName}>$119.000/mes + $300 por reserva</span>
              <span className={styles.kpiMeta}>Costo SaaS: $2.688.000 · VAN: +$120.362.425 (1,3 años)</span>
            </article>
          </section>

          <section className={styles.panel}>
            <div className={styles.panelHeader}>
              <div>
                <span className={styles.kicker}>ANEXO A · TABLA 10.1 (INVERSIÓN $60.000.000 · TASA 12% · 5 AÑOS)</span>
                <h3>Evaluación Económica y Análisis de Sensibilidad</h3>
              </div>
              <span className={styles.monoTag}>4.200 reservas/año · $94.270.000 ingreso base</span>
            </div>

            <div className={styles.dataTableWrap}>
              <table className={styles.dataTable}>
                <thead>
                  <tr>
                    <th>Escenario evaluado</th>
                    <th className={styles.numCell}>Ingreso bruto</th>
                    <th className={styles.numCell}>Plataforma</th>
                    <th className={styles.numCell}>Flujo neto anual</th>
                    <th className={styles.numCell}>Recuperación</th>
                    <th className={styles.numCell}>VAN (12%)</th>
                  </tr>
                </thead>
                <tbody>
                  {REPORT_ECONOMICS_DATA.scenariosTable10_1.map((row, idx) => (
                    <tr key={row.name} className={idx === 2 ? styles.highlightRow : ''}>
                      <td>{row.name}</td>
                      <td className={styles.numCell}>{formatClp(row.gross)}</td>
                      <td className={styles.numCell}>{formatClp(row.platform)}</td>
                      <td className={styles.numCell}>{formatClp(row.net)}</td>
                      <td className={styles.numCell}>{row.payback}</td>
                      <td className={styles.numCell}>+{formatClp(row.van)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <div className={styles.twoColGrid}>
            <section className={styles.panel}>
              <div className={styles.panelHeader}>
                <div>
                  <span className={styles.kicker}>TABLA 2.6 · COSTOS ACTUALES DEL RECINTO</span>
                  <h3>Estructura Operacional Dueño X</h3>
                </div>
              </div>
              <div className={styles.dataTableWrap}>
                <table className={styles.dataTable}>
                  <thead>
                    <tr>
                      <th>Concepto</th>
                      <th className={styles.numCell}>Mensual</th>
                      <th className={styles.numCell}>Anual</th>
                    </tr>
                  </thead>
                  <tbody>
                    {REPORT_ECONOMICS_DATA.baseCosts.map((c) => (
                      <tr key={c.item}>
                        <td>{c.item}</td>
                        <td className={styles.numCell}>{formatClp(c.monthly)}</td>
                        <td className={styles.numCell}>{formatClp(c.annual)}</td>
                      </tr>
                    ))}
                    <tr className={styles.totalRow}>
                      <td>Total costos operacionales</td>
                      <td className={styles.numCell}>{formatClp(3855833)}</td>
                      <td className={styles.numCell}>{formatClp(46270000)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>

            <section className={styles.panel}>
              <div className={styles.panelHeader}>
                <div>
                  <span className={styles.kicker}>TABLA 2.7 Y ANEXO B · PRESUPUESTO DEL PROYECTO</span>
                  <h3>Costos de Desarrollo e Implementación</h3>
                </div>
              </div>
              <div className={styles.dataTableWrap}>
                <table className={styles.dataTable}>
                  <thead>
                    <tr>
                      <th>Categoría</th>
                      <th className={styles.numCell}>Costo estimado (CLP)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {REPORT_BUDGET_DATA.summary.map((b) => (
                      <tr key={b.category}>
                        <td>{b.category}</td>
                        <td className={styles.numCell}>{formatClp(b.amount)}</td>
                      </tr>
                    ))}
                    <tr className={styles.highlightRow}>
                      <td>Total desembolso directo</td>
                      <td className={styles.numCell}>{formatClp(REPORT_BUDGET_DATA.directOutlay)}</td>
                    </tr>
                    <tr>
                      <td>Horas de desarrollo valorizadas (630 h · no desembolsadas)</td>
                      <td className={styles.numCell}>{formatClp(REPORT_BUDGET_DATA.valuedHours)}</td>
                    </tr>
                    <tr className={styles.totalRow}>
                      <td>Costo total valorizado del proyecto</td>
                      <td className={styles.numCell}>{formatClp(REPORT_BUDGET_DATA.totalValued)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </div>
      )}

      {/* TAB 5: Alta y Configuración Inicial de Cancha (HU-11) */}
      {activeTab === 'courts' && (
        <div className={styles.sectionStack}>
          <section className={styles.panel}>
            <div className={styles.panelHeader}>
              <div>
                <span className={styles.kicker}>HU-11 · ALTA DEL CLIENTE Y CONFIGURACIÓN DE CANCHA</span>
                <h3>Registrar Nueva Cancha y Vincular Controlador ESP32</h3>
              </div>
              <span className={styles.monoTag}>{courts.length} canchas activas en el sistema</span>
            </div>

            {courtErr && (
              <div className={styles.errorBox} role="alert">
                <AlertTriangle size={16} />
                <span>{courtErr}</span>
              </div>
            )}
            {courtOk && (
              <div className={styles.successBox} role="status">
                <CheckCircle2 size={16} />
                <span>{courtOk}</span>
              </div>
            )}

            <form className={styles.pricingForm} onSubmit={handleCreateCourt}>
              <div className={styles.formGrid}>
                <div className={styles.field}>
                  <label htmlFor="new-court-venue">Recinto deportivo</label>
                  <select
                    id="new-court-venue"
                    value={newCourtForm.venueId}
                    onChange={(e) => setNewCourtForm((p) => ({ ...p, venueId: e.target.value }))}
                  >
                    {venues.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name} ({v.comuna})
                      </option>
                    ))}
                  </select>
                </div>

                <div className={styles.field}>
                  <label htmlFor="new-court-name">Nombre de la cancha</label>
                  <input
                    id="new-court-name"
                    type="text"
                    placeholder="Ej. Cancha Piloto 2"
                    value={newCourtForm.name}
                    onChange={(e) => setNewCourtForm((p) => ({ ...p, name: e.target.value }))}
                  />
                </div>

                <div className={styles.field}>
                  <label htmlFor="new-court-roof">Cobertura</label>
                  <select
                    id="new-court-roof"
                    value={newCourtForm.roofType}
                    onChange={(e) => setNewCourtForm((p) => ({ ...p, roofType: e.target.value }))}
                  >
                    <option value="Descubierta">Descubierta (sin techo)</option>
                    <option value="Techada">Techada</option>
                  </select>
                </div>

                <div className={styles.field}>
                  <label htmlFor="new-court-dim">Dimensiones</label>
                  <input
                    id="new-court-dim"
                    type="text"
                    value={newCourtForm.dimensions}
                    onChange={(e) => setNewCourtForm((p) => ({ ...p, dimensions: e.target.value }))}
                  />
                </div>

                <div className={styles.field}>
                  <label htmlFor="new-court-valle">Tarifa base valle (CLP/h)</label>
                  <input
                    id="new-court-valle"
                    type="number"
                    step="500"
                    value={newCourtForm.valleyPriceClp}
                    onChange={(e) =>
                      setNewCourtForm((p) => ({ ...p, valleyPriceClp: e.target.value }))
                    }
                  />
                </div>

                <div className={styles.field}>
                  <label htmlFor="new-court-pico">Tarifa base pico (CLP/h)</label>
                  <input
                    id="new-court-pico"
                    type="number"
                    step="500"
                    value={newCourtForm.peakPriceClp}
                    onChange={(e) =>
                      setNewCourtForm((p) => ({ ...p, peakPriceClp: e.target.value }))
                    }
                  />
                </div>

                <div className={styles.field}>
                  <label htmlFor="new-court-kw">Potencia iluminación (kW)</label>
                  <input
                    id="new-court-kw"
                    type="number"
                    step="0.1"
                    value={newCourtForm.lightingPowerKw}
                    onChange={(e) =>
                      setNewCourtForm((p) => ({ ...p, lightingPowerKw: e.target.value }))
                    }
                  />
                </div>

                <div className={styles.field}>
                  <label htmlFor="new-court-dev">ID dispositivo ESP32</label>
                  <input
                    id="new-court-dev"
                    type="text"
                    value={newCourtForm.deviceId}
                    onChange={(e) => setNewCourtForm((p) => ({ ...p, deviceId: e.target.value }))}
                  />
                </div>
              </div>

              <div className={styles.formFooter}>
                <p className={styles.hintText}>
                  Al guardar, la cancha queda habilitada con su regla de precios e identificador
                  MQTT en Recintos y Reservas.
                </p>
                <button type="submit" className={styles.primaryBtn}>
                  Dar de alta cancha (HU-11)
                </button>
              </div>
            </form>
          </section>

          <section className={styles.panel}>
            <div className={styles.panelHeader}>
              <div>
                <span className={styles.kicker}>INVENTARIO DE CANCHAS CONFIGURADAS</span>
                <h3>Canchas y Dispositivos IoT Asociados</h3>
              </div>
            </div>
            <div className={styles.dataTableWrap}>
              <table className={styles.dataTable}>
                <thead>
                  <tr>
                    <th>Recinto / Cancha</th>
                    <th>Tipo</th>
                    <th>Dimensiones</th>
                    <th className={styles.numCell}>Valle / Pico</th>
                    <th className={styles.numCell}>Luz (kW)</th>
                    <th>ESP32</th>
                  </tr>
                </thead>
                <tbody>
                  {courts.map((c) => (
                    <tr key={c.id} className={c.isPilot ? styles.highlightRow : ''}>
                      <td>
                        <strong>{c.venueName}</strong> · {c.name}
                      </td>
                      <td>{c.roofType}</td>
                      <td>{c.dimensions}</td>
                      <td className={styles.numCell}>
                        {formatClp(c.valleyPriceClp)} / {formatClp(c.peakPriceClp)}
                      </td>
                      <td className={styles.numCell}>{c.lightingPowerKw} kW</td>
                      <td className={styles.monoCell}>{c.deviceId}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* TAB 6: Pruebas, Validación de Prototipo y Gobierno TI (Cap. 4, 5 y 6) */}
      {activeTab === 'qa' && (
        <div className={styles.sectionStack}>
          <section className={styles.panel}>
            <div className={styles.panelHeader}>
              <div>
                <span className={styles.kicker}>NUMERAL 4.3 · TABLA 4.3 (VALIDACIÓN EXPERIMENTAL)</span>
                <h3>Indicadores del Prototipo Funcional (KP-01 a KP-06)</h3>
              </div>
            </div>
            <div className={styles.dataTableWrap}>
              <table className={styles.dataTable}>
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Indicador</th>
                    <th>Caso</th>
                    <th>Meta</th>
                    <th>Resultado observado</th>
                  </tr>
                </thead>
                <tbody>
                  {PROTOTYPE_INDICATORS.map((kp) => (
                    <tr key={kp.id}>
                      <td className={styles.monoCell}>{kp.id}</td>
                      <td>{kp.name}</td>
                      <td className={styles.monoCell}>{kp.caseId}</td>
                      <td className={styles.monoCell}>{kp.target}</td>
                      <td>
                        <span className={styles.qaBadgePass}>{kp.measured}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className={styles.panel}>
            <div className={styles.panelHeader}>
              <div>
                <span className={styles.kicker}>CAPÍTULO 5 · TABLA 5.2 (IEEE 829 / ISO 29119-3)</span>
                <h3>Suite de Casos de Prueba (CP-01 a CP-11)</h3>
              </div>
              <button type="button" className={styles.primaryBtnInline} onClick={handleRunTestSuite}>
                <Play size={14} />
                <span>
                  {lastTestRunAt ? `Re-ejecutar pruebas (${lastTestRunAt})` : 'Ejecutar suite en vivo'}
                </span>
              </button>
            </div>
            <div className={styles.dataTableWrap}>
              <table className={styles.dataTable}>
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Caso de prueba</th>
                    <th>Resultado esperado</th>
                    <th>Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {TEST_CASES_SPEC.map((cp) => {
                    const live = testResults?.[cp.id];
                    const statusText = live?.status || (cp.runnable ? 'Listo para ejecutar' : 'Requiere JMeter en VM');
                    const badgeCls =
                      live?.status === 'Aprobado'
                        ? styles.qaBadgePass
                        : live?.status === 'No aprobado'
                          ? styles.qaBadgeFail
                          : styles.qaBadgeWarn;
                    return (
                      <tr key={cp.id}>
                        <td className={styles.monoCell}>{cp.id}</td>
                        <td>
                          <strong>{cp.name}</strong>
                          {live?.detail && <div className={styles.kpiMeta}>{live.detail}</div>}
                        </td>
                        <td>{cp.expected}</td>
                        <td>
                          <span className={badgeCls}>{statusText}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <div className={styles.twoColGrid}>
            <section className={styles.panel}>
              <div className={styles.panelHeader}>
                <div>
                  <span className={styles.kicker}>TABLA 3.8 · OWASP TOP 10 &amp; LEY 21.719</span>
                  <h3>Controles de Seguridad</h3>
                </div>
              </div>
              <div className={styles.dataTableWrap}>
                <table className={styles.dataTable}>
                  <thead>
                    <tr>
                      <th>Control</th>
                      <th>Implementación</th>
                      <th>Referencia</th>
                    </tr>
                  </thead>
                  <tbody>
                    {SECURITY_CONTROLS.map((s) => (
                      <tr key={s.control}>
                        <td>{s.control}</td>
                        <td>{s.impl}</td>
                        <td className={styles.monoCell}>{s.norm}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className={styles.panel}>
              <div className={styles.panelHeader}>
                <div>
                  <span className={styles.kicker}>CAPÍTULO 6 · TABLAS 6.2 Y 6.3 (ITIL 4 / CMDB)</span>
                  <h3>Continuidad (RTO 4h / RPO 24h) y CMDB</h3>
                </div>
              </div>
              <div className={styles.dataTableWrap}>
                <table className={styles.dataTable}>
                  <thead>
                    <tr>
                      <th>ID / Tipo</th>
                      <th>Elemento o procedimiento</th>
                      <th>Responsable</th>
                    </tr>
                  </thead>
                  <tbody>
                    {CONTINUITY_PROCEDURES.map((p) => (
                      <tr key={p.action}>
                        <td className={styles.monoCell}>{p.type}</td>
                        <td>{p.action}</td>
                        <td>{p.owner}</td>
                      </tr>
                    ))}
                    {CMDB_ITEMS.map((c) => (
                      <tr key={c.id} className={styles.highlightRow}>
                        <td className={styles.monoCell}>{c.id}</td>
                        <td>
                          {c.name} ({c.version})
                        </td>
                        <td>{c.owner}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </div>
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
                <span className={styles.kicker}>UC12 / HU-12 · BITÁCORA DE INCIDENCIAS (TABLA 6.4)</span>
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
