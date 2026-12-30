#!/usr/bin/env bash
# S'exécute sur le serveur, dans le dossier du projet : bash deploy/installer.sh mon-adresse.exemple.com
# Peut être relancé sans danger : les secrets et les données existants sont gardés.
set -euo pipefail
cd "$(dirname "$0")/.."
F=.env.prod
if [ ! -f "$F" ]; then
  : "${1:?Donnez l adresse du site, ex. : bash deploy/installer.sh cryotrace-gi5.belgiumcentral.cloudapp.azure.com}"
  s() { openssl rand -hex "$1"; }
  ( umask 077; cat > "$F" <<X
DOMAINE=$1
DJANGO_SECRET_KEY=$(s 32)
RABBITMQ_PASSWORD=$(s 16)
CAPTEUR_PASSWORD=$(s 10)
COLDCHAIN_MDP_ADMIN=$(s 6)
COLDCHAIN_MDP_TECH=$(s 6)
COLDCHAIN_MDP_MANAGER=$(s 6)
COLDCHAIN_MDP_CEO=$(s 6)
X
  )
  echo "Secrets créés dans $F"
fi
dc() { docker compose --env-file "$F" -f docker-compose.prod.yml "$@"; }
dc up -d --wait --wait-timeout 300 "${@:2}"

# Compte MQTT du capteur : il ne peut qu'envoyer ses mesures et lire la commande de la LED.
MDP=$(grep '^CAPTEUR_PASSWORD=' "$F" | cut -d= -f2)
ctl() { dc exec -T rabbitmq rabbitmqctl -q "$@"; }
if ctl list_users | grep -q '^capteur'; then ctl change_password capteur "$MDP"; else ctl add_user capteur "$MDP"; fi
ctl set_permissions capteur '^mqtt-subscription-.*$' '^(amq\.topic|mqtt-subscription-.*)$' '^(amq\.topic|mqtt-subscription-.*)$'
ctl set_topic_permissions capteur amq.topic '^iot\.dht11\.data$' '^iot\.esp8266\.led$'
dc ps --format '{{.Service}} : {{.Status}}'
echo "Prêt : https://$(grep '^DOMAINE=' "$F" | cut -d= -f2)  (mots de passe dans $F)"
