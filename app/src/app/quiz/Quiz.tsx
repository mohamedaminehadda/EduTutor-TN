"use client";

import { CheckCircle2, XCircle } from "lucide-react";
import { useState } from "react";
import { SelecteurMode } from "@/components/SelecteurMode";
import type { Mode, QuestionQuiz } from "@/lib/types";

const NOMBRES = [3, 5, 10];

export function Quiz({ chapitres }: { chapitres: { code: string; titre: string }[] }) {
  const [mode, setMode] = useState<Mode>("silver");
  const [chapitre, setChapitre] = useState(chapitres[0].code);
  const [nombre, setNombre] = useState(5);
  const [questions, setQuestions] = useState<QuestionQuiz[]>([]);
  const [reponses, setReponses] = useState<Record<string, string>>({});
  const [corrige, setCorrige] = useState(false);
  const [erreur, setErreur] = useState("");

  async function generer() {
    setErreur("");
    setCorrige(false);
    setReponses({});
    try {
      const reponse = await fetch(`/api/quiz?chapitre=${chapitre}&nombre=${nombre}&mode=${mode}`);
      const donnees = await reponse.json();
      if (reponse.ok) setQuestions(donnees);
      else setErreur(donnees.erreur);
    } catch {
      setErreur("Le serveur ne répond pas. Réessaie dans un instant.");
    }
  }

  function corriger() {
    setCorrige(true);
    const resultats = questions.map((q) => ({
      chapitre: q.chapitre,
      notion: q.notion,
      reussi: reponses[q.id] === q.reponse,
    }));
    // Le corrigé reste affiché même si le journal est indisponible.
    fetch("/api/quiz", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ resultats }),
    }).catch(() => {});
  }

  const score = questions.filter((q) => reponses[q.id] === q.reponse).length;
  const complet = questions.length > 0 && questions.every((q) => reponses[q.id]);

  return (
    <div className="space-y-5">
      <SelecteurMode mode={mode} onChange={setMode} composants={["llm"]} />
      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <label className="min-w-56 flex-1 text-sm font-medium">
          Chapitre
          <select
            value={chapitre}
            onChange={(e) => setChapitre(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 font-normal"
          >
            {chapitres.map(({ code, titre }) => (
              <option key={code} value={code}>
                {code} · {titre}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm font-medium">
          Questions
          <select
            value={nombre}
            onChange={(e) => setNombre(Number(e.target.value))}
            className="mt-1 block rounded-lg border border-slate-300 bg-white p-2 font-normal"
          >
            {NOMBRES.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <button
          onClick={generer}
          className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800"
        >
          Générer le quiz
        </button>
      </div>

      {erreur && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{erreur}</p>}

      {questions.map((question, position) => (
        <fieldset key={question.id} className="rounded-xl border border-slate-200 bg-white p-5">
          <legend className="px-1 text-xs text-slate-500">
            Question {position + 1} · {question.origine === "llm" ? "rédigée par le LLM, filtrée" : "texte à trous (règles)"}
          </legend>
          <p className="font-medium">{question.enonce}</p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {question.choix.map((choix) => {
              const coche = reponses[question.id] === choix;
              const juste = corrige && choix === question.reponse;
              const faux = corrige && coche && !juste;
              return (
                <label
                  key={choix}
                  className={`flex cursor-pointer items-center gap-2 rounded-lg border p-2.5 text-sm ${
                    juste
                      ? "border-teal-600 bg-teal-50"
                      : faux
                        ? "border-red-400 bg-red-50"
                        : coche
                          ? "border-teal-600"
                          : "border-slate-200 hover:border-slate-400"
                  }`}
                >
                  <input
                    type="radio"
                    name={question.id}
                    checked={coche}
                    disabled={corrige}
                    onChange={() => setReponses({ ...reponses, [question.id]: choix })}
                    className="accent-teal-700"
                  />
                  <span className="flex-1">{choix}</span>
                  {juste && <CheckCircle2 className="size-4 text-teal-700" aria-label="Bonne réponse" />}
                  {faux && <XCircle className="size-4 text-red-600" aria-label="Mauvaise réponse" />}
                </label>
              );
            })}
          </div>
          {corrige && <p className="mt-3 text-xs text-slate-500">Source : {question.source}</p>}
        </fieldset>
      ))}

      {questions.length > 0 &&
        (corrige ? (
          <p className="rounded-xl bg-teal-50 p-4 font-semibold text-teal-900" role="status">
            Score : {score} / {questions.length}
          </p>
        ) : (
          <button
            onClick={corriger}
            disabled={!complet}
            className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50"
          >
            Corriger
          </button>
        ))}
    </div>
  );
}
