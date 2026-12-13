import type { Reference } from "../corpus";
import { cosinus, encoder } from "./embeddings";
import { noter } from "./notation";
import { analyser, decouperPhrases } from "./texte";

// Silver, Ch4-Ch5 : variables d'entrée de la tête de notation.
// Elles combinent les signaux Bronze (TF-IDF, mots-clés) et les similarités de l'encodeur.

export const NOMS = [
  "cosinus dense réponse / référence",
  "meilleure phrase de référence (dense)",
  "cosinus TF-IDF",
  "couverture des mots-clés",
  "longueur relative",
  "cosinus dense réponse / question",
  "longueur de la réponse",
] as const;

// Ensembles de variables comparés dans les ablations.
export const ENSEMBLES: Record<string, number[]> = {
  complet: [0, 1, 2, 3, 4, 5],
  "sans-dense": [2, 3, 4],
  "sans-lexical": [0, 1, 4, 5],
  "sans-reference": [5, 6],
};

type VecteursReference = { question: Float32Array; reference: Float32Array; phrases: Float32Array[] };

const cache = new Map<string, Promise<VecteursReference | null>>();

function vecteursReference(reference: Reference): Promise<VecteursReference | null> {
  let promesse = cache.get(reference.id);
  if (!promesse) {
    const phrases = decouperPhrases(reference.reference);
    promesse = encoder([reference.question, reference.reference, ...phrases], "query").then((v) => {
      if (!v) cache.delete(reference.id);
      return v ? { question: v[0], reference: v[1], phrases: v.slice(2) } : null;
    });
    cache.set(reference.id, promesse);
  }
  return promesse;
}

const TAILLE_LOT = 16;

// Retourne une ligne de variables par réponse, ou null si l'encodeur est absent.
export async function caracteristiques(
  reference: Reference,
  reponses: string[],
): Promise<number[][] | null> {
  const base = await vecteursReference(reference);
  if (!base) return null;
  const termesReference = analyser(reference.reference).length;
  const lignes: number[][] = [];
  for (let debut = 0; debut < reponses.length; debut += TAILLE_LOT) {
    const lot = reponses.slice(debut, debut + TAILLE_LOT);
    const vecteurs = await encoder(lot, "query");
    if (!vecteurs) return null;
    lot.forEach((texte, i) => {
      const bronze = noter(reference, texte);
      const termes = analyser(texte).length;
      lignes.push([
        cosinus(vecteurs[i], base.reference),
        Math.max(...base.phrases.map((p) => cosinus(vecteurs[i], p))),
        bronze.similarite,
        bronze.couverture,
        Math.min(2, termes / termesReference),
        cosinus(vecteurs[i], base.question),
        Math.log(1 + termes),
      ]);
    });
  }
  return lignes;
}

export const selectionner = (ligne: number[], ensemble: string) => ENSEMBLES[ensemble].map((i) => ligne[i]);
