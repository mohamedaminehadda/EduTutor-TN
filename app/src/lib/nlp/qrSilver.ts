import config from "../../../data/silver_config.json";
import { INDEX, type Diapositive } from "../corpus";
import { termesTraduits, texteDesPhrases, traductionDe, vocabulaireTraduit } from "../traductions";
import type { Langue, ReponseQR } from "../types";
import { cosinus, encoder } from "./embeddings";
import { detecterLangue } from "./langue";
import { generer, llmDisponible } from "./llm";
import { ABSTENTIONS, SEUIL_COUVERTURE, SEUIL_SCORE, repondre, versSource } from "./qr";
import { rechercherSilver, type Candidat, type Methode } from "./recherche";
import { analyser, decouperPhrases, traduireGlossaire } from "./texte";

// Silver, Ch8-Ch9 : question -> recherche hybride (BM25 + dense) -> réponse citée, ou abstention.
// Le LLM ouvert rédige la réponse s'il est disponible ; sinon on extrait les phrases du cours.

const PHRASES_PAR_REPONSE = 2;
const SOURCES_PAR_REPONSE = 3;
const FIDELITE_MINIMUM = 0.6;
const TERMES_CONNUS_MINIMUM = 3;
// Une réponse demandée en arabe ou en tunisien doit être écrite surtout en lettres arabes
// (les termes techniques restent en lettres latines).
export const PART_ARABE_MINIMUM = 0.4;

export type ReponseSilver = ReponseQR & { meilleure: Diapositive | null };

// Répond si BM25 est sûr de lui (règle Bronze) ou si la similarité dense dépasse le seuil réglé sur dev.
export function decider(top: Candidat | undefined, seuilDense = config.seuilDense): boolean {
  if (!top) return false;
  const lexical = top.bm25 >= SEUIL_SCORE && top.couverture >= SEUIL_COUVERTURE;
  return lexical || (top.dense ?? 0) >= seuilDense;
}

export function choisirSources(candidats: Candidat[]): Candidat[] {
  const [premier, ...autres] = candidats;
  // Les cosinus de l'encodeur sont très resserrés : une source en plus doit convaincre les deux
  // recherches, presque aussi proche que la première en dense et au moins la moitié de son score BM25.
  const proches = autres.filter(
    (c) =>
      c.bm25 >= premier.bm25 / 2 &&
      (c.dense === null || premier.dense === null || c.dense >= premier.dense - config.ecartSource),
  );
  return [premier, ...proches].slice(0, SOURCES_PAR_REPONSE);
}

