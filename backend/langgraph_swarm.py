# Copyright 2026 Prism AI Labs.
# SPDX-License-Identifier: Apache-2.0
"""
LangGraph Persistent Multi-Agent Orchestrator & SQLite Checkpointer
===================================================================
Provides:
  1. Durable SQLite persistence for run metadata & log history across restarts.
  2. LangGraph StateGraph orchestration with FAISS semantic routing, conditional
     same-tab vs. parallel separate-tab execution, native interrupt/resume for
     Human-in-the-Loop checkpoints, reflection self-healing, and time-travel
     checkpoint replay.
"""

from __future__ import annotations

import asyncio
import json
import os
import sqlite3
import threading
from datetime import datetime
from pathlib import Path
from typing import Any, Awaitable, Callable, Optional, TypedDict

from langgraph.checkpoint.sqlite.aio import AsyncSqliteSaver
from langgraph.graph import END, START, StateGraph
from langgraph.types import Command, interrupt

CHECKPOINT_DB_PATH = str(Path(__file__).resolve().parent / ".swarm_checkpoints.db")
RUN_STORE_DB_PATH = str(Path(__file__).resolve().parent / ".swarm_runs.db")
_DB_LOCK = threading.RLock()


def _connect_run_db() -> sqlite3.Connection:
    conn = sqlite3.connect(RUN_STORE_DB_PATH, timeout=30.0)
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA busy_timeout=15000")
    return conn


# ---------------------------------------------------------------------------
# Durable Run & Log SQLite Store (survives server crashes/restarts)
# ---------------------------------------------------------------------------


def _ensure_store_tables() -> None:
    with _DB_LOCK:
        conn = _connect_run_db()
        try:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS swarm_runs (
                    id TEXT PRIMARY KEY,
                    payload_json TEXT NOT NULL,
                    request_json TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS swarm_logs (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    run_id TEXT NOT NULL,
                    line TEXT NOT NULL
                )
                """
            )
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_swarm_logs_run_id ON swarm_logs(run_id, id)"
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS swarm_partial (
                    run_id TEXT NOT NULL,
                    key TEXT NOT NULL,
                    value TEXT NOT NULL,
                    PRIMARY KEY (run_id, key)
                )
                """
            )
            conn.commit()
        finally:
            conn.close()


_ensure_store_tables()


def save_partial_output(agent_id: str, key: str, value: str) -> None:
    with _DB_LOCK:
        conn = _connect_run_db()
        try:
            conn.execute(
                """
                INSERT INTO swarm_partial (run_id, key, value) VALUES (?, ?, ?)
                ON CONFLICT(run_id, key) DO UPDATE SET value = excluded.value
                """,
                (agent_id, key, value),
            )
            conn.commit()
        finally:
            conn.close()


def load_partial_outputs(agent_id: str) -> dict[str, str]:
    with _DB_LOCK:
        conn = _connect_run_db()
        try:
            rows = conn.execute(
                "SELECT key, value FROM swarm_partial WHERE run_id = ?",
                (agent_id,),
            ).fetchall()
            return {k: v for k, v in rows}
        finally:
            conn.close()


def clear_partial_outputs(agent_id: str) -> None:
    with _DB_LOCK:
        conn = _connect_run_db()
        try:
            conn.execute("DELETE FROM swarm_partial WHERE run_id = ?", (agent_id,))
            conn.commit()
        finally:
            conn.close()


def save_run_record(agent: dict[str, Any], request_dict: Optional[dict[str, Any]] = None) -> None:
    """Persist an agent run record and sanitized launch params (excluding API key)."""
    sanitized_req = None
    if request_dict is not None:
        sanitized_req = dict(request_dict)
        sanitized_req.pop("api_key", None)
        if isinstance(sanitized_req.get("worker_models"), list):
            sanitized_req["worker_models"] = [
                {k: v for k, v in wm.items() if k != "api_key"}
                for wm in sanitized_req["worker_models"]
                if isinstance(wm, dict)
            ]

    with _DB_LOCK:
        conn = _connect_run_db()
        try:
            existing_req = "{}"
            if sanitized_req is None:
                row = conn.execute(
                    "SELECT request_json FROM swarm_runs WHERE id = ?", (agent["id"],)
                ).fetchone()
                if row:
                    existing_req = row[0]
            req_json = (
                json.dumps(sanitized_req, ensure_ascii=False)
                if sanitized_req is not None
                else existing_req
            )
            conn.execute(
                """
                INSERT INTO swarm_runs (id, payload_json, request_json, updated_at)
                VALUES (?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    payload_json = excluded.payload_json,
                    request_json = CASE
                        WHEN excluded.request_json != '{}' THEN excluded.request_json
                        ELSE swarm_runs.request_json
                    END,
                    updated_at = excluded.updated_at
                """,
                (
                    agent["id"],
                    json.dumps(agent, ensure_ascii=False, default=str),
                    req_json,
                    agent.get("updated_at") or datetime.utcnow().isoformat(),
                ),
            )
            conn.commit()
        finally:
            conn.close()


def append_run_log(agent_id: str, line: str) -> None:
    with _DB_LOCK:
        conn = _connect_run_db()
        try:
            conn.execute(
                "INSERT INTO swarm_logs (run_id, line) VALUES (?, ?)",
                (agent_id, line),
            )
            conn.commit()
        finally:
            conn.close()


def delete_run_record(agent_id: str) -> None:
    with _DB_LOCK:
        conn = _connect_run_db()
        try:
            conn.execute("DELETE FROM swarm_runs WHERE id = ?", (agent_id,))
            conn.execute("DELETE FROM swarm_logs WHERE run_id = ?", (agent_id,))
            conn.execute("DELETE FROM swarm_partial WHERE run_id = ?", (agent_id,))
            conn.commit()
        finally:
            conn.close()


