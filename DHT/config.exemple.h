// config.exemple.h — modèle : copiez ce fichier en « config.h » et remplissez vos paramètres (config.h est ignoré par Git).
#pragma once

// ---- Wi-Fi ----
// L'ESP8266 ne capte que le Wi-Fi 2,4 GHz (pas le 5 GHz).
#define WIFI_SSID          "NOM_DU_WIFI_2_4GHZ"
#define WIFI_MOT_DE_PASSE  "MOT_DE_PASSE_WIFI"

// ---- Broker MQTT (RabbitMQ + plugin rabbitmq_mqtt lancé par Docker Compose) ----
// Remplacez par l'adresse IP locale de la machine hébergeant Docker.
// L'accès anonyme est activé en local ; sinon renseignez "coldchain" / "coldchain123".
#define MQTT_BROKER        "192.168.1.50"
#define MQTT_PORT          1883
#define MQTT_TOPIC_DATA    "iot/dht11/data"
#define MQTT_TOPIC_LED     "iot/esp8266/led"
#define MQTT_USER          ""
#define MQTT_PASS          ""

// ---- Identité du capteur ----
#define DEVICE_ID          "LAB1-FRIGO01-T1"      // site, réfrigérateur, sonde
#define NOM_HOTE           "lab1-frigo01"         // http://lab1-frigo01.local/mesure

// ---- Capteur ----
#define BROCHE_DHT         D5                     // fil DATA du module DHT11
#define TYPE_DHT           DHT11                  // DHT22 si vous changez de capteur

// ---- Rythme des mesures ----
// 0 = mode normal : une mesure toutes les 20 min (cahier des charges & TP Django).
// 1 = mode test : une mesure toutes les 30 s, pour voir les résultats tout de suite.
#define MODE_TEST          0
// #define MODE_TEST       1  // décommenter pour les tests rapides (30 s)
