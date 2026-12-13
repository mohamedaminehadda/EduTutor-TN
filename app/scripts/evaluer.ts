import { readFileSync } from "node:fs";
import { detecterLangue } from "../src/lib/nlp/langue";
import { rechercher, repondre } from "../src/lib/nlp/qr";
import type { Langue } from "../src/lib/types";

// Évalue le Q/R. dev : réglages. test : jeu gelé, jamais utilisé pour régler un seuil.
// Usage : npm run evaluer -- dev   ou   npm run evaluer -- test

type Exemple = { question: string; langue: Langue; attendues: string[] };

const jeu = process.argv[2] === "test" ? "test" : "dev";
const fichier = new URL(`../data/questions_${jeu}.json`, import.meta.url);
const { origine, questions } = JSON.parse(readFileSync(fichier, "utf8")) as {
  origine: string;
  questions: Exemple[];
};

const pourcentage = (n: number, total: number) =>
  total === 0 ? "-" : `${n}/${total} (${Math.round((100 * n) / total)} %)`;

const lignes = questions.map((exemple) => {
  const trouvees = rechercher(exemple.question).resultats.map((r) => r.diapositive.id);
  const reponse = repondre(exemple.question);
  return {
    ...exemple,
    trouvees,
    abstention: reponse.abstention,
    langueDetectee: detecterLangue(exemple.question),
    dansTop5: exemple.attendues.some((id) => trouvees.includes(id)),
  };
});

console.log(`Jeu : ${jeu} (${questions.length} questions)`);
console.log(`Attention : ${origine}\n`);

const tableau = (["fr", "ar", "tn"] as Langue[]).map((langue) => {
  const groupe = lignes.filter((l) => l.langue === langue);
  const dansCorpus = groupe.filter((l) => l.attendues.length > 0);
  const horsCorpus = groupe.filter((l) => l.attendues.length === 0);
  return {
    langue,
    "rappel@5": pourcentage(dansCorpus.filter((l) => l.dansTop5).length, dansCorpus.length),
    "réponse donnée": pourcentage(dansCorpus.filter((l) => !l.abstention).length, dansCorpus.length),
    "abstention hors corpus": pourcentage(horsCorpus.filter((l) => l.abstention).length, horsCorpus.length),
    "langue détectée": pourcentage(groupe.filter((l) => l.langueDetectee === langue).length, groupe.length),
  };
});
console.table(tableau);

const erreurs = lignes.filter(
  (l) =>
    l.langueDetectee !== l.langue ||
    (l.attendues.length > 0 ? !l.dansTop5 || l.abstention : !l.abstention),
);
console.log(`Erreurs à analyser : ${erreurs.length}`);
for (const e of erreurs) {
  console.log(
    `- ${e.question} | attendu : ${e.attendues.join(", ") || "abstention"} | ` +
      `langue : ${e.langueDetectee} | abstention : ${e.abstention} | top : ${e.trouvees.slice(0, 3).join(", ")}`,
  );
}