def load_persisted_state() -> tuple[dict[str, dict[str, Any]], dict[str, list[str]], dict[str, dict[str, Any]]]:
    """Load persisted runs, logs, and request payloads; mark mid-flight runs resumable."""
    agents: dict[str, dict[str, Any]] = {}
    logs: dict[str, list[str]] = {}
    requests_map: dict[str, dict[str, Any]] = {}

    with _DB_LOCK:
        conn = _connect_run_db()
        try:
            rows = conn.execute(
                "SELECT id, payload_json, request_json FROM swarm_runs ORDER BY updated_at ASC"
            ).fetchall()
            for run_id, payload_json, req_json in rows:
                try:
                    agent = json.loads(payload_json)
                    req_data = json.loads(req_json) if req_json else {}
                except json.JSONDecodeError:
                    continue

                if agent.get("status") == "awaiting_approval":
                    agent["resumable"] = True
                elif agent.get("status") in ("initialising", "planning", "running"):
                    prev_status = agent.get("status")
                    agent["status"] = "failed"
                    agent["resumable"] = True
                    agent["updated_at"] = datetime.utcnow().isoformat()
                    if not agent.get("result"):
                        agent["result"] = (
                            f"Interrupted while `{prev_status}`. Click Resume to continue from the last LangGraph checkpoint."
                        )
                    conn.execute(
                        "UPDATE swarm_runs SET payload_json = ?, updated_at = ? WHERE id = ?",
                        (json.dumps(agent, ensure_ascii=False, default=str), agent["updated_at"], run_id),
                    )
                    conn.execute(
                        "INSERT INTO swarm_logs (run_id, line) VALUES (?, ?)",
                        (
                            run_id,
                            f"[{datetime.utcnow().strftime('%H:%M:%S')}] [LANGGRAPH] Run interrupted during '{prev_status}' — checkpoint saved and ready to resume.",
                        ),
                    )
                else:
                    agent.setdefault("resumable", agent.get("status") in ("failed", "cancelled"))

                agents[run_id] = agent
                requests_map[run_id] = req_data

            log_rows = conn.execute(
                "SELECT run_id, line FROM swarm_logs ORDER BY id ASC"
            ).fetchall()
            for run_id, line in log_rows:
                logs.setdefault(run_id, []).append(line)

            conn.commit()
        finally:
            conn.close()

    return agents, logs, requests_map


# ---------------------------------------------------------------------------
# LangGraph Swarm State & Graph Builder
# ---------------------------------------------------------------------------


class SwarmGraphState(TypedDict, total=False):
    agent_id: str
    objective: str
    provider: str
    model: str
    max_agents: int
    human_in_loop: bool
    tab_mode: str
    tab_reason: str
    semantic_plan: dict[str, Any]
    approved: Optional[bool]
    single_result: Optional[str]
    out_a: Optional[str]
    out_b: Optional[str]
    out_c: Optional[str]
    final_result: Optional[str]
    validation_passed: bool
    retry_count: int
    reward_score: Optional[float]
    reward_mode: Optional[str]
    reward_feedback: Optional[str]
    reward_issues: list[str]
    avoidance_guidance: Optional[str]
    rejected_output: Optional[str]
    last_node: str
    error: Optional[str]


def _needs_browser_fetch(objective: str) -> bool:
    import re

    text = (objective or "").strip()
    if not text:
        return False
    return bool(
        re.search(
            r"(https?://|www\.|\b("
            r"browser|playwright|scrape|crawl|duckduckgo|browse|open\s+site|visit\s+site|"
            r"fetch\s+(?:live|from|data|info|information|web|online|latest|current|news|prices?|weather)|"
            r"look\s*up\s+(?:online|on\s+the\s+web)|search\s+(?:the\s+web|online|internet|google)|"
            r"live\s+(?:price|weather|news|stock|data)|latest\s+(?:news|version|release|stats|prices?)|"
            r"gmail|google\s*drive|gdocs|gsheets|google\s*calendar|calendar|email|inbox|"
            r"github\s*repo|pull\s*request|pdf|excel|xlsx|spreadsheet|workbook|invoice"
            r")\b)",
            text,
            re.IGNORECASE,
        )
    )


def _is_coding_task(objective: str) -> bool:
    import re

    text = (objective or "").strip()
    if not text:
        return False
    if _needs_browser_fetch(text):
        return False
    return bool(
        re.search(
            r"\b("
            r"react(?:\.?js)?|next\.?js|html|css|tailwind|landing\s*page|web\s*app|webapp|website|"
            r"page|component|frontend|ui|ux|design|create|build|code|tsx|jsx|typescript|javascript|"
            r"dashboard|portfolio|app|python|java|c\+\+|cpp|c#|golang|rust|program|script|algorithm|"
            r"calculator|cli|sort|sorting|tree|graph|matrix|factorial|fibonacci|prime|game|function|class"
            r")\b|\b(?:in|using|with)\s+c\b",
            text,
            re.IGNORECASE,
        )
    )


def _needs_tools(objective: str) -> bool:
    import re

    if _is_coding_task(objective):
        return False

    return bool(
        re.search(
            r"\b(http|https|www\.|browser|playwright|navigate|click|scrape|crawl|screenshot|extract|search|file|read|write|git|github|figma|gmail|sql|sqlite|memory|terminal|run|check|inspect|pdf|excel|xlsx|spreadsheet|workbook|invoice)\b",
            objective or "",
            re.IGNORECASE,
        )
    )


def _is_weak_output(text: Optional[str]) -> bool:
    if not text or not text.strip():
        return True
    stripped = text.strip()
    if len(stripped) < 12:
        return True
    if stripped.startswith("[WARNING: Model failed to follow tool call instructions"):
        return False  # Already includes model output; don't infinitely loop
    return False


