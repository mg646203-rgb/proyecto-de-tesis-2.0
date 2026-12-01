import { sanitizeEmail, sanitizeInput } from '../utils/validators';
import { LEGAL_VERSION } from '../legal/legalDocuments';

/**
 * Capa de servicios para CanCha Smart-Complex (Región de Ñuble, Chile).
 * Implementa el modelo de datos del informe (DUENO, CANCHA, REGLA_PRECIO, FRANJA,
 * USUARIO, RESERVA, PAGO, DISPOSITIVO, EVENTO_ACCESO, INCIDENCIA) sobre almacenamiento local
 * listo para conectarse a Node.js + Express + PostgreSQL + Mosquitto MQTT.
 */

const STORAGE_KEYS = {
  USERS: 'cancha_smart_users_v4',
  SESSION: 'cancha_smart_session_v4',
  BOOKINGS: 'cancha_smart_bookings_v4',
  ACTIVE_BOOKING_ID: 'cancha_smart_active_booking_v4',
  IOT_STATES: 'cancha_smart_iot_states_v4',
  PRICE_RULES: 'cancha_smart_price_rules_v4',
  SLOT_HOLDS: 'cancha_smart_slot_holds_v4',
  PAYMENTS: 'cancha_smart_payments_v4',
  INCIDENTS: 'cancha_smart_incidents_v4',
  ACCESS_EVENTS: 'cancha_smart_access_events_v4',
};

export const API_CONFIG = {
  baseUrl: import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000/api/v1',
  simulatedDelayMs: 240,
  slotHoldMinutes: 15,
};

export const NUBLE_COMUNAS = ['Chillán', 'Chillán Viejo', 'San Carlos', 'Coihueco'];

export const DEFAULT_DEMO_USER_NAME = 'Matías Sepúlveda';

export const DEMO_TOTP_CODE = '482910';

export const ROLE_HOME_ROUTES = {
  player: '/canchas',
  owner: '/panel-dueno',
  staff: '/operacion',
};

export const ROLE_LABELS = {
  player: 'Jugador',
  owner: 'Dueño X',
  staff: 'Funcionario',
};

const SEED_DEMO_USERS = [
  {
    id: 'usr_nuble_001',
    fullName: DEFAULT_DEMO_USER_NAME,
    email: 'matias@nublearena.cl',
    phone: '+56 9 8421 3390',
    passwordHash: 'Arena2026!',
    role: 'player',
    mfaRequired: false,
    region: 'Región de Ñuble',
    acceptedLegalVersion: LEGAL_VERSION,
    acceptedLegalAt: '2026-11-01T10:00:00.000Z',
    createdAt: '2026-11-01T10:00:00.000Z',
  },
  {
    id: 'usr_dueno_x',
    fullName: 'Dueño X (Cliente Piloto)',
    email: 'dueno@canchasmart.cl',
    phone: '+56 42 221 4820',
    passwordHash: 'Dueno2026!',
    role: 'owner',
    mfaRequired: true,
    rut: '14.820.315-K',
    venueId: 'ven_piloto_chillan',
    region: 'Región de Ñuble',
    acceptedLegalVersion: LEGAL_VERSION,
    acceptedLegalAt: '2026-11-01T10:00:00.000Z',
    createdAt: '2026-11-01T10:00:00.000Z',
  },
  {
    id: 'usr_staff_001',
    fullName: 'Carlos Paredes (Funcionario)',
    email: 'funcionario@canchasmart.cl',
    phone: '+56 9 7114 2208',
    passwordHash: 'Staff2026!',
    role: 'staff',
    mfaRequired: false,
    venueId: 'ven_piloto_chillan',
    region: 'Región de Ñuble',
    acceptedLegalVersion: LEGAL_VERSION,
    acceptedLegalAt: '2026-11-01T10:00:00.000Z',
    createdAt: '2026-11-01T10:00:00.000Z',
  },
];

