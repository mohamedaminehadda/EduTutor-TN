# EduTutor TN

Tuteur du module NLP (projet P2, ESPRIM 2026-2027) : **versions Bronze, Silver et Gold**, qui cohabitent dans la même application. Un sélecteur de version est affiché sur chaque page (Gold : page Notation).

- **Questions** : réponse tirée du cours, avec la diapositive citée. La réponse est écrite **dans la langue de la question** : français, arabe standard ou tunisien (lettres arabes). L'outil s'abstient si le cours ne contient pas la réponse.
- **Quiz** : quiz à trous par règles (Bronze) ; questions rédigées par un LLM ouvert puis filtrées (Silver).
- **Notation** : note indicative d'une réponse courte (sur 5 en Bronze et Silver, **sur 20 en Gold avec l'explication de la note**), avec les notions à ajouter.
- **Audit** : biais de longueur et de langue, hallucinations des retours, LLM-juge, explicabilité (résultats du notebook Gold).
- **Enseignant** : notions les moins comprises, sujets demandés et activité par langue.

Technologies : Next.js 16, React 19, TypeScript, Tailwind CSS 4, Supabase, transformers.js (encodeur), Ollama (LLM, facultatif).

## Bronze et Silver

| Composant | Bronze | Silver |
|---|---|---|
| Recherche | BM25 + glossaire AR / TN (`bm25.ts`) | **Dense** (multilingual-e5-small) fusionnée avec BM25 par Reciprocal Rank Fusion (`recherche.ts`) |
| Réponse | 2 phrases du cours choisies par IDF | Phrases choisies par similarité dense ; **LLM ouvert** avec citations `[1]` si Ollama est lancé, vérifiées (citations valides, fidélité aux extraits) |
| Abstention | Score BM25 et couverture des termes | Règle Bronze **ou** similarité dense ≥ seuil réglé sur dev (`qrSilver.ts`) |
| Quiz | Texte à trous par règles (`quiz.ts`) | Questions du **LLM**, filtres déterministes (ancrage dans la diapositive, pas de fuite, distracteurs distincts) puis **LLM-juge** ; repli sur les règles (`quizSilver.ts`) |
| Notation | TF-IDF + mots-clés + seuils (`notation.ts`) | **Tête entraînée** sur l'encodeur : 3 graines, moyenne des trois (`tete.ts`, `notationSilver.ts`) |
| Retour | Phrase par palier de note | Rédigé par le LLM guidé par la référence, écarté s'il cite une autre notion du cours |

Gold ajoute à la notation Silver un correcteur plus simple et mieux contrôlé (voir la section Gold ci-dessous), un retour qui ne peut pas inventer et un audit des biais.

Chaque composant Silver retombe sur Bronze s'il est indisponible : l'interface affiche alors la version réellement utilisée.

## Gold : notation expliquée et auditée

Le notebook `EduTutor_Gold.ipynb` (Python) produit le correcteur et l'audit ; l'interface les utilise sans réentraîner quoi que ce soit.

| Exigence Gold | Dans l'interface |
|---|---|
| Notation | Mode **Gold** de la page Notation : note sur 20 par régression Ridge sur 6 variables (proximité sémantique avec la référence et la question, TF-IDF, couverture et précision lexicales, longueur relative), `goldCoeur.ts` |
| Explicabilité | « Pourquoi cette note ? » : éléments de la référence retrouvés / manquants, passages non retrouvés, effet de chaque phrase (occlusion), contribution de chaque variable |
| Hallucinations des retours | Le retour Gold est **déterministe** (version 3 du notebook) : il cite uniquement la référence et la réponse de l'étudiant |
| Trois langues | La langue est détectée (FR / AR / tunisien) et le retour utilise le gabarit arabe quand la réponse ou la référence est en arabe |
| Biais, LLM-juge, hallucinations mesurées | Page **/audit**, lue dans `data/audit_gold.json` (aucun chiffre écrit à la main) |

### Brancher le notebook

1. Exécuter le notebook Gold jusqu'au bout (les cellules d'annotation humaine s'arrêtent tant que les fichiers ne sont pas remplis : l'audit les signale alors comme absentes).
2. Exporter vers l'interface :

```bash
python scripts/export_gold.py --gold-dir chemin/vers/gold_results --ui .
```

