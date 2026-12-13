import { TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { Titre } from "@/components/Titre";
import { lireAudit, type Enregistrement } from "@/lib/audit";

export const dynamic = "force-dynamic";

// Page d'audit du palier Gold. Tout vient de data/audit_gold.json (summary_gold.json du notebook,
// exporté par scripts/export_gold.py) : aucun chiffre n'est écrit ici. Une section absente du fichier
// (annotation humaine pas encore faite, par exemple) est signalée comme telle.

const estObjet = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const enregistrements = (x: unknown): Enregistrement[] => (Array.isArray(x) ? x.filter(estObjet) as Enregistrement[] : []);

function formater(valeur: unknown): string {
  if (valeur === null || valeur === undefined) return "—";
  if (typeof valeur === "number") return Number.isInteger(valeur) ? String(valeur) : valeur.toFixed(3).replace(/\.?0+$/, "");
  if (Array.isArray(valeur)) return valeur.map(formater).join(" ; ");
  return String(valeur);
}

const moyenneEcart = (x: unknown): string =>
  Array.isArray(x) && typeof x[0] === "number" ? `${formater(x[0])} ± ${formater(x[1])}` : "—";

function Section({ titre, lecture, children }: { titre: string; lecture?: string; children: ReactNode }) {
  return (
    <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
      <h2 className="font-semibold">{titre}</h2>
      {lecture && <p className="text-xs text-slate-600">{lecture}</p>}
      {children}
    </section>
  );
}

function Absent({ quoi }: { quoi: string }) {
  return <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Pas encore de résultat pour : {quoi}. La cellule correspondante du notebook n&apos;a pas produit de sortie (annotation humaine à faire, ou cellule non exécutée).</p>;
}

function Tableau({ lignes, colonnes }: { lignes: Enregistrement[]; colonnes?: string[] }) {
  if (lignes.length === 0) return null;
  const cles = colonnes ?? Object.keys(lignes[0]);
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-slate-500">
            {cles.map((c) => (
              <th key={c} className="py-1 pr-3 font-medium">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {lignes.map((ligne, i) => (
            <tr key={i} className="border-t border-slate-100">
              {cles.map((c) => (
                <td key={c} className="py-2 pr-3 tabular-nums">
                  {formater(ligne[c])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Figure({ nom, figures, legende }: { nom: string; figures: string[]; legende: string }) {
  if (!figures.includes(nom)) return null;
  return (
    <figure>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/audit/${nom}`} alt={legende} className="w-full max-w-2xl rounded-lg border border-slate-200" />
      <figcaption className="mt-1 text-xs text-slate-500">{legende}</figcaption>
    </figure>
  );
}

function Ligne({ nom, valeur }: { nom: string; valeur: unknown }) {
  return (
    <div className="flex justify-between gap-3 border-t border-slate-100 py-1.5 text-sm first:border-t-0">
      <dt className="text-slate-600">{nom}</dt>
      <dd className="tabular-nums">{formater(valeur)}</dd>
    </div>
  );
}

function LlmJuge({ donnees }: { donnees: unknown }) {
  if (!estObjet(donnees)) return <Absent quoi="le LLM-juge (quiz_review_silver.csv rempli par l'enseignant)" />;
  const rapports: [string, unknown][] = [
    ["Juge v1 (Silver), hors few-shot", donnees.v1_hors_fewshot],
    ["Juge v2 (rubrique + few-shot), hors few-shot", donnees.v2_hors_fewshot],
  ];
  return (
    <div className="space-y-3">
      <p className="rounded-lg bg-teal-50 p-3 text-sm">
        Juge retenu : <strong>{formater(donnees.retenu)}</strong> · modèle : {formater(donnees.modele)}
        <br />
        Verdict : <strong>{formater(donnees.verdict)}</strong>
      </p>
      <Tableau
        lignes={rapports.flatMap(([nom, r]) =>
          estObjet(r)
            ? [{ juge: nom, kappa: r.kappa as number, "IC 95 %": formater(r.ic95), accord: r.accord as number, précision: r.precision as number, rappel: r.rappel as number }]
            : [],
        )}
      />
    </div>
  );
}

export default function PageAudit() {
  const audit = lireAudit();
  if (!audit) {
    return (
      <div className="space-y-5">
        <Titre titre="Audit de la notation" description="Biais de longueur et de langue, hallucinations des retours, LLM-juge, explicabilité." />
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          Aucun résultat d&apos;audit : data/audit_gold.json est absent. Exécute le notebook Gold jusqu&apos;au bout, puis
          lance <code>python scripts/export_gold.py --gold-dir gold_results --ui .</code> (voir README).
        </p>
      </div>
    );
  }

  const figures = Array.isArray(audit.figures) ? (audit.figures as string[]) : [];

  // Couverture : { « réponses notées » : { fr, ar, tn }, « questions Q/R » : { … } } -> une ligne par langue.
  const couverture = estObjet(audit.couverture) ? audit.couverture : {};
  const langues = [...new Set(Object.values(couverture).flatMap((v) => (estObjet(v) ? Object.keys(v) : [])))];
  const lignesCouverture: Enregistrement[] = langues.map((langue) => ({
    langue,
    ...Object.fromEntries(Object.entries(couverture).map(([nom, v]) => [nom, estObjet(v) ? (v[langue] as number) ?? null : null])),
  }));
  const petites = lignesCouverture.flatMap((l) =>
    Object.entries(l).filter(([k, v]) => k !== "langue" && typeof v === "number" && v < 30).map(([k, v]) => `${k} en ${l.langue} : ${v}`),
  );

  const cv = estObjet(audit.notation_cv) ? audit.notation_cv : {};
  const lignesCv: Enregistrement[] = Object.entries(cv).map(([config, m]) => ({
    correcteur: config,
    Spearman: estObjet(m) ? moyenneEcart(m.spearman) : "—",
    "kappa pondéré": estObjet(m) ? moyenneEcart(m.kappa_w) : "—",
    "erreur absolue (/20)": estObjet(m) ? moyenneEcart(m.MAE) : "—",
  }));

  const retenu = estObjet(audit.correcteur_retenu) ? audit.correcteur_retenu : null;
  const expl = estObjet(audit.explicabilite) ? audit.explicabilite : null;
  const humain = estObjet(audit.hallucinations_humain) ? audit.hallucinations_humain : null;
  const parVersion = humain && estObjet(humain.par_version) ? humain.par_version : {};

  return (
    <div className="space-y-5">
      <Titre
        titre="Audit de la notation"
        description="Ce que le palier Gold mesure sur le correcteur : biais, hallucinations, fiabilité du juge. Chiffres issus du notebook, recalculés à chaque exécution."
      />

      {petites.length > 0 && (
        <p className="flex items-start gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>Échantillons petits (moins de 30) : {petites.join(" · ")}. Les mesures par langue sont peu fiables.</span>
        </p>
      )}

      <Section titre="Couverture des données par langue">
        <Tableau lignes={lignesCouverture} />
      </Section>

      <Section
        titre="Qualité de la notation (validation croisée groupée par question, 3 graines)"
        lecture="Chaque réponse est notée par un modèle qui n'a jamais vu sa question. Moyenne ± écart-type sur les graines."
      >
        {lignesCv.length ? <Tableau lignes={lignesCv} /> : <Absent quoi="la validation croisée" />}
        {retenu && <p className="text-sm">Correcteur retenu : <strong>{formater(retenu.config)}</strong></p>}
      </Section>

      <Section
        titre="Biais de longueur"
        lecture="Test à contenu égal : on allonge la réponse avec des phrases creuses (pad) ou on la répète (dup). La note ne devrait pas bouger. Δ négatif : le correcteur pénalise l'allongement ; Δ positif : il le récompense."
      >
        {enregistrements(audit.biais_longueur).length ? <Tableau lignes={enregistrements(audit.biais_longueur)} /> : <Absent quoi="le biais de longueur" />}
        <Figure nom="biais_longueur.png" figures={figures} legende="Variation de la note après padding, et erreur signée selon la longueur." />
      </Section>

      <Section
        titre="Biais de langue"
        lecture="(a) Erreur du correcteur par langue. (b) À contenu égal, la même réponse dans deux langues doit recevoir la même note : écart moyen proche de 0 et p > 0,05 = pas de biais détecté."
      >
        {enregistrements(audit.biais_langue_erreur).length ? <Tableau lignes={enregistrements(audit.biais_langue_erreur)} /> : <Absent quoi="l'erreur par langue" />}
        {enregistrements(audit.biais_langue_paires).length > 0 ? (
          <Tableau lignes={enregistrements(audit.biais_langue_paires)} />
        ) : (
          <p className="text-sm text-slate-600">Pas de paires traduites exploitables (au moins 5 par couple de langues sont nécessaires).</p>
        )}
        <Figure nom="biais_langue.png" figures={figures} legende="Erreur de notation signée, par langue." />
      </Section>

      <Section
        titre="Hallucinations des retours"
        lecture="Version 1 : retour libre du LLM. Version 2 : retour contraint par la référence. Version 3 (utilisée en Gold) : retour déterministe qui cite uniquement la référence et la réponse de l'étudiant. Détecteur automatique = LLM-juge ; l'annotation humaine en aveugle sert à le valider."
      >
        {enregistrements(audit.hallucinations_auto).length ? <Tableau lignes={enregistrements(audit.hallucinations_auto)} /> : <Absent quoi="le détecteur automatique" />}
        {humain ? (
          <>
            <Tableau
              lignes={Object.entries(parVersion).map(([version, v]) => ({ version, ...(estObjet(v) ? (v as Enregistrement) : {}) }))}
            />
            <dl>
              <Ligne nom="Kappa inter-annotateurs (A vs B)" valeur={humain.kappa_AB} />
              <Ligne nom="Kappa détecteur automatique vs humain" valeur={humain.kappa_auto_vs_humain} />
            </dl>
          </>
        ) : (
          <Absent quoi="l'annotation humaine des retours" />
        )}
      </Section>

      <Section titre="LLM-juge validé contre l'enseignant" lecture="Un juge est validé seulement si son accord avec l'enseignant atteint le seuil fixé à l'avance (kappa ≥ 0,6).">
        <LlmJuge donnees={audit.llm_juge} />
      </Section>

      <Section
        titre="Explicabilité des notes"
        lecture="Les seuils d'alignement sont choisis pour que le taux de couverture suive au mieux la note de l'enseignant : une explication fidèle varie comme la note."
      >
        {expl ? (
          <dl>
            <Ligne nom="Seuil de couverture" valeur={expl.tau_cov} />
            <Ligne nom="Seuil des passages non retrouvés" valeur={expl.tau_sup} />
            <Ligne nom="Spearman (couverture, note de l'enseignant)" valeur={expl.spearman_couverture_vs_enseignant} />
            {estObjet(expl.grille_humaine) &&
              Object.entries(expl.grille_humaine).map(([k, v]) => <Ligne key={k} nom={`Grille humaine : ${k}`} valeur={v} />)}
          </dl>
        ) : (
          <Absent quoi="l'explicabilité" />
        )}
      </Section>

      <Section titre="Recherche par langue (Q/R)" lecture="Rappel@5 et abstention par méthode et par langue.">
        {enregistrements(audit.retrieval_par_langue).length ? <Tableau lignes={enregistrements(audit.retrieval_par_langue)} /> : <Absent quoi="le retrieval par langue" />}
      </Section>

      <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-900">
        Limites à garder en tête : ces mesures valent ce que valent la taille et la qualité des données annotées par
        l&apos;enseignant. La note automatique ne sert jamais à une évaluation réelle sans validation de l&apos;enseignant.
      </p>
    </div>
  );
}
