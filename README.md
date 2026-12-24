# CryoTrace — Supervision de température Cold Chain (IoT + RabbitMQ MQTT + Docker)

Application complète de surveillance de température et d'humidité pour réfrigérateur à réactifs (plage normale inclusive **2 °C à 8 °C**), avec communication **MQTT** via **RabbitMQ** (`rabbitmq_mqtt` sur le port `1883` + client AMQP `pika` côté Django), détection automatique d'incidents, accusés de réception indépendants par rôle, fil de discussion par incident, historique exportable, administration des comptes/seuils et module de prédiction IA.

## Architecture

```
DHT (ESP8266 + DHT11 toutes les 20 min, ou simulateur Python stdlib)
   │  MQTT Publish -> port 1883, topic "iot/dht11/data" (JSON)
   │  MQTT Subscribe <- port 1883, topic "iot/esp8266/led" ("ON"/"OFF")
   ▼
RabbitMQ Broker (`rabbitmq`: MQTT 1883 | AMQP 5672 | Web UI 15672)
   │  Pont `rabbitmq_mqtt` -> exchange `amq.topic` (clé `iot.dht11.data`)
   │  File durable sur disque `dht11_measurements`
   ▼
Backend Worker (`mqtt-worker`: python manage.py run_mqtt via pika)
   │  Validation DHT11serialize + traiter_mesure() (atomique) + basic_ack manuel
   ▼
SQLite WAL partagé (`Backend/data/db.sqlite3` <-> `/app/data/db.sqlite3`)
   ▲
Backend Django API (`backend`: Gunicorn port 8000, REST + /api/led/<state>)
   ▼
Frontend Angular 20 (`frontend`: Nginx port 4200 -> 80, proxy /api/ -> backend:8000)
```

| Dossier / Fichier | Contenu |
| --- | --- |
| `DHT/` | Firmware Arduino MQTT (`DHT.ino`, `mesure.h`, `config.exemple.h`), simulateur Python stdlib MQTT/HTTP (`simulate_sensor.py`), `Dockerfile` |
| `Backend/` | Django REST + worker RabbitMQ (`run_mqtt` avec `pika`), `rabbitmq/` (`enabled_plugins`, `rabbitmq.conf`), `Dockerfile`, `entrypoint.sh`, `data/db.sqlite3` |
| `Frontend/` | Application Angular 20 + Chart.js, `Dockerfile` multi-stage, `nginx.conf` |
| `docker-compose.yml` | Orchestration de `rabbitmq`, `backend`, `mqtt-worker`, `frontend` (+ `dht-simulator` optionnel via profil) |

## Démarrage avec Docker Compose

> Sur ce poste, `docker-compose` (v2.40.0) est disponible (`docker compose` peut être utilisé s'il est installé ailleurs).

```bash
# Construire et démarrer rabbitmq, backend, mqtt-worker et frontend
docker-compose up -d --build

# Optionnel : lancer aussi le simulateur DHT11 (envoie toutes les 20 min en MQTT)
docker-compose --profile simulator up -d dht-simulator

# Vérifier l'état et les logs
docker-compose ps
docker-compose logs -f mqtt-worker

# Arrêter
docker-compose down
```

Accès :
- **Frontend** : http://localhost:4200
- **API Backend** : http://localhost:8000
- **RabbitMQ Management UI** : http://localhost:15672 (`coldchain` / `coldchain123`)
- **Port MQTT (ESP8266)** : `localhost:1883`
- **Port AMQP (Django)** : `localhost:5672`

## Développement local (sans Docker)

### 1. Backend (Django)

```bash
cd Backend
python3.14 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.exemple .env   # optionnel : Gmail & Telegram
python manage.py migrate
python manage.py init_coldchain
python manage.py runserver 8000
```

Dans un second terminal (worker RabbitMQ, une fois RabbitMQ démarré) :

```bash
cd Backend
.venv/bin/python manage.py run_mqtt
```

Tests automatisés :

```bash
cd Backend
.venv/bin/python manage.py test DHT -v 2
```

### 2. Frontend (Angular 20)

```bash
cd Frontend
npm install
npm start              # http://localhost:4200 (proxy /api -> http://127.0.0.1:8000)
```

### 3. Capteur DHT11 / Simulateur

- **Matériel réel** : copier `DHT/config.exemple.h` en `DHT/config.h`, renseigner le Wi-Fi 2,4 GHz et l'IP de la machine hébergeant RabbitMQ (`MQTT_PORT 1883`, `MODE_TEST 0` = envoi toutes les **20 minutes**).
- **Simulateur sans matériel (aucune dépendance pip)** :

```bash
cd DHT
python3 simulate_sensor.py --sequence                  # séquence complète TP page 9 via MQTT
python3 simulate_sensor.py --temp 9.5 --hum 50         # mesure unique via MQTT
python3 simulate_sensor.py --loop --interval 1200      # boucle toutes les 20 min
python3 simulate_sensor.py --transport http --temp 5.4 # secours HTTP direct vers Django
```

## Comptes de démonstration (`init_coldchain`)

| Compte | Mot de passe | Rôle | Droits |
| --- | --- | --- | --- |
| `admin` | `admin123` | Administrateur (`is_staff`) | Gestion comptes, seuils, incidents, dashboard |
| `tech` | `tech123` | `TECH` (Technical Fridge Manager) | Dashboard, incidents, ACK N1, discussion |
| `manager` | `manager123` | `MANAGER` (Fridge Manager) | Dashboard, incidents, ACK N2, discussion |
| `ceo` | `ceo123` | `CEO` (Direction) | Dashboard, incidents, ACK N3, discussion |

## Endpoints principaux

- `POST /api/post` & `POST /api/v1/mesures` — réception HTTP de secours (`AllowAny` en local)
- `POST /api/led/<ON|OFF>` — commande LED de l'ESP8266 via RabbitMQ → MQTT (authentifié)
- `POST /api/auth/login/` | `POST /api/auth/logout/` | `GET /api/auth/me/`
- `GET /api/get` | `GET /api/latest/` | `GET /api/dashboard/?period=24h|7d|30d|all` | `GET /api/prediction/`
- `GET /api/incidents/` | `GET /api/incidents/<id>/`
- `POST /api/incidents/<id>/ack/` | `POST /api/incidents/<id>/messages/` | `POST /api/incidents/<id>/close/`
- `GET/POST /api/admin/users/` | `DELETE /api/admin/users/<id>/` | `GET/PUT /api/admin/config/`

## Notes de sécurité & évolution

- **Production** : désactiver `mqtt.allow_anonymous` dans `Backend/rabbitmq/rabbitmq.conf`, changer les identifiants `default_user`/`default_pass`, activer TLS (`8883` MQTT / `5671` AMQP), et sécuriser `/api/post` et `/api/v1/mesures` par jeton Bearer + HTTPS + limitation de débit.
- **Multi-réfrigérateurs / multi-opérateurs** : ajouter un modèle `Refrigerateur` et une table `Acquittement(incident, operateur, horodatage, message)` avec contrainte d'unicité `(incident, operateur)`.
