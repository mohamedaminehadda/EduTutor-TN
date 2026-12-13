import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { bootstrapApparie, ecartType, moyenne } from "../src/lib/eval/metriques";
import { rechercherSilver } from "../src/lib/nlp/recherche";

// Platinum : calibration de la confiance du Q/R. Le cosinus dense du meilleur passage n'est pas une probabilité ;
// une régression logistique à une variable (échelle de Platt), ajustée sur dev UNIQUEMENT, le transforme en
// probabilité que « répondre avec ce passage est juste » (passage attendu en tête ; pour une question hors cours,
// toute réponse est fausse). Mesuré sur le jeu test gelé : ECE, score de Brier, courbe de fiabilité.
// Usage : npm run calibrer

type Exemple = { question: string; langue: string; attendues: string[] };
type Point = { score: number; juste: number };

const lire = (fichier: string) =>
  (JSON.parse(readFileSync(new URL(`../data/${fichier}`, import.meta.url), "utf8")) as { questions: Exemple[] }).questions;

async function points(questions: Exemple[]): Promise<Point[]> {
  const sortie: Point[] = [];
  for (const q of questions) {
    const recherche = await rechercherSilver(q.question);
    if (!recherche) throw new Error("Encodeur indisponible : lance d'abord npm run modele.");
    const premier = recherche.candidats[0];
    sortie.push({
      score: premier.dense ?? 0,
      juste: q.attendues.length > 0 && q.attendues.includes(premier.diapositive.id) ? 1 : 0,
    });
  }
  return sortie;
}

type Platt = { a: number; b: number };
const sigmoide = (z: number) => 1 / (1 + Math.exp(-z));
const proba = ({ a, b }: Platt, score: number) => sigmoide(a * score + b);

// Régression logistique 1-D par méthode de Newton, avec une petite pénalité L2 (jeux presque séparables).
function ajuster(donnees: Point[]): Platt {
  const m = moyenne(donnees.map((d) => d.score));
  const s = ecartType(donnees.map((d) => d.score)) || 1;
  let a = 0;
  let b = 0;
  const lambda = 1e-2;
  for (let tour = 0; tour < 100; tour++) {
    let ga = lambda * a;
    let gb = 0;
    let haa = lambda;
    let hab = 0;
    let hbb = 0;
    for (const { score, juste } of donnees) {
      const x = (score - m) / s;
      const p = sigmoide(a * x + b);
      ga += (p - juste) * x;
      gb += p - juste;
      haa += p * (1 - p) * x * x;
      hab += p * (1 - p) * x;
      hbb += p * (1 - p);
    }
    const det = haa * hbb - hab * hab || 1e-9;
    a -= (hbb * ga - hab * gb) / det;
    b -= (haa * gb - hab * ga) / det;
  }
  // Retour à l'échelle d'origine du cosinus.
  return { a: a / s, b: b - (a * m) / s };
}

const BACS = 5;

function fiabilite(p: number[], y: number[]) {
  const bacs = Array.from({ length: BACS }, () => ({ n: 0, p: 0, y: 0 }));
  p.forEach((valeur, i) => {
    const bac = bacs[Math.min(BACS - 1, Math.floor(valeur * BACS))];
    bac.n += 1;
    bac.p += valeur;
    bac.y += y[i];
  });
  const ece = bacs.reduce((t, bac) => t + (bac.n / p.length) * (bac.n === 0 ? 0 : Math.abs(bac.y / bac.n - bac.p / bac.n)), 0);
  return { bacs, ece };
}

const brier = (p: number[], y: number[]) => moyenne(p.map((v, i) => (v - y[i]) ** 2));

// Intervalle de confiance à 95 % de l'ECE par rééchantillonnage des questions de test.
function icEce(p: number[], y: number[], tirages = 2000): [number, number] {
  let graine = 12345;
  const alea = () => ((graine = (graine * 1664525 + 1013904223) % 4294967296) / 4294967296);
  const valeurs: number[] = [];
  for (let t = 0; t < tirages; t++) {
    const indices = p.map(() => Math.floor(alea() * p.length));
    valeurs.push(fiabilite(indices.map((i) => p[i]), indices.map((i) => y[i])).ece);
  }
  valeurs.sort((a, b) => a - b);
  return [valeurs[Math.floor(0.025 * tirages)], valeurs[Math.floor(0.975 * tirages)]];
}