const SEED_VENUES = [
  {
    id: 'ven_piloto_chillan',
    name: 'CanCha Piloto Chillán (Dueño X)',
    isPilot: true,
    comuna: 'Chillán',
    sector: 'Sector Centro-Sur',
    address: 'Av. Argentina 620, Chillán',
    phone: '+56 42 221 4820',
    lat: -36.6114,
    lng: -72.0942,
    amenities: ['Control QR ESP32', 'Iluminación LED Automática', 'Sensores PIR', 'Estacionamiento'],
    courts: [
      {
        id: 'crt_piloto_1',
        name: 'Cancha Piloto 1',
        roofType: 'Techada',
        isCovered: true,
        surface: 'Pasto sintético 50mm',
        pricePerHourClp: 28000,
        valleyPriceClp: 22000,
        peakPriceClp: 28000,
        status: 'Disponible',
        dimensions: '30m x 18m · Baby Fútbol',
        lightingPowerKw: 4.8,
        deviceId: 'ESP32-PILOTO-01',
      },
    ],
  },
  {
    id: 'ven_collin_chillan',
    name: 'Complejo Collín Sur',
    comuna: 'Chillán',
    sector: 'Av. Collín',
    address: 'Av. Collín 745, Chillán',
    phone: '+56 42 221 4820',
    lat: -36.6132,
    lng: -72.1014,
    amenities: ['Estacionamiento privado', 'Camarines', 'Quincho'],
    courts: [
      {
        id: 'crt_collin_1',
        name: 'Cancha 1',
        roofType: 'Techada',
        isCovered: true,
        surface: 'Pasto sintético 50mm',
        pricePerHourClp: 30000,
        valleyPriceClp: 24000,
        peakPriceClp: 30000,
        status: 'Disponible',
        dimensions: '30m x 18m · 5v5 / 6v6',
        lightingPowerKw: 4.8,
        deviceId: 'ESP32-COLLIN-01',
      },
      {
        id: 'crt_collin_2',
        name: 'Cancha 2',
        roofType: 'Descubierta',
        isCovered: false,
        surface: 'Pasto sintético 45mm',
        pricePerHourClp: 24000,
        valleyPriceClp: 19000,
        peakPriceClp: 24000,
        status: 'Disponible',
        dimensions: '28m x 16m · 5v5',
        lightingPowerKw: 4.4,
        deviceId: 'ESP32-COLLIN-02',
      },
    ],
  },
  {
    id: 'ven_quilamapu_chillan',
    name: 'Quilamapu Fútbol',
    comuna: 'Chillán',
    sector: 'Sector Quilamapu',
    address: 'Av. Paul Harris 1280, Quilamapu, Chillán',
    phone: '+56 42 227 9140',
    lat: -36.5887,
    lng: -72.0835,
    amenities: ['Estacionamiento privado', 'Camarines', 'Café deportivo'],
    courts: [
      {
        id: 'crt_quila_1',
        name: 'Cancha 1',
        roofType: 'Techada',
        isCovered: true,
        surface: 'Pasto sintético 50mm',
        pricePerHourClp: 32000,
        valleyPriceClp: 25000,
        peakPriceClp: 32000,
        status: 'En uso',
        dimensions: '32m x 18m · 6v6',
        lightingPowerKw: 5.2,
        deviceId: 'ESP32-QUILA-01',
      },
      {
        id: 'crt_quila_2',
        name: 'Cancha 2',
        roofType: 'Techada',
        isCovered: true,
        surface: 'Pasto sintético 50mm',
        pricePerHourClp: 30000,
        valleyPriceClp: 23000,
        peakPriceClp: 30000,
        status: 'Disponible',
        dimensions: '28m x 16m · 5v5',
        lightingPowerKw: 4.8,
        deviceId: 'ESP32-QUILA-02',
      },
    ],
  },
  {
    id: 'ven_ohiggins_cv',
    name: 'Complejo O’Higgins Sur',
    comuna: 'Chillán Viejo',
    sector: 'Av. Bernardo O’Higgins',
    address: "Av. Bernardo O'Higgins 2450, Chillán Viejo",
    phone: '+56 42 226 3315',
    lat: -36.6258,
    lng: -72.1312,
    amenities: ['Estacionamiento cerrado', 'Camarines con agua caliente', 'Bebidas'],
    courts: [
      {
        id: 'crt_cv_1',
        name: 'Cancha 1',
        roofType: 'Techada',
        isCovered: true,
        surface: 'Pasto sintético 50mm',
        pricePerHourClp: 27000,
        valleyPriceClp: 21000,
        peakPriceClp: 27000,
        status: 'Disponible',
        dimensions: '28m x 16m · 5v5',
        lightingPowerKw: 4.6,
        deviceId: 'ESP32-CV-01',
      },
      {
        id: 'crt_cv_2',
        name: 'Cancha 2',
        roofType: 'Descubierta',
        isCovered: false,
        surface: 'Pasto sintético 45mm',
        pricePerHourClp: 22000,
        valleyPriceClp: 18000,
        peakPriceClp: 22000,
        status: 'Disponible',
        dimensions: '28m x 16m · 5v5',
        lightingPowerKw: 4.2,
        deviceId: 'ESP32-CV-02',
      },
    ],
  },
  {
    id: 'ven_sancarlos',
    name: 'San Carlos Arena',
    comuna: 'San Carlos',
    sector: 'Centro Norte',
    address: 'Av. Vicuña Mackenna 680, San Carlos',
    phone: '+56 42 241 7290',
    lat: -36.4248,
    lng: -71.9585,
    amenities: ['Graderías cubiertas', 'Camarines', 'Estacionamiento'],
    courts: [
      {
        id: 'crt_sc_1',
        name: 'Cancha 1',
        roofType: 'Techada',
        isCovered: true,
        surface: 'Pasto sintético 50mm',
        pricePerHourClp: 26000,
        valleyPriceClp: 20000,
        peakPriceClp: 26000,
        status: 'Disponible',
        dimensions: '30m x 17m · 5v5',
        lightingPowerKw: 4.6,
        deviceId: 'ESP32-SC-01',
      },
    ],
  },
  {
    id: 'ven_coihueco',
    name: 'Club Cordillera Coihueco',
    comuna: 'Coihueco',
    sector: 'Camino a Coihueco',
    address: 'Camino a Coihueco Km 18, Acceso Poniente, Coihueco',
    phone: '+56 42 247 1850',
    lat: -36.6285,
    lng: -71.8336,
    amenities: ['Estacionamiento amplio', 'Quincho', 'Camarines'],
    courts: [
      {
        id: 'crt_coi_1',
        name: 'Cancha 1',
        roofType: 'Techada',
        isCovered: true,
        surface: 'Pasto sintético 50mm',
        pricePerHourClp: 25000,
        valleyPriceClp: 19500,
        peakPriceClp: 25000,
        status: 'Disponible',
        dimensions: '30m x 18m · 5v5 / 6v6',
        lightingPowerKw: 4.8,
        deviceId: 'ESP32-COI-01',
      },
    ],
  },
];

