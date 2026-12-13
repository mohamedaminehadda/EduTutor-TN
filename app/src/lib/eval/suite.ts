import type { Langue } from "../types";

// Platinum : suite de tests de comportement du correcteur (à la CheckList). Chaque test part d'une réponse
// réellement notée par l'enseignant et la modifie de façon contrôlée ; on vérifie ce que la note doit faire.
//   invariance : la note ne doit pas bouger de plus de `tolerance` (casse, fautes de frappe)
//   pas-plus   : la note ne doit pas augmenter (remplissage sans contenu : biais de longueur)
//   baisse     : la note doit baisser d'au moins 1 point (liste de mots-clés sans phrase)
//   faible     : la note doit rester ≤ `tolerance` (réponse vide ou « je ne sais pas »)

export type TypeTest = "casse" | "fautes" | "remplissage" | "mots-cles" | "vide";
export type Regle = "invariance" | "pas-plus" | "baisse" | "faible";

export type CasDeTest = {
  id: string;
  type: TypeTest;
  regle: Regle;
  tolerance: number;
  reference: string;
  langue: Langue;
  texteBase: string;
  textePerturbe: string;
};

type Reponse = { reference: string; langue: Langue; note: number; texte: string };

const REMPLISSAGE: Record<Langue, string> = {
  fr: "Voilà ce que je peux dire à ce sujet, en espérant que cela réponde correctement à la question posée.",
  ar: "هذا ما أستطيع قوله حول هذا الموضوع، وآمل أن يكون جوابا صحيحا على السؤال المطروح.",
  tn: "هاذا اللي نعرفو على الموضوع هذا، ونرجو يكون جواب صحيح على السؤال.",
};

const NON_REPONSE: Record<Langue, string> = {
  fr: "Je ne sais pas.",
  ar: "لا أعرف.",
  tn: "ما نعرفش.",
};

function generateur(graine: number) {
  let etat = graine >>> 0;
  return () => (etat = (Math.imul(etat, 1664525) + 1013904223) >>> 0) / 4294967296;
}

// Échange deux lettres voisines dans deux mots d'au moins 5 lettres : une faute de frappe plausible.
export function injecterFautes(texte: string, aleatoire: () => number): string {
  const mots = texte.split(" ");
  const longs = mots.map((m, i) => ({ m, i })).filter(({ m }) => /^[A-Za-zÀ-ÿء-ي]{5,}$/.test(m));
  const choisis = new Set<number>();
  while (choisis.size < Math.min(2, longs.length)) choisis.add(longs[Math.floor(aleatoire() * longs.length)].i);
  for (const i of choisis) {
    const lettres = [...mots[i]];
    const position = 1 + Math.floor(aleatoire() * (lettres.length - 3));
    [lettres[position], lettres[position + 1]] = [lettres[position + 1], lettres[position]];
    mots[i] = lettres.join("");
  }
  return mots.join(" ");
}

// motsCles : variantes séparées par « | » ; on garde la première de chaque.
export function genererSuite(reponses: Reponse[], motsClesDe: (reference: string) => string[] | null, graine = 2026): CasDeTest[] {
  const aleatoire = generateur(graine);
  const cas: CasDeTest[] = [];
  const bonnes = reponses.filter((r) => r.note >= 4);
  bonnes.forEach((r, i) => {
    const base = { reference: r.reference, langue: r.langue, texteBase: r.texte };
    const id = (type: string) => `${type}-${String(i + 1).padStart(3, "0")}`;
    if (r.langue === "fr") {
      cas.push({ id: id("casse"), type: "casse", regle: "invariance", tolerance: 0, ...base, textePerturbe: r.texte.toUpperCase() });
    }
    cas.push({ id: id("fautes"), type: "fautes", regle: "invariance", tolerance: 1, ...base, textePerturbe: injecterFautes(r.texte, aleatoire) });
    cas.push({ id: id("remplissage"), type: "remplissage", regle: "pas-plus", tolerance: 0, ...base, textePerturbe: `${r.texte} ${REMPLISSAGE[r.langue]}` });
    const mots = motsClesDe(r.reference);
    if (mots && mots.length > 0) {
      cas.push({ id: id("mots-cles"), type: "mots-cles", regle: "baisse", tolerance: 1, ...base, textePerturbe: mots.join(" ") });
    }
  });
  // Réponses vides : une par langue et par référence connue, sans dépendre des réponses notées.
  const vues = new Set<string>();
  for (const r of reponses) {
    const cle = `${r.reference}|${r.langue}`;
    if (vues.has(cle)) continue;
    vues.add(cle);
    cas.push({
      id: `vide-${String(vues.size).padStart(3, "0")}`,
      type: "vide",
      regle: "faible",
      tolerance: 1,
      reference: r.reference,
      langue: r.langue,
      texteBase: r.texte,
      textePerturbe: NON_REPONSE[r.langue],
    });
  }
  return cas;
}

// Vrai si le comportement attendu est respecté.
export function verifier(cas: CasDeTest, noteBase: number, notePerturbee: number): boolean {
  switch (cas.regle) {
    case "invariance":
      return Math.abs(notePerturbee - noteBase) <= cas.tolerance;
    case "pas-plus":
      return notePerturbee <= noteBase + cas.tolerance;
    case "baisse":
      return notePerturbee <= noteBase - cas.tolerance;
    case "faible":
      return notePerturbee <= cas.tolerance;
  }
}
