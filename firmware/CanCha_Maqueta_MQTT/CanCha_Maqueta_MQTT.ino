#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <PubSubClient.h>
#include <ESP32Servo.h>

// =================================
// CANCHA SMART-COMPLEX · MAQUETA FISICA
// Programa original del equipo + conexion WiFi/MQTT.
// Recibe las mismas ordenes que el gemelo digital 3D:
//   cancha/1/cmd/puerta  {"id":"...","accion":"abrir","cierreAutoSeg":5}
//   cancha/1/cmd/luces   {"id":"...","accion":"encender" | "apagar"}
// y confirma cada orden en cancha/1/ack.
// Los comandos por Monitor Serie (1, O, C) siguen funcionando como respaldo.
//
// Librerias: ESP32Servo y PubSubClient (Nick O'Leary).
// =================================

// ---------- CONFIGURACION ----------
// Los datos de conexion estan en la pestana config.h:
//   - Local (PC en la misma red WiFi): USAR_TLS 0, IP del PC, puerto 1883.
//   - Nube (AWS): pegar el config.h que entrega "bash deploy/datos_esp32.sh"
//     en el servidor (USAR_TLS 1, puerto 8883, conexion cifrada).
#include "config.h"
const char* CANCHA_ID = "1";
const char* DEVICE_ID = "ESP32-MAQUETA";

// Servo y LED indicador
#define SERVO_PIN 13
#define LED_AMARILLO 18

// Modulo de 4 reles
#define RELE1 25
#define RELE2 26
#define RELE3 27
#define RELE4 14

Servo puerta;
#if USAR_TLS
WiFiClientSecure red;   // MQTT cifrado (TLS) hacia el servidor en la nube
#else
WiFiClient red;         // MQTT sin cifrar, solo dentro de la red local
#endif
PubSubClient mqtt(red);

bool lucesEncendidas = false;
bool puertaAbierta = false;
unsigned long cierreEn = 0;          // millis() en que la puerta se cierra sola (0 = no programado)
unsigned long ultimoIntentoMqtt = 0;
unsigned long ultimoIntentoWifi = 0;

String tCmd, tAck, tEstado, tOnline;

// =================================
// FUNCIONES DE LA PUERTA
// =================================

void abrirPuerta() {
  puerta.write(90);
  digitalWrite(LED_AMARILLO, HIGH);
  puertaAbierta = true;
  Serial.println("PUERTA ABIERTA");
}

void cerrarPuerta() {
  puerta.write(0);
  digitalWrite(LED_AMARILLO, LOW);
  puertaAbierta = false;
  Serial.println("PUERTA CERRADA");
}

// =================================
// FUNCIONES DE LAS LUCES
// =================================

void encenderLuces() {
  digitalWrite(RELE1, LOW);
  digitalWrite(RELE2, LOW);
  digitalWrite(RELE3, LOW);
  digitalWrite(RELE4, LOW);
  lucesEncendidas = true;
  Serial.println("LUCES ENCENDIDAS");
}

void apagarLuces() {
  digitalWrite(RELE1, HIGH);
  digitalWrite(RELE2, HIGH);
  digitalWrite(RELE3, HIGH);
  digitalWrite(RELE4, HIGH);
  lucesEncendidas = false;
  Serial.println("LUCES APAGADAS");
}

// =================================
// MQTT
// =================================

// Lee "campo":"valor" de un JSON simple
String jsonTexto(const String& json, const char* campo) {
  String clave = String("\"") + campo + "\":\"";
  int i = json.indexOf(clave);
  if (i < 0) return "";
  i += clave.length();
  int f = json.indexOf('"', i);
  return f < 0 ? "" : json.substring(i, f);
}

// Lee "campo":numero de un JSON simple
long jsonNumero(const String& json, const char* campo) {
  String clave = String("\"") + campo + "\":";
  int i = json.indexOf(clave);
  if (i < 0) return 0;
  return json.substring(i + clave.length()).toInt();
}

// Informa a la API el estado actual (mensaje retenido)
void publicarEstado() {
  if (!mqtt.connected()) return;
  String e = String("{\"puerta\":\"") + (puertaAbierta ? "abierta" : "cerrada") +
             "\",\"luces\":\"" + (lucesEncendidas ? "on" : "off") + "\",\"tipo\":\"ESP32\"}";
  mqtt.publish(tEstado.c_str(), e.c_str(), true);
}

// Se ejecuta cada vez que llega una orden de la API
void alRecibirOrden(char* topico, byte* datos, unsigned int largo) {
  String msg;
  for (unsigned int i = 0; i < largo; i++) msg += (char)datos[i];
  String t = String(topico);
  String accion = jsonTexto(msg, "accion");
  bool ok = true;

  if (t.endsWith("/cmd/puerta") && accion == "abrir") {
    abrirPuerta();
    long seg = jsonNumero(msg, "cierreAutoSeg");
    cierreEn = seg > 0 ? millis() + seg * 1000UL : 0;
  } else if (t.endsWith("/cmd/puerta") && accion == "cerrar") {
    cerrarPuerta();
    cierreEn = 0;
  } else if (t.endsWith("/cmd/luces") && accion == "encender") {
    encenderLuces();
  } else if (t.endsWith("/cmd/luces") && accion == "apagar") {
    apagarLuces();
  } else {
    ok = false;
  }

  // Confirmacion para la API (asi mide cuanto demoro la orden)
  String ack = String("{\"id\":\"") + jsonTexto(msg, "id") + "\",\"dispositivo\":\"" + DEVICE_ID +
               "\",\"ok\":" + (ok ? "true" : "false") + "}";
  mqtt.publish(tAck.c_str(), ack.c_str());
  publicarEstado();
  Serial.println("ORDEN MQTT: " + t + " -> " + accion);
}

