/*
  DHT.ino — capteur de température et humidité du réfrigérateur à réactifs (MQTT)

  Carte   : NodeMCU 1.0 (ESP-12E, ESP8266)
  Capteur : module DHT11 — DATA sur D5, VCC sur 3V3, GND sur GND

  Ce que fait le programme :
  - toutes les 20 min (30 s en mode test), lit température et humidité (médiane de 3 lectures) ;
  - formate la mesure en JSON (mesure.h) et la publie en MQTT sur MQTT_TOPIC_DATA ;
  - si le Wi-Fi ou le broker MQTT est indisponible, garde jusqu'à 216 mesures (72 h) en file ;
  - s'abonne à MQTT_TOPIC_LED pour piloter la LED intégrée (ON / OFF / 1 / 0) ;
  - expose localement http://<IP>/mesure et http://<IP>/etat pour le diagnostic.

  Bibliothèques à installer :
  - « DHT sensor library » d'Adafruit (+ « Adafruit Unified Sensor »)
  - « PubSubClient » de Nick O'Leary
*/

#include <ESP8266WiFi.h>
#include <PubSubClient.h>
#include <ESP8266WebServer.h>
#include <ESP8266mDNS.h>
#include <LittleFS.h>
#include <DHT.h>
#include <time.h>

#include "config.h"
#include "mesure.h"

#define VERSION_FW "2.0.0-mqtt"

#if MODE_TEST
const uint32_t INTERVALLE_MESURE_S = 30;       // mode test : une mesure toutes les 30 s
#else
const uint32_t INTERVALLE_MESURE_S = 20 * 60;  // mode normal : une mesure toutes les 20 min
#endif
const uint32_t REESSAI_LECTURE_S = 30;         // lecture ratée : nouvel essai 30 s plus tard
const uint32_t REESSAI_MQTT_S = 5;             // reconnexion MQTT toutes les 5 s
const uint32_t RECONNEXION_WIFI_S = 5 * 60;    // Wi-Fi perdu : relancer toutes les 5 min
const int ENVOIS_PAR_TOUR = 10;                // rattrapage par paquets
const time_t HEURE_MINIMALE = 1700000000;      // avant novembre 2023 : horloge pas encore réglée
const int TAILLE_FILE = 216;                   // 216 mesures = 72 h à 20 min

DHT dht(BROCHE_DHT, TYPE_DHT);
WiFiClient espClient;
PubSubClient mqttClient(espClient);
ESP8266WebServer serveurWeb(80);
FileMesures<TAILLE_FILE> fileAttente;

// État du capteur
uint32_t dernierSeq = 0;
bool flashOk = false;
bool mdnsOk = false;
Mesure derniereMesure;
bool aUneMesure = false;
uint32_t derniereMesureMs = 0;
uint32_t attenteMesureMs = 0;     // 0 : première mesure prise tout de suite
uint32_t derniereTentativeMqttMs = 0;
uint32_t derniereTentativeWifiMs = 0;
bool dernierEnvoiOk = false;
uint32_t dernierSeqEnvoye = 0;
uint32_t erreursCapteur = 0;

// ---------- Outils ----------

bool heureValide() { return time(nullptr) > HEURE_MINIMALE; }

uint32_t heureActuelle() { return heureValide() ? (uint32_t)time(nullptr) : 0; }

void clignoter(int fois) {
  for (int i = 0; i < fois; i++) {
    digitalWrite(LED_BUILTIN, LOW);  // LED active à l'état bas sur ESP8266
    delay(60);
    digitalWrite(LED_BUILTIN, HIGH);
    delay(140);
  }
}

// ---------- Callback MQTT (commande LED) ----------

