# Folio — suivi académique personnel

Application auto-hébergée pour organiser quadrimestres, cours, chapitres et états d’avancement. Folio utilise une interface responsive en français, suit le thème clair/sombre du système et permet de choisir un thème mémorisé. Le logo clair/sombre, les favicons et l’icône tactile de l’application sont copiés dans `static/branding/` depuis le kit `folio-kit-web`. Cette première tranche couvre le premier lancement, les comptes, les quadrimestres, les cours et les chapitres, avec sauvegarde dans SQLite.

## Démarrage

Prérequis : Docker avec Docker Compose.

```sh
docker compose up -d --build
```

Ouvre ensuite `http://localhost:3000`. Au premier lancement, la page de configuration crée le premier compte, qui reçoit le rôle administrateur. Aucun fichier `.env`, jeton de bootstrap ou secret à générer n’est nécessaire. L’administrateur peut créer des comptes, choisir leur rôle, les désactiver ou réinitialiser leur mot de passe depuis **Comptes**.

Le port est publié sur `127.0.0.1` pour un proxy installé sur la machine hôte. Pour utiliser une origine HTTPS derrière ce proxy, définis `ORIGIN=https://suivi.example.net` dans `.env` ou dans l’environnement avant de lancer Compose ; le cookie de session sera alors marqué `Secure`. Le fuseau par défaut est `Europe/Brussels` et peut être remplacé par `APP_TIMEZONE`.

La base se trouve dans le volume Docker local `app-data`. `docker compose down` conserve les données ; `docker compose down -v` supprime aussi le volume et toutes les données. Crée une sauvegarde cohérente du volume avant une mise à jour de schéma. Les commandes d’export et de sauvegarde intégrées restent à développer.

## Mise à jour sur TrueNAS

Le script `scripts/update-truenas.sh` récupère la branche `main`, reconstruit le service `app` avec le projet Compose TrueNAS existant, puis affiche son état et ses derniers journaux. Il gère aussi la première exécution si le dossier source n’est pas encore un clone Git : la copie actuelle est renommée en sauvegarde avant le clonage.

Pour chaque mise à jour :

```sh
sudo /mnt/SSD-storage/Apps/Folio/update-folio.sh
```

Le compte TrueNAS qui lance `sudo` doit pouvoir cloner le dépôt GitHub par SSH. Le script s’appuie sur le conteneur `ix-folio-app-1`, le projet Compose `ix-folio` et le service `app` de cette installation. Les migrations SQL s’exécutent au démarrage de l’application ; le volume `/data` n’est pas supprimé.

Le premier compte se crée dans l’interface, donc termine cette étape avant d’exposer l’application à d’autres utilisateurs du réseau. Le port local par défaut limite cette exposition initiale.

## Comptes et données personnelles

Chaque compte a ses propres quadrimestres, cours, chapitres et sessions. Les requêtes et mutations vérifient le propriétaire côté serveur. Le rôle administrateur ouvre uniquement la gestion des comptes ; il ne donne pas accès aux cours des autres utilisateurs.

Un compte désactivé ne peut plus se connecter et ses sessions sont invalidées. Ses données restent conservées. Il faut conserver au moins un administrateur actif ; l’administrateur connecté ne peut pas se désactiver ni retirer son propre rôle.

L’initialisation n’utilise aucun jeton de bootstrap, et l’application n’expose pas de jeton d’API. Comme toute connexion web, l’authentification utilise un cookie de session opaque : seul son hachage est stocké dans SQLite. Le cookie est HttpOnly, SameSite=Lax, expire après 14 jours et est invalidé à la déconnexion. Les mots de passe sont hachés avec `scrypt` et un sel aléatoire ; après cinq échecs de connexion, le compte est verrouillé pendant 15 minutes.

## Périmètre de cette tranche

- Création web du premier administrateur, connexion et gestion locale des utilisateurs.
- Création, sélection et modification d’un quadrimestre avec validation des dates, phase actuelle et progression temporelle. Les dates de pré-blocus sont facultatives; elles forment une paire comprise entre le début du quadrimestre et le début du blocus.
- Création et modification des cours et des chapitres ; modification indépendante des états « vu au cours », « notes prêtes » et « étudié », avec dates.
- Affichage compact de trois anneaux de progression par cours et d’une synthèse globale sur tous les chapitres du quadrimestre sélectionné. Chaque pourcentage compte les chapitres terminés parmi les chapitres renseignés pour cet axe; un état « en cours » ne compte pas comme terminé et un cours vide n’affiche pas de faux 0 %.
- Migrations SQL versionnées, mise à niveau des données de l’ancien compte propriétaire, SQLite sur volume et tests unitaires/intégration.
- Aucun jeu de démonstration ni donnée fictive injectée.

La demande actuelle de plusieurs utilisateurs remplace ici la proposition initiale des documents de spécification, qui décrivait un propriétaire unique. Les exigences fonctionnelles confirmées restent la structure quadrimestre → cours → chapitres, les trois états indépendants, leurs dates et la persistance.

Valeurs par défaut proposées appliquées : interface française, trois états (`not_started`, `in_progress`, `done`), pourcentages indépendants par axe fondés sur les chapitres terminés renseignés, sessions locales avec `scrypt`, fuseau `Europe/Brussels`, mot de passe d’au moins 8 caractères et verrouillage après cinq tentatives erronées. Les dates de pré-blocus sont facultatives mais doivent être renseignées ensemble; lorsqu’elles existent, la phase « Pré-blocus » est affichée sur cette période. Les crédits restent informatifs. Les fonctionnalités non encore livrées incluent l’archivage et la suppression des quadrimestres, la modification et la suppression des cours, le plan incomplet, les objectifs, les projets et tâches, les calendriers, l’export/import et les sauvegardes intégrées. Les exclusions restent en vigueur : pas d’IA, de stockage de supports ou d’éditeur documentaire riche.

L’architecture reste un seul service applicatif et une base SQLite locale. Aucun service ou package significatif n’a été ajouté pour la gestion des utilisateurs. Le CSS natif et les migrations SQL explicites sont conservés au lieu d’ajouter Tailwind ou Drizzle Kit ; Drizzle ORM continue de fournir les accès SQL typés.

## Développement

Prérequis : Node.js 24.22.1 ou plus récent dans la ligne 24, npm et une toolchain native pour `better-sqlite3` si aucun binaire précompilé n’est disponible.

```sh
npm install
npm run dev
```

En développement, la base par défaut est `./data/app.sqlite`. Les migrations s’exécutent avant le serveur. `npm run db:migrate` les applique sans lancer l’application.

Commandes de contrôle :

```sh
npm run check
npm test
npm run build
```

Les tests couvrent les transitions d’états et dates, le hachage de mot de passe, les sessions par compte, les migrations d’une base vierge et d’une base propriétaire existante, les contraintes SQLite et la persistance après fermeture/réouverture. Le build Docker exécute les contrôles et tests avant de construire l’image runtime.

## Limites de vérification connues

Les versions directes sont épinglées dans `package.json`, et `@sveltejs/adapter-node` reste une dépendance de build uniquement. Les commandes `npm run check`, `npm test` et `npm run build` sont les contrôles locaux prévus. Le build d’image Docker et un redémarrage réel avec volume doivent aussi être vérifiés dans un environnement où le socket OrbStack/Docker est accessible.