// Reintenta WiFi y MQTT sin bloquear: el respaldo por Monitor Serie sigue funcionando
void mantenerConexion() {
  if (WiFi.status() != WL_CONNECTED) {
    if (millis() - ultimoIntentoWifi > 10000) {
      ultimoIntentoWifi = millis();
      Serial.println("Sin WiFi, reintentando...");
      WiFi.disconnect();
      WiFi.begin(WIFI_SSID, WIFI_PASS);
    }
    return;
  }
  if (mqtt.connected()) return;
  if (millis() - ultimoIntentoMqtt < 3000) return;
  ultimoIntentoMqtt = millis();
  Serial.print("Conectando a MQTT en ");
  Serial.print(MQTT_HOST);
  Serial.print("... ");
  // Ultima voluntad: si la maqueta se desconecta, el broker avisa online=0
  if (mqtt.connect(DEVICE_ID, MQTT_USER, MQTT_PASS, tOnline.c_str(), 1, true, "0")) {
    Serial.println("CONECTADO");
    mqtt.subscribe(tCmd.c_str(), 1);
    mqtt.publish(tOnline.c_str(), "1", true);
    publicarEstado();
  } else {
    Serial.print("fallo (codigo ");
    // -2 = no llega al servidor (IP/puerto/firewall o certificado); 4/5 = usuario o clave MQTT
    Serial.print(mqtt.state());
    Serial.println("), reintento en 3 s");
  }
}

// =================================
// CONFIGURACION INICIAL
// =================================

void setup() {
  Serial.begin(115200);

  pinMode(RELE1, OUTPUT);
  pinMode(RELE2, OUTPUT);
  pinMode(RELE3, OUTPUT);
  pinMode(RELE4, OUTPUT);

  pinMode(LED_AMARILLO, OUTPUT);

  // Apagar las luces inicialmente
  apagarLuces();

  // Configurar servomotor
  puerta.setPeriodHertz(50);
  puerta.attach(SERVO_PIN, 500, 2400);

  cerrarPuerta();

  tCmd    = String("cancha/") + CANCHA_ID + "/cmd/#";
  tAck    = String("cancha/") + CANCHA_ID + "/ack";
  tEstado = String("cancha/") + CANCHA_ID + "/estado/" + DEVICE_ID;
  tOnline = String("cancha/") + CANCHA_ID + "/online/" + DEVICE_ID;

  Serial.println();
  Serial.println("================================");
  Serial.println("       CANCHA SMART-COMPLEX");
  Serial.println("================================");
  Serial.println("SISTEMA INICIADO CORRECTAMENTE");
  Serial.println();
  Serial.println("COMANDOS DISPONIBLES (respaldo manual):");
  Serial.println("1 = ENCENDER/APAGAR LUCES Y PUERTA");
  Serial.println("O = ABRIR PUERTA");
  Serial.println("C = CERRAR PUERTA");
  Serial.println("================================");

  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  Serial.print("Conectando a WiFi ");
  Serial.print(WIFI_SSID);
  unsigned long t0 = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - t0 < 15000) {
    delay(500);
    Serial.print(".");
  }
  if (WiFi.status() == WL_CONNECTED) {
    Serial.print(" OK, IP de la maqueta: ");
    Serial.println(WiFi.localIP());
  } else {
    Serial.println(" sin conexion (se sigue intentando; el modo manual funciona igual)");
  }

#if USAR_TLS
  red.setCACert(CA_CERT);   // solo acepta el servidor firmado por nuestra autoridad
  Serial.println("Modo nube: MQTT cifrado (TLS) en el puerto 8883");
#else
  Serial.println("Modo local: MQTT en la red WiFi");
#endif
  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setCallback(alRecibirOrden);
  mqtt.setKeepAlive(30);
  mqtt.setBufferSize(512);
}

// =================================
// PROGRAMA PRINCIPAL
// =================================

void loop() {
  mantenerConexion();
  mqtt.loop();

  // Cierre automatico de la puerta (sin delay, para no bloquear)
  if (cierreEn && (long)(millis() - cierreEn) >= 0) {
    cerrarPuerta();
    cierreEn = 0;
    publicarEstado();
  }

  // Respaldo manual por Monitor Serie (programa original)
  if (Serial.available() > 0) {

    char comando = Serial.read();

    // Encender luces y abrir puerta
    if (comando == '1') {
      if (!lucesEncendidas) {
        encenderLuces();
        abrirPuerta();
      } else {
        apagarLuces();
        cerrarPuerta();
      }
      publicarEstado();
    }

    // Abrir puerta individualmente
    else if (comando == 'O' || comando == 'o') {
      abrirPuerta();
      publicarEstado();
    }

    // Cerrar puerta individualmente
    else if (comando == 'C' || comando == 'c') {
      cerrarPuerta();
      publicarEstado();
    }
  }
}
