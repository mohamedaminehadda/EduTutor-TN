"use client";

import { BookOpen, CircleHelp, Globe, Send, ThumbsDown, ThumbsUp } from "lucide-react";
import { useState, type FormEvent } from "react";
import { SelecteurMode } from "@/components/SelecteurMode";
import { identifiantParticipant } from "@/lib/participant";
import { NOMS_LANGUES, type Langue, type Mode, type ReponseQR } from "@/lib/types";

// Libellés de la carte de réponse, dans la langue dans laquelle la réponse est écrite.
const LIBELLES: Record<Langue, { sources: string; diapositive: string; traduction: string | null }> = {
  fr: { sources: "Sources", diapositive: "Diapositive", traduction: null },
  ar: { sources: "المصادر", diapositive: "الشريحة", traduction: "الدرس الأصلي بالفرنسية، وهذا النص ترجمة له." },
  tn: { sources: "المصادر", diapositive: "الشريحة", traduction: "الدرس الأصلي بالفرنسية، والنص هذا ترجمة متاعو." },
};

const SENS: Record<Langue, "ltr" | "rtl"> = { fr: "ltr", ar: "rtl", tn: "rtl" };

const EXEMPLES = [
  "Qu'est-ce que le TF-IDF ?",
  "ما هي الهلوسة ؟",
  "شنوة هو التقطيع ؟",
  "chnowa ma3neha l'arabizi ?",
  "Quelle est la capitale de la France ?",
];

