import type { Langue } from "../types";
import { normaliser, tokeniser } from "./texte";

// Ch10 : identification de langue par script, marqueurs dialectaux et arabizi.

// Mots qui n'existent qu'en dialecte tunisien (ou presque) : un seul suffit pour répondre en tunisien.
const MARQUEURS_TUNISIENS = new Set(
  [
    "شنوة شنية شنيا شنو اشنوة اش علاش كيفاش برشا برشة متاع فما فمة قداش وقتاش",
    "هاذا هاذي هاذاكا هاذوما هاذم توة توا نحب نجم ننجم نجمو تنجم موش ماهوش ماهيش باش ياسر ياخي",
    "بالله كيما هكا هكاكا مازال ديما قاع زوز يعيشك عسلامة",
  ]
    .join(" ")
    .split(" ")
    .map(normaliser),
);

// Négation tunisienne « ما ... ش » : « ما فهمتش », « ماعنديش ».
const NEGATION_COLLEE = /^ما[ء-ي]{2,}ش$/;

function negationTunisienne(tokens: string[]): boolean {
  return tokens.some(
    (mot, i) =>
      NEGATION_COLLEE.test(mot) || (mot === "ما" && (tokens[i + 1]?.length ?? 0) >= 4 && tokens[i + 1].endsWith("ش")),
  );
}

const MARQUEURS_ARABIZI = new Set(
  "chnowa chnoua chnou chnia chneya kifech kifach kifeh barcha fama famma tawa nheb najem mouch moch bech yaani".split(
    " ",
  ),
);

const TERMES_TECHNIQUES = /^(gpt|mt|t|bm|llama)\d+$/;
const MOT_ARABIZI = /^[a-z]*[3579][a-z0-9]*$|^[a-z]+[3579]$/;

export function detecterLangue(texte: string): Langue {
  const tokens = tokeniser(texte);
  if (tokens.some((mot) => /[ء-ي]/.test(mot))) {
    return tokens.some((mot) => MARQUEURS_TUNISIENS.has(mot)) || negationTunisienne(tokens) ? "tn" : "ar";
  }
  const arabizi = tokens.some(
    (mot) =>
      MARQUEURS_ARABIZI.has(mot) ||
      (/[a-z]/.test(mot) && MOT_ARABIZI.test(mot) && !TERMES_TECHNIQUES.test(mot)),
  );
  return arabizi ? "tn" : "fr";
}
