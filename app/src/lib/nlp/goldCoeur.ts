// Gold : cœur du correcteur explicable, porté fidèlement de gold_lib.py (notebook Gold).
// Aucune dépendance (ni Next ni modèle) : l'encodeur est injecté par l'appelant (`Embed`),
// ce qui permet de tester ce fichier seul et de vérifier la parité avec Python.

export type Embed = (textes: string[]) => Promise<ArrayLike<number>[]>;

export const NOMS_VARIABLES = [
  "cos_ref",
  "cos_question",
  "tfidf_ref",
  "couverture_lex",
  "precision_lex",
  "log_ratio_longueur",
] as const;

export const LIBELLES_VARIABLES: Record<string, string> = {
  cos_ref: "Proximité sémantique avec la référence",
  cos_question: "Proximité avec la question",
  tfidf_ref: "Recouvrement lexical pondéré (TF-IDF)",
  couverture_lex: "Part des mots de la référence retrouvés",
  precision_lex: "Part de ta réponse présente dans la référence",
  log_ratio_longueur: "Longueur relative à la référence",
};

// Fichier data/modele_gold.json écrit par scripts/export_gold.py à partir de grader_gold.joblib.
export type ModeleGoldJson = {
  version: number;
  encodeur: string;
  config: string;
  cols: number[];
  scaler: { mean: number[]; scale: number[] };
  ridge: { coef: number[]; intercept: number };
  tfidf: {
    vocabulaire: Record<string, number>;
    idf: number[];
    mots_vides: string[];
    ngrammes: [number, number];
    sublineaire: boolean;
  };
  tau_cov: number;
  tau_sup: number;
};

export type ModeleGold = Omit<ModeleGoldJson, "tfidf"> & {
  tfidf: {
    vocabulaire: Map<string, number>; // Map : une clé comme « constructor » ne doit pas toucher le prototype
    idf: number[];
    motsVides: Set<string>;
    ngrammes: [number, number];
    sublineaire: boolean;
  };
};

export function preparerModele(json: ModeleGoldJson): ModeleGold {
  if (json.cols.length !== json.scaler.mean.length || json.cols.length !== json.ridge.coef.length) {
    throw new Error("modele_gold.json incohérent : cols, scaler et ridge n'ont pas la même taille.");
  }
  return {
    ...json,
    tfidf: {
      vocabulaire: new Map(Object.entries(json.tfidf.vocabulaire)),
      idf: json.tfidf.idf,
      motsVides: new Set(json.tfidf.mots_vides),
      ngrammes: json.tfidf.ngrammes,
      sublineaire: json.tfidf.sublineaire,
    },
  };
}

// --------------------------------------------------------------------------
// Texte
// --------------------------------------------------------------------------
const MARQUES = /\p{M}/gu;
const MOT = /[\p{L}\p{N}_]+/gu;
const MOT_2 = /[\p{L}\p{N}_]{2,}/gu; // token_pattern de scikit-learn : \b\w\w+\b
const ARABE = /[\u0600-\u06FF]/;

const longueur = (s: string) => [...s].length;
const sansAccents = (s: string) => s.normalize("NFD").replace(MARQUES, "");

export function mots(texte: string): string[] {
  return sansAccents(String(texte).toLowerCase()).match(MOT) ?? [];
}

export function motsContenu(texte: string, vides: Set<string>, minLongueur = 4): Set<string> {
  return new Set(mots(texte).filter((w) => longueur(w) >= minLongueur && !vides.has(w)));
}

// --------------------------------------------------------------------------
// TF-IDF identique à TfidfVectorizer(lowercase, strip_accents="unicode", ngram_range, sublinear_tf, stop_words)
// --------------------------------------------------------------------------
function ngrammes(jetons: string[], vides: Set<string>, [min, max]: [number, number]): string[] {
  const originaux = vides.size > 0 ? jetons.filter((w) => !vides.has(w)) : jetons;
  const sortie: string[] = min === 1 ? [...originaux] : [];
  for (let n = Math.max(2, min); n <= Math.min(max, originaux.length); n++) {
    for (let i = 0; i <= originaux.length - n; i++) sortie.push(originaux.slice(i, i + n).join(" "));
  }
  return sortie;
}

