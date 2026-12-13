import path from "node:path";

// Silver, Ch5 / Ch9 : encodeur de phrases multilingue (FR, AR, tunisien).
// Le modèle est téléchargé une seule fois dans ./modeles puis réutilisé hors ligne.
// Si le chargement échoue, l'appelant reçoit null et retombe sur la version Bronze.

export const MODELE = "Xenova/multilingual-e5-small";
export const DIMENSION = 384;

type Sortie = { data: Float32Array; dims: number[] };
type Extracteur = (
  textes: string[],
  options: { pooling: "mean"; normalize: boolean },
) => Promise<Sortie>;

const DELAI_NOUVEL_ESSAI_MS = 60_000;

let chargement: Promise<Extracteur | null> | null = null;
let dernierEchec = 0;

async function charger(): Promise<Extracteur | null> {
  try {
    const { env, pipeline } = await import("@huggingface/transformers");
    env.cacheDir = path.resolve(process.cwd(), "modeles");
    if (process.env.EDUTUTOR_HORS_LIGNE === "1") env.allowRemoteModels = false;
    const extracteur = await pipeline("feature-extraction", MODELE, { dtype: "q8" });
    return extracteur as unknown as Extracteur;
  } catch (erreur) {
    console.error("Silver : encodeur indisponible, retour à Bronze :", (erreur as Error).message);
    dernierEchec = Date.now();
    return null;
  }
}

function extracteur(): Promise<Extracteur | null> {
  if (chargement && dernierEchec > 0 && Date.now() - dernierEchec > DELAI_NOUVEL_ESSAI_MS) {
    chargement = null;
    dernierEchec = 0;
  }
  return (chargement ??= charger());
}

export async function encodeurDisponible(): Promise<boolean> {
  return (await extracteur()) !== null;
}

// e5 attend un préfixe : « query » pour une question ou une comparaison symétrique,
// « passage » pour un texte du corpus.
export async function encoder(
  textes: string[],
  role: "query" | "passage" = "query",
): Promise<Float32Array[] | null> {
  const modele = await extracteur();
  if (!modele || textes.length === 0) return modele ? [] : null;
  try {
    const sortie = await modele(
      textes.map((texte) => `${role}: ${texte}`),
      { pooling: "mean", normalize: true },
    );
    return textes.map((_, i) => sortie.data.slice(i * DIMENSION, (i + 1) * DIMENSION));
  } catch (erreur) {
    console.error("Silver : encodage impossible :", (erreur as Error).message);
    return null;
  }
}

// Les vecteurs sont normalisés : le produit scalaire est la similarité cosinus.
export function cosinus(a: Float32Array, b: Float32Array): number {
  let total = 0;
  for (let i = 0; i < a.length; i++) total += a[i] * b[i];
  return total;
}
