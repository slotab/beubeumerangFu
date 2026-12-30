# Beumerang Foufou — prototype web multijoueur

Prototype 2D jouable dans un navigateur, inspiré du boomerang, avec un serveur autoritaire Node.js. Le prototype Godot existant dans le dossier frère n’est pas modifié.

## Règles du MVP

- **Solo :** huit cibles, 100 points par cible, retour automatique du boomerang et vague suivante lorsque toutes les cibles sont inactive.
- **En ligne :** une room free-for-all de six joueurs maximum. Une vie par round, un touché PvP élimine, le dernier joueur debout gagne le round et marque un point de round. Les kills sont comptés séparément. Ce format remplace volontairement le PvP Godot avec recul/invulnérabilité ; le solo conserve ses règles.
- **Forfait :** si un adversaire se déconnecte pendant un round, le dernier joueur restant remporte le round.
- **Déconnexion :** le joueur et son boomerang sont retirés immédiatement à la fermeture de la connexion. La reprise de session avec le même identifiant n’est pas incluse dans le MVP.
- **Contrôles :** WASD/flèches pour se déplacer, souris pour viser, clic gauche/Espace/E pour lancer, R pour réinitialiser le solo, Échap pour revenir au menu.

Les valeurs de gameplay sont centralisées dans `shared/src/constants.ts`.

## Prérequis

- Node.js 22 ou supérieur et npm.
- Docker avec Compose pour le test conteneurisé (facultatif pour le développement local).

## Installation et développement

```sh
npm ci
npm run dev:server
```

Dans un second terminal :

```sh
npm run dev:web
```

Les scripts racine construisent d’abord `shared`. Pour les commandes workspace directes (`npm run dev -w ...` ou `npm start -w ...`), exécuter d’abord `npm run build`.

- Client : <http://localhost:5173>
- Serveur WebSocket : `ws://127.0.0.1:9080/ws`
- Santé HTTP : <http://127.0.0.1:9080/health>

Pour le mode en ligne, saisir cette URL WebSocket dans le menu. En production, utiliser obligatoirement `wss://` si la page est servie en HTTPS.

## Tests et builds

```sh
npm test
npm run typecheck
npm run build
```

Les tests couvrent les règles partagées (score, retour du boomerang, vagues, PvP) et un test d’intégration réel avec deux clients WebSocket (synchronisation, tir, round et déconnexion).

## Docker Compose

```sh
docker compose up --build
```

Le proxy Nginx écoute sur les ports 80 et 9080. Le client peut alors utiliser `ws://127.0.0.1:9080/ws` ou `ws://127.0.0.1/ws`. Le conteneur expose aussi `/health` sur le port interne 9080.

## Organisation

```text
shared/   Constantes, types, protocole et moteur de règles pur
server/   Serveur HTTP/WebSocket autoritaire et tests d’intégration
web/      Client Phaser, menu, rendu et interpolation
deploy/   Configuration Nginx du proxy WebSocket
infra/    Infrastructure Terraform du preview AWS dédié
docs/     Guide de déploiement et références
```

## AWS

Le guide [Deployment AWS](docs/DEPLOIEMENT_AWS.md) documente l’inventaire et les prérequis.

### Preview AWS validé

- Client : https://preview-lf7u--beumerang-foufou-web.amplify.app
- WebSocket sécurisé : `wss://d3kp759urqvopx.cloudfront.net/ws`
- Deployment Amplify `preview` : `cpce9qlcyn` (`SUCCEEDED`)

Le preview dédié utilise Amplify, EC2 + Docker/Nginx et CloudFront/WAF. Les tests HTTPS, solo et multijoueur avec deux navigateurs ont été validés sans erreur JavaScript. **Aucune production n’a été déployée.** Les ressources du preview sont conservées selon le choix validé ; toute suppression demande une confirmation explicite.