export function vecteurTfidf(t: ModeleGold["tfidf"], texte: string): Map<number, number> {
  const minuscule = String(texte).toLowerCase();
  const normalise = minuscule.normalize("NFKD").replace(MARQUES, "");
  const comptes = new Map<number, number>();
  for (const g of ngrammes(normalise.match(MOT_2) ?? [], t.motsVides, t.ngrammes)) {
    const i = t.vocabulaire.get(g);
    if (i !== undefined) comptes.set(i, (comptes.get(i) ?? 0) + 1);
  }
  let norme = 0;
  for (const [i, c] of comptes) {
    const v = (t.sublineaire ? 1 + Math.log(c) : c) * t.idf[i];
    comptes.set(i, v);
    norme += v * v;
  }
  norme = Math.sqrt(norme);
  if (norme > 0) for (const [i, v] of comptes) comptes.set(i, v / norme);
  return comptes;
}

function produit(a: Map<number, number>, b: Map<number, number>): number {
  let total = 0;
  for (const [i, v] of a) total += v * (b.get(i) ?? 0);
  return total;
}

const scalaire = (a: ArrayLike<number>, b: ArrayLike<number>) => {
  let total = 0;
  for (let i = 0; i < a.length; i++) total += a[i] * b[i];
  return total;
};

// --------------------------------------------------------------------------
// Variables et note
// --------------------------------------------------------------------------
// Une ligne de 6 variables par réponse (même ordre que FEATURE_NAMES de gold_lib.py).
export async function variables(
  m: ModeleGold,
  embed: Embed,
  question: string,
  reference: string,
  reponses: string[],
): Promise<number[][]> {
  const E = await embed([reference, question, ...reponses]);
  const er = E[0];
  const eq = E[1];
  const vref = vecteurTfidf(m.tfidf, reference);
  const cb = motsContenu(reference, m.tfidf.motsVides);
  const nbRef = mots(reference).length;
  return reponses.map((a, k) => {
    const es = E[2 + k];
    const ca = motsContenu(a, m.tfidf.motsVides);
    let commun = 0;
    for (const w of ca) if (cb.has(w)) commun++;
    return [
      scalaire(es, er),
      scalaire(es, eq),
      produit(vecteurTfidf(m.tfidf, a), vref),
      commun / Math.max(1, cb.size),
      commun / Math.max(1, ca.size),
      Math.log1p(mots(a).length) - Math.log1p(nbRef),
    ];
  });
}

const borne = (x: number) => Math.min(20, Math.max(0, x));

// Régression Ridge sur variables standardisées, cible y / 20 : note sur 20, et part de chaque variable.
export function predire(m: ModeleGold, ligne: number[]): { score: number; base: number; contributions: number[] } {
  const contributions = m.cols.map((c, i) => (m.ridge.coef[i] * (ligne[c] - m.scaler.mean[i])) / m.scaler.scale[i] * 20);
  const brut = (m.ridge.intercept * 20 + contributions.reduce((s, x) => s + x, 0));
  return { score: borne(brut), base: m.ridge.intercept * 20, contributions };
}

// --------------------------------------------------------------------------
// Explicabilité : alignement unité par unité avec la référence
// --------------------------------------------------------------------------
export function decouperUnites(texte: string, maxMots = 14): string[] {
  const sortie: string[] = [];
  for (const brut of String(texte).trim().split(/(?<=[.!?؟;:])\s+|\n+/)) {
    const p = brut.replace(/^[ \-•\t]+|[ \-•\t]+$/g, "");
    if (longueur(p) < 3) continue;
    if (mots(p).length > maxMots) {
      for (const c of p.split(/\s*[,،]\s*|\s+(?:et|ou|and|و)\s+/)) {
        const propre = c.trim();
        if (longueur(propre) >= 3) sortie.push(propre);
      }
    } else {
      sortie.push(p);
    }
  }
  return sortie;
}

export type Alignement = { R: string[]; S: string[]; sim: number[][] };

export async function aligner(embed: Embed, etudiant: string, reference: string): Promise<Alignement> {
  const R = decouperUnites(reference);
  const S = decouperUnites(etudiant);
  if (R.length === 0 || S.length === 0) return { R, S, sim: [] };
  const E = await embed([...R, ...S]);
  return { R, S, sim: R.map((_, i) => S.map((__, j) => scalaire(E[i], E[R.length + j]))) };
}

