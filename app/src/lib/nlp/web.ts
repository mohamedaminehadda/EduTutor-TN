import type { Langue } from "../types";
import { tokeniser } from "./texte";

// Platinum, Ch9 : recherche web sans clé ni API payante.
//  - Wikipédia (API publique, fiable, français / arabe / anglais) : toujours essayée.
//  - SearXNG (si SEARXNG_URL est renseigné) : un moteur de métarecherche libre, auto-hébergeable.
//  - DuckDuckGo version HTML : au mieux, il peut refuser les requêtes automatiques ; une panne est ignorée.
// Tout contenu web est une donnée non fiable : il n'est jamais exécuté ni suivi comme une consigne.

export type ResultatWeb = {
  titre: string;
  extrait: string;
  url: string;
  site: string;
  moteur: "wikipedia" | "searxng" | "duckduckgo";
  // Langue de la page (code Wikipédia) quand elle est connue.
  langue?: string;
};

export type RechercheWeb = {
  resultats: ResultatWeb[];
  moteurs: string[];
  requete: string;
};

const DELAI_MS = 6_000;
const EXTRAIT_MAX = 900;
const VALIDITE_CACHE_MS = 10 * 60_000;
const AGENT = "EduTutorTN/1.0 (projet universitaire NLP, ESPRIM)";

export function webAutorise(): boolean {
  if (process.env.EDUTUTOR_HORS_LIGNE === "1") return false;
  return process.env.EDUTUTOR_WEB !== "0";
}

const espaceGlobal = globalThis as typeof globalThis & { cacheWeb?: Map<string, { le: number; valeur: RechercheWeb }> };
const cache = (espaceGlobal.cacheWeb ??= new Map());

