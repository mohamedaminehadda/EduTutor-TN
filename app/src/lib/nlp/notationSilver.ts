import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { DIAPOSITIVES, type Reference } from "../corpus";
import type { ResultatNotation } from "../types";
import { caracteristiques, selectionner } from "./caracteristiques";
import { generer, llmDisponible } from "./llm";
import { noter } from "./notation";
import { predireTete, type Tete } from "./tete";
import { analyser } from "./texte";

// Silver, Ch5 / Ch7 : note = moyenne de trois têtes (3 graines) entraînées sur l'encodeur.
// Le retour peut être rédigé par le LLM ouvert, guidé par la référence et vérifié.

export type ModeleNotation = {
  encodeur: string;
  ensemble: string;
  origine: string;
  entrainePar: string;
  tetes: Tete[];
};

const CHEMIN_MODELE = path.resolve(process.cwd(), "data", "modele_notation.json");
const SUR = 5;

let modele: ModeleNotation | null | undefined;

export function chargerModeleNotation(): ModeleNotation | null {
  if (modele === undefined) {
    modele = existsSync(CHEMIN_MODELE) ? (JSON.parse(readFileSync(CHEMIN_MODELE, "utf8")) as ModeleNotation) : null;
  }
  return modele;
}

export function noteDepuisScore(score: number): number {
  return Math.min(SUR, Math.max(0, Math.round(score * SUR)));
}

export function scoreMoyen(tetes: Tete[], variables: number[]): number {
  return tetes.reduce((total, tete) => total + predireTete(tete, variables), 0) / tetes.length;
}

function retourPourNote(note: number, manquantes: string[]): string {
  const aAjouter = manquantes.length > 0 ? ` Notions à ajouter : ${manquantes.join(", ")}.` : "";
  if (note >= 4) return "Très bonne réponse : les notions essentielles sont présentes." + aAjouter;
  if (note === 3) return "Réponse correcte, mais incomplète." + aAjouter;
  if (note >= 1) return "Réponse insuffisante : revois la diapositive du cours." + aAjouter;
  return "Réponse hors sujet ou trop courte.";
}

// Termes des notions du cours : un retour ne doit pas en introduire d'autres que ceux de la
// question, de la référence ou de la réponse (sinon il parle d'une autre notion).
const TERMES_NOTIONS = new Set(DIAPOSITIVES.flatMap((d) => d.notions.flatMap((n) => analyser(n))));

export function retourFidele(retour: string, reference: Reference, reponse: string): boolean {
  const autorises = new Set(analyser(`${reference.question} ${reference.reference} ${reponse}`));
  return analyser(retour).every((t) => !TERMES_NOTIONS.has(t) || autorises.has(t));
}

async function retourLLM(
  reference: Reference,
  reponse: string,
  note: number,
  manquantes: string[],
): Promise<string | null> {
  if (!(await llmDisponible())) return null;
  const consigne = [
    "Tu corriges la réponse courte d'un étudiant. Écris un retour de deux phrases maximum, en français,",
    "qui explique l'écart avec la réponse de référence. Utilise uniquement les informations de la question,",
    "de la référence et de la réponse. N'invente rien et ne donne pas la note.",
    `Question : ${reference.question}`,
    `Référence : ${reference.reference}`,
    `Réponse de l'étudiant : ${reponse}`,
    `Note : ${note} sur ${SUR}. Notions absentes : ${manquantes.join(", ") || "aucune"}.`,
    "Retour :",
  ].join("\n");
  const texte = await generer(consigne);
  return texte && texte.length <= 500 && retourFidele(texte, reference, reponse) ? texte : null;
}

export async function noterSilver(reference: Reference, reponse: string): Promise<ResultatNotation> {
  const bronze = noter(reference, reponse);
  const entraine = chargerModeleNotation();
  const lignes = entraine ? await caracteristiques(reference, [reponse]) : null;
  if (!entraine || !lignes) return { ...bronze, mode: "bronze", repli: true };

  const note =
    analyser(reponse).length < 2
      ? 0
      : noteDepuisScore(scoreMoyen(entraine.tetes, selectionner(lignes[0], entraine.ensemble)));
  const retourModele = await retourLLM(reference, reponse, note, bronze.manquantes);
  return {
    ...bronze,
    note,
    mode: "silver",
    llm: retourModele !== null,
    similariteDense: lignes[0][0],
    retour: retourModele ?? retourPourNote(note, bronze.manquantes),
  };
}
