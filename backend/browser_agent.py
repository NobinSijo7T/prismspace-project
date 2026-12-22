# Copyright 2026 Prism AI Labs.
# SPDX-License-Identifier: Apache-2.0
"""
Multi-Agent Playwright Browser Automation & Cursor Telemetry Engine
====================================================================
Provides isolated Playwright BrowserContexts per worker agent (Agent-A,
Agent-B, Agent-C) on a dedicated background thread (Windows-safe with
uvicorn --reload) and exposes live screenshots + cursor coordinates for
the PrismSpace Multi-Agent UI window.
"""

from __future__ import annotations

import base64
import concurrent.futures
import os
import queue
import threading
import time
import uuid
from datetime import datetime
from typing import Any, Callable, Optional
from urllib.parse import parse_qs, urlencode, urlparse

VIEWPORT_WIDTH = 1280
VIEWPORT_HEIGHT = 720

WORKER_PROFILES: dict[str, dict[str, Any]] = {
    "Agent-A": {
        "role": "Navigator",
        "color": "#00df81",
        "default_x": 280.0,
        "default_y": 210.0,
    },
    "Agent-B": {
        "role": "Analyst",
        "color": "#38bdf8",
        "default_x": 640.0,
        "default_y": 360.0,
    },
    "Agent-C": {
        "role": "MCP Manager",
        "color": "#ff9f0a",
        "default_x": 860.0,
        "default_y": 260.0,
    },
    "Agent-D": {
        "role": "Verifier",
        "color": "#a78bfa",
        "default_x": 980.0,
        "default_y": 470.0,
    },
}

BROWSER_TOOLS = {
    "browser_navigate",
    "browser_click",
    "browser_type",
    "browser_scroll",
    "browser_extract",
    "browser_screenshot",
    "browser_close",
    "playwright_navigate",
    "playwright_click",
    "playwright_type",
    "playwright_scroll",
    "playwright_extract",
    "playwright_screenshot",
    "playwright_close",
}

_STATE_LOCK = threading.RLock()
_SESSIONS: dict[str, dict[str, Any]] = {}


def _now_iso() -> str:
    return datetime.utcnow().isoformat()


def _normalize_url(raw_url: str) -> str:
    url = (raw_url or "").strip()
    if not url:
        raise ValueError("URL is required for browser_navigate.")
    if not url.startswith(("http://", "https://", "about:", "data:")):
        url = f"https://{url}"

    # Force all web search engine navigations to Bing for fast, reliable results
    try:
        parsed = urlparse(url)
        host = (parsed.hostname or "").lower()
        is_search_host = (
            host == "duckduckgo.com"
            or host.endswith(".duckduckgo.com")
            or host in ("www.google.com", "google.com", "search.brave.com", "search.yahoo.com")
            or (host.startswith("www.google.") and parsed.path.startswith("/search"))
        )
        if is_search_host:
            qs = parse_qs(parsed.query)
            q_vals = qs.get("q") or qs.get("p") or qs.get("query") or []
            query_text = (q_vals[0] if q_vals else "").strip()
            if query_text:
                return f"https://www.bing.com/search?{urlencode({'q': query_text})}"
            return "https://www.bing.com"
    except Exception:
        pass

    return url


