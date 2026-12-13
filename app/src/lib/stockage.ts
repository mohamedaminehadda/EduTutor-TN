import { createClient } from "@supabase/supabase-js";
import type { Langue } from "./types";

// Journal d'activité anonyme : Supabase si configuré, sinon mémoire du serveur.

export type Evenement = {
  type: "question" | "quiz" | "notation";
  chapitre: string | null;
  notion: string | null;
  reussi: boolean;
  langue: Langue;
};

export type LigneNotion = { notion: string; tentatives: number; reussites: number };

export type Statistiques = {
  questions: number;
  abstentions: number;
  quiz: LigneNotion;
  notations: LigneNotion;
  moinsComprises: LigneNotion[];
  plusDemandees: { notion: string; total: number }[];
  parLangue: Record<Langue, number>;
};

const TABLE = "evenements";
const LIMITE_LECTURE = 5000;
const LIGNES_AFFICHEES = 8;

const url = process.env.SUPABASE_URL;
const cle = process.env.SUPABASE_SERVICE_ROLE_KEY;
const client = url && cle ? createClient(url, cle, { auth: { persistSession: false } }) : null;

export const supabaseActif = client !== null;

const espaceGlobal = globalThis as typeof globalThis & { evenementsEnMemoire?: Evenement[] };
const memoire = (espaceGlobal.evenementsEnMemoire ??= []);

// Une panne du journal ne doit jamais bloquer l'étudiant.
export async function enregistrer(evenements: Evenement[]): Promise<void> {
  if (!client) {
    memoire.push(...evenements);
    return;
  }
  const { error } = await client.from(TABLE).insert(evenements);
  if (error) console.error("Supabase : écriture impossible :", error.message);
}

function compter(evenements: Evenement[]): LigneNotion {
  return {
    notion: "",
    tentatives: evenements.length,
    reussites: evenements.filter((e) => e.reussi).length,
  };
}

function calculer(evenements: Evenement[]): Statistiques {
  const questions = evenements.filter((e) => e.type === "question");
  const quiz = evenements.filter((e) => e.type === "quiz");
  const notations = evenements.filter((e) => e.type === "notation");

  const parNotion = new Map<string, LigneNotion>();
  for (const { notion, reussi } of [...quiz, ...notations]) {
    if (!notion) continue;
    const ligne = parNotion.get(notion) ?? { notion, tentatives: 0, reussites: 0 };
    ligne.tentatives += 1;
    ligne.reussites += reussi ? 1 : 0;
    parNotion.set(notion, ligne);
  }

  const demandes = new Map<string, number>();
  for (const { notion } of questions) {
    if (notion) demandes.set(notion, (demandes.get(notion) ?? 0) + 1);
  }

  const parLangue: Record<Langue, number> = { fr: 0, ar: 0, tn: 0 };
  for (const { langue } of questions) parLangue[langue] += 1;

  return {
    questions: questions.length,
    abstentions: questions.filter((e) => !e.reussi).length,
    quiz: compter(quiz),
    notations: compter(notations),
    moinsComprises: [...parNotion.values()]
      .sort((a, b) => a.reussites / a.tentatives - b.reussites / b.tentatives)
      .slice(0, LIGNES_AFFICHEES),
    plusDemandees: [...demandes]
      .map(([notion, total]) => ({ notion, total }))
      .sort((a, b) => b.total - a.total)
      .slice(0, LIGNES_AFFICHEES),
    parLangue,
  };
}

export async function lireStatistiques(): Promise<Statistiques> {
  if (!client) return calculer(memoire);
  const { data, error } = await client
    .from(TABLE)
    .select("type, chapitre, notion, reussi, langue")
    .order("id", { ascending: false })
    .limit(LIMITE_LECTURE);
  if (error) throw new Error(error.message);
  return calculer(data as Evenement[]);
}
