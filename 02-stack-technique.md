# Suivi académique personnel — Stack et spécifications techniques

Version : 1.0 — 25 octobre 2026<br>
Statut : architecture proposée pour implémentation avec Codex<br>
Document complémentaire : `01-requirements.md`

## 1. Décision d'architecture

Application web monolithique, TypeScript, construite avec SvelteKit, exécutée dans un seul processus Node et un seul conteneur Docker. Base SQLite sur stockage local persistant. Une seule instance applicative.

Le document fonctionnel définit le comportement attendu. Ce document définit les choix proposés pour le réaliser. En cas d'incohérence, ne pas inventer silencieusement une fonctionnalité : documenter l'écart et privilégier le comportement fonctionnel explicite.

Objectifs : minimiser les services, garder une base de code compréhensible et testable, faciliter installation, sauvegarde et restauration.

## 2. Stack retenue

| Besoin | Choix |
|---|---|
| Interface et serveur | SvelteKit avec version stable de Svelte, TypeScript strict |
| Build | Vite via SvelteKit |
| Serveur de production | Adaptateur officiel `@sveltejs/adapter-node` |
| Runtime | Version Node.js LTS compatible avec les dépendances |
| Données | SQLite local |
| Accès SQL | `drizzle-orm` + `better-sqlite3` |
| Migrations | `drizzle-kit`, SQL généré et versionné |
| Validation | Zod côté serveur |
| Styles | Tailwind CSS et composants Svelte internes |
| Calendrier | `ical.js`, sous réserve de tests des fuseaux et exceptions |
| Tests métier | Vitest |
| Tests navigateur | Playwright |
| Packaging | Docker multi-stage, base Node Debian slim |
| Déploiement | Docker Compose ; adaptation possible en Custom App TrueNAS |

Choisir les versions stables compatibles au démarrage, les consigner dans le README et committer le lockfile. Pas de dépendance alpha/beta sans justification. Utiliser un gestionnaire unique, proposé : npm avec `npm ci` en CI et dans le build.

Ne pas ajouter par défaut : Express, Fastify, NestJS, backend Python/Rust/Go distinct, PostgreSQL, Redis, serveur de jobs, GraphQL, WebSocket, bibliothèque de graphiques ou bibliothèque de calendrier lourde.

## 3. Architecture d'exécution

```text
Navigateur
   │ HTTPS
Reverse proxy existant / accès Tailscale
   │ HTTP privé
Application SvelteKit — 1 processus Node
   ├── pages, actions et endpoints nécessaires
   ├── services métier
   ├── repositories Drizzle
   ├── synchronisation calendrier bornée
   └── ordonnanceur interne léger
          │
Volume local /data
   ├── app.sqlite et fichiers SQLite associés
   └── backups/ si sauvegardes locales configurées
```

Pas de reverse proxy supplémentaire dans l'image. Pas de VM obligatoire pour le runtime. La construction peut avoir lieu sur la machine de développement ou dans une CI ; le NAS n'a pas besoin de compiler à chaque démarrage.

## 4. Organisation proposée du dépôt

```text
src/
  lib/
    components/          # composants d'interface
    domain/              # types, calculs purs, règles de dates
    validation/          # schémas de saisie/import
    server/
      db/                # connexion, schéma Drizzle, repositories
      services/          # opérations métier transactionnelles
      auth/              # bootstrap propriétaire, sessions
      calendar/          # fetch sécurisé, parsing, occurrences, matching
      backup/            # sauvegarde et restauration
  routes/
    login/
    setup/               # protégé par jeton de bootstrap
    (app)/
      semesters/
      projects/
      agenda/
      settings/
    healthz/
  hooks.server.ts
  app.d.ts
migrations/
tests/
  unit/
  integration/
  e2e/
  fixtures/calendars/
docs/
Dockerfile
compose.yaml
.env.example
README.md
```

Cette arborescence est indicative ; conserver les frontières plutôt que multiplier les couches. Aucun code serveur, secret ou driver SQLite ne doit entrer dans le bundle navigateur.

## 5. Conventions SvelteKit

- Pages initiales chargées côté serveur avec `load` serveur.
- Mutations via actions serveur et amélioration progressive des formulaires.
- Endpoints dédiés seulement pour les besoins réels : export, santé, interactions qui l'exigent.
- Ne pas fabriquer une API REST exhaustive avant l'interface.
- Règles métier dans des fonctions/services testables, pas dupliquées entre composants.
- État local pour dépliage, filtres et formulaires ; pas de store global contenant une copie autoritaire de toute la base.
- Après mutation, données cohérentes et rafraîchissement ciblé. Une mise à jour optimiste exige rollback et erreur visible ; préférer une confirmation serveur simple au départ.
- Aucun polling permanent des pages et aucun besoin de WebSocket en V1.