def _detect_bot_challenge(page: Any, url: str, title: str, text: str) -> Optional[str]:
    """Detect CAPTCHA / anti-bot verification gates (detection only — never bypasses)."""
    low_url = (url or "").lower()
    low_title = (title or "").lower()
    low_text = (text or "").lower()

    if any(
        marker in low_url
        for marker in (
            "/sorry/",
            "challenges.cloudflare.com",
            "captcha",
            "bot-check",
            "security-check",
        )
    ):
        return f"challenge URL ({url})"

    title_markers = (
        "just a moment",
        "attention required",
        "verify you are human",
        "are you a robot",
        "human verification",
        "access denied",
        "security check",
        "one more step",
        "pardon our interruption",
        "robot check",
    )
    for m in title_markers:
        if m in low_title:
            return f"page title matched '{m}'"

    # Phrase checks only on short/gate-like pages to avoid false positives on articles
    if len(low_text) < 2500:
        body_markers = (
            "verify you are human",
            "are you a robot",
            "checking your browser before accessing",
            "enable javascript and cookies to continue",
            "unusual traffic from your computer",
            "complete the security check",
            "please verify that you are not a robot",
            "press & hold",
            "human verification",
            "pardon our interruption",
        )
        for m in body_markers:
            if m in low_text:
                return f"page text matched '{m}'"

    try:
        dom_hit = page.evaluate(
            """() => {
                const selectors = [
                    'iframe[src*="recaptcha"]',
                    'iframe[src*="hcaptcha"]',
                    'iframe[src*="challenges.cloudflare.com"]',
                    'iframe[src*="turnstile"]',
                    '#cf-challenge-running',
                    '#challenge-form',
                    '.cf-turnstile',
                    '#px-captcha',
                    '.g-recaptcha',
                    '.h-captcha',
                ];
                for (const sel of selectors) {
                    if (document.querySelector(sel)) return sel;
                }
                return '';
            }"""
        )
        if dom_hit:
            # Only treat widget presence as a gate if the main page body is very sparse
            if len(low_text) < 1200 or "cloudflare" in dom_hit or "challenge" in dom_hit or "px-captcha" in dom_hit:
                return f"challenge element '{dom_hit}'"
    except Exception:
        pass

    return None


def _worker_profile(worker: str) -> dict[str, Any]:
    return WORKER_PROFILES.get(
        worker,
        {
            "role": "Worker",
            "color": "#00df81",
            "default_x": 640.0,
            "default_y": 360.0,
        },
    )


def init_browser_session(
    run_id: str,
    max_agents: int = 4,
    *,
    tab_mode: Optional[str] = None,
    tab_reason: Optional[str] = None,
    semantic_plan: Optional[dict[str, Any]] = None,
) -> dict[str, Any]:
    """Ensure a live browser telemetry state exists for `run_id`."""
    count = max(1, min(4, int(max_agents or 4)))
    worker_names = [f"Agent-{chr(65 + i)}" for i in range(count)]

    with _STATE_LOCK:
        existing = _SESSIONS.get(run_id)
        if existing is not None:
            if tab_mode is not None:
                existing["tab_mode"] = tab_mode
            if tab_reason is not None:
                existing["tab_reason"] = tab_reason
            if semantic_plan is not None:
                existing["semantic_plan"] = semantic_plan
                assignments = {
                    a.get("worker"): a for a in semantic_plan.get("assignments", [])
                }
                for w_name, w_state in existing["workers"].items():
                    assigned = assignments.get(w_name, {})
                    w_state["tab_id"] = (
                        "shared-tab"
                        if existing.get("tab_mode") == "same_tab"
                        else w_name
                    )
                    if assigned.get("subtask"):
                        w_state["subtask"] = assigned["subtask"]
            return existing

        resolved_mode = tab_mode or "separate_tabs"
        assignments = (
            {a.get("worker"): a for a in semantic_plan.get("assignments", [])}
            if semantic_plan
            else {}
        )
        workers: dict[str, dict[str, Any]] = {}
        for name in worker_names:
            prof = _worker_profile(name)
            assigned = assignments.get(name, {})
            workers[name] = {
                "id": name,
                "role": prof["role"],
                "color": prof["color"],
                "tab_id": "shared-tab" if resolved_mode == "same_tab" else name,
                "subtask": assigned.get("subtask", ""),
                "x": prof["default_x"],
                "y": prof["default_y"],
                "action": "idle",
                "target": "Standby",
                "url": "about:blank",
                "title": "Standby",
                "screenshot": None,
                "active": False,
                "click_seq": 0,
                "updated_at": _now_iso(),
            }

        session = {
            "run_id": run_id,
            "active": True,
            "browser_used": False,
            "tab_mode": resolved_mode,
            "tab_reason": tab_reason or "",
            "semantic_plan": semantic_plan,
            "viewport": {"width": VIEWPORT_WIDTH, "height": VIEWPORT_HEIGHT},
            "active_worker": worker_names[0],
            "active_url": "about:blank",
            "active_title": "Browser Sandbox Standby",
            "screenshot": None,
            "workers": workers,
            "events": [],
            "updated_at": _now_iso(),
        }
        _SESSIONS[run_id] = session
        return session


