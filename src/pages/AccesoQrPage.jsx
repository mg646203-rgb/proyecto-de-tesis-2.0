import { useNavigate } from 'react-router-dom';
import { CalendarPlus, QrCode, Sparkles } from 'lucide-react';
import { AppShell } from '../components/layout/AppShell';
import { QrPassPanel } from '../components/iot/QrPassPanel';
import { IotTelemetryPanel } from '../components/iot/IotTelemetryPanel';
import { useReservas } from '../context/ReservasContext';
import styles from './AccesoQrPage.module.css';

export function AccesoQrPage() {
  const {
    userBookings,
    activeBooking,
    activeIotState,
    hardwareSnapshot,
    selectActiveBooking,
    createDemoReservation,
    simulateQrScanEntry,
    simulateInvalidQrScan,
    simulateShiftEnd,
    changeTelemetrySource,
    changeNetworkMode,
    triggerPhysicalPresence,
  } = useReservas();
  const navigate = useNavigate();

  const confirmedBookings = userBookings.filter((b) => b.status !== 'cancelled');

  return (
    <AppShell
      title="Pase QR y Consola IoT ESP32"
      subtitle="Presenta tu ticket digital en el lector serial del recinto y verifica en vivo la cerradura 12V, contactor LED 25A, sensores PIR y modo de respaldo."
      actions={
        confirmedBookings.length > 1 && activeBooking ? (
          <div className={styles.bookingSelector}>
            <label htmlFor="active-booking-select">Reserva:</label>
            <select
              id="active-booking-select"
              value={activeBooking.id}
              onChange={(e) => selectActiveBooking(e.target.value)}
            >
              {confirmedBookings.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.bookingCode} · {b.venueName} — {b.courtName} ({b.comuna})
                </option>
              ))}
            </select>
          </div>
        ) : null
      }
    >
      {!activeBooking || !activeIotState ? (
        <section className={styles.emptyCard}>
          <div className={styles.emptyIcon}>
            <QrCode size={28} />
          </div>
          <h2>No tienes una reserva activa</h2>
          <p>
            Reserva una cancha en Ñuble para generar tu pase QR o carga un turno de prueba para
            probar la consola IoT del ESP32.
          </p>
          <div className={styles.emptyActions}>
            <button
              type="button"
              className={styles.primaryBtn}
              onClick={() => navigate('/reservar')}
            >
              <CalendarPlus size={16} />
              <span>Reservar cancha</span>
            </button>
            <button
              type="button"
              className={styles.secondaryBtn}
              onClick={createDemoReservation}
            >
              <Sparkles size={15} />
              <span>Cargar reserva de prueba</span>
            </button>
          </div>
        </section>
      ) : (
        <div className={styles.grid}>
          <QrPassPanel booking={activeBooking} accessStatus={activeIotState.accessStatus} />
          <IotTelemetryPanel
            iotState={activeIotState}
            hardwareSnapshot={hardwareSnapshot}
            onSimulateScanEntry={simulateQrScanEntry}
            onSimulateInvalidQr={simulateInvalidQrScan}
            onSimulateShiftEnd={simulateShiftEnd}
            onChangeTelemetrySource={changeTelemetrySource}
            onChangeNetworkMode={changeNetworkMode}
            onTriggerPhysicalPresence={triggerPhysicalPresence}
          />
        </div>
      )}
    </AppShell>
  );
}
