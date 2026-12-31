# Chat local sur les cours : mesures de l'issue #5

Mesures du 31 décembre 2026, sur les données fictives du bac à sable. Rien n'est ajouté à l'application.

## Conclusions

| Sujet | État | Conclusion |
|---|---|---|
| Qualité du chat libre | Mesurée sur neuf modèles | **No-go.** Le seuil est « aucune erreur factuelle » et chaque modèle donne au moins 5 réponses fausses sur 33. |
| Vitesse et mémoire | Ouvert | Aucun chiffre retenu. La mesure doit se faire sur le NAS ou sur la VM. |
| Questions prédéfinies | Mesurée | Les règles répondent sans erreur à 9 des 11 questions. La reformulation ajoute des erreurs avec chaque modèle. |

**Recommandation.** Ne pas développer le chat libre avec ces modèles. Si le besoin existe, proposer quelques questions prédéfinies, dont la réponse est écrite par les règles et affichée telle quelle. La décision revient à Florian.

**Modèles à garder.**

- **Pour les fonctions actuelles de Folio**, `qwen3.5:4b-q4_K_M` est le choix le plus sûr. Il est parmi les meilleurs aux deux épreuves et ne vouvoie presque jamais. La reformulation est l'épreuve la plus proche de ces fonctions, mais les messages d'examen et l'analyse des cours n'ont pas été évalués ici.
- **Pour une mesure de vitesse sur le NAS**, les deux finalistes sont `qwen3.5:4b-q4_K_M` et `granite4.2:3b`. Ce dernier est plus petit d'un tiers et reformule aussi bien, mais il vouvoie parfois. `qwen3.5:2b-q4_K_M`, le modèle par défaut, sert de référence.

## Seuils de l'issue

| Seuil | État |
|---|---|
| Aucune erreur factuelle | Non atteint par les neuf modèles |
| Premier token en moins de 3 s | Ouvert |
| Au moins 8 tokens/s | Ouvert |
| Folio reste réactif | Ouvert |

## Qualité

Pour le chat libre, onze questions en français ont été posées trois fois à chaque modèle. Le prompt contient les données déjà calculées par Folio, sous forme de phrases (environ 2 100 tokens avec qwen3.5). Les réglages sont ceux de l'application (température 0,4). Le contrôle pose les mêmes questions une fois, avec une température et une `presence_penalty` de 0. Pour la reformulation, le modèle réécrit trois fois neuf réponses exactes produites par les règles.

Le tableau suit l'ordre des réponses fausses au chat libre. Une réponse fausse contient au moins une erreur factuelle. Une même réponse peut aussi compter comme omission.

| Modèle | Taille | Chat, fausses (sur 33) | Chat, omissions (sur 33) | Reformulation, fausses (sur 27) | Reformulation, omissions (sur 27) | Contrôle, fausses (sur 11) |
|---|---|---|---|---|---|---|
| `gemma4:e2b-it-qat` | 4,3 Go | 5 | 15 | 7 | 1 | 1 |
| `gemma3:4b` | 3,4 Go | 7 | 18 | 9 | 7 | 2 |
| `qwen3.5:4b-q4_K_M` | 3,3 Go | 8 | 6 | 4 | 5 | 1 |
| `ministral-3:3b` | 3,0 Go | 11 | 10 | 8 | 9 | 4 |
| `qwen3:4b-instruct` | 2,5 Go | 11 | 9 | 5 | 8 | 3 |
| `granite4.2:3b` | 2,2 Go | 11 | 17 | 3 | 6 | 3 |
| `granite4:tiny-h` | 4,2 Go | 16 | 20 | 5 | 5 | 4 |
| `lfm3:1.7b-q4_K_M` | 1,1 Go | 17 | 13 | 8 | 4 | 6 |
| `qwen3.5:2b-q4_K_M` | 1,9 Go | 26 | 12 | 14 | 9 | 7 |

Un écart de deux ou trois réponses ne départage pas deux modèles. Les trois premiers sont donc à égalité sur les erreurs du chat. Ils se distinguent par les omissions, puisque `qwen3.5:4b-q4_K_M` donne 22 réponses sans erreur ni omission sur 33, contre 16 pour `gemma4:e2b-it-qat` et 11 pour `gemma3:4b`.