void mqttCallback(char *topic, byte *payload, unsigned int length) {
  String msg;
  msg.reserve(length);
  for (unsigned int i = 0; i < length; i++) {
    msg += (char)payload[i];
  }
  msg.trim();
  Serial.printf("[MQTT] Message reçu sur %s : %s\n", topic, msg.c_str());

  if (String(topic) == MQTT_TOPIC_LED) {
    if (msg == "ON" || msg == "1") {
      digitalWrite(LED_BUILTIN, LOW);
      Serial.println(F("[LED] Allumée"));
    } else if (msg == "OFF" || msg == "0") {
      digitalWrite(LED_BUILTIN, HIGH);
      Serial.println(F("[LED] Éteinte"));
    }
  }
}

// ---------- Numérotation des mesures ----------

void chargerSeq() {
  flashOk = LittleFS.begin();
  if (!flashOk) {
    Serial.println(F("[SEQ] Mémoire flash indisponible : numérotation repartira de 1."));
    return;
  }
  File f = LittleFS.open("/seq.txt", "r");
  if (f) {
    dernierSeq = (uint32_t)f.readStringUntil('\n').toInt();
    f.close();
  }
  Serial.printf("[SEQ] Dernière mesure numérotée : %lu\n", (unsigned long)dernierSeq);
}

uint32_t nouveauSeq() {
  dernierSeq++;
  if (flashOk) {
    File f = LittleFS.open("/seq.txt", "w");
    if (f) {
      f.println((unsigned long)dernierSeq);
      f.close();
    }
  }
  return dernierSeq;
}

// ---------- Lecture du capteur ----------

bool lireCapteur(float &tempC, float &humPct) {
  float t[3], h[3];
  int n = 0;
  for (int essai = 0; essai < 5 && n < 3; essai++) {
    if (essai > 0) delay(2100);
    float tt = dht.readTemperature();
    float hh = dht.readHumidity();
    if (isnan(tt) || isnan(hh) || tt < -40 || tt > 80 || hh < 0 || hh > 100) continue;
    t[n] = tt;
    h[n] = hh;
    n++;
  }
  if (n == 0) return false;
  tempC = valeurCentrale(t, n);
  humPct = valeurCentrale(h, n);
  return true;
}

bool prendreMesure() {
  float t, h;
  if (!lireCapteur(t, h)) {
    erreursCapteur++;
    Serial.println(F("[CAPTEUR] Lecture impossible. Vérifiez : DATA->D5, VCC->3V3, GND->GND."));
    clignoter(3);
    return false;
  }
  Mesure m;
  m.seq = nouveauSeq();
  m.ts = heureActuelle();
  m.ms = millis();
  m.tempC = t;
  m.humPct = h;
  derniereMesure = m;
  aUneMesure = true;
  if (!fileAttente.ajouter(m)) {
    Serial.println(F("[FILE] File pleine : la plus ancienne mesure non envoyée a été perdue."));
  }
  Serial.printf("[MESURE] n°%lu : %.2f °C, %.0f %% (en attente : %d)\n",
                (unsigned long)m.seq, t, h, fileAttente.taille());
  return true;
}

// ---------- Connexion et publication MQTT ----------

void gererMqtt() {
  if (WiFi.status() != WL_CONNECTED) return;
  if (mqttClient.connected()) {
    mqttClient.loop();
    return;
  }
  if (millis() - derniereTentativeMqttMs < REESSAI_MQTT_S * 1000UL) return;
  derniereTentativeMqttMs = millis();

  String clientId = String(DEVICE_ID) + "-" + String(ESP.getChipId(), HEX);
  Serial.printf("[MQTT] Connexion à %s:%d (id=%s)...", MQTT_BROKER, MQTT_PORT, clientId.c_str());

  bool ok = false;
  if (strlen(MQTT_USER) > 0) {
    ok = mqttClient.connect(clientId.c_str(), MQTT_USER, MQTT_PASS);
  } else {
    ok = mqttClient.connect(clientId.c_str());
  }

  if (ok) {
    Serial.println(F(" connecté !"));
    mqttClient.subscribe(MQTT_TOPIC_LED);
    Serial.printf("[MQTT] Abonné à %s\n", MQTT_TOPIC_LED);
  } else {
    Serial.printf(" échec (rc=%d), nouvel essai dans %lu s\n",
                  mqttClient.state(), (unsigned long)REESSAI_MQTT_S);
  }
}

