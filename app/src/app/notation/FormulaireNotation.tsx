"use client";

import { TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { SelecteurMode } from "@/components/SelecteurMode";
import type { ExplicationGold, Mode, ResultatNotation } from "@/lib/types";

type Question = { id: string; chapitre: string; question: string };

const NOMS_VERSIONS: Record<Mode, string> = { platinum: "Platinum", gold: "Gold", silver: "Silver", bronze: "Bronze" };

function versionAffichee(resultat: ResultatNotation): string {
  const reelle = NOMS_VERSIONS[resultat.mode ?? "bronze"];
  if (!resultat.repli) return reelle;
  return `${reelle} (${NOMS_VERSIONS[resultat.modeDemande ?? "silver"]} indisponible)`;
}

function Notions({ titre, notions }: { titre: string; notions: string[] }) {
  if (notions.length === 0) return null;
  return (
    <div>
      <h2 className="text-sm font-semibold">{titre}</h2>
      <ul className="mt-1 flex flex-wrap gap-2">
        {notions.map((notion) => (
          <li key={notion} className="rounded-full bg-slate-100 px-3 py-1 text-xs">
            {notion}
          </li>
        ))}
      </ul>
    </div>
  );
}

const points = (x: number) => `${x > 0 ? "+" : ""}${x.toFixed(1)}`;

// Barre divergente centrée sur 0 : vert si la phrase ou la variable fait monter la note, rouge sinon.
function BarreDelta({ valeur, echelle }: { valeur: number; echelle: number }) {
  const part = Math.min(50, (Math.abs(valeur) / Math.max(echelle, 0.1)) * 50);
  return (
    <div className="relative h-2 w-full rounded-full bg-slate-100" aria-hidden>
      <div className="absolute inset-y-0 left-1/2 w-px bg-slate-300" />
      <div
        className={`absolute inset-y-0 rounded-full ${valeur >= 0 ? "bg-teal-600" : "bg-rose-500"}`}
        style={valeur >= 0 ? { left: "50%", width: `${part}%` } : { right: "50%", width: `${part}%` }}
      />
    </div>
  );
}

function ExplicationNote({ explication, note }: { explication: ExplicationGold; note: number }) {
  const { couverts, manquants, nonRetrouves, occlusion, contributions, base } = explication;
  const total = couverts.length + manquants.length;
  const echelleOcclusion = Math.max(...occlusion.map((o) => Math.abs(o.delta)), 0.5);
  const echelleContribution = Math.max(...contributions.map((c) => Math.abs(c.points)), 0.5);
  return (
    <div className="space-y-4 rounded-lg border border-teal-200 bg-teal-50/50 p-4">
      <h2 className="font-semibold text-teal-900">Pourquoi cette note ?</h2>
      <p className="text-sm">
        Éléments de la référence retrouvés dans ta réponse :{" "}
        <strong>
          {couverts.length} sur {total}
        </strong>
        .
      </p>

      {couverts.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold">Retrouvé</h3>
          <ul className="mt-1 space-y-1 text-sm">
            {couverts.map(({ reference, etudiant, similarite }) => (
              <li key={reference} className="rounded bg-white p-2">
                <span dir="auto">« {reference} »</span>
                <span className="block text-xs text-slate-500">
                  ← <span dir="auto">« {etudiant} »</span> · proximité {Math.round(similarite * 100)} %
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {manquants.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold">Ce qui manque (d&apos;après la référence)</h3>
          <ul className="mt-1 space-y-1 text-sm">
            {manquants.map((m) => (
              <li key={m} dir="auto" className="rounded bg-white p-2">
                « {m} »
              </li>
            ))}
          </ul>
        </div>
      )}

      {nonRetrouves.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold">Passages de ta réponse absents de la référence</h3>
          <p className="text-xs text-slate-600">À vérifier avec ton cours : ce n&apos;est pas forcément faux.</p>
          <ul className="mt-1 space-y-1 text-sm">
            {nonRetrouves.map((m) => (
              <li key={m} dir="auto" className="rounded bg-white p-2">
                « {m} »
              </li>
            ))}
          </ul>
        </div>
      )}

      {occlusion.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold">Effet de chaque phrase sur la note</h3>
          <p className="text-xs text-slate-600">Points perdus ou gagnés si on retire la phrase de ta réponse.</p>
          <ul className="mt-2 space-y-2 text-sm">
            {occlusion.map(({ unite, delta }) => (
              <li key={unite}>
                <div className="flex justify-between gap-3">
                  <span dir="auto" className="truncate">
                    {unite}
                  </span>
                  <span className="tabular-nums text-slate-600">{points(delta)}</span>
                </div>
                <BarreDelta valeur={delta} echelle={echelleOcclusion} />
              </li>
            ))}
          </ul>
        </div>
      )}

      <div>
        <h3 className="text-sm font-semibold">Ce qui compte dans le calcul</h3>
        <p className="text-xs text-slate-600">
          Note de départ {base.toFixed(1)} / 20, puis l&apos;écart de chaque critère par rapport à une réponse moyenne
          (total : {note.toFixed(1)} / 20).
        </p>
        <ul className="mt-2 space-y-2 text-sm">
          {contributions.map(({ nom, points: p }) => (
            <li key={nom}>
              <div className="flex justify-between gap-3">
                <span>{nom}</span>
                <span className="tabular-nums text-slate-600">{points(p)}</span>
              </div>
              <BarreDelta valeur={p} echelle={echelleContribution} />
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export function FormulaireNotation({ questions }: { questions: Question[] }) {
  const [mode, setMode] = useState<Mode>("gold");
  const [id, setId] = useState(questions[0].id);
  const [reponse, setReponse] = useState("");
  const [resultat, setResultat] = useState<ResultatNotation | null>(null);
  const [erreur, setErreur] = useState("");
  const [chargement, setChargement] = useState(false);

  async function soumettre(evenement: FormEvent) {
    evenement.preventDefault();
    setChargement(true);
    setErreur("");
    setResultat(null);
    try {
      const requete = await fetch("/api/notation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, reponse, mode }),
      });
      const donnees = await requete.json();
      if (requete.ok) setResultat(donnees);
      else setErreur(donnees.erreur);
    } catch {
      setErreur("Le serveur ne répond pas. Réessaie dans un instant.");
    } finally {
      setChargement(false);
    }
  }

  return (
    <div className="space-y-5">
      <SelecteurMode mode={mode} onChange={setMode} composants={["notation", "llm"]} modes={["gold", "silver", "bronze"]} />
      <form onSubmit={soumettre} className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <label className="block text-sm font-medium">
          Question
          <select
            value={id}
            onChange={(e) => {
              setId(e.target.value);
              setResultat(null);
            }}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 font-normal"
          >
            {questions.map(({ id, chapitre, question }) => (
              <option key={id} value={id}>
                {chapitre} · {question}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium">
          Ta réponse
          <textarea
            dir="auto"
            rows={4}
            maxLength={2000}
            value={reponse}
            onChange={(e) => setReponse(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 p-3 font-normal outline-none focus:border-teal-600"
          />
        </label>
        <button
          type="submit"
          disabled={chargement || !reponse.trim()}
          className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50"
        >
          {chargement ? "Notation…" : "Noter ma réponse"}
        </button>
      </form>

      {erreur && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{erreur}</p>}

      {resultat && (
        <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5" aria-live="polite">
          <div className="flex items-baseline gap-3">
            <p className="text-3xl font-bold text-teal-800">
              {resultat.note} / {resultat.sur}
            </p>
            <p className="whitespace-pre-line text-sm text-slate-600" dir="auto">
              {resultat.retour}
            </p>
          </div>
          <p className="text-xs text-slate-500">
            Version : {versionAffichee(resultat)} · Langue détectée : {resultat.langue} · Similarité TF-IDF :{" "}
            {Math.round(resultat.similarite * 100)} %
            {resultat.similariteDense !== undefined && (
              <> · Similarité de l&apos;encodeur : {Math.round(resultat.similariteDense * 100)} %</>
            )}{" "}
            · Notions couvertes : {Math.round(resultat.couverture * 100)} %
          </p>
          {resultat.explicationGold && <ExplicationNote explication={resultat.explicationGold} note={resultat.note} />}
          <Notions titre="Notions présentes" notions={resultat.presentes} />
          <Notions titre="Notions à ajouter" notions={resultat.manquantes} />
          <div>
            <h2 className="text-sm font-semibold">Réponse de référence</h2>
            <p className="mt-1 text-sm text-slate-700">{resultat.reference}</p>
          </div>
          <p className="flex items-start gap-2 rounded-lg bg-amber-50 p-3 text-xs text-amber-900">
            <TriangleAlert className="size-4 shrink-0" aria-hidden />
            <span>
              Note indicative pour réviser. Elle ne compte jamais pour une évaluation réelle sans validation de
              l&apos;enseignant.
              {resultat.mode === "gold" && (
                <>
                  {" "}
                  Les biais de longueur et de langue de ce correcteur sont mesurés sur la page{" "}
                  <Link href="/audit" className="underline">
                    Audit
                  </Link>
                  .
                </>
              )}
            </span>
          </p>
        </section>
      )}
    </div>
  );
}