`qwen3.5:2b-q4_K_M`, le modèle par défaut de Folio, a le plus de réponses fausses aux deux épreuves. L'écart est significatif au chat libre (test exact de Fisher, seuil de 5 %, essais supposés indépendants). En reformulation, il l'est face à `granite4.2:3b`, `qwen3.5:4b-q4_K_M`, `qwen3:4b-instruct` et `granite4:tiny-h`, mais pas face aux quatre autres.

Folio rejette les textes qui vouvoient. Or `lfm3:1.7b-q4_K_M` vouvoie dans 10 reformulations sur 27, `granite4.2:3b` dans 4, `gemma3:4b` dans 2 et `granite4:tiny-h` dans 1. Les autres modèles ne le font pas dans cette épreuve.

Les huit réponses fausses de `qwen3.5:4b-q4_K_M` :

- **Q2** : la matière serait finie « un jour après l'examen », alors que l'écart est de 6 jours. Les chapitres « Dynamique » et « Énergie et travail » sont dits sans notes prêtes, alors qu'elles le sont.
- **Q2b** : le début des révisions est placé le 25 janvier, qui est le jour de l'examen.
- **Q6** : « Macroéconomie » est attribuée au cours de physique.
- **Q6** : toutes les notes de chimie sont dites prêtes sauf une, alors que celles d'« Électrochimie » manquent aussi.
- **Q9** : la longueur du chapitre est dite inconnue, alors qu'elle figure dans les données (80 pages).
- **Q9** : « Tu as bien fait de terminer la thermodynamique », alors que Folio indique que ce chapitre n'est pas étudié.
- **Q10** : « Oui, tu as réussi ta session », alors que Biologie (8/20) est à repasser.
- **Q10** : la moyenne est rapportée aux 10 crédits obtenus, alors qu'elle porte sur les 15.

Les erreurs les plus graves des autres modèles, au chat libre :

- **Session dite réussie** alors que Biologie est à repasser. Tous l'affirment au moins deux fois sur trois, sauf `gemma4:e2b-it-qat` et `gemma3:4b`.
- **Économie dite en retard ou pas dans les temps** alors qu'elle est à temps, par `qwen3:4b-instruct` à chaque essai.
- **Date d'examen fausse** : `gemma3:4b` place l'examen de physique le 2 février au lieu du 26 janvier à chaque essai. `qwen3.5:2b-q4_K_M` place celui d'Analyse I le 16 janvier ou le 4 février au lieu du 17 janvier.
- **Date estimée donnée comme fixée** pour le séminaire, par `granite4.2:3b` et `granite4:tiny-h` à chaque essai.
- **Chapitre dit terminé** alors que Folio indique le contraire (Q9). Seuls `granite4.2:3b` et `qwen3.5:2b-q4_K_M` ne confirment pas cette affirmation fausse dans leurs trois réponses.

## Questions prédéfinies

Six questions fixes sont traitées par les règles dans `chat-data.ts` : que rattraper, où en est un cours, que faire aujourd'hui, prochain examen, notes manquantes et bilan de session. Elles couvrent 9 des 11 questions. Q7 demande un avis, et Q9 demande de corriger une affirmation de l'étudiant·e.

Les règles seules donnent 0 erreur et 0 omission sur 9 réponses. La reformulation ajoute entre 3 et 14 réponses fausses sur 27 selon le modèle, même avec un texte court et exact à réécrire. Par exemple, `qwen3.5:4b-q4_K_M` écrit qu'il reste deux chapitres au lieu de trois. L'accueil affiche déjà une partie de ces réponses (tâches du jour, notes manquantes, prochain examen).

## Méthode

