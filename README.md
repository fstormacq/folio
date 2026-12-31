# Folio — suivi académique personnel

Application auto-hébergée pour organiser quadrimestres, cours, chapitres et états d’avancement. Folio utilise une interface responsive en français, suit automatiquement le mode clair ou sombre de l’appareil. Le logo clair/sombre, les favicons et l’icône tactile de l’application sont copiés dans `static/branding/` depuis le kit `folio-kit-web`. Elle couvre le premier lancement, les comptes, les quadrimestres, les cours, les chapitres, les examens et un plan d’étude automatique, avec sauvegarde dans SQLite.

## Démarrage

Prérequis : Docker avec Docker Compose.

```sh
docker compose up -d --build
```

Ouvre ensuite `http://localhost:3000`. Au premier lancement, la page de configuration crée le premier compte, qui reçoit le rôle administrateur. Aucun fichier `.env`, jeton de bootstrap ou secret à générer n’est nécessaire. L’administrateur peut créer des comptes, choisir leur rôle, les désactiver, réinitialiser leur mot de passe ou les supprimer (avec toutes leurs données) depuis **Comptes**.

Le port est publié sur `127.0.0.1` pour un proxy installé sur la machine hôte. Pour utiliser une origine HTTPS derrière ce proxy, définis `ORIGIN=https://suivi.example.net` dans `.env` ou dans l’environnement avant de lancer Compose ; le cookie de session sera alors marqué `Secure`. Définis aussi `ADDRESS_HEADER=X-Forwarded-For` si le proxy écrase cet en-tête avec l’adresse du client : sans cela, tous les visiteurs partagent l’adresse du proxy pour la limite de connexion. Le fuseau par défaut est `Europe/Brussels` et peut être remplacé par `APP_TIMEZONE`.

La base se trouve dans le volume Docker local `app-data`. `docker compose down` conserve les données ; `docker compose down -v` supprime aussi le volume et toutes les données. Avant d’appliquer une migration, l’application copie la base dans `/data/backups` et garde les 5 dernières copies. Elles sont dans le même volume : elles ne protègent ni d’un `down -v`, ni d’une panne de disque.

## Développement

```sh
npm install
npm run dev
```

`npm run dev` ouvre un **bac à sable** : une base séparée (`data/sandbox.sqlite`) remplie de données fictives et connectée sans mot de passe. Elle contient trois quadrimestres (en blocus, en période de cours, terminé), avec des dates calculées à partir du jour de création. `npm run dev:reset` la recrée. L’IA y est activée et utilise l’Ollama de la machine (`http://localhost:11434`) s’il tourne. La connexion automatique n’existe pas dans une version de production.

`npm run dev:data` démarre sur la base habituelle (`data/app.sqlite` ou `DATABASE_PATH`), avec la connexion normale.

## Mise à jour sur TrueNAS

Une seule commande met Folio à jour :

```sh
sudo /mnt/SSD-storage/Apps/Folio/update-folio.sh
```

Le script `scripts/update-truenas.sh` :

1. récupère `main`, et s’arrête là si cette version est déjà en place ;
2. construit la nouvelle image et lance les tests pendant que Folio reste disponible ;
3. arrête Folio, puis sauvegarde et vérifie la base dans `/mnt/SSD-storage/Apps/Folio/backups` (10 sauvegardes gardées) ;
4. démarre la nouvelle version et vérifie qu’elle répond.

Si la bascule échoue ou est interrompue, il remet seul l’ancienne version et, si la nouvelle a démarré, la base sauvegardée. Une version qui a échoué au démarrage n’est pas réessayée, sauf avec `--force`. Utilise aussi `--force` pour redéployer la version en place, par exemple après un déploiement fait depuis l’interface TrueNAS.

Pour installer ou remplacer le script (une seule fois : il exécute ensuite toujours la version du dépôt) :

```sh
sudo curl -fsSL https://raw.githubusercontent.com/fstormacq/folio/main/scripts/update-truenas.sh -o /mnt/SSD-storage/Apps/Folio/update-folio.sh
sudo chmod 755 /mnt/SSD-storage/Apps/Folio/update-folio.sh
```

Le propriétaire du dossier source doit pouvoir récupérer le dépôt sans mot de passe. Le script peut aussi être planifié dans TrueNAS (tâche cron, utilisateur `root`). Il s’appuie sur le conteneur `ix-folio-app-1`, le projet Compose `ix-folio` et le service `app`. Les sauvegardes restent sur le même serveur : réplique ce dossier ailleurs pour couvrir une panne de disque.

Le premier compte se crée dans l’interface, donc termine cette étape avant d’exposer l’application à d’autres utilisateurs du réseau. Le port local par défaut limite cette exposition initiale.

