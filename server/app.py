#!/usr/bin/env python3
"""账号和背词进度。只监听本机，由 nginx 转发 /api。"""

from __future__ import annotations

import hashlib
import hmac
import json
import os
import re
import secrets
import sqlite3
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

DB_PATH = os.environ.get("SHANBEI_DB", "/var/lib/shanbei/shanbei.sqlite")
HOST = os.environ.get("SHANBEI_HOST", "127.0.0.1")
PORT = int(os.environ.get("SHANBEI_PORT", "8787"))
COOKIE = "shanbei_session"
SESSION_SECONDS = 60 * 60 * 24 * 60
MAX_BODY = 8 * 1024 * 1024
ITERATIONS = 200_000
USERNAME_RE = re.compile(r"^[\w\u4e00-\u9fff]{2,24}$", re.UNICODE)

_failures: dict[str, list[float]] = {}


def connect() -> sqlite3.Connection:
    os.makedirs(os.path.dirname(DB_PATH), exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    with connect() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
              id INTEGER PRIMARY KEY,
              username TEXT UNIQUE NOT NULL,
              salt BLOB NOT NULL,
              password_hash BLOB NOT NULL,
              created_at INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS sessions (
              token TEXT PRIMARY KEY,
              user_id INTEGER NOT NULL,
              expires_at INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS progress (
              user_id INTEGER PRIMARY KEY,
              updated_at INTEGER NOT NULL,
              payload TEXT NOT NULL
            );
            """
        )


def hash_password(password: str, salt: bytes) -> bytes:
    return hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, ITERATIONS)


def too_many_failures(ip: str) -> bool:
    now = time.time()
    recent = [stamp for stamp in _failures.get(ip, []) if now - stamp < 600]
    _failures[ip] = recent
    return len(recent) >= 8


def note_failure(ip: str) -> None:
    _failures.setdefault(ip, []).append(time.time())


def clear_failures(ip: str) -> None:
    _failures.pop(ip, None)


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt: str, *args) -> None:
        print("%s - %s" % (self.address_string(), fmt % args))

    def do_GET(self) -> None:
        path = self.path.split("?", 1)[0]
        if path == "/api/me":
            user = self.current_user()
            if not user:
                self.send_json({"username": None})
                return
            self.send_json({"username": user["username"]})
            return
        if path == "/api/state":
            user = self.current_user()
            if not user:
                self.send_json({"error": "还没有登录"}, 401)
                return
            with connect() as conn:
                row = conn.execute(
                    "SELECT updated_at, payload FROM progress WHERE user_id = ?",
                    (user["id"],),
                ).fetchone()
            if not row:
                self.send_json({"version": 1, "updatedAt": 0, "state": None})
                return
            try:
                state = json.loads(row["payload"])
            except json.JSONDecodeError:
                state = None
            self.send_json({"version": 1, "updatedAt": row["updated_at"], "state": state})
            return
        self.send_json({"error": "没有这个接口"}, 404)

    def do_POST(self) -> None:
        path = self.path.split("?", 1)[0]
        if path == "/api/logout":
            length = int(self.headers.get("Content-Length", "0") or 0)
            if length:
                self.rfile.read(min(length, MAX_BODY))
            token = self.cookie_token()
            if token:
                with connect() as conn:
                    conn.execute("DELETE FROM sessions WHERE token = ?", (token,))
            self.send_json({"ok": True}, set_cookie="")
            return
        if path not in {"/api/register", "/api/login"}:
            self.send_json({"error": "没有这个接口"}, 404)
            return
        ip = self.client_address[0]
        if too_many_failures(ip):
            self.send_json({"error": "试得太多了，等几分钟再来"}, 429)
            return
        body = self.read_json()
        if body is None:
            return
        username = str(body.get("username", "")).strip()
        password = str(body.get("password", ""))
        if not USERNAME_RE.match(username):
            self.send_json({"error": "用户名用 2 到 24 位字母、数字或中文"}, 400)
            return
        if len(password) < 6 or len(password) > 72:
            self.send_json({"error": "密码至少 6 位"}, 400)
            return
        if path == "/api/register":
            self.register(username, password, ip)
            return
        self.login(username, password, ip)

    def do_PUT(self) -> None:
        if self.path.split("?", 1)[0] != "/api/state":
            self.send_json({"error": "没有这个接口"}, 404)
            return
        user = self.current_user()
        if not user:
            self.send_json({"error": "还没有登录"}, 401)
            return
        body = self.read_json()
        if body is None:
            return
        state = body.get("state")
        updated_at = body.get("updatedAt")
        if not isinstance(state, dict) or not isinstance(updated_at, (int, float)):
            self.send_json({"error": "进度格式不对"}, 400)
            return
        updated_at = int(updated_at)
        payload = json.dumps(state, ensure_ascii=False, separators=(",", ":"))
        with connect() as conn:
            current = conn.execute(
                "SELECT updated_at FROM progress WHERE user_id = ?",
                (user["id"],),
            ).fetchone()
            if current and current["updated_at"] > updated_at:
                self.send_json({"error": "服务器上有更新的进度", "updatedAt": current["updated_at"]}, 409)
                return
            conn.execute(
                """
                INSERT INTO progress (user_id, updated_at, payload) VALUES (?, ?, ?)
                ON CONFLICT(user_id) DO UPDATE SET updated_at = excluded.updated_at, payload = excluded.payload
                """,
                (user["id"], updated_at, payload),
            )
        self.send_json({"ok": True, "updatedAt": updated_at})

    def register(self, username: str, password: str, ip: str) -> None:
        salt = secrets.token_bytes(16)
        digest = hash_password(password, salt)
        now = int(time.time() * 1000)
        try:
            with connect() as conn:
                cur = conn.execute(
                    "INSERT INTO users (username, salt, password_hash, created_at) VALUES (?, ?, ?, ?)",
                    (username, salt, digest, now),
                )
                user_id = cur.lastrowid
        except sqlite3.IntegrityError:
            self.send_json({"error": "这个用户名已经有人用了"}, 409)
            return
        clear_failures(ip)
        self.send_json({"username": username}, set_cookie=self.new_session(user_id))

    def login(self, username: str, password: str, ip: str) -> None:
        with connect() as conn:
            row = conn.execute("SELECT * FROM users WHERE username = ?", (username,)).fetchone()
        if not row or not hmac.compare_digest(hash_password(password, row["salt"]), row["password_hash"]):
            note_failure(ip)
            self.send_json({"error": "用户名或密码不对"}, 401)
            return
        clear_failures(ip)
        self.send_json({"username": row["username"]}, set_cookie=self.new_session(row["id"]))

    def new_session(self, user_id: int) -> str:
        token = secrets.token_urlsafe(32)
        expires = int(time.time()) + SESSION_SECONDS
        with connect() as conn:
            conn.execute(
                "INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)",
                (token, user_id, expires),
            )
        return token

    def current_user(self):
        token = self.cookie_token()
        if not token:
            return None
        now = int(time.time())
        with connect() as conn:
            row = conn.execute(
                """
                SELECT users.id, users.username
                FROM sessions JOIN users ON users.id = sessions.user_id
                WHERE sessions.token = ? AND sessions.expires_at > ?
                """,
                (token, now),
            ).fetchone()
        return row

    def cookie_token(self) -> str | None:
        header = self.headers.get("Cookie", "")
        for part in header.split(";"):
            name, _, value = part.strip().partition("=")
            if name == COOKIE and value:
                return value
        return None

    def read_json(self):
        length = int(self.headers.get("Content-Length", "0") or 0)
        if length <= 0 or length > MAX_BODY:
            self.send_json({"error": "请求太大或是空的"}, 400)
            return None
        raw = self.rfile.read(length)
        try:
            data = json.loads(raw.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            self.send_json({"error": "不是有效的数据"}, 400)
            return None
        if not isinstance(data, dict):
            self.send_json({"error": "不是有效的数据"}, 400)
            return None
        return data

    def send_json(self, payload: dict, status: int = 200, set_cookie: str | None = None) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        if set_cookie is not None:
            if set_cookie:
                self.send_header(
                    "Set-Cookie",
                    f"{COOKIE}={set_cookie}; HttpOnly; Path=/; SameSite=Lax; Max-Age={SESSION_SECONDS}",
                )
            else:
                self.send_header("Set-Cookie", f"{COOKIE}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0")
        self.end_headers()
        self.wfile.write(body)


def main() -> None:
    init_db()
    server = ThreadingHTTPServer((HOST, PORT), Handler)
    print(f"shanbei account api on http://{HOST}:{PORT}")
    server.serve_forever()


if __name__ == "__main__":
    main()