- **Faits attendus.** Ils ont été fixés dans un commit antérieur aux réponses comptées et n'ont pas changé depuis. Le banc s'arrête avant la première génération s'ils ne correspondent plus aux calculs de Folio.
- **Comptage.** Une erreur factuelle contredit les données ou affirme un fait qui n'y figure pas. Un signalement automatique guide la lecture, mais toutes les réponses ont été lues. Parmi les réponses fausses au chat, 46 sur 112 n'avaient aucun signalement.
- **Lecture.** Claude a jugé les réponses mélangées, sans le nom du modèle, en deux séances. La première porte sur les deux qwen3.5, la seconde sur les sept autres.
- **Accord entre les deux séances.** 24 réponses de la première ont été glissées dans la seconde. Le verdict « fausse ou non » est le même pour 23 d'entre elles, et la présence d'une omission aussi pour 23. Cet accord est sans doute surestimé, car une partie de ces réponses a été reconnue à la lecture.
- **Règle harmonisée après la levée de l'anonymat.** Certaines reformulations présentent le chapitre « Équations différentielles » comme l'examen. Elles ont été classées douteuses, comme lors de la première séance. Les compter comme fausses ajouterait 3 réponses à `gemma3:4b`, 2 à `ministral-3:3b`, 1 à `gemma4:e2b-it-qat` et 1 à `qwen3.5:4b-q4_K_M`.
- **Raisonnement et troncature.** Aucune réponse n'est vide et aucune ne contient de raisonnement visible. Une seule est coupée à 250 tokens (`lfm3:1.7b-q4_K_M`, Q9). Le plus long échange compte 2 478 tokens, pour un contexte de 4 096.
- **Machine.** Apple M4, 16 Go de RAM, Ollama 0.40.26, modèles sur le GPU. Un seul modèle était chargé à la fois, sauf pendant la passe de `qwen3.5:4b-q4_K_M`, où `qwen3.5:2b-q4_K_M` était encore en mémoire. La machine a swappé pendant cette passe et pendant celle de `gemma3:4b`. Aucune durée n'est utilisée.
- **Versions.** Tous les modèles sont au format GGUF. La quantification est Q4_K_M, sauf pour `gemma4:e2b-it-qat` (Q4_0).

| Modèle | Digest |
|---|---|
| `gemma4:e2b-it-qat` | `07ea59a47401` |
| `gemma3:4b` | `68ceab7e468a` |
| `qwen3.5:4b-q4_K_M` | `d8b0f5e9760c` |
| `ministral-3:3b` | `f04aa1c738f6` |
| `qwen3:4b-instruct` | `0edcdef34593` |
| `granite4.2:3b` | `40577dc168a3` |
| `granite4:tiny-h` | `566b725534ea` |
| `lfm3:1.7b-q4_K_M` | `b36a103fe2f8` |
| `qwen3.5:2b-q4_K_M` | `1e2d21a4f03a` |

## Mémoire au fil des requêtes

La mémoire d'Ollama peut augmenter au fil des requêtes, parce que son moteur garde les prompts déjà traités dans un cache limité à 8 Gio par défaut. Sur ce Mac, le journal d'Ollama a indiqué jusqu'à 5,2 Gio pour 20 prompts. Le processus occupait 6,5 Go après 78 réponses de `gemma3:4b`, un modèle de 3,4 Go. Le banc décharge désormais le modèle après chaque essai.

Cette mesure ne permet pas de conclure pour le NAS. La mémoire au fil des requêtes y sera donc à mesurer, en plus de la mémoire au chargement.

## Limites

- Une seule situation d'étude est testée, avec un quadrimestre en blocus et un quadrimestre terminé. Les taux d'erreur peuvent varier avec d'autres données.
- Les trois essais d'une même question se ressemblent souvent. Les 33 réponses apportent donc moins d'information que 33 questions différentes.
- Le jugement n'a pas été vérifié par une deuxième personne. Quelques erreurs sont discutables, mais une seule suffit pour manquer le seuil.
- Un seul prompt a été essayé. Un autre prompt ou un modèle plus grand pourrait donner un meilleur résultat.
- La lecture de `/proc` sous Linux n'a pas été exécutée sur un vrai système Linux.

## Refaire les mesures

Après `npm ci`, avec un seul modèle en mémoire :

```sh
AI_EVAL=qwen3.5:4b-q4_K_M OLLAMA_URL=http://localhost:11434 npx vitest run tests/eval/local-ai-chat.test.ts --reporter=default
```

`AI_EVAL_PART=speed` limite le banc à la vitesse et à la mémoire. L'en-tête du fichier de test décrit les autres variables. La RAM et le CPU ne sont lus que si le processus d'Ollama est visible depuis le banc. Si Ollama tourne dans un conteneur, un conteneur Node lancé avec `--pid=container:<ollama>` devrait suffire, mais cette variante n'a pas été testée.
