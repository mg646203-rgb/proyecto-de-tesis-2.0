// config.h · Datos de conexion de la maqueta.
// Este es el modo LOCAL (PC en la misma red WiFi).
// Para la nube (AWS), reemplazar TODO este archivo por lo que muestra
// "bash deploy/datos_esp32.sh" en el servidor.
#pragma once
const char* WIFI_SSID = "TU_RED_WIFI";      // red de 2,4 GHz
const char* WIFI_PASS = "TU_CLAVE_WIFI";

#define USAR_TLS 0
const char* MQTT_HOST = "192.168.1.100";    // IP del PC donde corre la cancha
const int   MQTT_PORT = 1883;
const char* MQTT_USER = "esp32";
const char* MQTT_PASS = "esp32_dev_pass";

const char* CA_CERT = "";                   // solo se usa en modo nube