export type Explication = {
  couverture: number;
  simMoyenne: number;
  couverts: { reference: string; etudiant: string; sim: number }[];
  manquants: string[];
  nonRetrouves: string[];
};

export function expliquer({ R, S, sim }: Alignement, tauCov: number, tauSup: number): Explication {
  if (sim.length === 0) return { couverture: 0, simMoyenne: 0, couverts: [], manquants: [...R], nonRetrouves: [...S] };
  const cmax = sim.map((ligne) => Math.max(...ligne));
  const smax = S.map((_, j) => Math.max(...sim.map((ligne) => ligne[j])));
  const couverts = R.flatMap((reference, i) =>
    cmax[i] >= tauCov ? [{ reference, etudiant: S[sim[i].indexOf(cmax[i])], sim: cmax[i] }] : [],
  );
  return {
    couverture: couverts.length / R.length,
    simMoyenne: cmax.reduce((s, x) => s + x, 0) / R.length,
    couverts,
    manquants: R.filter((_, i) => cmax[i] < tauCov),
    nonRetrouves: S.filter((_, j) => smax[j] < tauSup),
  };
}

// Retour déterministe : il ne cite que la référence (éléments manquants) et la réponse de l'étudiant
// (passages non retrouvés), donc il ne peut pas inventer d'affirmation sur le cours.
export function rendreRetour(exp: Explication, langue: string, maxItems = 3): string {
  const nCov = exp.couverts.length;
  const n = nCov + exp.manquants.length;
  const q = (xs: string[]) => xs.slice(0, maxItems).map((x) => `« ${x} »`).join(" | ");
  const textesRef = [...exp.manquants, ...exp.couverts.map((c) => c.reference)];
  const arabe = langue === "ar" || textesRef.some((t) => ARABE.test(t));
  const lignes: string[] = [];
  if (arabe) {
    lignes.push(`العناصر المغطاة من المرجع: ${nCov}/${n}.`);
    if (exp.manquants.length) lignes.push("ما ينقص (من المرجع): " + q(exp.manquants));
    if (exp.nonRetrouves.length) lignes.push("غير موجود في المرجع (يرجى التحقق): " + q(exp.nonRetrouves));
  } else {
    lignes.push(`Éléments de la référence retrouvés : ${nCov}/${n}.`);
    if (exp.manquants.length) lignes.push("Ce qui manque (d'après la référence) : " + q(exp.manquants));
    if (exp.nonRetrouves.length) {
      lignes.push("Passages non retrouvés dans la référence (à vérifier) : " + q(exp.nonRetrouves));
    }
  }
  return lignes.join("\n");
}

// --------------------------------------------------------------------------
// Correcteur complet
// --------------------------------------------------------------------------
export type SortieGold = {
  score: number;
  langue: string;
  explication: Explication;
  retour: string;
  occlusion: { unite: string; delta: number }[];
  base: number;
  contributions: { nom: string; points: number }[];
  variables: Record<string, number>;
};

export async function noterGold(
  m: ModeleGold,
  embed: Embed,
  { question, reference, reponse, langue }: { question: string; reference: string; reponse: string; langue: string },
): Promise<SortieGold> {
  const unites = decouperUnites(reponse);
  // Occlusion : delta > 0 signifie que l'unité fait monter la note (calcul sur la réponse recomposée).
  const variantes =
    unites.length >= 2
      ? [unites.join(" "), ...unites.map((_, k) => [...unites.slice(0, k), ...unites.slice(k + 1)].join(" "))]
      : [];
  const lignes = await variables(m, embed, question, reference, [reponse, ...variantes]);
  const { score, base, contributions } = predire(m, lignes[0]);
  const notes = lignes.slice(1).map((l) => predire(m, l).score);
  const occlusion = variantes.length ? unites.map((unite, k) => ({ unite, delta: notes[0] - notes[k + 1] })) : [];

  const explication = expliquer(await aligner(embed, reponse, reference), m.tau_cov, m.tau_sup);
  return {
    score: Math.round(score * 10) / 10,
    langue,
    explication,
    retour: rendreRetour(explication, langue),
    occlusion,
    base,
    contributions: m.cols.map((c, i) => ({ nom: NOMS_VARIABLES[c], points: contributions[i] })),
    variables: Object.fromEntries(NOMS_VARIABLES.map((nom, i) => [nom, lignes[0][i]])),
  };
}