Cela écrit `data/modele_gold.json` (Ridge, TF-IDF, seuils d'alignement), `data/audit_gold.json` et `public/audit/*.png`.

3. Télécharger l'encodeur Gold une fois (même modèle que le notebook, `multilingual-e5-base`, environ 1 Go en fp32) :

```bash
npm run modele:gold
```

4. Vérifier que l'interface note comme le notebook :

```bash
python scripts/parite_gold.py --gold-dir chemin/vers/gold_results --csv chemin/vers/grading_test.csv --ui .
npm run verifier:gold
```

Le port TypeScript a été comparé à `gold_lib.py` avec un encodeur de test : variables, notes, alignements, occlusions et retours identiques. Avec le vrai encodeur, un écart peut venir de la quantification ou de la version du modèle : c'est ce que mesure `verifier:gold`. `EDUTUTOR_GOLD_DTYPE=q8` allège le modèle mais décale un peu les similarités.

Sans `data/modele_gold.json` ou sans encodeur, la page Notation retombe sur Silver, puis sur Bronze, et affiche la version réellement utilisée.

## Lancer le site

Il faut [Node.js](https://nodejs.org) 20.9 ou plus récent.

```bash
npm install
npm run modele
npm run dev
```

`npm run modele` télécharge une seule fois l'encodeur (environ 130 Mo, depuis huggingface.co) dans `modeles/`. Ensuite il fonctionne hors ligne. Sans cette étape, le site marche quand même en Bronze.

Ouvrir <http://localhost:3000>. Le site fonctionne sans Supabase : l'activité reste alors en mémoire et disparaît au redémarrage.

## LLM ouvert avec Ollama (facultatif)

1. Installer [Ollama](https://ollama.com) puis récupérer un petit modèle, par exemple `ollama pull qwen2.5:3b`.
2. Copier `.env.example` en `.env.local` et renseigner `OLLAMA_MODEL=qwen2.5:3b`.
3. Relancer `npm run dev`. La page Questions affiche « LLM ouvert (qwen2.5:3b) ».

Aucune API payante n'est utilisée. Les parties qui dépendent du LLM ont été testées avec un faux serveur Ollama (`npm run essais`), **pas avec un vrai modèle** : la qualité réelle des questions et des réponses générées reste à mesurer.

## Connecter Supabase (facultatif)

1. Créer un projet sur [supabase.com](https://supabase.com).
2. Coller le contenu de `supabase/schema.sql` dans **SQL Editor**, puis l'exécuter.
3. Copier `.env.example` en `.env.local` et remplir `SUPABASE_URL` et `SUPABASE_SERVICE_ROLE_KEY`.
4. Relancer `npm run dev`.

La clé `service_role` reste côté serveur. Ne jamais la mettre dans le code ni la publier sur Git.

## Remplacer les données d'exemple

| Fichier | Contenu | À faire |
|---|---|---|
| `data/cours.json` | Diapositives | Remplacer par les vrais supports du module |
| `data/references.json` | Questions, références et mots-clés de la notation | Faire valider par l'enseignant |
| `data/glossaire.json` | Termes AR / TN vers le français | Compléter avec le vocabulaire du cours |
| `data/questions_dev.json`, `data/questions_test.json` | Questions d'évaluation | Remplacer par les questions annotées par l'équipe |
| `data/questions_paraphrases_dev.json`, `data/questions_paraphrases_test.json` | Questions qui reformulent le cours (peu de mots communs) | Idem |
| `data/reponses_notees.json` | 120 réponses courtes avec note de 0 à 5, découpées par question en train / dev / test | Remplacer par les 300 réponses notées par l'enseignant |
| `data/modele_gold.json`, `data/audit_gold.json`, `public/audit/` | Correcteur et audit Gold | Générés par `scripts/export_gold.py` à partir du notebook, ne pas éditer à la main |

Après avoir remplacé `reponses_notees.json` ou le cours, relancer `npm run evaluer:silver -- regler` puis `npm run evaluer:silver -- entrainer`.

## Évaluer

Bronze (rappel@5, abstention, langue) :

```bash
npm run evaluer -- dev
npm run evaluer -- test
```

Silver (Q/R, abstention, notation, ablations, bootstrap) :

```bash
npm run evaluer:silver -- regler      # choisit seuil dense et réglages de la tête, sur dev uniquement
npm run evaluer:silver -- entrainer   # entraîne les 3 têtes finales sur train + dev, jamais test
npm run evaluer:silver -- dev
npm run evaluer:silver -- test        # jeu gelé : ne sert jamais à choisir un seuil
npm run essais                        # tests de la partie LLM et des réponses FR / AR / tunisien, avec un faux serveur Ollama
npm run verifier:traductions          # chaque diapositive a sa traduction arabe et tunisienne, alignée phrase par phrase
```

Les rapports sont écrits dans `resultats/` (`silver_dev.md`, `silver_test.md`). Le journal des expériences est dans `experiments.md`.

## Réponses en arabe et en tunisien

Le cours est en français, mais la réponse suit la langue de la question :

| Question | Réponse |
|---|---|
| Français | Phrases du cours, en français |
| Arabe standard | Traduction arabe des mêmes phrases |
| Tunisien (lettres arabes ou arabizi) | Traduction en dialecte tunisien des mêmes phrases |

Comment ça marche, sans LLM ni service payant :

1. `detecterLangue` (`langue.ts`) repère la langue de la question (script, mots propres au tunisien comme شنوة / علاش / برشا, négation « ما ... ش », arabizi).
2. La recherche et le choix des phrases se font toujours sur le texte français (BM25, encodeur) : la qualité de recherche ne change pas.
3. `data/traductions.json` donne, pour chaque diapositive, le titre et les phrases en arabe (`ar`) et en tunisien (`tn`), **alignés phrase par phrase** avec `data/cours.json`. La phrase retenue est affichée dans sa version traduite, avec une source traduite elle aussi (`src/lib/traductions.ts`).
4. Avec Ollama, le LLM reçoit une consigne dans la langue voulue et la traduction des extraits. Sa réponse est refusée (et remplacée par la traduction du cours) si elle n'est pas surtout en lettres arabes ou si elle sort des extraits.

Si le cours change : mettre à jour `data/traductions.json`, puis lancer `npm run verifier:traductions`, qui liste les diapositives sans traduction ou dont le nombre de phrases ne correspond plus.

## Résultats Silver sur le jeu test

**Ces chiffres viennent de données synthétiques écrites par un assistant IA (cours, questions, réponses notées). Ils montrent que le code fonctionne ; ce ne sont pas des résultats de recherche.** Les jeux sont petits (10 questions de paraphrase, 30 réponses notées) : aucune de ces différences n'est établie sur de vraies données.

**Q/R sur paraphrases** (10 questions dans le cours, 4 hors cours) :

| Système | rappel@5 | MRR | Réponses données | Abstention hors cours |
|---|---|---|---|---|
| Bronze (BM25) | 90 % | 0.72 | 40 % | 100 % |
| Silver (hybride) | 90 % | 0.70 | 70 % | 100 % |

Le gain de Silver vient de l'abstention : il répond à plus de reformulations, sans changer le rappel@5 et avec un MRR un peu plus bas. Sur les questions du cours, BM25 fait déjà 100 % de rappel@5 et un MRR de 1.00 (hybride : 100 % et 0.97).

**Notation** (30 réponses de 3 questions jamais vues à l'entraînement, 3 graines) :

| Système | Spearman | Kappa pondéré | Erreur absolue |
|---|---|---|---|
| Bronze | 0.76 | 0.67 | 1.03 |
| Silver (toutes variables) | 0.95 ± 0.00 | 0.92 ± 0.01 | 0.38 ± 0.02 |
| Ablation : sans variables denses | 0.93 ± 0.01 | 0.90 ± 0.01 | 0.52 ± 0.02 |
| Ablation : sans variables lexicales | 0.94 ± 0.01 | 0.93 ± 0.02 | 0.38 ± 0.05 |
| Ablation : sans la référence | 0.91 ± 0.00 | 0.91 ± 0.01 | 0.56 ± 0.04 |

Bootstrap apparié contre Bronze : erreur absolue −0.67 [−1.13 ; −0.20], Spearman +0.19 [+0.03 ; +0.42] (intervalles à 95 %). Les variables lexicales n'apportent rien de plus une fois les variables denses présentes ; l'écart d'erreur pourrait venir de la façon dont les réponses synthétiques ont été écrites.

## Organisation du code

| Lot | Rôle | Fichiers |
|---|---|---|
| A · Corpus et langue | Normalisation, tokenisation, identification de langue | `src/lib/nlp/texte.ts`, `langue.ts`, `data/` |
| B · Génération de questions | Quiz par règles (Bronze), par LLM filtré (Silver) | `quiz.ts`, `quizSilver.ts`, `llm.ts` |
| C · Notation | TF-IDF et mots-clés ; tête entraînée sur l'encodeur ; correcteur Gold expliqué | `notation.ts`, `caracteristiques.ts`, `tete.ts`, `notationSilver.ts`, `goldCoeur.ts`, `goldEncodeur.ts`, `notationGold.ts` |
| D · Questions-réponses | BM25 ; recherche dense, hybride, citations, abstention | `bm25.ts`, `qr.ts`, `embeddings.ts`, `recherche.ts`, `qrSilver.ts` |
| E · Évaluation et application | Interface, API, journal, évaluation, audit Gold | `src/app/`, `src/app/audit/`, `src/lib/audit.ts`, `src/lib/stockage.ts`, `src/lib/eval/metriques.ts`, `scripts/` |

## Limites de cette version

- Les corpus, références, questions et réponses notées fournis sont des **exemples générés par IA**. Ce ne sont ni les supports du module ni des annotations humaines : ils ne doivent pas être présentés comme tels, et leurs scores ne sont pas des résultats de recherche.
- **La notation Silver n'est pas un fine-tuning complet** : l'encodeur reste gelé et seule une petite tête de 8 neurones est entraînée sur 90 réponses. Le fine-tuning de l'encodeur (CamemBERT, XLM-R…) sur les 300 réponses de l'enseignant reste à faire, sur GPU (Colab ou Kaggle).
- Le LLM ouvert n'a pas été essayé avec un vrai modèle. La validation du LLM-juge du quiz contre l'enseignant est faite dans le notebook Gold et affichée sur `/audit` ; tant qu'elle n'est pas faite, les questions générées doivent être relues avant d'être diffusées.
- Gold : le retour est déterministe et ne cite que la référence et la réponse. Il est donc fidèle mais peu rédigé, et les passages « non retrouvés » sont à vérifier, pas forcément faux. Le retour en arabe ou en tunisien cite la référence dans sa langue d'origine (le français si le cours est en français).
- Gold : l'encodeur du correcteur est `multilingual-e5-base` (celui du notebook), distinct de `multilingual-e5-small` utilisé par Silver : deux modèles à télécharger.
- Il n'y a pas de suivi de dialogue ni de résolution de coréférence dans les questions (prévu dans le pipeline cible).
- Les seuils (abstention dense, notes 0 à 5) sont réglés sur 26 questions et 20 réponses de dev : ils doivent être recalibrés sur les vraies données.
- L'encodeur e5-small est peu à l'aise avec l'arabizi et les questions courtes en arabe : sur le jeu test, les 3 reformulations en arabe ou en tunisien sont refusées à tort.
- La réponse en arabe ou en tunisien reprend la **traduction** du cours (`data/traductions.json`), écrite pour le corpus d'exemple : elle doit être relue par l'enseignant, et refaite si le cours est remplacé (voir « Réponses en arabe et en tunisien »). Une diapositive sans traduction répond en français, et l'interface le dit.
- Une réponse remplie de mots-clés peut obtenir une note trop haute. Le biais de longueur et de langue du correcteur Gold est mesuré dans le notebook et affiché sur `/audit` ; il vaut ce que valent la taille et la qualité des réponses notées par l'enseignant. Le correcteur Silver n'est pas audité.
- La note n'est jamais utilisée pour une évaluation réelle sans validation de l'enseignant.
- L'espace enseignant n'a pas de mot de passe. Il n'affiche que des totaux anonymes, mais il faudra le protéger avant une mise en ligne.
- Le code a été écrit avec un assistant IA : à déclarer dans le rapport, comme l'exige le cadre du projet.

## Suite du projet

- **Silver, à terminer** : fine-tuning de l'encodeur sur les vraies réponses notées, essai d'un vrai LLM ouvert, bootstrap sur les vraies données.
- **Gold, à terminer** : annotations humaines (retours, explications, LLM-juge), suivi de dialogue et coréférence dans les questions.
- **Platinum** : jeu de données publié, étude avec de vrais étudiants.
