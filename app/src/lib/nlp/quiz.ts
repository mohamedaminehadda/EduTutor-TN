import { DIAPOSITIVES, type Diapositive } from "../corpus";
import type { QuestionQuiz } from "../types";
import { decouperPhrases } from "./texte";

// Ch3 : quiz par règles. Chaque phrase du cours qui contient une notion devient
// un texte à trous, et les autres notions fournissent les mauvaises réponses.

const MOTS_MINIMUM = 6;
const NOMBRE_CHOIX = 4;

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

export function melanger<T>(liste: T[], aleatoire: () => number): T[] {
  const copie = [...liste];
  for (let i = copie.length - 1; i > 0; i--) {
    const j = Math.floor(aleatoire() * (i + 1));
    [copie[i], copie[j]] = [copie[j], copie[i]];
  }
  return copie;
}

function motifNotion(notion: string): RegExp {
  const echappee = notion.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![\\p{L}\\p{N}])${echappee}(?![\\p{L}\\p{N}])`, "giu");
}

function creerTrou(diapositive: Diapositive, notion: string) {
  for (const phrase of decouperPhrases(diapositive.texte)) {
    // Une notion citée deux fois laisserait deux trous pour une seule réponse.
    const occurrences = phrase.match(motifNotion(notion))?.length ?? 0;
    if (occurrences === 1 && phrase.split(/\s+/).length >= MOTS_MINIMUM) {
      return { diapositive, notion, phrase, enonce: phrase.replace(motifNotion(notion), "_____") };
    }
  }
  return null;
}

export function genererQuiz(chapitre: string, nombre: number, graine: number): QuestionQuiz[] {
  const aleatoire = generateur(graine);
  const diapositives = DIAPOSITIVES.filter((d) => d.chapitre === chapitre);
  const notionsChapitre = diapositives.flatMap((d) => d.notions);
  const autresNotions = DIAPOSITIVES.filter((d) => d.chapitre !== chapitre).flatMap((d) => d.notions);

  const trous = diapositives
    .flatMap((diapositive) => diapositive.notions.map((notion) => creerTrou(diapositive, notion)))
    .filter((trou) => trou !== null);

  return melanger(trous, aleatoire)
    .slice(0, nombre)
    .map(({ diapositive, notion, phrase, enonce }, position) => {
      const plausible = (candidat: string) =>
        candidat !== notion && !phrase.toLowerCase().includes(candidat.toLowerCase());
      const distracteurs = [
        ...new Set([
          ...melanger(notionsChapitre.filter(plausible), aleatoire),
          ...melanger(autresNotions.filter(plausible), aleatoire),
        ]),
      ].slice(0, NOMBRE_CHOIX - 1);
      return {
        origine: "regles" as const,
        id: `${chapitre}-${position + 1}`,
        enonce,
        choix: melanger([notion, ...distracteurs], aleatoire),
        reponse: notion,
        notion,
        chapitre,
        source: `${diapositive.chapitre} · Diapositive ${diapositive.numero} · ${diapositive.titre}`,
      };
    });
}
