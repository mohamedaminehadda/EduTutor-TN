import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import type { Reference } from "../corpus";
import type { ResultatNotation } from "../types";
import { detecterLangue } from "./langue";
import { encoderGold } from "./goldEncodeur";
import { LIBELLES_VARIABLES, noterGold, preparerModele, type Embed, type ModeleGold, type ModeleGoldJson } from "./goldCoeur";
import { noter } from "./notation";
import { noterSilver } from "./notationSilver";

// Gold : note sur 20 + explication de la note (alignement phrase par phrase avec la référence,
// occlusion, contribution de chaque variable) + retour déterministe qui ne cite que la référence
// et la réponse de l'étudiant. Le correcteur vient du notebook Gold (data/modele_gold.json).
// Si le fichier ou l'encodeur manque, on retombe sur Silver (qui retombe lui-même sur Bronze).

const CHEMIN_MODELE = path.resolve(process.cwd(), "data", "modele_gold.json");
const SUR = 20;

let modele: ModeleGold | null | undefined;

export function modeleGoldPresent(): boolean {
  return existsSync(CHEMIN_MODELE);
}

export function chargerModeleGold(): ModeleGold | null {
  if (modele === undefined) {
    try {
      modele = existsSync(CHEMIN_MODELE)
        ? preparerModele(JSON.parse(readFileSync(CHEMIN_MODELE, "utf8")) as ModeleGoldJson)
        : null;
    } catch (erreur) {
      console.error("Gold : data/modele_gold.json illisible :", (erreur as Error).message);
      modele = null;
    }
  }
  return modele;
}

function embedPour(m: ModeleGold): Embed {
  return async (textes) => {
    const vecteurs = await encoderGold(m.encodeur, textes);
    if (!vecteurs) throw new Error("encodeur Gold indisponible");
    return vecteurs;
  };
}

export async function noterGoldReference(reference: Reference, reponse: string): Promise<ResultatNotation> {
  const m = chargerModeleGold();
  if (m) {
    try {
      const langue = detecterLangue(reponse);
      const bronze = noter(reference, reponse); // mots-clés présents / absents, déjà affichés par l'interface
      const sortie = await noterGold(m, embedPour(m), {
        question: reference.question,
        reference: reference.reference,
        reponse,
        langue,
      });
      return {
        ...bronze,
        mode: "gold",
        langue,
        note: sortie.score,
        sur: SUR,
        retour: sortie.retour,
        similariteDense: sortie.variables.cos_ref,
        explicationGold: {
          encodeur: m.encodeur,
          couverture: sortie.explication.couverture,
          couverts: sortie.explication.couverts.map(({ reference: r, etudiant, sim }) => ({
            reference: r,
            etudiant,
            similarite: sim,
          })),
          manquants: sortie.explication.manquants,
          nonRetrouves: sortie.explication.nonRetrouves,
          occlusion: sortie.occlusion,
          base: sortie.base,
          contributions: sortie.contributions.map(({ nom, points }) => ({
            nom: LIBELLES_VARIABLES[nom] ?? nom,
            points,
          })),
        },
      };
    } catch (erreur) {
      console.error("Gold : repli sur Silver :", (erreur as Error).message);
    }
  }
  return { ...(await noterSilver(reference, reponse)), repli: true, modeDemande: "gold" };
}