def get_browser_state(run_id: str) -> dict[str, Any]:
    """Return a JSON-serializable snapshot of the browser window and 3 agent cursors."""
    with _STATE_LOCK:
        session = _SESSIONS.get(run_id)
        if not session:
            return {
                "run_id": run_id,
                "active": False,
                "browser_used": False,
                "tab_mode": "separate_tabs",
                "tab_reason": "",
                "semantic_plan": None,
                "viewport": {"width": VIEWPORT_WIDTH, "height": VIEWPORT_HEIGHT},
                "active_worker": "Agent-A",
                "active_url": "about:blank",
                "active_title": "Browser Standby",
                "screenshot": None,
                "cursors": [],
                "workers": {},
                "events": [],
                "updated_at": _now_iso(),
            }

        workers_copy = {k: dict(v) for k, v in session["workers"].items()}
        cursors = list(workers_copy.values())
        return {
            "run_id": run_id,
            "active": session["active"],
            "browser_used": session["browser_used"],
            "tab_mode": session.get("tab_mode", "separate_tabs"),
            "tab_reason": session.get("tab_reason", ""),
            "semantic_plan": session.get("semantic_plan"),
            "viewport": dict(session["viewport"]),
            "active_worker": session["active_worker"],
            "active_url": session["active_url"],
            "active_title": session["active_title"],
            "screenshot": session["screenshot"],
            "cursors": cursors,
            "workers": workers_copy,
            "events": list(session["events"]),
            "updated_at": session["updated_at"],
        }


def get_worker_tab_id(run_id: str, worker: str) -> str:
    """Return 'shared-tab' when agents share one tab, or `worker` for separate tabs."""
    with _STATE_LOCK:
        session = _SESSIONS.get(run_id)
        if not session:
            return worker
        if session.get("tab_mode") == "same_tab":
            return "shared-tab"
        return session["workers"].get(worker, {}).get("tab_id") or worker


def update_worker_cursor(
    run_id: str,
    worker: str,
    action: str,
    target: str = "",
    *,
    x: Optional[float] = None,
    y: Optional[float] = None,
    url: Optional[str] = None,
    title: Optional[str] = None,
    screenshot: Optional[str] = None,
    active: bool = True,
    increment_click: bool = False,
    browser_used: bool = False,
) -> None:
    """Update a worker's cursor position/action and append a timeline event."""
    session = init_browser_session(run_id, max_agents=3)
    with _STATE_LOCK:
        if worker not in session["workers"]:
            prof = _worker_profile(worker)
            session["workers"][worker] = {
                "id": worker,
                "role": prof["role"],
                "color": prof["color"],
                "tab_id": "shared-tab" if session.get("tab_mode") == "same_tab" else worker,
                "subtask": "",
                "x": prof["default_x"],
                "y": prof["default_y"],
                "action": "idle",
                "target": "Standby",
                "url": "about:blank",
                "title": "Standby",
                "screenshot": None,
                "active": False,
                "click_seq": 0,
                "updated_at": _now_iso(),
            }

        w = session["workers"][worker]
        if x is not None:
            w["x"] = max(12.0, min(float(VIEWPORT_WIDTH - 12), float(x)))
        if y is not None:
            w["y"] = max(12.0, min(float(VIEWPORT_HEIGHT - 12), float(y)))
        w["action"] = action
        if target:
            w["target"] = target[:140]
        if url is not None:
            w["url"] = url
        if title is not None:
            w["title"] = title
        if screenshot is not None:
            w["screenshot"] = screenshot
            session["screenshot"] = screenshot
        w["active"] = active
        if increment_click:
            w["click_seq"] = int(w.get("click_seq", 0)) + 1
        w["updated_at"] = _now_iso()

        # When working in the same shared tab, keep all peer workers synced to the live page state.
        if session.get("tab_mode") == "same_tab":
            for peer_id, peer in session["workers"].items():
                if peer_id == worker:
                    continue
                if url is not None:
                    peer["url"] = url
                if title is not None:
                    peer["title"] = title
                if screenshot is not None:
                    peer["screenshot"] = screenshot

        if browser_used:
            session["browser_used"] = True
        if active:
            session["active_worker"] = worker
        if url is not None:
            session["active_url"] = url
        if title is not None:
            session["active_title"] = title
        session["updated_at"] = _now_iso()

        if action not in ("idle",):
            session["events"].append(
                {
                    "id": uuid.uuid4().hex[:8],
                    "worker": worker,
                    "role": w["role"],
                    "color": w["color"],
                    "action": action,
                    "target": w["target"],
                    "url": w["url"],
                    "x": round(w["x"], 1),
                    "y": round(w["y"], 1),
                    "timestamp": datetime.utcnow().strftime("%H:%M:%S"),
                }
            )
            if len(session["events"]) > 40:
                session["events"] = session["events"][-40:]


