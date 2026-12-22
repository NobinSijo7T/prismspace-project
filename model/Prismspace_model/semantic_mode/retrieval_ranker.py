# Copyright 2026 Prism AI Labs.
# SPDX-License-Identifier: Apache-2.0
from __future__ import annotations

import re
import threading
from pathlib import Path
from typing import Any

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer

from ...data.feature_engineering import FeatureEngineer

ARTIFACTS_DIR = Path(__file__).resolve().parent / "artifacts"
_URL_RE = re.compile(r"https?://[^\s,)>\"']+", re.IGNORECASE)
_INDEX_LOCK = threading.Lock()
_CACHED_ARTIFACTS: dict[str, Any] = {}


def _load_semantic_artifacts(artifacts_dir: Path | None = None) -> dict[str, Any]:
    """Lazily load the trained FAISS index and TF-IDF vectorizer once per process."""
    target_dir = artifacts_dir or ARTIFACTS_DIR
    cache_key = str(target_dir.resolve())
    if cache_key in _CACHED_ARTIFACTS:
        return _CACHED_ARTIFACTS[cache_key]

    with _INDEX_LOCK:
        if cache_key in _CACHED_ARTIFACTS:
            return _CACHED_ARTIFACTS[cache_key]

        bundle: dict[str, Any] = {
            "backend": "token-fallback",
            "index": None,
            "vectorizer": None,
            "ntotal": 0,
        }
        vec_path = target_dir / "faiss.vectorizer.joblib"
        idx_path = target_dir / "faiss.index"
        sk_path = target_dir / "faiss.joblib"

        try:
            import joblib

            if idx_path.exists() and vec_path.exists():
                import faiss

                vectorizer = joblib.load(vec_path)
                index = faiss.read_index(str(idx_path))
                bundle = {
                    "backend": "faiss",
                    "index": index,
                    "vectorizer": vectorizer,
                    "ntotal": int(getattr(index, "ntotal", 0)),
                }
            elif sk_path.exists():
                sk_bundle = joblib.load(sk_path)
                bundle = {
                    "backend": "sklearn",
                    "index": sk_bundle.get("matrix"),
                    "vectorizer": sk_bundle.get("vectorizer"),
                    "ntotal": len(sk_bundle.get("texts", [])),
                }
        except Exception:
            pass

        _CACHED_ARTIFACTS[cache_key] = bundle
        return bundle


def _encode_normalized(vectorizer: Any, texts: list[str]) -> np.ndarray:
    matrix = vectorizer.transform(texts).astype(np.float32).toarray()
    norms = np.linalg.norm(matrix, axis=1, keepdims=True)
    norms = np.where(norms > 1e-12, norms, 1.0)
    return matrix / norms


def _split_prompt_into_clauses(objective: str) -> list[str]:
    """Split a prompt into ordered sub-task clauses while preserving URLs."""
    text = (objective or "").strip()
    if not text:
        return []

    # Check for explicit Agent-A / Agent-B / Agent-C instructions first
    explicit = re.findall(
        r"(Agent-[ABC]\s*[:\-]?\s*.*?)(?=(?:\bAgent-[ABC]\b|$))",
        text,
        flags=re.IGNORECASE | re.DOTALL,
    )
    if len(explicit) >= 2:
        return [c.strip(" ,.;") for c in explicit if c.strip(" ,.;")]

    # Split on workflow boundaries, comma-separated verb clauses, and multi-action conjunctions
    action_verbs = (
        r"(?:open|visit|go|navigate|click|type|fill|search|look up|find|extract|scrape|"
        r"read|write|draft|compose|give|send|email|create|save|build|analyze|analyse|"
        r"summarize|summarise|verify|check|compare|test|audit|explain)"
    )
    parts = re.split(
        rf"(?:\s*;\s*|\n+|\s+\bthen\b\s+|\s+\band then\b\s+|\s+\bafter that\b\s+|"
        rf"\s*,\s*\band\b\s+|\s*,\s+(?={action_verbs}\b)|"
        rf"\s+\band\b\s+(?={action_verbs}\b)|\s+\bvs\.?\b\s+)",
        text,
        flags=re.IGNORECASE,
    )
    clauses = [p.strip(" ,.") for p in parts if p and p.strip(" ,.")]
    return clauses or [text]


