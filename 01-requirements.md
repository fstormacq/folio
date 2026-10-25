# Suivi académique personnel — Requirements fonctionnels

Version : 1.0 — 25 octobre 2026<br>
Statut : spécification de départ pour implémentation avec Codex<br>
Document complémentaire : `02-stack-technique.md`

## 1. Objectif et principes

Construire une application web personnelle, auto-hébergée sur un NAS, pour suivre les quadrimestres universitaires, les cours, la matière, les notes, l'étude et les projets.

L'application doit répondre rapidement à ces questions :
- Où en suis-je dans le quadrimestre ?
- Quelle matière a été vue au cours ?
- Pour quels chapitres les notes sont-elles prêtes ?
- Quels chapitres ai-je étudiés ?
- Que me reste-t-il à faire avant mes objectifs et mes échéances ?
- Quelles sont mes prochaines séances et mes tâches de projet ?

Priorités, dans l'ordre : exactitude des données et calculs, simplicité d'usage, faible consommation de ressources, déploiement simple, qualité visuelle.

Ne pas reconstruire Notion, Jira ou une plateforme pédagogique. L'application ne stocke pas les supports de cours et ne contient pas d'éditeur documentaire riche.

## 2. Statut des décisions

### 2.1 Besoins explicitement confirmés

- Organisation principale par quadrimestre.
- Un quadrimestre va du premier jour à la fin des examens.
- Dates structurantes : début du quadrimestre, début du blocus/fin des cours, début des examens, fin des examens.
- Cours avec nom, description, crédits et identifiant universitaire.
- Une liste de chapitres par cours, sans hiérarchie de sous-chapitres.
- Possibilité d'ajouter des chapitres au fil des semaines.
- Un chapitre peut être en cours.
- Suivi de la matière vue, des notes prêtes et de l'étude, avec dates.
- Pas de distinction première étude/révision.
- Cours dépliables dans la vue du quadrimestre.
- Plusieurs projets possibles dans un cours, avec tâches et tableau simple.
- Souhait d'abonnement au calendrier universitaire et de rattachement des événements aux cours.
- Pas d'IA ni de configuration par IA en première version.
- Faible consommation de ressources et installation facile.

### 2.2 Valeurs par défaut proposées pour permettre l'implémentation

Ces décisions n'ont pas toutes été validées individuellement. Les implémenter comme valeurs initiales simples et les documenter, sans les présenter comme des exigences historiques de l'utilisateur :

- Interface initiale en français, responsive ; traduction complète hors périmètre.
- Un utilisateur/propriétaire, sans inscription publique.
- Trois états sur chacun des axes : non commencé, en cours, terminé.
- Pourcentage fondé uniquement sur les chapitres terminés ; pas de valeur arbitraire de 50 % pour « en cours ».
- Tous les chapitres ont le même poids.
- Champ « plan complet connu », désactivé par défaut.
- Objectifs facultatifs par cours pour les notes et l'étude ; pas de deadline par chapitre.
- Pas de moyenne de progression académique globale du quadrimestre en V1.
- Calendrier en lecture seule, développé après le cœur fonctionnel.
- Trois colonnes fixes pour les tâches : à faire, en cours, terminé.
- Une seule profondeur de chapitres et un seul cours parent par projet.

## 3. Modèle fonctionnel

```text
Quadrimestre
├── Dates et phase actuelle
├── Cours
│   ├── Informations et objectifs
│   ├── Chapitres
│   │   ├── État « vu au cours » + dates
│   │   ├── État « notes » + dates
│   │   └── État « étude » + dates
│   └── Projets
│       └── Tâches
└── Événements de calendrier rattachés ou non aux cours

Abonnement calendrier
├── Événements importés
└── Règles d'association aux cours
```

Les projets et calendriers ne modifient pas automatiquement la progression des chapitres.

## 4. Quadrimestres

### 4.1 Données

- Identifiant interne stable.
- Nom obligatoire, par exemple « Q1 — 2026–2027 ».
- Année académique : libellé facultatif, sans entité de gestion distincte.
- Date de début du quadrimestre.
- Date de début du blocus.
- Date de début des examens.
- Date de fin du quadrimestre, correspondant au dernier jour des examens.
- État archivé ou non.
- Dates techniques de création et de modification.