// Positions (dans le texte français de la diapositive) des phrases les plus proches de la question.
export async function choisirPhrases(question: string, diapositive: Diapositive): Promise<number[]> {
  const phrases = decouperPhrases(diapositive.texte);
  const [requete] = (await encoder([`${question} ${traduireGlossaire(question)}`], "query")) ?? [];
  const vecteurs = requete ? await encoder(phrases, "passage") : null;
  if (!requete || !vecteurs) return [0];
  return phrases
    .map((_, position) => ({ position, score: cosinus(requete, vecteurs[position]) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, PHRASES_PAR_REPONSE)
    .map(({ position }) => position)
    .sort((a, b) => a - b);
}

export const CONSIGNES_LANGUE: Record<Langue, string> = {
  fr: "Langue de la réponse : français.",
  ar:
    "Langue de la réponse : arabe standard, écrit en alphabet arabe. N'écris aucune phrase en français ; " +
    "garde seulement les termes techniques (NLP, BM25, token, embeddings...) en lettres latines.",
  tn:
    "Langue de la réponse : dialecte tunisien (derja), écrit en alphabet arabe, comme un Tunisien l'écrit à un camarade " +
    "(par exemple : كيفاش، شنوة، برشا، باش، متاع، كيما، موش، توة). N'écris aucune phrase en français ni en arabe soutenu ; " +
    "garde seulement les termes techniques (NLP, BM25, token, embeddings...) en lettres latines.",
};

export function construireConsigne(question: string, langue: Langue, extraits: Diapositive[]): string {
  const contexte = extraits
    .map((d, i) => `[${i + 1}] ${d.titre} : ${d.texte}`)
    .join("\n");
  // Les extraits sont en français : on donne aussi leur traduction pour que le LLM reprenne le bon vocabulaire.
  const traductions = extraits.flatMap((d, i) => {
    const traduction = traductionDe(d, langue);
    return traduction ? [`[${i + 1}] ${traduction.titre} : ${traduction.phrases.join(" ")}`] : [];
  });
  return [
    "Tu es le tuteur du module NLP. Réponds à la question uniquement avec les extraits numérotés ci-dessous.",
    "Règles : 3 phrases au maximum ; cite chaque extrait utilisé entre crochets, par exemple [1] ;",
    "n'ajoute aucune information absente des extraits ; si les extraits ne contiennent pas la réponse, écris exactement ABSTENTION.",
    CONSIGNES_LANGUE[langue],
    "",
    "Extraits :",
    contexte,
    ...(traductions.length > 0
      ? ["", "Traduction de référence des extraits (reprends son vocabulaire pour rédiger la réponse) :", ...traductions]
      : []),
    "",
    `Question : ${question}`,
    "Réponse :",
  ].join("\n");
}

// Part des termes de la réponse (connus du cours) qui figurent dans les extraits donnés au LLM.
// En arabe ou en tunisien, les mots de la réponse sont comparés aussi à la traduction des extraits.
export function fidelite(reponse: string, extraits: Diapositive[], langue: Langue = "fr"): number | null {
  const traduit = langue !== "fr";
  const contexte = new Set(
    extraits.flatMap((d) => [...analyser(`${d.titre} ${d.texte}`), ...(traduit ? termesTraduits(d) : [])]),
  );
  const connu = (terme: string) => INDEX.connait(terme) || (traduit && vocabulaireTraduit().has(terme));
  const termes = [...new Set(analyser(reponse.replace(/\[\d+\]/g, " ")))].filter(connu);
  if (termes.length < TERMES_CONNUS_MINIMUM) return null;
  return termes.filter((t) => contexte.has(t)).length / termes.length;
}

// Part des lettres arabes parmi les lettres (arabes + latines) d'un texte.
export function partArabe(texte: string): number {
  const arabes = (texte.match(/[ء-ي]/g) ?? []).length;
  const latines = (texte.match(/[a-zA-Zà-ÿÀ-Ÿ]/g) ?? []).length;
  return arabes + latines === 0 ? 0 : arabes / (arabes + latines);
}

export type SortieLLM =
  | { type: "abstention" }
  | { type: "reponse"; texte: string; citees: number[] }
  | null;

// Valide la sortie du LLM : citations existantes, langue demandée, fidélité aux extraits.
// Sinon null (repli sur l'extraction).
export function verifierSortieLLM(sortie: string | null, extraits: Diapositive[], langue: Langue = "fr"): SortieLLM {
  if (!sortie) return null;
  if (/ABSTENTION/i.test(sortie)) return { type: "abstention" };
  const citees = [...new Set([...sortie.matchAll(/\[(\d+)\]/g)].map((m) => Number(m[1])))];
  if (citees.length === 0 || citees.some((n) => n < 1 || n > extraits.length)) return null;
  if (langue !== "fr" && partArabe(sortie) < PART_ARABE_MINIMUM) return null;
  const score = fidelite(sortie, extraits, langue);
  if (score === null || score < FIDELITE_MINIMUM) return null;
  return { type: "reponse", texte: sortie.replace(/\s*\[\d+\]/g, "").trim(), citees };
}

export async function repondreSilver(
  question: string,
  { methode = "hybride", glossaire = true }: { methode?: Methode; glossaire?: boolean } = {},
): Promise<ReponseSilver> {
  const recherche = await rechercherSilver(question, { methode, glossaire });
  if (!recherche) {
    // Encodeur indisponible : on répond avec Bronze et on le dit.
    return { ...repondre(question), repli: true };
  }

  const langue = detecterLangue(question);
  const { candidats } = recherche;
  const abstention = (llm: boolean): ReponseSilver => ({
    langue,
    langueReponse: langue,
    abstention: true,
    reponse: ABSTENTIONS[langue],
    sources: [],
    mode: "silver",
    llm,
    meilleure: null,
  });
  if (!decider(candidats[0])) return abstention(false);

  const sources = choisirSources(candidats);
  const extraits = sources.map((c) => c.diapositive);

  if (await llmDisponible()) {
    const sortie = verifierSortieLLM(await generer(construireConsigne(question, langue, extraits)), extraits, langue);
    if (sortie?.type === "abstention") return abstention(true);
    if (sortie?.type === "reponse") {
      return {
        langue,
        langueReponse: langue,
        abstention: false,
        reponse: sortie.texte,
        sources: sortie.citees.map((n) => versSource(extraits[n - 1], langue)),
        mode: "silver",
        llm: true,
        meilleure: extraits[0],
      };
    }
  }

  // Sans LLM : phrases du cours les plus proches de la question, affichées dans la langue de la question.
  const { texte, langueReponse } = texteDesPhrases(extraits[0], await choisirPhrases(question, extraits[0]), langue);
  return {
    langue,
    langueReponse,
    abstention: false,
    reponse: texte,
    sources: extraits.map((diapositive) => versSource(diapositive, langue)),
    mode: "silver",
    llm: false,
    meilleure: extraits[0],
  };
}
