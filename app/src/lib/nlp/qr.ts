import { DIAPOSITIVES, INDEX, type Diapositive } from "../corpus";
import { premierePhrase, texteDesPhrases, titreDans } from "../traductions";
import type { Langue, ReponseQR, Source } from "../types";
import { detecterLangue } from "./langue";
import { analyser, decouperPhrases } from "./texte";

// Ch8-Ch9 : question -> retrieval BM25 -> réponse extractive citée, ou abstention.

export const SEUIL_SCORE = 2;
export const SEUIL_COUVERTURE = 0.5;
const PHRASES_PAR_REPONSE = 2;
const SOURCES_PAR_REPONSE = 3;

export const ABSTENTIONS: Record<Langue, string> = {
  fr: "Je ne trouve pas cette information dans le cours. Reformule ta question ou demande à l'enseignant.",
  ar: "لا أجد هذه المعلومة في الدرس. أعد صياغة سؤالك أو اسأل الأستاذ.",
  tn: "ما لقيتش المعلومة هاذي في الدرس. عاود صيغ السؤال ولا اسأل الأستاذ.",
};

export function rechercher(question: string, limite = 5) {
  const termes = [...new Set(analyser(question))];
  const resultats = INDEX.chercher(termes, limite).map(({ indice, score }) => ({
    diapositive: DIAPOSITIVES[indice],
    indice,
    score,
  }));
  return { termes, resultats };
}

// Positions (dans le texte français de la diapositive) des phrases qui répondent à la question.
function choisirPhrases(diapositive: Diapositive, termes: string[]): number[] {
  const cibles = new Set(termes);
  const phrases = decouperPhrases(diapositive.texte);
  const poids = (phrase: string) =>
    [...new Set(analyser(phrase))].reduce(
      (total, terme) => total + (cibles.has(terme) ? INDEX.idf(terme) : 0),
      0,
    );
  const retenues = phrases
    .map((phrase, position) => ({ phrase, position, poids: poids(phrase) }))
    .filter((candidate) => candidate.poids > 0)
    .sort((a, b) => b.poids - a.poids || a.position - b.position)
    .slice(0, PHRASES_PAR_REPONSE)
    .sort((a, b) => a.position - b.position);
  // Le terme peut n'apparaître que dans le titre : la première phrase présente alors le sujet.
  return retenues.length > 0 ? retenues.map(({ position }) => position) : [0];
}

// La source est affichée dans la langue de la question quand la diapositive est traduite.
export function versSource(diapositive: Diapositive, langue: Langue = "fr"): Source {
  const { id, chapitre, titreChapitre, numero } = diapositive;
  return {
    id,
    chapitre,
    titreChapitre,
    numero,
    titre: titreDans(diapositive, langue),
    extrait: premierePhrase(diapositive, langue),
  };
}

export function repondre(question: string): ReponseQR & { meilleure: Diapositive | null } {
  const langue = detecterLangue(question);
  const { termes, resultats } = rechercher(question);
  const meilleur = resultats[0];
  const couverture = meilleur
    ? termes.filter((terme) => INDEX.contient(meilleur.indice, terme)).length / termes.length
    : 0;

  if (!meilleur || meilleur.score < SEUIL_SCORE || couverture < SEUIL_COUVERTURE) {
    return {
      langue,
      langueReponse: langue,
      abstention: true,
      reponse: ABSTENTIONS[langue],
      sources: [],
      mode: "bronze",
      llm: false,
      meilleure: null,
    };
  }

  const { texte, langueReponse } = texteDesPhrases(
    meilleur.diapositive,
    choisirPhrases(meilleur.diapositive, termes),
    langue,
  );
  return {
    langue,
    langueReponse,
    abstention: false,
    mode: "bronze",
    llm: false,
    reponse: texte,
    sources: resultats
      .filter(({ score }) => score >= meilleur.score / 2)
      .slice(0, SOURCES_PAR_REPONSE)
      .map(({ diapositive }) => versSource(diapositive, langue)),
    meilleure: meilleur.diapositive,
  };
}