void envoyerFileMqtt() {
  if (fileAttente.vide() || WiFi.status() != WL_CONNECTED || !mqttClient.connected()) return;

  for (int i = 0; i < ENVOIS_PAR_TOUR && !fileAttente.vide(); i++) {
    const Mesure &m = fileAttente.premiere();
    char json[256];
    uint32_t ts = horodatage(m, heureActuelle(), millis());
    if (mesureVersJson(json, sizeof json, DEVICE_ID, m, ts, WiFi.RSSI(), VERSION_FW) < 0) {
      Serial.printf("[MQTT] Mesure n°%lu invalide, retirée de la file.\n", (unsigned long)m.seq);
      fileAttente.retirerPremiere();
      continue;
    }

    bool ok = mqttClient.publish(MQTT_TOPIC_DATA, json);
    dernierEnvoiOk = ok;
    if (ok) {
      Serial.printf("[MQTT] Publié %s -> %s\n", MQTT_TOPIC_DATA, json);
      dernierSeqEnvoye = m.seq;
      fileAttente.retirerPremiere();
      clignoter(1);
    } else {
      Serial.printf("[MQTT] Échec publication n°%lu (%d en attente).\n",
                    (unsigned long)m.seq, fileAttente.taille());
      return;
    }
  }
}

// ---------- Wi-Fi et heure ----------

void gererWifi() {
  static bool etaitConnecte = false;
  bool connecte = WiFi.status() == WL_CONNECTED;

  if (connecte && !etaitConnecte) {
    Serial.printf("[WIFI] Connecté (signal %d dBm). IP : http://%s/mesure\n",
                  WiFi.RSSI(), WiFi.localIP().toString().c_str());
    if (!mdnsOk && MDNS.begin(NOM_HOTE)) {
      mdnsOk = true;
      MDNS.addService("http", "tcp", 80);
      Serial.printf("[WIFI] Aussi joignable via http://%s.local/mesure\n", NOM_HOTE);
    }
    derniereTentativeMqttMs = 0;
  } else if (!connecte && etaitConnecte) {
    Serial.println(F("[WIFI] Connexion perdue. Les mesures sont conservées en mémoire."));
    derniereTentativeWifiMs = millis();
  } else if (!connecte && millis() - derniereTentativeWifiMs >= RECONNEXION_WIFI_S * 1000UL) {
    derniereTentativeWifiMs = millis();
    Serial.println(F("[WIFI] Nouvelle tentative de connexion..."));
    WiFi.begin(WIFI_SSID, WIFI_MOT_DE_PASSE);
  }
  etaitConnecte = connecte;
}

// ---------- Pages web de diagnostic ----------

void entetesJson() {
  serveurWeb.sendHeader("Access-Control-Allow-Origin", "*");
  serveurWeb.sendHeader("Cache-Control", "no-store");
}

void pageAccueil() {
  serveurWeb.send(200, "text/plain; charset=utf-8",
                  "Capteur " DEVICE_ID " (firmware " VERSION_FW ")\n"
                  "/mesure : dernière mesure en JSON\n"
                  "/etat   : état Wi-Fi / MQTT en JSON\n");
}

void pageMesure() {
  entetesJson();
  if (!aUneMesure) {
    serveurWeb.send(503, "application/json", "{\"erreur\":\"pas encore de mesure\"}");
    return;
  }
  char json[256];
  int rssi = WiFi.status() == WL_CONNECTED ? WiFi.RSSI() : 0;
  if (mesureVersJson(json, sizeof json, DEVICE_ID, derniereMesure,
                     horodatage(derniereMesure, heureActuelle(), millis()), rssi, VERSION_FW) < 0) {
    serveurWeb.send(500, "application/json", "{\"erreur\":\"mesure invalide\"}");
    return;
  }
  serveurWeb.send(200, "application/json", json);
}

