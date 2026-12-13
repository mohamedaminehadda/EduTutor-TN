import { createClient } from "@supabase/supabase-js";
import { type Retour } from "./etudeCommun";
import type { Langue } from "./types";

// Platinum : mini-étude d'utilité avec de vrais étudiants.
// Anonyme : un identifiant aléatoire créé dans le navigateur, jamais relié à une personne.
// Deux sortes de retours : un pouce sur une réponse, et un questionnaire final (SUS + utilité).

const TABLE = "retours_etude";
const url = process.env.SUPABASE_URL;
const cle = process.env.SUPABASE_SERVICE_ROLE_KEY;
const client = url && cle ? createClient(url, cle, { auth: { persistSession: false } }) : null;

const espaceGlobal = globalThis as typeof globalThis & { retoursEnMemoire?: (Retour & { le: string })[] };
const memoire = (espaceGlobal.retoursEnMemoire ??= []);

export async function enregistrerRetour(retour: Retour): Promise<boolean> {
  if (!client) {
    memoire.push({ ...retour, le: new Date().toISOString() });
    return true;
  }
  const { participant, type, langue, ...donnees } = retour;
  const { error } = await client.from(TABLE).insert({ participant, type, langue, donnees });
  if (error) console.error("Supabase : écriture du retour impossible :", error.message);
  return !error;
}

export async function lireRetours(): Promise<(Retour & { le: string })[]> {
  if (!client) return [...memoire];
  const { data, error } = await client
    .from(TABLE)
    .select("cree_le, participant, type, langue, donnees")
    .order("id", { ascending: true })
    .limit(20000);
  if (error) throw new Error(error.message);
  return (data as { cree_le: string; participant: string; type: string; langue: Langue; donnees: object }[]).map(
    (ligne) => ({ ...ligne.donnees, type: ligne.type, participant: ligne.participant, langue: ligne.langue, le: ligne.cree_le }) as Retour & { le: string },
  );
}

