#!/usr/bin/env bash
# Muestra el archivo config.h que la maqueta ESP32 necesita para conectarse a este
# servidor por internet (MQTT cifrado, puerto 8883).
# Uso: bash deploy/datos_esp32.sh        -> copiar TODO lo que aparece entre las líneas ====
# Contiene la contraseña MQTT de la ESP32: no publicarlo ni ponerlo en el informe.
set -euo pipefail
cd "$(dirname "$0")/.."
if [ ! -f .env ] || [ ! -f deploy/certs/ca.crt ]; then
  echo "Primero ejecuta: bash deploy/instalar.sh"; exit 1
fi
set -a; . ./.env; set +a
echo "==================== copiar desde aquí ===================="
cat <<CFG
// config.h · Maqueta conectada al servidor en la nube (generado por deploy/datos_esp32.sh)
#pragma once
const char* WIFI_SSID = "TU_RED_WIFI";      // <- cambiar: red de 2,4 GHz con internet
const char* WIFI_PASS = "TU_CLAVE_WIFI";    // <- cambiar

#define USAR_TLS 1
const char* MQTT_HOST = "${DOMAIN}";
const int   MQTT_PORT = 8883;
const char* MQTT_USER = "esp32";
const char* MQTT_PASS = "${MQTT_ESP32_PASSWORD}";

// Certificado de la autoridad propia del servidor (verifica que es el servidor real)
const char* CA_CERT = R"PEM(
$(cat deploy/certs/ca.crt)
)PEM";
CFG
echo "==================== copiar hasta aquí ===================="