## IA locale (facultatif)

Folio peut générer des messages d’encouragement pour les examens et analyser les cours avec un modèle de langage local. Ollama tourne comme service Compose séparé (`ollama`), sans port publié : il n’est joignable que depuis le réseau interne Compose, et rien ne quitte le réseau local.

La fonction est désactivée tant que `OLLAMA_URL` n’est pas défini (`compose.yaml` le fixe à `http://ollama:11434` par défaut ; `AI_MODEL` donne le modèle par défaut). Même configurée, elle reste éteinte tant qu’un administrateur ne l’a pas activée dans la page **Réglages IA** (`/admin/ia`), où il choisit un modèle pour les messages d’examen et un autre pour l’analyse des cours. Cette page permet aussi de télécharger un modèle (et d’annuler le téléchargement), de gérer les modèles installés (taille, détails, mise à jour, suppression, espace total occupé), de comparer deux modèles sur le même échantillon fictif, de les tester et de vider le cache IA. Supprimer un modèle utilisé renvoie la fonction concernée au modèle par défaut.

La fonction **Suggestion du jour** laisse l’IA choisir et ordonner les tâches de « Que faire aujourd’hui ». Folio garde la main : il impose les révisions, retire ce qui dépasse la journée et écrit les raisons. Elle est désactivée par défaut, car sur 10 journées fictives (3 essais chacune), les petits modèles ne font pas mieux que les règles : `granite4.2:3b-q4_K_M` donne la même liste 25 fois sur 30, `qwen3.5:2b-q4_K_M` 24 fois, et `ministral-3:3b` ne commence par l’examen le plus proche que 15 fois sur 30. Pour refaire la mesure : `AI_EVAL=<modèle> OLLAMA_URL=http://localhost:11434 npx vitest run tests/eval/daily-plan.test.ts`.

Un **chat libre sur les cours** a été testé sans être ajouté. Neuf petits modèles ont répondu 33 fois chacun, et tous font des erreurs factuelles (5 réponses fausses pour le meilleur, 26 pour `qwen3.5:2b-q4_K_M`). Les règles répondent sans erreur à 9 des 11 questions posées. Pour reformuler un texte exact, `qwen3.5:4b-q4_K_M` (4 réponses fausses sur 27) est plus fiable que `qwen3.5:2b-q4_K_M` (14 sur 27). Pour les messages actuels de cours et de session, `granite4.2:3b` (2,2 Go) est le plus fiable des trois modèles comparés : 1 texte faux sur 67, contre 13 sur 67 pour `qwen3.5:4b-q4_K_M` et 9 sur 28 pour `qwen3.5:2b-q4_K_M`. Sur 8 cœurs d’un Core Ultra 5 225, il écrit un message en 7,5 s environ, contre 3,8 s pour `qwen3.5:2b-q4_K_M`. Méthode, résultats et commande : [tests/eval/local-ai-chat.md](tests/eval/local-ai-chat.md).

Modèles suggérés, tous sous 4 Go : `granite4.2:3b-q4_K_M` (par défaut, 2,2 Go, le plus fiable sur les messages de cours et de session), `qwen3.5:2b-q4_K_M` (1,9 Go, environ deux fois plus rapide, mais plus d’erreurs), `qwen3.5:4b-q4_K_M` (3,3 Go), `ministral-3:3b` (3 Go, de Mistral, solide en français) et `qwen3:4b-instruct` (2,5 Go). Garde le suffixe de quantification : `qwen3.5:2b` seul pointe vers la version q8_0 (2,7 Go). Compte environ 1 à 3 Go de RAM de plus que la taille du modèle ; le processeur suffit et les résultats sont mis en cache. La page **Réglages IA** permet de comparer deux modèles sur le même texte avant de choisir. Pendant un téléchargement, Folio lit la taille totale du modèle sur le registre public d’Ollama (seul son nom est envoyé), pour afficher une seule barre pour tous ses fichiers. Si Ollama est injoignable, l’application revient à ses messages à base de règles.

**TrueNAS.** L’application personnalisée TrueNAS utilise son propre YAML Compose : le service `ollama`, son volume et les deux variables d’environnement doivent être ajoutés à la main dans la configuration de l’application.

```yaml
services:
  app:
    environment:
      OLLAMA_URL: http://ollama:11434
      AI_MODEL: granite4.2:3b-q4_K_M
    depends_on:
      - ollama
  ollama:
    image: ollama/ollama
    restart: unless-stopped
    volumes:
      - ollama-data:/root/.ollama
volumes:
  ollama-data:
```

Le conteneur Ollama s’appelle alors `ix-folio-ollama-1` ; les modèles peuvent aussi se télécharger avec `docker exec ix-folio-ollama-1 ollama pull <modèle>`.