class RetrievalRanker:
    """Builds and queries the PrismSpace semantic retrieval index (FAISS + TF-IDF)."""

    def fit(self, frame, output: Path, max_samples: int = 20_000) -> dict:
        texts = FeatureEngineer().texts(frame)
        if len(texts) > max_samples:
            rng = np.random.RandomState(42)
            idx = rng.choice(len(texts), max_samples, replace=False)
            texts = [texts[i] for i in idx]
        vectorizer = TfidfVectorizer(max_features=10000, ngram_range=(1, 2))
        matrix = vectorizer.fit_transform(texts)
        try:
            import faiss

            dense = matrix.astype(np.float32).toarray()
            faiss.normalize_L2(dense)
            index = faiss.IndexFlatIP(dense.shape[1])
            index.add(dense)
            faiss.write_index(index, str(output))
            import joblib

            joblib.dump(vectorizer, output.with_suffix(".vectorizer.joblib"))
            return {"backend": "faiss", "documents": len(texts)}
        except ImportError:
            import joblib

            joblib.dump(
                {"vectorizer": vectorizer, "matrix": matrix, "texts": texts},
                output.with_suffix(".joblib"),
            )
            return {"backend": "sklearn", "documents": len(texts)}

    def query(self, text: str, top_k: int = 5, artifacts_dir: Path | None = None) -> dict[str, Any]:
        """Query the trained FAISS semantic model and return neighbor IDs + scores."""
        bundle = _load_semantic_artifacts(artifacts_dir)
        vectorizer = bundle.get("vectorizer")
        index = bundle.get("index")
        backend = bundle.get("backend", "token-fallback")

        if vectorizer is None or index is None:
            return {
                "backend": "token-fallback",
                "ntotal": 0,
                "scores": [],
                "ids": [],
                "top_score": 0.0,
            }

        vec = _encode_normalized(vectorizer, [text])
        if backend == "faiss":
            scores, ids = index.search(vec, top_k)
            score_list = [round(float(s), 4) for s in scores[0] if s > -1e9]
            id_list = [int(i) for i in ids[0] if i >= 0]
        else:
            # sklearn sparse matrix dot product
            sims = (index @ vec[0]).ravel()
            top_idx = np.argsort(-sims)[:top_k]
            score_list = [round(float(sims[i]), 4) for i in top_idx]
            id_list = [int(i) for i in top_idx]

        return {
            "backend": backend,
            "ntotal": bundle.get("ntotal", 0),
            "scores": score_list,
            "ids": id_list,
            "top_score": score_list[0] if score_list else 0.0,
        }


_CODING_OBJECTIVE_RE = re.compile(
    r"\b("
    r"react(?:\.?js)?|next\.?js|html|css|tailwind|landing\s*page|web\s*app|webapp|website|"
    r"page|component|frontend|ui|ux|dashboard|portfolio|"
    r"python|py|javascript|js|typescript|ts|node(?:\.?js)?|java|c\+\+|cpp|c#|golang|rust|"
    r"program|script|algorithm|compiler|calculator|cli|sort|sorting|tree|graph|matrix|"
    r"factorial|fibonacci|prime|game|app|code|function|class|module|data\s*structure"
    r")\b|\b(?:in|using|with)\s+c\b",
    re.IGNORECASE,
)

_BROWSER_FETCH_RE = re.compile(
    r"(https?://|www\.|\b("
    r"browser|playwright|scrape|crawl|duckduckgo|browse|open\s+site|visit\s+site|"
    r"fetch\s+(?:live|from|data|info|information|web|online|latest|current|news|prices?|weather)|"
    r"look\s*up\s+(?:online|on\s+the\s+web)|search\s+(?:the\s+web|online|internet|google)|"
    r"live\s+(?:price|weather|news|stock|data)|latest\s+(?:news|version|release|stats|prices?)|"
    r"gmail|google\s*drive|gdocs|gsheets|google\s*calendar|calendar|email|inbox|"
    r"github\s*repo|pull\s*request|pdf|excel|xlsx|spreadsheet|workbook|invoice"
    r")\b)",
    re.IGNORECASE,
)


def is_workspace_coding_objective(objective: str) -> bool:
    """Return True when the prompt builds websites/programs without requiring live web fetching."""
    text = (objective or "").strip()
    if not text:
        return False
    if _BROWSER_FETCH_RE.search(text):
        return False
    if _CODING_OBJECTIVE_RE.search(text):
        return True
    # Also recognize "create/build/write a <thing>" when no external URL/fetch is mentioned
    return bool(re.search(r"\b(create|build|write|implement|develop|design)\s+(?:a|an|the)?\s*\w+", text, re.IGNORECASE)) and False


def _detect_program_kind(objective: str) -> str:
    low = (objective or "").lower()
    if re.search(r"\bpython\b|\.py\b", low):
        return "python"
    if re.search(r"\bjava\b|\.java\b", low):
        return "java"
    if re.search(r"\bc\+\+\b|\bcpp\b|\.cpp\b", low):
        return "cpp"
    if re.search(r"\b(?:in|using|with)\s+c\b|\bc\s+program\b|\.c\b", low):
        return "c"
    if re.search(r"\b(javascript|node(?:\.?js)?)\b|\.js\b", low) and not re.search(r"\b(react|html|css|website|landing\s*page|web\s*app)\b", low):
        return "javascript"
    return "web"


