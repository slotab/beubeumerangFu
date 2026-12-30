# Déploiement AWS — preview à autoriser séparément

## État inventorié

Inventaire réalisé en lecture seule avant l’implémentation locale :

- région configurée : `eu-north-1` ;
- instance EC2 `beumerang-foufou` de type `t3.micro`, arrêtée ;
- volume EBS gp3 chiffré de 20 Go encore attaché à cette instance ;
- security group Godot existant, port 80 limité au prefix list CloudFront et port 9080 limité à une IP ;
- distribution CloudFront `d2km9l87qgxqu2.cloudfront.net`, active pour le WSS, avec certificat CloudFront par défaut ;
- WAF CloudFront en mode observation et groupes de logs associés ;
- bucket S3 de logs CloudFront ;
- aucune application Amplify, aucun cluster ECS, aucun repository ECR et aucun load balancer.

L’origine CloudFront pointe vers l’ancien DNS EC2. Comme l’instance est arrêtée et n’a pas de DNS public courant, **la réutilisation doit être validée et mise à jour explicitement**. L’ancien état Terraform du dépôt Godot ne doit pas être réutilisé implicitement depuis ce nouveau monorepo.

## Prérequis et autorisations

1. AWS CLI authentifié et région confirmée dans AWS Settings ou `~/.aws/config`.
2. Budget et limites de dépense vérifiés.
3. Autorisation explicite de l’utilisateur pour chaque création ou modification de ressource.
4. Aucun secret AWS dans le dépôt, les logs ou les variables publiques du client.
5. Preview d’abord ; production uniquement après une confirmation distincte.

## Client statique

Le build local est produit par :

```sh
npm ci
npm run build -w @beumerang/shared
npm run build -w @beumerang/web
```

Le dossier à publier est `web/dist`. La configuration `amplify.jsonc` à la racine du monorepo décrit l’installation, le build et ce dossier de sortie. Le choix validé est Amplify Hosting avec un build précompilé. La commande de preview sera exécutée seulement après autorisation, par exemple `aws amplifygen3 deploy --prebuilt web/dist --env preview`, puis l’URL sera lue dans la sortie de la CLI.

Pour que le client connaisse le backend, définir `VITE_WEBSOCKET_URL` au moment du build avec l’URL WSS complète, par exemple `wss://DOMAIN/ws`. Ne pas exposer de secret dans cette variable.

## Serveur WebSocket

Le choix validé est EC2 + Docker pour le prototype. Le Dockerfile racine construit le serveur Node.js ; `docker-compose.yml` ajoute Nginx pour les upgrades WebSocket et des timeouts longs.

Avant toute modification des ressources existantes, préciser :

- si l’instance EC2 arrêtée est redémarrée ou si une nouvelle instance est demandée ;
- comment le nouveau monorepo et son image sont livrés à l’instance ;
- comment l’origine CloudFront est mise à jour vers le nouveau DNS ou une IP stable ;
- comment l’état d’infrastructure est importé ou recréé sans duplication ;
- si les ressources existantes sont conservées ou nettoyées après la démo.

Le security group doit limiter le port du proxy au prefix list CloudFront, ne pas exposer SSH en continu et ne pas laisser le port interne inutilement public. Pour une démo avec le domaine CloudFront fourni, le trajet viewer → CloudFront est chiffré mais l’origine peut rester en HTTP. Une production durcie nécessite un domaine personnalisé, ACM dans `us-east-1` et TLS sur l’origine.

## Validation du preview

Après autorisation et déploiement :

1. ouvrir la page preview en HTTPS sans erreur JavaScript ;
2. vérifier que le client affiche « Connecté » ;
3. tester deux navigateurs dans la même room ;
4. vérifier un tir, un kill, la fin d’un round et une déconnexion ;
5. contrôler les logs avec rétention limitée et champs sensibles masqués.

À la fin de la démo, demander explicitement si les ressources sont conservées ou nettoyées.

## Résultat du preview déployé

- Client HTTPS : https://preview-lf7u--beumerang-foufou-web.amplify.app
- WSS : `wss://d3kp759urqvopx.cloudfront.net/ws`
- Deployment Amplify : `cpce9qlcyn`, environnement `preview`, statut `SUCCEEDED` ; aucun deployment production.
- EC2 dédiée : `i-07789c608e0d86dd7`, en cours d’exécution, Systems Manager `Online`.
- CloudFront : `E27F9AYXRYXPLT`, statut `Deployed`.
- Tests validés avec Chromium : page HTTPS, solo, deux navigateurs « Connecté », tir et round, sans erreur JavaScript.
- Les nouvelles ressources sont conservées selon le choix validé. Les anciennes ressources n’ont pas été modifiées.
