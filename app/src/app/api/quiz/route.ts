import { NextResponse } from "next/server";
import { CHAPITRES, DIAPOSITIVES } from "@/lib/corpus";
import { genererQuiz } from "@/lib/nlp/quiz";
import { genererQuizSilver } from "@/lib/nlp/quizSilver";
import { enregistrer, type Evenement } from "@/lib/stockage";

const QUESTIONS_MAX = 10;

export async function GET(requete: Request) {
  const { searchParams } = new URL(requete.url);
  const chapitre = searchParams.get("chapitre") ?? "";
  const nombre = Number(searchParams.get("nombre") ?? 5);
  if (!CHAPITRES.some(({ code }) => code === chapitre) || !(nombre >= 1 && nombre <= QUESTIONS_MAX)) {
    return NextResponse.json({ erreur: "Chapitre ou nombre de questions invalide." }, { status: 400 });
  }
  // Silver par défaut : questions du LLM filtrées si Ollama est lancé, sinon quiz par règles.
  if (searchParams.get("mode") === "bronze") {
    return NextResponse.json(genererQuiz(chapitre, nombre, Date.now()));
  }
  const { questions } = await genererQuizSilver(chapitre, nombre, Date.now());
  return NextResponse.json(questions);
}

export async function POST(requete: Request) {
  const corps = await requete.json().catch(() => null);
  const resultats: unknown[] = Array.isArray(corps?.resultats) ? corps.resultats : [];
  const notions = new Set(DIAPOSITIVES.flatMap((d) => d.notions.map((n) => `${d.chapitre}:${n}`)));

  const evenements: Evenement[] = resultats.slice(0, QUESTIONS_MAX).flatMap((resultat) => {
    const { chapitre, notion, reussi } = (resultat ?? {}) as Record<string, unknown>;
    if (typeof reussi !== "boolean" || !notions.has(`${chapitre}:${notion}`)) return [];
    return [{ type: "quiz", chapitre: String(chapitre), notion: String(notion), reussi, langue: "fr" }];
  });

  if (evenements.length === 0) {
    return NextResponse.json({ erreur: "Résultats invalides." }, { status: 400 });
  }
  await enregistrer(evenements);
  return NextResponse.json({ enregistres: evenements.length });
}
