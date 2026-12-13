import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { REFERENCES } from "../src/lib/corpus";
import { anonymiserTexte } from "../src/lib/eval/anonymiser";
import { genererSuite } from "../src/lib/eval/suite";
import type { Langue } from "../src/lib/types";

// Platinum : prépare le dossier publication/ (jeu de réponses notées anonymisé, références, questions,
// suite de tests, carte de données, charte, licence). Usage : npm run publier
// Rien n'est envoyé nulle part : le dossier est à relire par l'enseignant, puis à déposer (Zenodo, GitHub, Hugging Face).

type Reponse = { reference: string; langue: Langue; note: number; texte: string };
type JeuNote = { origine: string; echelle: number; decoupage: Record<"train" | "dev" | "test", string[]>; reponses: Reponse[] };
type JeuQuestions = { origine?: string; questions: { question: string; langue: Langue; attendues: string[] }[] };

const lire = <T>(fichier: string) => JSON.parse(readFileSync(new URL(`../data/${fichier}`, import.meta.url), "utf8")) as T;
const sortie = (chemin: string) => new URL(`../publication/${chemin}`, import.meta.url);
const ecrire = (chemin: string, contenu: string) => writeFileSync(sortie(chemin), contenu.endsWith("\n") ? contenu : `${contenu}\n`, "utf8");

const jeu = lire<JeuNote>("reponses_notees.json");
const synthetique = /SYNTH/i.test(jeu.origine);

const compteurs: Record<string, number> = {};
const anonymiser = (texte: string) => anonymiserTexte(texte, compteurs);

function generateur(graine: number) {
  let etat = graine >>> 0;
  return () => (etat = (Math.imul(etat, 1664525) + 1013904223) >>> 0) / 4294967296;
}

// Mélange déterministe : l'ordre du fichier ne révèle pas l'ordre de saisie des réponses.
function melanger<T>(liste: T[], graine: number): T[] {
  const aleatoire = generateur(graine);
  const copie = [...liste];
  for (let i = copie.length - 1; i > 0; i--) {
    const j = Math.floor(aleatoire() * (i + 1));
    [copie[i], copie[j]] = [copie[j], copie[i]];
  }
  return copie;
}

const decoupe = (reference: string): "train" | "dev" | "test" =>
  (["train", "dev", "test"] as const).find((s) => jeu.decoupage[s].includes(reference)) ?? "train";