async function main() {
  const dev = await points([...lire("questions_dev.json"), ...lire("questions_paraphrases_dev.json")]);
  const test = await points([...lire("questions_test.json"), ...lire("questions_paraphrases_test.json")]);
  const platt = ajuster(dev);
  const y = test.map((t) => t.juste);
  const brut = test.map((t) => Math.min(1, Math.max(0, t.score)));
  const calibre = test.map((t) => proba(platt, t.score));

  const fBrut = fiabilite(brut, y);
  const fCal = fiabilite(calibre, y);
  const [bas, haut] = icEce(calibre, y);
  // Écart d'erreur absolue de probabilité entre calibrée et brute, par bootstrap apparié (négatif : la calibration aide).
  const erreurMoyenne = (p: number[]) => (indices: number[]) => moyenne(indices.map((i) => Math.abs(p[i] - y[i])));
  const diff = bootstrapApparie(test.length, erreurMoyenne(calibre), erreurMoyenne(brut));

  const lignesBacs = fCal.bacs
    .map((b, i) =>
      b.n === 0
        ? `| ${i / BACS}-${(i + 1) / BACS} | 0 | - | - |`
        : `| ${i / BACS}-${(i + 1) / BACS} | ${b.n} | ${(b.p / b.n).toFixed(2)} | ${(b.y / b.n).toFixed(2)} |`,
    )
    .join("\n");

  const seuils = [0.5, 0.7, 0.9].map((s) => {
    const gardes = test.filter((_, i) => calibre[i] >= s);
    const justes = gardes.filter((g) => g.juste === 1).length;
    return `| P ≥ ${s} | ${gardes.length}/${test.length} | ${gardes.length === 0 ? "-" : `${Math.round((100 * justes) / gardes.length)} %`} |`;
  });

  const rapport = `# Calibration de la confiance du Q/R (Platinum)

**Données synthétiques écrites par un assistant IA : ces chiffres montrent que le code fonctionne, pas un résultat de recherche.**
Échelle de Platt ajustée sur dev (${dev.length} questions), mesurée sur test (${test.length} questions, jeu gelé, jamais utilisé pour ajuster).
Événement : « répondre avec le meilleur passage est juste » (${Math.round((100 * y.reduce((a, b) => a + b, 0)) / y.length)} % des questions de test).

Modèle : P(juste) = σ(${platt.a.toFixed(2)} × cosinus ${platt.b < 0 ? "−" : "+"} ${Math.abs(platt.b).toFixed(2)}).

| Confiance | ECE (${BACS} intervalles) | Brier |
|---|---|---|
| Cosinus brut pris pour une probabilité | ${fBrut.ece.toFixed(3)} | ${brier(brut, y).toFixed(3)} |
| Calibrée (Platt) | ${fCal.ece.toFixed(3)} (IC 95 % [${bas.toFixed(3)} ; ${haut.toFixed(3)}]) | ${brier(calibre, y).toFixed(3)} |

Erreur absolue de probabilité, calibrée moins brute (bootstrap apparié) : ${diff.difference.toFixed(3)} [${diff.bas.toFixed(3)} ; ${diff.haut.toFixed(3)}].

## Courbe de fiabilité (calibrée, test)

| Intervalle de probabilité | Questions | Probabilité moyenne annoncée | Part réellement juste |
|---|---|---|---|
${lignesBacs}

## Réponses gardées selon la confiance (test)

| Seuil | Questions gardées | Justesse des réponses gardées |
|---|---|---|
${seuils.join("\n")}

Limites : ${test.length} questions de test donnent des intervalles larges ; l'échelle de Platt n'a que deux paramètres mais ${dev.length} points pour les ajuster ;
le cosinus de e5 est resserré, la pente dépend du jeu de questions. À refaire sur les 300 questions annotées par l'équipe.
`;
  mkdirSync(new URL("../resultats/", import.meta.url), { recursive: true });
  writeFileSync(new URL("../resultats/calibration_test.md", import.meta.url), rapport, "utf8");
  console.log(rapport);
}

main();
