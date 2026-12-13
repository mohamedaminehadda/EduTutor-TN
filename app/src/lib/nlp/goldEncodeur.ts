import path from "node:path";

// Gold : encodeur du correcteur. Il doit être LE MÊME que celui du notebook (champ « encodeur » de
// data/modele_gold.json, multilingual-e5-base par défaut), sinon les similarités ne sont plus celles
// sur lesquelles le correcteur a été entraîné. C'est un modèle distinct de celui de Silver (e5-small).
// fp32 par défaut pour rester fidèle à sentence-transformers ; EDUTUTOR_GOLD_DTYPE=q8 allège (~4x)
// mais décale légèrement les cosinus : à revérifier avec `npm run verifier:gold`.

type Sortie = { data: Float32Array; dims: number[] };
type Extracteur = (textes: string[], options: { pooling: "mean"; normalize: boolean }) => Promise<Sortie>;

const DELAI_NOUVEL_ESSAI_MS = 60_000;
const TAILLE_LOT = 32;

const chargements = new Map<string, { promesse: Promise<Extracteur | null>; echec: number }>();

export function nomTransformersJs(encodeur: string): string {
  return encodeur.startsWith("Xenova/") ? encodeur : `Xenova/${encodeur.split("/").pop()}`;
}

export function dtypeGold(): "fp32" | "q8" {
  return process.env.EDUTUTOR_GOLD_DTYPE === "q8" ? "q8" : "fp32";
}

async function charger(nom: string): Promise<Extracteur | null> {
  try {
    const { env, pipeline } = await import("@huggingface/transformers");
    env.cacheDir = path.resolve(process.cwd(), "modeles");
    if (process.env.EDUTUTOR_HORS_LIGNE === "1") env.allowRemoteModels = false;
    return (await pipeline("feature-extraction", nom, { dtype: dtypeGold() })) as unknown as Extracteur;
  } catch (erreur) {
    console.error("Gold : encodeur indisponible :", (erreur as Error).message);
    return null;
  }
}

function extracteur(encodeur: string): Promise<Extracteur | null> {
  const nom = nomTransformersJs(encodeur);
  let entree = chargements.get(nom);
  if (entree && entree.echec > 0 && Date.now() - entree.echec > DELAI_NOUVEL_ESSAI_MS) {
    chargements.delete(nom);
    entree = undefined;
  }
  if (!entree) {
    const nouveau = { promesse: charger(nom), echec: 0 };
    nouveau.promesse.then((m) => {
      if (!m) nouveau.echec = Date.now();
    });
    chargements.set(nom, nouveau);
    entree = nouveau;
  }
  return entree.promesse;
}

// Retourne null si le modèle ne peut pas être chargé (l'appelant retombe alors sur Silver).
export async function encoderGold(encodeur: string, textes: string[]): Promise<Float32Array[] | null> {
  const modele = await extracteur(encodeur);
  if (!modele) return null;
  if (textes.length === 0) return [];
  const prefixe = encodeur.toLowerCase().includes("e5") ? "query: " : "";
  try {
    const sortie: Float32Array[] = [];
    for (let debut = 0; debut < textes.length; debut += TAILLE_LOT) {
      const lot = textes.slice(debut, debut + TAILLE_LOT);
      const { data, dims } = await modele(lot.map((t) => prefixe + t), { pooling: "mean", normalize: true });
      const dimension = dims[dims.length - 1];
      lot.forEach((_, i) => sortie.push(data.slice(i * dimension, (i + 1) * dimension)));
    }
    return sortie;
  } catch (erreur) {
    console.error("Gold : encodage impossible :", (erreur as Error).message);
    return null;
  }
}
