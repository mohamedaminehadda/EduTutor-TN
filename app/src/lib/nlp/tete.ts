import { generateur } from "../eval/metriques";

// Silver, Ch5 / Ch7 : tête de régression entraînée sur les représentations de l'encodeur.
// Petit réseau (une couche cachée tanh), entraîné avec Adam ; la graine fixe l'initialisation.
// Les poids de l'encodeur ne sont pas modifiés : c'est une adaptation légère, pas un fine-tuning complet.

export type Tete = {
  moyenne: number[];
  ecart: number[];
  w1: number[][]; // cachée x entrée
  b1: number[];
  w2: number[]; // cachée
  b2: number;
};

export type ReglagesTete = {
  graine: number;
  cachee: number;
  epoques: number;
  tauxApprentissage: number;
  decroissance: number;
};

function gaussienne(aleatoire: () => number): number {
  return Math.sqrt(-2 * Math.log(1 - aleatoire())) * Math.cos(2 * Math.PI * aleatoire());
}

function normaliser(tete: Pick<Tete, "moyenne" | "ecart">, x: number[]): number[] {
  return x.map((v, j) => (v - tete.moyenne[j]) / tete.ecart[j]);
}

function propager(tete: Tete, entree: number[]): { cachee: number[]; sortie: number } {
  const cachee = tete.w1.map((ligne, h) => Math.tanh(ligne.reduce((s, w, j) => s + w * entree[j], tete.b1[h])));
  return { cachee, sortie: cachee.reduce((s, a, h) => s + a * tete.w2[h], tete.b2) };
}

export function entrainerTete(X: number[][], y: number[], reglages: ReglagesTete): Tete {
  const dimension = X[0].length;
  const aleatoire = generateur(reglages.graine);
  const moyenne = Array.from({ length: dimension }, (_, j) => X.reduce((s, x) => s + x[j], 0) / X.length);
  const ecart = Array.from({ length: dimension }, (_, j) => {
    const variance = X.reduce((s, x) => s + (x[j] - moyenne[j]) ** 2, 0) / X.length;
    return Math.sqrt(variance) || 1;
  });

  const echelle = 1 / Math.sqrt(dimension);
  const tete: Tete = {
    moyenne,
    ecart,
    w1: Array.from({ length: reglages.cachee }, () =>
      Array.from({ length: dimension }, () => gaussienne(aleatoire) * echelle),
    ),
    b1: new Array<number>(reglages.cachee).fill(0),
    w2: Array.from({ length: reglages.cachee }, () => gaussienne(aleatoire) / Math.sqrt(reglages.cachee)),
    b2: y.reduce((a, b) => a + b, 0) / y.length,
  };

  const entrees = X.map((x) => normaliser(tete, x));
  const parametres = [
    ...tete.w1.flat(),
    ...tete.b1,
    ...tete.w2,
    tete.b2,
  ];
  const m = new Array<number>(parametres.length).fill(0);
  const v = new Array<number>(parametres.length).fill(0);
  const [beta1, beta2, epsilon] = [0.9, 0.999, 1e-8];

  for (let epoque = 1; epoque <= reglages.epoques; epoque++) {
    const gradients = new Array<number>(parametres.length).fill(0);
    const nW1 = reglages.cachee * dimension;
    for (let i = 0; i < entrees.length; i++) {
      const { cachee, sortie } = propager(tete, entrees[i]);
      const erreur = (2 * (sortie - y[i])) / entrees.length;
      for (let h = 0; h < reglages.cachee; h++) {
        const retro = erreur * tete.w2[h] * (1 - cachee[h] ** 2);
        for (let j = 0; j < dimension; j++) gradients[h * dimension + j] += retro * entrees[i][j];
        gradients[nW1 + h] += retro;
        gradients[nW1 + reglages.cachee + h] += erreur * cachee[h];
      }
      gradients[parametres.length - 1] += erreur;
    }

    for (let p = 0; p < parametres.length; p++) {
      const decroissance = p < nW1 || (p >= nW1 + reglages.cachee && p < parametres.length - 1) ? reglages.decroissance : 0;
      const g = gradients[p] + decroissance * parametres[p];
      m[p] = beta1 * m[p] + (1 - beta1) * g;
      v[p] = beta2 * v[p] + (1 - beta2) * g * g;
      parametres[p] -= (reglages.tauxApprentissage * (m[p] / (1 - beta1 ** epoque))) / (Math.sqrt(v[p] / (1 - beta2 ** epoque)) + epsilon);
    }

    // Recopie des paramètres dans la structure.
    let curseur = 0;
    for (let h = 0; h < reglages.cachee; h++) for (let j = 0; j < dimension; j++) tete.w1[h][j] = parametres[curseur++];
    for (let h = 0; h < reglages.cachee; h++) tete.b1[h] = parametres[curseur++];
    for (let h = 0; h < reglages.cachee; h++) tete.w2[h] = parametres[curseur++];
    tete.b2 = parametres[curseur];
  }
  return tete;
}

// Score entre 0 et 1.
export function predireTete(tete: Tete, x: number[]): number {
  return Math.min(1, Math.max(0, propager(tete, normaliser(tete, x)).sortie));
}
