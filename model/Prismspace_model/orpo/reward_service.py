# Copyright 2026 Prism AI Labs.
# SPDX-License-Identifier: Apache-2.0
"""
ORPO Reward & Mistake-Avoidance Service
=======================================
Integrates the local ORPO adapter metadata (`model/Prismspace_model/orpo/artifacts`)
into PrismSpace / Agent Swarm as:
  1. A **reward scorer** for validating agent outputs during LangGraph runs.
  2. A **mistake-avoidance memory** that records tool errors, failed checks,
     failed runs, and user-flagged mistakes, then surfaces concise avoidance
     guardrails on future runs with similar prompts.
  3. A **preference pair collector** exporting `{prompt, chosen, rejected}`
     records to `datasets/runtime_preferences.jsonl` in the exact schema
     expected by `train_reward_orpo.py`.

Runs strictly in lightweight CPU-only `hybrid_local` mode using SQLite,
structured quality/verification signals, and stemmed TF-IDF + Jaccard similarity.
No GPU or base-model download is required.
"""

from __future__ import annotations

import json
import logging
import math
import os
import re
import sqlite3
import threading
from collections import Counter
from dataclasses import dataclass, asdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

LOG = logging.getLogger("orpo_reward_service")

ORPO_DIR = Path(__file__).resolve().parent
REPO_ROOT = ORPO_DIR.parent.parent.parent
ARTIFACTS_DIR = ORPO_DIR / "artifacts"
DEFAULT_DB_PATH = Path(
    os.environ.get("PRISM_ORPO_DB_PATH")
    or str(REPO_ROOT / "backend" / ".orpo_memory.db")
)
DEFAULT_PREF_JSONL = Path(
    os.environ.get("PRISM_ORPO_PREF_JSONL")
    or str(ORPO_DIR / "datasets" / "runtime_preferences.jsonl")
)

_STOPWORDS = {
    "a", "an", "the", "to", "of", "for", "and", "or", "in", "on", "with",
    "is", "it", "be", "as", "at", "by", "this", "that", "from", "me", "my",
    "please", "can", "you", "want", "need", "make", "using", "into", "about",
    "some", "any", "all", "are", "was", "were", "will", "would", "should",
    "how", "what", "when", "where", "who", "do", "does", "did", "have", "has",
    "build", "create", "write", "generate", "implement", "develop", "give", "help",
    "program", "simple", "based",
}

_ERROR_PATTERNS: list[tuple[str, str]] = [
    (r"tool_use_failed", "tool_use_failed"),
    (r"unsupported parameter\(s\):\s*([a-z0-9_]+)", "unsupported_param"),
    (r"error code:\s*(\d{3})", "http_error"),
    (r"request failed\s*\((\d{3})\)", "http_error"),
    (r"rate_limit_exceeded|request too large|tokens per minute", "rate_limit_tpm"),
    (r"traceback \(most recent call last\)", "python_traceback"),
    (r"syntaxerror|indentationerror|nameerror|typeerror|keyerror|valueerror", "python_exception"),
    (r"compilation failed|error:\s+expected|undefined reference", "compile_error"),
    (r"timed?\s*out|timeout", "timeout"),
    (r"401|unauthorized|invalid api key", "auth_error"),
    (r"403|forbidden", "forbidden_error"),
    (r"404|not found", "not_found"),
    (r"413|payload too large", "payload_too_large"),
    (r"429|too many requests", "rate_limit"),
    (r"permission denied|access denied", "permission_denied"),
    (r"module not found|no module named|cannot find module", "missing_module"),
    (r"\[warning:\s*model failed to follow tool call instructions", "tool_protocol_violation"),
    (r"failed to write|escape|path traversal", "invalid_path"),
]


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _normalize_text(text: str) -> str:
    cleaned = re.sub(r"[^a-z0-9\s+#.-]+", " ", (text or "").lower())
    return re.sub(r"\s+", " ", cleaned).strip()


def _stem_token(tok: str) -> str:
    if len(tok) > 5 and tok.endswith("ies"):
        return tok[:-3] + "y"
    if len(tok) > 5 and tok.endswith("ing"):
        return tok[:-3]
    if len(tok) > 5 and tok.endswith("er"):
        return tok[:-2]
    if len(tok) > 4 and tok.endswith("ed"):
        return tok[:-2]
    if len(tok) > 4 and tok.endswith(("shes", "ches", "xes", "zes", "ses")):
        return tok[:-2]
    if len(tok) > 3 and tok.endswith("s") and not tok.endswith("ss"):
        return tok[:-1]
    return tok


def _extract_tokens(text: str) -> set[str]:
    norm = _normalize_text(text)
    tokens: set[str] = set()
    for tok in norm.split():
        if tok in _STOPWORDS:
            continue
        if len(tok) == 1 and tok not in {"c", "r"}:
            continue
        tokens.add(_stem_token(tok))
    return tokens


