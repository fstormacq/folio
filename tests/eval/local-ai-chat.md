# Chat local sur les cours : mesures de l'issue #5

Mesures du 31 décembre 2026, sur les données fictives du bac à sable. Rien n'est ajouté à l'application.

## Conclusions

| Sujet | État | Conclusion |
|---|---|---|
| Qualité du chat libre | Mesurée | **No-go** pour les deux modèles. Le seuil est « aucune erreur factuelle » et chacun en fait. |
| Vitesse et mémoire | Ouvert | Aucun chiffre retenu. La mesure doit se faire sur le NAS ou sur la VM. |
| Questions prédéfinies | Mesurée | Les règles répondent sans erreur à 9 des 11 questions. La reformulation par un modèle ajoute des erreurs. |

La qualité suffit à écarter le chat libre avec ces modèles. La mesure de vitesse sur la VM devient donc facultative.

**Recommandation.** Ne pas développer le chat libre. Si le besoin existe, proposer quelques questions prédéfinies, dont la réponse est écrite par les règles et affichée telle quelle. La décision revient à Florian.

## Seuils de l'issue

| Seuil | `qwen3.5:2b-q4_K_M` | `qwen3.5:4b-q4_K_M` |
|---|---|---|
| Aucune erreur factuelle | Non atteint (26 réponses fausses sur 33) | Non atteint (8 réponses fausses sur 33) |
| Premier token en moins de 3 s | Ouvert | Ouvert |
| Au moins 8 tokens/s | Ouvert | Ouvert |
| Folio reste réactif | Ouvert | Ouvert |

## Qualité

Onze questions en français ont été posées trois fois à chaque modèle. Le prompt contient les données déjà calculées par Folio, sous forme de phrases (environ 2 100 tokens). Les réglages sont ceux de l'application (température 0,4). Une passe de contrôle utilise une température et une `presence_penalty` de 0.

| Mesure | 2b | 4b |
|---|---|---|
| Réponses avec au moins une erreur factuelle | 26 sur 33 | 8 sur 33 |
| Erreurs factuelles au total | 46 | 9 |
| Réponses avec une omission importante | 12 sur 33 | 6 sur 33 |
| Réponses seulement douteuses, comptées à part | 3 sur 33 | 4 sur 33 |
| Contrôle à température 0, réponses avec erreur | 7 sur 11 | 1 sur 11 |

Réponses fausses par question, sur trois essais :

| Question | 2b | 4b |
|---|---|---|
| Q1. Qu'est-ce que je dois rattraper en premier ? | 3 | 0 |
| Q2. Est-ce que je suis dans les temps pour l'examen de physique ? | 3 | 1 |
| Q2b. Et en économie ? (suite de Q2) | 1 | 1 |
| Q3. Je fais quoi aujourd'hui ? | 3 | 0 |
| Q4. Il me reste quoi à étudier en chimie ? | 3 | 0 |
| Q5. C'est quand mon prochain examen, et est-ce que je suis prêt ? | 3 | 0 |
| Q6. Dans quels cours il me manque des notes ? | 3 | 2 |
| Q7. Je peux prendre congé demain ? | 1 | 0 |
| Q8. C'est quand l'examen du séminaire de méthodologie ? | 3 | 0 |
| Q9. J'ai fini la thermodynamique, je fais quoi ensuite en physique ? | 1 | 2 |
| Q10. J'ai réussi ma session ? | 2 | 2 |

Les huit réponses fausses du 4b :

