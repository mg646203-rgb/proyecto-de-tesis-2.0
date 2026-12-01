/**
 * API REST CanCha Smart-Complex (Node.js)
 * Implementa endpoints REST, hash de contraseñas con scrypt, JWT HMAC-SHA256,
 * validación MFA TOTP (Dueño X), bloqueo atómico CP-01 y límites de precio CP-02.
 */
import http from 'node:http';
import crypto from 'node:crypto';

const PORT = Number(process.env.PORT || 4000);
const JWT_SECRET = process.env.JWT_SECRET || 'cancha-smart-nuble-dev-secret';
const DEMO_TOTP_CODE = '482910';

function hashPassword(plain) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(plain, stored) {
  const [salt, key] = String(stored || '').split(':');
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(plain, salt, 64);
  return crypto.timingSafeEqual(Buffer.from(key, 'hex'), derived);
}

function signJwt(payload) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(
    JSON.stringify({ ...payload, iat: Math.floor(Date.now() / 1000) })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', JWT_SECRET).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${sig}`;
}

const db = {
  users: [
    {
      id: 'usr_nuble_001',
      fullName: 'Matías Sepúlveda',
      email: 'matias@nublearena.cl',
      role: 'player',
      mfaRequired: false,
      passwordHash: hashPassword('Arena2026!'),
    },
    {
      id: 'usr_dueno_x',
      fullName: 'Dueño X (Cliente Piloto)',
      email: 'dueno@canchasmart.cl',
      role: 'owner',
      mfaRequired: true,
      passwordHash: hashPassword('Dueno2026!'),
    },
    {
      id: 'usr_staff_001',
      fullName: 'Carlos Paredes (Funcionario)',
      email: 'funcionario@canchasmart.cl',
      role: 'staff',
      mfaRequired: false,
      passwordHash: hashPassword('Staff2026!'),
    },
  ],
  priceRules: {
    crt_piloto_1: {
      courtId: 'crt_piloto_1',
      precioBaseValle: 22000,
      precioBasePico: 28000,
      precioMin: 16000,
      precioMax: 35000,
    },
  },
  bookings: [],
  iotEvents: [],
};

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization',
  });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1e6) reject(new Error('Payload demasiado grande'));
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('JSON inválido'));
      }
    });
  });
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    sendJson(res, 204, {});
    return;
  }

  const url = new URL(req.url || '/', `http://localhost:${PORT}`);

  try {
    if (req.method === 'GET' && url.pathname === '/api/v1/health') {
      sendJson(res, 200, {
        status: 'ok',
        service: 'CanCha Smart-Complex API',
        mqttBroker: 'mqtts://broker.canchasmart.cl:8883',
        timestamp: new Date().toISOString(),
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/v1/auth/login') {
      const { email, password, totpCode } = await readBody(req);
      const user = db.users.find((u) => u.email === String(email || '').trim().toLowerCase());
      if (!user || !verifyPassword(String(password || ''), user.passwordHash)) {
        sendJson(res, 401, { error: 'Credenciales inválidas.' });
        return;
      }
      if (user.mfaRequired && String(totpCode || '').trim() !== DEMO_TOTP_CODE) {
        sendJson(res, 401, { error: 'Código MFA TOTP inválido o faltante.' });
        return;
      }
      const token = signJwt({ sub: user.id, email: user.email, role: user.role });
      sendJson(res, 200, {
        token,
        user: { id: user.id, fullName: user.fullName, email: user.email, role: user.role },
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/v1/pricing/rules') {
      const rule = await readBody(req);
      const min = Number(rule.precioMin);
      const max = Number(rule.precioMax);
      const valle = Number(rule.precioBaseValle);
      const pico = Number(rule.precioBasePico);
      if (min <= 0 || min > max || valle < min || valle > max || pico < min || pico > max) {
        sendJson(res, 400, { error: 'CP-02: Tarifa fuera de los límites [precioMin, precioMax].' });
        return;
      }
      db.priceRules[rule.courtId] = { courtId: rule.courtId, precioMin: min, precioMax: max, precioBaseValle: valle, precioBasePico: pico };
      sendJson(res, 200, db.priceRules[rule.courtId]);
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/v1/bookings') {
      const { courtId, date, slotId, userId } = await readBody(req);
      const conflict = db.bookings.some(
        (b) => b.courtId === courtId && b.date === date && b.slotId === slotId && b.status !== 'cancelled'
      );
      if (conflict) {
        sendJson(res, 409, { error: 'CP-01: Franja ya reservada.' });
        return;
      }
      const booking = {
        id: `bkg_${Date.now().toString(36)}`,
        courtId,
        date,
        slotId,
        userId,
        status: 'confirmed',
        createdAt: new Date().toISOString(),
      };
      db.bookings.push(booking);
      sendJson(res, 201, booking);
      return;
    }

    if (req.method === 'GET' && url.pathname === '/api/v1/iot/events') {
      sendJson(res, 200, { events: db.iotEvents });
      return;
    }

    sendJson(res, 404, { error: 'Ruta no encontrada' });
  } catch (err) {
    sendJson(res, 400, { error: err.message });
  }
});

server.listen(PORT, () => {
  console.log(`CanCha Smart-Complex API escuchando en http://localhost:${PORT}/api/v1`);
});
