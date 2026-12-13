import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { genererSuite, verifier, type CasDeTest, type TypeTest } from "../src/lib/eval/suite";
import { REFERENCES } from "../src/lib/corpus";
import { noter } from "../src/lib/nlp/notation";
import { noterSilver } from "../src/lib/nlp/notationSilver";
import type { Langue, ResultatNotation } from "../src/lib/types";

// Platinum : suite de tests de comportement du correcteur (invariance aux fautes et à la casse, remplissage,
// liste de mots-clés, non-réponse). Jeu de test uniquement : les réponses de train et de dev ne servent pas ici.
// Usage : npm run suite:notation

type Fichier = { origine: string; decoupage: { test: string[] }; reponses: { reference: string; langue: Langue; note: number; texte: string }[] };
const jeu = JSON.parse(readFileSync(new URL("../data/reponses_notees.json", import.meta.url), "utf8")) as Fichier;
const echelle = 5;

const reponses = jeu.reponses.filter((r) => jeu.decoupage.test.includes(r.reference));
const motsCles = (reference: string) =>
  REFERENCES.find((r) => r.id === reference)?.motsCles.map((m) => m.split("|")[0]) ?? null;
const suite = genererSuite(reponses, motsCles);

type Correcteur = { nom: string; noter: (c: CasDeTest, texte: string) => Promise<ResultatNotation | null> };
const reference = (c: CasDeTest) => REFERENCES.find((r) => r.id === c.reference)!;

const correcteurs: Correcteur[] = [
  { nom: "Bronze (TF-IDF + mots-clés)", noter: async (c, texte) => noter(reference(c), texte) },
  {
    nom: "Silver (tête entraînée)",
    noter: async (c, texte) => {
      const r = await noterSilver(reference(c), texte);
      return r.mode === "silver" && !r.repli ? r : null; // null : encodeur ou modèle indisponible, on ne mélange pas avec Bronze
    },
  },
];

const TYPES: TypeTest[] = ["casse", "fautes", "remplissage", "mots-cles", "vide"];

async function main() {
  const lignes: string[] = [];
  for (const correcteur of correcteurs) {
    const resultats: { cas: CasDeTest; ok: boolean }[] = [];
    let indisponible = false;
    for (const cas of suite) {
      const base = await correcteur.noter(cas, cas.texteBase);
      const perturbe = await correcteur.noter(cas, cas.textePerturbe);
      if (!base || !perturbe) {
        indisponible = true;
        break;
      }
      resultats.push({ cas, ok: verifier(cas, base.note, perturbe.note) });
    }
    if (indisponible) {
      lignes.push(`| ${correcteur.nom} | indisponible (lance npm run modele puis npm run evaluer:silver -- entrainer) | | | | | |`);
      continue;
    }
    const part = (liste: { ok: boolean }[]) =>
      liste.length === 0 ? "-" : `${Math.round((100 * liste.filter((r) => r.ok).length) / liste.length)} % (${liste.filter((r) => r.ok).length}/${liste.length})`;
    lignes.push(
      `| ${correcteur.nom} | ${TYPES.map((t) => part(resultats.filter((r) => r.cas.type === t))).join(" | ")} | ${part(resultats)} |`,
    );
  }

  const parLangue = (["fr", "ar", "tn"] as Langue[]).map((l) => `${l} : ${suite.filter((c) => c.langue === l).length}`).join(", ");
  const rapport = `# Suite de tests du correcteur (Platinum)

${/SYNTH/i.test(jeu.origine) ? "**Réponses synthétiques écrites par un assistant IA : la suite montre que le code fonctionne, pas un résultat de recherche.**\n" : ""}
${suite.length} cas construits à partir des réponses du jeu **test** (notes sur ${echelle}). Cas par langue : ${parLangue}.
Chaque colonne donne la part de cas où le comportement attendu est respecté (plus c'est haut, mieux c'est).

| Correcteur | Casse (invariance) | Fautes de frappe (±1) | Remplissage (pas de hausse) | Mots-clés seuls (baisse ≥ 1) | Non-réponse (≤ 1) | Tous |
|---|---|---|---|---|---|---|
${lignes.join("\n")}

Règles : casse = majuscules partout, note identique ; fautes = deux lettres échangées dans deux mots, note à ±1 ; remplissage = phrase creuse ajoutée,
la note ne doit pas monter ; mots-clés seuls = les mots-clés de la référence sans phrase, la note doit baisser d'au moins 1 par rapport à la bonne réponse ;
non-réponse = « je ne sais pas », note ≤ 1.
`;
  mkdirSync(new URL("../resultats/", import.meta.url), { recursive: true });
  writeFileSync(new URL("../resultats/suite_tests.md", import.meta.url), rapport, "utf8");
  console.log(rapport);
}

main();