void pageEtat() {
  entetesJson();
  char champHeure[32] = "null";
  if (heureValide()) {
    char iso[24];
    heureIso((uint32_t)time(nullptr), iso, sizeof iso);
    snprintf(champHeure, sizeof champHeure, "\"%s\"", iso);
  }
  bool connecte = WiFi.status() == WL_CONNECTED;
  char json[512];
  snprintf(json, sizeof json,
           "{\"device_id\":\"%s\",\"fw\":\"%s\",\"mode_test\":%s,\"intervalle_s\":%lu,"
           "\"wifi_connecte\":%s,\"mqtt_connecte\":%s,\"broker\":\"%s:%d\","
           "\"ip\":\"%s\",\"rssi_dbm\":%d,\"heure_utc\":%s,\"en_attente\":%d,"
           "\"perdues\":%lu,\"dernier_seq\":%lu,\"dernier_seq_envoye\":%lu,"
           "\"dernier_envoi_ok\":%s,\"erreurs_capteur\":%lu}",
           DEVICE_ID, VERSION_FW, MODE_TEST ? "true" : "false", (unsigned long)INTERVALLE_MESURE_S,
           connecte ? "true" : "false", mqttClient.connected() ? "true" : "false",
           MQTT_BROKER, MQTT_PORT, WiFi.localIP().toString().c_str(),
           connecte ? (int)WiFi.RSSI() : 0, champHeure, fileAttente.taille(),
           (unsigned long)fileAttente.perdues(), (unsigned long)dernierSeq,
           (unsigned long)dernierSeqEnvoye, dernierEnvoiOk ? "true" : "false",
           (unsigned long)erreursCapteur);
  serveurWeb.send(200, "application/json", json);
}

// ---------- Démarrage et boucle ----------

void setup() {
  Serial.begin(115200);
  delay(200);
  Serial.println();
  Serial.println(F("=== Capteur frigo MQTT, firmware " VERSION_FW " ==="));
  Serial.printf("Identifiant : %s\nBroker MQTT : %s:%d (%s)\nMesure      : toutes les %lu s\n",
                DEVICE_ID, MQTT_BROKER, MQTT_PORT, MQTT_TOPIC_DATA,
                (unsigned long)INTERVALLE_MESURE_S);

  pinMode(LED_BUILTIN, OUTPUT);
  digitalWrite(LED_BUILTIN, HIGH);
  dht.begin();
  chargerSeq();

  mqttClient.setServer(MQTT_BROKER, MQTT_PORT);
  mqttClient.setCallback(mqttCallback);
  mqttClient.setBufferSize(512);  // évite toute troncature du payload JSON

  WiFi.persistent(false);
  WiFi.mode(WIFI_STA);
  WiFi.hostname(NOM_HOTE);
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_SSID, WIFI_MOT_DE_PASSE);
  configTime(0, 0, "pool.ntp.org", "time.google.com", "time.cloudflare.com");

  Serial.printf("[WIFI] Connexion à « %s »", WIFI_SSID);
  uint32_t debut = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - debut < 20000) {
    delay(500);
    Serial.print('.');
  }
  Serial.println();
  derniereTentativeWifiMs = millis();

  serveurWeb.on("/", pageAccueil);
  serveurWeb.on("/mesure", pageMesure);
  serveurWeb.on("/etat", pageEtat);
  serveurWeb.onNotFound([]() { serveurWeb.send(404, "text/plain", "Essayez /mesure ou /etat"); });
  serveurWeb.begin();

  delay(1000);
}

void loop() {
  serveurWeb.handleClient();
  if (mdnsOk) MDNS.update();
  gererWifi();
  gererMqtt();

  if (millis() - derniereMesureMs >= attenteMesureMs) {
    derniereMesureMs = millis();
    bool ok = prendreMesure();
    attenteMesureMs = (ok ? INTERVALLE_MESURE_S : REESSAI_LECTURE_S) * 1000UL;
  }

  envoyerFileMqtt();
}
