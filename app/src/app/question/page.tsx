import { Titre } from "@/components/Titre";
import { FormulaireQuestion } from "./FormulaireQuestion";

export default function PageQuestion() {
  return (
    <>
      <Titre
        titre="Poser une question"
        description="Écris en français, en arabe ou en tunisien (lettres arabes ou arabizi). En Platinum, un LLM te répond directement à partir du cours et du web, avec les sources citées."
      />
      <FormulaireQuestion />
    </>
  );
}
