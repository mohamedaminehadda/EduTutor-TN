import { generer, llmDisponible, modeleLLM } from "../src/lib/nlp/llm";
import { repondrePlatinum } from "../src/lib/nlp/qrPlatinum";

// Vérifie de bout en bout la chaîne Platinum avec le VRAI LLM et le VRAI web : LLM joignable, modèle présent,
// puis une question hors cours et une question du cours. Usage : npm run verifier:llm

async function main() {
  const modele = modeleLLM();
  if (!modele) {
    console.log("Aucun LLM configuré. Dans .env.local : OLLAMA_MODEL=qwen2.5:3b (après « ollama pull qwen2.5:3b »),");
    console.log("ou LLM_API_URL + LLM_API_MODEL (serveur compatible OpenAI). Voir README, section Platinum.");
    process.exitCode = 1;
    return;
  }
  console.log(`Modèle demandé : ${modele}`);
  if (!(await llmDisponible())) {
    console.log("LLM injoignable. Lance Ollama (ouvrir l'application Ollama, ou « ollama serve »), puis réessaie.");
    process.exitCode = 1;
    return;
  }
  const salut = await generer("Réponds uniquement par le mot : prêt", { delaiMs: 120_000 });
  if (!salut) {
    console.log(`Le serveur répond mais le modèle « ${modele} » ne génère rien : vérifie « ollama list » et « ollama pull ${modele} ».`);
    process.exitCode = 1;
    return;
  }
  console.log(`LLM opérationnel (réponse au test : « ${salut.slice(0, 40)} »)\n`);

  for (const question of ["Qui a inventé le World Wide Web ?", "Qu'est-ce que le TF-IDF ?", "شنوة هي عاصمة تونس ؟"]) {
    const debut = Date.now();
    const r = await repondrePlatinum(question);
    console.log(`# ${question}  (${((Date.now() - debut) / 1000).toFixed(1)} s)`);
    console.log(`  langue=${r.langue} · LLM=${r.llm ? "oui" : "non (extraction)"} · web=${r.web ? "oui" : "non"} · abstention=${r.abstention}`);
    console.log(`  requête web : ${r.etatWeb?.requete ?? "-"} · moteurs : ${r.etatWeb?.moteurs.join(", ") || "aucun"}`);
    console.log(`  ${r.reponse}`);
    for (const s of r.sources) console.log(`  source : ${s.origine === "web" ? s.url : `${s.chapitre} ${s.titre}`}`);
    console.log("");
  }
}

main();
