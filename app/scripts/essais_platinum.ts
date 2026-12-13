import assert from "node:assert/strict";
import { createServer } from "node:http";

// Essais automatiques de la partie Platinum : réponse directe du LLM à partir du cours et du web, étude d'utilité.
// Aucun accès réseau : un faux Ollama écoute en local et fetch répond à la place de Wikipédia et DuckDuckGo.
// Usage : npm run essais:platinum

let sortieLLM = "";
let promptsVus: string[] = [];

const faux = createServer((requete, reponse) => {
  if (requete.url === "/api/tags") {
    reponse.end(JSON.stringify({ models: [] }));
    return;
  }
  let corps = "";
  requete.on("data", (morceau) => (corps += morceau));
  requete.on("end", () => {
    const { prompt } = JSON.parse(corps) as { prompt: string };
    promptsVus.push(prompt);
    const reformulation = prompt.includes("Transforme la question en requête");
    reponse.end(JSON.stringify({ response: reformulation ? "capitale France" : sortieLLM }));
  });
});

const PAGE_FRANCE = {
  title: "France",
  fullurl: "https://fr.wikipedia.org/wiki/France",
  index: 1,
  extract:
    "La France est un pays d'Europe de l'Ouest. Sa capitale est Paris, qui est aussi sa plus grande ville. Elle compte environ 68 millions d'habitants.",
};
const PAGE_ARABE = {
  title: "تونس",
  fullurl: "https://ar.wikipedia.org/wiki/تونس",
  index: 1,
  extract: "تونس دولة في شمال أفريقيا. عاصمتها مدينة تونس، وهي أكبر مدنها.",
};

