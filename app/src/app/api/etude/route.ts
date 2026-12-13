import { NextResponse } from "next/server";
import { enregistrerRetour } from "@/lib/etude";
import { validerRetour } from "@/lib/etudeCommun";

// Reçoit un retour anonyme de la mini-étude d'utilité (pouce sur une réponse ou questionnaire final).
export async function POST(requete: Request) {
  const corps = await requete.json().catch(() => null);
  const retour = validerRetour(corps);
  if (!retour) return NextResponse.json({ erreur: "Retour invalide." }, { status: 400 });
  const ok = await enregistrerRetour(retour);
  return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ erreur: "Enregistrement impossible." }, { status: 503 });
}
