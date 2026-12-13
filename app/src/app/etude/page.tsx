import { Titre } from "@/components/Titre";
import { QuestionnaireEtude } from "./QuestionnaireEtude";

export default function PageEtude() {
  return (
    <>
      <Titre
        titre="Mini-étude d'utilité"
        description="Aide-nous à mesurer si EduTutor TN te sert vraiment. Utilise d'abord la page Questions (quelques questions sur le cours), puis réponds ici."
      />
      <QuestionnaireEtude />
    </>
  );
}
