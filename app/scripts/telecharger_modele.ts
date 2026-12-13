import { DIMENSION, MODELE, encoder } from "../src/lib/nlp/embeddings";

// Télécharge l'encodeur multilingue dans ./modeles (une seule fois, environ 130 Mo),
// puis vérifie qu'il fonctionne. Usage : npm run modele

async function main() {
  console.log(`Chargement de ${MODELE}…`);
  const debut = Date.now();
  const vecteurs = await encoder(["Qu'est-ce que la tokenisation ?", "ما هي الهلوسة ؟"], "query");
  if (!vecteurs || vecteurs[0].length !== DIMENSION) {
    console.error("Échec : modèle introuvable. Vérifie ta connexion internet puis relance npm run modele.");
    process.exit(1);
  }
  console.log(`Encodeur prêt (${DIMENSION} dimensions, ${Math.round((Date.now() - debut) / 1000)} s). Silver est actif.`);
}

main();