## 6. Base de données

### 6.1 Configuration

Connexion SQLite unique réutilisée dans le processus. Activer les clés étrangères, le mode WAL et un délai d'attente borné pour les verrous. Choisir explicitement et documenter le réglage de durabilité ; ne pas l'abaisser pour gagner un benchmark.

Le driver est synchrone : garder les transactions et requêtes courtes. Ne jamais effectuer un téléchargement réseau à l'intérieur d'une transaction. Limiter les imports et lots de calendrier pour ne pas bloquer longtemps la boucle événementielle.

Base sur dataset local au NAS, bind-mounté dans le conteneur. Pas de fichier de base ouvert via SMB/NFS. Ne pas partager la base entre plusieurs réplicas.

### 6.2 Tables logiques

- `semesters` : nom, année académique, quatre dates, archive.
- `courses` : quadrimestre, informations, crédits, position, plan complet, objectifs typés.
- `chapters` : cours, titre, description, position, trois états et leurs dates.
- `projects` : cours, nom, description, rendu, état, position.
- `project_links` : projet, libellé, URL, position.
- `tasks` : projet, titre, description, échéance, colonne, position.
- `calendar_subscriptions` : URL privée, paramètres de synchronisation, dernières tentatives et succès.
- `calendar_events` : composants importés normalisés et identifiants source.
- `calendar_occurrences` : cache borné d'occurrences pour l'agenda, reconstructible.
- `calendar_matching_rules` : abonnement, cours cible, texte à rechercher.
- `calendar_manual_links` : associations manuelles stables d'une série ou occurrence ; séparées du cache.
- `owner` : propriétaire unique et hachage de mot de passe.
- `sessions` : empreinte de jeton et expiration.
- `settings` : réglages simples non secrets.

Le schéma exact appartient à l'implémentation ; ne pas créer de moteur générique de propriétés ou d'EAV.

### 6.3 Identifiants, contraintes et index

Utiliser des identifiants internes stables, indépendants des codes universitaires. Contraintes sur les états, les relations et les positions. Indexer les clés étrangères et les requêtes réellement utilisées : cours par quadrimestre, chapitres par cours, tâches par projet, occurrences par date et cours, événements par abonnement et identité source.

Pour les occurrences, l'identité doit distinguer la série source et son occurrence d'origine, même si celle-ci est déplacée. Préserver les associations manuelles lors de la reconstruction du cache. Ne pas utiliser uniquement le nouvel horaire de début comme identité.

### 6.4 Migrations

- Générer puis relire et versionner le SQL.
- Pas de `drizzle push` automatique en production.
- Une commande explicite applique les migrations versionnées ; le lancement du conteneur peut l'appeler avant le serveur.
- En cas d'échec, ne pas démarrer sur un schéma incohérent.
- Sauvegarde cohérente avant migration d'une base existante.
- Pas de downgrade destructif automatique ; retour arrière documenté par restauration d'une sauvegarde avec l'image compatible.

## 7. Dates et calculs

- Dates académiques et de progression : chaînes `YYYY-MM-DD`, sans conversion arbitraire en UTC.
- Horodatages techniques et instants d'événements : convention UTC documentée.
- Fuseau IANA de l'application : `Europe/Brussels` par défaut.
- Une seule fonction d'obtention d'aujourd'hui, injectable dans les tests.
- Différences de jours sur dates civiles, résistantes aux changements d'heure.
- Conserver la distinction entre événement de journée entière, heure locale sans fuseau explicite et instant horodaté ; documenter la politique des heures « flottantes ».
- Fin exclusive des journées entières iCalendar respectée.
- Fonctions pures pour phases, pourcentages, retards et résolution des objectifs.
- Les ratios sont calculés à partir des données, pas stockés comme vérité persistante.

Toute bibliothèque de dates additionnelle doit être justifiée par un besoin précis. Ne pas réimplémenter le standard iCalendar à la main.

## 8. Interface

Tailwind pour les styles et composants Svelte internes pour formulaires, boutons, badges, barres, tableaux, confirmations et états vides. HTML/CSS pour les progressions.

