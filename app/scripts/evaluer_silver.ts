import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import config from "../data/silver_config.json";
import { REFERENCES } from "../src/lib/corpus";
import {
  bootstrapApparie,
  erreurAbsolueMoyenne,
  formater,
  kappaPondere,
  moyenne,
  moyenneEcart,
  spearman,
} from "../src/lib/eval/metriques";
import { caracteristiques, ENSEMBLES, selectionner } from "../src/lib/nlp/caracteristiques";
import { detecterLangue } from "../src/lib/nlp/langue";
import { noter } from "../src/lib/nlp/notation";
import { noteDepuisScore, scoreMoyen, type ModeleNotation } from "../src/lib/nlp/notationSilver";
import { repondre } from "../src/lib/nlp/qr";
import { decider } from "../src/lib/nlp/qrSilver";
import { rechercherSilver, type Methode } from "../src/lib/nlp/recherche";
import { entrainerTete, type ReglagesTete } from "../src/lib/nlp/tete";
import type { Langue } from "../src/lib/types";

// Évaluation Silver. Usage :
//   npm run evaluer:silver -- regler     choisit les seuils et réglages sur dev uniquement
//   npm run evaluer:silver -- dev        rapport sur dev
//   npm run evaluer:silver -- test       rapport sur le jeu test gelé (jamais pour régler)
//   npm run evaluer:silver -- entrainer  entraîne les 3 têtes finales (train + dev) pour l'application

const GRAINES = [101, 202, 303];
const LANGUES: Langue[] = ["fr", "ar", "tn"];
const SUR = 5;

type Exemple = { question: string; langue: Langue; attendues: string[] };
type Reponse = { reference: string; langue: Langue; note: number; texte: string };
type JeuNote = {
  origine: string;
  decoupage: Record<"train" | "dev" | "test", string[]>;
  reponses: Reponse[];
};

const mode = process.argv[2] ?? "dev";
if (!["regler", "dev", "test", "entrainer"].includes(mode)) {
  console.error("Usage : npm run evaluer:silver -- regler | dev | test | entrainer");
  process.exit(1);
}

const lire = <T>(fichier: string) => JSON.parse(readFileSync(new URL(`../data/${fichier}`, import.meta.url), "utf8")) as T;
const pct = (n: number, total: number) => (total === 0 ? "-" : `${Math.round((100 * n) / total)} % (${n}/${total})`);

function tableau(lignes: Record<string, string | number>[]): string {
  const colonnes = Object.keys(lignes[0]);
  const entete = `| ${colonnes.join(" | ")} |\n|${colonnes.map(() => "---").join("|")}|`;
  return `${entete}\n${lignes.map((l) => `| ${colonnes.map((c) => l[c]).join(" | ")} |`).join("\n")}`;
}

// ---------------------------------------------------------------- Q/R

const SYSTEMES: { nom: string; methode: Methode; glossaire: boolean }[] = [
  { nom: "BM25 (Bronze)", methode: "bm25", glossaire: true },
  { nom: "Dense seul", methode: "dense", glossaire: true },
  { nom: "Dense seul, sans glossaire", methode: "dense", glossaire: false },
  { nom: "Hybride (Silver)", methode: "hybride", glossaire: true },
  { nom: "Hybride, sans glossaire", methode: "hybride", glossaire: false },
];

