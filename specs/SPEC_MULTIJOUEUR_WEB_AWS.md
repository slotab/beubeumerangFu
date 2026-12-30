# Specification — Beumerang Foufou Web multijoueur sur AWS

## 1. Objet

Définir un prototype de jeu 2D multijoueur jouable dans un navigateur, avec un serveur de jeu autoritaire et un déploiement AWS reproductible.

Ce document est destiné à une **nouvelle session de développement**. Il ne demande pas de modifier le prototype Godot existant. Le Godot actuel sert de référence pour les règles de jeu et les valeurs d’équilibrage.

## 2. Contexte et priorités validées

- Jeu d’arène 2D vu de dessus, inspiré du boomerang.
- Multijoueur compétitif en **action temps réel**.
- Client à développer principalement en **JavaScript/TypeScript**.
- Priorité : **performance temps réel**, puis simplicité de déploiement.
- Le backend n’a pas de contrainte imposée ; choisir l’architecture la plus adaptée au prototype.
- Le résultat doit pouvoir être déployé sur **AWS**.
- L’instance EC2 du prototype Godot a été arrêtée et l’application Amplify précédente a été supprimée. La nouvelle session doit inventorier les ressources AWS existantes avant de créer ou réutiliser quoi que ce soit.
- Région de référence : **eu-north-1**, à confirmer dans AWS Settings ou la configuration AWS locale.

## 3. Périmètre

### Inclus dans le prototype

- Menu avec nom du joueur et choix **Solo** ou **En ligne**.
- Arène 2D, déplacement, visée à la souris et lancer de boomerang.
- Cibles, score, vagues et retour automatique du boomerang.
- Multijoueur compétitif avec serveur autoritaire.
- Connexion WebSocket sécurisée (`wss://`) lorsque le client est servi en HTTPS.
- Build web statique et image Docker du serveur.
- Déploiement de démonstration sur AWS avec documentation et tests.

### Exclus du premier prototype

- Comptes utilisateurs, base de données et persistance des scores.
- Matchmaking avancé, classements mondiaux ou récompenses.
- Application mobile native.
- Serveur autoritaire exécuté dans le navigateur.
- Migration obligatoire du code Godot existant vers un autre langage.
- Domaine personnalisé, certificat ACM et TLS de bout en bout, sauf si le propriétaire du projet les demande explicitement pour la production.

## 4. Architecture technique recommandée

### Choix principal

- **Client :** Phaser 3 + TypeScript, avec un build statique Vite ou équivalent.
- **Serveur :** Node.js + TypeScript + WebSocket, avec une simulation autoritaire.
- **Partage :** types et constantes de protocole dans un package commun si un monorepo npm est choisi.
- **Conteneur :** Dockerfile et Docker Compose pour le serveur.
- **Front AWS :** Amplify Hosting pour un déploiement statique simple, ou S3 + CloudFront si une infrastructure plus explicite est préférée.
- **Backend AWS pour le prototype :** EC2 + Docker, derrière un reverse proxy WebSocket et CloudFront pour obtenir une URL `wss://`.
- **Alternative backend :** ECS Fargate + load balancer compatible WebSocket, si l’équipe préfère des conteneurs managés. Ne pas choisir Lambda/API Gateway pour transporter directement ce protocole WebSocket brut.

### Pourquoi ce choix

Phaser est adapté au rendu 2D et TypeScript correspond aux préférences du développeur. Un serveur Node.js autoritaire donne le contrôle nécessaire sur les ticks, les collisions, les scores et le protocole. EC2 + Docker est suffisamment simple pour un prototype WebSocket longue durée et réutilise une architecture déjà éprouvée dans le projet.

Colyseus peut être évalué comme alternative si la priorité devient la vitesse de développement plutôt que le contrôle fin du réseau. Ce choix doit être confirmé avant l’implémentation.

## 5. Règles de gameplay de référence

Reprendre les règles du prototype Godot comme point de départ, sauf demande contraire :

- Zone de jeu de référence : `1280 × 720`.
- Arène : rectangle `(36, 96, 1208, 560)` dans le repère Godot d’origine.
- Joueur : rayon `18`, vitesse `270` unités/seconde.
- Boomerang : rayon `13`, vitesse aller `650`, vitesse retour `720`, distance maximale `430`.
- Cible : rayon `18`, **100 points** par cible touchée.
- Huit cibles au départ, disposées selon les proportions du prototype.
- Le boomerang ne peut pas être relancé pendant son vol.
- Il touche les cibles pendant les trajets aller et retour, puis revient au joueur.
- Quand toutes les cibles sont inactives, passer à la vague suivante après un court délai.
- PvP : recul du joueur touché et **0,8 seconde d’invulnérabilité** ; ne pas supprimer le joueur.
- Limite proposée : **6 joueurs** par partie pour rester proche de la référence. Le multijoueur en ligne est une adaptation du prototype, pas une fonctionnalité documentée du jeu original.

