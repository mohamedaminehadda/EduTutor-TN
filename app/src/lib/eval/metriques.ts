// Métriques du lot E : Spearman, kappa pondéré quadratique, erreur absolue moyenne,
// moyenne ± écart-type sur les graines et bootstrap apparié contre la baseline.

export function moyenne(valeurs: number[]): number {
  return valeurs.length === 0 ? NaN : valeurs.reduce((a, b) => a + b, 0) / valeurs.length;
}

export function ecartType(valeurs: number[]): number {
  if (valeurs.length < 2) return 0;
  const m = moyenne(valeurs);
  return Math.sqrt(valeurs.reduce((total, v) => total + (v - m) ** 2, 0) / (valeurs.length - 1));
}

function rangsMoyens(valeurs: number[]): number[] {
  const ordre = valeurs.map((valeur, indice) => ({ valeur, indice })).sort((a, b) => a.valeur - b.valeur);
  const rangs = new Array<number>(valeurs.length);
  for (let i = 0; i < ordre.length; ) {
    let j = i;
    while (j + 1 < ordre.length && ordre[j + 1].valeur === ordre[i].valeur) j++;
    for (let k = i; k <= j; k++) rangs[ordre[k].indice] = (i + j) / 2 + 1;
    i = j + 1;
  }
  return rangs;
}

function pearson(a: number[], b: number[]): number {
  const ma = moyenne(a);
  const mb = moyenne(b);
  let covariance = 0;
  let va = 0;
  let vb = 0;
  for (let i = 0; i < a.length; i++) {
    covariance += (a[i] - ma) * (b[i] - mb);
    va += (a[i] - ma) ** 2;
    vb += (b[i] - mb) ** 2;
  }
  return va === 0 || vb === 0 ? 0 : covariance / Math.sqrt(va * vb);
}

export function spearman(a: number[], b: number[]): number {
  return pearson(rangsMoyens(a), rangsMoyens(b));
}

export function erreurAbsolueMoyenne(predit: number[], attendu: number[]): number {
  return moyenne(predit.map((p, i) => Math.abs(p - attendu[i])));
}

// Kappa de Cohen pondéré (poids quadratiques) pour des notes entières de 0 à max.
export function kappaPondere(predit: number[], attendu: number[], max: number): number {
  const n = predit.length;
  const taille = max + 1;
  const observe = Array.from({ length: taille }, () => new Array<number>(taille).fill(0));
  const margePredit = new Array<number>(taille).fill(0);
  const margeAttendu = new Array<number>(taille).fill(0);
  for (let i = 0; i < n; i++) {
    observe[attendu[i]][predit[i]] += 1;
    margeAttendu[attendu[i]] += 1;
    margePredit[predit[i]] += 1;
  }
  let numerateur = 0;
  let denominateur = 0;
  for (let i = 0; i < taille; i++) {
    for (let j = 0; j < taille; j++) {
      const poids = (i - j) ** 2 / max ** 2;
      numerateur += poids * observe[i][j];
      denominateur += (poids * margeAttendu[i] * margePredit[j]) / n;
    }
  }
  return denominateur === 0 ? 0 : 1 - numerateur / denominateur;
}

// Générateur pseudo-aléatoire à graine (mulberry32) : résultats reproductibles.
export function generateur(graine: number): () => number {
  let etat = graine >>> 0;
  return () => {
    etat = (etat + 0x6d2b79f5) >>> 0;
    let t = etat;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Bootstrap apparié : rééchantillonne les mêmes exemples pour la baseline et le système,
// puis donne l'intervalle à 95 % de la différence (système - baseline) et la part de tirages
// où le système n'est pas meilleur.
export function bootstrapApparie(
  nombre: number,
  statistique: (indices: number[]) => number,
  statistiqueBase: (indices: number[]) => number,
  { tirages = 2000, graine = 1 }: { tirages?: number; graine?: number } = {},
): { difference: number; bas: number; haut: number } {
  const aleatoire = generateur(graine);
  const differences: number[] = [];
  for (let t = 0; t < tirages; t++) {
    const indices = Array.from({ length: nombre }, () => Math.floor(aleatoire() * nombre));
    differences.push(statistique(indices) - statistiqueBase(indices));
  }
  differences.sort((a, b) => a - b);
  const tous = Array.from({ length: nombre }, (_, i) => i);
  return {
    difference: statistique(tous) - statistiqueBase(tous),
    bas: differences[Math.floor(0.025 * tirages)],
    haut: differences[Math.floor(0.975 * tirages)],
  };
}

export const formater = (valeur: number, chiffres = 2) => (Number.isNaN(valeur) ? "-" : valeur.toFixed(chiffres));
export const moyenneEcart = (valeurs: number[], chiffres = 2) =>
  `${formater(moyenne(valeurs), chiffres)} ± ${formater(ecartType(valeurs), chiffres)}`;
