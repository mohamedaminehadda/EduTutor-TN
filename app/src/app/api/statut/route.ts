import { NextResponse } from "next/server";
import { auditDisponible } from "@/lib/audit";
import { encodeurDisponible } from "@/lib/nlp/embeddings";
import { llmDisponible, modeleLLM } from "@/lib/nlp/llm";
import { webAutorise } from "@/lib/nlp/web";
import { modeleGoldPresent } from "@/lib/nlp/notationGold";
import { chargerModeleNotation } from "@/lib/nlp/notationSilver";

export const dynamic = "force-dynamic";

// État des composants, pour l'interface : chacun retombe sur la version inférieure s'il est absent.
// Gold : on ne charge pas l'encodeur (plus lourd) ici, on vérifie seulement que le correcteur exporté est présent.
export async function GET() {
  const [encodeur, llm] = await Promise.all([encodeurDisponible(), llmDisponible()]);
  return NextResponse.json({
    recherche: encodeur,
    notation: encodeur && chargerModeleNotation() !== null,
    llm,
    modeleLLM: llm ? modeleLLM() : null,
    gold: modeleGoldPresent(),
    audit: auditDisponible(),
    web: webAutorise(),
  });
}
