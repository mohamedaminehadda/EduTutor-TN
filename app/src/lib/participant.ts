// Identifiant anonyme de la mini-étude : tiré au hasard et gardé dans le navigateur de l'étudiant.
// Il ne contient et ne permet de retrouver aucune information personnelle.
export function identifiantParticipant(): string {
  try {
    const existant = window.localStorage.getItem("edututor-participant");
    if (existant && /^[A-Za-z0-9-]{8,64}$/.test(existant)) return existant;
    const nouveau = crypto.randomUUID();
    window.localStorage.setItem("edututor-participant", nouveau);
    return nouveau;
  } catch {
    // Stockage refusé (navigation privée) : un identifiant valable pour cette page seulement.
    return crypto.randomUUID();
  }
}
