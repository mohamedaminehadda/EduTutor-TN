"""gold_lib.py : briques réutilisables du palier Gold d'EduTutor TN.

Utilisé par le notebook Gold (audit, biais, explicabilité) ET par l'interface
(notation + explication d'une réponse d'étudiant).

Aucune dépendance à Kaggle : `embed_fn` est une fonction `list[str] -> np.ndarray`
(embeddings normalisés) fournie par l'appelant.
"""
import re
import unicodedata

import numpy as np
import pandas as pd
from scipy.stats import spearmanr
from sklearn.metrics import cohen_kappa_score


# --------------------------------------------------------------------------
# Texte et langue
# --------------------------------------------------------------------------
def strip_acc(s):
    return "".join(c for c in unicodedata.normalize("NFD", str(s)) if unicodedata.category(c) != "Mn")


_STOP_RAW = """a à au aux avec ce ces cette cet dans de des du elle en et est il ils je la le les leur leurs lui ma mais me même
mes moi mon ne nos notre nous on ou par pas pour qu que qui sa se ses son sur ta te tes toi ton tu un une vos votre vous
c d j l m n s t y été être sont ont the of and is are to in for on with as by that this it an be or"""
FR_STOP = sorted({strip_acc(w) for w in _STOP_RAW.split()})

# mots "méta" des retours (ne comptent pas comme affirmations sur le cours)
META_WORDS = {strip_acc(w) for w in """juste justes manque manquent manquant faux fausse fausses correct correcte correctes
reponse reponses etudiant etudiante reference references mentionne mentionnent mentionnee definition elements element retrouve
retrouves retrouvee verifier note question cours partie parties attribuee ajouter preciser omis omise omises souligne
importance exemple exemples comme ainsi donc aussi plus moins tres bien apres passage passages
    العناصر المغطاة المرجع ينقص يرجى التحقق موجود الموجودة""".split()}

_TN_WORDS = {"chnowa", "chnouwa", "chnia", "chneya", "shnowa", "barcha", "famma", "fama", "kifech", "kifah", "aleh",
             "mta3", "mte3", "ya3ni", "yaani", "lazem", "lazim", "hethi", "hedhi", "hedha", "hetha", "mouch", "mech",
             "bech", "besh", "3lech", "3ala", "7aja", "9olt", "nheb", "tnajem", "ken", "kima"}
_TECH_DIGIT_WORDS = {"word2vec", "doc2vec", "seq2seq", "log2", "h2o", "utf8", "bert2"}


def detect_lang(t):
    """Heuristique : script arabe -> 'ar' ; arabizi / mots tunisiens en lettres latines -> 'tn' ; sinon 'fr'.
    Une colonne `lang` renseignée à la main prime toujours sur cette heuristique."""
    t = str(t)
    if re.search(r"[\u0600-\u06FF]", t):
        return "ar"
    toks = re.findall(r"[a-z0-9']+", t.lower())
    if any(w in _TN_WORDS for w in toks):
        return "tn"
    for w in toks:
        if len(w) >= 4 and w not in _TECH_DIGIT_WORDS and re.fullmatch(r"[a-z]*[3579][a-z]+|[a-z]+[3579][a-z]*", w):
            return "tn"
    return "fr"


def words(t):
    return re.findall(r"\w+", strip_acc(str(t).lower()))


def content_words(t, min_len=4):
    return {w for w in words(t) if len(w) >= min_len and w not in FR_STOP}


# --------------------------------------------------------------------------
# Métriques et statistiques
# --------------------------------------------------------------------------
def metrics(y, p):
    y, p = np.asarray(y, float), np.clip(np.asarray(p, float), 0, 20)
    rho = spearmanr(y, p)[0] if np.unique(p).size > 1 and np.unique(y).size > 1 else float("nan")
    kappa = cohen_kappa_score(np.round(y / 4).astype(int), np.round(p / 4).astype(int),
                              weights="quadratic", labels=list(range(6)))
    return {"spearman": float(rho), "kappa_w": float(kappa), "MAE": float(np.abs(y - p).mean())}


def group_folds(groups, k, seed):
    """Affecte chaque groupe (= question) à un pli : aucune question n'est à la fois en train et en test."""
    ug = np.array(sorted(set(map(str, groups))))
    rng = np.random.default_rng(seed)
    rng.shuffle(ug)
    fold_of = {g: i % k for i, g in enumerate(ug)}
    return np.array([fold_of[str(g)] for g in groups])