def mark_browser_run_finished(run_id: str) -> None:
    """Mark all workers inactive at the end of an agent run while keeping last frame."""
    with _STATE_LOCK:
        session = _SESSIONS.get(run_id)
        if not session:
            return
        session["active"] = False
        session["updated_at"] = _now_iso()
        for w in session["workers"].values():
            w["active"] = False
            if w["action"] not in ("done", "idle"):
                w["action"] = "done"


class _PlaywrightWorkerThread:
    """Owns a single Playwright sync instance on a dedicated daemon thread."""

    def __init__(self) -> None:
        self._queue: queue.Queue[
            tuple[Callable[[], Any], concurrent.futures.Future]
        ] = queue.Queue()
        self._thread: Optional[threading.Thread] = None
        self._start_lock = threading.Lock()
        self._pw: Any = None
        self._browser: Any = None
        # (run_id, worker) -> {"context": BrowserContext, "page": Page}
        self._pages: dict[tuple[str, str], dict[str, Any]] = {}

    def _ensure_thread(self) -> None:
        with self._start_lock:
            if self._thread and self._thread.is_alive():
                return
            self._thread = threading.Thread(
                target=self._loop,
                name="prism-playwright-worker",
                daemon=True,
            )
            self._thread.start()

    def _ensure_browser(self) -> Any:
        if self._browser is not None and self._browser.is_connected():
            return self._browser

        from playwright.sync_api import sync_playwright

        if self._pw is None:
            self._pw = sync_playwright().start()

        headless = os.getenv("PRISM_HEADLESS_BROWSER", "true").lower() not in (
            "0",
            "false",
            "no",
        )
        launch_args = [
            "--disable-blink-features=AutomationControlled",
            "--no-sandbox",
        ]

        # Try bundled Chromium first, then fall back to system Edge/Chrome if needed.
        errors: list[str] = []
        for kwargs in (
            {"headless": headless, "args": launch_args},
            {"headless": headless, "channel": "msedge", "args": launch_args},
            {"headless": headless, "channel": "chrome", "args": launch_args},
        ):
            try:
                self._browser = self._pw.chromium.launch(**kwargs)
                return self._browser
            except Exception as exc:  # noqa: BLE001
                errors.append(str(exc))

        raise RuntimeError(
            "Unable to launch Chromium/Edge/Chrome via Playwright. "
            "Run `python -m playwright install chromium` in backend. "
            f"Details: {' | '.join(errors)}"
        )

    def get_page(self, run_id: str, worker: str) -> Any:
        key = (run_id, worker)
        entry = self._pages.get(key)
        if entry is not None:
            page = entry["page"]
            if not page.is_closed():
                return page

        browser = self._ensure_browser()
        context = browser.new_context(
            viewport={"width": VIEWPORT_WIDTH, "height": VIEWPORT_HEIGHT},
            locale="en-US",
            extra_http_headers={"Accept-Language": "en-US,en;q=0.9"},
            user_agent=(
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                "AppleWebKit/537.36 (KHTML, like Gecko) "
                "Chrome/131.0.0.0 Safari/537.36"
            ),
        )
        page = context.new_page()
        page.set_default_timeout(15000)
        self._pages[key] = {"context": context, "page": page}
        return page

    def close_worker(self, run_id: str, worker: Optional[str] = None) -> int:
        closed = 0
        keys = [
            k
            for k in list(self._pages.keys())
            if k[0] == run_id and (worker is None or k[1] == worker)
        ]
        for key in keys:
            entry = self._pages.pop(key, None)
            if entry:
                try:
                    entry["context"].close()
                except Exception:  # noqa: BLE001
                    pass
                closed += 1
        return closed

    def _loop(self) -> None:
        while True:
            fn, fut = self._queue.get()
            if fut.cancelled():
                continue
            try:
                res = fn()
                fut.set_result(res)
            except Exception as exc:  # noqa: BLE001
                fut.set_exception(exc)

    def submit(self, fn: Callable[[], Any], timeout: float = 45.0) -> Any:
        self._ensure_thread()
        fut: concurrent.futures.Future = concurrent.futures.Future()
        self._queue.put((fn, fut))
        return fut.result(timeout=timeout)

    def shutdown(self) -> None:
        if not self._thread or not self._thread.is_alive():
            return

        def _close_all() -> None:
            for key in list(self._pages.keys()):
                entry = self._pages.pop(key, None)
                if entry:
                    try:
                        entry["context"].close()
                    except Exception:  # noqa: BLE001
                        pass
            if self._browser is not None:
                try:
                    self._browser.close()
                except Exception:  # noqa: BLE001
                    pass
                self._browser = None
            if self._pw is not None:
                try:
                    self._pw.stop()
                except Exception:  # noqa: BLE001
                    pass
                self._pw = None

        try:
            self.submit(_close_all, timeout=5.0)
        except Exception:  # noqa: BLE001
            pass