Pas de moteur de dashboard configurable, d'éditeur riche ou de package de graphiques requis. Une bibliothèque ciblée de primitives accessibles reste possible si elle évite une mauvaise implémentation ; documenter le choix.

Tableau de tâches avec actions clavier/menu avant le drag-and-drop. Agenda en liste par jour. Construire l'interface mobile sans maintenir une deuxième application.

Utiliser le mode strict de TypeScript, le contrôle Svelte, le lint et le formatage. Favoriser des noms explicites plutôt que des abstractions génériques créées trop tôt.

## 9. Authentification et sécurité

### 9.1 Propriétaire unique

Choix proposé : authentification locale simple et sessions stockées dans SQLite. Ne pas ajouter de service d'identité.

- Initialisation avec un jeton de bootstrap fourni par environnement, jamais un mot de passe par défaut.
- La route de bootstrap ne fonctionne qu'en l'absence de propriétaire et exige ce jeton.
- Mot de passe haché avec une primitive reconnue et paramètres documentés ; proposition : `scrypt` du module crypto Node, avec sel aléatoire.
- Jetons de session aléatoires ; seule leur empreinte est conservée en base.
- Cookie HttpOnly, SameSite et Secure en production HTTPS.
- Expiration bornée, rotation à la connexion et invalidation à la déconnexion.
- Limitation des essais de connexion, y compris sans authentification.
- Protection serveur de toutes les données, mutations, exports et réglages.
- Outil CLI documenté pour réinitialiser l'accès ; pas de backdoor web.

L'accès via Tailscale est une protection réseau supplémentaire, pas une raison de publier les routes de données sans contrôle.

### 9.2 Reverse proxy

Définir l'origine publique attendue par `adapter-node` et configurer le proxy en conséquence. Ne pas désactiver la protection des soumissions cross-origin pour contourner une mauvaise configuration. Ne faire confiance aux en-têtes de proxy que dans le périmètre contrôlé.

En production, aucun port d'administration ou port de développement public. Le port applicatif n'est accessible que depuis le réseau utile/reverse proxy ; fournir une configuration Compose documentée sans exposition involontaire à tout le LAN.

### 9.3 Saisie et secrets

Validation serveur systématique ; limites de taille pour les textes et imports. Ne pas rendre les descriptions comme HTML arbitraire. URLs de liens limitées à des schémas sûrs.

Ne jamais journaliser mots de passe, cookies, jetons ou URLs privées de calendrier. Les URLs de calendrier sont conservées côté serveur ; permissions du volume et sauvegardes à protéger. Ne pas prétendre qu'elles sont chiffrées au repos si aucun mécanisme de chiffrement n'est implémenté.

## 10. Calendriers et synchronisation

### 10.1 Ordonnanceur intégré

Un ordonnanceur interne léger vérifie les abonnements dus, à intervalle modéré. Au démarrage, rattraper les abonnements obsolètes avec étalement. Une synchronisation par abonnement à la fois, et concurrence globale limitée, initialement à une seule récupération.

Les timers sont démarrés une seule fois dans le processus serveur, jamais dans un composant, un `load` ou une route. Prévoir l'arrêt propre. Le modèle suppose un seul réplica.

Pas de Redis, BullMQ, worker séparé ni cron système obligatoire.

### 10.2 Pipeline

1. Sélectionner un abonnement dû et verrouiller son traitement dans le processus.
2. Télécharger hors transaction, avec délais et limites.
3. Valider puis parser le flux avec `ical.js`.
4. Normaliser composants, récurrences, exceptions et annulations.
5. Développer uniquement une fenêtre bornée et plafonner le nombre d'occurrences.
6. Appliquer les règles d'association et les liens manuels prioritaires.
7. Écrire un lot cohérent en transaction courte.
8. Mettre à jour le succès ou une erreur expurgée de secrets.

Fenêtre initiale proposée : période du quadrimestre actif et quadrimestres explicitement consultés, avec un plafond absolu documenté. L'UI doit indiquer toute limite de couverture ; ne pas masquer un examen parce qu'il est hors d'une fenêtre arbitraire non annoncée.

Gérer ETag et Last-Modified lorsque disponibles ; une réponse 304 n'efface rien. Sur échec, délai de nouvelle tentative borné ; pas de boucle de retry rapide.

### 10.3 Compatibilité

