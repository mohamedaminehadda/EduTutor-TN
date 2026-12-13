"use client";

import { useState, type FormEvent } from "react";
import { COMMENTAIRE_MAX, ITEMS_SUS } from "@/lib/etudeCommun";
import { identifiantParticipant } from "@/lib/participant";
import { NOMS_LANGUES, type Langue } from "@/lib/types";

const ECHELLE = [
  { valeur: 1, libelle: "Pas du tout d'accord" },
  { valeur: 2, libelle: "Plutôt pas d'accord" },
  { valeur: 3, libelle: "Neutre" },
  { valeur: 4, libelle: "Plutôt d'accord" },
  { valeur: 5, libelle: "Tout à fait d'accord" },
];

function Echelle({
  nom,
  enonce,
  valeur,
  onChange,
}: {
  nom: string;
  enonce: string;
  valeur: number | null;
  onChange: (valeur: number) => void;
}) {
  return (
    <fieldset className="rounded-lg border border-slate-200 p-3">
      <legend className="px-1 text-sm font-medium">{enonce}</legend>
      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
        {ECHELLE.map(({ valeur: v, libelle }) => (
          <label key={v} className="flex items-center gap-1 text-sm">
            <input type="radio" name={nom} value={v} checked={valeur === v} onChange={() => onChange(v)} required />
            <span>
              {v} <span className="text-xs text-slate-500">{libelle}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function QuestionnaireEtude() {
  const [consentement, setConsentement] = useState(false);
  const [langue, setLangue] = useState<Langue>("fr");
  const [sus, setSus] = useState<(number | null)[]>(ITEMS_SUS.map(() => null));
  const [aide, setAide] = useState<number | null>(null);
  const [verification, setVerification] = useState<number | null>(null);
  const [minutes, setMinutes] = useState("");
  const [commentaire, setCommentaire] = useState("");
  const [etat, setEtat] = useState<"saisie" | "envoi" | "fait" | "echec">("saisie");

  const complet = sus.every((v) => v !== null) && aide !== null && verification !== null;

  async function envoyer(evenement: FormEvent) {
    evenement.preventDefault();
    if (!consentement || !complet) return;
    setEtat("envoi");
    try {
      const reponse = await fetch("/api/etude", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "questionnaire",
          participant: identifiantParticipant(),
          langue,
          sus,
          aide,
          verification,
          minutesGagnees: minutes.trim() === "" ? null : Number(minutes),
          commentaire,
        }),
      });
      setEtat(reponse.ok ? "fait" : "echec");
    } catch {
      setEtat("echec");
    }
  }

  if (etat === "fait") {
    return (
      <p className="rounded-xl border border-teal-200 bg-teal-50 p-5 text-teal-900" aria-live="polite">
        Merci ! Ton questionnaire anonyme est enregistré.
      </p>
    );
  }

  return (
    <form onSubmit={envoyer} className="space-y-5">
      <section className="rounded-xl border border-slate-200 bg-white p-4 text-sm">
        <h2 className="font-semibold">Avant de commencer</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-slate-700">
          <li>La participation est volontaire et sans effet sur ta note. Tu peux t&apos;arrêter à tout moment.</li>
          <li>
            Rien ne permet de te reconnaître : un identifiant tiré au hasard reste dans ton navigateur, on ne demande ni
            nom ni e-mail.
          </li>
          <li>Les questions que tu poses ne sont pas conservées avec ce questionnaire.</li>
          <li>Les résultats sont publiés sous forme de statistiques et de lignes anonymes.</li>
        </ul>
        <label className="mt-3 flex items-start gap-2">
          <input type="checkbox" checked={consentement} onChange={(e) => setConsentement(e.target.checked)} className="mt-1" />
          <span>J&apos;ai lu ces informations et j&apos;accepte de participer à l&apos;étude.</span>
        </label>
      </section>

      <fieldset disabled={!consentement} className="space-y-5 disabled:opacity-50">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <label htmlFor="langue" className="text-sm font-medium">
            Langue que tu as le plus utilisée pour poser tes questions
          </label>
          <select
            id="langue"
            value={langue}
            onChange={(e) => setLangue(e.target.value as Langue)}
            className="ml-2 rounded-lg border border-slate-300 p-1.5 text-sm"
          >
            {(Object.keys(NOMS_LANGUES) as Langue[]).map((code) => (
              <option key={code} value={code}>
                {NOMS_LANGUES[code]}
              </option>
            ))}
          </select>
        </div>

        <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="font-semibold">Facilité d&apos;utilisation (échelle SUS)</h2>
          {ITEMS_SUS.map((enonce, i) => (
            <Echelle
              key={enonce}
              nom={`sus-${i}`}
              enonce={`${i + 1}. ${enonce}`}
              valeur={sus[i]}
              onChange={(v) => setSus((courant) => courant.map((x, j) => (j === i ? v : x)))}
            />
          ))}
        </section>

        <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="font-semibold">Utilité pour ton travail</h2>
          <Echelle
            nom="aide"
            enonce="Les réponses m'ont aidé à comprendre le cours."
            valeur={aide}
            onChange={setAide}
          />
          <Echelle
            nom="verification"
            enonce="Les sources citées m'ont permis de vérifier la réponse."
            valeur={verification}
            onChange={setVerification}
          />
          <div>
            <label htmlFor="minutes" className="text-sm font-medium">
              Combien de minutes penses-tu avoir gagnées, au total, par rapport à une recherche faite seul(e) ? (facultatif)
            </label>
            <input
              id="minutes"
              type="number"
              min={0}
              max={60}
              step={1}
              value={minutes}
              onChange={(e) => setMinutes(e.target.value)}
              className="ml-2 w-20 rounded-lg border border-slate-300 p-1.5 text-sm"
            />
          </div>
          <div>
            <label htmlFor="commentaire" className="text-sm font-medium">
              Un commentaire ? (facultatif, {COMMENTAIRE_MAX} caractères)
            </label>
            <textarea
              id="commentaire"
              dir="auto"
              rows={3}
              maxLength={COMMENTAIRE_MAX}
              value={commentaire}
              onChange={(e) => setCommentaire(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-sm"
            />
            <p className="mt-1 text-xs text-slate-500">N&apos;écris aucun nom, e-mail ni autre information personnelle.</p>
          </div>
        </section>

        {etat === "echec" && (
          <p className="rounded-lg bg-red-50 p-3 text-sm text-red-800">Envoi impossible. Vérifie les champs puis réessaie.</p>
        )}
        <button
          type="submit"
          disabled={!consentement || !complet || etat === "envoi"}
          className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50"
        >
          {etat === "envoi" ? "Envoi…" : "Envoyer le questionnaire"}
        </button>
      </fieldset>
    </form>
  );
}
