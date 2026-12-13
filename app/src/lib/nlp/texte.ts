import glossaire from "../../../data/glossaire.json";

// Ch2 : normalisation, tokenisation et racinisation légère pour le français,
// l'arabe et le tunisien. Ch10 : glossaire AR / TN vers le français du cours.

export function normaliser(texte: string): string {
  return texte
    .normalize("NFD")
    .replace(/[̀-ًͯ-ٕـ]/g, "") // accents, voyelles brèves, tawil
    .toLowerCase()
    .replace(/ٱ/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/ڨ/g, "ق")
    .replace(/ی/g, "ي")
    .replace(/ک/g, "ك");
}

export function tokeniser(texte: string): string[] {
  return normaliser(texte).match(/[a-z0-9]+|[ء-ي]+/g) ?? [];
}

const MOTS_VIDES = new Set(
  [
    // Français
    "le la les un une des du de au aux et ou mais donc or ni car que qui quoi dont ce cet cette ces ca cela ceci",
    "est sont etre ete ont avoir suis sommes etes fait faire il ils elle elles on nous vous je tu te me se en ne pas",
    "plus pour par sur sous dans avec sans entre vers chez comme si quel quelle quels quelles comment pourquoi quand",
    "combien lequel laquelle lesquels mon ma mes ton ta tes son sa ses leur leurs notre votre nos vos tout tous toute",
    "toutes tres bien aussi peut peuvent doit qu donne donner explique expliquer explication definir definis definition",
    "signifie signifier veut dire sert servir difference role notion exemple cours parle moi svp fonctionne marche",
    // Arabe
    "ما ماذا هو هي في من على الى عن هل كيف لماذا هذا هذه ذلك بين او ان كان التي الذي يعني اشرح فسر عرف تعريف معنى",
    "ال وال بال فال كال لل",
    // Tunisien (lettres arabes)
    "شنوة شنية شنيا اش علاش كيفاش فما متاع برشا انا هاذا هاذي قداش وقتاش وين باش اشنوة معناها معناه فسرلي اشرحلي",
    // Tunisien (arabizi)
    "chnowa chnoua chnou chnia chneya 3lech 3lach kifech kifach kifeh fama famma mta3 barcha ena hedha hetha hadha",
    "ya3ni yaani wa9tech 9adech win fi mouch ma3neha ma3neh ma3na fassarli fasserli bech el",
  ]
    .join(" ")
    .split(" ")
    .map(normaliser),
);

const SUFFIXES = ["ation", "ement", "ique", "euse", "eur", "ive", "if", "able", "er", "e"];

function raciner(mot: string): string {
  if (!/^[a-z0-9]+$/.test(mot)) return mot;
  const singulier = mot.length > 4 && mot.endsWith("s") ? mot.slice(0, -1) : mot;
  const suffixe = SUFFIXES.find((s) => singulier.endsWith(s) && singulier.length - s.length >= 3);
  return suffixe ? singulier.slice(0, -suffixe.length) : singulier;
}

const CLITIQUES = "(?:وال|بال|فال|كال|لل|ال|و|ب|ل|ف)?";
const LETTRE = "[a-z0-9\\u0621-\\u064A]";

// Les variantes les plus longues passent d'abord : « تشابه دلالي » avant « تشابه ».
const REGLES_GLOSSAIRE = glossaire
  .flatMap(({ fr, variantes }) =>
    variantes.map((variante) => ({ variante: normaliser(variante), fr: normaliser(fr) })),
  )
  .sort((a, b) => b.variante.length - a.variante.length)
  .map(({ variante, fr }) => ({
    motif: new RegExp(`(?<!${LETTRE})${CLITIQUES}${variante}(?!${LETTRE})`, "g"),
    fr,
  }));

export function traduireGlossaire(texte: string): string {
  return REGLES_GLOSSAIRE.reduce(
    (resultat, { motif, fr }) => resultat.replace(motif, ` ${fr} `),
    normaliser(texte),
  );
}

export function analyser(texte: string): string[] {
  return tokeniser(traduireGlossaire(texte))
    .filter((mot) => mot.length > 1 && !MOTS_VIDES.has(mot))
    .map(raciner);
}

export function decouperPhrases(texte: string): string[] {
  return texte.split(/(?<=[.!?])\s+/).filter(Boolean);
}