Fixtures obligatoires : RRULE, RDATE/EXDATE, exception avec RECURRENCE-ID, événement déplacé, annulation, journée entière, VTIMEZONE, Europe/Brussels et changement d'heure. Les fuseaux de `ical.js` doivent être enregistrés ou fournis correctement ; une simple installation du package ne garantit pas tous les cas.

En l'absence de fixture universitaire réelle, ne pas annoncer une compatibilité fournisseur validée.

### 10.4 Récupération distante et SSRF

Par défaut, HTTPS uniquement après conversion explicite de `webcal://`. Bloquer loopback, link-local, réseaux privés et endpoints de métadonnées, pour IPv4 et IPv6. Vérifier les résolutions DNS et redirections ; la protection doit couvrir le rebinding, pas seulement une regex sur le nom d'hôte.

Limiter redirections, taille réellement lue, temps réseau et volume d'occurrences. Ne pas se fier uniquement à Content-Length. Si cette protection exige une dépendance ciblée ou un transport adapté, la justifier plutôt que livrer un contrôle incomplet.

Valeurs initiales à ajuster sur fixture : 20 secondes par récupération, 10 Mio par réponse, 20 000 occurrences par fenêtre. Un dépassement est une erreur explicite qui conserve le dernier état valide.

## 11. Export, sauvegarde et restauration

### 11.1 Export portable

JSON avec `schemaVersion`, date d'export, données métier et exclusions explicites. Validation Zod complète avant import, limites de taille, aperçu puis confirmation. Import de remplacement en transaction, sans fusion V1. Ne jamais accepter du SQL ou du JavaScript dans un export.

Les URLs de calendrier sont exclues par défaut. Les sessions et le hachage de mot de passe ne font jamais partie de l'export portable. L'import ne remplace pas l'identité du propriétaire courant.

### 11.2 Sauvegarde complète

Utiliser l'API de sauvegarde cohérente du driver SQLite, ou une procédure contrôlée avec arrêt de l'application. Ne pas copier uniquement `app.sqlite` à chaud en ignorant les fichiers WAL.

Proposer une commande `backup` et une procédure de restauration documentées. Les sauvegardes sont sensibles et doivent pouvoir être copiées hors du dataset applicatif. La rétention automatique est facultative et bornée ; ne pas remplir le NAS silencieusement.

Tester une restauration dans un conteneur neuf, avec l'image et le schéma compatibles. Les snapshots ZFS complètent, mais ne remplacent pas une procédure de sauvegarde/restauration testée.

## 12. Docker et exploitation

### 12.1 Image

- Build multi-stage sur Node Debian slim, versions compatibles et épinglées.
- Builder et runtime compatibles pour le module natif `better-sqlite3`.
- Runtime sans outils de build ni dépendances de développement inutiles.
- Utilisateur non-root, permissions documentées pour `/data`.
- Installation déterministe depuis le lockfile.
- `.dockerignore` excluant secrets, base locale, sauvegardes et fichiers inutiles.
- Build/tests non exécutés à chaque démarrage.
- Pas de Docker socket monté dans l'application.

### 12.2 Contrat de configuration

Prévoir au minimum et documenter :
- `NODE_ENV=production`.
- `HOST` et `PORT` du serveur.
- `ORIGIN` publique correcte pour SvelteKit.
- `DATABASE_PATH=/data/app.sqlite` ou équivalent unique.
- `APP_TIMEZONE=Europe/Brussels`, comme valeur d'initialisation.
- `BOOTSTRAP_TOKEN`, secret initial retiré après création du propriétaire.
- `LOG_LEVEL` si plusieurs niveaux sont utiles.

Ne pas afficher de faux noms de variables non pris en charge par le code. Documenter la priorité entre valeur de configuration persistante et variable d'environnement.

### 12.3 Compose et TrueNAS

Fournir un Compose fonctionnel avec un seul service, volume persistant, politique `unless-stopped`, healthcheck et arrêt gracieux. Aucun chemin de pool NAS inventé : utiliser un exemple explicite à remplacer et documenter les permissions UID/GID.

Prévoir deux modes réseau documentés : port lié à localhost pour un proxy hôte, ou réseau Docker privé partagé avec le proxy. Dans TrueNAS, adapter au réseau réel et à la méthode de Custom App ; ne pas supposer que son proxy atteint le localhost du conteneur.

L'exécution `docker compose up -d --build` doit être possible depuis un clone configuré. Documenter aussi l'utilisation d'une image préconstruite si elle est publiée, sans inventer un registre ou un dépôt inexistant.

### 12.4 Santé et arrêt

