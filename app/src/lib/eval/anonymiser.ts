// Platinum : retire d'un texte les motifs d'identifiants (e-mail, adresse web, téléphone, pseudonyme).
// Les NOMS de personnes ne sont pas détectables automatiquement : une relecture humaine reste obligatoire.

const MOTIFS: [string, RegExp][] = [
  ["EMAIL", /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g],
  ["URL", /\bhttps?:\/\/\S+|\bwww\.\S+/g],
  ["TEL", /(?:\+?\d[\s.-]?){8,}/g],
  ["PSEUDO", /(?<![\w.])@[A-Za-z0-9_]{3,}/g],
];

// `compteurs` (facultatif) reçoit le nombre de remplacements par type.
export function anonymiserTexte(texte: string, compteurs: Record<string, number> = {}): string {
  return MOTIFS.reduce(
    (courant, [nom, motif]) =>
      courant.replace(motif, () => {
        compteurs[nom] = (compteurs[nom] ?? 0) + 1;
        return `[${nom}]`;
      }),
    texte,
  );
}