_PW_THREAD = _PlaywrightWorkerThread()


def shutdown_browser_engine() -> None:
    """Cleanly close any active Playwright contexts and browser processes."""
    _PW_THREAD.shutdown()


def _capture_screenshot_data_url(page: Any, full_page: bool = False) -> str:
    raw = page.screenshot(type="jpeg", quality=70, full_page=full_page)
    encoded = base64.b64encode(raw).decode("ascii")
    return f"data:image/jpeg;base64,{encoded}"


def _locate_target(page: Any, selector: str = "", text: str = "") -> tuple[Any, float, float]:
    """Resolve a Playwright locator and return (locator, center_x, center_y)."""
    locator = None
    if selector:
        locator = page.locator(selector).first
    elif text:
        locator = page.get_by_text(text, exact=False).first

    if locator is None:
        return None, VIEWPORT_WIDTH / 2.0, VIEWPORT_HEIGHT / 2.0

    try:
        locator.scroll_into_view_if_needed(timeout=3000)
    except Exception:  # noqa: BLE001
        pass

    box = None
    try:
        box = locator.bounding_box(timeout=3000)
    except Exception:  # noqa: BLE001
        box = None

    if box:
        cx = box["x"] + box["width"] / 2.0
        cy = box["y"] + box["height"] / 2.0
        return locator, cx, cy
    return locator, VIEWPORT_WIDTH / 2.0, VIEWPORT_HEIGHT / 2.0


