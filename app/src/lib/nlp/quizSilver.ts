import { DIAPOSITIVES, type Diapositive } from "../corpus";
import type { QuestionQuiz } from "../types";
import { generer, lireJson, llmDisponible } from "./llm";
import { generateur, genererQuiz, melanger } from "./quiz";
import { analyser, normaliser } from "./texte";

// Silver, Ch8 : quiz rédigé par le LLM ouvert, puis filtré par des règles et par un LLM-juge.
// Sans LLM, le quiz par règles de Bronze prend le relais. Le LLM-juge n'est pas encore
// validé contre l'enseignant (Gold) : la validation humaine reste nécessaire avant diffusion.

const SEUIL_JUGE = 4;
const ESSAIS_PAR_QUESTION = 3;
const MOTS_REPONSE_MAX = 8;

type Brut = { question?: unknown; reponse?: unknown; distracteurs?: unknown };
export type QuestionValidee = { enonce: string; reponse: string; distracteurs: string[] };

const texteCourt = (valeur: unknown, max: number): string | null =>
  typeof valeur === "string" && valeur.trim().length >= 1 && valeur.trim().length <= max ? valeur.trim() : null;

// Filtres déterministes : forme, ancrage dans la diapositive, absence de fuite de la réponse.
export function validerQuestion(brut: Brut | null, diapositive: Diapositive): QuestionValidee | null {
  if (!brut) return null;
  const enonce = texteCourt(brut.question, 220);
  const reponse = texteCourt(brut.reponse, 60);
  if (!enonce || enonce.length < 15 || !reponse) return null;
  if (reponse.split(/\s+/).length > MOTS_REPONSE_MAX) return null;

  const distracteurs = Array.isArray(brut.distracteurs)
    ? brut.distracteurs.map((d) => texteCourt(d, 60))
    : [];
  if (distracteurs.length !== 3 || distracteurs.some((d) => d === null)) return null;

  const formes = [reponse, ...(distracteurs as string[])].map((c) => normaliser(c).replace(/\s+/g, " ").trim());
  if (new Set(formes).size !== 4) return null;

  // La réponse doit venir de la diapositive, et la question ne doit pas la contenir.
  const termesReponse = analyser(reponse);
  const termesDiapositive = new Set(analyser(`${diapositive.titre} ${diapositive.texte}`));
  if (termesReponse.length === 0 || !termesReponse.every((t) => termesDiapositive.has(t))) return null;
  if (normaliser(enonce).includes(formes[0])) return null;

  return { enonce, reponse, distracteurs: distracteurs as string[] };
}

export function consigneQuestion(diapositive: Diapositive): string {
  return [
    "Tu écris une question à choix multiple pour un étudiant du module NLP, à partir de l'extrait du cours ci-dessous.",
    "La bonne réponse doit figurer dans l'extrait (au plus 8 mots). Donne 3 mauvaises réponses plausibles mais clairement fausses.",
    'Réponds uniquement en JSON : {"question": "...", "reponse": "...", "distracteurs": ["...", "...", "..."]}',
    "",
    `Extrait (${diapositive.titre}) : ${diapositive.texte}`,
  ].join("\n");
}

export function consigneJuge(diapositive: Diapositive, q: QuestionValidee): string {
  return [
    "Tu es un correcteur. Note de 1 à 5 la question à choix multiple ci-dessous d'après l'extrait du cours.",
    "5 : question claire, une seule bonne réponse, vérifiable dans l'extrait. 1 : ambiguë, fausse, ou plusieurs choix possibles.",
    'Réponds uniquement en JSON : {"score": 1, "raison": "..."}',
    "",
    `Extrait : ${diapositive.texte}`,
    `Question : ${q.enonce}`,
    `Choix : ${[q.reponse, ...q.distracteurs].join(" | ")}`,
    `Réponse annoncée : ${q.reponse}`,
  ].join("\n");
}

async function juger(diapositive: Diapositive, q: QuestionValidee, graine: number): Promise<boolean> {
  const verdict = lireJson<{ score?: unknown }>(await generer(consigneJuge(diapositive, q), { json: true, graine }));
  return typeof verdict?.score === "number" && verdict.score >= SEUIL_JUGE;
}

export type ResultatQuiz = {
  questions: QuestionQuiz[];
  // Nombre de questions rédigées par le LLM (le reste vient des règles Bronze).
  parLLM: number;
  // Questions du LLM écartées par les filtres ou le LLM-juge.
  ecartees: number;
};

export async function genererQuizSilver(chapitre: string, nombre: number, graine: number): Promise<ResultatQuiz> {
  const regles = () => genererQuiz(chapitre, nombre, graine);
  if (!(await llmDisponible())) return { questions: regles(), parLLM: 0, ecartees: 0 };

  const aleatoire = generateur(graine);
  const diapositives = melanger(
    DIAPOSITIVES.filter((d) => d.chapitre === chapitre),
    aleatoire,
  );
  const retenues: QuestionQuiz[] = [];
  let ecartees = 0;

  for (let essai = 0; essai < nombre * ESSAIS_PAR_QUESTION && retenues.length < nombre; essai++) {
    const diapositive = diapositives[essai % diapositives.length];
    const brut = lireJson<Brut>(await generer(consigneQuestion(diapositive), { json: true, graine: graine + essai }));
    const question = validerQuestion(brut, diapositive);
    if (!question || !(await juger(diapositive, question, graine + essai))) {
      ecartees += 1;
      continue;
    }
    const reponseNormalisee = normaliser(question.reponse);
    const notion =
      diapositive.notions.find((n) => reponseNormalisee.includes(normaliser(n)) || normaliser(n).includes(reponseNormalisee)) ??
      diapositive.notions[0];
    retenues.push({
      origine: "llm",
      id: `${chapitre}-L${retenues.length + 1}`,
      enonce: question.enonce,
      choix: melanger([question.reponse, ...question.distracteurs], aleatoire),
      reponse: question.reponse,
      notion,
      chapitre,
      source: `${diapositive.chapitre} · Diapositive ${diapositive.numero} · ${diapositive.titre}`,
    });
  }

  // Complète avec les questions par règles si le LLM n'en a pas fourni assez.
  const completes = [...retenues, ...regles().slice(0, nombre - retenues.length)];
  return { questions: completes, parLLM: retenues.length, ecartees };
}