### 4.2 Validation et phases

Les quatre dates sont des dates civiles, sans heure. Contraintes :
`début_quadri < début_blocus <= début_examens <= fin_quadri`.

- Avant le début : à venir.
- Du début inclus au début du blocus exclu : cours.
- Du début du blocus inclus au début des examens exclu : blocus.
- Du début des examens inclus à la fin du quadrimestre incluse : examens.
- Après la date de fin : terminé.

L'égalité début_blocus = début_examens signifie qu'il n'y a pas de période de blocus distincte. Les dates égales sont traitées sans erreur.

### 4.3 Bandeau temporel

Afficher la phase, la progression temporelle, le prochain changement de phase et le nombre de jours avant les examens lorsque ceux-ci n'ont pas commencé.

Convention de progression : distance en jours civils entre le début et aujourd'hui, divisée par la distance entre le début et la fin ; borner à [0, 100]. 0 % le jour de début, 100 % le jour de fin. Arrondir à l'entier uniquement pour l'affichage. La phase « examens » reste active le dernier jour.

Une différence de dates doit être calculée sur des dates civiles, pas en divisant des millisecondes par 24 heures. « Aujourd'hui » dépend du fuseau de l'application, initialement Europe/Brussels.

Ne pas afficher de compte à rebours négatif. Ne pas confondre temps écoulé et progression d'étude.

### 4.4 Opérations

Créer, modifier, sélectionner, archiver et supprimer un quadrimestre. L'archivage le masque des listes courantes sans empêcher sa consultation ni sa correction. La suppression est confirmée et annonce le nombre de cours, chapitres, projets et tâches supprimés.

Choisir le quadrimestre contenant la date du jour ; en cas de chevauchement, conserver la dernière sélection valide puis proposer les autres. Ne pas interdire les chevauchements.

## 5. Cours

### 5.1 Données et opérations

Un cours appartient à un seul quadrimestre.
- Nom obligatoire.
- Code universitaire facultatif.
- Description texte simple facultative.
- Nombre de crédits facultatif, décimal positif ou nul.
- Position d'affichage.
- Indicateur « plan complet connu ».
- Objectif notes et objectif étude, facultatifs.

Créer, modifier, réordonner, déplier/replier, supprimer avec confirmation. Les crédits sont informatifs : ils ne pondèrent pas les chapitres.

Un même code peut exister dans différents quadrimestres. Les identifiants internes restent distincts. Un code dupliqué dans le même quadrimestre peut déclencher un avertissement, pas une contrainte bloquante.

Dupliquer un cours vers un autre quadrimestre est une amélioration ultérieure, pas un prérequis V1.

### 5.2 Résumé d'un cours

Afficher les trois progressions, les chapitres en cours, les éléments à rattraper et les projets actifs. Un résumé ne doit pas répéter inutilement les mêmes données à plusieurs endroits.

Cours vide : afficher « Aucun chapitre renseigné », jamais un faux 0 %.

## 6. Chapitres

### 6.1 Données

- Identifiant, cours parent, titre obligatoire.
- Description courte facultative, ordre.
- Pour chacun des axes `seen`, `notes`, `study` :
  - état `not_started`, `in_progress`, `done` ;
  - date de début facultative ;
  - date de fin facultative, obligatoire à l'enregistrement si état `done`.

Libellés terminés : « Vu », « Notes prêtes », « Étudié ».

Les axes sont indépendants. Il est autorisé de préparer les notes ou d'étudier avant qu'un chapitre soit donné au cours.

### 6.2 Interactions et dates

Modifier les états directement dans la liste ; proposer un menu explicite à trois états plutôt qu'une case ambiguë. Pas de popup obligatoire pour l'action courante.