def _stemmed_text(text: str) -> str:
    norm = _normalize_text(text)
    parts: list[str] = []
    for tok in norm.split():
        if tok in _STOPWORDS:
            continue
        if len(tok) == 1 and tok not in {"c", "r"}:
            continue
        parts.append(_stem_token(tok))
    return " ".join(parts)


def extract_error_signature(error_text: str, failed_path: str = "") -> str:
    """Derive a stable, compact error signature for deduplicating mistakes."""
    raw = f"{failed_path} {error_text}".lower()
    for pattern, label in _ERROR_PATTERNS:
        m = re.search(pattern, raw, re.IGNORECASE)
        if m:
            if m.groups():
                detail = re.sub(r"[^a-z0-9_]+", "", m.group(1).lower())
                if detail:
                    return f"{label}:{detail}"
            return label
    # Fallback: first meaningful words of normalized error
    norm = _normalize_text(error_text)
    words = [w for w in norm.split() if w not in _STOPWORDS][:5]
    return "err:" + "_".join(words) if words else "err:unknown"


def _compact(text: str, limit: int = 240) -> str:
    single = re.sub(r"\s+", " ", (text or "").strip())
    if len(single) <= limit:
        return single
    return single[: limit - 1].rstrip() + "…"


def _load_artifact_metadata(artifacts_dir: Path = ARTIFACTS_DIR) -> dict[str, Any]:
    adapter_cfg_path = artifacts_dir / "adapter_config.json"
    adapter_weights = artifacts_dir / "adapter_model.safetensors"
    tokenizer_json = artifacts_dir / "tokenizer.json"
    meta: dict[str, Any] = {
        "artifacts_dir": str(artifacts_dir),
        "adapter_present": adapter_weights.exists(),
        "adapter_size_bytes": adapter_weights.stat().st_size if adapter_weights.exists() else 0,
        "config_present": adapter_cfg_path.exists(),
        "tokenizer_present": tokenizer_json.exists(),
        "base_model": None,
        "peft_type": None,
        "lora_r": None,
        "lora_alpha": None,
    }
    if adapter_cfg_path.exists():
        try:
            cfg = json.loads(adapter_cfg_path.read_text(encoding="utf-8"))
            meta["base_model"] = cfg.get("base_model_name_or_path")
            meta["peft_type"] = cfg.get("peft_type")
            meta["lora_r"] = cfg.get("r")
            meta["lora_alpha"] = cfg.get("lora_alpha")
            meta["target_modules"] = cfg.get("target_modules")
        except (OSError, json.JSONDecodeError) as exc:
            meta["config_error"] = str(exc)
    return meta


@dataclass
class MistakeMatch:
    id: int
    prompt: str
    error_signature: str
    error_summary: str
    failed_path: str
    fix_hint: str
    similarity: float
    hits: int
    worker: str
    task_mode: str

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


