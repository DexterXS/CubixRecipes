from __future__ import annotations

import json
import os
import tempfile
from threading import RLock
from dataclasses import dataclass, field
from contextlib import nullcontext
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

    def admit(self,email:str) -> bool:
        """Explicit owner admission in MANUAL mode only.

        Share the admission-store lock with mode switches. In production the
        auth-DB mode row is also held across the file update, preventing a
        concurrent first Google activation/other worker from racing the check.
        Identity verification remains independent of this optional admission.
        """
        email=normalize_email(email)
        if not email:return False
        mode_lock=getattr(self.admission,'lock',None)
        with (mode_lock if mode_lock is not None else nullcontext()), self._lock:
            if self.admission_mode()!='manual':return False
            config=self.load()
            if not config.whitelist_enabled:return False
            if email in config.whitelist_emails:return True
            mode_store=getattr(self.admission,'mode_store',None)
            auth=getattr(mode_store,'auth_service',None)
            def apply():
                current=self.load()
                if not current.whitelist_enabled:return False
                if email not in current.whitelist_emails:
                    self.save({'whitelist_enabled':True,'whitelist_emails':[*current.whitelist_emails,email]})
                return True
            if auth is None:return apply()
            from sqlalchemy import update
            from app.auth.database import AdmissionModeRecord
            auth.ensure_connected()
            with auth._require_session_factory()() as db:
                row=db.get(AdmissionModeRecord,1,with_for_update=True)
                if row is None:
                    # No row is the pre-feature manual mode. Establish an
                    # explicit manual row before writing, so a competing
                    # insertion cannot switch policy unnoticed.
                    if self.admission_mode()!='manual':return False
                    db.add(AdmissionModeRecord(id=1,mode='manual'));db.flush()
                elif row.mode!='manual':return False
                # Locks the row on PostgreSQL; obtains a write lock on SQLite.
                n=db.execute(update(AdmissionModeRecord).where(AdmissionModeRecord.id==1,
                    AdmissionModeRecord.mode=='manual').values(mode='manual')).rowcount
                if n!=1:return False
                admitted=apply();db.commit();return admitted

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
