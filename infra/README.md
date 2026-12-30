# Infrastructure AWS

Aucune ressource AWS n’est créée par ce dossier.

Le prototype local fournit le client statique et l’image Docker du serveur. Avant un preview, il faudra choisir et documenter une stratégie pour les ressources existantes inventoriées dans [`../docs/DEPLOIEMENT_AWS.md`](../docs/DEPLOIEMENT_AWS.md) :

- réutilisation avec mise à jour explicite de l’instance et de CloudFront ;
- ou création de ressources dédiées, sans réutiliser implicitement l’ancien état Terraform du dépôt Godot.

Le preview Amplify/EC2/CloudFront et toute production demandent une autorisation utilisateur séparée.
