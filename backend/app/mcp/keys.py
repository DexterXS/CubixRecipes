"""Server-scoped, revocable MCP credentials. Plain tokens are returned only once."""
from __future__ import annotations

import hashlib
import hmac
import json
import os
import secrets
import threading
import time
from pathlib import Path
from contextlib import contextmanager

from app.auth.permissions import normalize_email


class KeyStoreError(ValueError):
    pass


class McpKeyStore:
    def __init__(self, path: Path):
        self.path = path
        self.lock = threading.RLock()

    @contextmanager
    def guard(self):
        with self.lock:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            with self.path.with_suffix('.lock').open('a+') as handle:
                try:
                    import fcntl
                except ImportError:
                    fcntl = None
                if fcntl is not None:
                    fcntl.flock(handle.fileno(), fcntl.LOCK_EX)
                try:
                    yield
                finally:
                    if fcntl is not None:
                        fcntl.flock(handle.fileno(), fcntl.LOCK_UN)

    def read(self):
        if not self.path.exists():
            return []
        try:
            rows = json.loads(self.path.read_text('utf-8'))
            if not isinstance(rows, list) or not all(isinstance(r, dict) and
                {'id', 'digest', 'server', 'user_id', 'email', 'label', 'created_at', 'expires_at'}.issubset(r) for r in rows):
                raise ValueError('bad records')
            return rows
        except (ValueError, OSError) as exc:
            raise KeyStoreError('MCP key store is unreadable') from exc

    def write(self, rows):
        tmp = self.path.with_name(self.path.name + '.tmp')
        fd = os.open(tmp, os.O_CREAT | os.O_TRUNC | os.O_WRONLY, 0o600)
        with os.fdopen(fd, 'w', encoding='utf-8') as file:
            json.dump(rows, file, ensure_ascii=False)
            file.flush()
            os.fsync(file.fileno())
        os.replace(tmp, self.path)

    @staticmethod
    def public(row):
        return {k: row[k] for k in ('id', 'server', 'label', 'created_at', 'expires_at')}

    def list(self, user_id, server):
        with self.guard():
            return [self.public(r) for r in self.read() if r['user_id'] == user_id and r['server'] == server]

    def create(self, user, server, label, days):
        now = int(time.time())
        token = 'cubix_mcp_' + secrets.token_urlsafe(32)
        row = dict(id=secrets.token_hex(8), digest=hashlib.sha256(token.encode()).hexdigest(),
                   user_id=user['id'], email=normalize_email(user['email']), server=server,
                   label=label, created_at=now, expires_at=now + days * 86400)
        with self.guard():
            rows = self.read()
            # Expired credentials cannot authenticate; retain only fresh ones.
            rows = [r for r in rows if r['expires_at'] > now]
            if sum(r['user_id'] == user['id'] and r['server'] == server for r in rows) >= 10:
                raise KeyStoreError('Maximum 10 active keys per account and server')
            self.write(rows + [row])
        return {**self.public(row), 'token': token}

    def authenticate(self, token):
        if not isinstance(token, str) or not token.startswith('cubix_mcp_') or len(token) > 100:
            return None
        digest = hashlib.sha256(token.encode()).hexdigest()
        with self.guard():
            for row in self.read():
                if hmac.compare_digest(row['digest'], digest) and row['expires_at'] > int(time.time()):
                    return row
        return None

    def revoke(self, key_id, user_id, server):
        with self.guard():
            rows = self.read()
            keep = [r for r in rows if (r['id'], r['user_id'], r['server']) != (key_id, user_id, server)]
            if len(keep) == len(rows):
                raise KeyError('Key not found')
            self.write(keep)
