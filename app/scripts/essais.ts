import assert from "node:assert/strict";
import { createServer } from "node:http";
import { DIAPOSITIVES, REFERENCES } from "../src/lib/corpus";

// Essais automatiques de la partie Silver qui dépend du LLM. Ollama n'est pas nécessaire :
// un faux serveur local imite son API. Usage : npm run essais

type Comportement = { reponse: string; juge: number };
const comportement: Comportement = { reponse: "", juge: 5 };

const serveur = createServer((requete, reponse) => {
  if (requete.url === "/api/tags") {
    reponse.end(JSON.stringify({ models: [] }));
    return;
  }
  let corps = "";
  requete.on("data", (morceau) => (corps += morceau));
  requete.on("end", () => {
    const { prompt } = JSON.parse(corps) as { prompt: string };
    let sortie = comportement.reponse;
    if (prompt.includes("Tu écris une question à choix multiple")) {
      const titre = /Extrait \(([^)]*)\)/.exec(prompt)![1];
      sortie = JSON.stringify({
        question: "Quel terme du cours désigne la notion présentée dans cet extrait ?",
        reponse: titre,
        distracteurs: ["Un mot inventé", "Zéro", "Aucune réponse"],
      });
    } else if (prompt.includes("Tu es un correcteur")) {
      sortie = JSON.stringify({ score: comportement.juge, raison: "essai" });
    }
    reponse.end(JSON.stringify({ response: sortie }));
  });
});

let reussis = 0;
async function essai(nom: string, corps: () => void | Promise<void>) {
  try {
    await corps();
    reussis += 1;
    console.log(`  ok  ${nom}`);
  } catch (erreur) {
    console.error(`  ÉCHEC  ${nom}\n${(erreur as Error).message}`);
    process.exitCode = 1;
  }
}

