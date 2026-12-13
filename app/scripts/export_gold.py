#!/usr/bin/env python3
"""Exporte les résultats du notebook Gold vers l'interface Next.js.

À lancer après l'exécution complète du notebook (sur Kaggle ou en local), avec le dossier gold_results/ :

    python scripts/export_gold.py --gold-dir chemin/vers/gold_results --ui .

Produit :
  data/modele_gold.json   correcteur (Ridge + TF-IDF + seuils d'alignement), lu par src/lib/nlp/notationGold.ts
  data/audit_gold.json    summary_gold.json nettoyé (NaN -> null), lu par la page /audit
  public/audit/*.png      figures de biais
Aucun chiffre n'est écrit à la main : tout vient des fichiers du notebook.
"""
import argparse
import json
import math
import shutil
from pathlib import Path

import joblib
import numpy as np

FEATURE_NAMES = ["cos_ref", "cos_question", "tfidf_ref", "couverture_lex", "precision_lex", "log_ratio_longueur"]


def propre(o):
    """Rend l'objet sérialisable en JSON strict : types numpy -> Python, NaN/inf -> null."""
    if isinstance(o, dict):
        return {str(k): propre(v) for k, v in o.items()}
    if isinstance(o, (list, tuple)):
        return [propre(v) for v in o]
    if isinstance(o, np.ndarray):
        return propre(o.tolist())
    if isinstance(o, np.generic):
        return propre(o.item())
    if isinstance(o, float) and not math.isfinite(o):
        return None
    return o


def exporter_modele(bundle_path: Path, sortie: Path):
    b = joblib.load(bundle_path)
    pipe, cols, vec = b["model"], [int(c) for c in b["cols"]], b["vectorizer"]
    scaler, ridge = pipe.steps[0][1], pipe.steps[-1][1]

    if getattr(vec, "norm", "l2") != "l2" or getattr(vec, "strip_accents", None) != "unicode" or not vec.lowercase:
        raise SystemExit("Le TfidfVectorizer n'a pas les réglages attendus (l2, strip_accents='unicode', lowercase).")
    if len(cols) != len(scaler.mean_) or len(cols) != len(ridge.coef_):
        raise SystemExit("Incohérence entre les colonnes retenues, le scaler et le Ridge.")

    modele = {
        "version": 1,
        "encodeur": b.get("embedder", "intfloat/multilingual-e5-base"),
        "config": b.get("config", ""),
        "cols": cols,
        "noms_variables": [FEATURE_NAMES[c] for c in cols],
        "scaler": {"mean": scaler.mean_.tolist(), "scale": scaler.scale_.tolist()},
        "ridge": {"coef": np.ravel(ridge.coef_).tolist(), "intercept": float(np.ravel(ridge.intercept_)[0])},
        "tfidf": {
            "vocabulaire": {t: int(i) for t, i in vec.vocabulary_.items()},
            "idf": vec.idf_.tolist(),
            "mots_vides": sorted(vec.stop_words) if vec.stop_words else [],
            "ngrammes": list(vec.ngram_range),
            "sublineaire": bool(vec.sublinear_tf),
        },
        "tau_cov": float(b["tau_cov"]),
        "tau_sup": float(b["tau_sup"]),
    }
    sortie.write_text(json.dumps(propre(modele), ensure_ascii=False), encoding="utf-8")
    print(f"modèle écrit : {sortie} ({sortie.stat().st_size // 1024} Ko) | config = {modele['config']} | encodeur = {modele['encodeur']}")


def exporter_audit(gold_dir: Path, data_dir: Path, public_dir: Path):
    # json.load accepte NaN (écrit par le notebook) ; on le convertit en null pour le navigateur.
    resume = json.loads((gold_dir / "summary_gold.json").read_text(encoding="utf-8"))
    figures = []
    figs = gold_dir / "figs"
    if figs.exists():
        (public_dir / "audit").mkdir(parents=True, exist_ok=True)
        for png in sorted(figs.glob("*.png")):
            shutil.copy(png, public_dir / "audit" / png.name)
            figures.append(png.name)
    (data_dir / "audit_gold.json").write_text(
        json.dumps(propre({**resume, "figures": figures}), ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print(f"audit écrit : {data_dir / 'audit_gold.json'} | sections : {', '.join(resume.keys())} | figures : {figures}")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--gold-dir", required=True, help="dossier gold_results/ produit par le notebook")
    ap.add_argument("--ui", default=".", help="racine du projet Next.js")
    a = ap.parse_args()
    gold, ui = Path(a.gold_dir), Path(a.ui)
    (ui / "data").mkdir(exist_ok=True)
    exporter_modele(gold / "grader_gold.joblib", ui / "data" / "modele_gold.json")
    if (gold / "summary_gold.json").exists():
        exporter_audit(gold, ui / "data", ui / "public")
    else:
        print("summary_gold.json introuvable : la page /audit restera vide.")


if __name__ == "__main__":
    main()
