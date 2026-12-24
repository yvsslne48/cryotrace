# Capteur DHT11 / ESP8266 (MQTT vers RabbitMQ)

Ce dossier contient le firmware Arduino de la sonde (communication **MQTT** sur port `1883` vers le plugin `rabbitmq_mqtt` de RabbitMQ) ainsi qu'un simulateur Python 100 % bibliothèque standard (aucune dépendance externe).

## Matériel et câblage

- **Carte** : NodeMCU 1.0 (ESP-12E, ESP8266)
- **Capteur** : Module DHT11 (`DATA` → `D5`, `VCC` → `3V3`, `GND` → `GND`)

## Configuration du firmware

1. Copier `config.exemple.h` vers `config.h` (`config.h` est ignoré par Git).
2. Renseigner `WIFI_SSID`, `WIFI_MOT_DE_PASSE` (**2,4 GHz** uniquement) et `MQTT_BROKER` (IP de la machine hébergeant Docker / RabbitMQ, port `1883`).
3. Topics MQTT :
   - Publication des mesures : `iot/dht11/data` (routé vers `amq.topic` / `iot.dht11.data` → file durable `dht11_measurements`)
   - Commande LED : `iot/esp8266/led` (`ON` / `OFF`)
4. Authentification MQTT : anonyme autorisé en dev local ; en production renseigner `MQTT_USER` et `MQTT_PASS` (`coldchain` / `coldchain123` ou un compte dédié).
5. Rythme des mesures : `MODE_TEST 0` (défaut) = **1 mesure toutes les 20 minutes**.
6. Ouvrir `DHT.ino` dans Arduino IDE (avec `mesure.h` et `config.h`), installer *DHT sensor library* (Adafruit), *Adafruit Unified Sensor* et *PubSubClient*, puis téléverser.

## Simulateur Python (sans matériel, sans pip install)

```bash
# Mesure unique via MQTT vers RabbitMQ
python3 simulate_sensor.py --temp 9.5 --hum 50

# Séquence complète de validation (TP page 9) via MQTT
python3 simulate_sensor.py --sequence

# Boucle continue toutes les 20 minutes (1200 s)
python3 simulate_sensor.py --loop --interval 1200

# Mode HTTP de secours
python3 simulate_sensor.py --transport http --temp 5.4 --hum 48
```

## Avec Docker Compose

```bash
docker-compose --profile simulator up -d dht-simulator
```