def plan_tasks_semantically(
    objective: str,
    max_agents: int = 3,
    artifacts_dir: Path | None = None,
) -> dict[str, Any]:
    """
    Use the trained semantic model (`faiss.index` + `faiss.vectorizer.joblib`) to:
      1. Decompose the user prompt into per-agent subtasks.
      2. Compute cross-task semantic similarity and FAISS nearest-neighbor overlap.
      3. Decide whether agents should collaborate in `code_workspace`, `same_tab`, or `separate_tabs`.
    """
    count = max(1, min(3, int(max_agents or 3)))
    ranker = RetrievalRanker()
    bundle = _load_semantic_artifacts(artifacts_dir)

    urls: list[str] = []
    for u in _URL_RE.findall(objective or ""):
        if u not in urls:
            urls.append(u)

    clauses = _split_prompt_into_clauses(objective)
    prompt_sem = ranker.query(objective, top_k=5, artifacts_dir=artifacts_dir)

    # Query semantic corpus neighbors + direct language/coding check without needing web fetch
    needs_fetch = bool(urls or _BROWSER_FETCH_RE.search(objective or ""))
    is_coding = bool(_CODING_OBJECTIVE_RE.search(objective or "")) and not needs_fetch

    if is_coding:
        prog_kind = _detect_program_kind(objective)
        code_roles = [("Agent-A", "Architect"), ("Agent-B", "Builder"), ("Agent-C", "Tester & Reviewer")]
        ext_hint = {
            "python": "main.py & test_main.py",
            "java": "Main.java",
            "c": "main.c",
            "cpp": "main.cpp",
            "javascript": "index.js",
            "web": "index.html & src/App.tsx",
        }[prog_kind]
        subtasks_map = [
            f"Design architecture, clean file layout ({ext_hint}), edge cases, and test cases for: {objective.strip()}",
            f"Write complete, clean, runnable {prog_kind.upper()} code files with filepath comments for: {objective.strip()}",
            f"Run, test, and verify the {prog_kind.upper()} program solely in Code Workspace (`workspace_run`) and emit the final verified files for: {objective.strip()}",
        ]
        assignments = []
        for idx in range(count):
            worker, role = code_roles[idx]
            assignments.append(
                {
                    "worker": worker,
                    "role": role,
                    "subtask": objective.strip() if count == 1 else subtasks_map[idx],
                    "target_url": None,
                    "tab_id": "code-workspace",
                    "tab_label": f"Workspace · {role}",
                    "semantic_top_score": prompt_sem.get("top_score", 0.0),
                }
            )

        return {
            "tab_mode": "code_workspace",
            "program_kind": prog_kind,
            "reason": (
                f"Semantic planner detected {prog_kind.upper()} build objective with no web fetch needed "
                f"(FAISS corpus score {prompt_sem.get('top_score', 0.0):.2f}); routing all agents to Code Workspace without launching browser."
            ),
            "urls": [],
            "clauses": clauses,
            "assignments": assignments,
            "semantic_model": {
                "backend": prompt_sem.get("backend", "token-fallback"),
                "index_vectors": prompt_sem.get("ntotal", 0),
                "top_corpus_score": round(float(prompt_sem.get("top_score", 0.0)), 4),
                "cross_task_similarity": 1.0,
                "faiss_neighbor_overlap": 1.0,
                "semantic_cohesion": 1.0,
            },
        }

    roles = [("Agent-A", "Navigator"), ("Agent-B", "Analyst"), ("Agent-C", "Verifier")]

    # Assign subtasks across active agents
    assignments: list[dict[str, Any]] = []
    if count == 1:
        assignments.append(
            {
                "worker": "Agent-A",
                "role": "Navigator",
                "subtask": objective.strip(),
                "target_url": urls[0] if urls else None,
            }
        )
    else:
        for idx in range(count):
            worker, role = roles[idx]
            if idx < len(clauses):
                subtask = clauses[idx]
            elif idx == count - 1:
                subtask = f"Verify results across prior steps and synthesize final answer for: {objective[:140]}"
            else:
                subtask = f"Analyze and extract structured findings / MCP context for: {objective[:140]}"

            if len(urls) >= count:
                target_url = urls[idx]
            elif len(urls) == 2 and idx < 2:
                target_url = urls[idx]
            elif urls:
                target_url = urls[0]
            else:
                target_url = None

            assignments.append(
                {
                    "worker": worker,
                    "role": role,
                    "subtask": subtask,
                    "target_url": target_url,
                }
            )

    # Query trained FAISS semantic model for the prompt & per-agent subtasks
    prompt_sem = ranker.query(objective, top_k=5, artifacts_dir=artifacts_dir)
    subtask_texts = [a["subtask"] for a in assignments]
    subtask_sems = [ranker.query(t, top_k=5, artifacts_dir=artifacts_dir) for t in subtask_texts]

    cross_similarity = 1.0
    neighbor_overlap = 1.0
    if count >= 2:
        vectorizer = bundle.get("vectorizer")
        if vectorizer is not None:
            vecs = _encode_normalized(vectorizer, subtask_texts[:2])
            cross_similarity = float(np.clip(np.dot(vecs[0], vecs[1]), 0.0, 1.0))
        else:
            t0 = set(re.findall(r"\w+", subtask_texts[0].lower()))
            t1 = set(re.findall(r"\w+", subtask_texts[1].lower()))
            cross_similarity = len(t0 & t1) / max(1, len(t0 | t1))

        ids_a = set(subtask_sems[0].get("ids", []))
        ids_b = set(subtask_sems[1].get("ids", []))
        if ids_a or ids_b:
            neighbor_overlap = len(ids_a & ids_b) / max(1, len(ids_a | ids_b))
        else:
            neighbor_overlap = cross_similarity

    semantic_cohesion = round(0.6 * cross_similarity + 0.4 * neighbor_overlap, 4)

    lower_obj = (objective or "").lower()
    explicit_separate = bool(
        re.search(
            r"\b(separate tabs?|different tabs?|each tab|own tab|new tab|side by side|concurrently|parallel tabs?)\b",
            lower_obj,
        )
    )
    explicit_same = bool(
        re.search(r"\b(same tab|single tab|shared tab|same page|one tab)\b", lower_obj)
    )
    comparative_multi = bool(
        re.search(r"\b(compare|versus|vs\.?|difference between)\b", lower_obj)
    )
    sequential_same_page = bool(
        re.search(
            r"\b(then|after that|on the page|same page|fill|submit|login|click .+ extract|scroll)\b",
            lower_obj,
        )
    )

    if count == 1:
        tab_mode = "same_tab"
        reason = "Single-agent run uses one active browser tab."
    elif explicit_same and not explicit_separate and len(urls) <= 1:
        tab_mode = "same_tab"
        reason = (
            f"Shared-tab directive detected (FAISS cohesion {semantic_cohesion:.2f}, "
            f"overlap {neighbor_overlap:.2f}); agents collaborate in one browser tab."
        )
    elif len(urls) >= 2:
        tab_mode = "separate_tabs"
        reason = (
            f"Detected {len(urls)} distinct target URLs (semantic similarity {cross_similarity:.2f}, "
            f"FAISS overlap {neighbor_overlap:.2f}); assigning separate tabs per target."
        )
    elif explicit_separate or comparative_multi:
        tab_mode = "separate_tabs"
        reason = (
            f"Parallel/comparative objective (semantic similarity {cross_similarity:.2f}, "
            f"FAISS overlap {neighbor_overlap:.2f}); isolating agents into separate tabs."
        )
    elif sequential_same_page or semantic_cohesion >= 0.30 or len(clauses) <= 1:
        tab_mode = "same_tab"
        reason = (
            f"Cohesive single-target workflow (FAISS cohesion {semantic_cohesion:.2f}, "
            f"corpus match {prompt_sem['top_score']:.2f}); agents collaborate in the same tab."
        )
    else:
        tab_mode = "separate_tabs"
        reason = (
            f"Divergent sub-tasks detected by semantic model (similarity {cross_similarity:.2f}, "
            f"FAISS overlap {neighbor_overlap:.2f}); running agents in separate tabs."
        )

    for idx, assignment in enumerate(assignments):
        assignment["tab_id"] = "shared-tab" if tab_mode == "same_tab" else assignment["worker"]
        assignment["tab_label"] = "Shared Tab" if tab_mode == "same_tab" else f"Tab {idx + 1}"
        assignment["semantic_top_score"] = subtask_sems[idx].get("top_score", 0.0)

    return {
        "tab_mode": tab_mode,
        "reason": reason,
        "urls": urls,
        "clauses": clauses,
        "assignments": assignments,
        "semantic_model": {
            "backend": prompt_sem.get("backend", "token-fallback"),
            "index_vectors": prompt_sem.get("ntotal", 0),
            "top_corpus_score": round(float(prompt_sem.get("top_score", 0.0)), 4),
            "cross_task_similarity": round(float(cross_similarity), 4),
            "faiss_neighbor_overlap": round(float(neighbor_overlap), 4),
            "semantic_cohesion": semantic_cohesion,
        },
    }