- Passage à `in_progress` : proposer aujourd'hui comme début si absent, permettre de corriger ou retirer cette date.
- Passage à `done` : proposer aujourd'hui comme fin si absente ; ne pas inventer une date de début.
- Réouverture de `done` vers `in_progress` : effacer la fin, conserver le début.
- Retour à `not_started` : effacer début et fin ; avertir avant de perdre des dates existantes.
- Si début et fin sont présents, début <= fin.
- Les dates de progression effective ne sont pas futures ; les objectifs sont gérés séparément.
- Une erreur de sauvegarde est visible et ne laisse pas croire que l'état a été enregistré.

Ajouter un chapitre avec son titre seul doit suffire. Réordonner, modifier et supprimer sont possibles. Pas d'historique détaillé des changements en V1.

## 7. Calculs de progression

### 7.1 Par axe

Pour N chapitres, D terminés et I en cours :
- si N = 0 : pourcentage absent ;
- sinon : pourcentage = 100 × D / N ;
- afficher séparément D/N et I en cours.

Aucun crédit partiel pour un état en cours. Arrondi d'affichage à l'entier, sans arrondir les données de calcul.

### 7.2 Plan incomplet

Si le plan n'est pas complet : « 4/6 chapitres renseignés », avec badge « Plan incomplet ». Une barre éventuelle doit préciser cette portée. Ne pas prétendre que le ratio mesure tout le cours.

Si le plan est complet : « 4/10 chapitres — 40 % du cours ».

Ajouter un chapitre recalcule le dénominateur et peut faire baisser un ratio. Aucun état enregistré n'est changé.

### 7.3 Matière à rattraper

- Notes à rattraper : chapitres `seen = done` et `notes != done`.
- Étude à rattraper : chapitres `seen = done` et `study != done`.
- Chapitres `seen = in_progress` : signalés séparément, exclus de ces comptes.

Ne pas calculer par soustraction des totaux : des notes peuvent être préparées à l'avance. Si aucun chapitre n'est entièrement vu, afficher « Aucune matière entièrement vue renseignée », pas une conclusion globale « à jour ».

Sans objectif daté, utiliser « à rattraper » et non une alerte de retard de planning.

## 8. Objectifs et échéances

Deux objectifs facultatifs par cours : notes et étude. Chaque objectif a un mode : aucun, date personnalisée, début du blocus ou début des examens. Les modes liés au quadrimestre restent dynamiques lorsque ses dates changent.

Afficher progression, date cible et temps restant. Le jour cible : « Aujourd'hui ». Alerte « Échéance dépassée » uniquement si aujourd'hui > date cible et des chapitres sont non terminés.

Si le plan est incomplet, préciser que l'état ne porte que sur la matière renseignée. Ne pas annoncer « cours entièrement terminé ». Si le cours est vide, objectif non évaluable.

Une cadence indicative en chapitres/semaine peut être ajoutée après le cœur fonctionnel. Ne pas afficher une progression attendue linéaire ni déclarer un retard avant l'échéance sans planification explicite.

Aucune deadline par chapitre, aucune notification ni push en V1.

## 9. Projets et tâches

### 9.1 Projets

Un projet appartient à un cours, qui peut en avoir plusieurs.
- Nom obligatoire, description texte simple facultative.
- Date de rendu facultative.
- État explicite : à faire, en cours, terminé.
- Liens facultatifs avec libellé et URL.
- Ordre d'affichage.

Un projet peut exister sans tâche. Son état n'est pas modifié automatiquement par le comptage des tâches. Aucun impact sur les pourcentages des chapitres.

### 9.2 Tâches

- Titre obligatoire.
- Description facultative.
- Date cible facultative.
- Colonne : à faire, en cours, terminé.
- Ordre dans la colonne.

Tableau à trois colonnes fixes. Changement de colonne par menu accessible dès la V1. Le glisser-déposer est facultatif, jamais le seul moyen d'interaction.

Afficher « 6 tâches terminées sur 9 » comme ratio de tâches, pas comme mesure de la charge réalisée. Sans tâche : aucun pourcentage.

Hors périmètre : tickets obligatoirement numérotés, sprints, epics, story points, dépendances, commentaires, pièces jointes et gestion d'équipe.

## 10. Calendrier universitaire

### 10.1 Périmètre