class ORPORewardService:
    """Thread-safe ORPO reward scorer, mistake memory, and preference collector."""

    def __init__(
        self,
        db_path: Optional[Path] = None,
        pref_jsonl_path: Optional[Path] = None,
        artifacts_dir: Optional[Path] = None,
    ) -> None:
        self.db_path = Path(db_path) if db_path else DEFAULT_DB_PATH
        self.pref_jsonl_path = Path(pref_jsonl_path) if pref_jsonl_path else DEFAULT_PREF_JSONL
        self.artifacts_dir = Path(artifacts_dir) if artifacts_dir else ARTIFACTS_DIR
        self._lock = threading.RLock()
        self._meta = _load_artifact_metadata(self.artifacts_dir)
        self._cache_rows: Optional[list[dict[str, Any]]] = None
        self._cache_vectors: Optional[list[dict[str, float]]] = None
        self._cache_idf: Optional[dict[str, float]] = None

        self._ensure_tables()

    def _invalidate_cache(self) -> None:
        self._cache_rows = None
        self._cache_vectors = None
        self._cache_idf = None

    # ------------------------------------------------------------------
    # SQLite setup
    # ------------------------------------------------------------------

    def _connect(self) -> sqlite3.Connection:
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(str(self.db_path), timeout=30.0)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode=WAL")
        conn.execute("PRAGMA busy_timeout=15000")
        return conn

    def _ensure_tables(self) -> None:
        with self._lock:
            conn = self._connect()
            try:
                conn.execute(
                    """
                    CREATE TABLE IF NOT EXISTS mistake_records (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        prompt TEXT NOT NULL,
                        prompt_norm TEXT NOT NULL,
                        task_mode TEXT NOT NULL DEFAULT 'general',
                        worker TEXT NOT NULL DEFAULT 'Agent-A',
                        provider TEXT NOT NULL DEFAULT '',
                        model TEXT NOT NULL DEFAULT '',
                        failed_path TEXT NOT NULL DEFAULT '',
                        error_signature TEXT NOT NULL,
                        error_summary TEXT NOT NULL,
                        fix_hint TEXT NOT NULL DEFAULT '',
                        reward_score REAL NOT NULL DEFAULT 0.2,
                        hits INTEGER NOT NULL DEFAULT 1,
                        created_at TEXT NOT NULL,
                        updated_at TEXT NOT NULL
                    )
                    """
                )
                conn.execute(
                    "CREATE INDEX IF NOT EXISTS idx_mistake_sig ON mistake_records(prompt_norm, error_signature)"
                )
                conn.execute(
                    """
                    CREATE TABLE IF NOT EXISTS preference_pairs (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        prompt TEXT NOT NULL,
                        chosen TEXT NOT NULL,
                        rejected TEXT NOT NULL,
                        source TEXT NOT NULL DEFAULT 'runtime',
                        worker TEXT NOT NULL DEFAULT '',
                        provider TEXT NOT NULL DEFAULT '',
                        model TEXT NOT NULL DEFAULT '',
                        reward_chosen REAL,
                        reward_rejected REAL,
                        run_id TEXT NOT NULL DEFAULT '',
                        created_at TEXT NOT NULL
                    )
                    """
                )
                conn.execute(
                    """
                    CREATE TABLE IF NOT EXISTS run_rewards (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        run_id TEXT NOT NULL DEFAULT '',
                        worker TEXT NOT NULL DEFAULT '',
                        node TEXT NOT NULL DEFAULT '',
                        mode TEXT NOT NULL DEFAULT 'hybrid_local',
                        score REAL NOT NULL,
                        passed INTEGER NOT NULL,
                        issues_json TEXT NOT NULL DEFAULT '[]',
                        created_at TEXT NOT NULL
                    )
                    """
                )
                conn.execute(
                    "CREATE INDEX IF NOT EXISTS idx_run_rewards_run_id ON run_rewards(run_id)"
                )
                conn.commit()
            finally:
                conn.close()

    # ------------------------------------------------------------------
    # Active mode & status
    # ------------------------------------------------------------------

    @property
    def active_mode(self) -> str:
        return "hybrid_local"

    def status(self) -> dict[str, Any]:
        with self._lock:
            conn = self._connect()
            try:
                mistake_count = conn.execute("SELECT COUNT(*) FROM mistake_records").fetchone()[0]
                mistake_hits = conn.execute("SELECT COALESCE(SUM(hits), 0) FROM mistake_records").fetchone()[0]
                pref_count = conn.execute("SELECT COUNT(*) FROM preference_pairs").fetchone()[0]
                reward_row = conn.execute(
                    "SELECT COUNT(*), AVG(score) FROM run_rewards"
                ).fetchone()
                scored_count = int(reward_row[0] or 0)
                avg_reward = round(float(reward_row[1]), 4) if reward_row[1] is not None else None
            finally:
                conn.close()

        return {
            "active_mode": self.active_mode,
            "artifacts": self._meta,
            "db_path": str(self.db_path),
            "preference_jsonl": str(self.pref_jsonl_path),
            "preference_jsonl_exists": self.pref_jsonl_path.exists(),
            "stats": {
                "mistakes": int(mistake_count),
                "total_mistake_hits": int(mistake_hits),
                "preference_pairs": int(pref_count),
                "scored_outputs": scored_count,
                "avg_reward": avg_reward,
            },
        }

    # ------------------------------------------------------------------
    # Mistake recording & similarity retrieval
    # ------------------------------------------------------------------

    def record_mistake(
        self,
        prompt: str,
        error_summary: str,
        *,
        task_mode: str = "general",
        worker: str = "Agent-A",
        provider: str = "",
        model: str = "",
        failed_path: str = "",
        fix_hint: str = "",
        reward_score: float = 0.2,
    ) -> int:
        prompt_clean = (prompt or "").strip()
        err_clean = _compact(error_summary, 400)
        if not prompt_clean or not err_clean:
            return -1
        prompt_norm = _normalize_text(prompt_clean)[:500]
        err_sig = extract_error_signature(err_clean, failed_path=failed_path)
        now = _utc_now()

        with self._lock:
            conn = self._connect()
            try:
                existing = conn.execute(
                    """
                    SELECT id, hits, fix_hint, error_summary, reward_score
                    FROM mistake_records
                    WHERE prompt_norm = ? AND error_signature = ?
                    ORDER BY id DESC LIMIT 1
                    """,
                    (prompt_norm, err_sig),
                ).fetchone()
                if existing:
                    new_hits = int(existing["hits"]) + 1
                    new_hint = fix_hint.strip() or existing["fix_hint"]
                    new_err = err_clean if len(err_clean) >= len(existing["error_summary"]) else existing["error_summary"]
                    new_score = min(float(existing["reward_score"]), float(reward_score))
                    conn.execute(
                        """
                        UPDATE mistake_records
                        SET hits = ?, fix_hint = ?, error_summary = ?, failed_path = ?,
                            reward_score = ?, updated_at = ?, worker = ?, provider = ?, model = ?
                        WHERE id = ?
                        """,
                        (
                            new_hits,
                            new_hint,
                            new_err,
                            _compact(failed_path, 260),
                            new_score,
                            now,
                            worker,
                            provider,
                            model,
                            int(existing["id"]),
                        ),
                    )
                    conn.commit()
                    self._invalidate_cache()
                    return int(existing["id"])

                cur = conn.execute(
                    """
                    INSERT INTO mistake_records (
                        prompt, prompt_norm, task_mode, worker, provider, model,
                        failed_path, error_signature, error_summary, fix_hint,
                        reward_score, hits, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
                    """,
                    (
                        prompt_clean[:1200],
                        prompt_norm,
                        task_mode or "general",
                        worker or "Agent-A",
                        provider or "",
                        model or "",
                        _compact(failed_path, 260),
                        err_sig,
                        err_clean,
                        _compact(fix_hint, 300),
                        max(0.0, min(1.0, float(reward_score))),
                        now,
                        now,
                    ),
                )
                conn.commit()
                self._invalidate_cache()
                return int(cur.lastrowid)
            finally:
                conn.close()

    def _build_tfidf_vectors(self, docs: list[str]) -> tuple[dict[str, float], list[dict[str, float]]]:
        """Lightweight pure-Python unigram+bigram IDF-weighted unit vectors (zero sklearn import)."""
        n_docs = len(docs)
        doc_terms: list[list[str]] = []
        df: Counter[str] = Counter()

        for doc in docs:
            toks = _stemmed_text(doc).split()
            terms = list(toks)
            if len(toks) >= 2:
                terms.extend(f"{toks[i]}_{toks[i + 1]}" for i in range(len(toks) - 1))
            doc_terms.append(terms)
            for t in set(terms):
                df[t] += 1

        idf = {t: math.log((1.0 + n_docs) / (1.0 + freq)) + 1.0 for t, freq in df.items()}
        vectors: list[dict[str, float]] = []
        for terms in doc_terms:
            tf = Counter(terms)
            vec: dict[str, float] = {}
            norm_sq = 0.0
            for t, count in tf.items():
                w = (1.0 + math.log(count)) * idf.get(t, 1.0)
                vec[t] = w
                norm_sq += w * w
            inv_norm = 1.0 / math.sqrt(norm_sq) if norm_sq > 0 else 0.0
            vectors.append({t: w * inv_norm for t, w in vec.items()} if inv_norm else {})
        return idf, vectors

    def _compute_similarities(
        self,
        query: str,
        docs: list[str],
        *,
        cached_idf: Optional[dict[str, float]] = None,
        cached_vectors: Optional[list[dict[str, float]]] = None,
        cached_tokens: Optional[list[set[str]]] = None,
    ) -> list[float]:
        if not docs or not (query or "").strip():
            return [0.0] * len(docs)

        q_stem_list = _stemmed_text(query).split()
        q_toks = set(q_stem_list)
        if not q_toks:
            return [0.0] * len(docs)

        q_terms = list(q_stem_list)
        if len(q_stem_list) >= 2:
            q_terms.extend(f"{q_stem_list[i]}_{q_stem_list[i + 1]}" for i in range(len(q_stem_list) - 1))

        if cached_idf is not None and cached_vectors is not None and len(cached_vectors) == len(docs):
            idf, vectors = cached_idf, cached_vectors
        else:
            idf, vectors = self._build_tfidf_vectors(docs)

        default_idf = math.log(1.0 + len(docs)) + 1.0
        q_tf = Counter(q_terms)
        q_vec: dict[str, float] = {}
        q_norm_sq = 0.0
        for t, count in q_tf.items():
            w = (1.0 + math.log(count)) * idf.get(t, default_idf)
            q_vec[t] = w
            q_norm_sq += w * w
        q_inv_norm = 1.0 / math.sqrt(q_norm_sq) if q_norm_sq > 0 else 0.0
        if not q_inv_norm:
            return [0.0] * len(docs)
        q_unit = {t: w * q_inv_norm for t, w in q_vec.items()}

        results: list[float] = []
        for idx, d_vec in enumerate(vectors):
            cosine = 0.0
            if d_vec:
                for t, qw in q_unit.items():
                    dw = d_vec.get(t)
                    if dw:
                        cosine += qw * dw
            d_toks = cached_tokens[idx] if cached_tokens is not None else _extract_tokens(docs[idx])
            union = len(q_toks | d_toks)
            jaccard = (len(q_toks & d_toks) / union) if union else 0.0
            results.append(max(cosine, 0.85 * jaccard) if cosine < 0.01 else (0.60 * cosine + 0.40 * jaccard))
        return results

    def _load_cached_mistakes(self) -> tuple[list[dict[str, Any]], dict[str, float], list[dict[str, float]]]:
        with self._lock:
            if (
                self._cache_rows is not None
                and self._cache_idf is not None
                and self._cache_vectors is not None
            ):
                return self._cache_rows, self._cache_idf, self._cache_vectors
            conn = self._connect()
            try:
                rows = conn.execute(
                    """
                    SELECT id, prompt, task_mode, worker, failed_path,
                           error_signature, error_summary, fix_hint, hits
                    FROM mistake_records
                    ORDER BY updated_at DESC
                    LIMIT 300
                    """
                ).fetchall()
            finally:
                conn.close()
            items: list[dict[str, Any]] = []
            docs: list[str] = []
            for r in rows:
                d = dict(r)
                d["_tokens"] = _extract_tokens(str(d["prompt"]))
                items.append(d)
                docs.append(str(d["prompt"]).strip())
            idf, vectors = self._build_tfidf_vectors(docs) if docs else ({}, [])
            self._cache_rows = items
            self._cache_idf = idf
            self._cache_vectors = vectors
            return items, idf, vectors

    def retrieve_avoidance_guidance(
        self,
        objective: str,
        *,
        task_mode: Optional[str] = None,
        worker: Optional[str] = None,
        top_k: int = 3,
        min_sim: float = 0.20,
    ) -> dict[str, Any]:
        """Find past mistakes from similar prompts and format concise avoidance guardrails."""
        query = (objective or "").strip()
        if not query:
            return {"matches": [], "guidance_text": "", "count": 0}

        rows, idf, vectors = self._load_cached_mistakes()
        if not rows:
            return {"matches": [], "guidance_text": "", "count": 0}

        docs = [str(r["prompt"]).strip() for r in rows]
        cached_tokens = [r["_tokens"] for r in rows]
        sims = self._compute_similarities(
            query,
            docs,
            cached_idf=idf,
            cached_vectors=vectors,
            cached_tokens=cached_tokens,
        )

        scored: list[tuple[float, MistakeMatch]] = []
        for row, sim in zip(rows, sims):
            if sim < min_sim:
                continue
            # Mildly boost same task_mode / same worker / recurring mistakes
            rank = sim * (1.0 + 0.12 * math.log1p(int(row["hits"])))
            if task_mode and row["task_mode"] == task_mode:
                rank *= 1.08
            if worker and row["worker"] == worker:
                rank *= 1.04
            scored.append(
                (
                    rank,
                    MistakeMatch(
                        id=int(row["id"]),
                        prompt=str(row["prompt"]),
                        error_signature=str(row["error_signature"]),
                        error_summary=str(row["error_summary"]),
                        failed_path=str(row["failed_path"]),
                        fix_hint=str(row["fix_hint"]),
                        similarity=round(float(sim), 3),
                        hits=int(row["hits"]),
                        worker=str(row["worker"]),
                        task_mode=str(row["task_mode"]),
                    ),
                )
            )

        scored.sort(key=lambda item: item[0], reverse=True)
        matches = [m for _, m in scored[: max(1, top_k)]]
        if not matches:
            return {"matches": [], "guidance_text": "", "count": 0}

        lines = ["## Past Issues to Avoid"]
        for idx, m in enumerate(matches, 1):
            avoid_part = f" Avoid `{m.failed_path}`." if m.failed_path else ""
            hint_part = f" Instead: {m.fix_hint}" if m.fix_hint else ""
            seen_part = f" (seen {m.hits}x)" if m.hits > 1 else ""
            lines.append(
                f"{idx}. [{m.error_signature}{seen_part}] Previous error: {_compact(m.error_summary, 160)}.{avoid_part}{hint_part}"
            )
        return {
            "matches": [m.to_dict() for m in matches],
            "guidance_text": "\n".join(lines),
            "count": len(matches),
        }

    # ------------------------------------------------------------------
    # Preference pairs (SQLite + JSONL matching train_reward_orpo.py)
    # ------------------------------------------------------------------

    def record_preference_pair(
        self,
        prompt: str,
        chosen: str,
        rejected: str,
        *,
        source: str = "runtime",
        worker: str = "",
        provider: str = "",
        model: str = "",
        reward_chosen: Optional[float] = None,
        reward_rejected: Optional[float] = None,
        run_id: str = "",
    ) -> int:
        p = (prompt or "").strip()
        c = (chosen or "").strip()
        r = (rejected or "").strip()
        if not p or not c or not r or c == r:
            return -1

        now = _utc_now()
        with self._lock:
            conn = self._connect()
            try:
                cur = conn.execute(
                    """
                    INSERT INTO preference_pairs (
                        prompt, chosen, rejected, source, worker, provider, model,
                        reward_chosen, reward_rejected, run_id, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        p[:2000],
                        c[:8000],
                        r[:8000],
                        source,
                        worker,
                        provider,
                        model,
                        reward_chosen,
                        reward_rejected,
                        run_id,
                        now,
                    ),
                )
                conn.commit()
                pair_id = int(cur.lastrowid)
            finally:
                conn.close()

        # Append JSONL compatible with model/Prismspace_model/orpo/train_reward_orpo.py
        record = {
            "prompt": p[:2000],
            "chosen": c[:8000],
            "rejected": r[:8000],
            "source": source,
            "worker": worker,
            "provider": provider,
            "model": model,
            "reward_chosen": reward_chosen,
            "reward_rejected": reward_rejected,
            "run_id": run_id,
            "recorded_at": now,
        }
        try:
            self.pref_jsonl_path.parent.mkdir(parents=True, exist_ok=True)
            with self._lock:
                with self.pref_jsonl_path.open("a", encoding="utf-8") as fh:
                    fh.write(json.dumps(record, ensure_ascii=False) + "\n")
        except OSError as exc:
            LOG.warning("Could not append ORPO preference JSONL: %s", exc)

        return pair_id

    # ------------------------------------------------------------------
    # Reward scoring
    # ------------------------------------------------------------------

    def score_response(
        self,
        objective: str,
        response: str,
        *,
        task_mode: str = "general",
        tool_errors: int = 0,
        workspace_checks_passed: Optional[bool] = None,
        run_id: Optional[str] = None,
        worker: str = "Agent-C",
        node: str = "validate_node",
        pass_threshold: float = 0.45,
        persist: bool = True,
    ) -> dict[str, Any]:
        """Score a candidate response using lightweight hybrid_local reward signals."""
        text = (response or "").strip()
        issues: list[str] = []
        heuristic = 0.72

        if not text:
            heuristic = 0.0
            issues.append("Output is empty.")
        elif len(text) < 20:
            heuristic -= 0.42
            issues.append("Output is too short to satisfy the request.")
        elif len(text) >= 120:
            heuristic += 0.06

        lower = text.lower()
        # Protocol / error signals
        if lower.startswith("error:") or "error during tool execution" in lower or "error during hallucination correction" in lower:
            heuristic -= 0.48
            issues.append("Final response returned an execution error.")
        if "tool_use_failed" in lower:
            heuristic -= 0.35
            issues.append("Malformed tool call triggered `tool_use_failed`.")
        if re.search(r"error code:\s*[45]\d{2}|request failed\s*\([45]\d{2}\)", lower):
            heuristic -= 0.40
            issues.append("Response reports an HTTP API failure.")
        if "[warning: model failed to follow tool call instructions" in lower:
            heuristic -= 0.28
            issues.append("Agent failed to execute required tools.")
        if "traceback (most recent call last)" in lower:
            heuristic -= 0.25
            issues.append("Response contains an unhandled Python traceback.")
        if re.search(r"unsupported parameter\(s\)", lower):
            heuristic -= 0.35
            issues.append("Request used an unsupported provider parameter.")

        # Unclosed markdown code fence check
        if text.count("```") % 2 == 1:
            heuristic -= 0.14
            issues.append("Response appears truncated (unclosed code fence).")

        # Tool errors accumulated during the run
        if tool_errors > 0:
            penalty = min(0.28, 0.08 * tool_errors)
            heuristic -= penalty
            issues.append(f"{tool_errors} tool error(s) occurred during execution.")

        # Workspace verification signal (strongest ground truth for coding tasks)
        if workspace_checks_passed is True:
            heuristic += 0.16
        elif workspace_checks_passed is False:
            heuristic -= 0.28
            issues.append("Workspace checks/tests failed.")

        # Compare against stored mistakes for similar prompts
        avoidance = self.retrieve_avoidance_guidance(objective, task_mode=task_mode, top_k=3)
        matched = avoidance["matches"]
        repeated_mistake = False
        for m in matched:
            sig = m["error_signature"]
            sig_base = sig.split(":")[0]
            if sig_base and sig_base not in {"err", "unknown"}:
                if extract_error_signature(text) == sig:
                    heuristic -= 0.22
                    repeated_mistake = True
                    issues.append(f"Repeats past mistake `{sig}` from a similar prompt.")
                    break
            fp = (m.get("failed_path") or "").strip().lower()
            if fp and len(fp) >= 6 and fp in lower and ("error" in lower or "failed" in lower):
                heuristic -= 0.15
                repeated_mistake = True
                issues.append(f"Repeats failing path `{m['failed_path']}`.")
                break

        heuristic = max(0.0, min(1.0, heuristic))
        final_score = round(heuristic, 4)
        mode = "hybrid_local"

        passed = bool(final_score >= pass_threshold and not repeated_mistake)

        # Actionable retry feedback
        feedback_lines: list[str] = []
        if issues:
            feedback_lines.append("Quality check notes:")
            for iss in issues[:4]:
                feedback_lines.append(f"- {iss}")
        if avoidance["guidance_text"] and not passed:
            feedback_lines.append(avoidance["guidance_text"])
        feedback = "\n".join(feedback_lines)

        if persist:
            with self._lock:
                conn = self._connect()
                try:
                    conn.execute(
                        """
                        INSERT INTO run_rewards (
                            run_id, worker, node, mode, score, passed, issues_json, created_at
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            run_id or "",
                            worker or "",
                            node or "",
                            mode,
                            final_score,
                            1 if passed else 0,
                            json.dumps(issues, ensure_ascii=False),
                            _utc_now(),
                        ),
                    )
                    conn.commit()
                finally:
                    conn.close()
                self._invalidate_cache()

        return {
            "score": final_score,
            "heuristic_score": round(heuristic, 4),
            "passed": passed,
            "mode": mode,
            "issues": issues,
            "feedback": feedback,
            "matched_mistakes": matched,
        }

    # ------------------------------------------------------------------
    # End-of-run outcome & user feedback
    # ------------------------------------------------------------------

    def record_run_outcome(
        self,
        run_id: str,
        objective: str,
        status: str,
        result: str,
        *,
        task_mode: str = "general",
        provider: str = "",
        model: str = "",
        reward_score: Optional[float] = None,
        failed_attempts: Optional[list[dict[str, str]]] = None,
        worker: str = "Agent-C",
    ) -> dict[str, Any]:
        """Record final run outcome as a mistake (if failed) or preference pairs (if recovered/succeeded)."""
        created_pairs = 0
        recorded_mistake_id: Optional[int] = None
        outcome_lower = (status or "").lower()
        res_text = (result or "").strip()

        if outcome_lower in {"failed", "error"} or res_text.startswith("Error:"):
            recorded_mistake_id = self.record_mistake(
                objective,
                res_text or f"Run ended with status `{status}`.",
                task_mode=task_mode,
                worker=worker,
                provider=provider,
                model=model,
                failed_path=f"{provider}/{model}" if provider or model else "",
                reward_score=reward_score if reward_score is not None else 0.15,
            )
            return {
                "mistake_id": recorded_mistake_id,
                "preference_pairs_created": 0,
            }

        if outcome_lower == "completed" and res_text:
            # 1. Pair successful output against any earlier rejected/failed attempts in the same run
            for attempt in (failed_attempts or []):
                rejected = (attempt.get("rejected") or "").strip()
                if not rejected or rejected == res_text:
                    continue
                pair_id = self.record_preference_pair(
                    objective,
                    res_text,
                    rejected,
                    source="self_correction",
                    worker=attempt.get("worker") or worker,
                    provider=provider,
                    model=model,
                    reward_chosen=reward_score,
                    reward_rejected=float(attempt.get("reward_score", 0.25)),
                    run_id=run_id,
                )
                if pair_id > 0:
                    created_pairs += 1

            # 2. Link this successful run to similar past mistakes so future runs get fix hints
            matches = self.retrieve_avoidance_guidance(
                objective, task_mode=task_mode, top_k=2, min_sim=0.35
            )["matches"]
            fix_summary = f"Succeeded via {provider}/{model}: {_compact(res_text, 140)}"
            with self._lock:
                conn = self._connect()
                try:
                    for m in matches:
                        if not m.get("fix_hint"):
                            conn.execute(
                                "UPDATE mistake_records SET fix_hint = ?, updated_at = ? WHERE id = ?",
                                (_compact(fix_summary, 280), _utc_now(), int(m["id"])),
                            )
                    conn.commit()
                finally:
                    conn.close()
                self._invalidate_cache()

            for m in matches[:1]:
                if m["error_summary"] and m["error_summary"] != res_text:
                    pair_id = self.record_preference_pair(
                        objective,
                        res_text,
                        f"Previous failed attempt ({m['error_signature']}): {m['error_summary']}",
                        source="avoided_mistake",
                        worker=worker,
                        provider=provider,
                        model=model,
                        reward_chosen=reward_score,
                        reward_rejected=0.2,
                        run_id=run_id,
                    )
                    if pair_id > 0:
                        created_pairs += 1

        return {
            "mistake_id": recorded_mistake_id,
            "preference_pairs_created": created_pairs,
        }

    def record_user_feedback(
        self,
        prompt: str,
        rating: str,
        *,
        run_id: str = "",
        note: str = "",
        chosen: str = "",
        rejected: str = "",
        task_mode: str = "general",
        worker: str = "Agent-C",
        provider: str = "",
        model: str = "",
    ) -> dict[str, Any]:
        """Record explicit operator thumbs-up / flag-mistake feedback."""
        normalized = (rating or "").strip().lower()
        if normalized not in {"good", "bad"}:
            raise ValueError("rating must be 'good' or 'bad'")

        if normalized == "bad":
            err_text = note.strip() or _compact(rejected, 260) or "Flagged as incorrect/unhelpful by operator."
            mid = self.record_mistake(
                prompt,
                err_text,
                task_mode=task_mode,
                worker=worker,
                provider=provider,
                model=model,
                failed_path=f"user_flagged:{provider}/{model}" if provider else "user_flagged",
                fix_hint=f"Avoid repeating: {_compact(note, 160)}" if note.strip() else "",
                reward_score=0.1,
            )
            pair_id = -1
            if chosen.strip() and rejected.strip():
                pair_id = self.record_preference_pair(
                    prompt,
                    chosen.strip(),
                    rejected.strip(),
                    source="user_feedback",
                    worker=worker,
                    provider=provider,
                    model=model,
                    reward_chosen=0.9,
                    reward_rejected=0.1,
                    run_id=run_id,
                )
            return {
                "ok": True,
                "rating": "bad",
                "mistake_id": mid,
                "preference_pair_id": pair_id if pair_id > 0 else None,
            }

        # rating == "good"
        pair_id = -1
        if chosen.strip():
            # Pair against rejected override or closest past mistake if any
            rej = rejected.strip()
            if not rej:
                matches = self.retrieve_avoidance_guidance(prompt, task_mode=task_mode, top_k=1, min_sim=0.35)["matches"]
                if matches:
                    rej = f"Previous failed attempt ({matches[0]['error_signature']}): {matches[0]['error_summary']}"
            if rej:
                pair_id = self.record_preference_pair(
                    prompt,
                    chosen.strip(),
                    rej,
                    source="user_feedback",
                    worker=worker,
                    provider=provider,
                    model=model,
                    reward_chosen=0.95,
                    reward_rejected=0.2,
                    run_id=run_id,
                )
        return {
            "ok": True,
            "rating": "good",
            "mistake_id": None,
            "preference_pair_id": pair_id if pair_id > 0 else None,
        }

    # ------------------------------------------------------------------
    # Inspection helpers
    # ------------------------------------------------------------------

    def list_mistakes(self, query: Optional[str] = None, limit: int = 20) -> list[dict[str, Any]]:
        safe_limit = max(1, min(100, int(limit)))
        with self._lock:
            conn = self._connect()
            try:
                rows = conn.execute(
                    """
                    SELECT id, prompt, task_mode, worker, provider, model,
                           failed_path, error_signature, error_summary, fix_hint,
                           reward_score, hits, created_at, updated_at
                    FROM mistake_records
                    ORDER BY updated_at DESC
                    LIMIT ?
                    """,
                    (300 if query else safe_limit,),
                ).fetchall()
            finally:
                conn.close()

        items = [dict(r) for r in rows]
        if query and query.strip():
            sims = self._compute_similarities(
                query.strip(),
                [f"{it['prompt']} {it['error_signature']} {it['error_summary']}" for it in items],
            )
            ranked = sorted(
                zip(sims, items),
                key=lambda x: x[0],
                reverse=True,
            )
            items = [{**it, "similarity": round(float(sim), 3)} for sim, it in ranked if sim >= 0.08][:safe_limit]
        return items

    def list_preferences(self, limit: int = 20) -> list[dict[str, Any]]:
        safe_limit = max(1, min(100, int(limit)))
        with self._lock:
            conn = self._connect()
            try:
                rows = conn.execute(
                    """
                    SELECT id, prompt, chosen, rejected, source, worker, provider, model,
                           reward_chosen, reward_rejected, run_id, created_at
                    FROM preference_pairs
                    ORDER BY id DESC
                    LIMIT ?
                    """,
                    (safe_limit,),
                ).fetchall()
            finally:
                conn.close()
        return [dict(r) for r in rows]


