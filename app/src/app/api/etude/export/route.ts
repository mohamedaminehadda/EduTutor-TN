import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { lireRetours } from "@/lib/etude";
import { csvQuestionnaires } from "@/lib/etudeCommun";

export const dynamic = "force-dynamic";

function codeValide(fourni: string | null): boolean {
  const attendu = process.env.ENSEIGNANT_CODE;
  if (!attendu || !fourni) return false;
  const a = Buffer.from(fourni);
  const b = Buffer.from(attendu);
  return a.length === b.length && timingSafeEqual(a, b);
}

// Export des retours de l'étude (enseignant). Fermé tant que ENSEIGNANT_CODE n'est pas défini.
// Usage : curl.exe -H "x-code-enseignant: LE_CODE" http://localhost:3000/api/etude/export?format=csv
export async function GET(requete: Request) {
  if (!codeValide(requete.headers.get("x-code-enseignant"))) {
    return NextResponse.json({ erreur: "Accès refusé : définir ENSEIGNANT_CODE et l'envoyer dans x-code-enseignant." }, { status: 403 });
  }
  const retours = await lireRetours();
  if (new URL(requete.url).searchParams.get("format") === "csv") {
    return new NextResponse(csvQuestionnaires(retours), {
      headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="questionnaires.csv"' },
    });
  }
  return NextResponse.json({ retours });
}