// 15 bloques horarios diarios de 08:00 a 23:00 (según entrevista Dueño X: 10h valle + 5h pico)
export const TIME_SLOTS = Array.from({ length: 15 }, (_, index) => {
  const startHour = 8 + index;
  const endHour = startHour + 1;
  const pad = (n) => String(n).padStart(2, '0');
  const bandType = startHour >= 18 ? 'pico' : 'valle';
  return {
    id: `${pad(startHour)}:00`,
    start: `${pad(startHour)}:00`,
    end: `${pad(endHour)}:00`,
    label: `${pad(startHour)}:00 - ${pad(endHour)}:00`,
    durationMinutes: 60,
    bandType,
  };
});

const DEFAULT_PRICE_RULE = {
  id: 'regla_piloto_01',
  courtId: 'crt_piloto_1',
  precioBaseValle: 22000,
  precioBasePico: 28000,
  precioMin: 16000,
  precioMax: 35000,
  descuentoVallePct: 0,
  cancelacionSinCostoHoras: 12,
  vigenteDesde: '2026-11-01',
  updatedAt: '2026-11-01T10:00:00.000Z',
};

const SEED_INCIDENTS = [
  {
    id: 'inc_001',
    venueId: 'ven_piloto_chillan',
    courtId: 'crt_piloto_1',
    severity: 'Media',
    title: 'Latencia intermitente en enlace Wi-Fi del predio',
    description:
      'Se observó pérdida temporal de paquetes hacia Mosquitto :8883; módem 4G de respaldo asumió sin caída de acceso.',
    reportedBy: 'Carlos Paredes (Funcionario)',
    status: 'Resuelta',
    slaResponse: '1 día hábil',
    slaResolution: '3 días hábiles',
    createdAt: '2026-11-24T19:15:00.000Z',
  },
  {
    id: 'inc_002',
    venueId: 'ven_piloto_chillan',
    courtId: 'crt_piloto_1',
    severity: 'Baja',
    title: 'Limpieza preventiva de lente lector QR serial',
    description:
      'Polvo en cristal del lector en gabinete IP65; lectura normal tras mantención preventiva.',
    reportedBy: 'Carlos Paredes (Funcionario)',
    status: 'Abierta',
    slaResponse: '3 días hábiles',
    slaResolution: 'Próximo sprint',
    createdAt: '2026-11-26T10:30:00.000Z',
  },
];

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function readJsonStore(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function writeJsonStore(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

function readUsersStore() {
  const stored = readJsonStore(STORAGE_KEYS.USERS, null);
  if (!Array.isArray(stored) || stored.length === 0) {
    writeJsonStore(STORAGE_KEYS.USERS, SEED_DEMO_USERS);
    return [...SEED_DEMO_USERS];
  }
  // Asegurar que las cuentas semilla (Dueño X y Funcionario) siempre existan aunque hubiera datos previos
  const merged = [...stored];
  let changed = false;
  SEED_DEMO_USERS.forEach((seed) => {
    if (!merged.some((u) => u.email === seed.email)) {
      merged.push(seed);
      changed = true;
    }
  });
  if (changed) writeJsonStore(STORAGE_KEYS.USERS, merged);
  return merged;
}

function createMockJwt(user) {
  const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = btoa(
    JSON.stringify({
      sub: user.id,
      email: user.email,
      role: user.role,
      region: 'Región de Ñuble',
      iat: Math.floor(Date.now() / 1000),
    })
  );
  return `${header}.${payload}.sig_${Math.random().toString(36).slice(2, 10)}`;
}

function toPublicUser(user) {
  const { passwordHash: _omitted, ...safeUser } = user;
  return safeUser;
}

export function formatClp(amount) {
  return new Intl.NumberFormat('es-CL', {
    style: 'currency',
    currency: 'CLP',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatNowTime() {
  return new Date().toLocaleTimeString('es-CL', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

export function getTodayIsoDate() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const pricingApi = {
  getAllRules() {
    const stored = readJsonStore(STORAGE_KEYS.PRICE_RULES, null);
    if (stored && typeof stored === 'object') {
      return stored;
    }
    const seed = { [DEFAULT_PRICE_RULE.courtId]: DEFAULT_PRICE_RULE };
    writeJsonStore(STORAGE_KEYS.PRICE_RULES, seed);
    return seed;
  },

  getRuleForCourt(court) {
    if (!court) return DEFAULT_PRICE_RULE;
    const all = this.getAllRules();
    if (all[court.id]) return all[court.id];
    return {
      id: `regla_${court.id}`,
      courtId: court.id,
      precioBaseValle: court.valleyPriceClp ?? Math.round(court.pricePerHourClp * 0.8),
      precioBasePico: court.peakPriceClp ?? court.pricePerHourClp,
      precioMin: Math.round((court.valleyPriceClp ?? court.pricePerHourClp) * 0.7),
      precioMax: Math.round((court.peakPriceClp ?? court.pricePerHourClp) * 1.25),
      descuentoVallePct: 0,
      cancelacionSinCostoHoras: 12,
      vigenteDesde: '2026-11-01',
      updatedAt: new Date().toISOString(),
    };
  },

  validateAndSaveRule(ruleInput) {
    const precioMin = Number(ruleInput.precioMin);
    const precioMax = Number(ruleInput.precioMax);
    const precioBaseValle = Number(ruleInput.precioBaseValle);
    const precioBasePico = Number(ruleInput.precioBasePico);
    const descuentoVallePct = Number(ruleInput.descuentoVallePct ?? 0);
    const cancelacionSinCostoHoras = Number(ruleInput.cancelacionSinCostoHoras ?? 12);

    if (
      !Number.isFinite(precioMin) ||
      !Number.isFinite(precioMax) ||
      !Number.isFinite(precioBaseValle) ||
      !Number.isFinite(precioBasePico)
    ) {
      throw new Error('Todos los montos de tarifa deben ser valores numéricos válidos.');
    }

    if (precioMin <= 0) {
      throw new Error('El precio mínimo debe ser mayor a $0 CLP.');
    }
    if (precioMin > precioMax) {
      throw new Error('El precio mínimo no puede superar al precio máximo permitido.');
    }
    if (precioBaseValle < precioMin || precioBaseValle > precioMax) {
      throw new Error(
        `CP-02: Precio base valle (${formatClp(precioBaseValle)}) fuera de los límites [${formatClp(precioMin)} – ${formatClp(precioMax)}].`
      );
    }
    if (precioBasePico < precioMin || precioBasePico > precioMax) {
      throw new Error(
        `CP-02: Precio base pico (${formatClp(precioBasePico)}) fuera de los límites [${formatClp(precioMin)} – ${formatClp(precioMax)}].`
      );
    }
    if (descuentoVallePct < 0 || descuentoVallePct > 60) {
      throw new Error('La rebaja en horario valle debe estar entre 0% y 60%.');
    }

    const effectiveValley = Math.round(precioBaseValle * (1 - descuentoVallePct / 100));
    if (effectiveValley < precioMin) {
      throw new Error(
        `CP-02: Con ${descuentoVallePct}% de rebaja, la tarifa valle (${formatClp(effectiveValley)}) cae bajo el mínimo definido (${formatClp(precioMin)}).`
      );
    }

    const nextRule = {
      id: ruleInput.id || `regla_${ruleInput.courtId}`,
      courtId: ruleInput.courtId,
      precioBaseValle,
      precioBasePico,
      precioMin,
      precioMax,
      descuentoVallePct,
      cancelacionSinCostoHoras,
      vigenteDesde: ruleInput.vigenteDesde || getTodayIsoDate(),
      updatedAt: new Date().toISOString(),
    };

    const all = this.getAllRules();
    all[nextRule.courtId] = nextRule;
    writeJsonStore(STORAGE_KEYS.PRICE_RULES, all);
    return nextRule;
  },

  calculateSlotPrice(court, slot, date) {
    const rule = this.getRuleForCourt(court);
    const isPeak = slot.bandType === 'pico';
    const rawBase = isPeak ? rule.precioBasePico : rule.precioBaseValle;

    // Ajuste dinámico según demanda del día y rebaja valle configurada
    let adjusted = rawBase;
    if (!isPeak && rule.descuentoVallePct > 0) {
      adjusted = Math.round(rawBase * (1 - rule.descuentoVallePct / 100));
    }

    // Factor de fin de semana leve (+5% en pico viernes/sábado, siempre acotado a [min, max])
    if (date && isPeak) {
      const [y, m, d] = date.split('-').map(Number);
      const dayOfWeek = new Date(y, m - 1, d).getDay();
      if (dayOfWeek === 5 || dayOfWeek === 6) {
        adjusted = Math.round(adjusted * 1.05);
      }
    }

    const finalClp = Math.min(rule.precioMax, Math.max(rule.precioMin, adjusted));
    return {
      priceClp: finalClp,
      baseClp: rawBase,
      bandType: slot.bandType,
      isDiscounted: !isPeak && finalClp < rawBase,
      minClp: rule.precioMin,
      maxClp: rule.precioMax,
    };
  },
};

export const authApi = {
  async login({ email, password, totpCode }) {
    await wait(API_CONFIG.simulatedDelayMs);

    const cleanEmail = sanitizeEmail(email);
    const users = readUsersStore();
    const found = users.find((u) => u.email === cleanEmail);

    if (!found || found.passwordHash !== password) {
      const error = new Error('Credenciales inválidas. Revisa tu correo y contraseña.');
      error.code = 'INVALID_CREDENTIALS';
      throw error;
    }

    if (found.mfaRequired) {
      const cleanTotp = String(totpCode || '').trim();
      if (!cleanTotp) {
        const mfaErr = new Error('Se requiere código MFA TOTP de 6 dígitos para el panel del Dueño X.');
        mfaErr.code = 'MFA_REQUIRED';
        throw mfaErr;
      }
      if (cleanTotp !== DEMO_TOTP_CODE) {
        const mfaInvalid = new Error('Código TOTP inválido. Verifica tu aplicación autenticadora.');
        mfaInvalid.code = 'INVALID_MFA';
        throw mfaInvalid;
      }
    }

    const token = createMockJwt(found);
    const session = {
      token,
      user: toPublicUser(found),
      expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 12).toISOString(),
    };

    writeJsonStore(STORAGE_KEYS.SESSION, session);
    return session;
  },

  async register({ fullName, email, phone, password, acceptedLegal }) {
    await wait(API_CONFIG.simulatedDelayMs);

    if (!acceptedLegal) {
      const error = new Error('Debes aceptar el reglamento del recinto y la política de privacidad.');
      error.code = 'LEGAL_CONSENT_REQUIRED';
      throw error;
    }

    const cleanEmail = sanitizeEmail(email);
    const cleanName = sanitizeInput(fullName);
    const cleanPhone = sanitizeInput(phone);

    if (!cleanName) {
      const error = new Error('Debes ingresar tu nombre completo.');
      error.code = 'NAME_REQUIRED';
      throw error;
    }

    const users = readUsersStore();
    const exists = users.some((u) => u.email === cleanEmail);

    if (exists) {
      const error = new Error('Ya existe una cuenta registrada con este correo.');
      error.code = 'EMAIL_ALREADY_EXISTS';
      throw error;
    }

    const now = new Date().toISOString();
    const newUser = {
      id: `usr_${Date.now().toString(36)}`,
      fullName: cleanName,
      email: cleanEmail,
      phone: cleanPhone,
      passwordHash: password,
      role: 'player',
      mfaRequired: false,
      region: 'Región de Ñuble',
      acceptedLegalVersion: LEGAL_VERSION,
      acceptedLegalAt: now,
      createdAt: now,
    };

    writeJsonStore(STORAGE_KEYS.USERS, [...users, newUser]);

    const token = createMockJwt(newUser);
    const session = {
      token,
      user: toPublicUser(newUser),
      expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 12).toISOString(),
    };

    writeJsonStore(STORAGE_KEYS.SESSION, session);
    return session;
  },

  async getCurrentSession() {
    await wait(60);
    const session = readJsonStore(STORAGE_KEYS.SESSION, null);
    if (!session?.token || !session?.user) return null;
    if (session.expiresAt && new Date(session.expiresAt).getTime() < Date.now()) {
      localStorage.removeItem(STORAGE_KEYS.SESSION);
      return null;
    }
    return session;
  },

  async logout() {
    await wait(80);
    localStorage.removeItem(STORAGE_KEYS.SESSION);
    return { ok: true };
  },
};

export const venuesApi = {
  getVenuesSync() {
    return SEED_VENUES;
  },

  getFlattenedCourtsSync() {
    return SEED_VENUES.flatMap((venue) =>
      venue.courts.map((court) => {
        const rule = pricingApi.getRuleForCourt(court);
        return {
          ...court,
          valleyPriceClp: rule.precioBaseValle,
          peakPriceClp: rule.precioBasePico,
          venueId: venue.id,
          venueName: venue.name,
          isPilot: Boolean(venue.isPilot),
          comuna: venue.comuna,
          sector: venue.sector,
          address: venue.address,
          phone: venue.phone,
          lat: venue.lat,
          lng: venue.lng,
          amenities: venue.amenities,
        };
      })
    );
  },

  getLiveChillanSnapshot() {
    const today = getTodayIsoDate();
    return SEED_VENUES.filter((v) => v.comuna === 'Chillán' || v.comuna === 'Chillán Viejo')
      .slice(0, 4)
      .map((venue) => {
        const primaryCourt = venue.courts[0];
        const rule = pricingApi.getRuleForCourt(primaryCourt);
        const occupiedCount = this.getOccupiedCountForToday(primaryCourt.id, today);
        const freeCount = TIME_SLOTS.length - occupiedCount;
        return {
          venueId: venue.id,
          name: venue.name,
          comuna: venue.comuna,
          courtLabel: `${primaryCourt.name} · ${primaryCourt.roofType}`,
          freeSlots: freeCount,
          nextSlot: TIME_SLOTS.find(
            (s) => !bookingsApi.getOccupiedSlots(primaryCourt.id, today).includes(s.id)
          )?.label,
          priceClp: rule.precioBaseValle,
          peakPriceClp: rule.precioBasePico,
        };
      });
  },

  getOccupiedCountForToday(courtId, date) {
    return bookingsApi.getOccupiedSlots(courtId, date).length;
  },
};

function getBaselineOccupiedSlots(courtId, date) {
  const seed = `${courtId}_${date}`
    .split('')
    .reduce((acc, ch) => acc + ch.charCodeAt(0), 0);

  const occupied = new Set();
  TIME_SLOTS.forEach((slot, idx) => {
    const isPeak = slot.bandType === 'pico';
    if ((seed + idx * 7) % (isPeak ? 2 : 5) === 0) {
      occupied.add(slot.id);
    }
  });
  return occupied;
}

function getActiveHolds() {
  const holds = readJsonStore(STORAGE_KEYS.SLOT_HOLDS, []);
  if (!Array.isArray(holds)) return [];
  const now = Date.now();
  const valid = holds.filter((h) => new Date(h.expiresAt).getTime() > now);
  if (valid.length !== holds.length) {
    writeJsonStore(STORAGE_KEYS.SLOT_HOLDS, valid);
  }
  return valid;
}

export const bookingsApi = {
  getStoredBookings() {
    const data = readJsonStore(STORAGE_KEYS.BOOKINGS, []);
    return Array.isArray(data) ? data : [];
  },

  getStoredPayments() {
    const data = readJsonStore(STORAGE_KEYS.PAYMENTS, []);
    return Array.isArray(data) ? data : [];
  },

  getActiveBookingId() {
    return readJsonStore(STORAGE_KEYS.ACTIVE_BOOKING_ID, null);
  },

  setActiveBookingId(bookingId) {
    writeJsonStore(STORAGE_KEYS.ACTIVE_BOOKING_ID, bookingId);
  },

  getOccupiedSlots(courtId, date) {
    const occupied = getBaselineOccupiedSlots(courtId, date);
    const stored = this.getStoredBookings();
    stored.forEach((booking) => {
      if (booking.courtId === courtId && booking.date === date && booking.status !== 'cancelled') {
        occupied.add(booking.slotId);
      }
    });
    const holds = getActiveHolds();
    holds.forEach((hold) => {
      if (hold.courtId === courtId && hold.date === date) {
        occupied.add(hold.slotId);
      }
    });
    return Array.from(occupied);
  },

  // BPMN Proceso 1: Bloqueo temporal de 15 minutos previo al pago en pasarela
  holdSlot({ user, venue, court, date, slot }) {
    const occupied = this.getOccupiedSlots(court.id, date);
    if (occupied.includes(slot.id)) {
      throw new Error(
        'CP-01: Este horario ya está reservado o bloqueado por otro jugador. Elige otro bloque.'
      );
    }

    const pricing = pricingApi.calculateSlotPrice(court, slot, date);
    const expiresAt = new Date(Date.now() + API_CONFIG.slotHoldMinutes * 60 * 1000).toISOString();

    const hold = {
      id: `hold_${Date.now().toString(36)}`,
      userId: user.id,
      venueId: venue.id,
      courtId: court.id,
      date,
      slotId: slot.id,
      slotLabel: slot.label,
      bandType: pricing.bandType,
      totalClp: pricing.priceClp,
      expiresAt,
      createdAt: new Date().toISOString(),
    };

    const existingHolds = getActiveHolds().filter((h) => h.userId !== user.id);
    writeJsonStore(STORAGE_KEYS.SLOT_HOLDS, [hold, ...existingHolds]);
    return hold;
  },

  releaseHold(holdId) {
    const remaining = getActiveHolds().filter((h) => h.id !== holdId);
    writeJsonStore(STORAGE_KEYS.SLOT_HOLDS, remaining);
  },

  // BPMN Proceso 1: Procesar webhook de pasarela (Webpay Plus / Mercado Pago)
  processPaymentAndConfirm({ hold, user, venue, court, date, slot, gateway, outcome }) {
    if (outcome === 'rejected') {
      this.releaseHold(hold.id);
      const paymentFail = {
        id: `pag_${Date.now().toString(36)}`,
        reservaId: null,
        monto: hold.totalClp,
        estado: 'rechazado',
        pasarela: gateway,
        refPasarela: `REJ-${Math.random().toString(36).substring(2, 8).toUpperCase()}`,
        createdAt: new Date().toISOString(),
      };
      const prevPayments = this.getStoredPayments();
      writeJsonStore(STORAGE_KEYS.PAYMENTS, [paymentFail, ...prevPayments]);
      throw new Error(
        `Pago rechazado por ${gateway}. El bloqueo temporal de 15 min fue liberado.`
      );
    }

    // Verificar atomicidad (CP-01) excluyendo el propio hold
    const baseline = getBaselineOccupiedSlots(court.id, date);
    const confirmedOthers = this.getStoredBookings().some(
      (b) => b.courtId === court.id && b.date === date && b.status !== 'cancelled' && b.slotId === slot.id
    );
    if (baseline.has(slot.id) || confirmedOthers) {
      this.releaseHold(hold.id);
      throw new Error('CP-01: Conflicto de concurrencia detectado. Solo una reserva puede confirmarse.');
    }

    const randomSuffix = Math.random().toString(36).substring(2, 6).toUpperCase();
    const bookingCode = `CS-${date.replaceAll('-', '').slice(2)}-${randomSuffix}`;

    const booking = {
      id: `bkg_${Date.now().toString(36)}`,
      bookingCode,
      userId: user.id,
      userName: user.fullName,
      userEmail: user.email,
      venueId: venue.id,
      venueName: venue.name,
      courtId: court.id,
      courtName: court.name,
      comuna: venue.comuna,
      address: venue.address,
      phone: venue.phone,
      lat: venue.lat,
      lng: venue.lng,
      surface: court.surface,
      roofType: court.roofType,
      lightingPowerKw: court.lightingPowerKw,
      deviceId: court.deviceId || 'ESP32-PILOTO-01',
      date,
      slotId: slot.id,
      slotLabel: slot.label,
      bandType: hold.bandType,
      durationMinutes: slot.durationMinutes,
      totalClp: hold.totalClp,
      gateway,
      paymentRef: `TRX-${Math.random().toString(36).substring(2, 9).toUpperCase()}`,
      status: 'confirmed',
      createdAt: new Date().toISOString(),
    };

    const payment = {
      id: `pag_${Date.now().toString(36)}`,
      reservaId: booking.id,
      bookingCode,
      monto: hold.totalClp,
      estado: 'aprobado',
      pasarela: gateway,
      refPasarela: booking.paymentRef,
      createdAt: booking.createdAt,
    };

    const existing = this.getStoredBookings();
    writeJsonStore(STORAGE_KEYS.BOOKINGS, [booking, ...existing]);
    writeJsonStore(STORAGE_KEYS.PAYMENTS, [payment, ...this.getStoredPayments()]);
    this.releaseHold(hold.id);
    this.setActiveBookingId(booking.id);

    return { booking, payment };
  },

  createBooking({ user, venue, court, date, slot, gateway = 'Webpay Plus' }) {
    const hold = this.holdSlot({ user, venue, court, date, slot });
    const { booking } = this.processPaymentAndConfirm({
      hold,
      user,
      venue,
      court,
      date,
      slot,
      gateway,
      outcome: 'approved',
    });
    return booking;
  },

  // UC04 / HU-04: Cancelar reserva según reglas del dueño
  cancelBooking(bookingId, userId) {
    const existing = this.getStoredBookings();
    const target = existing.find((b) => b.id === bookingId);
    if (!target) {
      throw new Error('No se encontró la reserva solicitada.');
    }
    if (userId && target.userId !== userId) {
      throw new Error('CP-06: No tienes permisos para cancelar la reserva de otro cliente.');
    }
    if (target.status === 'cancelled') {
      throw new Error('Esta reserva ya se encuentra cancelada.');
    }

    const updated = existing.map((b) =>
      b.id === bookingId
        ? { ...b, status: 'cancelled', cancelledAt: new Date().toISOString() }
        : b
    );
    writeJsonStore(STORAGE_KEYS.BOOKINGS, updated);
    return updated.find((b) => b.id === bookingId);
  },

  // Lista local de códigos QR vigentes para respaldo del ESP32 (actualizada cada 15 min)
  getLocalQrAllowlist() {
    const today = getTodayIsoDate();
    const stored = this.getStoredBookings().filter(
      (b) => b.status === 'confirmed' && b.date >= today
    );
    return stored.map((b) => ({
      bookingCode: b.bookingCode,
      venueName: b.venueName,
      courtName: b.courtName,
      userName: b.userName,
      date: b.date,
      slotLabel: b.slotLabel,
      deviceId: b.deviceId || 'ESP32-PILOTO-01',
    }));
  },
};

export const qrAccessApi = {
  generateRotatingToken(bookingCode) {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let randomPart = '';
    for (let i = 0; i < 6; i += 1) {
      randomPart += chars[Math.floor(Math.random() * chars.length)];
    }
    return `CS-${bookingCode.slice(-4)}-${randomPart}`;
  },
};

export const incidentsApi = {
  getAll() {
    const stored = readJsonStore(STORAGE_KEYS.INCIDENTS, null);
    if (Array.isArray(stored) && stored.length > 0) return stored;
    writeJsonStore(STORAGE_KEYS.INCIDENTS, SEED_INCIDENTS);
    return [...SEED_INCIDENTS];
  },

  create({ venueId = 'ven_piloto_chillan', courtId = 'crt_piloto_1', severity, title, description, reportedBy }) {
    const cleanTitle = sanitizeInput(title);
    const cleanDesc = sanitizeInput(description);
    if (!cleanTitle || !cleanDesc) {
      throw new Error('Debes indicar título y detalle de la incidencia.');
    }

    const slaMap = {
      Crítica: { resp: '30 minutos', res: '4 horas' },
      Alta: { resp: '2 horas', res: '8 horas' },
      Media: { resp: '1 día hábil', res: '3 días hábiles' },
      Baja: { resp: '3 días hábiles', res: 'Próximo sprint' },
    };
    const sla = slaMap[severity] || slaMap.Media;

    const item = {
      id: `inc_${Date.now().toString(36)}`,
      venueId,
      courtId,
      severity,
      title: cleanTitle,
      description: cleanDesc,
      reportedBy: reportedBy || 'Funcionario',
      status: 'Abierta',
      slaResponse: sla.resp,
      slaResolution: sla.res,
      createdAt: new Date().toISOString(),
    };

    const next = [item, ...this.getAll()];
    writeJsonStore(STORAGE_KEYS.INCIDENTS, next);
    return item;
  },

  resolve(incidentId) {
    const next = this.getAll().map((inc) =>
      inc.id === incidentId
        ? { ...inc, status: 'Resuelta', resolvedAt: new Date().toISOString() }
        : inc
    );
    writeJsonStore(STORAGE_KEYS.INCIDENTS, next);
    return next;
  },
};

export const analyticsApi = {
  // Genera matriz de mapa de calor 7 días x 15 franjas (08:00-23:00) y KPIs SMART (Tabla 10)
  getOwnerDashboardMetrics(bookings = [], rule = DEFAULT_PRICE_RULE) {
    const days = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
    const confirmedUserBookings = bookings.filter((b) => b.status === 'confirmed');

    let peakSlotsTotal = 0;
    let peakSlotsOccupied = 0;
    let valleySlotsTotal = 0;
    let valleySlotsOccupied = 0;

    const heatmap = TIME_SLOTS.map((slot, sIdx) => {
      const isPeak = slot.bandType === 'pico';
      const cells = days.map((day, dIdx) => {
        const basePct = isPeak
          ? 76 + ((sIdx * 7 + dIdx * 11) % 23)
          : 22 + ((sIdx * 5 + dIdx * 9) % 32);
        const boostedPct = Math.min(100, basePct + confirmedUserBookings.length * 2);

        if (isPeak) {
          peakSlotsTotal += 1;
          peakSlotsOccupied += boostedPct / 100;
        } else {
          valleySlotsTotal += 1;
          valleySlotsOccupied += boostedPct / 100;
        }
        return { day, occupancyPct: boostedPct };
      });
      return {
        slotId: slot.id,
        label: slot.label,
        bandType: slot.bandType,
        cells,
      };
    });

    const peakOccPct = Math.round((peakSlotsOccupied / peakSlotsTotal) * 100);
    const valleyOccPct = Math.round((valleySlotsOccupied / valleySlotsTotal) * 100);

    // Datos base del informe (Anexo A): 350 reservas/mes, ingreso bruto $94.270.000/año
    const monthlyReservations = 350 + confirmedUserBookings.length;
    const onlinePct = Math.min(
      98,
      Math.round((285 + confirmedUserBookings.length) / monthlyReservations * 100)
    );
    const avgPrice = Math.round(
      (rule.precioBaseValle * 0.6 + rule.precioBasePico * 0.4) *
        (1 - (rule.descuentoVallePct || 0) / 250)
    );
    const monthlyGrossClp = monthlyReservations * avgPrice;
    const availableHoursMonth = 15 * 30;
    const revPerAvailHour = Math.round(monthlyGrossClp / availableHoursMonth);
    const baselineRevPerHour = Math.round((94270000 / 12) / availableHoursMonth);
    const revDeltaPct = Number(
      (((revPerAvailHour - baselineRevPerHour) / baselineRevPerHour) * 100).toFixed(1)
    );

    const predictionErrorPct = 9.4;

    return {
      heatmap,
      days,
      kpis: [
        {
          id: 'K1',
          name: 'Ocupación en horario pico',
          value: `${peakOccPct}%`,
          target: '≥ 85%',
          met: peakOccPct >= 85,
          detail: '5 h diarias (18:00–23:00)',
        },
        {
          id: 'K2',
          name: 'Ocupación en horario valle',
          value: `${valleyOccPct}%`,
          target: '≥ 40%',
          met: valleyOccPct >= 40,
          detail: '10 h diarias (08:00–18:00) · Base 30%',
        },
        {
          id: 'K3',
          name: 'Ingreso por hora disponible',
          value: formatClp(revPerAvailHour),
          target: '+10% sobre base',
          met: revDeltaPct >= 10,
          detail: `Variación vs línea base: ${revDeltaPct >= 0 ? '+' : ''}${revDeltaPct}%`,
        },
        {
          id: 'K4',
          name: 'Reservas en línea',
          value: `${onlinePct}%`,
          target: '≥ 80%',
          met: onlinePct >= 80,
          detail: `${monthlyReservations} reservas/mes estimadas`,
        },
        {
          id: 'K5',
          name: 'Disponibilidad plataforma (SLA-1)',
          value: '99,94%',
          target: '≥ 99,9%',
          met: true,
          detail: 'Ventana 24/7 en VM Cloud',
        },
        {
          id: 'K6',
          name: 'Error de predicción ocupación',
          value: `${predictionErrorPct}%`,
          target: '≤ 15%',
          met: predictionErrorPct <= 15,
          detail: predictionErrorPct > 15 ? 'Requiere recalibrar motor' : 'Dentro de rango BPMN',
        },
      ],
      economics: {
        monthlyReservations,
        monthlyGrossClp,
        annualGrossClp: monthlyGrossClp * 12,
        annualCostsClp: 46270000,
        ownerPlanAnnualFeeClp: 2400000 + Math.round(monthlyGrossClp * 12 * 0.1),
        startupPlanAnnualFeeClp: 1428000 + monthlyReservations * 12 * 300,
      },
    };
  },
};

export const iotSensorsApi = {
  getAllStates() {
    const states = readJsonStore(STORAGE_KEYS.IOT_STATES, {});
    return states && typeof states === 'object' ? states : {};
  },

  getDefaultState(booking) {
    return {
      bookingId: booking.id,
      accessStatus: 'locked',
      lighting: {
        on: false,
        intensity: 0,
        powerKw: 0,
        maxPowerKw: booking.lightingPowerKw || 4.8,
      },
      thermalSensor: {
        presenceDetected: false,
        playerCount: 0,
        ambientTempC: 15.2,
        turfTempC: 16.4,
        statusLabel: 'Sin presencia PIR',
      },
      eventLog: [
        {
          id: `evt_init_${booking.id}`,
          time: formatNowTime(),
          tag: 'QR',
          message: `Pase ${booking.bookingCode} emitido para ${booking.venueName} · ${booking.courtName}.`,
          tone: 'info',
        },
      ],
    };
  },

  saveState(bookingId, state) {
    const all = this.getAllStates();
    all[bookingId] = state;
    writeJsonStore(STORAGE_KEYS.IOT_STATES, all);
    return state;
  },
};
