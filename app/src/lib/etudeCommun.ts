import type { Langue, Mode } from "./types";

// Platinum : mini-étude d'utilité avec de vrais étudiants (partie sans accès au stockage :
// utilisable aussi bien par le navigateur que par le serveur et les scripts).
// Anonyme : un identifiant aléatoire créé dans le navigateur, jamais relié à une personne.
// Deux sortes de retours : un pouce sur une réponse, et un questionnaire final (SUS + utilité).

export const ITEMS_SUS = [
  "Je pense que j'aimerais utiliser ce système fréquemment.",
  "J'ai trouvé ce système inutilement complexe.",
  "J'ai trouvé ce système facile à utiliser.",
  "Je pense que j'aurais besoin du soutien d'un technicien pour utiliser ce système.",
  "J'ai trouvé que les différentes fonctions de ce système étaient bien intégrées.",
  "J'ai trouvé qu'il y avait trop d'incohérences dans ce système.",
  "Je pense que la plupart des gens apprendraient très vite à utiliser ce système.",
  "J'ai trouvé ce système très lourd à utiliser.",
  "Je me suis senti(e) très confiant(e) en utilisant ce système.",
  "J'ai eu besoin d'apprendre beaucoup de choses avant de pouvoir utiliser ce système.",
] as const;

export type RetourReponse = {
  type: "reponse";
  participant: string;
  langue: Langue;
  mode: Mode;
  // Le pouce levé : la réponse a aidé l'étudiant.
  utile: boolean;
  // La réponse s'appuyait sur au moins une source web.
  avecWeb: boolean;
  abstention: boolean;
};

export type RetourQuestionnaire = {
  type: "questionnaire";
  participant: string;
  langue: Langue;
  // 10 réponses de 1 (pas du tout d'accord) à 5 (tout à fait d'accord), dans l'ordre de ITEMS_SUS.
  sus: number[];
  // 1 à 5 : « les réponses m'ont aidé à comprendre le cours ».
  aide: number;
  // 1 à 5 : « les sources citées m'ont permis de vérifier la réponse ».
  verification: number;
  // Minutes que l'étudiant estime avoir gagnées par rapport à une recherche seul (0 à 60), ou null.
  minutesGagnees: number | null;
  commentaire: string;
};

export type Retour = RetourReponse | RetourQuestionnaire;

export const COMMENTAIRE_MAX = 300;

const entier = (v: unknown, min: number, max: number): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;

const LANGUES: Langue[] = ["fr", "ar", "tn"];
const MODES: Mode[] = ["bronze", "silver", "gold", "platinum"];
const PARTICIPANT = /^[A-Za-z0-9-]{8,64}$/;

// Valide un retour reçu du navigateur : null s'il est mal formé. Rien d'autre n'est conservé.
export function validerRetour(brut: unknown): Retour | null {
  if (!brut || typeof brut !== "object") return null;
  const r = brut as Record<string, unknown>;
  if (typeof r.participant !== "string" || !PARTICIPANT.test(r.participant)) return null;
  if (!LANGUES.includes(r.langue as Langue)) return null;
  if (r.type === "reponse") {
    if (!MODES.includes(r.mode as Mode)) return null;
    if (typeof r.utile !== "boolean" || typeof r.avecWeb !== "boolean" || typeof r.abstention !== "boolean") return null;
    return {
      type: "reponse",
      participant: r.participant,
      langue: r.langue as Langue,
      mode: r.mode as Mode,
      utile: r.utile,
      avecWeb: r.avecWeb,
      abstention: r.abstention,
    };
  }
  if (r.type === "questionnaire") {
    if (!Array.isArray(r.sus) || r.sus.length !== ITEMS_SUS.length || !r.sus.every((v) => entier(v, 1, 5))) return null;
    if (!entier(r.aide, 1, 5) || !entier(r.verification, 1, 5)) return null;
    const minutes = r.minutesGagnees === null || r.minutesGagnees === undefined ? null : r.minutesGagnees;
    if (minutes !== null && !entier(minutes, 0, 60)) return null;
    const commentaire = typeof r.commentaire === "string" ? r.commentaire.trim().slice(0, COMMENTAIRE_MAX) : "";
    return {
      type: "questionnaire",
      participant: r.participant,
      langue: r.langue as Langue,
      sus: r.sus as number[],
      aide: r.aide as number,
      verification: r.verification as number,
      minutesGagnees: minutes,
      commentaire,
    };
  }
  return null;
}

