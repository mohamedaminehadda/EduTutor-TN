import { INDEX, type Reference } from "../corpus";
import type { ResultatNotation } from "../types";
import { detecterLangue } from "./langue";
import { analyser } from "./texte";

// Ch4-Ch5 : note = similarité TF-IDF avec la référence + couverture des mots-clés.
// Seuils provisoires : à calibrer sur les notes réelles de l'enseignant.

const SEUILS_NOTE = [0.15, 0.3, 0.45, 0.6, 0.75];
const TERMES_MINIMUM = 2;

function vecteurTfIdf(termes: string[]): Map<string, number> {
  const vecteur = new Map<string, number>();
  for (const terme of termes) vecteur.set(terme, (vecteur.get(terme) ?? 0) + INDEX.idf(terme));
  return vecteur;
}

function norme(vecteur: Map<string, number>): number {
  return Math.sqrt([...vecteur.values()].reduce((total, valeur) => total + valeur ** 2, 0));
}

function cosinus(a: Map<string, number>, b: Map<string, number>): number {
  const produit = [...a].reduce((total, [terme, valeur]) => total + valeur * (b.get(terme) ?? 0), 0);
  return produit === 0 ? 0 : produit / (norme(a) * norme(b));
}

function motCleTrouve(motCle: string, termes: Set<string>): boolean {
  return motCle.split("|").some((variante) => analyser(variante).every((t) => termes.has(t)));
}

function retourPour(note: number): string {
  if (note >= 4) return "Très bonne réponse : les notions essentielles sont présentes.";
  if (note === 3) return "Réponse correcte, mais incomplète : ajoute les notions manquantes.";
  if (note >= 1) return "Réponse insuffisante : revois la diapositive et les notions manquantes.";
  return "Réponse hors sujet ou trop courte.";
}

export function noter(reference: Reference, reponse: string): ResultatNotation {
  const termes = analyser(reponse);
  const ensemble = new Set(termes);
  const libelle = (motCle: string) => motCle.split("|")[0];
  const presentes = reference.motsCles.filter((motCle) => motCleTrouve(motCle, ensemble));
  const manquantes = reference.motsCles.filter((motCle) => !presentes.includes(motCle));

  const similarite = cosinus(vecteurTfIdf(termes), vecteurTfIdf(analyser(reference.reference)));
  const couverture = presentes.length / reference.motsCles.length;
  const score = (similarite + couverture) / 2;
  const note = termes.length < TERMES_MINIMUM ? 0 : SEUILS_NOTE.filter((s) => score >= s).length;

  return {
    langue: detecterLangue(reponse),
    note,
    sur: SEUILS_NOTE.length,
    similarite,
    couverture,
    presentes: presentes.map(libelle),
    manquantes: manquantes.map(libelle),
    retour: retourPour(note),
    reference: reference.reference,
  };
}
