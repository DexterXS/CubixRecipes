from __future__ import annotations

import json
import os
import tempfile
from threading import RLock
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from app.auth.permissions import normalize_email, user_has_permission


@dataclass
class AccessControlConfig:
    whitelist_enabled: bool = False
    whitelist_emails: list[str] = field(default_factory=list)


class AccessControlStore:
    def __init__(self, path: Path, admission=None) -> None:
        self.path = path
        self.admission=admission
        self._lock = RLock()

    def load(self) -> AccessControlConfig:
        if not self.path.is_file():
            return AccessControlConfig()
        try:
            payload = json.loads(self.path.read_text(encoding='utf-8'))
        except Exception:
            return AccessControlConfig()
        return self._coerce(payload)

    def save(self, raw: dict[str, Any]) -> AccessControlConfig:
        with self._lock:
            config = self._coerce(raw)
            self.path.parent.mkdir(parents=True, exist_ok=True)
            fd,name=tempfile.mkstemp(prefix='.access-',dir=self.path.parent)
            try:
                with os.fdopen(fd,'w',encoding='utf-8') as f:
                    f.write(json.dumps(self.as_dict(config),ensure_ascii=False,indent=2)+'\n')
                os.replace(name,self.path)
            finally:
                Path(name).unlink(missing_ok=True)
            return config

    def admit(self,email:str) -> None:
        # Owner explicitly selected admission with nickname verification.
        with self._lock:
            config=self.load()
            email=normalize_email(email)
            if config.whitelist_enabled and email and email not in config.whitelist_emails:
                self.save({'whitelist_enabled':True,'whitelist_emails':[*config.whitelist_emails,email]})

    def as_dict(self, config: AccessControlConfig | None = None) -> dict[str, Any]:
        current = config or self.load()
        return {
            'whitelist_enabled': current.whitelist_enabled,
            'whitelist_emails': list(current.whitelist_emails),
        }

    def admission_mode(self):
        return self.admission.mode() if self.admission is not None else 'manual'

    def refresh_admission(self):
        return self.admission.refresh_if_due() if self.admission is not None else 'manual'

    def decision(self,user:dict[str,Any]):
        mode=self.admission_mode()
        if user.get('is_root_admin'):return {'allowed':True,'mode':mode,'reason':None}
        if mode=='google_sheet':
            allowed,reason=self.admission.decision(user)
            # If switching concurrently, fail closed for this request.
            return {'allowed':allowed is True,'mode':mode,'reason':reason or ('personnel_sheet_unavailable' if allowed is not True else None)}
        allowed=self._manual_allowed(user)
        return {'allowed':allowed,'mode':'manual','reason':None if allowed else 'manual_whitelist'}

    def is_allowed(self,user:dict[str,Any])->bool:
        return self.decision(user)['allowed']

    def _manual_allowed(self, user: dict[str, Any]) -> bool:
        config = self.load()
        if not config.whitelist_enabled:
            return True
        email = normalize_email(str(user.get('email') or ''))
        if user.get('is_root_admin') or user_has_permission(user,'roles:manage') or (user.get('access_mode') in (None,'legacy') and user.get('role')=='admin' and (user.get('identity') or {}).get('status')=='legacy'):
            return True
        return email in set(config.whitelist_emails)

    def _coerce(self, raw: Any) -> AccessControlConfig:
        payload = raw if isinstance(raw, dict) else {}
        emails = payload.get('whitelist_emails', [])
        if isinstance(emails, str):
            raw_emails = emails.replace(',', '\n').splitlines()
        elif isinstance(emails, list):
            raw_emails = [str(item) for item in emails]
        else:
            raw_emails = []
        normalized: list[str] = []
        seen: set[str] = set()
        for item in raw_emails:
            email = normalize_email(item)
            if not email or '@' not in email or email in seen:
                continue
            seen.add(email)
            normalized.append(email)
        return AccessControlConfig(
            whitelist_enabled=bool(payload.get('whitelist_enabled', False)),
            whitelist_emails=normalized,
        )