// Score SUS (0 à 100) : items impairs (r - 1), items pairs (5 - r), somme × 2,5.
export function scoreSus(reponses: number[]): number {
  const somme = reponses.reduce((total, r, i) => total + (i % 2 === 0 ? r - 1 : 5 - r), 0);
  return somme * 2.5;
}

const moyenne = (valeurs: number[]) => (valeurs.length === 0 ? null : valeurs.reduce((a, b) => a + b, 0) / valeurs.length);

function ecartType(valeurs: number[]): number | null {
  if (valeurs.length < 2) return null;
  const m = moyenne(valeurs)!;
  return Math.sqrt(valeurs.reduce((total, v) => total + (v - m) ** 2, 0) / (valeurs.length - 1));
}

// Intervalle de Wilson à 95 % pour une proportion : honnête avec de petits échantillons.
export function intervalleWilson(succes: number, total: number): [number, number] | null {
  if (total === 0) return null;
  const z = 1.96;
  const p = succes / total;
  const centre = (p + (z * z) / (2 * total)) / (1 + (z * z) / total);
  const marge = (z * Math.sqrt((p * (1 - p)) / total + (z * z) / (4 * total * total))) / (1 + (z * z) / total);
  return [Math.max(0, centre - marge), Math.min(1, centre + marge)];
}

export type StatistiquesEtude = {
  participants: number;
  pouces: { total: number; utiles: number; intervalle: [number, number] | null };
  poucesAvecWeb: { total: number; utiles: number };
  poucesSansWeb: { total: number; utiles: number };
  questionnaires: number;
  sus: { moyenne: number | null; ecartType: number | null };
  aide: number | null;
  verification: number | null;
  minutesGagnees: { moyenne: number | null; reponses: number };
  parLangue: Record<Langue, number>;
};

export function calculerEtude(retours: Retour[]): StatistiquesEtude {
  const pouces = retours.filter((r): r is RetourReponse => r.type === "reponse");
  const questionnaires = retours.filter((r): r is RetourQuestionnaire => r.type === "questionnaire");
  const compte = (liste: RetourReponse[]) => ({ total: liste.length, utiles: liste.filter((r) => r.utile).length });
  const sus = questionnaires.map((q) => scoreSus(q.sus));
  const minutes = questionnaires.flatMap((q) => (q.minutesGagnees === null ? [] : [q.minutesGagnees]));
  const parLangue: Record<Langue, number> = { fr: 0, ar: 0, tn: 0 };
  for (const r of retours) parLangue[r.langue] += 1;
  const { total, utiles } = compte(pouces);
  return {
    participants: new Set(retours.map((r) => r.participant)).size,
    pouces: { total, utiles, intervalle: intervalleWilson(utiles, total) },
    poucesAvecWeb: compte(pouces.filter((r) => r.avecWeb)),
    poucesSansWeb: compte(pouces.filter((r) => !r.avecWeb)),
    questionnaires: questionnaires.length,
    sus: { moyenne: moyenne(sus), ecartType: ecartType(sus) },
    aide: moyenne(questionnaires.map((q) => q.aide)),
    verification: moyenne(questionnaires.map((q) => q.verification)),
    minutesGagnees: { moyenne: moyenne(minutes), reponses: minutes.length },
    parLangue,
  };
}

// CSV du questionnaire (une ligne par participant) : pour le rapport et la publication.
export function csvQuestionnaires(retours: Retour[]): string {
  const colonnes = [
    "participant",
    "langue",
    ...ITEMS_SUS.map((_, i) => `sus_${i + 1}`),
    "score_sus",
    "aide",
    "verification",
    "minutes_gagnees",
    "commentaire",
  ];
  const echapper = (valeur: string | number | null) => {
    let texte = valeur === null ? "" : String(valeur);
    // Un tableur interprète « = + - @ » en début de cellule comme une formule.
    if (/^[=+\-@]/.test(texte) && typeof valeur === "string") texte = `'${texte}`;
    return /[",\n\r]/.test(texte) ? `"${texte.replace(/"/g, '""')}"` : texte;
  };
  const lignes = retours
    .filter((r): r is RetourQuestionnaire => r.type === "questionnaire")
    .map((q) =>
      [q.participant, q.langue, ...q.sus, scoreSus(q.sus), q.aide, q.verification, q.minutesGagnees, q.commentaire]
        .map(echapper)
        .join(","),
    );
  return [colonnes.join(","), ...lignes].join("\n");
}
