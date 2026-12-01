/*
 * CanCha Smart-Complex — Firmware ESP32 DevKit (Sección 3.8 y Tabla 2.11)
 * - Comunicación MQTT 3.1.1 sobre TLS (puerto 8883, keep-alive 30 s)
 * - Lectura de código QR por puerto serial (UART2)
 * - Apertura automática con Servomotor (prototipo) / Cerradura 12V (relé ch1)
 * - Control de 5 luminarias 100W mediante Relé optoacoplado ch2 / Contactor 25A
 * - Sensores de presencia PIR (2x) y respaldo local offline (lista QR cada 15 min)
 */

#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <PubSubClient.h>
#include <ESP32Servo.h>

// Pines físicos del prototipo / tablero
const int PIN_SERVO_PUERTA = 13;
const int PIN_RELE_ACCESO  = 26;
const int PIN_RELE_LUCES   = 27;
const int PIN_PIR_1        = 34;
const int PIN_PIR_2        = 35;

// Credenciales Wi-Fi y Broker Mosquitto TLS
const char* WIFI_SSID     = "CanCha_Predio_WiFi";
const char* WIFI_PASS     = "CAMBIAR_PASSWORD";
const char* MQTT_BROKER   = "broker.canchasmart.cl";
const int   MQTT_PORT     = 8883;
const char* DEVICE_ID     = "ESP32-PILOTO-01";

WiFiClientSecure tlsClient;
PubSubClient mqtt(tlsClient);
Servo puertaServo;

// Lista local de respaldo (sincronizada cada 15 min para modo offline CP-05)
String localQrAllowlist[20];
int allowlistCount = 0;

void abrirAcceso() {
  digitalWrite(PIN_RELE_ACCESO, HIGH);
  puertaServo.write(90); // Abrir puerta en maqueta
  delay(3500);
  puertaServo.write(0);  // Cerrar puerta
  digitalWrite(PIN_RELE_ACCESO, LOW);
}

void controlarIluminacion(bool encender) {
  digitalWrite(PIN_RELE_LUCES, encender ? HIGH : LOW);
}

bool validarQrLocal(const String& code) {
  for (int i = 0; i < allowlistCount; i++) {
    if (localQrAllowlist[i] == code) return true;
  }
  return false;
}

void onMqttMessage(char* topic, byte* payload, unsigned int length) {
  String msg;
  for (unsigned int i = 0; i < length; i++) msg += (char)payload[i];

  String t = String(topic);
  if (t.endsWith("/acceso/abrir")) {
    abrirAcceso();
    controlarIluminacion(true);
    mqtt.publish("cancha/ESP32-PILOTO-01/eventos", "{\"evento\":\"ACCESO_AUTORIZADO\"}");
  } else if (t.endsWith("/luces")) {
    controlarIluminacion(msg == "ON");
  }
}

void setup() {
  Serial.begin(115200);
  Serial2.begin(9600); // Lector QR serial

  pinMode(PIN_RELE_ACCESO, OUTPUT);
  pinMode(PIN_RELE_LUCES, OUTPUT);
  pinMode(PIN_PIR_1, INPUT);
  pinMode(PIN_PIR_2, INPUT);
  digitalWrite(PIN_RELE_ACCESO, LOW);
  digitalWrite(PIN_RELE_LUCES, LOW);

  puertaServo.attach(PIN_SERVO_PUERTA);
  puertaServo.write(0);

  WiFi.begin(WIFI_SSID, WIFI_PASS);
  tlsClient.setInsecure(); // En producción cargar certificado CA del broker
  mqtt.setServer(MQTT_BROKER, MQTT_PORT);
  mqtt.setKeepAlive(30);
  mqtt.setCallback(onMqttMessage);
}

void loop() {
  if (WiFi.status() == WL_CONNECTED && !mqtt.connected()) {
    if (mqtt.connect(DEVICE_ID)) {
      mqtt.subscribe("cancha/ESP32-PILOTO-01/acceso/abrir");
      mqtt.subscribe("cancha/ESP32-PILOTO-01/luces");
    }
  }
  mqtt.loop();

  // Lectura de QR desde lector serial
  if (Serial2.available()) {
    String qrCode = Serial2.readStringUntil('\n');
    qrCode.trim();
    if (qrCode.length() > 0) {
      if (mqtt.connected()) {
        mqtt.publish("cancha/ESP32-PILOTO-01/qr/validar", qrCode.c_str(), false);
      } else if (validarQrLocal(qrCode)) {
        // Modo de respaldo offline (CP-05)
        abrirAcceso();
        controlarIluminacion(true);
      }
    }
  }

  // Telemetría de sensores PIR (QoS 0)
  static unsigned long lastPirSend = 0;
  if (millis() - lastPirSend > 10000 && mqtt.connected()) {
    lastPirSend = millis();
    int p1 = digitalRead(PIN_PIR_1);
    int p2 = digitalRead(PIN_PIR_2);
    String telemetria = String("{\"pir1\":") + p1 + ",\"pir2\":" + p2 + "}";
    mqtt.publish("cancha/ESP32-PILOTO-01/telemetria/pir", telemetria.c_str());
  }
}
