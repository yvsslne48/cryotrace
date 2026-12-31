# Mettre CryoTrace en ligne sur Azure

Un seul serveur Ubuntu fait tourner les mêmes conteneurs qu'en local, plus Caddy qui fournit le HTTPS.

| Port | Usage | Ouvert à |
|---|---|---|
| 443, 80 | Site web (HTTPS, le HTTP est redirigé) | Tout le monde |
| 1883 | Mesures du capteur (MQTT, mot de passe obligatoire) | Tout le monde |
| 22 | Administration du serveur (clé SSH) | Votre adresse IP |

## Étapes

1. Créer une clé sur ce PC : `ssh-keygen -t ed25519 -f ~/.ssh/cryotrace`
2. Créer le serveur : `deploy/azure-creer.sh` (options en tête du fichier).
3. Envoyer l'application : `bash deploy/envoyer.sh <adresse du serveur>`
4. Lire les mots de passe créés : `ssh -i ~/.ssh/cryotrace azureuser@<adresse> cat cryotrace/.env.prod`
5. Capteur : dans `DHT/config.h`, mettre l'adresse du serveur dans `MQTT_BROKER`, `capteur` dans `MQTT_USER`
   et la valeur de `CAPTEUR_PASSWORD` dans `MQTT_PASS`, puis téléverser de nouveau le programme.

Le port 22 n'accepte que l'adresse IP indiquée à la création. Si elle change, la mettre à jour dans le portail Azure
(`cryotrace-vm-nsg`, règle `ssh`) avant de relancer `envoyer.sh`.

Serveur actuel : https://cryotrace-gi5.belgiumcentral.cloudapp.azure.com (Belgique, `Standard_B2als_v2`, 4 Go).

## Différences avec la version locale

- Mots de passe aléatoires ; les comptes de démonstration (`tech123`, etc.) ne marchent pas et leurs boutons sont cachés.
- `/api/post` demande d'être connecté ; RabbitMQ refuse les connexions anonymes.
- La base commence vide. Pour recevoir e-mails et messages Telegram, ajouter les variables de
  `Backend/.env.exemple` dans `.env.prod`, puis relancer `deploy/installer.sh`.

Limite connue : le MQTT du capteur n'est pas chiffré. Son compte ne permet que d'envoyer des mesures et de lire la commande de la LED.

## Arrêter les frais

`az vm deallocate -g cryotrace-rg -n cryotrace-vm` met le serveur en pause (disque et adresse IP restent facturés).
`az group delete -n cryotrace-rg` supprime tout, données comprises.
