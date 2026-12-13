// Vérifie que le correcteur TypeScript donne les mêmes notes que le notebook sur des réponses réelles.
// 1) python scripts/parite_gold.py --gold-dir gold_results --csv eval/grading_test.csv --ui .
// 2) npm run verifier:gold
// Un écart moyen élevé signale un encodeur différent (essaie EDUTUTOR_GOLD_DTYPE=fp32) ou un export périmé.
import { readFileSync } from "node:fs";
import path from "node:path";
import { encoderGold } from "../src/lib/nlp/goldEncodeur";
import { noterGold, preparerModele, type ModeleGoldJson } from "../src/lib/nlp/goldCoeur";
import { detecterLangue } from "../src/lib/nlp/langue";

type Cas = { question: string; reference: string; reponse: string; note_python: number };
const lire = (f: string) => JSON.parse(readFileSync(path.resolve(process.cwd(), "data", f), "utf8"));
const modele = preparerModele(lire("modele_gold.json") as ModeleGoldJson);
const cas = lire("parite_gold.json") as Cas[];

const embed = async (textes: string[]) => {
  const v = await encoderGold(modele.encodeur, textes);
  if (!v) throw new Error("encodeur Gold indisponible");
  return v;
};

async function main() {
  const ecarts: number[] = [];
  for (const c of cas) {
    const { score } = await noterGold(modele, embed, {
      question: c.question,
      reference: c.reference,
      reponse: c.reponse,
      langue: detecterLangue(c.reponse),
    });
    ecarts.push(Math.abs(score - c.note_python));
    console.log(`Python ${c.note_python.toFixed(1)} | TypeScript ${score.toFixed(1)} | écart ${ecarts.at(-1)!.toFixed(2)}`);
  }
  const moyen = ecarts.reduce((a, b) => a + b, 0) / ecarts.length;
  console.log(`\nÉcart absolu moyen : ${moyen.toFixed(2)} point(s) sur 20, maximum ${Math.max(...ecarts).toFixed(2)} (${cas.length} cas)`);
  process.exit(moyen > 0.5 ? 1 : 0);
}

main();
