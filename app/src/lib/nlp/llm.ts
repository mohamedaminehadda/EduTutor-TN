// Silver, Ch8 : client d'un LLM ouvert servi en local par Ollama (https://ollama.com).
// Aucune API payante : sans OLLAMA_MODEL, ou si Ollama ne répond pas, les fonctions
// renvoient null et l'application garde ses réponses par extraction et ses quiz par règles.
//
// Facultatif : un serveur compatible OpenAI (LM Studio, vLLM, llama.cpp server, ou un service
// gratuit) peut remplacer Ollama avec LLM_API_URL, LLM_API_MODEL et LLM_API_KEY. Il prend alors
// la priorité sur Ollama. Le système évalué du module doit rester sur un LLM ouvert, sans API payante.

const DELAI_DISPONIBILITE_MS = 1_500;
const VALIDITE_DISPONIBILITE_MS = 30_000;

let verification: { ok: boolean; le: number } | null = null;

function adresse(): string {
  return (process.env.OLLAMA_URL ?? "http://localhost:11434").replace(/\/$/, "");
}

type ApiCompatible = { url: string; modele: string; cle: string | null };

function apiCompatible(): ApiCompatible | null {
  const url = process.env.LLM_API_URL?.trim();
  const modele = process.env.LLM_API_MODEL?.trim();
  if (!url || !modele) return null;
  return { url: url.replace(/\/$/, ""), modele, cle: process.env.LLM_API_KEY?.trim() || null };
}

function entetes(api: ApiCompatible): Record<string, string> {
  return { "Content-Type": "application/json", ...(api.cle ? { Authorization: `Bearer ${api.cle}` } : {}) };
}

export function modeleLLM(): string | null {
  return apiCompatible()?.modele ?? (process.env.OLLAMA_MODEL?.trim() || null);
}

export async function llmDisponible(): Promise<boolean> {
  if (!modeleLLM()) return false;
  if (verification && Date.now() - verification.le < VALIDITE_DISPONIBILITE_MS) return verification.ok;
  let ok = false;
  try {
    const api = apiCompatible();
    const reponse = api
      ? await fetch(`${api.url}/models`, { headers: entetes(api), signal: AbortSignal.timeout(DELAI_DISPONIBILITE_MS) })
      : await fetch(`${adresse()}/api/tags`, { signal: AbortSignal.timeout(DELAI_DISPONIBILITE_MS) });
    ok = reponse.ok;
  } catch {
    ok = false;
  }
  verification = { ok, le: Date.now() };
  return ok;
}

export async function generer(
  prompt: string,
  { json = false, delaiMs = 60_000, graine = 7 }: { json?: boolean; delaiMs?: number; graine?: number } = {},
): Promise<string | null> {
  const modele = modeleLLM();
  if (!modele || !(await llmDisponible())) return null;
  try {
    const api = apiCompatible();
    if (api) {
      const reponse = await fetch(`${api.url}/chat/completions`, {
        method: "POST",
        headers: entetes(api),
        body: JSON.stringify({
          model: api.modele,
          messages: [{ role: "user", content: prompt }],
          temperature: 0,
          seed: graine,
          ...(json ? { response_format: { type: "json_object" } } : {}),
        }),
        signal: AbortSignal.timeout(delaiMs),
      });
      if (!reponse.ok) return null;
      const corps = (await reponse.json()) as { choices?: { message?: { content?: unknown } }[] };
      const texte = corps.choices?.[0]?.message?.content;
      return typeof texte === "string" ? texte.trim() : null;
    }
    const reponse = await fetch(`${adresse()}/api/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: modele,
        prompt,
        stream: false,
        format: json ? "json" : undefined,
        options: { temperature: 0, seed: graine },
      }),
      signal: AbortSignal.timeout(delaiMs),
    });
    if (!reponse.ok) return null;
    const corps = (await reponse.json()) as { response?: unknown };
    return typeof corps.response === "string" ? corps.response.trim() : null;
  } catch {
    return null;
  }
}

// Extrait un objet JSON d'une sortie qui peut contenir du texte autour.
export function lireJson<T>(texte: string | null): T | null {
  if (!texte) return null;
  const debut = texte.indexOf("{");
  const fin = texte.lastIndexOf("}");
  if (debut === -1 || fin <= debut) return null;
  try {
    return JSON.parse(texte.slice(debut, fin + 1)) as T;
  } catch {
    return null;
  }
}

// Pour les tests : oublie la vérification de disponibilité mise en cache.
export function reinitialiserLLM(): void {
  verification = null;
}
