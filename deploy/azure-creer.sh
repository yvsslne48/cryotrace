#!/usr/bin/env bash
# Crée le serveur Azure. À lancer dans Azure Cloud Shell (Bash) ou avec Azure CLI :
#   NOM=cryotrace-gi5 IP_ADMIN=1.2.3.4 CLE_SSH="ssh-ed25519 AAAA..." bash azure-creer.sh
# Tout est dans un seul groupe de ressources. Pour tout supprimer : az group delete -n cryotrace-rg
set -euo pipefail
: "${NOM:?Nom public du site, unique dans la région}" "${IP_ADMIN:?Adresse IP publique autorisée en SSH}" "${CLE_SSH:?Clé SSH publique}"
REGION=${REGION:-belgiumcentral}
TAILLE=${TAILLE:-Standard_B2als_v2}
G=cryotrace-rg; VM=cryotrace-vm
cd "$(dirname "$0")"

az group create -n $G -l "$REGION" -o none
az network nsg create -g $G -n $VM-nsg -l "$REGION" -o none
regle() { az network nsg rule create -g $G --nsg-name $VM-nsg -n "$1" --priority "$2" --protocol Tcp \
  --access Allow --source-address-prefixes "$3" --destination-port-ranges "${@:4}" -o none; }
regle ssh 100 "$IP_ADMIN" 22
regle site 110 Internet 80 443
regle capteur 120 Internet 1883
az vm create -g $G -n $VM -l "$REGION" --size "$TAILLE" --zone 1 --image Ubuntu2404 \
  --admin-username azureuser --ssh-key-values "$CLE_SSH" --authentication-type ssh \
  --nsg $VM-nsg --public-ip-sku Standard --public-ip-address-dns-name "$NOM" \
  --storage-sku StandardSSD_LRS --custom-data cloud-init.yml -o none
echo "Serveur prêt : $(az vm show -d -g $G -n $VM --query fqdns -o tsv)"
