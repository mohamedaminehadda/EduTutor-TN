export type Langue = "fr" | "ar" | "tn";

export const NOMS_LANGUES: Record<Langue, string> = {
  fr: "Français",
  ar: "Arabe",
  tn: "Tunisien",
};

export type Source = {
  id: string;
  chapitre: string;
  titreChapitre: string;
  numero: number;
  titre: string;
  extrait: string;
  // cours : diapositive du module (par défaut). web : page trouvée sur le web (Platinum).
  origine?: "cours" | "web";
  // Adresse de la page, pour les sources web.
  url?: string;
};

// bronze : BM25 et extraction. silver : recherche dense hybride (et LLM ouvert si disponible).
// gold : notation expliquée et auditée (note sur 20, alignement avec la référence, retour sans invention).
// platinum : réponse directe d'un LLM à partir du cours et du web, avec sources citées (questions).
export type Mode = "bronze" | "silver" | "gold" | "platinum";

// Résumé de la recherche web faite pour une question (Platinum).
export type EtatWeb = {
  // false si le web est désactivé (EDUTUTOR_HORS_LIGNE) ou si aucun moteur n'a répondu.
  disponible: boolean;
  moteurs: string[];
  trouves: number;
  // Requête réellement envoyée aux moteurs (la question n'est jamais envoyée telle quelle si le LLM l'a reformulée).
  requete: string;
};

export type ReponseQR = {
  // Langue détectée dans la question.
  langue: Langue;
  // Langue dans laquelle `reponse` est réellement écrite : celle de la question, sauf si la
  // diapositive n'a pas de traduction (alors fr, le cours étant en français).
  langueReponse?: Langue;
  abstention: boolean;
  reponse: string;
  sources: Source[];
  mode?: Mode;
  // true si la réponse a été rédigée par le LLM ouvert, false si extraite du cours.
  llm?: boolean;
  // Silver demandé mais indisponible (modèle non chargé) : la réponse vient de Bronze.
  repli?: boolean;
  // Platinum : true si au moins une source citée vient du web.
  web?: boolean;
  etatWeb?: EtatWeb;
};

export type QuestionQuiz = {
  // regles : texte à trous (Bronze). llm : question rédigée par le LLM ouvert puis filtrée (Silver).
  origine?: "regles" | "llm";
  id: string;
  enonce: string;
  choix: string[];
  reponse: string;
  notion: string;
  chapitre: string;
  source: string;
};

export type ResultatNotation = {
  langue: Langue;
  note: number;
  sur: number;
  similarite: number;
  couverture: number;
  presentes: string[];
  manquantes: string[];
  retour: string;
  reference: string;
  mode?: Mode;
  // Version demandée mais indisponible (modèle non chargé) : la note vient d'une version inférieure.
  repli?: boolean;
  // Version qui avait été demandée quand `repli` est vrai (Silver si absent).
  modeDemande?: Mode;
  // true si le retour a été rédigé par le LLM ouvert.
  llm?: boolean;
  // Similarité cosinus de l'encodeur entre la réponse et la référence (Silver).
  similariteDense?: number;
  // Gold : pourquoi cette note.
  explicationGold?: ExplicationGold;
};

export type ExplicationGold = {
  encodeur: string;
  // Part des éléments de la référence retrouvés dans la réponse.
  couverture: number;
  couverts: { reference: string; etudiant: string; similarite: number }[];
  manquants: string[];
  // Passages de la réponse sans équivalent dans la référence : à vérifier, pas forcément faux.
  nonRetrouves: string[];
  // Effet du retrait de chaque phrase de la réponse sur la note (points sur 20 ; > 0 : la phrase aide).
  occlusion: { unite: string; delta: number }[];
  // Note moyenne de départ puis part de chaque variable, en points sur 20.
  base: number;
  contributions: { nom: string; points: number }[];
};
