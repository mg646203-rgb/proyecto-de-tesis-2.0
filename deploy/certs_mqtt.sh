#!/usr/bin/env bash
# Genera (una sola vez) los certificados TLS del broker MQTT para la maqueta ESP32.
#   - Autoridad certificadora propia (CA) de 10 años: el ESP32 la lleva grabada y
#     así verifica que se conecta al servidor real y no a un impostor.
#   - Certificado del servidor válido para el dominio (y la IP pública).
# Uso: bash deploy/certs_mqtt.sh <dominio> [ip]
# Los archivos quedan en deploy/certs/ (ignorado por git). Si ya existen, no se tocan.
set -euo pipefail
cd "$(dirname "$0")"
DOMINIO="${1:?Falta el dominio}"
IP="${2:-}"
DIR=certs
mkdir -p "$DIR"
if [ -f "$DIR/server.crt" ] && [ -f "$DIR/ca.crt" ]; then
  echo "Certificados MQTT ya existen en deploy/certs (se reutilizan)."
  exit 0
fi
umask 077
SAN="DNS:${DOMINIO}"
if [ -n "$IP" ]; then SAN="${SAN},IP:${IP}"; fi

# Llaves de curva elíptica P-256: certificados cortos, fáciles de pegar en el ESP32.
openssl ecparam -name prime256v1 -genkey -noout -out "$DIR/ca.key"
openssl req -x509 -new -key "$DIR/ca.key" -sha256 -days 3650 \
  -subj "/O=CanCha Smart-Complex/CN=CanCha Smart CA" -out "$DIR/ca.crt"

openssl ecparam -name prime256v1 -genkey -noout -out "$DIR/server.key"
openssl req -new -key "$DIR/server.key" -subj "/O=CanCha Smart-Complex/CN=${DOMINIO}" -out "$DIR/server.csr"
cat > "$DIR/ext.cnf" <<EXT
basicConstraints=CA:FALSE
keyUsage=digitalSignature,keyEncipherment
extendedKeyUsage=serverAuth
subjectAltName=${SAN}
EXT
openssl x509 -req -in "$DIR/server.csr" -CA "$DIR/ca.crt" -CAkey "$DIR/ca.key" -CAcreateserial \
  -days 3650 -sha256 -extfile "$DIR/ext.cnf" -out "$DIR/server.crt" 2>/dev/null
rm -f "$DIR/server.csr" "$DIR/ext.cnf" "$DIR/ca.srl"
chmod 644 "$DIR/ca.crt" "$DIR/server.crt"
echo "Certificados MQTT generados para ${SAN}."