const csv = (valeur: string | number | boolean) => {
  const texte = String(valeur);
  const protege = /^[=+\-@]/.test(texte) ? `'${texte}` : texte;
  return /[",\n\r]/.test(protege) ? `"${protege.replace(/"/g, '""')}"` : protege;
};

function main() {
  mkdirSync(sortie("data/"), { recursive: true });

  const lignes = melanger(jeu.reponses, 4242).map((r, i) => ({
    id: `r${String(i + 1).padStart(4, "0")}`,
    reference: r.reference,
    split: decoupe(r.reference),
    langue: r.langue,
    note: r.note,
    sur: jeu.echelle,
    texte: anonymiser(r.texte),
    synthetique,
  }));
  ecrire("data/reponses_notees.jsonl", lignes.map((l) => JSON.stringify(l)).join("\n"));
  ecrire(
    "data/reponses_notees.csv",
    [["id", "reference", "split", "langue", "note", "sur", "texte", "synthetique"].join(","), ...lignes.map((l) => [l.id, l.reference, l.split, l.langue, l.note, l.sur, l.texte, l.synthetique].map(csv).join(","))].join("\n"),
  );

  ecrire(
    "data/references.jsonl",
    REFERENCES.map((r) => JSON.stringify({ id: r.id, chapitre: r.chapitre, notion: r.notion, question: r.question, reference: r.reference, motsCles: r.motsCles })).join("\n"),
  );

  const questions = (["dev", "test"] as const).flatMap((split) =>
    [`questions_${split}.json`, `questions_paraphrases_${split}.json`].flatMap((fichier) =>
      lire<JeuQuestions>(fichier).questions.map((q) => ({
        split,
        type: fichier.includes("paraphrases") ? "paraphrase" : "direct",
        ...q,
        hors_cours: q.attendues.length === 0,
        synthetique: true,
      })),
    ),
  );
  ecrire("data/questions_qr.jsonl", questions.map((q) => JSON.stringify(q)).join("\n"));

  const testReponses = jeu.reponses.filter((r) => jeu.decoupage.test.includes(r.reference));
  const suite = genererSuite(testReponses, (id) => REFERENCES.find((r) => r.id === id)?.motsCles.map((m) => m.split("|")[0]) ?? null);
  ecrire("data/suite_tests.jsonl", suite.map((c) => JSON.stringify({ ...c, texteBase: anonymiser(c.texteBase), textePerturbe: anonymiser(c.textePerturbe) })).join("\n"));

  const compte = <T>(liste: T[], cle: (x: T) => string | number) =>
    liste.reduce<Record<string, number>>((acc, x) => ((acc[String(cle(x))] = (acc[String(cle(x))] ?? 0) + 1), acc), {});
  const moyenneMots = lignes.reduce((t, l) => t + l.texte.split(/\s+/).length, 0) / lignes.length;
  const stats = {
    reponses: lignes.length,
    parLangue: compte(lignes, (l) => l.langue),
    parNote: compte(lignes, (l) => l.note),
    parSplit: compte(lignes, (l) => l.split),
    references: REFERENCES.length,
    questionsQR: questions.length,
    casSuiteTests: suite.length,
    motsParReponse: Math.round(moyenneMots * 10) / 10,
    remplacementsAnonymisation: compteurs,
    synthetique,
  };
  ecrire("data/statistiques.json", JSON.stringify(stats, null, 2));

  const banniere = synthetique
    ? "> **ATTENTION : ces données sont SYNTHÉTIQUES** (écrites par un assistant IA pour tester le code). Les notes ne sont pas celles d'un enseignant. Ne pas utiliser pour entraîner ou évaluer un système réel, ni les présenter comme des annotations humaines.\n\n"
    : "";

  ecrire(
    "DATASHEET.md",
    `# Carte de données · EduTutor TN, réponses courtes notées (module NLP, ESPRIM)

${banniere}## Contenu
- **${stats.reponses} réponses courtes** à ${REFERENCES.length} questions du cours NLP, notées de 0 à ${jeu.echelle}.
- Langues : ${Object.entries(stats.parLangue).map(([l, n]) => `${l} ${n}`).join(", ")} (fr : français, ar : arabe standard, tn : tunisien en lettres arabes).
- Notes : ${Object.entries(stats.parNote).sort().map(([n, c]) => `${n} → ${c}`).join(", ")}.
- Découpage fixé **par question** (aucune question n'est à la fois dans train et test) : ${Object.entries(stats.parSplit).map(([s, n]) => `${s} ${n}`).join(", ")}.
- Longueur moyenne : ${stats.motsParReponse} mots.
- Fichiers : \`data/reponses_notees.jsonl|csv\`, \`data/references.jsonl\` (question, réponse de référence, mots-clés), \`data/questions_qr.jsonl\` (${stats.questionsQR} questions pour le Q/R), \`data/suite_tests.jsonl\` (${stats.casSuiteTests} cas de la suite de tests), \`data/statistiques.json\`.

## Origine et annotation
- Origine déclarée par l'équipe : « ${jeu.origine} »
- Annotateurs : **À COMPLÉTER** (nombre, rôle, formation).
- Grille de notation : **À COMPLÉTER** (lien vers le guide d'annotation).
- Accord entre correcteurs (kappa pondéré) : **À COMPLÉTER**. Il faut au moins deux correcteurs sur un sous-ensemble ; sans cela, aucune qualité d'annotation n'est démontrée.
- Consentement des étudiants et accord de l'enseignant : **À COMPLÉTER** avant diffusion.

## Anonymisation
- Aucune donnée d'identité n'est collectée. Les identifiants sont des numéros mélangés (\`r0001\`...), sans lien avec l'ordre de saisie.
- Remplacement automatique des e-mails, adresses web, numéros de téléphone et pseudonymes : ${Object.keys(compteurs).length === 0 ? "aucun remplacement nécessaire" : Object.entries(compteurs).map(([n, c]) => `${n} ${c}`).join(", ")}.
- **Limite : les noms propres ne sont pas détectés automatiquement.** Une relecture humaine de toutes les réponses est obligatoire avant publication (voir \`CHARTE.md\`).

## Usages prévus et limites
- Prévu : entraîner et évaluer des correcteurs de réponses courtes en NLP, mesurer les biais de longueur et de langue, tester la robustesse (\`data/suite_tests.jsonl\`).
- Non prévu : noter de vrais étudiants sans validation de l'enseignant ; évaluer des personnes.
- Limites : petit jeu, un seul cours, trois langues très inégalement représentées, notes d'un seul enseignant (sauf mention contraire ci-dessus).

## Licence et citation
- Licence proposée : **CC BY 4.0** (à confirmer avec l'enseignant et l'établissement). Voir \`LICENSE\`.
- Citation : à compléter avec les auteurs, l'année et l'adresse du dépôt.
`,
  );

  ecrire(
    "CHARTE.md",
    `# Charte d'usage et d'éthique

1. **Pas d'évaluation réelle sans l'enseignant.** Une note automatique est indicative. Elle n'est jamais utilisée pour une évaluation réelle sans validation de l'enseignant.
2. **Anonymat.** Aucune réponse n'est reliée à un nom, un e-mail ou un identifiant d'étudiant. Il est interdit de chercher à ré-identifier un auteur.
3. **Consentement.** Chaque réponse publiée a été donnée volontairement, après information, et peut être retirée sur demande (écrire à l'équipe, adresse à compléter).
4. **Relecture avant publication.** Un humain relit toutes les réponses pour retirer noms, établissements, anecdotes personnelles ; les remplacements automatiques ne suffisent pas.
5. **Biais.** Tout système entraîné sur ces données doit publier ses résultats **par langue et par longueur de réponse**. Un bon résultat en français ne compense pas un service dégradé en arabe ou en tunisien.
6. **Honnêteté.** Les données synthétiques sont signalées comme telles (champ \`synthetique\`). Il est interdit de les présenter comme des annotations humaines.
7. **Web.** Les réponses de l'assistant qui s'appuient sur le web citent leurs sources ; elles ne sont pas validées par l'enseignant. Seuls des mots-clés de la question sont envoyés aux moteurs de recherche, sans identifiant.
8. **Usage.** Recherche et enseignement. Pas de surveillance, de classement d'étudiants ni de décision automatique les concernant.
`,
  );

  ecrire("LICENSE", "Creative Commons Attribution 4.0 International (CC BY 4.0)\nTexte officiel : https://creativecommons.org/licenses/by/4.0/legalcode\n\nProposition de l'équipe, à confirmer avec l'enseignant et l'établissement avant publication.\nLe code du projet n'est pas couvert par cette licence.");

  ecrire(
    "README.md",
    `# EduTutor TN : jeu de réponses notées, questions Q/R et suite de tests

${banniere}Ressource Platinum du projet P2 (module NLP, ESPRIM 2026-2027). Lire \`DATASHEET.md\` (contenu, annotation, limites) et \`CHARTE.md\` (règles d'usage) avant toute utilisation.

Chargement : \`pandas.read_json("data/reponses_notees.jsonl", lines=True)\`. Le champ \`split\` donne le découpage ; ne jamais choisir un hyperparamètre sur \`test\`.

Rapports reproductibles du projet : \`resultats/\` (calibration, suite de tests, évaluation Silver).
`,
  );

  console.log(`publication/ prêt : ${lignes.length} réponses, ${suite.length} cas de test, ${questions.length} questions.`);
  if (synthetique) console.log("Données SYNTHÉTIQUES : la bannière d'avertissement a été ajoutée. Remplace data/reponses_notees.json par les vraies notes avant diffusion.");
  console.log("À faire à la main : annotateurs, kappa, consentements, relecture des noms (voir DATASHEET.md).");
}

main();