Module V1 secondaire, après le suivi et les projets : abonnement à un flux iCalendar/ICS récupérable côté serveur, en lecture seule. Compatibilité réelle à vérifier sur un exemple anonymisé du fournisseur universitaire.

Pas de connexion interactive à un portail, pas d'OAuth, pas de synchronisation bidirectionnelle. Les URLs `webcal://` peuvent être converties explicitement en HTTPS ; ne jamais rétrograder automatiquement vers HTTP.

Un abonnement contient : nom, URL privée, état actif, dernier succès, dernière tentative, erreur synthétique et intervalle d'actualisation. Valeur initiale proposée : deux heures. Actualisation manuelle disponible.

### 10.2 Événements et affichage

Gérer titre, description, lieu, début, fin, journée entière, fuseau, identifiant source, récurrences et exceptions. Conserver l'origine de chaque événement. Respecter les dates de fin exclusives des événements iCalendar de journée entière dans le stockage et leur affichage humain.

Agenda chronologique par jour au niveau du quadrimestre ; prochaines séances au niveau du cours. Pas de grille interactive complexe requise.

### 10.3 Association aux cours

- Association manuelle d'une occurrence à un cours.
- Option explicite d'appliquer une association à toute une série.
- Règles simples par abonnement, visant un cours : titre contenant un texte ou un code, sans regex utilisateur en V1.
- Comparaison insensible à la casse.
- Une règle cible un cours précis, pas un code global indépendant du quadrimestre.
- Plusieurs cours candidats : afficher « À associer », ne pas choisir arbitrairement.
- Une association manuelle est prioritaire et conservée après actualisation.
- Ne jamais créer un cours automatiquement depuis un événement.

Un événement ne peut être rattaché qu'à un cours dans cette version. L'affectation ne modifie pas ses données importées.

### 10.4 Synchronisation et autonomie des données

- Mettre à jour sans doublonner les événements.
- Respecter annulations, changements d'horaire et exceptions de série.
- Ne pas identifier une occurrence uniquement par son titre ou son horaire.
- En cas d'échec, conserver le dernier planning valide et signaler sa date.
- Ne pas effacer des événements sur une réponse invalide ou partielle.
- Les disparitions ne sont interprétées que dans le périmètre d'un flux validé et de la fenêtre synchronisée.
- Ne jamais modifier les états des chapitres ou les échéances personnelles.
- Une date d'examen importée peut être copiée vers un objectif uniquement après action explicite ; pas de dépendance implicite en V1.
- Désactiver/supprimer un abonnement ne supprime ni cours, ni projets, ni progression.

## 11. Écrans et expérience utilisateur

### 11.1 Vue du quadrimestre

- Sélecteur de quadrimestre et accès aux archives.
- Bandeau temporel.
- Liste de cours dépliables ; accès rapide à la création.
- Pour chaque cours : progression, chapitres, projets, prochaines séances.
- Filtres simples sur les chapitres : tous, notes non prêtes, non étudiés, en cours.
- Ordre manuel stable ; pas de tri automatique qui déplace une ligne pendant la saisie.

### 11.2 Autres écrans

- Détail d'un projet et tableau de tâches.
- Agenda du quadrimestre.
- Réglages : fuseau, calendriers, export/import, accès.

### 11.3 Qualité d'usage

Interface sobre et lisible, sans redondance systématique. Utilisable sur ordinateur et téléphone. États distinguables autrement que par la couleur. Libellés accessibles, focus visible, navigation clavier pour les actions essentielles. Pas de HTML arbitraire dans les descriptions.

Afficher les états vides, chargements, erreurs et confirmations. Une actualisation du navigateur ne perd pas une modification déjà confirmée. Pas d'offline ou d'application mobile native en V1.

## 12. Export, import et suppression