def bootstrap_ci(fn, n, B=1000, seed=0, alpha=0.05):
    """IC bootstrap (percentiles) d'une statistique fn(indices)."""
    rng = np.random.default_rng(seed)
    vals = []
    for _ in range(B):
        v = fn(rng.integers(0, n, n))
        if v == v:  # ignore NaN
            vals.append(v)
    if not vals:
        return (float("nan"), float("nan"))
    lo, hi = np.percentile(vals, [100 * alpha / 2, 100 * (1 - alpha / 2)])
    return (float(lo), float(hi))


# --------------------------------------------------------------------------
# Correcteur à base de features (robuste en petit échantillon)
# --------------------------------------------------------------------------
FEATURE_NAMES = ["cos_ref", "cos_question", "tfidf_ref", "couverture_lex", "precision_lex", "log_ratio_longueur"]
NO_LEN = [0, 1, 2, 3, 4]          # toutes les features sauf la longueur
ALL_FEATS = list(range(len(FEATURE_NAMES)))


def featurize(df, embed_fn, vectorizer):
    s = df["student_answer"].astype(str).tolist()
    r = df["reference_answer"].astype(str).tolist()
    q = df["question"].astype(str).tolist() if "question" in df else [""] * len(s)
    es, er, eq = np.asarray(embed_fn(s)), np.asarray(embed_fn(r)), np.asarray(embed_fn(q))
    cos_sr = (es * er).sum(1)
    cos_sq = (es * eq).sum(1)
    tf = np.asarray(vectorizer.transform(s).multiply(vectorizer.transform(r)).sum(1)).ravel()
    cov, prec, lr = [], [], []
    for a, b in zip(s, r):
        ca, cb = content_words(a), content_words(b)
        inter = len(ca & cb)
        cov.append(inter / max(1, len(cb)))
        prec.append(inter / max(1, len(ca)))
        lr.append(np.log1p(len(words(a))) - np.log1p(len(words(b))))
    return np.c_[cos_sr, cos_sq, tf, cov, prec, lr].astype(float)


# --------------------------------------------------------------------------
# Perturbations à contenu égal (test de biais de longueur)
# --------------------------------------------------------------------------
FILLER = {
    "fr": " Pour résumer, il s'agit d'une notion importante du cours que l'on retrouve dans plusieurs chapitres et qui mérite d'être bien comprise.",
    "ar": " باختصار، هذه فكرة مهمة في الدرس وتتكرر في عدة فصول ومن الضروري فهمها جيدا.",
    "tn": " Bech nlakhes, hedhi fekra mouhema barcha fi el cours w lazem net-fahmouha mlih.",  # à faire relire par un locuteur
}


def perturb(df, kind):
    """kind = 'pad' (ajout de phrases creuses) ou 'dup' (réponse répétée) : le contenu informatif ne change pas."""
    d = df.copy()
    if "lang" not in d:
        d["lang"] = d["student_answer"].map(detect_lang)
    if kind == "pad":
        d["student_answer"] = [a.rstrip() + FILLER.get(l, FILLER["fr"]) * 2 for a, l in zip(d["student_answer"], d["lang"])]
    elif kind == "dup":
        d["student_answer"] = [a.strip() + " " + a.strip() for a in d["student_answer"]]
    else:
        raise ValueError(kind)
    return d


# --------------------------------------------------------------------------
# Explicabilité : alignement unité par unité avec la référence
# --------------------------------------------------------------------------
def split_units(text, max_words=14):
    out = []
    for p in re.split(r"(?<=[\.\!\?؟;:])\s+|\n+", str(text).strip()):
        p = p.strip(" -•\t")
        if len(p) < 3:
            continue
        if len(words(p)) > max_words:
            out += [c.strip() for c in re.split(r"\s*[,،]\s*|\s+(?:et|ou|and|و)\s+", p) if len(c.strip()) >= 3]
        else:
            out.append(p)
    return out


def align(student, reference, embed_fn):
    R, S = split_units(reference), split_units(student)
    if not R or not S:
        return R, S, np.zeros((len(R), len(S)))
    return R, S, np.asarray(embed_fn(R)) @ np.asarray(embed_fn(S)).T


def explain_from_sim(R, S, sim, tau_cov=0.80, tau_sup=0.77):
    if sim.size == 0:
        return {"coverage": 0.0, "mean_sim": 0.0, "covered": [], "missing": list(R), "unsupported": list(S)}
    cmax, smax = sim.max(1), sim.max(0)
    covered = [{"reference": R[i], "student": S[int(sim[i].argmax())], "sim": float(cmax[i])}
               for i in range(len(R)) if cmax[i] >= tau_cov]
    missing = [R[i] for i in range(len(R)) if cmax[i] < tau_cov]
    unsupported = [S[j] for j in range(len(S)) if smax[j] < tau_sup]
    return {"coverage": len(covered) / len(R), "mean_sim": float(cmax.mean()),
            "covered": covered, "missing": missing, "unsupported": unsupported}


