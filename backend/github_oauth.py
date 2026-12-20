# Copyright 2026 Prism AI Labs.
# SPDX-License-Identifier: Apache-2.0
"""
Per-user GitHub OAuth store for PrismSpace Hive Bridge.
- One GitHub OAuth App (yours), many users (their GitHub repos/issues/code).
- Tokens encrypted with FERNET_KEY, persisted in backend/user_tokens.db
- Handles login URL, code exchange, status, disconnect.
"""
from __future__ import annotations

import os
import sqlite3
import time
import urllib.parse
from pathlib import Path

import httpx
from cryptography.fernet import Fernet, InvalidToken

DB_PATH = Path(__file__).resolve().parent / "user_tokens.db"

SCOPES = "repo read:user user:email"
AUTH_URL = "https://github.com/login/oauth/authorize"
TOKEN_URL = "https://github.com/login/oauth/access_token"
USER_URL = "https://api.github.com/user"


def _fernet() -> Fernet:
    key = os.environ.get("FERNET_KEY", "").strip()
    if not key:
        raise RuntimeError("FERNET_KEY not set in backend/.env")
    return Fernet(key.encode())


def _db() -> sqlite3.Connection:
    con = sqlite3.connect(str(DB_PATH))
    con.execute(
        """CREATE TABLE IF NOT EXISTS github_tokens(
          user_id TEXT PRIMARY KEY, login TEXT,
          access_enc TEXT, updated_at INTEGER)"""
    )
    return con


def enc(v: str) -> str:
    return _fernet().encrypt(v.encode()).decode()


def dec(v: str) -> str:
    try:
        return _fernet().decrypt(v.encode()).decode()
    except InvalidToken:
        raise RuntimeError("FERNET_KEY mismatch — cannot decrypt stored GitHub token")


def build_login_url(state: str = "prism_gh") -> str:
    cid = os.environ.get("GITHUB_CLIENT_ID", "").strip()
    redir = os.environ.get("GITHUB_REDIRECT_URI", "").strip()
    if not cid or not redir:
        raise RuntimeError("GITHUB_CLIENT_ID / GITHUB_REDIRECT_URI not set in backend/.env")
    q = urllib.parse.urlencode({
        "client_id": cid,
        "redirect_uri": redir,
        "scope": SCOPES,
        "state": state,
    })
    return f"{AUTH_URL}?{q}"


def exchange_code(code: str) -> dict:
    """Exchange OAuth code -> fetch GitHub login -> store encrypted token."""
    r = httpx.post(
        TOKEN_URL,
        headers={"Accept": "application/json"},
        data={
            "client_id": os.environ.get("GITHUB_CLIENT_ID", "").strip(),
            "client_secret": os.environ.get("GITHUB_CLIENT_SECRET", "").strip(),
            "code": code,
            "redirect_uri": os.environ.get("GITHUB_REDIRECT_URI", "").strip(),
        },
        timeout=20.0,
    )
    data = r.json()
    access = data.get("access_token", "")
    if r.status_code != 200 or not access:
        raise RuntimeError(f"GitHub token exchange failed: {data}")

    u = httpx.get(
        USER_URL,
        headers={
            "Authorization": f"Bearer {access}",
            "Accept": "application/vnd.github+json",
        },
        timeout=15.0,
    ).json()
    user_id = str(u.get("id", "")).strip()
    login = str(u.get("login", "")).strip()
    if not user_id:
        raise RuntimeError(f"GitHub user lookup failed: {u}")

    con = _db()
    try:
        con.execute(
            "INSERT OR REPLACE INTO github_tokens VALUES(?,?,?,?)",
            (user_id, login, enc(access), int(time.time())),
        )
        con.commit()
    finally:
        con.close()
    return {"user_id": user_id, "login": login}


def get_valid_access_token(user_id: str) -> str | None:
    """Return decrypted GitHub OAuth access token for user_id, or None if not connected."""
    if not user_id:
        return None
    con = _db()
    try:
        row = con.execute(
            "SELECT access_enc FROM github_tokens WHERE user_id=?",
            (str(user_id),),
        ).fetchone()
    finally:
        con.close()
    if not row:
        return None
    return dec(row[0])


def get_status(user_id: str) -> dict:
    con = _db()
    try:
        row = con.execute(
            "SELECT login FROM github_tokens WHERE user_id=?",
            (str(user_id),),
        ).fetchone()
    finally:
        con.close()
    if not row:
        return {"connected": False}
    return {"connected": True, "login": row[0]}


def disconnect(user_id: str) -> None:
    con = _db()
    try:
        con.execute("DELETE FROM github_tokens WHERE user_id=?", (str(user_id),))
        con.commit()
    finally:
        con.close()
