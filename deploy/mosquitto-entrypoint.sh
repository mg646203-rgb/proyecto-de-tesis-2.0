#!/bin/sh
# Genera el archivo de contraseñas del broker a partir de las variables de entorno
# y prepara los certificados TLS del puerto 8883 (maqueta ESP32 por internet).
set -e
PASSWD=/mosquitto/data/passwd
rm -f "$PASSWD"
touch "$PASSWD"
mosquitto_passwd -b "$PASSWD" api "$MQTT_API_PASSWORD"
mosquitto_passwd -b "$PASSWD" gemelo "$MQTT_GEMELO_PASSWORD"
mosquitto_passwd -b "$PASSWD" esp32 "$MQTT_ESP32_PASSWORD"
chown mosquitto:mosquitto "$PASSWD" 2>/dev/null || true
chmod 0700 "$PASSWD"

# Copia los certificados (montados solo lectura) a una carpeta propia del usuario
# mosquitto, con la llave privada legible solo por él.
TLS=/mosquitto/tls
mkdir -p "$TLS"
cp /mosquitto/certs/ca.crt /mosquitto/certs/server.crt /mosquitto/certs/server.key "$TLS/"
chown -R mosquitto:mosquitto "$TLS" 2>/dev/null || true
chmod 0600 "$TLS/server.key"

exec mosquitto -c /mosquitto/config/mosquitto.conf
