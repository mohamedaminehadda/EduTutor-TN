import traductions from "../../data/traductions.json";
import type { Diapositive } from "./corpus";
import { analyser, decouperPhrases } from "./nlp/texte";
import type { Langue } from "./types";

// Le cours est écrit en français. Pour répondre dans la langue de la question (arabe standard
// ou tunisien), chaque diapositive a une traduction alignée phrase par phrase dans
// data/traductions.json : on choisit les phrases sur le texte français (recherche, IDF, encodeur),
// puis on affiche leur traduction. Aucune phrase n'est inventée, et une diapositive sans traduction
// retombe sur le français.

type LangueTraduite = Exclude<Langue, "fr">;
type Entree = { titre: string; phrases: string[] };

const TABLE: Record<string, Partial<Record<LangueTraduite, Entree>>> = traductions.diapositives;
const LANGUES_TRADUITES: LangueTraduite[] = ["ar", "tn"];

export function traductionDe(diapositive: Diapositive, langue: Langue): Entree | null {
  if (langue === "fr") return null;
  const entree = TABLE[diapositive.id]?.[langue];
  // Garde-fou : la phrase n de la traduction doit répondre à la phrase n du cours.
  return entree && entree.phrases.length === decouperPhrases(diapositive.texte).length ? entree : null;
}

export function titreDans(diapositive: Diapositive, langue: Langue): string {
  return traductionDe(diapositive, langue)?.titre ?? diapositive.titre;
}

export function premierePhrase(diapositive: Diapositive, langue: Langue): string {
  return (traductionDe(diapositive, langue)?.phrases ?? decouperPhrases(diapositive.texte))[0];
}

// Assemble les phrases retenues (positions dans le texte français) dans la langue demandée.
export function texteDesPhrases(
  diapositive: Diapositive,
  positions: number[],
  langue: Langue,
): { texte: string; langueReponse: Langue } {
  const traduction = traductionDe(diapositive, langue);
  const phrases = traduction?.phrases ?? decouperPhrases(diapositive.texte);
  return {
    texte: positions.map((position) => phrases[position]).join(" "),
    langueReponse: traduction ? langue : "fr",
  };
}

// Termes (analysés comme le reste du moteur) des traductions d'une diapositive : sert à vérifier
// qu'une réponse du LLM en arabe ou en tunisien reste dans les extraits.
export function termesTraduits(diapositive: Diapositive): string[] {
  return LANGUES_TRADUITES.flatMap((langue) => {
    const traduction = traductionDe(diapositive, langue);
    return traduction ? analyser(`${traduction.titre} ${traduction.phrases.join(" ")}`) : [];
  });
}

let vocabulaire: Set<string> | null = null;

export function vocabulaireTraduit(): Set<string> {
  if (!vocabulaire) {
    const tous = Object.values(TABLE).flatMap((entrees) =>
      LANGUES_TRADUITES.flatMap((langue) => {
        const entree = entrees[langue];
        return entree ? analyser(`${entree.titre} ${entree.phrases.join(" ")}`) : [];
      }),
    );
    vocabulaire = new Set(tous);
  }
  return vocabulaire;
}

// Pour scripts/verifier_traductions.ts : problèmes de couverture ou d'alignement.
export function verifierTraductions(diapositives: Diapositive[]): string[] {
  const problemes: string[] = [];
  for (const diapositive of diapositives) {
    const attendu = decouperPhrases(diapositive.texte).length;
    for (const langue of LANGUES_TRADUITES) {
      const entree = TABLE[diapositive.id]?.[langue];
      if (!entree) problemes.push(`${diapositive.id} : traduction ${langue} absente`);
      else if (entree.phrases.length !== attendu)
        problemes.push(`${diapositive.id} : ${entree.phrases.length} phrases en ${langue}, ${attendu} dans le cours`);
      else if (!entree.titre.trim() || entree.phrases.some((phrase) => !phrase.trim()))
        problemes.push(`${diapositive.id} : texte vide en ${langue}`);
    }
  }
  const ids = new Set(diapositives.map((d) => d.id));
  for (const id of Object.keys(TABLE)) if (!ids.has(id)) problemes.push(`${id} : traduction d'une diapositive qui n'existe plus`);
  return problemes;
}