def build_swarm_graph(
    *,
    plan_fn: Callable[[str, int], dict[str, Any]],
    init_browser_fn: Callable[..., Any],
    get_browser_state_fn: Callable[[str], dict[str, Any]],
    run_single_fn: Callable[[str], Awaitable[str]],
    run_worker_fn: Callable[..., Awaitable[str]],
    log_fn: Callable[[str, str], None],
    on_status_fn: Callable[[str, str, Optional[str], Optional[dict[str, Any]]], None],
    checkpointer: Any,
    reward_fn: Optional[Callable[..., dict[str, Any]]] = None,
    avoidance_fn: Optional[Callable[..., dict[str, Any]]] = None,
):
    """Compile the PrismSpace LangGraph StateGraph bound to backend runtime callbacks."""

    async def plan_node(state: SwarmGraphState) -> dict[str, Any]:
        agent_id = state["agent_id"]
        max_agents = int(state.get("max_agents") or 3)
        objective = state["objective"]

        on_status_fn(agent_id, "planning", "plan_node", None)

        existing_plan = state.get("semantic_plan")
        if existing_plan and existing_plan.get("assignments"):
            plan = existing_plan
            log_fn(agent_id, "[LANGGRAPH] Restored semantic plan from checkpoint")
        else:
            log_fn(agent_id, f"Compiling LangGraph execution DAG for: <<{objective}>>")
            plan = await asyncio.to_thread(plan_fn, objective, max_agents)
            sem_meta = plan.get("semantic_model", {})
            log_fn(
                agent_id,
                f"🧭 Semantic Model ({sem_meta.get('backend', 'faiss')}, "
                f"{sem_meta.get('index_vectors', 0)} vectors) → mode={plan.get('tab_mode')} | {plan.get('reason', '')}",
            )
            if plan.get("tab_mode") != "code_workspace" and _is_coding_task(objective):
                prog_kind = plan.get("program_kind") or "code"
                roles = ["Architect", "Builder", "Tester & Reviewer"]
                subtasks = [
                    f"Design architecture, clean file structure, edge cases, and tests for: {objective}",
                    f"Write complete, clean, runnable code files with filepath comments for: {objective}",
                    f"Test and verify the program solely inside Code Workspace (`workspace_run`) and output final files for: {objective}",
                ]
                plan = {
                    **plan,
                    "tab_mode": "code_workspace",
                    "program_kind": prog_kind,
                    "reason": "Code/program objective detected with no external fetch needed — routing to Code Workspace without browser.",
                    "assignments": [
                        {
                            "worker": f"Agent-{chr(65 + i)}",
                            "role": roles[i],
                            "subtask": subtasks[i],
                            "target_url": None,
                            "tab_id": "code-workspace",
                            "tab_label": f"Workspace · {roles[i]}",
                        }
                        for i in range(max(1, min(3, max_agents)))
                    ],
                }
                log_fn(agent_id, "💻 Code Workspace mode active — Browser skipped; all agents operate solely inside Code Workspace")

        tab_mode = plan.get("tab_mode", "separate_tabs")
        tab_reason = plan.get("reason", "")

        avoidance_guidance = state.get("avoidance_guidance") or ""
        if avoidance_fn is not None and not avoidance_guidance:
            try:
                av = await asyncio.to_thread(avoidance_fn, objective, task_mode=tab_mode)
                avoidance_guidance = av.get("guidance_text") or ""
                if av.get("count", 0) > 0:
                    log_fn(
                        agent_id,
                        f"🛡️ [MEMORY] Applied {av['count']} guardrail(s) from similar past runs",
                    )
            except Exception as exc:
                log_fn(agent_id, f"[WARN] [MEMORY] Past-run lookup skipped: {exc}")

        init_browser_fn(
            agent_id,
            max_agents=max_agents,
            tab_mode=tab_mode,
            tab_reason=tab_reason,
            semantic_plan=plan,
        )

        return {
            "semantic_plan": plan,
            "tab_mode": tab_mode,
            "tab_reason": tab_reason,
            "avoidance_guidance": avoidance_guidance,
            "last_node": "plan_node",
            "error": None,
        }

    async def approval_node(state: SwarmGraphState) -> dict[str, Any]:
        agent_id = state["agent_id"]
        if not state.get("human_in_loop", True):
            return {"approved": True, "last_node": "approval_node"}

        if state.get("approved") is True:
            return {"approved": True, "last_node": "approval_node"}
        if state.get("approved") is False:
            return {"approved": False, "last_node": "approval_node"}

        on_status_fn(agent_id, "awaiting_approval", "approval_node", None)
        log_fn(agent_id, "⏸️ LangGraph Human-in-the-Loop checkpoint — waiting for approval...")

        decision = interrupt(
            {
                "type": "human_approval",
                "agent_id": agent_id,
                "objective": state["objective"],
            }
        )
        approved = bool(decision.get("approved")) if isinstance(decision, dict) else bool(decision)
        log_fn(
            agent_id,
            "[OK] Approved -- resuming LangGraph execution"
            if approved
            else "[STOP] Execution cancelled by operator",
        )
        return {"approved": approved, "last_node": "approval_node"}

    def route_after_approval(state: SwarmGraphState) -> str:
        if state.get("approved") is False:
            return "cancelled_end"
        if int(state.get("max_agents") or 3) <= 1:
            return "single_worker"
        if state.get("tab_mode") == "same_tab":
            return "shared_agent_a"
        return "parallel_agents_ab"

    async def cancelled_end(state: SwarmGraphState) -> dict[str, Any]:
        agent_id = state["agent_id"]
        on_status_fn(agent_id, "cancelled", "cancelled_end", None)
        return {"last_node": "cancelled_end"}

    async def single_worker(state: SwarmGraphState) -> dict[str, Any]:
        agent_id = state["agent_id"]
        on_status_fn(agent_id, "running", "single_worker", None)

        if state.get("single_result") and not state.get("error"):
            log_fn(agent_id, "[LANGGRAPH] Restored single-agent output from checkpoint")
            return {"final_result": state["single_result"], "last_node": "single_worker"}

        res = await run_single_fn(agent_id)
        return {
            "single_result": res,
            "final_result": res,
            "last_node": "single_worker",
            "error": None,
        }

    async def shared_agent_a(state: SwarmGraphState) -> dict[str, Any]:
        agent_id = state["agent_id"]
        on_status_fn(agent_id, "running", "shared_agent_a", None)

        if state.get("out_a"):
            log_fn(agent_id, "[LANGGRAPH] Restored Agent-A (Shared Tab) output from checkpoint")
            return {"last_node": "shared_agent_a"}

        plan = state.get("semantic_plan") or {}
        assignments = {a["worker"]: a for a in plan.get("assignments", [])}
        plan_a = assignments.get("Agent-A", {})
        subtask_a = plan_a.get("subtask") or state["objective"]
        url_a = plan_a.get("target_url")
        url_a_hint = f"\nAssigned URL: {url_a}" if url_a else ""
        req_tools = 1 if _needs_tools(state["objective"]) else 0

        avoidance_block = f"\n\n{state['avoidance_guidance']}" if state.get("avoidance_guidance") else ""
        log_fn(agent_id, "Running Agent-A → Agent-B → Agent-C collaboratively in the SAME shared browser tab...")
        out_a = await run_worker_fn(
            agent_id,
            worker="Agent-A",
            role_title="Navigator",
            role_instructions=(
                "You share a SINGLE browser tab (`shared-tab`) with your peer agents. "
                "Perform your assigned initial step first (e.g. `browser_navigate` to the target URL or "
                "`https://duckduckgo.com/?q=<query>` for web searches, `browser_type`, or `browser_click`) "
                "so the shared page is left in the right state for Agent-B."
            ),
            worker_objective=(
                f"Primary Objective: {state['objective']}{url_a_hint}\n"
                f"Your Assigned Subtask (Agent-A): {subtask_a}\n\n"
                f"Execute your step in the shared browser tab and report exact observed facts.{avoidance_block}"
            ),
            worker_index=0,
            max_iterations=5,
            max_correction_attempts=req_tools,
        )
        return {"out_a": out_a, "last_node": "shared_agent_a", "error": None}

    async def shared_agent_b(state: SwarmGraphState) -> dict[str, Any]:
        agent_id = state["agent_id"]
        on_status_fn(agent_id, "running", "shared_agent_b", None)

        if state.get("out_b"):
            log_fn(agent_id, "[LANGGRAPH] Restored Agent-B (Shared Tab) output from checkpoint")
            return {"last_node": "shared_agent_b"}

        plan = state.get("semantic_plan") or {}
        assignments = {a["worker"]: a for a in plan.get("assignments", [])}
        plan_b = assignments.get("Agent-B", {})
        subtask_b = plan_b.get("subtask") or state["objective"]
        url_b = plan_b.get("target_url")
        shared_state = get_browser_state_fn(agent_id)
        shared_url = shared_state.get("active_url", "about:blank")
        url_hint = (
            f"\nShared Tab Current URL: {shared_url}"
            if shared_url and shared_url != "about:blank"
            else (f"\nAssigned URL: {url_b}" if url_b else "")
        )

        avoidance_block = f"\n\n{state['avoidance_guidance']}" if state.get("avoidance_guidance") else ""
        out_a = state.get("out_a") or ""
        out_b = await run_worker_fn(
            agent_id,
            worker="Agent-B",
            role_title="Analyst",
            role_instructions=(
                "You share the SAME browser tab (`shared-tab`) that Agent-A already opened. "
                "Do NOT assume a blank tab — interact directly with the active page (`browser_extract`, `browser_click`, `browser_scroll`) "
                "and run any needed MCP tools (`set_memory`, `write_query`, `github_*`, `figma_*`, `read_file`)."
            ),
            worker_objective=(
                f"Primary Objective: {state['objective']}{url_hint}\n"
                f"Your Assigned Subtask (Agent-B): {subtask_b}\n\n"
                f"Agent-A (Navigator) completed in this shared tab:\n{out_a[:3000]}\n\n"
                f"Continue working in this same browser tab / MCP tools and report your exact findings.{avoidance_block}"
            ),
            worker_index=1,
            max_iterations=5,
            max_correction_attempts=0,
        )
        return {"out_b": out_b, "last_node": "shared_agent_b", "error": None}

    async def parallel_agents_ab(state: SwarmGraphState) -> dict[str, Any]:
        agent_id = state["agent_id"]
        on_status_fn(agent_id, "running", "parallel_agents_ab", None)

        plan = state.get("semantic_plan") or {}
        assignments = {a["worker"]: a for a in plan.get("assignments", [])}
        plan_a = assignments.get("Agent-A", {})
        plan_b = assignments.get("Agent-B", {})
        subtask_a = plan_a.get("subtask") or state["objective"]
        subtask_b = plan_b.get("subtask") or state["objective"]
        url_a = plan_a.get("target_url")
        url_b = plan_b.get("target_url")
        url_a_hint = f"\nAssigned URL: {url_a}" if url_a else ""
        url_b_hint = f"\nAssigned URL: {url_b}" if url_b else ""
        req_tools = 1 if _needs_tools(state["objective"]) else 0

        coding_mode = state.get("tab_mode") == "code_workspace" or _is_coding_task(state["objective"])
        partial = load_partial_outputs(agent_id)
        existing_a = state.get("out_a") or partial.get("out_a")
        existing_b = state.get("out_b") or partial.get("out_b")
        if existing_a and existing_b:
            clear_partial_outputs(agent_id)
            log_fn(agent_id, "[LANGGRAPH] Restored Agent-A and Agent-B outputs from checkpoint")
            return {"out_a": existing_a, "out_b": existing_b, "last_node": "parallel_agents_ab", "error": None}

        avoidance_block = f"\n\n{state['avoidance_guidance']}" if state.get("avoidance_guidance") else ""

        async def _run_a() -> str:
            if existing_a:
                log_fn(agent_id, "[LANGGRAPH] Restored Agent-A output from checkpoint")
                return existing_a
            res_a = await run_worker_fn(
                agent_id,
                worker="Agent-A",
                role_title="Architect" if coding_mode else "Navigator",
                role_instructions=(
                    "You are the Software Architect working STRICTLY inside the isolated PrismSpace Code Workspace. "
                    "Use `workspace_write_file` to save a concise `PLAN.md` (file structure, components, edge cases, and checks to run). "
                    "Do NOT dump raw source code in your final response, do NOT use `browser_*` tools, and do NOT write to the host filesystem."
                    if coding_mode
                    else (
                        "You own Browser Tab 1 (`Agent-A`). Work independently in your own isolated browser tab. "
                        "If your subtask involves a URL, website, or web search/research (even without an explicit URL), "
                        "use `browser_navigate` (e.g. target URL or `https://duckduckgo.com/?q=<query>`), `browser_click`, "
                        "`browser_extract`, or `browser_screenshot` to inspect real web results. "
                        "Otherwise use the relevant MCP/workspace tools."
                    )
                ),
                worker_objective=(
                    f"Primary Objective: {state['objective']}\n"
                    f"Your Assigned Subtask (Agent-A · Architect): {subtask_a}\n\n"
                    f"Save a concise architecture & check plan to `PLAN.md` via `workspace_write_file`, then briefly confirm what files should be built.{avoidance_block}"
                    if coding_mode
                    else (
                        f"Primary Objective: {state['objective']}{url_a_hint}\n"
                        f"Your Assigned Subtask (Tab 1 · Agent-A): {subtask_a}\n\n"
                        f"Perform your assigned subtask in Browser Tab 1 and report exact observed facts.{avoidance_block}"
                    )
                ),
                worker_index=0,
                max_iterations=3 if coding_mode else 5,
                max_correction_attempts=0 if coding_mode else req_tools,
            )
            save_partial_output(agent_id, "out_a", res_a)
            return res_a

        async def _run_b() -> str:
            if existing_b:
                log_fn(agent_id, "[LANGGRAPH] Restored Agent-B output from checkpoint")
                return existing_b
            res_b = await run_worker_fn(
                agent_id,
                worker="Agent-B",
                role_title="Builder" if coding_mode else "Analyst",
                role_instructions=(
                    "You are the Lead Builder working STRICTLY inside the isolated PrismSpace Code Workspace. "
                    "Create ALL project files directly inside the Workspace using `workspace_write_file` (one tool call per file, e.g. `index.html`, `styles.css`, `app.js`, `main.py`, `main.c`, `Main.java`). "
                    "After writing files, call `workspace_run` to run checks/tests and fix any errors immediately. "
                    "Do NOT dump raw source code into your final reply — finish with a short list of files created and check status. "
                    "Do NOT use `browser_*` tools or host filesystem tools."
                    if coding_mode
                    else (
                        "You own Browser Tab 2 (`Agent-B`). Work concurrently in your own isolated browser tab. "
                        "Use `browser_navigate`, `browser_extract`, `browser_scroll`, and MCP tools "
                        "(`set_memory`, `write_query`, `github_*`, `figma_*`, `read_file`) to complete your assigned subtask."
                    )
                ),
                worker_objective=(
                    f"Primary Objective: {state['objective']}\n"
                    f"Your Assigned Subtask (Agent-B · Builder): {subtask_b}\n\n"
                    f"Create all runnable files inside the Workspace via `workspace_write_file`, verify them with `workspace_run`, and reply briefly with what you built.{avoidance_block}"
                    if coding_mode
                    else (
                        f"Primary Objective: {state['objective']}{url_b_hint}\n"
                        f"Your Assigned Subtask (Tab 2 · Agent-B): {subtask_b}\n\n"
                        f"Perform your assigned subtask in Browser Tab 2 and report exact findings.{avoidance_block}"
                    )
                ),
                worker_index=1,
                max_iterations=8 if coding_mode else 5,
                max_correction_attempts=1 if coding_mode else req_tools,
            )
            save_partial_output(agent_id, "out_b", res_b)
            return res_b

        log_fn(
            agent_id,
            "Launching Agent-A (Architect) and Agent-B (Builder) concurrently for Code Workspace..."
            if coding_mode
            else "Launching Agent-A (Tab 1) and Agent-B (Tab 2) concurrently via LangGraph...",
        )
        res_a, res_b = await asyncio.gather(_run_a(), _run_b(), return_exceptions=True)

        if isinstance(res_a, BaseException):
            raise res_a
        if isinstance(res_b, BaseException):
            raise res_b

        clear_partial_outputs(agent_id)
        return {"out_a": res_a, "out_b": res_b, "last_node": "parallel_agents_ab", "error": None}

    def route_after_ab(state: SwarmGraphState) -> str:
        if int(state.get("max_agents") or 3) >= 3:
            return "agent_c_verify"
        return "combine_ab"

    async def combine_ab(state: SwarmGraphState) -> dict[str, Any]:
        coding_mode = state.get("tab_mode") == "code_workspace" or _is_coding_task(state["objective"])
        if coding_mode:
            combined = (
                f"### Agent-A (Architect)\n{state.get('out_a') or ''}\n\n"
                f"### Agent-B (Builder)\n{state.get('out_b') or ''}"
            )
            return {"final_result": combined, "last_node": "combine_ab"}
        tab_label = "Shared Tab" if state.get("tab_mode") == "same_tab" else "Tab 1 / Tab 2"
        combined = (
            f"### Agent-A ({tab_label} · Navigator)\n{state.get('out_a') or ''}\n\n"
            f"### Agent-B ({tab_label} · Analyst)\n{state.get('out_b') or ''}"
        )
        return {"final_result": combined, "last_node": "combine_ab"}

    async def agent_c_verify(state: SwarmGraphState) -> dict[str, Any]:
        agent_id = state["agent_id"]
        on_status_fn(agent_id, "running", "agent_c_verify", None)

        if state.get("out_c") and state.get("validation_passed") and not state.get("error"):
            log_fn(agent_id, "[LANGGRAPH] Restored Agent-C output from checkpoint")
            return {"final_result": state["out_c"], "last_node": "agent_c_verify"}

        plan = state.get("semantic_plan") or {}
        assignments = {a["worker"]: a for a in plan.get("assignments", [])}
        plan_c = assignments.get("Agent-C", {})
        subtask_c = plan_c.get("subtask") or "Verify findings and synthesize final answer."
        out_a = state.get("out_a") or ""
        out_b = state.get("out_b") or ""
        coding_mode = state.get("tab_mode") == "code_workspace" or _is_coding_task(state["objective"])

        retry_note = ""
        if int(state.get("retry_count") or 0) > 0:
            fb = (state.get("reward_feedback") or "").strip()
            retry_note = "\n\nNote: Previous synthesis did not pass validation. Provide a complete, accurate final response and avoid the failing path."
            if fb:
                retry_note += f"\n{fb}"
        elif state.get("avoidance_guidance"):
            retry_note = f"\n\n{state['avoidance_guidance']}"

        if coding_mode:
            out_c = await run_worker_fn(
                agent_id,
                worker="Agent-C",
                role_title="Tester",
                role_instructions=(
                    "You are the Tester & Debugger working STRICTLY inside the isolated PrismSpace Code Workspace. "
                    "Step 1: Call `workspace_list_files` to inspect every file created. "
                    "Step 2: Call `workspace_run` (e.g. `{\"command\": \"check index.html\"}` or `{\"entry_file\": \"main.py\"}`) to run real checks, compile, or execute tests. "
                    "Step 3: If any error, missing reference, or syntax bug appears, read the file with `workspace_read_file`, fix it with `workspace_write_file`, and re-run `workspace_run` until it passes. "
                    "Final message: concise summary of files verified, checks run, and bugs fixed — do NOT dump full source code. "
                    "Do NOT use `browser_*` tools or host filesystem tools."
                ),
                worker_objective=(
                    f"Primary Objective: {state['objective']}\n"
                    f"Your Assigned Subtask (Agent-C · Tester): {subtask_c}\n\n"
                    f"## Agent-A Notes\n{out_a[:1200]}\n\n"
                    f"## Agent-B Summary\n{out_b[:1200]}\n\n"
                    f"Inspect the workspace files, run checks/commands via `workspace_run`, debug and fix any errors directly in the workspace via `workspace_write_file`, then return a concise summary.{retry_note}"
                ),
                worker_index=2,
                max_iterations=8,
                max_correction_attempts=1,
            )
            return {
                "out_c": out_c,
                "final_result": out_c,
                "last_node": "agent_c_verify",
                "error": None,
            }

        b_state = get_browser_state_fn(agent_id)
        if state.get("tab_mode") == "same_tab":
            shared_url = b_state.get("active_url", "about:blank")
            url_hint = (
                f"\nShared Tab Current URL: {shared_url}"
                if shared_url and shared_url != "about:blank"
                else ""
            )
            role_inst = (
                "You share the SAME browser tab (`shared-tab`). "
                "Optionally call `browser_screenshot` or `browser_extract` on the active shared page to verify details, "
                "then synthesize the complete final answer combining Agent-A and Agent-B's real results."
            )
        else:
            active_urls = [
                f"{w_id}: {w_data.get('url')}"
                for w_id, w_data in (b_state.get("workers") or {}).items()
                if w_data.get("url") and w_data.get("url") != "about:blank"
            ]
            url_hint = ("\nActive Tab URLs:\n- " + "\n- ".join(active_urls)) if active_urls else ""
            role_inst = (
                "You own Browser Tab 3 (`Agent-C`). Your job is verification and final synthesis. "
                "If webpages were inspected, you may optionally call `browser_navigate` + `browser_screenshot` or `get_memory` "
                "in Tab 3 to verify key details, then produce a clear, accurate final answer combining Agent-A and Agent-B's real results."
            )

        out_c = await run_worker_fn(
            agent_id,
            worker="Agent-C",
            role_title="Verifier",
            role_instructions=role_inst,
            worker_objective=(
                f"Primary Objective: {state['objective']}{url_hint}\n"
                f"Your Assigned Subtask (Agent-C): {subtask_c}\n\n"
                f"## Agent-A (Navigator) Output\n{out_a[:3000]}\n\n"
                f"## Agent-B (Analyst) Output\n{out_b[:3000]}\n\n"
                f"Verify any critical details if needed and synthesize the complete final answer.{retry_note}"
            ),
            worker_index=2,
            max_iterations=4,
            max_correction_attempts=0,
        )
        return {
            "out_c": out_c,
            "final_result": out_c,
            "last_node": "agent_c_verify",
            "error": None,
        }

    async def validate_node(state: SwarmGraphState) -> dict[str, Any]:
        agent_id = state["agent_id"]
        log_fn(agent_id, "Running LangGraph validation & quality checks...")
        final_res = state.get("final_result")
        weak = _is_weak_output(final_res)
        retries = int(state.get("retry_count") or 0)

        reward_score: Optional[float] = None
        reward_mode: Optional[str] = None
        reward_feedback = ""
        reward_issues: list[str] = []
        reward_passed = not weak

        if reward_fn is not None:
            try:
                rw = await asyncio.to_thread(
                    reward_fn,
                    state["objective"],
                    final_res or "",
                    task_mode=state.get("tab_mode") or "general",
                    run_id=agent_id,
                    worker="Agent-C" if int(state.get("max_agents") or 3) >= 3 else "Agent-A",
                    node="validate_node",
                )
                reward_score = rw.get("score")
                reward_mode = rw.get("mode")
                reward_feedback = rw.get("feedback") or ""
                reward_issues = list(rw.get("issues") or [])
                reward_passed = bool(rw.get("passed", True)) and not weak
            except Exception as exc:
                log_fn(agent_id, f"[WARN] [MEMORY] Quality check skipped: {exc}")

        if not reward_passed and retries < 1:
            score_txt = f"{reward_score:.2f}" if isinstance(reward_score, (int, float)) else "n/a"
            reason_txt = reward_issues[0] if reward_issues else "output incomplete"
            log_fn(
                agent_id,
                f"⚠️ [MEMORY] Quality score: {score_txt} — RETRY ({reason_txt})",
            )
            return {
                "validation_passed": False,
                "retry_count": retries + 1,
                "reward_score": reward_score,
                "reward_mode": reward_mode,
                "reward_feedback": reward_feedback,
                "reward_issues": reward_issues,
                "rejected_output": final_res or "",
                "out_c": None,
                "single_result": None,
                "last_node": "validate_node",
            }

        if isinstance(reward_score, (int, float)):
            log_fn(
                agent_id,
                f"✓ [MEMORY] Quality score: {reward_score:.2f} — "
                f"{'PASS' if reward_passed else 'ACCEPTED (max retries)'}",
            )

        return {
            "validation_passed": True,
            "reward_score": reward_score,
            "reward_mode": reward_mode,
            "reward_feedback": reward_feedback,
            "reward_issues": reward_issues,
            "last_node": "validate_node",
        }

    def route_after_validate(state: SwarmGraphState) -> str:
        if not state.get("validation_passed", True):
            if int(state.get("max_agents") or 3) <= 1:
                return "single_worker"
            if int(state.get("max_agents") or 3) >= 3:
                return "agent_c_verify"
        return "end"

    builder = StateGraph(SwarmGraphState)
    builder.add_node("plan_node", plan_node)
    builder.add_node("approval_node", approval_node)
    builder.add_node("cancelled_end", cancelled_end)
    builder.add_node("single_worker", single_worker)
    builder.add_node("shared_agent_a", shared_agent_a)
    builder.add_node("shared_agent_b", shared_agent_b)
    builder.add_node("parallel_agents_ab", parallel_agents_ab)
    builder.add_node("combine_ab", combine_ab)
    builder.add_node("agent_c_verify", agent_c_verify)
    builder.add_node("validate_node", validate_node)

    builder.add_edge(START, "plan_node")
    builder.add_edge("plan_node", "approval_node")
    builder.add_conditional_edges(
        "approval_node",
        route_after_approval,
        {
            "cancelled_end": "cancelled_end",
            "single_worker": "single_worker",
            "shared_agent_a": "shared_agent_a",
            "parallel_agents_ab": "parallel_agents_ab",
        },
    )
    builder.add_edge("cancelled_end", END)
    builder.add_edge("single_worker", "validate_node")
    builder.add_edge("shared_agent_a", "shared_agent_b")
    builder.add_conditional_edges(
        "shared_agent_b",
        route_after_ab,
        {"agent_c_verify": "agent_c_verify", "combine_ab": "combine_ab"},
    )
    builder.add_conditional_edges(
        "parallel_agents_ab",
        route_after_ab,
        {"agent_c_verify": "agent_c_verify", "combine_ab": "combine_ab"},
    )
    builder.add_edge("combine_ab", "validate_node")
    builder.add_edge("agent_c_verify", "validate_node")
    builder.add_conditional_edges(
        "validate_node",
        route_after_validate,
        {
            "single_worker": "single_worker",
            "agent_c_verify": "agent_c_verify",
            "end": END,
        },
    )

    return builder.compile(checkpointer=checkpointer)