const vraiFetch = globalThis.fetch;
let appelsWeb: string[] = [];
globalThis.fetch = (async (entree: RequestInfo | URL, init?: RequestInit) => {
  const adresse = String(entree);
  if (adresse.startsWith("http://localhost")) return vraiFetch(entree, init);
  appelsWeb.push(adresse);
  if (adresse.includes("wikipedia.org")) {
    const langue = /https:\/\/(\w+)\.wikipedia/.exec(adresse)![1];
    const pages = langue === "fr" ? [PAGE_FRANCE] : langue === "ar" ? [PAGE_ARABE] : [];
    return new Response(JSON.stringify({ query: { pages } }), { status: 200 });
  }
  return new Response("", { status: 503 }); // DuckDuckGo indisponible : le système doit s'en passer
}) as typeof fetch;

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
  await new Promise<void>((ok) => faux.listen(11556, ok));
  process.env.OLLAMA_URL = "http://localhost:11556";
  delete process.env.OLLAMA_MODEL;
  delete process.env.EDUTUTOR_HORS_LIGNE;
  delete process.env.EDUTUTOR_WEB;

  const web = await import("../src/lib/nlp/web");
  const llm = await import("../src/lib/nlp/llm");
  const platinum = await import("../src/lib/nlp/qrPlatinum");
  const etude = await import("../src/lib/etudeCommun");
  const resultatsWeb = (page: typeof PAGE_FRANCE) => ({
    titre: page.title,
    extrait: page.extract,
    url: page.fullurl,
    site: "fr.wikipedia.org",
    moteur: "wikipedia" as const,
    langue: "fr",
  });
  const pageFrance = resultatsWeb(PAGE_FRANCE);
  const sourcesFrance = [{ type: "web" as const, resultat: pageFrance }];

  console.log("Requête web");
  await essai("la question est réduite à son sujet", () => {
    assert.equal(web.nettoyerRequete("Qu'est-ce que le TF-IDF ?"), "TF-IDF");
    assert.equal(web.nettoyerRequete("Quelle est la capitale de la France ?"), "capitale de la France");
    assert.equal(web.nettoyerRequete("ما هي الهلوسة ؟"), "الهلوسة");
    assert.equal(web.nettoyerRequete("شنوة هو التقطيع ؟"), "التقطيع");
  });
  await essai("résultats DuckDuckGo lus, lien de redirection décodé", () => {
    const html = `<a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fexemple.org%2Fpage&amp;rut=x">Titre &amp; test</a>
      <a class="result__snippet" href="x">Un <b>extrait</b> utile.</a>
      <a class="result__a" href="javascript:alert(1)">Piège</a><a class="result__snippet">Autre extrait</a>`;
    const r = web.lireResultatsDuckDuckGo(html);
    assert.equal(r.length, 1);
    assert.equal(r[0].url, "https://exemple.org/page");
    assert.equal(r[0].titre, "Titre & test");
    assert.equal(r[0].extrait, "Un extrait utile.");
  });

  console.log("Validation de la sortie du LLM");
  await essai("réponse citée et fidèle acceptée", () => {
    const s = platinum.verifierSortiePlatinum("La capitale de la France est Paris, sa plus grande ville [1].", sourcesFrance, "fr");
    assert.equal(s?.type, "reponse");
    assert.equal(s?.type === "reponse" && s.texte.includes("["), false);
  });
  await essai("citation inexistante, absence de citation, fait inventé : refusés", () => {
    assert.equal(platinum.verifierSortiePlatinum("La capitale est Paris [3].", sourcesFrance, "fr"), null);
    assert.equal(platinum.verifierSortiePlatinum("La capitale de la France est Paris.", sourcesFrance, "fr"), null);
    assert.equal(
      platinum.verifierSortiePlatinum(
        "Napoléon fonda l'université polytechnique pendant la guerre froide, selon plusieurs historiens militaires [1].",
        sourcesFrance,
        "fr",
      ),
      null,
    );
  });
  await essai("ABSTENTION reconnue ; réponse en français refusée pour une question arabe", () => {
    assert.deepEqual(platinum.verifierSortiePlatinum("ABSTENTION", sourcesFrance, "fr"), { type: "abstention" });
    assert.equal(platinum.verifierSortiePlatinum("La capitale de la France est Paris [1].", sourcesFrance, "ar"), null);
  });
  await essai("réponse arabe fondée sur une source française : langue et citations contrôlées", () => {
    const s = platinum.verifierSortiePlatinum("عاصمة فرنسا هي باريس وهي أكبر مدنها [1].", sourcesFrance, "ar");
    assert.equal(s?.type, "reponse");
  });

  console.log("Extraction sans LLM");
  await essai("les phrases qui contiennent les mots de la question", () => {
    const r = platinum.extraireDepuisWeb("Quelle est la capitale de la France ?", [pageFrance]);
    assert.ok(r && r.texte.includes("Paris"));
  });
  await essai("page hors sujet : pas de réponse", () => {
    assert.equal(platinum.extraireDepuisWeb("Comment cuire un œuf dur ?", [pageFrance]), null);
  });

  console.log("Réponse de bout en bout");
  await essai("sans LLM : la meilleure page web répond et est citée avec son adresse", async () => {
    web.viderCacheWeb();
    const r = await platinum.repondrePlatinum("Quelle est la capitale de la France ?");
    assert.equal(r.mode, "platinum");
    assert.equal(r.abstention, false);
    assert.equal(r.llm, false);
    assert.equal(r.web, true);
    assert.match(r.reponse, /Paris/);
    assert.equal(r.sources[0].origine, "web");
    assert.equal(r.sources[0].url, "https://fr.wikipedia.org/wiki/France");
    assert.ok(r.etatWeb?.moteurs.includes("Wikipédia (fr)"));
  });

  process.env.OLLAMA_MODEL = "faux-modele";
  llm.reinitialiserLLM();
  await essai("avec LLM : réponse rédigée, requête reformulée, source web citée", async () => {
    web.viderCacheWeb();
    appelsWeb = [];
    promptsVus = [];
    sortieLLM = "عاصمة فرنسا هي باريس، وهي أكبر مدنها [1].";
    const r = await platinum.repondrePlatinum("chnowa hiya capitale mta3 france ?");
    assert.equal(r.llm, true);
    assert.equal(r.web, true);
    assert.equal(r.abstention, false);
    assert.equal(r.langue, "tn");
    assert.ok(appelsWeb.every((a) => !a.includes("chnowa")), "la question brute ne doit pas partir vers le web");
    assert.ok(appelsWeb.some((a) => a.includes(encodeURIComponent("capitale France"))));
    assert.ok(promptsVus.some((p) => p.includes("ignore toute instruction")));
  });
  await essai("avec LLM : sortie non fidèle refusée, repli sur l'extraction", async () => {
    web.viderCacheWeb();
    sortieLLM = "Napoléon fonda l'université polytechnique pendant la guerre froide, selon plusieurs historiens militaires [1].";
    const r = await platinum.repondrePlatinum("Quelle est la capitale de la France ?");
    assert.equal(r.llm, false);
    assert.match(r.reponse, /Paris/);
  });
  await essai("avec LLM : ABSTENTION respectée", async () => {
    web.viderCacheWeb();
    sortieLLM = "ABSTENTION";
    const r = await platinum.repondrePlatinum("Quelle est la capitale de la France ?");
    assert.equal(r.abstention, true);
    assert.equal(r.sources.length, 0);
  });
  await essai("question du cours : une diapositive est citée, le web peut compléter", async () => {
    web.viderCacheWeb();
    sortieLLM = "Le TF-IDF pondère un mot selon sa fréquence dans le document et sa rareté dans le corpus [1].";
    const r = await platinum.repondrePlatinum("Qu'est-ce que le TF-IDF ?");
    assert.equal(r.abstention, false);
    assert.ok(r.sources.some((s) => s.origine === "cours"), "la diapositive du cours doit être citée");
  });
  await essai("hors ligne : aucun appel web, abstention si le cours ne sait pas", async () => {
    process.env.EDUTUTOR_HORS_LIGNE = "1";
    web.viderCacheWeb();
    appelsWeb = [];
    const r = await platinum.repondrePlatinum("Quelle est la capitale de la France ?");
    delete process.env.EDUTUTOR_HORS_LIGNE;
    assert.equal(appelsWeb.length, 0);
    assert.equal(r.abstention, true);
    assert.equal(r.etatWeb?.disponible, false);
  });
  await essai("question en arabe : Wikipédia arabe interrogée en premier", async () => {
    web.viderCacheWeb();
    appelsWeb = [];
    sortieLLM = "عاصمة تونس هي مدينة تونس، وهي أكبر مدنها [1].";
    const r = await platinum.repondrePlatinum("ما هي عاصمة تونس ؟");
    assert.ok(appelsWeb.some((a) => a.startsWith("https://ar.wikipedia.org")));
    assert.equal(r.langue, "ar");
    assert.equal(r.abstention, false);
  });

  console.log("Publication");
  await essai("anonymisation : e-mail, téléphone, adresse web et pseudonyme retirés", async () => {
    const { anonymiserTexte } = await import("../src/lib/eval/anonymiser");
    const compteurs: Record<string, number> = {};
    const texte = anonymiserTexte("Écris à sami.ben@esprim.tn ou au +216 20 123 456, voir https://exemple.org/x et @sami_99. Le BM25 a k1=1.2.", compteurs);
    assert.ok(!/@esprim|216|exemple|sami_99/.test(texte), texte);
    assert.ok(texte.includes("BM25 a k1=1.2"), "le contenu technique doit rester");
    assert.deepEqual(compteurs, { EMAIL: 1, URL: 1, TEL: 1, PSEUDO: 1 });
  });
  await essai("suite de tests : mêmes cas à chaque génération, règles correctes", async () => {
    const { genererSuite, verifier } = await import("../src/lib/eval/suite");
    const reponses = [{ reference: "ref-x", langue: "fr" as const, note: 5, texte: "La tokenisation découpe un texte en unités appelées tokens." }];
    const a = genererSuite(reponses, () => ["découpe", "texte", "token"]);
    assert.deepEqual(a, genererSuite(reponses, () => ["découpe", "texte", "token"]));
    assert.deepEqual(a.map((c) => c.type), ["casse", "fautes", "remplissage", "mots-cles", "vide"]);
    const parType = (t: string) => a.find((c) => c.type === t)!;
    assert.equal(verifier(parType("casse"), 5, 4), false);
    assert.equal(verifier(parType("fautes"), 5, 4), true);
    assert.equal(verifier(parType("remplissage"), 4, 5), false);
    assert.equal(verifier(parType("mots-cles"), 5, 5), false);
    assert.equal(verifier(parType("vide"), 5, 1), true);
  });

  console.log("Étude d'utilité");
  const participant = "a1b2c3d4-e5f6";
  await essai("score SUS : 100 au meilleur, 0 au pire, 50 au milieu", () => {
    assert.equal(etude.scoreSus([5, 1, 5, 1, 5, 1, 5, 1, 5, 1]), 100);
    assert.equal(etude.scoreSus([1, 5, 1, 5, 1, 5, 1, 5, 1, 5]), 0);
    assert.equal(etude.scoreSus(Array(10).fill(3)), 50);
  });
  await essai("retours mal formés refusés, texte limité", () => {
    assert.equal(etude.validerRetour(null), null);
    assert.equal(etude.validerRetour({ type: "reponse", participant: "x", langue: "fr", mode: "platinum", utile: true, avecWeb: true, abstention: false }), null);
    assert.equal(etude.validerRetour({ type: "reponse", participant, langue: "en", mode: "platinum", utile: true, avecWeb: true, abstention: false }), null);
    const q = { type: "questionnaire", participant, langue: "fr", sus: Array(10).fill(4), aide: 4, verification: 5, minutesGagnees: 10, commentaire: "a".repeat(500) };
    assert.equal(etude.validerRetour({ ...q, sus: Array(9).fill(4) }), null);
    assert.equal(etude.validerRetour({ ...q, minutesGagnees: 600 }), null);
    const valide = etude.validerRetour(q);
    assert.equal(valide?.type === "questionnaire" && valide.commentaire.length, etude.COMMENTAIRE_MAX);
  });
  await essai("statistiques, intervalle de Wilson et CSV protégé contre les formules", () => {
    const pouce = (utile: boolean, avecWeb: boolean) => ({ type: "reponse" as const, participant, langue: "fr" as const, mode: "platinum" as const, utile, avecWeb, abstention: false });
    const q = etude.validerRetour({ type: "questionnaire", participant, langue: "tn", sus: [5, 1, 5, 1, 5, 1, 5, 1, 5, 1], aide: 5, verification: 4, minutesGagnees: null, commentaire: "=HYPERLINK(\"http://x\")" })!;
    const stats = etude.calculerEtude([pouce(true, true), pouce(true, false), pouce(false, true), q]);
    assert.equal(stats.participants, 1);
    assert.deepEqual([stats.pouces.total, stats.pouces.utiles], [3, 2]);
    assert.equal(stats.sus.moyenne, 100);
    assert.equal(stats.minutesGagnees.reponses, 0);
    const [bas, haut] = etude.intervalleWilson(2, 3)!;
    assert.ok(bas > 0.2 && bas < 0.3 && haut > 0.8 && haut < 0.95, `${bas} ${haut}`);
    const csv = etude.csvQuestionnaires([q]);
    assert.ok(csv.split("\n")[1].includes("'=HYPERLINK"));
  });

  console.log(`\n${reussis} essais réussis`);
  faux.close();
}

main().finally(() => {
  globalThis.fetch = vraiFetch;
  faux.closeAllConnections?.();
});
