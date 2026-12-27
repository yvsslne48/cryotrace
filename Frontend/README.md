# CryoTrace

Interface Angular 20 en français pour le suivi de la température, de l’humidité et des incidents. Les pages utilisent PrimeNG, Lucide et Chart.js.

## Démarrage

Depuis le dossier contenant `package.json`, avec Node.js 22.12+ (branche 22) ou Node.js 24 et npm, exécutez les commandes suivantes.

```sh
npm ci
npm start
```

Ouvrez [localhost:4200](http://localhost:4200). Le serveur de développement utilise `proxy.conf.json` pour transmettre les requêtes `/api` à `http://127.0.0.1:8000`. Si votre API écoute ailleurs, modifiez la cible du proxy et redémarrez le serveur Angular.

L’écran de connexion et le changement de thème fonctionnent sans serveur applicatif. Les raccourcis de démonstration remplissent le formulaire avec les comptes du projet d’origine. L’authentification et les pages privées nécessitent votre API et les comptes correspondants. Ces identifiants de démonstration sont visibles dans le code client. Retirez les raccourcis et désactivez les comptes de démonstration avant une mise en production publique.

## Personnalisation

- `src/styles.scss` contient les couleurs, les polices et les composants communs. Les variantes sombres se trouvent dans `html.app-dark`.
- `src/app/app.config.ts` définit la palette de PrimeNG.
- `src/app/core/theme.service.ts` utilise le thème du système à la première visite. Le choix manuel reste enregistré sous `cryotrace_theme`.
- Les dossiers `src/app/layout` et `src/app/pages` regroupent les gabarits HTML, styles SCSS et composants TypeScript.
- `public` contient le symbole, le visuel alpin et les polices locales Inter et Instrument Serif, accompagnées de leurs licences.

Utilisez Ctrl+K ou ⌘K pour rechercher une page ou une action. Parcourez les résultats avec les flèches et validez avec Entrée.

## Vérification et compilation

```sh
npm test -- --watch=false --browsers=ChromeHeadless
npm run build
```

Les tests utilisent Chrome ou Chromium. La compilation produit le dossier `dist/Frontend/browser`. Le Dockerfile et la configuration Nginx d’origine restent disponibles pour le déploiement avec le service `backend`.