def _compile_topology_graph(checkpointer: Any):
    """Lightweight compiled graph matching the swarm topology for inspecting checkpoints."""
    async def _noop(state: SwarmGraphState) -> dict[str, Any]:
        return {}

    return build_swarm_graph(
        plan_fn=lambda obj, n: {},
        init_browser_fn=lambda *a, **kw: None,
        get_browser_state_fn=lambda aid: {},
        run_single_fn=lambda aid: asyncio.sleep(0, result=""),
        run_worker_fn=lambda *a, **kw: asyncio.sleep(0, result=""),
        log_fn=lambda aid, msg: None,
        on_status_fn=lambda aid, st, node, extra: None,
        checkpointer=checkpointer,
    )


def _restore_browser_from_state(
    agent_id: str,
    values: dict[str, Any],
    init_browser_fn: Callable[..., Any],
) -> None:
    plan = values.get("semantic_plan")
    if plan:
        init_browser_fn(
            agent_id,
            max_agents=int(values.get("max_agents") or 3),
            tab_mode=values.get("tab_mode") or plan.get("tab_mode", "separate_tabs"),
            tab_reason=values.get("tab_reason") or plan.get("reason", ""),
            semantic_plan=plan,
        )


async def run_or_resume_swarm_graph(
    *,
    agent_id: str,
    initial_state: Optional[dict[str, Any]] = None,
    fallback_initial_state: Optional[dict[str, Any]] = None,
    resume_decision: Optional[bool] = None,
    checkpoint_id: Optional[str] = None,
    plan_fn: Callable[[str, int], dict[str, Any]],
    init_browser_fn: Callable[..., Any],
    get_browser_state_fn: Callable[[str], dict[str, Any]],
    run_single_fn: Callable[[str], Awaitable[str]],
    run_worker_fn: Callable[..., Awaitable[str]],
    log_fn: Callable[[str, str], None],
    on_status_fn: Callable[[str, str, Optional[str], Optional[dict[str, Any]]], None],
    reward_fn: Optional[Callable[..., dict[str, Any]]] = None,
    avoidance_fn: Optional[Callable[..., dict[str, Any]]] = None,
) -> dict[str, Any]:
    """Run, approve/reject (HITL), resume from last checkpoint, or time-travel replay."""
    config: dict[str, Any] = {"configurable": {"thread_id": agent_id}}

    async with AsyncSqliteSaver.from_conn_string(CHECKPOINT_DB_PATH) as checkpointer:
        graph = build_swarm_graph(
            plan_fn=plan_fn,
            init_browser_fn=init_browser_fn,
            get_browser_state_fn=get_browser_state_fn,
            run_single_fn=run_single_fn,
            run_worker_fn=run_worker_fn,
            log_fn=log_fn,
            on_status_fn=on_status_fn,
            checkpointer=checkpointer,
            reward_fn=reward_fn,
            avoidance_fn=avoidance_fn,
        )

        # Case 1: Time-travel replay from an explicit historical checkpoint_id
        if checkpoint_id:
            target_snap = None
            history = [s async for s in graph.aget_state_history(config)]
            for s in history:
                if s.config.get("configurable", {}).get("checkpoint_id") == checkpoint_id:
                    target_snap = s
                    break

            if target_snap is None:
                raise ValueError(f"Checkpoint '{checkpoint_id}' not found for agent '{agent_id}'")

            vals = dict(target_snap.values or {})
            _restore_browser_from_state(agent_id, vals, init_browser_fn)
            clear_partial_outputs(agent_id)

            last_node = vals.get("last_node") or "checkpoint"
            log_fn(agent_id, f"🕰️ [LANGGRAPH TIME-TRAVEL] Replaying from checkpoint {checkpoint_id[:12]} (node={last_node})...")

            # If user picked a terminal snapshot (next == ()), step back one node before END
            if not target_snap.next:
                parent_snap = next((s for s in history if s.next and s.next != ("cancelled_end",)), None)
                if parent_snap is not None:
                    target_snap = parent_snap
                    vals = dict(target_snap.values or {})
                    checkpoint_id = target_snap.config["configurable"]["checkpoint_id"]
                    log_fn(agent_id, f"🕰️ [LANGGRAPH] Terminal snapshot selected — rewinding to runnable checkpoint {checkpoint_id[:12]}")

            replay_config = {"configurable": {"thread_id": agent_id, "checkpoint_id": checkpoint_id}}
            if target_snap.tasks and any(getattr(t, "interrupts", None) for t in target_snap.tasks):
                await graph.ainvoke(Command(resume={"approved": True}), replay_config)
            else:
                await graph.ainvoke(None, replay_config)

        # Case 2: Human-in-the-Loop approval/rejection resume
        elif resume_decision is not None:
            snap = await graph.aget_state(config)
            vals = dict(snap.values or {})
            _restore_browser_from_state(agent_id, vals, init_browser_fn)
            await graph.ainvoke(Command(resume={"approved": resume_decision}), config)

        # Case 3: Fresh execution
        elif initial_state is not None:
            clear_partial_outputs(agent_id)
            await graph.ainvoke(initial_state, config)

        # Case 4: Resume interrupted / failed / cancelled run from latest checkpoint
        else:
            snap = await graph.aget_state(config)
            if not snap or not snap.values:
                if fallback_initial_state is None:
                    raise ValueError(f"No LangGraph checkpoint found for agent '{agent_id}'")
                log_fn(agent_id, "[LANGGRAPH] No prior checkpoint found — starting fresh execution from saved request")
                await graph.ainvoke(fallback_initial_state, config)
            else:
                vals = dict(snap.values or {})
                _restore_browser_from_state(agent_id, vals, init_browser_fn)
                has_interrupt = bool(snap.tasks and any(getattr(t, "interrupts", None) for t in snap.tasks))

                if has_interrupt:
                    log_fn(agent_id, "🔄 [LANGGRAPH] Resuming interrupted Human-in-the-Loop checkpoint...")
                    await graph.ainvoke(Command(resume={"approved": True}), config)
                elif snap.next:
                    log_fn(agent_id, f"🔄 [LANGGRAPH] Resuming from checkpoint -> next={list(snap.next)}...")
                    await graph.ainvoke(None, config)
                else:
                    # Terminal run (e.g. cancelled_end or failed validate_node): fork from plan_node / re-verify
                    if vals.get("approved") is False or vals.get("last_node") == "cancelled_end":
                        log_fn(agent_id, "🔄 [LANGGRAPH] Unblocking cancelled HITL checkpoint via LangGraph state fork...")
                        await graph.aupdate_state(
                            config,
                            {"approved": True, "error": None},
                            as_node="plan_node",
                        )
                        await graph.ainvoke(None, config)
                    else:
                        history = [s async for s in graph.aget_state_history(config)]
                        runnable = next(
                            (s for s in history if s.next and s.next != ("cancelled_end",)),
                            None,
                        )
                        if runnable is not None:
                            r_cp = runnable.config["configurable"]["checkpoint_id"]
                            r_cfg = {"configurable": {"thread_id": agent_id, "checkpoint_id": r_cp}}
                            log_fn(agent_id, f"🔄 [LANGGRAPH] Rewinding ended run to checkpoint {r_cp[:12]} (next={list(runnable.next)})...")
                            await graph.ainvoke(None, r_cfg)
                        elif fallback_initial_state is not None:
                            log_fn(agent_id, "🔄 [LANGGRAPH] Re-running from saved objective...")
                            await graph.ainvoke(fallback_initial_state, config)

        final_snap = await graph.aget_state(config)
        final_vals = dict(final_snap.values or {})
        has_pending_interrupt = bool(
            final_snap.tasks and any(getattr(t, "interrupts", None) for t in final_snap.tasks)
        )
        return {
            "status": "interrupted" if has_pending_interrupt else "completed",
            "state": final_vals,
            "next": list(final_snap.next or ()),
        }