async function evaluerQR(jeux: { nom: string; questions: Exemple[] }[], seuilDense = config.seuilDense) {
  const sections: string[] = [];
  const erreurs: string[] = [];
  for (const { nom, questions } of jeux) {
    const lignes: Record<string, string | number>[] = [];
    for (const systeme of SYSTEMES) {
      const mesures = [];
      for (const q of questions) {
        const recherche = await rechercherSilver(q.question, { methode: systeme.methode, glossaire: systeme.glossaire });
        if (!recherche) throw new Error("Encodeur indisponible : lance d'abord npm run modele.");
        const ids = recherche.candidats.map((c) => c.diapositive.id);
        const rang = ids.findIndex((id) => q.attendues.includes(id)) + 1;
        mesures.push({
          q,
          rang,
          abstention: !decider(recherche.candidats[0], seuilDense),
        });
        if (systeme.nom === "Hybride (Silver)") {
          const faux = q.attendues.length > 0 ? rang === 0 || !decider(recherche.candidats[0], seuilDense) : decider(recherche.candidats[0], seuilDense);
          if (faux) erreurs.push(`- [${nom}] ${q.question} | attendu : ${q.attendues.join(", ") || "abstention"} | top : ${ids.slice(0, 3).join(", ")} | abstention : ${!decider(recherche.candidats[0], seuilDense)}`);
        }
      }
      for (const langue of [...LANGUES, "toutes" as const]) {
        const groupe = mesures.filter((m) => langue === "toutes" || m.q.langue === langue);
        const dans = groupe.filter((m) => m.q.attendues.length > 0);
        const hors = groupe.filter((m) => m.q.attendues.length === 0);
        if (groupe.length === 0) continue;
        lignes.push({
          système: systeme.nom,
          langue,
          "rappel@5": pct(dans.filter((m) => m.rang > 0).length, dans.length),
          MRR: formater(moyenne(dans.map((m) => (m.rang > 0 ? 1 / m.rang : 0))), 2),
          "réponse donnée": pct(dans.filter((m) => !m.abstention).length, dans.length),
          "abstention hors cours": pct(hors.filter((m) => m.abstention).length, hors.length),
        });
      }
    }
    // Bronze de bout en bout, règle d'abstention comprise.
    const bronze = questions.map((q) => ({ q, r: repondre(q.question) }));
    const dans = bronze.filter((b) => b.q.attendues.length > 0);
    const hors = bronze.filter((b) => b.q.attendues.length === 0);
    lignes.push({
      système: "Bronze de bout en bout",
      langue: "toutes",
      "rappel@5": "(voir BM25)",
      MRR: "-",
      "réponse donnée": pct(dans.filter((b) => !b.r.abstention).length, dans.length),
      "abstention hors cours": pct(hors.filter((b) => b.r.abstention).length, hors.length),
    });
    const langue = questions.filter((q) => detecterLangue(q.question) === q.langue).length;
    sections.push(`### Jeu « ${nom} » (${questions.length} questions)\n\n${tableau(lignes)}\n\nLangue détectée correctement : ${pct(langue, questions.length)}`);
  }
  return { texte: sections.join("\n\n"), erreurs };
}

// ---------------------------------------------------------------- Réglage du seuil dense (dev)

async function reglerSeuilDense(jeux: Exemple[][]): Promise<number> {
  const questions = jeux.flat();
  const preparees = [];
  for (const q of questions) {
    const r = await rechercherSilver(q.question, { methode: "hybride", glossaire: true });
    if (!r) throw new Error("Encodeur indisponible : lance d'abord npm run modele.");
    const rang = r.candidats.findIndex((c) => q.attendues.includes(c.diapositive.id)) + 1;
    preparees.push({ q, top: r.candidats[0], rang });
  }
  let meilleur = { seuil: config.seuilDense, bonnes: -1 };
  for (let seuil = 0.7; seuil <= 0.95; seuil += 0.005) {
    const bonnes = preparees.filter(({ q, top, rang }) =>
      q.attendues.length > 0 ? rang > 0 && decider(top, seuil) : !decider(top, seuil),
    ).length;
    // À égalité, le seuil le plus haut : l'outil préfère s'abstenir que répondre à côté.
    if (bonnes >= meilleur.bonnes) meilleur = { seuil: Math.round(seuil * 1000) / 1000, bonnes };
  }
  console.log(`Seuil dense choisi sur dev : ${meilleur.seuil} (${meilleur.bonnes}/${preparees.length} décisions justes)`);
  return meilleur.seuil;
}

// ---------------------------------------------------------------- Notation

type Ligne = Reponse & { x: number[]; bronze: { note: number; score: number } };

async function preparerNotation(): Promise<{ lignes: Ligne[]; jeu: JeuNote }> {
  const jeu = lire<JeuNote>("reponses_notees.json");
  const lignes: Ligne[] = [];
  for (const reference of REFERENCES) {
    const reponses = jeu.reponses.filter((r) => r.reference === reference.id);
    if (reponses.length === 0) continue;
    const variables = await caracteristiques(reference, reponses.map((r) => r.texte));
    if (!variables) throw new Error("Encodeur indisponible : lance d'abord npm run modele.");
    reponses.forEach((reponse, i) => {
      const bronze = noter(reference, reponse.texte);
      lignes.push({ ...reponse, x: variables[i], bronze: { note: bronze.note, score: (bronze.similarite + bronze.couverture) / 2 } });
    });
  }
  return { lignes, jeu };
}

const reglagesDe = (graine: number, surcharge: Partial<ReglagesTete> = {}): ReglagesTete => ({
  graine,
  cachee: config.notation.cachee,
  epoques: config.notation.epoques,
  tauxApprentissage: config.notation.tauxApprentissage,
  decroissance: config.notation.decroissance,
  ...surcharge,
});

function entrainerGraines(entrainement: Ligne[], ensemble: string, surcharge: Partial<ReglagesTete> = {}) {
  const X = entrainement.map((l) => selectionner(l.x, ensemble));
  const y = entrainement.map((l) => l.note / SUR);
  return GRAINES.map((graine) => entrainerTete(X, y, reglagesDe(graine, surcharge)));
}

function metriquesNotes(predit: number[], attendu: number[], scores: number[]) {
  return {
    spearman: spearman(scores, attendu),
    kappa: kappaPondere(predit, attendu, SUR),
    mae: erreurAbsolueMoyenne(predit, attendu),
  };
}