## Comptes et données personnelles

Chaque compte a ses propres quadrimestres, cours, chapitres et sessions. Les requêtes et mutations vérifient le propriétaire côté serveur. Le rôle administrateur ouvre uniquement la gestion des comptes ; il ne donne pas accès aux cours des autres utilisateurs.

Un compte désactivé ne peut plus se connecter et ses sessions sont invalidées. Ses données restent conservées. Il faut conserver au moins un administrateur actif ; l’administrateur connecté ne peut pas se désactiver ni retirer son propre rôle.

L’initialisation n’utilise aucun jeton de bootstrap, et l’application n’expose pas de jeton d’API. Comme toute connexion web, l’authentification utilise un cookie de session opaque : seul son hachage est stocké dans SQLite. Le cookie est HttpOnly, SameSite=Lax, expire après 14 jours et est invalidé à la déconnexion. Les mots de passe sont hachés avec `scrypt` et un sel aléatoire ; après cinq échecs de connexion pour un nom depuis une même adresse, cette adresse doit attendre 15 minutes ; les autres appareils ne sont pas bloqués. Réinitialiser le mot de passe lève l’attente.

## Utilisation

**Navigation.** La page **Aujourd’hui** est l’accueil : compte à rebours du prochain examen, anneaux Vu / Notes / Étudié, suggestion du jour, rythme par cours trié par urgence, section « À rattraper », frise du quadrimestre et cartes de cours. Chaque cours a sa propre page. La page **Quadrimestres** permet d’afficher, modifier, archiver/restaurer et supprimer un quadrimestre (suppression avec confirmation, elle emporte ses cours et chapitres). Un menu de quadrimestre est disponible dans l’en-tête, et une barre d’onglets apparaît sur mobile.

**Que faire aujourd’hui.** Pendant le pré-blocus, le blocus et la session, l’accueil propose jusqu’à 4 tâches ordonnées, chacune avec sa raison : révisions des jours réservés, chapitres de l’examen le plus proche jusqu’à remplir la journée, puis notes manquantes. La liste reste la même toute la journée et se coche avec ta progression ; « Recalculer » en propose une nouvelle à partir de ce qui reste.

**Chapitres.** Un tap sur une pastille fait avancer l’axe (à faire, en cours, terminé) et enregistre immédiatement, avec les dates renseignées automatiquement. Quand un axe terminé est remis à zéro, un bouton « Annuler » est proposé. Une feuille de détail enregistre les trois axes en une seule validation, et « Tout terminé » clôt les trois axes d’un chapitre. Le mode Sélection permet de marquer plusieurs chapitres comme vus, notes prêtes, étudiés ou tout terminé, de les monter/descendre ou de les supprimer. L’ajout rapide crée un chapitre ; le collage d’une liste en crée un par ligne (100 au maximum).

**Examens et plan automatique.** Chaque cours peut avoir une date et une heure d’examen et un nombre de chapitres prévu (facultatif). Sans date, Folio se replie sur le début de la session et affiche « date estimée ». Seul l’axe Étude est planifié ; un chapitre « en cours » ne compte pas comme étudié. Le calcul est le suivant :

- poids d’un chapitre = pages × effort (0,5 à 2). Sans nombre de pages, Folio prend la moyenne du cours, sinon celle du quadrimestre ; sans aucune page, tous les chapitres pèsent autant. Le poids compte dans les pourcentages, les anneaux, le graphique et le plan. Il se règle dans « Pages et effort » ou au collage d’une liste (`Titre | 200 | 1,5`) ;
- jours de révision réservés avant chaque examen, selon l’écart avec l’examen précédent : 2 jours à partir de 5 jours d’écart (ou sans examen précédent), 1 jour pour 2 à 4 jours, aucun sinon ;
- % de matière par jour = part restante / jours de travail avant les révisions, avec l’équivalent en chapitres ;
- rythme réel : poids étudié par jour sur les 7 derniers jours de travail, tous cours confondus, sans remonter avant la période en cours (blocus et session n’en font qu’une). Un chapitre compte une fois terminé, réparti entre ses dates de début et de fin (7 jours au maximum). Les jours d’examen et de révision ne comptent pas comme des jours perdus, et aujourd’hui ne compte qu’une fois un chapitre terminé ;
- projection : le travail restant est placé jour par jour à ce rythme, examen le plus proche d’abord, ce qui donne une date de fin et une marge pour chaque cours ;
- statut : En avance (marge d’au moins 2 jours et 20 % du temps restant), À temps, En retard. Hors blocus et session, ou sans date d’examen, un rythme insuffisant donne « À surveiller ». Il faut 3 jours de mesure avant un verdict ;
- tendance : les 3 derniers jours comparés à la moyenne mesurée.

