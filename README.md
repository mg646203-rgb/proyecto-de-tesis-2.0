# proyecto-de-tesis-2.0
TESIS.2.0

## CanCha Smart-Complex — Plataforma SaaS PWA + IoT

Solución tecnológica del Informe de Desarrollo del Proyecto (ES2) — INACAP Sede Chillán:

- **Frontend PWA (`src/`, `public/`):** React 19 + Vite, roles RBAC (`player`, `owner`, `staff`), MFA TOTP, bloqueo temporal de 15 min, tarificación dinámica, simulador offline, mapa de calor, evaluación económica (Anexo A y B), alta de canchas (HU-11), suite de pruebas (CP-01 a CP-11) y consola IoT ESP32.
- **API REST (`backend/server.js`):** Servidor Node.js con hash `scrypt`, JWT HMAC-SHA256, validación MFA, bloqueo atómico CP-01 y límites de precio CP-02.
- **Base de Datos (`database/schema.sql`):** Modelo relacional PostgreSQL 16 (Figura 3.6 y Anexo D).
- **Firmware IoT (`firmware/esp32_cancha_smart.ino`):** Código C++ Arduino/ESP32 con MQTT TLS (:8883), lector QR serial, servomotor/cerradura 12V, relé de iluminación, 2× sensores PIR y respaldo offline.
- **Contenedores (`docker-compose.yml`):** PostgreSQL 16 + Eclipse Mosquitto + API REST.

## Cómo ejecutar el proyecto localmente

```bash
npm install
npm run dev
```

Para iniciar también el servidor API REST local (puerto `4000`):

```bash
npm run backend
```

## Build de producción

```bash
npm run build
npm run preview
```