async function reglerNotation(lignes: Ligne[], jeu: JeuNote) {
  const train = lignes.filter((l) => jeu.decoupage.train.includes(l.reference));
  const dev = lignes.filter((l) => jeu.decoupage.dev.includes(l.reference));
  let meilleur = { cachee: 0, epoques: 0, decroissance: 0, mae: Infinity };
  for (const cachee of [4, 8, 16]) {
    for (const epoques of [200, 400, 800]) {
      for (const decroissance of [0.001, 0.01, 0.1]) {
        const tetes = entrainerGraines(train, "complet", { cachee, epoques, decroissance });
        const predit = dev.map((l) => noteDepuisScore(scoreMoyen(tetes, selectionner(l.x, "complet"))));
        const mae = erreurAbsolueMoyenne(predit, dev.map((l) => l.note));
        if (mae < meilleur.mae) meilleur = { cachee, epoques, decroissance, mae };
      }
    }
  }
  console.log(`Réglage de la tête choisi sur dev : ${JSON.stringify(meilleur)}`);
  return meilleur;
}

async function evaluerNotation(lignes: Ligne[], jeu: JeuNote, nomJeu: "dev" | "test") {
  const train = lignes.filter((l) => jeu.decoupage.train.includes(l.reference));
  const cible = lignes.filter((l) => jeu.decoupage[nomJeu].includes(l.reference));
  const attendu = cible.map((l) => l.note);

  const bronzeNotes = cible.map((l) => l.bronze.note);
  const bronzeScores = cible.map((l) => l.bronze.score);
  const lignesTableau: Record<string, string | number>[] = [];
  const mb = metriquesNotes(bronzeNotes, attendu, bronzeScores);
  lignesTableau.push({
    système: "Bronze : TF-IDF + mots-clés + seuils",
    Spearman: formater(mb.spearman),
    "kappa pondéré": formater(mb.kappa),
    "erreur absolue": formater(mb.mae),
  });

  const predictionsComplet: number[][] = [];
  let scoresComplet: number[] = [];
  for (const ensemble of Object.keys(ENSEMBLES)) {
    const tetes = entrainerGraines(train, ensemble);
    const parGraine = tetes.map((tete) => {
      const scores = cible.map((l) => scoreMoyen([tete], selectionner(l.x, ensemble)));
      return { scores, notes: scores.map(noteDepuisScore) };
    });
    const mesures = parGraine.map((g) => metriquesNotes(g.notes, attendu, g.scores));
    lignesTableau.push({
      système: ensemble === "complet" ? "Silver : tête sur encodeur (toutes variables)" : `Ablation : ${ensemble}`,
      Spearman: moyenneEcart(mesures.map((m) => m.spearman)),
      "kappa pondéré": moyenneEcart(mesures.map((m) => m.kappa)),
      "erreur absolue": moyenneEcart(mesures.map((m) => m.mae)),
    });
    if (ensemble === "complet") {
      scoresComplet = cible.map((l) => scoreMoyen(tetes, selectionner(l.x, ensemble)));
      predictionsComplet.push(...parGraine.map((g) => g.notes));
    }
  }

  // Bootstrap apparié : Silver (moyenne des 3 graines) contre Bronze sur les mêmes réponses.
  const notesSilver = scoresComplet.map(noteDepuisScore);
  const statMae = (notes: number[]) => (indices: number[]) =>
    erreurAbsolueMoyenne(indices.map((i) => notes[i]), indices.map((i) => attendu[i]));
  const bootMae = bootstrapApparie(cible.length, statMae(notesSilver), statMae(bronzeNotes));
  const statSpearman = (scores: number[]) => (indices: number[]) =>
    spearman(indices.map((i) => scores[i]), indices.map((i) => attendu[i]));
  const bootSpearman = bootstrapApparie(cible.length, statSpearman(scoresComplet), statSpearman(bronzeScores));

  // Par langue (biais) et par longueur à note égale.
  const parLangue = LANGUES.map((langue) => {
    const indices = cible.map((l, i) => (l.langue === langue ? i : -1)).filter((i) => i >= 0);
    const erreurs = (notes: number[]) => indices.map((i) => notes[i] - attendu[i]);
    return {
      langue,
      réponses: indices.length,
      "erreur absolue Bronze": formater(moyenne(erreurs(bronzeNotes).map(Math.abs))),
      "erreur absolue Silver": formater(moyenne(erreurs(notesSilver).map(Math.abs))),
      "biais signé Bronze": formater(moyenne(erreurs(bronzeNotes))),
      "biais signé Silver": formater(moyenne(erreurs(notesSilver))),
    };
  });

  const analyse = cible
    .map((l, i) => ({ l, silver: notesSilver[i], ecart: Math.abs(notesSilver[i] - l.note) }))
    .filter((x) => x.ecart >= 2)
    .slice(0, 30)
    .map((x) => `- ${x.l.reference} (${x.l.langue}) attendu ${x.l.note}, Silver ${x.silver}, Bronze ${x.l.bronze.note} : « ${x.l.texte} »`);

  return {
    texte: [
      `Jeu « ${nomJeu} » : ${cible.length} réponses sur ${new Set(cible.map((l) => l.reference)).size} questions jamais vues à l'entraînement (${train.length} réponses d'entraînement). Graines : ${GRAINES.join(", ")}.`,
      tableau(lignesTableau),
      `Bootstrap apparié (2000 tirages) Silver - Bronze, intervalle à 95 % : erreur absolue ${formater(bootMae.difference)} [${formater(bootMae.bas)} ; ${formater(bootMae.haut)}] (négatif = Silver meilleur) ; Spearman ${formater(bootSpearman.difference)} [${formater(bootSpearman.bas)} ; ${formater(bootSpearman.haut)}] (positif = Silver meilleur).`,
      `#### Par langue\n\n${tableau(parLangue)}`,
      `#### Erreurs de 2 points ou plus (${analyse.length})\n\n${analyse.join("\n") || "Aucune."}`,
    ].join("\n\n"),
    predictionsComplet,
  };
}