# ---------------------------------------------------------------------------
# Singleton accessor & module-level convenience functions
# ---------------------------------------------------------------------------

_service_lock = threading.Lock()
_service_instance: Optional[ORPORewardService] = None


def get_orpo_service() -> ORPORewardService:
    global _service_instance
    if _service_instance is None:
        with _service_lock:
            if _service_instance is None:
                _service_instance = ORPORewardService()
    return _service_instance


def score_response(objective: str, response: str, **kwargs: Any) -> dict[str, Any]:
    return get_orpo_service().score_response(objective, response, **kwargs)


def retrieve_avoidance_guidance(objective: str, **kwargs: Any) -> dict[str, Any]:
    return get_orpo_service().retrieve_avoidance_guidance(objective, **kwargs)


def record_mistake(prompt: str, error_summary: str, **kwargs: Any) -> int:
    return get_orpo_service().record_mistake(prompt, error_summary, **kwargs)


def record_run_outcome(run_id: str, objective: str, status: str, result: str, **kwargs: Any) -> dict[str, Any]:
    return get_orpo_service().record_run_outcome(run_id, objective, status, result, **kwargs)


def record_user_feedback(prompt: str, rating: str, **kwargs: Any) -> dict[str, Any]:
    return get_orpo_service().record_user_feedback(prompt, rating, **kwargs)


def list_mistakes(query: Optional[str] = None, limit: int = 20) -> list[dict[str, Any]]:
    return get_orpo_service().list_mistakes(query=query, limit=limit)


def list_preferences(limit: int = 20) -> list[dict[str, Any]]:
    return get_orpo_service().list_preferences(limit=limit)


def get_orpo_status() -> dict[str, Any]:
    return get_orpo_service().status()
