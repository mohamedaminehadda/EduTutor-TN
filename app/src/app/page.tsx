import {
  BarChart3,
  Scale,
  Cpu,
  Database,
  FileQuestion,
  Layers,
  ListChecks,
  MessageCircleQuestion,
  Monitor,
  Palette,
  PenLine,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";

const FONCTIONS: { href: string; titre: string; texte: string; Icone: LucideIcon }[] = [
  {
    href: "/question",
    titre: "Poser une question",
    texte: "En français, en arabe ou en tunisien, avec la diapositive citée.",
    Icone: MessageCircleQuestion,
  },
  {
    href: "/quiz",
    titre: "Faire un quiz",
    texte: "Un quiz généré par chapitre, corrigé immédiatement.",
    Icone: ListChecks,
  },
  {
    href: "/notation",
    titre: "Faire noter une réponse",
    texte: "Une note sur 20 avec l'explication de chaque point gagné ou perdu.",
    Icone: PenLine,
  },
  {
    href: "/audit",
    titre: "Audit de la notation",
    texte: "Biais de longueur et de langue, hallucinations des retours, fiabilité du LLM-juge.",
    Icone: Scale,
  },
  {
    href: "/enseignant",
    titre: "Espace enseignant",
    texte: "Les notions les moins comprises par les étudiants.",
    Icone: BarChart3,
  },
];

const TECHNOLOGIES: { nom: string; texte: string; Icone: LucideIcon }[] = [
  { nom: "Next.js 16", texte: "Framework web (pages et rendu serveur)", Icone: Monitor },
  { nom: "React 19", texte: "Composants de l'interface", Icone: Layers },
  { nom: "TypeScript", texte: "Code typé et plus fiable", Icone: ShieldCheck },
  { nom: "Tailwind CSS 4", texte: "Design responsive", Icone: Palette },
  { nom: "Supabase", texte: "Base PostgreSQL du journal d'activité", Icone: Database },
  { nom: "Embeddings e5", texte: "Recherche dense multilingue (Silver), via transformers.js", Icone: Cpu },
];

export default function Accueil() {
  return (
    <div className="space-y-10">
      <section>
        <p className="flex items-center gap-2 text-sm font-medium text-teal-700">
          <FileQuestion className="size-4" aria-hidden />
          Tuteur intelligent du module NLP
        </p>
        <h1 className="mt-2 text-3xl font-bold sm:text-4xl">Révise ton cours avec EduTutor TN</h1>
        <p className="mt-3 max-w-2xl text-slate-600">
          Pose tes questions sur le cours, teste-toi et fais corriger tes réponses courtes. Chaque
          réponse cite sa source, et l&apos;outil préfère se taire plutôt qu&apos;inventer.
        </p>
      </section>

      <section className="grid gap-4 sm:grid-cols-2">
        {FONCTIONS.map(({ href, titre, texte, Icone }) => (
          <Link
            key={href}
            href={href}
            className="rounded-xl border border-slate-200 bg-white p-5 transition hover:border-teal-600 hover:shadow-sm"
          >
            <Icone className="size-6 text-teal-700" aria-hidden />
            <h2 className="mt-3 font-semibold">{titre}</h2>
            <p className="mt-1 text-sm text-slate-600">{texte}</p>
          </Link>
        ))}
      </section>

      <section>
        <h2 className="text-xl font-bold">Technologies utilisées</h2>
        <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
          {TECHNOLOGIES.map(({ nom, texte, Icone }) => (
            <div key={nom} className="rounded-xl bg-teal-50 p-4">
              <span className="flex size-10 items-center justify-center rounded-full bg-teal-700 text-white">
                <Icone className="size-5" aria-hidden />
              </span>
              <h3 className="mt-3 text-sm font-semibold">{nom}</h3>
              <p className="mt-1 text-xs text-slate-600">{texte}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
