"use client";

import { useEffect, useState } from "react";
import type { Mode } from "@/lib/types";

type Statut = {
  recherche: boolean;
  notation: boolean;
  llm: boolean;
  modeleLLM: string | null;
  gold: boolean;
  audit: boolean;
  web: boolean;
};

const OPTIONS: Record<Mode, { titre: string; detail: string }> = {
  platinum: { titre: "Platinum", detail: "LLM + cours + web, réponse directe" },
  gold: { titre: "Gold", detail: "note expliquée, audit des biais" },
  silver: { titre: "Silver", detail: "recherche dense, notation entraînée" },
  bronze: { titre: "Bronze", detail: "BM25, TF-IDF, règles" },
};

function Etat({ actif, libelle }: { actif: boolean; libelle: string }) {
  return (
    <span className={actif ? "text-teal-800" : "text-slate-500"}>
      {actif ? "✓" : "✗"} {libelle}
    </span>
  );
}

export function SelecteurMode({
  mode,
  onChange,
  composants,
  modes = ["silver", "bronze"],
}: {
  mode: Mode;
  onChange: (mode: Mode) => void;
  composants: ("recherche" | "notation" | "llm")[];
  // Versions proposées sur la page (Gold n'a de sens que pour la notation).
  modes?: Mode[];
}) {
  const [statut, setStatut] = useState<Statut | null>(null);

  useEffect(() => {
    fetch("/api/statut")
      .then((r) => r.json())
      .then(setStatut)
      .catch(() => setStatut(null));
  }, []);

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3">
      <div role="group" aria-label="Version du système" className="flex flex-wrap items-center gap-2">
        {modes.map((valeur) => (
          <button
            key={valeur}
            type="button"
            aria-pressed={mode === valeur}
            onClick={() => onChange(valeur)}
            className={`rounded-lg border px-3 py-1.5 text-left text-sm ${
              mode === valeur
                ? "border-teal-700 bg-teal-700 text-white"
                : "border-slate-300 bg-white hover:border-slate-500"
            }`}
          >
            <span className="font-medium">{OPTIONS[valeur].titre}</span>
            <span className={`ml-2 text-xs ${mode === valeur ? "text-teal-100" : "text-slate-500"}`}>
              {OPTIONS[valeur].detail}
            </span>
          </button>
        ))}
      </div>
      {mode === "platinum" && (
        <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs" aria-live="polite">
          {!statut ? (
            <span className="text-slate-500">Vérification des composants…</span>
          ) : (
            <>
              <Etat
                actif={statut.web}
                libelle={statut.web ? "recherche web (Wikipédia, DuckDuckGo)" : "web désactivé (mode hors ligne)"}
              />
              <Etat
                actif={statut.llm}
                libelle={statut.llm ? `LLM ouvert (${statut.modeleLLM})` : "LLM ouvert absent : réponse extraite de la meilleure source"}
              />
              <Etat actif={statut.recherche} libelle="recherche dense dans le cours" />
              {statut.web && (
                <span className="text-slate-500">
                  Seuls des mots-clés tirés de ta question sont envoyés aux moteurs de recherche.
                </span>
              )}
            </>
          )}
        </p>
      )}
      {mode === "gold" && (
        <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs" aria-live="polite">
          {!statut ? (
            <span className="text-slate-500">Vérification du correcteur Gold…</span>
          ) : statut.gold ? (
            <>
              <Etat actif libelle="correcteur Gold exporté du notebook" />
              <span className="text-slate-500">
                Le premier calcul charge l&apos;encodeur Gold (téléchargement unique, peut durer plusieurs minutes).
              </span>
            </>
          ) : (
            <>
              <Etat actif={false} libelle="correcteur Gold absent" />
              <span className="text-amber-800">
                Lance scripts/export_gold.py (voir README). Silver est utilisé en attendant.
              </span>
            </>
          )}
        </p>
      )}
      {mode === "silver" && (
        <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs" aria-live="polite">
          {!statut ? (
            <span className="text-slate-500">Chargement de l&apos;encodeur…</span>
          ) : (
            <>
              {composants.includes("recherche") && <Etat actif={statut.recherche} libelle="recherche dense" />}
              {composants.includes("notation") && <Etat actif={statut.notation} libelle="notation entraînée" />}
              {composants.includes("llm") && (
                <Etat
                  actif={statut.llm}
                  libelle={statut.llm ? `LLM ouvert (${statut.modeleLLM})` : "LLM ouvert absent : réponses extraites du cours"}
                />
              )}
              {!statut.recherche && (
                <span className="text-amber-800">Encodeur absent : lance npm run modele. Bronze est utilisé en attendant.</span>
              )}
            </>
          )}
        </p>
      )}
    </div>
  );
}