def execute_browser_tool(
    tool: str,
    args: dict[str, Any],
    *,
    run_id: str,
    worker: str = "Agent-A",
    log_fn: Optional[Callable[[str, str], None]] = None,
) -> str:
    """Execute a Playwright browser MCP tool synchronously via the dedicated worker thread."""
    normalized_tool = tool.lower().replace("playwright_", "browser_")
    target_worker = str(args.get("worker") or worker or "Agent-A")
    init_browser_session(run_id, max_agents=3)

    def _emit(msg: str) -> None:
        if log_fn:
            log_fn(run_id, msg)

    def _run_on_thread() -> str:
        if normalized_tool == "browser_close":
            target = args.get("worker")
            close_key = get_worker_tab_id(run_id, str(target)) if target else None
            closed = _PW_THREAD.close_worker(run_id, close_key)
            update_worker_cursor(
                run_id,
                target_worker,
                "done",
                "Closed browser context",
                active=False,
                browser_used=True,
            )
            _emit(f"[BROWSER] {target_worker} closed {closed} browser context(s)")
            return f"Closed {closed} browser context(s)."

        tab_key = get_worker_tab_id(run_id, target_worker)
        page = _PW_THREAD.get_page(run_id, tab_key)

        if normalized_tool == "browser_navigate":
            url = _normalize_url(str(args.get("url", "")))
            wait_until = str(args.get("wait_until", "domcontentloaded"))
            if wait_until not in ("load", "domcontentloaded", "networkidle", "commit"):
                wait_until = "domcontentloaded"

            update_worker_cursor(
                run_id,
                target_worker,
                "navigate",
                url,
                x=VIEWPORT_WIDTH * 0.45,
                y=56.0,
                url=url,
                active=True,
                increment_click=True,
                browser_used=True,
            )
            try:
                page.goto(url, wait_until=wait_until, timeout=18000)
            except Exception as nav_exc:
                # Slow third-party trackers often stall load even after useful DOM is ready
                if "timeout" not in str(nav_exc).lower():
                    raise
            if "bing.com/search" in (page.url or "").lower():
                try:
                    page.wait_for_selector("#b_results li.b_algo, #b_results", timeout=2500)
                except Exception:
                    pass
            else:
                time.sleep(0.2)
            title = page.title() or page.url
            shot = _capture_screenshot_data_url(page)
            update_worker_cursor(
                run_id,
                target_worker,
                "navigate",
                page.url,
                x=VIEWPORT_WIDTH * 0.5,
                y=VIEWPORT_HEIGHT * 0.35,
                url=page.url,
                title=title,
                screenshot=shot,
                active=True,
                browser_used=True,
            )
            _emit(f"[BROWSER] {target_worker} navigated to {page.url} (title: {title[:60]})")

            snippet = page.evaluate(
                "() => (document.body?.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 1200)"
            )
            challenge_reason = _detect_bot_challenge(page, page.url, title, snippet)
            if challenge_reason:
                _emit(
                    f"[BROWSER] {target_worker} blocked by CAPTCHA/verification gate on {page.url} ({challenge_reason}) — switching to fallback source"
                )
                return (
                    f"[BLOCKED_BY_CAPTCHA] {page.url} is gated by a CAPTCHA or anti-bot verification challenge ({challenge_reason}).\n"
                    f"Do NOT attempt to solve, click through, wait out, or bypass it.\n"
                    f"Immediately navigate to a different accessible search result or open source (e.g., official manufacturer spec pages, Wikipedia, GSMArena, or another Bing search query)."
                )
            return (
                f"Navigated {target_worker} to {page.url}\n"
                f"Title: {title}\n"
                f"Viewport: {VIEWPORT_WIDTH}x{VIEWPORT_HEIGHT}\n"
                f"Text Preview:\n{snippet}"
            )

        if normalized_tool == "browser_click":
            selector = str(args.get("selector", "")).strip()
            text = str(args.get("text", "")).strip()
            explicit_x = args.get("x")
            explicit_y = args.get("y")

            if explicit_x is not None and explicit_y is not None:
                cx, cy = float(explicit_x), float(explicit_y)
                page.mouse.move(cx, cy)
                page.mouse.click(cx, cy)
                target_desc = f"({int(cx)}, {int(cy)})"
            else:
                if not selector and not text:
                    return "Error: browser_click requires `selector`, `text`, or `x` & `y`."
                locator, cx, cy = _locate_target(page, selector=selector, text=text)
                page.mouse.move(cx, cy)
                if locator is not None:
                    locator.click(timeout=10000)
                else:
                    page.mouse.click(cx, cy)
                target_desc = selector or f'text="{text}"'

            time.sleep(0.25)
            title = page.title() or page.url
            shot = _capture_screenshot_data_url(page)
            update_worker_cursor(
                run_id,
                target_worker,
                "click",
                target_desc,
                x=cx,
                y=cy,
                url=page.url,
                title=title,
                screenshot=shot,
                active=True,
                increment_click=True,
                browser_used=True,
            )
            _emit(f"[BROWSER] {target_worker} clicked {target_desc} at ({int(cx)}, {int(cy)})")
            return f"{target_worker} clicked {target_desc} at ({int(cx)}, {int(cy)}). Current URL: {page.url} (Title: {title})"

        if normalized_tool == "browser_type":
            selector = str(args.get("selector", "")).strip()
            text_val = str(args.get("text", ""))
            submit = bool(args.get("submit", False))
            if not selector:
                return "Error: browser_type requires `selector`."

            locator, cx, cy = _locate_target(page, selector=selector)
            page.mouse.move(cx, cy)
            if locator is not None:
                locator.click(timeout=10000)
                locator.fill(text_val, timeout=10000)
                if submit:
                    locator.press("Enter")
                    time.sleep(0.35)
            time.sleep(0.2)
            title = page.title() or page.url
            shot = _capture_screenshot_data_url(page)
            update_worker_cursor(
                run_id,
                target_worker,
                "type",
                f'{selector} <- "{text_val[:30]}"',
                x=cx,
                y=cy,
                url=page.url,
                title=title,
                screenshot=shot,
                active=True,
                increment_click=True,
                browser_used=True,
            )
            _emit(f'[BROWSER] {target_worker} typed into {selector} at ({int(cx)}, {int(cy)})')
            return f'{target_worker} typed "{text_val}" into {selector} (submit={submit}). URL: {page.url}'

        if normalized_tool == "browser_scroll":
            direction = str(args.get("direction", "down")).lower()
            amount = int(args.get("amount", 480))
            delta_y = -abs(amount) if direction == "up" else abs(amount)
            cx, cy = VIEWPORT_WIDTH * 0.5, VIEWPORT_HEIGHT * 0.5
            page.mouse.move(cx, cy)
            page.mouse.wheel(0, delta_y)
            time.sleep(0.2)
            title = page.title() or page.url
            shot = _capture_screenshot_data_url(page)
            update_worker_cursor(
                run_id,
                target_worker,
                "scroll",
                f"{direction} {abs(amount)}px",
                x=cx,
                y=cy + (90 if delta_y > 0 else -90),
                url=page.url,
                title=title,
                screenshot=shot,
                active=True,
                browser_used=True,
            )
            _emit(f"[BROWSER] {target_worker} scrolled {direction} by {abs(amount)}px")
            return f"{target_worker} scrolled {direction} by {abs(amount)}px on {page.url}"

        if normalized_tool == "browser_extract":
            selector = str(args.get("selector", "")).strip()
            include_links = bool(args.get("include_links", True))
            cx, cy = VIEWPORT_WIDTH * 0.5, VIEWPORT_HEIGHT * 0.45

            if selector:
                _, cx, cy = _locate_target(page, selector=selector)

            data = page.evaluate(
                """({ selector, includeLinks }) => {
                    const isBingSearch = location.hostname.includes('bing.com') && location.pathname.startsWith('/search');
                    if (isBingSearch && !selector) {
                        const items = Array.from(document.querySelectorAll('#b_results li.b_algo')).slice(0, 12);
                        const results = items.map(li => {
                            const a = li.querySelector('h2 a[href]');
                            const desc = li.querySelector('.b_caption p, p');
                            return {
                                text: (a?.innerText || '').trim().slice(0, 120),
                                href: a?.href || '',
                                snippet: (desc?.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 260),
                            };
                        }).filter(r => r.href);
                        const headings = results.map(r => `RESULT: ${r.text}`);
                        const text = results.map((r, i) => `${i + 1}. ${r.text}\\n   URL: ${r.href}\\n   Snippet: ${r.snippet}`).join('\\n\\n').slice(0, 4000);
                        return {
                            url: location.href,
                            title: document.title,
                            headings,
                            text: text || (document.body?.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 4000),
                            links: includeLinks ? results.map(r => ({ text: r.text, href: r.href })) : [],
                        };
                    }
                    const root = selector ? document.querySelector(selector) : document.body;
                    const text = (root?.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 4000);
                    const headings = Array.from(document.querySelectorAll('h1,h2,h3'))
                      .slice(0, 12)
                      .map(h => `${h.tagName}: ${(h.innerText || '').trim()}`);
                    const links = includeLinks
                      ? Array.from(document.querySelectorAll('a[href]'))
                          .slice(0, 15)
                          .map(a => ({ text: (a.innerText || '').trim().slice(0, 80), href: a.href }))
                      : [];
                    return { url: location.href, title: document.title, headings, text, links };
                }""",
                {"selector": selector, "includeLinks": includeLinks},
            )
            shot = _capture_screenshot_data_url(page)
            update_worker_cursor(
                run_id,
                target_worker,
                "extract",
                selector or "DOM content",
                x=cx,
                y=cy,
                url=page.url,
                title=data.get("title") or page.url,
                screenshot=shot,
                active=True,
                browser_used=True,
            )
            _emit(f"[BROWSER] {target_worker} extracted DOM content from {page.url}")

            challenge_reason = _detect_bot_challenge(
                page,
                str(data.get("url") or page.url),
                str(data.get("title") or ""),
                str(data.get("text") or ""),
            )
            if challenge_reason:
                _emit(
                    f"[BROWSER] {target_worker} detected CAPTCHA/verification gate on {page.url} ({challenge_reason}) — skipping"
                )
                return (
                    f"[BLOCKED_BY_CAPTCHA] {data.get('url') or page.url} is gated by a CAPTCHA or anti-bot verification challenge ({challenge_reason}).\n"
                    f"Do NOT attempt to solve, click through, wait out, or bypass it.\n"
                    f"Immediately move to another accessible search result or open source (e.g., official spec pages, Wikipedia, GSMArena, or Bing search snippets)."
                )

            headings_str = "\n".join(f"  - {h}" for h in data.get("headings", []))
            links_str = "\n".join(
                f"  - {l.get('text') or '(link)'}: {l.get('href')}"
                for l in data.get("links", [])
            )
            return (
                f"URL: {data.get('url')}\n"
                f"Title: {data.get('title')}\n"
                f"Headings:\n{headings_str or '  (none)'}\n\n"
                f"Links:\n{links_str or '  (none)'}\n\n"
                f"Text:\n{data.get('text', '')}"
            )

        if normalized_tool == "browser_screenshot":
            full_page = bool(args.get("full_page", False))
            title = page.title() or page.url
            shot = _capture_screenshot_data_url(page, full_page=full_page)
            update_worker_cursor(
                run_id,
                target_worker,
                "screenshot",
                page.url,
                url=page.url,
                title=title,
                screenshot=shot,
                active=True,
                browser_used=True,
            )
            _emit(f"[BROWSER] {target_worker} captured viewport screenshot of {page.url}")
            return f"Captured live screenshot for {target_worker} at {page.url} ({VIEWPORT_WIDTH}x{VIEWPORT_HEIGHT})."

        return f"Unsupported browser tool: {tool}"

    try:
        return _PW_THREAD.submit(_run_on_thread, timeout=45.0)
    except Exception as exc:  # noqa: BLE001
        update_worker_cursor(
            run_id,
            target_worker,
            "error",
            str(exc)[:100],
            active=False,
            browser_used=True,
        )
        _emit(f"[BROWSER] {target_worker} error: {exc}")
        return f"Browser tool `{tool}` error: {exc}"