`/healthz` répond de manière minimale, sans données privées ni secrets, avec vérification légère de disponibilité de l'application/base. Aucun téléchargement de calendrier dans le healthcheck.

Sur SIGTERM : arrêter de planifier les jobs, terminer ou annuler proprement les récupérations, fermer le serveur et la base. Un crash ne doit pas exiger de réparation manuelle normale.

Logs structurés ou simples mais cohérents, sur stdout/stderr. Pas de Prometheus/Grafana supplémentaires requis.

## 13. Tests et validation

### 13.1 Unitaires

Phases et frontières de dates, changement d'heure, ratios et cours vide, états indépendants, chapitres en cours, plan incomplet, objectifs liés, échéance aujourd'hui, calcul des ensembles à rattraper.

### 13.2 Intégration

Contraintes SQL, transactions, migrations depuis une base vierge, persistance, authentification et sessions, import rejeté sans modification, restauration, synchronisation répétée et associations manuelles conservées.

### 13.3 Navigateur

Bootstrap, connexion, création d'un quadrimestre/cours/chapitre, modification de chaque axe, projets et tâches, export/import, accès non authentifié, affichage mobile et clavier. Les tests n'ont pas besoin du portail universitaire réel.

### 13.4 Commandes et CI

Livrer des commandes documentées pour : installation, dev, contrôle types/Svelte, lint, tests unitaires/intégration, E2E, build, migrations et sauvegarde. Une CI vérifie au minimum types, tests et build ; elle ne contient pas de secrets utilisateur.

## 14. Budget de ressources et protocole

Objectifs de projet, pas garanties de consommation du framework :
- 1 conteneur et 1 processus applicatif permanent.
- Cible sous 150 Mio au repos, seuil initial sous 250 Mio.
- CPU quasi inactif au repos ; investiguer toute activité régulière hors jobs attendus.
- Pas de polling permanent des pages ni croissance mémoire avec les synchronisations successives.

Mesurer l'image de production sans serveur de dev :
1. Noter matériel, architecture, versions, limites du conteneur et méthode de mesure (`docker stats` ou équivalent).
2. Préparer un jeu représentatif : 4 quadrimestres, 40 cours, 800 chapitres, 30 projets, 600 tâches et plusieurs milliers d'occurrences de calendrier.
3. Démarrer, laisser stabiliser, mesurer 10 minutes au repos sans job, puis un parcours actif.
4. Mesurer séparément un import et une synchronisation ; rapporter mémoire courante, pic et CPU.
5. Répéter plusieurs synchronisations et vérifier l'absence de croissance non bornée.

Les 250 Mio concernent le repos du conteneur selon une métrique documentée, pas le pic du build ni une promesse de plafond absolu. Ne pas imposer une limite mémoire trop basse avant d'avoir mesuré les opérations ponctuelles.

## 15. Livrables attendus de Codex

- Application fonctionnelle, pas seulement une maquette.
- Schéma, migrations, fixtures et tests.
- Dockerfile multi-stage et Compose exécutables.
- `.env.example` sans secret réel.
- README : développement, installation, configuration proxy, bootstrap, permissions, mise à jour, sauvegarde, restauration, limitations calendriers.
- Données de démonstration installables explicitement, jamais injectées dans la production automatiquement.
- Bilan des versions choisies, dépendances ajoutées et mesures de ressources.
- Liste claire des fonctionnalités non terminées ou non validées.

## 16. Consignes de réalisation pour l'agent

Lire les deux documents avant de coder. Présenter un plan court, puis implémenter par tranches verticales testées. Ne pas demander une clarification pour chaque détail cosmétique : appliquer les valeurs proposées et documenter les choix.

Ne pas interpréter « léger » comme « sans validation, sans tests ou sans sauvegarde ». Ne pas ajouter une fonctionnalité hors périmètre pour améliorer une démonstration.

Première tranche : démarrage Docker → bootstrap/connexion → quadrimestre → cours → chapitre → modification d'état → persistance après redémarrage. Ajouter ensuite calculs/objectifs, projets, exports/sauvegardes, puis calendriers.

Avant chaque ajout de service ou dépendance significative, expliquer le besoin et son impact. Aucun service externe obligatoire, aucune IA à l'exécution, aucun abonnement payant requis.

En fin de livraison, exécuter les vérifications disponibles et rapporter honnêtement celles qui n'ont pas pu être exécutées. Ne jamais annoncer un test ou une compatibilité fournisseur comme validé sans l'avoir vérifié.