// ---------------------------------------------------------------- Programme

async function main() {
  const { lignes, jeu } = await preparerNotation();

  if (mode === "entrainer") {
    const entrainement = lignes.filter((l) => !jeu.decoupage.test.includes(l.reference));
    const modele: ModeleNotation = {
      encodeur: "Xenova/multilingual-e5-small",
      ensemble: "complet",
      origine: `Entraîné sur ${entrainement.length} réponses SYNTHÉTIQUES (train + dev, jamais test) : ce n'est pas un modèle validé par un enseignant.`,
      entrainePar: "npm run evaluer:silver -- entrainer",
      tetes: entrainerGraines(entrainement, "complet"),
    };
    writeFileSync(new URL("../data/modele_notation.json", import.meta.url), JSON.stringify(modele));
    console.log(`Modèle de notation écrit : data/modele_notation.json (${modele.tetes.length} têtes, ${entrainement.length} réponses).`);
    return;
  }

  if (mode === "regler") {
    const dev = lire<{ questions: Exemple[] }>("questions_dev.json").questions;
    const paraphrases = lire<{ questions: Exemple[] }>("questions_paraphrases_dev.json").questions;
    const seuilDense = await reglerSeuilDense([dev, paraphrases]);
    const reglage = await reglerNotation(lignes, jeu);
    const nouvelle = {
      ...config,
      seuilDense,
      notation: { ...config.notation, cachee: reglage.cachee, epoques: reglage.epoques, decroissance: reglage.decroissance },
    };
    writeFileSync(new URL("../data/silver_config.json", import.meta.url), JSON.stringify(nouvelle, null, 2) + "\n");
    console.log("Réglages enregistrés dans data/silver_config.json (relance sans « regler » pour le rapport).");
    return;
  }

  const nomJeu = mode as "dev" | "test";
  const standard = lire<{ questions: Exemple[] }>(`questions_${nomJeu}.json`).questions;
  const paraphrases = lire<{ questions: Exemple[] }>(`questions_paraphrases_${nomJeu}.json`).questions;
  const qr = await evaluerQR([
    { nom: "questions du cours", questions: standard },
    { nom: "paraphrases", questions: paraphrases },
  ]);
  const notation = await evaluerNotation(lignes, jeu, nomJeu);

  const rapport = [
    `# Résultats Silver — jeu ${nomJeu}`,
    `> Données SYNTHÉTIQUES rédigées par un assistant IA (cours, questions, réponses notées). Ces chiffres vérifient le fonctionnement du code ; ils ne sont pas des résultats de recherche et ne doivent pas être présentés comme tels.`,
    `Seuil dense : ${config.seuilDense}. Réglages de la tête : ${JSON.stringify(config.notation)}.`,
    `## Q/R : recherche et abstention`,
    `La recherche est déterministe : les trois graines ne concernent que la notation.`,
    qr.texte,
    `#### Erreurs du système hybride (${qr.erreurs.length})\n\n${qr.erreurs.join("\n") || "Aucune."}`,
    `## Notation`,
    notation.texte,
  ].join("\n\n");

  mkdirSync(new URL("../resultats/", import.meta.url), { recursive: true });
  writeFileSync(new URL(`../resultats/silver_${nomJeu}.md`, import.meta.url), rapport + "\n");
  console.log(rapport);
  console.log(`\nRapport écrit : resultats/silver_${nomJeu}.md`);
}

main().catch((erreur) => {
  console.error(erreur);
  process.exit(1);
});