// Réponse et sources, dans la langue de la question (arabe et tunisien : sens de lecture de droite à gauche).
// Si la diapositive n'est pas traduite, la réponse reste en français et on le dit.
function ReponseRedigee({ resultat }: { resultat: ReponseQR }) {
  const langueReponse = resultat.langueReponse ?? resultat.langue;
  const libelles = LIBELLES[langueReponse];
  return (
    <div dir={SENS[langueReponse]} lang={langueReponse === "fr" ? "fr" : langueReponse === "tn" ? "ar-TN" : "ar"}>
      <p className="mt-2 leading-relaxed">{resultat.reponse}</p>
      {libelles.traduction ? (
        <p className="mt-2 text-xs text-slate-500">{libelles.traduction}</p>
      ) : (
        resultat.langue !== "fr" && (
          <p dir="ltr" className="mt-2 text-xs text-slate-500">
            Le cours est en français : la réponse reprend son texte sans le traduire.
          </p>
        )
      )}
      <h2 className="mt-5 text-sm font-semibold">{libelles.sources}</h2>
      <ul className="mt-2 space-y-2">
        {resultat.sources.map((source) => (
          <li key={source.id} className="flex gap-2 rounded-lg bg-slate-50 p-3 text-sm">
            {source.origine === "web" ? (
              <Globe className="mt-0.5 size-4 shrink-0 text-sky-700" aria-hidden />
            ) : (
              <BookOpen className="mt-0.5 size-4 shrink-0 text-teal-700" aria-hidden />
            )}
            <div>
              {source.origine === "web" && source.url ? (
                <p className="font-medium">
                  <a
                    href={source.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    dir="auto"
                    className="text-sky-800 underline hover:text-sky-950"
                  >
                    {source.titre}
                  </a>
                  <span className="font-normal text-slate-500"> · {source.titreChapitre}</span>
                </p>
              ) : (
                <p className="font-medium">
                  {source.chapitre} · {libelles.diapositive} {source.numero} · {source.titre}
                </p>
              )}
              <p className="text-slate-600">{source.extrait}</p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function FormulaireQuestion() {
  const [mode, setMode] = useState<Mode>("platinum");
  const [question, setQuestion] = useState("");
  const [resultat, setResultat] = useState<ReponseQR | null>(null);
  const [erreur, setErreur] = useState("");
  const [chargement, setChargement] = useState(false);
  const [retour, setRetour] = useState<"aucun" | "envoye" | "echec">("aucun");

  async function envoyer(texte: string) {
    setChargement(true);
    setErreur("");
    setResultat(null);
    setRetour("aucun");
    try {
      const reponse = await fetch("/api/question", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: texte, mode }),
      });
      const donnees = await reponse.json();
      if (reponse.ok) setResultat(donnees);
      else setErreur(donnees.erreur);
    } catch {
      setErreur("Le serveur ne répond pas. Réessaie dans un instant.");
    } finally {
      setChargement(false);
    }
  }

  // Mini-étude d'utilité : un pouce anonyme, sans le texte de la question ni de la réponse.
  async function envoyerRetour(utile: boolean) {
    if (!resultat) return;
    try {
      const reponse = await fetch("/api/etude", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "reponse",
          participant: identifiantParticipant(),
          langue: resultat.langue,
          mode: resultat.mode ?? mode,
          utile,
          avecWeb: resultat.web === true,
          abstention: resultat.abstention,
        }),
      });
      setRetour(reponse.ok ? "envoye" : "echec");
    } catch {
      setRetour("echec");
    }
  }

  function soumettre(evenement: FormEvent) {
    evenement.preventDefault();
    if (question.trim()) envoyer(question);
  }

  return (
    <div className="space-y-5">
      <SelecteurMode mode={mode} onChange={setMode} composants={["recherche", "llm"]} modes={["platinum", "silver", "bronze"]} />
      <form onSubmit={soumettre} className="rounded-xl border border-slate-200 bg-white p-4">
        <label htmlFor="question" className="text-sm font-medium">
          Ta question
        </label>
        <textarea
          id="question"
          dir="auto"
          rows={3}
          maxLength={500}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          className="mt-2 w-full rounded-lg border border-slate-300 p-3 outline-none focus:border-teal-600"
        />
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {EXEMPLES.map((exemple) => (
              <button
                key={exemple}
                type="button"
                dir="auto"
                onClick={() => {
                  setQuestion(exemple);
                  envoyer(exemple);
                }}
                className="rounded-full bg-teal-50 px-3 py-1 text-xs text-teal-800 hover:bg-teal-100"
              >
                {exemple}
              </button>
            ))}
          </div>
          <button
            type="submit"
            disabled={chargement || !question.trim()}
            className="flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50"
          >
            <Send className="size-4" aria-hidden />
            {chargement ? "Recherche…" : "Envoyer"}
          </button>
        </div>
      </form>

      {erreur && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{erreur}</p>}

      {resultat && (
        <section className="rounded-xl border border-slate-200 bg-white p-5" aria-live="polite">
          <p className="text-xs text-slate-500">
            Langue détectée : {NOMS_LANGUES[resultat.langue]} · Version :{" "}
            {resultat.repli
              ? "Bronze (Silver indisponible)"
              : resultat.mode === "platinum"
                ? resultat.llm
                  ? resultat.web
                    ? "Platinum, réponse rédigée par le LLM à partir du cours et du web"
                    : "Platinum, réponse rédigée par le LLM à partir du cours"
                  : "Platinum, réponse extraite de la meilleure source (LLM ouvert absent)"
                : resultat.mode === "silver"
                  ? resultat.llm
                    ? "Silver, réponse rédigée par le LLM à partir du cours"
                    : "Silver, réponse extraite du cours"
                  : "Bronze"}
          </p>
          {resultat.etatWeb && (
            <p className="mt-1 text-xs text-slate-500">
              {resultat.etatWeb.disponible
                ? `Web : ${resultat.etatWeb.trouves} page(s) via ${resultat.etatWeb.moteurs.join(", ")} · requête « ${resultat.etatWeb.requete} »`
                : "Web : aucune page obtenue (hors ligne, désactivé ou moteurs injoignables)."}
            </p>
          )}

          {resultat.abstention ? (
            <p dir="auto" className="mt-2 flex items-start gap-2 text-amber-800">
              <CircleHelp className="mt-0.5 size-5 shrink-0" aria-hidden />
              {resultat.reponse}
            </p>
          ) : (
            <ReponseRedigee resultat={resultat} />
          )}
          {resultat.web && (
            <p className="mt-3 rounded-lg bg-sky-50 p-2 text-xs text-sky-900">
              Les sources web ne sont pas vérifiées par l&apos;enseignant : ouvre-les pour confirmer avant de les citer.
            </p>
          )}
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 text-sm">
            {retour === "envoye" ? (
              <span className="text-teal-800">Merci, ton retour (anonyme) est enregistré.</span>
            ) : (
              <>
                <span className="text-slate-600">Cette réponse t&apos;a-t-elle aidé ?</span>
                <button
                  type="button"
                  onClick={() => envoyerRetour(true)}
                  className="flex items-center gap-1 rounded-lg border border-slate-300 px-2 py-1 hover:border-teal-600"
                >
                  <ThumbsUp className="size-4" aria-hidden /> Oui
                </button>
                <button
                  type="button"
                  onClick={() => envoyerRetour(false)}
                  className="flex items-center gap-1 rounded-lg border border-slate-300 px-2 py-1 hover:border-red-500"
                >
                  <ThumbsDown className="size-4" aria-hidden /> Non
                </button>
                {retour === "echec" && <span className="text-amber-800">Retour non enregistré, réessaie.</span>}
              </>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
