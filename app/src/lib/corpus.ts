import cours from "../../data/cours.json";
import references from "../../data/references.json";
import { IndexBM25 } from "./nlp/bm25";
import { analyser } from "./nlp/texte";

export type Diapositive = {
  id: string;
  chapitre: string;
  titreChapitre: string;
  numero: number;
  titre: string;
  texte: string;
  notions: string[];
};

export type Reference = (typeof references)[number];

export const CHAPITRES = cours.chapitres.map(({ code, titre }) => ({ code, titre }));

export const DIAPOSITIVES: Diapositive[] = cours.chapitres.flatMap((chapitre) =>
  chapitre.diapositives.map((diapositive) => ({
    ...diapositive,
    id: `${chapitre.code}-${diapositive.numero}`,
    chapitre: chapitre.code,
    titreChapitre: chapitre.titre,
  })),
);

export const REFERENCES: Reference[] = references;

// Le titre compte double : il résume le sujet de la diapositive.
export const INDEX = new IndexBM25(
  DIAPOSITIVES.map((d) => analyser(`${d.titre} ${d.titre} ${d.texte} ${d.notions.join(" ")}`)),
);
