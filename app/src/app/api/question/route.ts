import { NextResponse } from "next/server";
import { repondre } from "@/lib/nlp/qr";
import { repondrePlatinum } from "@/lib/nlp/qrPlatinum";
import { repondreSilver } from "@/lib/nlp/qrSilver";
import { enregistrer } from "@/lib/stockage";

const LONGUEUR_MAX = 500;

export async function POST(requete: Request) {
  const corps = await requete.json().catch(() => null);
  const question = typeof corps?.question === "string" ? corps.question.trim() : "";
  if (!question || question.length > LONGUEUR_MAX) {
    return NextResponse.json({ erreur: "Écris une question de 500 caractères au maximum." }, { status: 400 });
  }

  // Platinum (cours + web + LLM) par défaut ; Bronze ou Silver si l'étudiant le demande.
  // Silver retombe sur Bronze si l'encodeur est indisponible.
  const mode = corps?.mode;
  const { meilleure, ...reponse } =
    mode === "bronze" ? repondre(question) : mode === "silver" ? await repondreSilver(question) : await repondrePlatinum(question);
  await enregistrer([
    {
      type: "question",
      chapitre: meilleure?.chapitre ?? null,
      notion: meilleure?.titre ?? null,
      reussi: !reponse.abstention,
      langue: reponse.langue,
    },
  ]);
  return NextResponse.json(reponse);
}
