import { Titre } from "@/components/Titre";
import { CHAPITRES } from "@/lib/corpus";
import { Quiz } from "./Quiz";

export default function PageQuiz() {
  return (
    <>
      <Titre
        titre="Faire un quiz"
        description="Choisis un chapitre. Bronze génère des textes à trous par règles ; Silver ajoute des questions du LLM filtrées si Ollama est lancé."
      />
      <Quiz chapitres={CHAPITRES} />
    </>
  );
}
