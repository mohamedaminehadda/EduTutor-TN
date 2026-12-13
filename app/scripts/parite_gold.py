#!/usr/bin/env python3
"""Cas de référence pour vérifier que le correcteur TypeScript donne les mêmes notes que le notebook.

    python scripts/parite_gold.py --gold-dir gold_results --csv eval/grading_test.csv --ui . [--n 12]

Écrit data/parite_gold.json (note Python de GoldGrader sur n réponses réelles).
Puis, côté interface :  npm run verifier:gold
Nécessite gold_lib.py (dans gold_results/) et sentence-transformers.
"""
import argparse
import json
import sys
from pathlib import Path

import pandas as pd


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--gold-dir", required=True)
    ap.add_argument("--csv", required=True, help="grading_test.csv")
    ap.add_argument("--ui", default=".")
    ap.add_argument("--n", type=int, default=12)
    a = ap.parse_args()
    gold = Path(a.gold_dir)
    sys.path.insert(0, str(gold))
    import gold_lib as gl

    gg = gl.GoldGrader(str(gold / "grader_gold.joblib"), gl.make_embed_fn())
    df = pd.read_csv(a.csv).dropna(subset=["student_answer", "reference_answer", "question"])
    df = df.sample(min(a.n, len(df)), random_state=0)
    cas = []
    for r in df.itertuples():
        out = gg.grade(str(r.student_answer), str(r.reference_answer), str(r.question))
        cas.append({"question": str(r.question), "reference": str(r.reference_answer), "reponse": str(r.student_answer),
                    "langue": out["lang"], "note_python": out["score"], "retour_python": out["feedback"]})
    (Path(a.ui) / "data" / "parite_gold.json").write_text(json.dumps(cas, ensure_ascii=False, indent=1), encoding="utf-8")
    print(len(cas), "cas écrits dans data/parite_gold.json")


if __name__ == "__main__":
    main()
