// Télécharge une seule fois l'encodeur Gold dans ./modeles (même modèle que le notebook, lu dans data/modele_gold.json).
// Usage : npm run modele:gold
import { readFileSync } from "node:fs";
import path from "node:path";
import { encoderGold, dtypeGold, nomTransformersJs } from "../src/lib/nlp/goldEncodeur";

async function main() {
  const chemin = path.resolve(process.cwd(), "data", "modele_gold.json");
  const { encodeur } = JSON.parse(readFileSync(chemin, "utf8")) as { encodeur: string };

  console.log(`Téléchargement de ${nomTransformersJs(encodeur)} (${dtypeGold()}) dans ./modeles ...`);
  const vecteurs = await encoderGold(encodeur, ["test"]);
  if (!vecteurs) {
    console.error("Échec : modèle introuvable ou réseau indisponible.");
    process.exit(1);
  }
  console.log(`OK : encodeur Gold prêt (dimension ${vecteurs[0].length}).`);
}

main();