### Référence Boomerang Fu et adaptation au prototype

La référence identifiée est **Boomerang Fu**, développé et publié par **Cranky Watermelon**. Les sources publiques le présentent comme un jeu de party avec physique, vu de dessus, où des personnages thématiques alimentaires utilisent des boomerangs.

| Mécanique documentée | Adaptation proposée pour ce prototype |
| --- | --- |
| Lancer le boomerang ou l’utiliser en mêlée ; un boomerang tombé par terre peut être rappelé. Les tirs peuvent être déviés ou courbés autour d’un obstacle. | **MVP :** lancer et retour automatique du boomerang, avec rappel manuel si un obstacle l’immobilise. **Phase 2 :** mêlée, déviation et tirs courbes. |
| Multijoueur local jusqu’à **6 joueurs**, solo contre IA et modes Free for All, Teams, Golden Boomerang et Hide & Seek. | **MVP :** une room en ligne en free-for-all, maximum 6 joueurs, et un mode solo simple. **Phase 2 :** équipes, Golden Boomerang et Hide & Seek. Le multijoueur en ligne est une adaptation du prototype. |
| Plus de **30 arènes**, avec plateformes mobiles, parois coulissantes, rouleaux et autres pièges. | **MVP :** une arène simple sans piège complexe. **Phase 2 :** arènes supplémentaires et pièges synchronisés par le serveur. |
| Power-ups ramassables, jusqu’à **3 empilés** ; le feu et la glace ne sont pas compatibles entre eux. | **Phase 2 uniquement :** quelques power-ups simples et leur synchronisation. Ne pas inclure tous les power-ups dans le MVP. |
| Le score peut récompenser le dernier joueur debout ou chaque kill, selon la configuration. | **Écart à trancher :** le prototype Godot actuel utilise des cibles à 100 points et un PvP avec invulnérabilité. Conserver ces règles pour valider le MVP, ou choisir une adaptation fidèle avec rounds et éliminations. |

Les détails des power-ups et des modes sont issus d’une source secondaire ; les mécaniques principales sont confirmées par le site officiel et Nintendo. S’inspirer des mécaniques n’autorise pas à reproduire les personnages, les arènes, les graphismes, les noms ou le code du jeu commercial.

### Contrôles

- `WASD` ou flèches : déplacement.
- Souris : visée.
- Clic gauche ou `Espace` : lancer le boomerang.
- `R` : réinitialiser le mode solo.
- `Échap` : retour au menu en ligne.

Les valeurs exactes peuvent être ajustées pendant le prototype, mais les changements doivent être centralisés dans des constantes partagées client/serveur.

## 6. Modèle multijoueur

### Autorité et rooms

- Le serveur est l’unique autorité pour les positions validées, les collisions, les tirs, les cibles, les vagues et les scores.
- Le client envoie des intentions (`input`, `throw`), jamais un score ou une position faisant foi.
- Une room correspond à une partie. Pour le prototype, une room par défaut suffit ; le matchmaking peut venir plus tard.
- À la connexion, le serveur attribue un identifiant de joueur, l’arène et l’état initial.
- À la déconnexion, retirer le joueur de la simulation après un court délai de grâce ou immédiatement selon le choix validé.

### Fréquences de référence

- Simulation serveur : **60 Hz**.
- Entrées client → serveur : **30 Hz**.
- Snapshots serveur → clients : **20 Hz**.
- Interpolation côté client entre les snapshots pour lisser le rendu.
- La prédiction client complète est une optimisation de phase 2, pas un prérequis du premier prototype.

### Messages minimaux

Prévoir un protocole versionné avec au minimum :

- `join` : nom du joueur et identifiants de room si nécessaire.
- `welcome` : identifiant joueur, room et état initial.
- `input` : direction normalisée et visée.
- `throw` : direction demandée.
- `snapshot` : joueurs, boomerangs, cibles, vague et scores.
- `event` : messages utilisateur et événements de jeu.
- `ping` / `pong` : mesure de latence et détection de connexion morte.

JSON est acceptable pour la première version lisible. Un format binaire ou des deltas peuvent être introduits après validation des performances, sans changer les règles du jeu.

### État synchronisé

Chaque snapshot doit permettre de reconstruire au minimum :

- identifiant, nom, position, visée, couleur, score et invulnérabilité de chaque joueur ;
- position, rotation et état de chaque boomerang ;
- position, couleur et état actif de chaque cible ;
- numéro de vague et score local.

## 7. Organisation proposée du dépôt

À adapter à l’organisation choisie, sans imposer une architecture trop lourde :

```text
web/                 Client Phaser + TypeScript
server/              Serveur Node.js + TypeScript autoritaire
shared/              Types, constantes et schéma du protocole
infra/               Terraform et configuration AWS
docs/                Specification et guides de déploiement
```

Si le dépôt Godot doit rester intact, créer une branche ou un dossier de travail distinct et l’indiquer clairement dans la nouvelle session.

## 8. Tests et critères d’acceptation

