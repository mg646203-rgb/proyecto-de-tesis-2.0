import {
  Cpu,
  DoorClosed,
  DoorOpen,
  Lightbulb,
  LogOut,
  Radio,
  ScanLine,
  ShieldAlert,
  Terminal,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { ThermalPitchCanvas } from '../ThermalPitchCanvas';
import styles from './IotTelemetryPanel.module.css';

export function IotTelemetryPanel({
  iotState,
  hardwareSnapshot,
  onSimulateScanEntry,
  onSimulateInvalidQr,
  onSimulateShiftEnd,
  onChangeTelemetrySource,
  onChangeNetworkMode,
  onTriggerPhysicalPresence,
}) {
  const isAccessActive = iotState.accessStatus === 'active';
  const lightsOn = iotState.lighting?.on;
  const telemetrySource = hardwareSnapshot?.telemetrySource || 'auto';
  const networkMode = hardwareSnapshot?.networkMode || 'wifi';
  const physicalActive = Boolean(hardwareSnapshot?.physicalPresenceActive);

  const isThermalActive =
    telemetrySource === 'hardware' ? physicalActive : isAccessActive;

  return (
    <section className={styles.console} aria-label="Consola IoT ESP32 y Broker MQTT">
      <div className={styles.consoleHeader}>
        <div>
          <span className={styles.kicker}>
            ESP32 DEVKIT / ARDUINO · MOSQUITTO MQTT 3.1.1 TLS (:8883) · GABINETE IP65
          </span>
          <h2>Acceso Servomotor / Cerradura 12V, Relé 2ch y Sensores PIR</h2>
        </div>
        <span
          className={`${styles.stateBadge} ${
            isAccessActive || isThermalActive ? styles.stateActive : ''
          }`}
        >
          <span className={styles.stateDot} />
          {isAccessActive || isThermalActive ? 'OPERATIVA' : 'EN ESPERA'}
        </span>
      </div>

      {/* Controles de simulación QR */}
      <div className={styles.controlStripThree}>
        <button
          type="button"
          className={styles.scanBtn}
          onClick={onSimulateScanEntry}
          disabled={isAccessActive}
        >
          <ScanLine size={16} />
          <span>Validar QR (CP-03 / CP-09)</span>
        </button>
        <button
          type="button"
          className={styles.invalidQrBtn}
          onClick={onSimulateInvalidQr}
          title="Prueba CP-08: QR vencido o de otro horario"
        >
          <ShieldAlert size={15} />
          <span>Probar QR vencido (CP-08)</span>
        </button>
        <button
          type="button"
          className={styles.exitBtn}
          onClick={onSimulateShiftEnd}
          disabled={!isAccessActive}
        >
          <LogOut size={16} />
          <span>Fin de turno (Salida)</span>
        </button>
      </div>

      {/* Enlace de red y modo respaldo (CP-05) */}
      <div className={styles.sourceBar}>
        <div className={styles.sourceLabel}>
          {networkMode === 'offline' ? <WifiOff size={14} /> : <Wifi size={14} />}
          <span>
            Enlace Predio ({networkMode === 'offline' ? 'Lista Local 15m' : 'MQTT TLS :8883 · Keep-alive 30s'}):
          </span>
        </div>

        <div className={styles.sourceToggle} role="group" aria-label="Enlace de red del predio">
          <button
            type="button"
            className={`${styles.sourceBtn} ${networkMode === 'wifi' ? styles.sourceBtnActive : ''}`}
            onClick={() => onChangeNetworkMode('wifi')}
          >
            Wi-Fi Principal
          </button>
          <button
            type="button"
            className={`${styles.sourceBtn} ${networkMode === '4g' ? styles.sourceBtnActive : ''}`}
            onClick={() => onChangeNetworkMode('4g')}
          >
            4G Respaldo
          </button>
          <button
            type="button"
            className={`${styles.sourceBtn} ${networkMode === 'offline' ? styles.sourceBtnWarn : ''}`}
            onClick={() => onChangeNetworkMode('offline')}
          >
            Offline (CP-05)
          </button>
        </div>
      </div>

      {/* Selector de fuente de telemetría (ESP32 + 2x PIR) */}
      <div className={styles.sourceBar}>
        <div className={styles.sourceLabel}>
          <Cpu size={14} />
          <span>Fuente de Telemetría (QoS 1 eventos · QoS 0 PIR):</span>
        </div>

        <div className={styles.sourceToggle} role="group" aria-label="Fuente de telemetría">
          <button
            type="button"
            className={`${styles.sourceBtn} ${telemetrySource === 'auto' ? styles.sourceBtnActive : ''}`}
            onClick={() => onChangeTelemetrySource('auto')}
          >
            Simulación Automática
          </button>
          <button
            type="button"
            className={`${styles.sourceBtn} ${
              telemetrySource === 'hardware' ? styles.sourceBtnActive : ''
            }`}
            onClick={() => onChangeTelemetrySource('hardware')}
          >
            Sensor Físico ESP32
          </button>
        </div>
      </div>

      {telemetrySource === 'hardware' && (
        <div className={styles.hardwareBox}>
          <div className={styles.hardwareInfo}>
            <span className={styles.hardwareTitle}>
              <Radio size={13} />
              <span>Entrada ESP32 DevKit (2x Sensores PIR · Relé Optoacoplado 2ch)</span>
            </span>
            <code>setPresenceSensorState({String(!physicalActive)})</code>
          </div>
          <button
            type="button"
            className={`${styles.hardwarePulseBtn} ${
              physicalActive ? styles.hardwarePulseOn : ''
            }`}
            onClick={() => onTriggerPhysicalPresence(!physicalActive)}
          >
            {physicalActive ? 'Cortar señal PIR (LOW)' : 'Activar señal PIR (HIGH)'}
          </button>
        </div>
      )}

      {/* Bento HUD */}
      <div className={styles.hudGrid}>
        <article className={`${styles.hudCard} ${isAccessActive ? styles.hudCardActive : ''}`}>
          <div className={styles.hudTop}>
            <span className={styles.hudLabel}>SERVOMOTOR / CERRADURA 12V · QR SERIAL</span>
            <span className={styles.hudIcon}>
              {isAccessActive ? <DoorOpen size={16} /> : <DoorClosed size={16} />}
            </span>
          </div>
          <strong className={styles.hudValue}>{isAccessActive ? 'Abierta' : 'Bloqueada'}</strong>
          <span className={styles.hudSub}>
            {isAccessActive
              ? `${
                  networkMode === 'offline'
                    ? 'Validada con lista local ESP32.'
                    : 'Acceso liberado vía MQTT TLS (:8883).'
                }${iotState.lastAccessLatencyMs ? ` · KP-03: ${iotState.lastAccessLatencyMs} ms (< 3s)` : ''}`
              : 'Esperando lectura de pase QR en lector serial.'}
          </span>
        </article>

        <article className={`${styles.hudCard} ${lightsOn ? styles.hudCardActive : ''}`}>
          <div className={styles.hudTop}>
            <span className={styles.hudLabel}>RELÉ 2CH / CONTACTOR 25A · LUMINARIAS</span>
            <span className={styles.hudIcon}>
              <Lightbulb size={16} />
            </span>
          </div>
          <strong className={styles.hudValue}>
            {lightsOn ? `Encendidas · ${iotState.lighting.intensity}%` : 'Apagadas · 0%'}
          </strong>
          <div className={styles.towerBars} aria-hidden="true">
            {[1, 2, 3, 4].map((tower) => (
              <span
                key={tower}
                className={`${styles.towerBar} ${lightsOn ? styles.towerBarOn : ''}`}
              />
            ))}
          </div>
          <span className={styles.hudSub}>
            Potencia: <strong>{iotState.lighting.powerKw.toFixed(1)} kW</strong> /{' '}
            {iotState.lighting.maxPowerKw.toFixed(1)} kW
            {lightsOn && iotState.lastLightLatencyMs
              ? ` · KP-05: ${iotState.lastLightLatencyMs} ms (< 2s)`
              : ''}
          </span>
        </article>

        <article className={`${styles.hudCard} ${styles.thermalMapCard}`}>
          <div className={styles.thermalTopRow}>
            <span className={styles.hudLabel}>OCUPACIÓN REAL EN CANCHA (2x PIR + CANVAS)</span>
            <span className={styles.radarTag}>TELEMETRÍA QoS 0 · ESP32</span>
          </div>

          <ThermalPitchCanvas
            isActive={isThermalActive}
            telemetrySource={telemetrySource}
          />
        </article>
      </div>

      {/* Registro de eventos con marca HH:MM:SS */}
      <div className={styles.logBox}>
        <div className={styles.logHeader}>
          <Terminal size={14} />
          <span>BITÁCORA EVENTO_ACCESO (MQTT QoS 1)</span>
        </div>
        <ul className={styles.logList}>
          {iotState.eventLog.map((entry) => (
            <li key={entry.id} className={styles.logRow}>
              <span className={styles.logTime}>{entry.time}</span>
              <span className={`${styles.logTag} ${styles[`tag_${entry.tone}`]}`}>
                {entry.tag}
              </span>
              <span className={styles.logMsg}>{entry.message}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
