#!/usr/bin/env bash
# Depuis ce PC (Git Bash, Docker lancé) : construit l'application, l'envoie au serveur et la démarre.
#   bash deploy/envoyer.sh cryotrace-gi5.belgiumcentral.cloudapp.azure.com [clé SSH privée]
# À relancer après chaque modification du code. Les données et mots de passe du serveur sont gardés.
set -euo pipefail
cd "$(dirname "$0")/.."
SITE=${1:?Donnez l adresse du serveur}
CLE=${2:-$HOME/.ssh/cryotrace}
srv() { ssh -i "$CLE" -o StrictHostKeyChecking=accept-new "azureuser@$SITE" "$@"; }
docker build -q -t cryotrace-backend Backend
docker build -q -t cryotrace-frontend Frontend
srv 'cloud-init status --wait >/dev/null; mkdir -p ~/cryotrace'
docker save cryotrace-backend cryotrace-frontend | gzip | srv 'gunzip | docker load'
tar czf - docker-compose.prod.yml deploy | srv 'tar xzf - -C ~/cryotrace'
srv "cd ~/cryotrace && bash deploy/installer.sh $SITE"
