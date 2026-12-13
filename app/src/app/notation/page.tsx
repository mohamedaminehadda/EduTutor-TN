import { Titre } from "@/components/Titre";
import { REFERENCES } from "@/lib/corpus";
import { FormulaireNotation } from "./FormulaireNotation";

export default function PageNotation() {
  const questions = REFERENCES.map(({ id, chapitre, question }) => ({ id, chapitre, question }));
  return (
    <>
      <Titre
        titre="Faire noter une réponse"
        description="Réponds à une question : la note compare ta réponse à la référence du cours."
      />
      <FormulaireNotation questions={questions} />
    </>
  );
}
