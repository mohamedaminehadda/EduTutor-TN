// Ch9 : recherche lexicale BM25.

export class IndexBM25 {
  private readonly frequences: Map<string, number>[];
  private readonly longueurs: number[];
  private readonly longueurMoyenne: number;
  private readonly documentsParTerme = new Map<string, number>();

  constructor(
    documents: string[][],
    private readonly k1 = 1.5,
    private readonly b = 0.75,
  ) {
    this.longueurs = documents.map((termes) => termes.length);
    this.longueurMoyenne = this.longueurs.reduce((a, b) => a + b, 0) / documents.length;
    this.frequences = documents.map((termes) => {
      const frequence = new Map<string, number>();
      for (const terme of termes) frequence.set(terme, (frequence.get(terme) ?? 0) + 1);
      for (const terme of frequence.keys()) {
        this.documentsParTerme.set(terme, (this.documentsParTerme.get(terme) ?? 0) + 1);
      }
      return frequence;
    });
  }

  idf(terme: string): number {
    const df = this.documentsParTerme.get(terme) ?? 0;
    return Math.log(1 + (this.frequences.length - df + 0.5) / (df + 0.5));
  }

  connait(terme: string): boolean {
    return this.documentsParTerme.has(terme);
  }

  contient(indice: number, terme: string): boolean {
    return this.frequences[indice].has(terme);
  }

  chercher(termes: string[], limite = 5): { indice: number; score: number }[] {
    return this.frequences
      .map((frequence, indice) => {
        const normeLongueur = 1 - this.b + this.b * (this.longueurs[indice] / this.longueurMoyenne);
        const score = termes.reduce((total, terme) => {
          const tf = frequence.get(terme) ?? 0;
          return total + (this.idf(terme) * tf * (this.k1 + 1)) / (tf + this.k1 * normeLongueur);
        }, 0);
        return { indice, score };
      })
      .filter((resultat) => resultat.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, limite);
  }
}