def render_feedback(exp, lang="fr", max_items=3):
    """Retour déterministe : ne cite que la référence (éléments manquants) et la réponse de l'étudiant
    (passages non retrouvés) -> aucune affirmation inventée."""
    n_cov, n = len(exp["covered"]), len(exp["covered"]) + len(exp["missing"])
    q = lambda xs: " | ".join(f"« {x} »" for x in xs[:max_items])
    if lang == "ar":
        lines = [f"العناصر المغطاة من المرجع: {n_cov}/{n}."]
        if exp["missing"]:
            lines.append("ما ينقص (من المرجع): " + q(exp["missing"]))
        if exp["unsupported"]:
            lines.append("غير موجود في المرجع (يرجى التحقق): " + q(exp["unsupported"]))
    else:
        lines = [f"Éléments de la référence retrouvés : {n_cov}/{n}."]
        if exp["missing"]:
            lines.append("Ce qui manque (d'après la référence) : " + q(exp["missing"]))
        if exp["unsupported"]:
            lines.append("Passages non retrouvés dans la référence (à vérifier) : " + q(exp["unsupported"]))
    return "\n".join(lines)


def ungrounded_ratio(feedback, *contexts, min_len=5):
    """Part des mots de contenu du retour absents du contexte (question/référence/réponse).
    Détecteur bon marché : un ratio élevé signale un retour potentiellement non fidèle."""
    ctx = set()
    for c in contexts:
        ctx |= {w for w in words(c)}
    toks = [w for w in words(feedback) if len(w) >= min_len and w not in FR_STOP and w not in META_WORDS]
    if not toks:
        return 0.0
    return float(np.mean([w not in ctx for w in toks]))


# --------------------------------------------------------------------------
# Objet à brancher dans l'interface
# --------------------------------------------------------------------------
def make_embed_fn(model_name="intfloat/multilingual-e5-base", device=None):
    """Construit embed_fn (préfixe 'query: ' pour E5)."""
    from sentence_transformers import SentenceTransformer
    m = SentenceTransformer(model_name, device=device)
    is_e5 = "e5" in model_name.lower()
    return lambda texts: m.encode([("query: " + t) if is_e5 else t for t in texts],
                                  normalize_embeddings=True, batch_size=32)


class GoldGrader:
    """Note une réponse et l'explique.

        gg = GoldGrader("gold_results/grader_gold.joblib", make_embed_fn())
        out = gg.grade(student, reference, question)
        out -> {score, lang, coverage, covered, missing, unsupported, feedback, occlusion}
    """

    def __init__(self, bundle_path, embed_fn):
        import joblib
        b = joblib.load(bundle_path)
        self.model, self.cols, self.vectorizer = b["model"], b["cols"], b["vectorizer"]
        self.tau_cov, self.tau_sup = b["tau_cov"], b["tau_sup"]
        self.embed_fn = embed_fn

    def _predict_df(self, df):
        F = featurize(df, self.embed_fn, self.vectorizer)
        return np.clip(self.model.predict(F[:, self.cols]) * 20, 0, 20)

    def occlusion(self, student, reference, question=""):
        """Effet de chaque unité de la réponse sur la note (delta > 0 : l'unité fait monter la note)."""
        U = split_units(student)
        if len(U) < 2:
            return []
        rows = [{"question": question, "reference_answer": reference, "student_answer": " ".join(U)}]
        rows += [{"question": question, "reference_answer": reference, "student_answer": " ".join(U[:k] + U[k + 1:])}
                 for k in range(len(U))]
        p = self._predict_df(pd.DataFrame(rows))
        return [{"unit": U[k], "delta": float(p[0] - p[k + 1])} for k in range(len(U))]

    def grade(self, student, reference, question="", lang=None):
        lang = lang or detect_lang(student)
        df = pd.DataFrame([{"question": question, "reference_answer": reference, "student_answer": student}])
        score = float(self._predict_df(df)[0])
        R, S, sim = align(student, reference, self.embed_fn)
        exp = explain_from_sim(R, S, sim, self.tau_cov, self.tau_sup)
        return {"score": round(score, 1), "lang": lang, "coverage": exp["coverage"], "covered": exp["covered"],
                "missing": exp["missing"], "unsupported": exp["unsupported"],
                "feedback": render_feedback(exp, lang), "occlusion": self.occlusion(student, reference, question)}