### Solo

- Le jeu se lance dans un navigateur moderne.
- Les contrôles et le retour du boomerang fonctionnent.
- Une cible rapporte exactement 100 points.
- La vague suivante commence lorsque toutes les cibles sont inactives.
- Les tests unitaires des règles passent.

### Multijoueur local

- Deux clients navigateur se connectent au même serveur.
- Les deux joueurs sont visibles et leurs positions sont synchronisées.
- Un tir valide modifie l’état autoritaire et peut toucher une cible ou un autre joueur.
- Le score est identique sur les clients après synchronisation.
- Le PvP applique le recul et les 0,8 secondes d’invulnérabilité.
- Une déconnexion nettoie correctement le joueur.
- Un test d’intégration automatisé avec deux clients passe.

### Build et AWS

- `npm ci`, les tests et `npm run build` passent localement.
- L’image Docker du serveur se construit et démarre.
- Le client statique est déployé dans un environnement **preview** AWS.
- La page preview est accessible en HTTPS sans erreur JavaScript.
- Le client preview se connecte en `wss://` au backend et affiche « Connecté ».
- Le déploiement de production n’est effectué qu’avec une confirmation explicite séparée.
- Les ressources AWS sont inventoriées, documentées et leur conservation ou nettoyage est validé par l’utilisateur.

## 9. Deployment AWS proposé

### Prérequis

- AWS CLI authentifié et région confirmée.
- Vérification des ressources existantes avant toute création.
- Aucune ressource AWS, aucun déploiement de production et aucune suppression sans autorisation explicite.
- Ne pas afficher ou committer de secrets AWS dans le dépôt.

### Client statique

1. Construire le client avec la commande du projet choisi.
2. Publier le dossier de build avec Amplify Gen 3 en `--prebuilt`, ou avec S3 + CloudFront.
3. Récupérer les URL uniquement depuis la sortie de la CLI AWS.
4. Tester d’abord `preview`, puis demander séparément la confirmation de `production`.

### Serveur WebSocket

1. Construire une image Docker du serveur Node.js.
2. Déployer le conteneur sur EC2 pour le prototype, ou sur ECS Fargate si ce choix est validé.
3. Exposer le WebSocket via un reverse proxy compatible Upgrade/Connection et des timeouts adaptés.
4. Pour une page HTTPS, utiliser `wss://`, jamais `ws://` en mixed content.
5. Restreindre les security groups : ne pas laisser SSH ouvert en continu et ne pas exposer inutilement le port interne du jeu.
6. Pour une démonstration avec le domaine CloudFront fourni, documenter que le trajet CloudFront → origine peut rester en HTTP. Pour une production durcie, prévoir un domaine personnalisé, ACM dans `us-east-1` et TLS sur l’origine.

### Sécurité et coûts

- WAF en mode **Count** au départ, puis passage en **Block** seulement après revue du trafic.
- Logs avec rétention limitée et masquage des champs sensibles.
- Instance de petite taille pour le prototype, avec arrêt lorsqu’elle n’est plus nécessaire.
- Demander à la fin si les ressources doivent être conservées ou nettoyées.

## 10. Points à valider au démarrage de la nouvelle session

1. Confirmer **Phaser + serveur WebSocket custom** contre **Phaser + Colyseus**.
2. Confirmer le dépôt/branches à utiliser et si le Godot existant doit rester intact.
3. Choisir Amplify ou S3 + CloudFront pour le client.
4. Choisir EC2 ou ECS Fargate pour le serveur.
5. Confirmer si les valeurs de gameplay Godot sont reprises telles quelles.
6. Définir si la démonstration AWS utilise le domaine CloudFront fourni ou si un domaine personnalisé est indispensable.
7. Confirmer la région AWS, le budget et les autorisations avant toute création de ressource.
8. Trancher entre les cibles à 100 points du prototype actuel et un système de rounds/kills inspiré de Boomerang Fu.

## 11. Règle de conduite pour la session suivante

Commencer par relire ce document et inventorier l’état local et AWS. Présenter les choix ouverts avant l’implémentation. Ne pas supprimer les ressources existantes, ne pas déployer en production et ne pas créer de ressources facturées sans autorisation explicite de l’utilisateur.

## Sources consultées

- [Site officiel Boomerang Fu](https://www.boomerangfu.com/) — présentation du jeu, power-ups, modes et contenu.
- [Boomerang Fu sur Nintendo](https://www.nintendo.com/us/store/products/boomerang-fu-switch/) — jusqu’à 6 joueurs, rappel des boomerangs, déviation, tirs courbes, arènes et pièges.
- [Boomerang Fu sur Steam](https://store.steampowered.com/app/965680/Boomerang_Fu/) — développeur/éditeur, date de sortie et fonctionnalités multijoueur local.
- [Boomerang Fu — Wikipedia](https://en.wikipedia.org/wiki/Boomerang_Fu) — source secondaire pour le détail des power-ups, des scores et des modes de jeu.
