import config from "../../../data/silver_config.json";
import { DIAPOSITIVES, INDEX, type Diapositive } from "../corpus";
import { cosinus, encoder } from "./embeddings";
import { analyser, traduireGlossaire } from "./texte";

// Silver, Ch9 : recherche dense (encodeur de phrases) et fusion hybride avec BM25.
// Reciprocal Rank Fusion : chaque liste contribue 1 / (k + rang), sans calibrer les scores.

export type Methode = "bm25" | "dense" | "hybride";

export type Options = {
  methode?: Methode;
  // Ajoute à la question sa version « glossaire » (termes arabes / tunisiens vers le français).
  glossaire?: boolean;
  limite?: number;
};

export type Candidat = {
  indice: number;
  diapositive: Diapositive;
  bm25: number;
  dense: number | null;
  fusion: number;
  // Part des termes de la question présents dans la diapositive (règle d'abstention Bronze).
  couverture: number;
};

let vecteurs: Promise<Float32Array[] | null> | null = null;

function vecteursDiapositives(): Promise<Float32Array[] | null> {
  vecteurs ??= encoder(
    DIAPOSITIVES.map((d) => `${d.titre}. ${d.texte}`),
    "passage",
  ).then((resultat) => {
    if (!resultat) vecteurs = null;
    return resultat;
  });
  return vecteurs;
}

export async function denseDisponible(): Promise<boolean> {
  return (await vecteursDiapositives()) !== null;
}

function rangs(scores: (number | null)[]): Map<number, number> {
  return new Map(
    scores
      .map((score, indice) => ({ score, indice }))
      .filter((x): x is { score: number; indice: number } => x.score !== null && x.score > 0)
      .sort((a, b) => b.score - a.score)
      .map(({ indice }, rang) => [indice, rang + 1]),
  );
}

// Retourne null si l'encodeur est absent et que la méthode en a besoin.
export async function rechercherSilver(
  question: string,
  { methode = "hybride", glossaire = true, limite = 5 }: Options = {},
): Promise<{ termes: string[]; candidats: Candidat[] } | null> {
  const termes = [...new Set(analyser(question))];
  const scoresBm25 = new Array<number>(DIAPOSITIVES.length).fill(0);
  for (const { indice, score } of INDEX.chercher(termes, DIAPOSITIVES.length)) scoresBm25[indice] = score;

  let scoresDense: number[] | null = null;
  if (methode !== "bm25") {
    const base = await vecteursDiapositives();
    const texteRequete = glossaire ? `${question} ${traduireGlossaire(question)}` : question;
    const requete = base ? await encoder([texteRequete], "query") : null;
    if (!base || !requete) return null;
    scoresDense = base.map((vecteur) => cosinus(requete[0], vecteur));
  }

  const rangBm25 = rangs(scoresBm25);
  const rangDense = scoresDense ? rangs(scoresDense.map((s) => s + 1)) : new Map<number, number>();
  const k = config.rrfK;

  const candidats = DIAPOSITIVES.map((diapositive, indice): Candidat => {
    const fusionHybride =
      (rangBm25.has(indice) ? 1 / (k + rangBm25.get(indice)!) : 0) +
      (rangDense.has(indice) ? 1 / (k + rangDense.get(indice)!) : 0);
    const fusion =
      methode === "bm25" ? scoresBm25[indice] : methode === "dense" ? scoresDense![indice] : fusionHybride;
    return {
      indice,
      diapositive,
      bm25: scoresBm25[indice],
      dense: scoresDense ? scoresDense[indice] : null,
      fusion,
      couverture:
        termes.length === 0 ? 0 : termes.filter((t) => INDEX.contient(indice, t)).length / termes.length,
    };
  });

  return {
    termes,
    candidats: candidats
      .filter((c) => methode !== "bm25" || c.bm25 > 0)
      .sort((a, b) => b.fusion - a.fusion)
      .slice(0, limite),
  };
}
