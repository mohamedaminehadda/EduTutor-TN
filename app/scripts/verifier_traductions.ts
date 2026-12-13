import { DIAPOSITIVES } from "../src/lib/corpus";
import { verifierTraductions } from "../src/lib/traductions";

// Vérifie que chaque diapositive du cours a sa traduction arabe et tunisienne, avec le même nombre
// de phrases que l'original (la phrase n de la traduction répond à la phrase n du cours).
// À lancer après avoir modifié data/cours.json ou data/traductions.json. Usage : npm run verifier:traductions

const problemes = verifierTraductions(DIAPOSITIVES);
if (problemes.length > 0) {
  console.error(`${problemes.length} problème(s) :\n${problemes.map((p) => `  - ${p}`).join("\n")}`);
  process.exit(1);
}
console.log(`${DIAPOSITIVES.length} diapositives : traductions arabe et tunisienne complètes et alignées.`);
