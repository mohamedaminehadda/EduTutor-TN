import { Titre } from "@/components/Titre";
import { lireRetours } from "@/lib/etude";
import { calculerEtude, type StatistiquesEtude } from "@/lib/etudeCommun";
import { lireStatistiques, supabaseActif, type Statistiques } from "@/lib/stockage";
import { NOMS_LANGUES, type Langue } from "@/lib/types";

export const dynamic = "force-dynamic";

function pourcentage(valeur: number, total: number): string {
  return total === 0 ? "-" : `${Math.round((100 * valeur) / total)} %`;
}

function Tuile({ titre, valeur, detail }: { titre: string; valeur: string; detail: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <p className="text-xs text-slate-500">{titre}</p>
      <p className="mt-1 text-2xl font-bold">{valeur}</p>
      <p className="mt-1 text-xs text-slate-500">{detail}</p>
    </div>
  );
}

function Barre({ part }: { part: number }) {
  return (
    <div className="h-2 w-full rounded-full bg-slate-100" aria-hidden>
      <div className="h-2 rounded-full bg-teal-600" style={{ width: `${Math.round(part * 100)}%` }} />
    </div>
  );
}

function Tableau({ stats }: { stats: Statistiques }) {
  return (
    <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tuile titre="Questions posées" valeur={String(stats.questions)} detail="Toutes langues" />
        <Tuile
          titre="Abstentions"
          valeur={pourcentage(stats.abstentions, stats.questions)}
          detail={`Sans réponse dans le cours : ${stats.abstentions}`}
        />
        <Tuile
          titre="Réussite aux quiz"
          valeur={pourcentage(stats.quiz.reussites, stats.quiz.tentatives)}
          detail={`Questions corrigées : ${stats.quiz.tentatives}`}
        />
        <Tuile
          titre="Réponses notées à 60 % ou plus"
          valeur={pourcentage(stats.notations.reussites, stats.notations.tentatives)}
          detail={`Réponses notées : ${stats.notations.tentatives}`}
        />
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="font-semibold">Notions les moins comprises</h2>
        {stats.moinsComprises.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">Aucun quiz ni réponse notée pour l&apos;instant.</p>
        ) : (
          <table className="mt-3 w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-slate-500">
                <th className="py-1 font-medium">Notion</th>
                <th className="w-1/3 py-1 font-medium">Taux de réussite</th>
                <th className="py-1 text-right font-medium">Réussite</th>
                <th className="py-1 text-right font-medium">Essais</th>
              </tr>
            </thead>
            <tbody>
              {stats.moinsComprises.map(({ notion, tentatives, reussites }) => (
                <tr key={notion} className="border-t border-slate-100">
                  <td className="py-2 pr-3">{notion}</td>
                  <td className="py-2">
                    <Barre part={reussites / tentatives} />
                  </td>
                  <td className="py-2 pl-3 text-right tabular-nums">{pourcentage(reussites, tentatives)}</td>
                  <td className="py-2 pl-3 text-right tabular-nums">{tentatives}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <div className="grid gap-5 md:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="font-semibold">Sujets les plus demandés</h2>
          {stats.plusDemandees.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">Aucune question pour l&apos;instant.</p>
          ) : (
            <ul className="mt-3 space-y-1 text-sm">
              {stats.plusDemandees.map(({ notion, total }) => (
                <li key={notion} className="flex justify-between gap-3">
                  <span>{notion}</span>
                  <span className="tabular-nums text-slate-500">{total}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="font-semibold">Questions par langue</h2>
          <ul className="mt-3 space-y-3 text-sm">
            {(Object.entries(stats.parLangue) as [Langue, number][]).map(([langue, total]) => (
              <li key={langue}>
                <div className="flex justify-between">
                  <span>{NOMS_LANGUES[langue]}</span>
                  <span className="tabular-nums text-slate-500">{total}</span>
                </div>
                <Barre part={stats.questions === 0 ? 0 : total / stats.questions} />
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}

const nombre = (valeur: number | null, decimales = 1) => (valeur === null ? "-" : valeur.toFixed(decimales));

function EtudeUtilite({ etude }: { etude: StatistiquesEtude }) {
  const { pouces, poucesAvecWeb, poucesSansWeb } = etude;
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5">
      <h2 className="font-semibold">Mini-étude d&apos;utilité (Platinum)</h2>
      <p className="mt-1 text-xs text-slate-500">
        Retours anonymes des étudiants. Avec peu de participants, ces chiffres décrivent l&apos;échantillon : ils ne
        permettent pas de conclure.
      </p>
      <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tuile titre="Participants" valeur={String(etude.participants)} detail={`Questionnaires reçus : ${etude.questionnaires}`} />
        <Tuile
          titre="Réponses jugées utiles"
          valeur={pourcentage(pouces.utiles, pouces.total)}
          detail={
            pouces.intervalle
              ? `${pouces.total} pouces, IC 95 % [${Math.round(pouces.intervalle[0] * 100)} ; ${Math.round(pouces.intervalle[1] * 100)}] %`
              : "Aucun pouce"
          }
        />
        <Tuile
          titre="Score SUS"
          valeur={nombre(etude.sus.moyenne)}
          detail={etude.sus.ecartType === null ? "sur 100" : `sur 100, écart-type ${nombre(etude.sus.ecartType)}`}
        />
        <Tuile
          titre="Minutes gagnées"
          valeur={nombre(etude.minutesGagnees.moyenne)}
          detail={`moyenne sur ${etude.minutesGagnees.reponses} réponse(s)`}
        />
      </div>
      <ul className="mt-4 space-y-1 text-sm">
        <li className="flex justify-between gap-3">
          <span>Réponses avec source web jugées utiles</span>
          <span className="tabular-nums text-slate-600">
            {pourcentage(poucesAvecWeb.utiles, poucesAvecWeb.total)} ({poucesAvecWeb.total})
          </span>
        </li>
        <li className="flex justify-between gap-3">
          <span>Réponses sans source web jugées utiles</span>
          <span className="tabular-nums text-slate-600">
            {pourcentage(poucesSansWeb.utiles, poucesSansWeb.total)} ({poucesSansWeb.total})
          </span>
        </li>
        <li className="flex justify-between gap-3">
          <span>« Les réponses m&apos;ont aidé à comprendre » (moyenne sur 5)</span>
          <span className="tabular-nums text-slate-600">{nombre(etude.aide, 2)}</span>
        </li>
        <li className="flex justify-between gap-3">
          <span>« Les sources m&apos;ont permis de vérifier » (moyenne sur 5)</span>
          <span className="tabular-nums text-slate-600">{nombre(etude.verification, 2)}</span>
        </li>
      </ul>
    </section>
  );
}

export default async function PageEnseignant() {
  const stats = await lireStatistiques().catch(() => null);
  const etude = await lireRetours()
    .then(calculerEtude)
    .catch(() => null);
  return (
    <div className="space-y-5">
      <Titre
        titre="Espace enseignant"
        description="Ce que les étudiants demandent et les notions à reprendre en séance. Aucune donnée personnelle n'est conservée."
      />
      {!supabaseActif && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          Mode local : Supabase n&apos;est pas configuré, l&apos;activité disparaît au redémarrage du serveur.
        </p>
      )}
      {etude && <EtudeUtilite etude={etude} />}
      {stats ? (
        <Tableau stats={stats} />
      ) : (
        <p className="rounded-lg bg-red-50 p-3 text-sm text-red-800">
          Impossible de lire les données Supabase. Vérifie les clés et la table evenements.
        </p>
      )}
    </div>
  );
}