Si le nombre de chapitres prévu dépasse les chapitres saisis, le plan est signalé comme incomplet.

**Examens.** L’onglet Examens rassemble la session : message adapté à la situation, crédits validés, moyenne pondérée par les crédits, examens passés et à venir, jours de révision entre deux examens et chapitres restants. La note sur 20 se saisit directement dans la liste ; un examen est réussi à partir de 10/20 (migration `0005_exam_grades.sql`).

**Dates.** Sur ordinateur, les champs date ouvrent un calendrier Folio (composants accessibles `bits-ui`, semaine commençant le lundi, jours hors période grisés). Sur téléphone et tablette, le sélecteur natif du système est conservé.

**Application installable.** Un manifeste web permet d’ajouter Folio à l’écran d’accueil. Il n’y a volontairement aucun service worker : aucune donnée authentifiée n’est mise en cache.

## Sécurité

- Toutes les actions serveur vérifient le propriétaire, y compris chaque identifiant d’une action groupée ; si un seul id n’appartient pas au compte, l’action entière est refusée (tout ou rien).
- Content-Security-Policy avec nonce généré par SvelteKit, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `X-Content-Type-Options: nosniff` et `Cross-Origin-Opener-Policy`.
- Vérification d’origine CSRF de SvelteKit sur les formulaires.
- Amélioration progressive : les formulaires fonctionnent sans JavaScript.

## Périmètre

- Création web du premier administrateur, connexion et gestion locale des utilisateurs.
- Quadrimestres : création, modification, sélection, archivage/restauration et suppression, avec validation des dates, phase actuelle et progression temporelle. Les dates de pré-blocus sont facultatives; elles forment une paire comprise entre le début du quadrimestre et le début du blocus.
- Cours : création (y compris en lot), modification, suppression, date/heure d’examen et nombre de chapitres prévu.
- Chapitres : trois états indépendants (« vu au cours », « notes prêtes », « étudié ») avec dates, actions groupées et ajout en lot.
- Progression : trois anneaux par cours et synthèse globale. Chaque pourcentage compte le poids (pages × effort) des chapitres terminés parmi les chapitres renseignés (ou le nombre prévu s’il est plus grand) pour cet axe; un état « en cours » ne compte pas comme terminé et un cours vide n’affiche pas de faux 0 %. Sur la page d’un cours, un graphique montre l’évolution de ces trois pourcentages depuis le début du quadrimestre, avec le rythme d’étude à tenir jusqu’à l’examen.
- Plan d’étude automatique par cours, calé sur la date d’examen.
- Migrations SQL versionnées (dont `0004_course_exams.sql`), mise à niveau des données de l’ancien compte propriétaire, SQLite sur volume et tests unitaires/intégration.
- Aucune donnée fictive hors du bac à sable de développement (`npm run dev`).

Pas encore livré : projets et tâches, calendriers, export/import, réordonnancement par glisser-déposer (seulement monter/descendre). Les exclusions restent en vigueur : pas d’IA dans le cloud (seulement l’IA locale facultative), pas de stockage de supports ou d’éditeur documentaire riche.

La demande actuelle de plusieurs utilisateurs remplace ici la proposition initiale des documents de spécification, qui décrivait un propriétaire unique. Les exigences fonctionnelles confirmées restent la structure quadrimestre → cours → chapitres, les trois états indépendants, leurs dates et la persistance.

Valeurs par défaut proposées appliquées : interface française, trois états (`not_started`, `in_progress`, `done`), pourcentages indépendants par axe fondés sur les chapitres terminés renseignés, sessions locales avec `scrypt`, fuseau `Europe/Brussels`, mot de passe d’au moins 8 caractères et attente de 15 minutes après cinq tentatives erronées. Les dates de pré-blocus sont facultatives mais doivent être renseignées ensemble; lorsqu’elles existent, la phase « Pré-blocus » est affichée sur cette période. Les crédits restent informatifs.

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

Les tests couvrent le calcul du plan d’étude (tests unitaires), la vérification du propriétaire des actions (tests d’intégration), les transitions d’états et dates, le hachage de mot de passe, les sessions par compte, les migrations d’une base vierge et d’une base propriétaire existante, les contraintes SQLite et la persistance après fermeture/réouverture. Le build Docker exécute les contrôles et tests avant de construire l’image runtime.

## Limites de vérification connues

Les versions directes sont épinglées dans `package.json`, et `@sveltejs/adapter-node` reste une dépendance de build uniquement. Les commandes `npm run check`, `npm test` et `npm run build` sont les contrôles locaux prévus. Le build d’image Docker et un redémarrage réel avec volume doivent aussi être vérifiés dans un environnement où le socket OrbStack/Docker est accessible.