async def list_checkpoints(agent_id: str) -> list[dict[str, Any]]:
    """Return ordered LangGraph checkpoints for time-travel inspection & replay."""
    config = {"configurable": {"thread_id": agent_id}}
    history: list[dict[str, Any]] = []
    async with AsyncSqliteSaver.from_conn_string(CHECKPOINT_DB_PATH) as checkpointer:
        graph = _compile_topology_graph(checkpointer)
        async for snap in graph.aget_state_history(config):
            vals = snap.values or {}
            meta = snap.metadata or {}
            cp_id = snap.config.get("configurable", {}).get("checkpoint_id")
            if not cp_id:
                continue
            history.append(
                {
                    "checkpoint_id": cp_id,
                    "step": meta.get("step", len(history)),
                    "last_node": vals.get("last_node") or "start",
                    "next": list(snap.next or ()),
                    "tab_mode": vals.get("tab_mode"),
                    "has_plan": bool(vals.get("semantic_plan")),
                    "has_out_a": bool(vals.get("out_a")),
                    "has_out_b": bool(vals.get("out_b")),
                    "has_out_c": bool(vals.get("out_c")),
                    "has_final": bool(vals.get("final_result")),
                    "created_at": snap.created_at,
                }
            )
    return history


async def count_checkpoints(agent_id: str) -> int:
    try:
        return len(await list_checkpoints(agent_id))
    except Exception:
        return 0
