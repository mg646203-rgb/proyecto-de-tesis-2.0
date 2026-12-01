import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  Lightbulb,
  RefreshCw,
  ShieldAlert,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { AppShell } from '../components/layout/AppShell';
import { useReservas } from '../context/ReservasContext';
import { bookingsApi } from '../services/api';
import styles from './StaffOperacionPage.module.css';

export function StaffOperacionPage() {
  const {
    hardwareSnapshot,
    incidents,
    changeNetworkMode,
    refreshLocalQrSync,
    reportIncident,
  } = useReservas();

  const [manualLockOpen, setManualLockOpen] = useState(false);
  const [manualLightsOn, setManualLightsOn] = useState(false);
  const [lookupCode, setLookupCode] = useState('');
  const [lookupResult, setLookupResult] = useState(null);

  const [incForm, setIncForm] = useState({
    severity: 'Alta',
    title: '',
    description: '',
  });
  const [incError, setIncError] = useState('');
  const [incSuccess, setIncSuccess] = useState('');

  const localAllowlist = useMemo(() => bookingsApi.getLocalQrAllowlist(), [hardwareSnapshot]);

  const handleVerifyLocalCode = (e) => {
    e.preventDefault();
    const clean = lookupCode.trim().toUpperCase();
    if (!clean) {
      setLookupResult({ valid: false, message: 'Ingresa un código de reserva o token QR.' });
      return;
    }
    const found = localAllowlist.find((item) => item.bookingCode.toUpperCase() === clean);
    if (found) {
      setManualLockOpen(true);
      setManualLightsOn(true);
      setLookupResult({
        valid: true,
        message: `Código ${found.bookingCode} válido en lista local (${found.venueName} · ${found.slotLabel}). Acceso e iluminación activados en respaldo.`,
      });
    } else {
      setLookupResult({
        valid: false,
        message: `CP-03: Código "${clean}" no encontrado en la lista local vigente del ESP32. Acceso denegado.`,
      });
    }
  };

  const handleSubmitIncident = (e) => {
    e.preventDefault();
    setIncError('');
    setIncSuccess('');
    try {
      const created = reportIncident(incForm);
      setIncForm({ severity: 'Alta', title: '', description: '' });
      setIncSuccess(
        `Incidencia ${created.id} (${created.severity}) registrada. Alerta enviada al panel del Dueño X (UC12).`
      );
    } catch (err) {
      setIncError(err.message || 'No se pudo registrar la incidencia.');
    }
  };

  return (
    <AppShell
      title="Operación en Predio y Modo de Respaldo"
      subtitle="Control manual ante cortes de red (UC10 / HU-13), lista local de QR sincronizada cada 15 min y registro de incidencias (UC11 / HU-05)."
      actions={
        <div className={styles.netActions}>
          <span
            className={`${styles.netBadge} ${
              hardwareSnapshot.networkMode === 'offline' ? styles.netOffline : styles.netOnline
            }`}
          >
            {hardwareSnapshot.networkMode === 'offline' ? (
              <WifiOff size={14} />
            ) : (
              <Wifi size={14} />
            )}
            <span>
              Enlace: {hardwareSnapshot.networkMode.toUpperCase()}
            </span>
          </span>
          <button
            type="button"
            className={styles.syncBtn}
            onClick={refreshLocalQrSync}
          >
            <RefreshCw size={13} />
            <span>Sincronizar lista local</span>
          </button>
        </div>
      }
    >
      <div className={styles.grid}>
        {/* Columna izquierda: Modo de respaldo manual y lista local ESP32 */}
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div>
              <span className={styles.kicker}>UC10 / HU-13 / CP-05 · MODO DE RESPALDO</span>
              <h2>Control Manual y Lista Local ESP32</h2>
            </div>
            <div className={styles.modeToggle}>
              {['wifi', '4g', 'offline'].map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`${styles.modeBtn} ${
                    hardwareSnapshot.networkMode === m ? styles.modeBtnActive : ''
                  }`}
                  onClick={() => changeNetworkMode(m)}
                >
                  {m === 'wifi' ? 'Wi-Fi' : m === '4g' ? '4G' : 'Offline'}
                </button>
              ))}
            </div>
          </div>

          <div className={styles.manualControls}>
            <button
              type="button"
              className={`${styles.actBtn} ${manualLockOpen ? styles.actBtnOn : ''}`}
              onClick={() => setManualLockOpen((prev) => !prev)}
            >
              <KeyRound size={16} />
              <span>
                {manualLockOpen ? 'Cerradura 12V: ABIERTA (Manual)' : 'Abrir acceso manual (Llave/Respaldo)'}
              </span>
            </button>
            <button
              type="button"
              className={`${styles.actBtn} ${manualLightsOn ? styles.actBtnOn : ''}`}
              onClick={() => setManualLightsOn((prev) => !prev)}
            >
              <Lightbulb size={16} />
              <span>
                {manualLightsOn ? 'Contactor 25A: LUCES ENCENDIDAS' : 'Encender iluminación manual'}
              </span>
            </button>
          </div>

          <form className={styles.verifyForm} onSubmit={handleVerifyLocalCode}>
            <label htmlFor="local-qr-code">Validar reserva contra lista local (sin internet)</label>
            <div className={styles.verifyRow}>
              <input
                id="local-qr-code"
                type="text"
                placeholder="Ej. CS-261126-ABCD"
                value={lookupCode}
                onChange={(e) => setLookupCode(e.target.value)}
              />
              <button type="submit" className={styles.primaryBtn}>
                Validar código
              </button>
            </div>
            {lookupResult && (
              <div
                className={lookupResult.valid ? styles.okBox : styles.errBox}
                role="status"
              >
                {lookupResult.valid ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}
                <span>{lookupResult.message}</span>
              </div>
            )}
          </form>

          <div className={styles.allowlistBox}>
            <div className={styles.allowlistHead}>
              <span>LISTA LOCAL DE QR VIGENTES (SYNC CADA 15 MIN)</span>
              <span>{localAllowlist.length} registros</span>
            </div>
            {localAllowlist.length === 0 ? (
              <p className={styles.emptyText}>
                No hay reservas de jugador confirmadas hoy en caché local aún. Crea una reserva
                como Jugador para verla sincronizada aquí.
              </p>
            ) : (
              <ul className={styles.allowlist}>
                {localAllowlist.map((item) => (
                  <li key={item.bookingCode} className={styles.allowItem}>
                    <div>
                      <strong>{item.bookingCode}</strong>
                      <span>
                        {item.userName} · {item.venueName} ({item.courtName})
                      </span>
                    </div>
                    <span className={styles.slotTag}>
                      {item.date} · {item.slotLabel}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        {/* Columna derecha: Registro de incidencias (UC11 / HU-05) */}
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div>
              <span className={styles.kicker}>UC11 / HU-05 · TABLA 6.4 (ITIL 4)</span>
              <h2>Registrar Incidencia en el Predio</h2>
            </div>
          </div>

          {incError && (
            <div className={styles.errBox} role="alert">
              <AlertTriangle size={15} />
              <span>{incError}</span>
            </div>
          )}
          {incSuccess && (
            <div className={styles.okBox} role="status">
              <CheckCircle2 size={15} />
              <span>{incSuccess}</span>
            </div>
          )}

          <form className={styles.incForm} onSubmit={handleSubmitIncident}>
            <div className={styles.field}>
              <label htmlFor="inc-sev">Severidad (Tabla 6.4)</label>
              <select
                id="inc-sev"
                value={incForm.severity}
                onChange={(e) => setIncForm((p) => ({ ...p, severity: e.target.value }))}
              >
                <option value="Crítica">Crítica — Sin acceso ni reservas (Resp. 30 min / Rest. 4 h)</option>
                <option value="Alta">Alta — Falla iluminación o acceso puntual (Resp. 2 h / Rest. 8 h)</option>
                <option value="Media">Media — Reporte o simulador con error (Resp. 1 día / Rest. 3 días)</option>
                <option value="Baja">Baja — Error visual o mejora menor (Resp. 3 días)</option>
              </select>
            </div>

            <div className={styles.field}>
              <label htmlFor="inc-title">Título breve</label>
              <input
                id="inc-title"
                type="text"
                placeholder="Ej. Falla luminaria torre norte o lector QR lento"
                value={incForm.title}
                onChange={(e) => setIncForm((p) => ({ ...p, title: e.target.value }))}
              />
            </div>

            <div className={styles.field}>
              <label htmlFor="inc-desc">Descripción y acciones inmediatas</label>
              <textarea
                id="inc-desc"
                rows={3}
                placeholder="Detalla lo ocurrido y si se activó respaldo manual..."
                value={incForm.description}
                onChange={(e) => setIncForm((p) => ({ ...p, description: e.target.value }))}
              />
            </div>

            <button type="submit" className={styles.primaryBtn}>
              <ShieldAlert size={15} />
              <span>Registrar y notificar al Dueño X</span>
            </button>
          </form>

          <div className={styles.recentInc}>
            <h3>Incidencias recientes ({incidents.length})</h3>
            <ul className={styles.incList}>
              {incidents.slice(0, 4).map((inc) => (
                <li key={inc.id} className={styles.incItem}>
                  <div>
                    <strong>
                      [{inc.severity}] {inc.title}
                    </strong>
                    <span>
                      Estado: {inc.status} · SLA resp: {inc.slaResponse}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
