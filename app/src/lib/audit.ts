import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

// Résultats de l'audit Gold : data/audit_gold.json, écrit par scripts/export_gold.py à partir de
// summary_gold.json du notebook. Rien n'est écrit en dur : la page /audit affiche ce que le notebook a mesuré.

const CHEMIN = path.resolve(process.cwd(), "data", "audit_gold.json");

export type Enregistrement = Record<string, string | number | boolean | null>;
export type Audit = Record<string, unknown> & { figures?: string[] };

export function auditDisponible(): boolean {
  return existsSync(CHEMIN);
}

export function lireAudit(): Audit | null {
  if (!existsSync(CHEMIN)) return null;
  try {
    return JSON.parse(readFileSync(CHEMIN, "utf8")) as Audit;
  } catch (erreur) {
    console.error("Audit Gold : data/audit_gold.json illisible :", (erreur as Error).message);
    return null;
  }
}