- Export JSON versionné de toutes les données personnelles : quadrimestres, cours, chapitres, objectifs, projets, tâches, réglages non sensibles et associations utiles.
- Par défaut, exclure secrets, hachages de mot de passe, sessions et URLs privées de calendrier. L'export doit annoncer ces exclusions.
- Option explicite pour inclure les URLs d'abonnement, avec avertissement.
- Import : validation complète, résumé avant confirmation, mode remplacement uniquement en V1, sauvegarde préalable et transaction ; pas de fusion implicite.
- Un JSON invalide ou incohérent ne modifie rien.
- Les événements de calendrier mis en cache peuvent être régénérés ; les règles et associations manuelles doivent rester exportables.
- L'export portable n'est pas un substitut à la sauvegarde complète et cohérente de la base.

## 13. Exigences non fonctionnelles

### 13.1 Ressources et déploiement

- Une seule instance et un seul conteneur applicatif.
- Pas de service IA, Redis, serveur de base distinct ni worker permanent séparé.
- Cible indicative : moins de 150 Mio au repos ; seuil initial de validation : 250 Mio de mémoire conteneur, protocole documenté dans la spécification technique.
- CPU presque inactif hors requêtes et synchronisation.
- Ni compilation, ni serveur de développement, ni tests permanents en production.
- Persistance sur un volume local ; restauration et redémarrage testés.

### 13.2 Accès et sécurité

Un seul propriétaire. Aucune inscription publique. Mode initial proposé : authentification locale simple par session, même derrière Tailscale/reverse proxy ; aucun nouveau service d'identité. HTTPS assuré par le point d'entrée existant. La sécurité doit être effective côté serveur, pas uniquement dans l'interface.

### 13.3 Intégrité

Validation serveur, transactions, relations cohérentes, migrations versionnées et erreurs explicites. Aucun effacement destructif silencieux. Dates civiles séparées des instants horodatés.

## 14. Critères d'acceptation essentiels

1. Créer un quadrimestre et vérifier les quatre frontières de phase, y compris le dernier jour des examens et le lendemain.
2. Créer un cours et un chapitre avec seulement un titre ; modifier ses trois axes indépendamment.
3. Enregistrer un chapitre vu sur plusieurs dates, puis corriger ces dates.
4. Avec 4 chapitres terminés sur 8, afficher 50 % ; deux chapitres en cours ne changent pas ce pourcentage.
5. Un cours vide ne produit ni NaN ni faux pourcentage.
6. Un plan incomplet est identifié ; l'ajout d'un chapitre modifie seulement les ratios.
7. Des notes préparées à l'avance ne faussent pas le comptage de la matière à rattraper.
8. Un objectif lié au début des examens suit une modification de cette date.
9. Une échéance aujourd'hui n'est pas encore dépassée ; demain, elle l'est si le travail n'est pas terminé.
10. Créer deux projets dans un cours, déplacer une tâche et vérifier la persistance après redémarrage.
11. Une requête non authentifiée ne lit ni ne modifie les données privées.
12. Exporter puis restaurer les données dans une installation de test et comparer les données métier.
13. Une importation invalide ne modifie aucune donnée.
14. Deux synchronisations d'un même flux ne créent pas de doublons ; une exception de récurrence et une annulation sont correctement appliquées.
15. Un échec de flux conserve le dernier calendrier, sans modifier les chapitres.
16. Vérifier l'accès sur téléphone et au clavier, puis mesurer la consommation du conteneur.

## 15. Ordre de livraison

1. Socle technique, persistance, migrations et accès propriétaire.
2. Quadrimestre → cours → chapitres → états datés : tranche verticale utilisable.
3. Calculs, plan incomplet, objectifs, interface responsive.
4. Projets et tâches.
5. Export, import, sauvegarde et restauration.
6. Calendriers sur fixtures, puis validation sur flux universitaire réel.
7. Mesures de ressources, durcissement et documentation de déploiement.

Livrer par étapes vérifiables. Si la compatibilité du flux universitaire ne peut pas être validée, livrer le cœur sans bloquer le projet et documenter clairement cette limite.

## 16. Hors périmètre

IA, chat PDF, génération de synthèses, édition de documents, stockage de supports, répétition espacée, notes d'examen et moyennes, gestion multiutilisateur, synchronisation bidirectionnelle, notifications, constructeur de widgets, plugins, dashboards JSON configurables, API publique complète, haute disponibilité et applications natives.