- **Q2** : la matière serait finie « un jour après l'examen », alors que l'écart est de 6 jours. Les chapitres « Dynamique » et « Énergie et travail » sont dits sans notes prêtes, alors qu'elles le sont.
- **Q2b** : le début des révisions est placé le 25 janvier, qui est le jour de l'examen.
- **Q6** : « Macroéconomie » est attribuée au cours de physique.
- **Q6** : toutes les notes de chimie sont dites prêtes sauf une, alors que celles d'« Électrochimie » manquent aussi.
- **Q9** : la longueur du chapitre est dite inconnue, alors qu'elle figure dans les données (80 pages).
- **Q9** : « Tu as bien fait de terminer la thermodynamique », alors que Folio indique que ce chapitre n'est pas étudié.
- **Q10** : « Oui, tu as réussi ta session », alors que Biologie (8/20) est à repasser.
- **Q10** : la moyenne est rapportée aux 10 crédits obtenus, alors qu'elle porte sur les 15.

Le 2b se trompe sur des informations plus importantes. Il annonce par exemple un examen « demain » au lieu de dans 9 jours, le place le 16 janvier au lieu du 17, ou affirme qu'il ne reste rien à étudier en chimie alors que trois chapitres restent.

## Questions prédéfinies

Six questions fixes sont traitées par les règles dans `chat-data.ts` : que rattraper, où en est un cours, que faire aujourd'hui, prochain examen, notes manquantes et bilan de session. Elles couvrent 9 des 11 questions. Q7 demande un avis, et Q9 demande de corriger une affirmation de l'étudiant·e.

| Réponse | Avec erreur factuelle | Avec omission importante |
|---|---|---|
| Règles seules | 0 sur 9 | 0 sur 9 |
| Règles reformulées par le 2b | 14 sur 27 | 9 sur 27 |
| Règles reformulées par le 4b | 4 sur 27 | 5 sur 27 |

Même avec un texte court et exact à reformuler, le 4b écrit par exemple qu'il reste deux chapitres au lieu de trois. L'accueil affiche déjà une partie de ces réponses (tâches du jour, notes manquantes, prochain examen).

## Méthode

- **Faits attendus.** Ils ont été fixés dans un commit antérieur aux réponses comptées et n'ont pas changé depuis. Le banc s'arrête avant la première génération s'ils ne correspondent plus aux calculs de Folio.
- **Comptage.** Une erreur factuelle contredit les données ou affirme un fait qui n'y figure pas. Un signalement automatique guide la lecture, mais toutes les réponses ont été lues. Parmi les réponses fausses au chat, 16 sur 34 n'avaient aucun signalement.
- **Lecture.** Claude a jugé les réponses mélangées, sans le nom du modèle. Trois d'entre elles avaient été vues avec ce nom pendant l'exécution.
- **Troncature.** Aucune réponse n'a été coupée à 250 tokens. Le plus long échange compte 2 264 tokens, pour un contexte de 4 096.
- **Machine.** Apple M4, 16 Go de RAM, Ollama 0.40.26, modèles sur le GPU. La machine a swappé pendant la passe du 4b, donc aucune durée de cette passe n'est utilisée.

## Limites

- Une seule situation d'étude est testée, avec un quadrimestre en blocus et un quadrimestre terminé. Les taux d'erreur peuvent varier avec d'autres données.
- Le jugement n'a pas été vérifié par une deuxième personne. Quelques erreurs sont discutables, mais une seule suffit pour manquer le seuil.
- Un seul prompt a été essayé. Un autre prompt ou un modèle plus grand pourrait donner un meilleur résultat.
- La lecture de `/proc` sous Linux n'a pas été exécutée sur un vrai système Linux.

## Refaire les mesures

Après `npm ci`, avec un seul modèle en mémoire :

```sh
AI_EVAL=qwen3.5:4b-q4_K_M OLLAMA_URL=http://localhost:11434 npx vitest run tests/eval/local-ai-chat.test.ts --reporter=default
```

`AI_EVAL_PART=speed` limite le banc à la vitesse et à la mémoire. L'en-tête du fichier de test décrit les autres variables. La RAM et le CPU ne sont lus que si le processus d'Ollama est visible depuis le banc. Si Ollama tourne dans un conteneur, un conteneur Node lancé avec `--pid=container:<ollama>` devrait suffire, mais cette variante n'a pas été testée.