// Retire la formule de politesse ou d'interrogation du début de la question pour ne garder que le sujet.
const DEBUTS_QUESTION = [
  /^(?:peux-tu|pouvez-vous|pourrais-tu)\s+(?:m')?(?:expliquer|définir|dire)\s+/i,
  /^(?:qu['’]est[- ]ce\s+(?:que|qu['’])\s*(?:c['’]est\s+)?|c['’]est\s+quoi\s+|quel(?:le)?s?\s+(?:est|sont)\s+|que\s+(?:signifie|veut\s+dire)\s+)/i,
  /^(?:comment|pourquoi|quand|où|qui|combien)\s+/i,
  /^(?:ما\s+(?:هو|هي|هم|معنى|المقصود\s+ب)|ماذا\s+يعني|ما)\s+/,
  /^(?:شنوة|شنية|شنيا|اشنوة|اش|علاش|كيفاش|شكون)\s+(?:هو|هي|معنى)?\s*/,
  /^(?:chnowa|chnoua|chnia|chneya|kifech|kifeh)\s+(?:ma3neha|ma3neh)?\s*/i,
];

export function nettoyerRequete(question: string): string {
  let texte = question.replace(/[?؟!"“”«»]/g, " ").replace(/\s+/g, " ").trim();
  for (const debut of DEBUTS_QUESTION) texte = texte.replace(debut, "");
  texte = texte.replace(/^(?:l['’]|le |la |les |un |une |du |des |de |d['’])/i, "").trim();
  return (texte || question).slice(0, 120);
}

// Mots utiles d'une question (sans mots vides) : sert à classer les phrases d'une page.
export function motsCles(texte: string): string[] {
  return [...new Set(tokeniser(texte).filter((mot) => mot.length > 2))];
}

// Une seule nouvelle tentative : la première connexion d'un serveur qui vient de démarrer échoue parfois.
async function lireJson<T>(url: string, init: RequestInit = {}): Promise<T | null> {
  for (let essai = 0; essai < 2; essai += 1) {
    try {
      const reponse = await fetch(url, {
        ...init,
        headers: { "User-Agent": AGENT, Accept: "application/json", ...(init.headers ?? {}) },
        signal: AbortSignal.timeout(DELAI_MS),
      });
      return reponse.ok ? ((await reponse.json()) as T) : null;
    } catch {
      // erreur réseau ou délai dépassé : on réessaie une fois
    }
  }
  return null;
}

type PageWikipedia = { title?: string; extract?: string; fullurl?: string; index?: number };

async function rechercherWikipedia(requete: string, langue: string): Promise<ResultatWeb[]> {
  const adresse =
    `https://${langue}.wikipedia.org/w/api.php?action=query&generator=search&gsrlimit=3` +
    `&gsrsearch=${encodeURIComponent(requete)}&prop=extracts%7Cinfo&exintro=1&explaintext=1&exlimit=max` +
    `&exsentences=6&inprop=url&format=json&formatversion=2`;
  const corps = await lireJson<{ query?: { pages?: PageWikipedia[] } }>(adresse);
  return (corps?.query?.pages ?? [])
    .filter((page) => page.title && page.extract && page.fullurl)
    .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
    .map((page) => ({
      titre: page.title!,
      extrait: page.extract!.replace(/\s+/g, " ").trim().slice(0, EXTRAIT_MAX),
      url: page.fullurl!,
      site: `${langue}.wikipedia.org`,
      moteur: "wikipedia" as const,
      langue,
    }));
}

async function rechercherSearxng(requete: string, langue: Langue): Promise<ResultatWeb[]> {
  const base = process.env.SEARXNG_URL?.trim().replace(/\/$/, "");
  if (!base) return [];
  const code = langue === "fr" ? "fr" : "ar";
  const corps = await lireJson<{ results?: { title?: string; content?: string; url?: string }[] }>(
    `${base}/search?format=json&language=${code}&q=${encodeURIComponent(requete)}`,
  );
  return (corps?.results ?? [])
    .filter((r) => r.title && r.content && r.url && /^https?:\/\//.test(r.url))
    .slice(0, 4)
    .map((r) => ({
      titre: r.title!,
      extrait: r.content!.replace(/\s+/g, " ").trim().slice(0, EXTRAIT_MAX),
      url: r.url!,
      site: nomDeSite(r.url!),
      moteur: "searxng" as const,
    }));
}

function nomDeSite(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function texteHtml(html: string): string {
  return html
    .replace(/<[^>]*>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Adresse réelle d'un lien de résultat DuckDuckGo (souvent un lien de redirection « uddg »).
function adresseDuckDuckGo(href: string): string | null {
  const brute = href.replace(/&amp;/g, "&");
  const redirige = /[?&]uddg=([^&]+)/.exec(brute);
  const adresse = redirige ? decodeURIComponent(redirige[1]) : brute.startsWith("//") ? `https:${brute}` : brute;
  return /^https?:\/\//.test(adresse) ? adresse : null;
}

export function lireResultatsDuckDuckGo(html: string): ResultatWeb[] {
  const liens = [...html.matchAll(/<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)];
  const extraits = [...html.matchAll(/<a[^>]*class="result__snippet"[^>]*>([\s\S]*?)<\/a>/g)];
  const resultats: ResultatWeb[] = [];
  liens.forEach((lien, i) => {
    const url = adresseDuckDuckGo(lien[1]);
    const extrait = texteHtml(extraits[i]?.[1] ?? "");
    if (url && extrait) {
      resultats.push({
        titre: texteHtml(lien[2]),
        extrait: extrait.slice(0, EXTRAIT_MAX),
        url,
        site: nomDeSite(url),
        moteur: "duckduckgo",
      });
    }
  });
  return resultats.slice(0, 4);
}

async function rechercherDuckDuckGo(requete: string): Promise<ResultatWeb[]> {
  if (process.env.EDUTUTOR_WEB_DDG === "0") return [];
  try {
    const reponse = await fetch("https://html.duckduckgo.com/html/", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": "Mozilla/5.0 (compatible; EduTutorTN)" },
      body: new URLSearchParams({ q: requete }).toString(),
      signal: AbortSignal.timeout(DELAI_MS),
    });
    return reponse.ok ? lireResultatsDuckDuckGo(await reponse.text()) : [];
  } catch {
    return [];
  }
}

// Mélange les listes en alternant (un résultat de chaque moteur à tour de rôle), sans doublon d'adresse.
function entrelacer(listes: ResultatWeb[][], limite: number): ResultatWeb[] {
  const vus = new Set<string>();
  const sortie: ResultatWeb[] = [];
  for (let rang = 0; sortie.length < limite && listes.some((l) => rang < l.length); rang += 1) {
    for (const liste of listes) {
      const resultat = liste[rang];
      if (resultat && !vus.has(resultat.url) && sortie.length < limite) {
        vus.add(resultat.url);
        sortie.push(resultat);
      }
    }
  }
  return sortie;
}

// requeteMots : mots-clés (français ou anglais) pour les moteurs généraux ; requeteOrigine : la question nettoyée,
// dans sa langue, pour Wikipédia arabe. La question complète n'est jamais envoyée telle quelle.
export async function rechercherWeb(
  requeteMots: string,
  requeteOrigine: string,
  langue: Langue,
  limite = 5,
): Promise<RechercheWeb> {
  const cle = `${langue}|${requeteMots}|${requeteOrigine}`;
  const enCache = cache.get(cle);
  if (enCache && Date.now() - enCache.le < VALIDITE_CACHE_MS) return enCache.valeur;

  const arabe = langue !== "fr";
  // Wikipédia arabe n'a de sens que si la question contient des lettres arabes (pas en arabizi).
  const rechercheArabe = arabe && /[ء-ي]/.test(requeteOrigine);
  const sources: { nom: string; promesse: Promise<ResultatWeb[]> }[] = [
    ...(rechercheArabe ? [{ nom: "Wikipédia (ar)", promesse: rechercherWikipedia(requeteOrigine, "ar") }] : []),
    { nom: "Wikipédia (fr)", promesse: rechercherWikipedia(requeteMots, "fr") },
    { nom: "Wikipédia (en)", promesse: rechercherWikipedia(requeteMots, "en") },
    { nom: "SearXNG", promesse: rechercherSearxng(requeteMots, langue) },
    { nom: "DuckDuckGo", promesse: rechercherDuckDuckGo(requeteMots) },
  ];
  const reponses = await Promise.all(sources.map((s) => s.promesse));
  const moteurs = sources.filter((_, i) => reponses[i].length > 0).map((s) => s.nom);

  // Les pages dans la langue de la question passent d'abord, puis les autres moteurs, Wikipédia anglais en dernier.
  const priorite = rechercheArabe
    ? ["Wikipédia (ar)", "Wikipédia (fr)", "SearXNG", "DuckDuckGo", "Wikipédia (en)"]
    : ["Wikipédia (fr)", "SearXNG", "DuckDuckGo", "Wikipédia (en)"];
  const listes = priorite.map((nom) => reponses[sources.findIndex((s) => s.nom === nom)]);
  const resultats = entrelacer(listes, limite);
  const valeur: RechercheWeb = { resultats, moteurs, requete: requeteMots };
  if (resultats.length > 0) cache.set(cle, { le: Date.now(), valeur });
  return valeur;
}

// Pour les tests.
export function viderCacheWeb(): void {
  cache.clear();
}
