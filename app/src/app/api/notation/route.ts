import { NextResponse } from "next/server";
import { REFERENCES } from "@/lib/corpus";
import { noter } from "@/lib/nlp/notation";
import { noterSilver } from "@/lib/nlp/notationSilver";
import { noterGoldReference } from "@/lib/nlp/notationGold";
import type { Mode } from "@/lib/types";
import { enregistrer } from "@/lib/stockage";

const LONGUEUR_MAX = 2000;
// Réussite = 60 % de la note maximale (3/5 pour Bronze et Silver, 12/20 pour Gold).
const PART_DE_REUSSITE = 0.6;

export async function POST(requete: Request) {
  const corps = await requete.json().catch(() => null);
  const reference = REFERENCES.find(({ id }) => id === corps?.id);
  const reponse = typeof corps?.reponse === "string" ? corps.reponse.trim() : "";
  if (!reference || !reponse || reponse.length > LONGUEUR_MAX) {
    return NextResponse.json({ erreur: "Choisis une question et écris une réponse de 2000 caractères au maximum." }, { status: 400 });
  }

  // Gold par défaut (version finale) ; Silver ou Bronze à la demande. Chaque version retombe sur la
  // précédente si son modèle est indisponible, et le résultat indique la version réellement utilisée.
  const mode: Mode = corps?.mode === "bronze" || corps?.mode === "silver" ? corps.mode : "gold";
  const resultat =
    mode === "bronze"
      ? { ...noter(reference, reponse), mode: "bronze" as const }
      : mode === "silver"
        ? await noterSilver(reference, reponse)
        : await noterGoldReference(reference, reponse);
  if (resultat.repli && !resultat.modeDemande) resultat.modeDemande = mode;

  await enregistrer([
    {
      type: "notation",
      chapitre: reference.chapitre,
      notion: reference.notion,
      reussi: resultat.note / resultat.sur >= PART_DE_REUSSITE,
      langue: resultat.langue,
    },
  ]);
  return NextResponse.json(resultat);
}
