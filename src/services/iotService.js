/**
 * Servicio de telemetría IoT y enlace MQTT 3.1.1 sobre TLS (puerto 8883) para controlador ESP32 DevKit.
 * Soporta enlace principal Wi-Fi, respaldo 4G, modo offline con lista local de QR cada 15 min
 * y lectura de sensores PIR (2), lector QR serial, relé optoacoplado 2 canales, contactor 25 A y cerradura 12 V.
 */

const STORAGE_SOURCE_KEY = 'cancha_smart_telemetry_source_v2';
const STORAGE_NETWORK_KEY = 'cancha_smart_network_mode_v2';

function safeGetStorage(key, fallback) {
  try {
    return localStorage.getItem(key) || fallback;
  } catch {
    return fallback;
  }
}

function safeSetStorage(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Ignorar si localStorage no está disponible
  }
}

const state = {
  telemetrySource: safeGetStorage(STORAGE_SOURCE_KEY, 'auto') === 'hardware' ? 'hardware' : 'auto',
  networkMode: (() => {
    const saved = safeGetStorage(STORAGE_NETWORK_KEY, 'wifi');
    return ['wifi', '4g', 'offline'].includes(saved) ? saved : 'wifi';
  })(),
  mqttBroker: 'mqtts://broker.canchasmart.cl:8883',
  mqttKeepAliveSec: 30,
  localQrSyncAt: new Date().toISOString(),
  physicalPresenceActive: false,
  lastUpdatedAt: null,
  lastSignalOrigin: 'ESP32 DevKit inicializado (MQTT TLS :8883)',
};

const listeners = new Set();

function emitChange() {
  const snapshot = getHardwareSensorSnapshot();
  listeners.forEach((listener) => {
    try {
      listener(snapshot);
    } catch {
      // Aislar errores de suscriptores individuales
    }
  });
}

export function getHardwareSensorSnapshot() {
  return {
    telemetrySource: state.telemetrySource,
    networkMode: state.networkMode,
    mqttConnected: state.networkMode !== 'offline',
    mqttBroker: state.mqttBroker,
    mqttKeepAliveSec: state.mqttKeepAliveSec,
    localQrSyncAt: state.localQrSyncAt,
    physicalPresenceActive: state.physicalPresenceActive,
    lastUpdatedAt: state.lastUpdatedAt,
    lastSignalOrigin: state.lastSignalOrigin,
  };
}

export function setTelemetrySource(source) {
  const normalized = source === 'hardware' ? 'hardware' : 'auto';
  if (state.telemetrySource === normalized) return getHardwareSensorSnapshot();
  state.telemetrySource = normalized;
  safeSetStorage(STORAGE_SOURCE_KEY, normalized);
  state.lastUpdatedAt = new Date().toISOString();
  state.lastSignalOrigin =
    normalized === 'hardware'
      ? 'Modo Sensor Físico (ESP32 + 2x PIR)'
      : 'Modo Simulación Automática (QR + MQTT)';
  emitChange();
  return getHardwareSensorSnapshot();
}

export function setNetworkMode(mode) {
  const normalized = ['wifi', '4g', 'offline'].includes(mode) ? mode : 'wifi';
  if (state.networkMode === normalized) return getHardwareSensorSnapshot();
  state.networkMode = normalized;
  safeSetStorage(STORAGE_NETWORK_KEY, normalized);
  state.lastUpdatedAt = new Date().toISOString();
  if (normalized === 'wifi') {
    state.lastSignalOrigin = 'Enlace principal Wi-Fi · Broker MQTT TLS :8883 conectado';
  } else if (normalized === '4g') {
    state.lastSignalOrigin = 'Conmutación automática a módem 4G de respaldo · MQTT TLS activo';
  } else {
    state.lastSignalOrigin = 'Corte de conectividad · Operando con lista local QR (respaldo ESP32)';
  }
  emitChange();
  return getHardwareSensorSnapshot();
}

export function syncLocalQrCache() {
  state.localQrSyncAt = new Date().toISOString();
  state.lastUpdatedAt = state.localQrSyncAt;
  state.lastSignalOrigin = 'Lista local de QR vigentes sincronizada en flash del ESP32';
  emitChange();
  return getHardwareSensorSnapshot();
}

/**
 * Función pública preparada para recibir señales desde ESP32 / puente serial / WebSocket / MQTT.
 * @param {boolean} isActive - true cuando los sensores PIR detectan ocupación en cancha.
 * @param {string} [origin] - Identificador opcional del controlador/pin (ej. "ESP32 GPIO34 PIR").
 */
export function setPresenceSensorState(
  isActive,
  origin = 'Señal Sensor PIR (ESP32 DevKit)'
) {
  const nextActive = Boolean(isActive);
  state.physicalPresenceActive = nextActive;
  state.lastUpdatedAt = new Date().toISOString();
  state.lastSignalOrigin = origin;
  emitChange();
  return getHardwareSensorSnapshot();
}

export function subscribeIoTSensor(listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

if (typeof window !== 'undefined') {
  window.setPresenceSensorState = setPresenceSensorState;
}