async function main() {
  await new Promise<void>((ok) => serveur.listen(11555, ok));
  process.env.OLLAMA_URL = "http://localhost:11555";
  delete process.env.OLLAMA_MODEL;

  const llm = await import("../src/lib/nlp/llm");
  const quizSilver = await import("../src/lib/nlp/quizSilver");
  const qrSilver = await import("../src/lib/nlp/qrSilver");
  const notationSilver = await import("../src/lib/nlp/notationSilver");
  const qr = await import("../src/lib/nlp/qr");
  const detection = await import("../src/lib/nlp/langue");
  const traductions = await import("../src/lib/traductions");
  const diapo = DIAPOSITIVES.find((d) => d.id === "Ch2-1")!;
  const voisines = [diapo, DIAPOSITIVES.find((d) => d.id === "Ch2-2")!];

  const ARABE = /[ء-ي]/;
  const sansLatin = (texte: string) => texte.replace(/[A-Za-z0-9\-@()]+/g, "");
  console.log("Langue de la question détectée");
  await essai("français, arabe et tunisien reconnus", () => {
    assert.equal(detection.detecterLangue("Qu'est-ce que le TF-IDF ?"), "fr");
    assert.equal(detection.detecterLangue("ما هي الهلوسة ؟"), "ar");
    assert.equal(detection.detecterLangue("ما هو التقطيع؟"), "ar");
    assert.equal(detection.detecterLangue("شنوة هي الهلوسة ؟"), "tn");
    assert.equal(detection.detecterLangue("علاش نستعملو TF-IDF ؟"), "tn");
    assert.equal(detection.detecterLangue("ما فهمتش شنوة معناها الـ BERT"), "tn");
    assert.equal(detection.detecterLangue("chnowa ma3neha l'arabizi ?"), "tn");
  });

  console.log("Réponse dans la langue de la question (sans LLM)");
  await essai("traductions complètes et alignées sur le cours", () =>
    assert.deepEqual(traductions.verifierTraductions(DIAPOSITIVES), []));
  await essai("Bronze, français : réponse inchangée en français", () => {
    const r = qr.repondre("Qu'est-ce que le TF-IDF ?");
    assert.equal(r.langue, "fr");
    assert.equal(r.langueReponse, "fr");
    assert.match(r.reponse, /pondère un mot/);
    assert.ok(!ARABE.test(r.reponse));
  });
  await essai("Bronze, arabe : réponse et source en arabe", () => {
    const r = qr.repondre("ما هي الهلوسة ؟");
    assert.equal(r.langue, "ar");
    assert.equal(r.langueReponse, "ar");
    assert.equal(r.abstention, false);
    assert.ok(ARABE.test(r.reponse) && sansLatin(r.reponse).length > 20);
    assert.ok(ARABE.test(r.sources[0].titre) && ARABE.test(r.sources[0].extrait));
    assert.equal(r.sources[0].id, "Ch11-1");
  });
  await essai("Bronze, tunisien : réponse en tunisien (pas la version arabe standard)", () => {
    const r = qr.repondre("شنوة هي الهلوسة ؟");
    assert.equal(r.langue, "tn");
    assert.equal(r.langueReponse, "tn");
    assert.ok(ARABE.test(r.reponse));
    const tn = traductions.traductionDe(DIAPOSITIVES.find((d) => d.id === "Ch11-1")!, "tn")!;
    assert.ok(tn.phrases.some((phrase) => r.reponse.includes(phrase)));
    assert.ok(r.sources.every((s) => s.id !== "Ch11-1" || ARABE.test(s.titre)));
  });
  await essai("Silver sans LLM : mêmes langues que la question", async () => {
    for (const [question, langue] of [
      ["Qu'est-ce que le TF-IDF ?", "fr"],
      ["ما هي الهلوسة ؟", "ar"],
      ["شنوة هي الهلوسة ؟", "tn"],
    ] as const) {
      const r = await qrSilver.repondreSilver(question);
      assert.equal(r.langue, langue, question);
      assert.equal(r.langueReponse, langue, question);
      assert.equal(r.llm, false);
      assert.equal(ARABE.test(sansLatin(r.reponse)), langue !== "fr", question);
    }
  });
  await essai("diapositive sans traduction : on retombe sur le français", () => {
    const sansTraduction = { ...diapo, id: "Ch99-1" };
    const r = traductions.texteDesPhrases(sansTraduction, [0], "tn");
    assert.equal(r.langueReponse, "fr");
    assert.equal(r.texte, "La tokenisation découpe un texte en unités appelées tokens.");
    assert.equal(traductions.titreDans(sansTraduction, "ar"), diapo.titre);
  });
  await essai("abstention dans la langue de la question", () => {
    assert.equal(qr.repondre("كم عدد سكان تونس ؟").reponse, qr.ABSTENTIONS.ar);
    assert.equal(qr.repondre("قداش عندها سكان تونس ؟").reponse, qr.ABSTENTIONS.tn);
  });

  console.log("LLM désactivé par défaut");
  await essai("sans OLLAMA_MODEL, aucun appel", async () => {
    assert.equal(await llm.llmDisponible(), false);
    assert.equal(await llm.generer("bonjour"), null);
    const quiz = await quizSilver.genererQuizSilver("Ch2", 3, 1);
    assert.equal(quiz.parLLM, 0);
    assert.equal(quiz.questions.length, 3);
    assert.ok(quiz.questions.every((q) => q.origine === "regles"));
  });

  console.log("Filtres du quiz");
  const bon = { question: "Quel terme du cours désigne cette notion ?", reponse: "Tokenisation", distracteurs: ["Lemme", "Corpus", "Kappa"] };
  await essai("question valide acceptée", () => assert.ok(quizSilver.validerQuestion(bon, diapo)));
  await essai("réponse absente de la diapositive refusée", () =>
    assert.equal(quizSilver.validerQuestion({ ...bon, reponse: "Photosynthèse" }, diapo), null));
  await essai("réponse dans la question (fuite) refusée", () =>
    assert.equal(quizSilver.validerQuestion({ ...bon, question: "Que fait la tokenisation dans un texte ?" }, diapo), null));
  await essai("distracteurs en double refusés", () =>
    assert.equal(quizSilver.validerQuestion({ ...bon, distracteurs: ["Lemme", "lemme", "Kappa"] }, diapo), null));
  await essai("distracteur égal à la réponse refusé", () =>
    assert.equal(quizSilver.validerQuestion({ ...bon, distracteurs: ["Tokenisation", "Corpus", "Kappa"] }, diapo), null));
  await essai("moins de 3 distracteurs refusé", () =>
    assert.equal(quizSilver.validerQuestion({ ...bon, distracteurs: ["Lemme", "Corpus"] }, diapo), null));

  console.log("Sortie du LLM vérifiée");
  await essai("réponse citée et fidèle acceptée", () => {
    const sortie = qrSilver.verifierSortieLLM("La tokenisation découpe un texte en unités appelées tokens [1].", voisines);
    assert.equal(sortie?.type, "reponse");
    if (sortie?.type === "reponse") assert.deepEqual(sortie.citees, [1]);
  });
  await essai("citation inexistante refusée", () =>
    assert.equal(qrSilver.verifierSortieLLM("La tokenisation découpe un texte en tokens [7].", voisines), null));
  await essai("réponse sans citation refusée", () =>
    assert.equal(qrSilver.verifierSortieLLM("La tokenisation découpe un texte en unités appelées tokens.", voisines), null));
  await essai("réponse qui sort des extraits refusée", () =>
    assert.equal(qrSilver.verifierSortieLLM("La tokenisation utilise un réseau récurrent, l'attention, LoRA et un transformer [1].", voisines), null));
  await essai("ABSTENTION reconnue", () =>
    assert.equal(qrSilver.verifierSortieLLM("ABSTENTION", voisines)?.type, "abstention"));
  await essai("réponse du LLM en tunisien acceptée pour une question en tunisien", () => {
    const sortie = qrSilver.verifierSortieLLM(
      "التقطيع (tokenisation) يقسّم النص لوحدات اسمها توكنات، والتوكن ممكن يكون كلمة ولا جزء من كلمة [1].",
      voisines,
      "tn",
    );
    assert.equal(sortie?.type, "reponse");
  });
  await essai("réponse du LLM en français refusée pour une question en arabe", () =>
    assert.equal(
      qrSilver.verifierSortieLLM("La tokenisation découpe un texte en unités appelées tokens [1].", voisines, "ar"),
      null,
    ));
  await essai("réponse en arabe qui sort des extraits refusée", () =>
    assert.equal(
      qrSilver.verifierSortieLLM("تستعمل الـ tokenisation شبكة متكررة و LoRA و attention و transformer [1].", voisines, "ar"),
      null,
    ));
  await essai("la consigne demande la bonne langue et donne la traduction des extraits", () => {
    const tn = qrSilver.construireConsigne("شنوة هو التقطيع ؟", "tn", voisines);
    assert.match(tn, /dialecte tunisien/);
    assert.match(tn, /Traduction de référence/);
    assert.ok(tn.includes(traductions.traductionDe(diapo, "tn")!.phrases[0]));
    const fr = qrSilver.construireConsigne("Qu'est-ce que la tokenisation ?", "fr", voisines);
    assert.match(fr, /Langue de la réponse : français/);
    assert.ok(!fr.includes("Traduction de référence"));
  });
  await essai("retour de notation hors sujet refusé", () => {
    const ref = REFERENCES.find((r) => r.id === "ref-tokenisation")!;
    assert.equal(notationSilver.retourFidele("Pense aussi au LoRA et à l'attention.", ref, "Ça découpe le texte."), false);
    assert.equal(notationSilver.retourFidele("Ajoute que les tokens sont des unités du texte.", ref, "Ça découpe le texte."), true);
  });

  process.env.OLLAMA_MODEL = "faux-modele";
  llm.reinitialiserLLM();

  console.log("Bout en bout avec le faux serveur Ollama");
  await essai("Q/R : réponse du LLM, sources citées", async () => {
    comportement.reponse = "La tokenisation découpe un texte en unités appelées tokens [1].";
    const r = await qrSilver.repondreSilver("Qu'est-ce que la tokenisation ?");
    assert.equal(r.mode, "silver");
    assert.equal(r.llm, true);
    assert.equal(r.abstention, false);
    assert.equal(r.sources.length, 1);
    assert.equal(r.sources[0].id, "Ch2-1");
  });
  await essai("Q/R : question en tunisien, réponse du LLM en tunisien", async () => {
    comportement.reponse = "التقطيع (tokenisation) يقسّم النص لوحدات اسمها توكنات، والتوكن ممكن يكون كلمة ولا جزء من كلمة [1].";
    const r = await qrSilver.repondreSilver("شنوة هو التقطيع tokenisation ؟");
    assert.equal(r.langue, "tn");
    assert.equal(r.llm, true);
    assert.equal(r.langueReponse, "tn");
    assert.ok(/[ء-ي]/.test(r.reponse));
    assert.ok(/[ء-ي]/.test(r.sources[0].titre));
  });
  await essai("Q/R : question en arabe, le LLM répond en français, on retombe sur la traduction du cours", async () => {
    comportement.reponse = "La tokenisation découpe un texte en unités appelées tokens [1].";
    const r = await qrSilver.repondreSilver("ما هو التقطيع tokenisation ؟");
    assert.equal(r.langue, "ar");
    assert.equal(r.llm, false);
    assert.equal(r.langueReponse, "ar");
    assert.ok(/[ء-ي]/.test(r.reponse));
  });
  await essai("Q/R : le LLM invente, on retombe sur l'extraction", async () => {
    comportement.reponse = "La tokenisation repose sur un réseau récurrent, l'attention et LoRA [1].";
    const r = await qrSilver.repondreSilver("Qu'est-ce que la tokenisation ?");
    assert.equal(r.llm, false);
    assert.equal(r.abstention, false);
    assert.match(r.reponse, /tokens/);
  });
  await essai("Q/R : question hors cours, abstention sans appel au LLM", async () => {
    comportement.reponse = "Paris [1].";
    const r = await qrSilver.repondreSilver("Quelle est la capitale de la France ?");
    assert.equal(r.abstention, true);
    assert.equal(r.llm, false);
  });
  await essai("Quiz : questions du LLM acceptées par le juge", async () => {
    comportement.juge = 5;
    const quiz = await quizSilver.genererQuizSilver("Ch2", 3, 42);
    assert.equal(quiz.parLLM, 3);
    assert.ok(quiz.questions.every((q) => q.origine === "llm" && q.choix.includes(q.reponse) && q.choix.length === 4));
  });
  await essai("Quiz : le juge refuse, repli sur les règles", async () => {
    comportement.juge = 2;
    const quiz = await quizSilver.genererQuizSilver("Ch2", 3, 42);
    assert.equal(quiz.parLLM, 0);
    assert.ok(quiz.ecartees > 0);
    assert.equal(quiz.questions.length, 3);
    assert.ok(quiz.questions.every((q) => q.origine === "regles"));
  });

  serveur.close();
  console.log(`\n${reussis} essais réussis${process.exitCode ? ", des échecs ci-dessus." : "."}`);
}

main();
