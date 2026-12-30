# Infrastructure du preview AWS dédié

Cette configuration Terraform crée un preview isolé dans le nouveau monorepo. Elle ne réutilise ni le dépôt Godot ni son état Terraform, et ne modifie pas les ressources existantes.

## Ressources preview

- EC2 `t3.micro` Ubuntu 22.04 en `eu-north-1`, CPU credits `standard`, EBS gp3 chiffré de 20 Go et IP élastique.
- Rôle IAM et instance profile pour Systems Manager, avec la policy AWS managée `AmazonSSMManagedInstanceCore`, afin de diagnostiquer l’instance sans ouvrir SSH.
- Security group : port 80 uniquement depuis le prefix list CloudFront ; SSH reste fermé par défaut.
- CloudFront en `us-east-1` pour l’endpoint WSS, avec certificat CloudFront par défaut et `PriceClass_100`.
- WAF CloudFront en mode **Count**, avec règle de limitation de débit en observation.
- Groupe de logs WAF avec rétention de 7 jours et masquage des en-têtes `authorization` et `cookie`.
- Amplify Hosting déployé séparément pour le client statique en environnement `preview`.

L’instance clone le commit public `7b383e0e4a211d8da3fe59da1176cb2f831c5d53` du dépôt GitHub, installe Docker et démarre le serveur avec Docker Compose/Nginx. Aucun secret n’est présent dans le user data.

## Commandes

```sh
terraform -chdir=infra init
terraform -chdir=infra fmt -check
terraform -chdir=infra validate
terraform -chdir=infra plan
terraform -chdir=infra apply
```

`apply` ne doit être exécuté que dans le cadre du preview autorisé. La production exige une confirmation séparée. Le state Terraform local est ignoré par Git.

Les sorties fournissent notamment `websocket_url`. Pour builder le client avec ce backend :

```sh
VITE_WEBSOCKET_URL='wss://DOMAIN/ws' npm run build -w @beumerang/web
aws amplifygen3 deploy --prebuilt web/dist --env preview --app beumerang-foufou-web
```

Le compte était en plan Free avec des crédits restants lors de la préparation. Aucun budget AWS ni alerte de dépense n’a été créé. Les ressources sont conservées après les tests selon le choix validé ; `terraform destroy` ou toute suppression demande une confirmation explicite ultérieure.

## État appliqué et validé

- Instance : `i-07789c608e0d86dd7`, en cours d’exécution ; Systems Manager `Online`.
- CloudFront : `E27F9AYXRYXPLT`, statut `Deployed`.
- WSS : `wss://d3kp759urqvopx.cloudfront.net/ws`.
- Client Amplify : https://preview-lf7u--beumerang-foufou-web.amplify.app.
- Deployment Amplify : `cpce9qlcyn`, environnement `preview`, statut `SUCCEEDED` ; aucun deployment production.
- Tests Chromium : page HTTPS, solo, deux clients « Connecté » et tir/round validés sans erreur JavaScript.
- Policy de confiance IAM validée avec IAM Access Analyzer (`AWS::IAM::AssumeRolePolicyDocument`, aucun finding).

En cas de `502` au démarrage, vérifier d’abord si le build Docker est encore en cours avec Systems Manager :

```sh
aws ssm send-command --instance-ids i-07789c608e0d86dd7 --document-name AWS-RunShellScript --parameters '{"commands":["tail -160 /var/log/beumerang-web-deploy.log"]}'
```
