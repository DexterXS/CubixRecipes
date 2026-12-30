from __future__ import annotations

import json
import threading
import uuid
from datetime import datetime, timezone
from contextlib import contextmanager
from pathlib import Path
from typing import Any

from app.auth.permissions import normalize_email


MAX_DRAFT_TEMPLATES = 1000
MAX_DRAFT_TEMPLATES_PER_USER = 200
_DRAFT_ORIGINS = frozenset({'mcp','manual'})


def _origin(template: dict[str, Any]) -> str:
    value = template.get('origin')
    return value if isinstance(value, str) and value in _DRAFT_ORIGINS else 'unknown'


def _public(template: dict[str, Any]) -> dict[str, Any]:
    # Normalize historical records for responses only. Do not rewrite or
    # infer their creation origin, even during unrelated writes.
    return {**template, 'origin': _origin(template), 'folder': template.get('folder') or '', 'archivedAt': template.get('archivedAt')}


class RecipeDraftTemplateStore:
    def __init__(self, storage_path: Path) -> None:
        self.storage_path = storage_path
        self._lock = threading.Lock()

    @contextmanager
    def _guard(self):
        with self._lock:
            self.storage_path.parent.mkdir(parents=True, exist_ok=True)
            with self.storage_path.with_suffix('.lock').open('a+') as handle:
                try:
                    import fcntl
                except ImportError:
                    fcntl = None
                if fcntl:
                    fcntl.flock(handle.fileno(), fcntl.LOCK_EX)
                try:
                    yield
                finally:
                    if fcntl:
                        fcntl.flock(handle.fileno(), fcntl.LOCK_UN)

    def list_for_user(self, email: str, can_view_all: bool, strict: bool = False, *, include_archived: bool = False) -> list[dict[str, Any]]:
        normalized_email = normalize_email(email)
        templates = self._read_templates(strict=strict)
        visible = templates if can_view_all else [
            item for item in templates
            if normalize_email(str(item.get('createdByEmail', ''))) == normalized_email
        ]
        if not include_archived:
            visible = [item for item in visible if not item.get('archivedAt')]
        return [_public(item) for item in sorted(visible, key=lambda item: int(item.get('updatedAt', 0) or 0), reverse=True)]

    def create_for_user(self, payload: dict[str, Any], email: str, deduplicate: bool = False, *, origin: str = 'manual', validate_owned=None) -> dict[str, Any]:
        # Only trusted server entrypoints provide this keyword. In particular,
        # ignore the caller's payload origin and never reclassify old drafts.
        if origin not in _DRAFT_ORIGINS:
            raise ValueError('Invalid draft creation origin')
        normalized_email = normalize_email(email)
        now = int(datetime.now(timezone.utc).timestamp() * 1000)
        source_text = str(payload.get('sourceText') or '')
        output_raw = str(payload.get('outputRaw') or '')
        draft_id = uuid.uuid4().hex[:16]
        template = {
            'id': draft_id, 'outputRaw': output_raw, 'recipe': payload.get('recipe') or {},
            'sourceText': source_text, 'createdByEmail': normalized_email, 'createdAt': now,
            'updatedAt': now, 'name': str(payload.get('name') or output_raw or 'Draft template'), 'origin': origin, 'folder': '', 'archivedAt': None,
        }
        with self._guard():
            templates = self._read_templates(strict=True)
            if validate_owned is not None:
                # The generated-draft graph check and write must share the
                # same cross-process lock; concurrent creates cannot both
                # validate against the same obsolete draft set. Never pass
                # records belonging to another account to the checker.
                validate_owned([_public(r) for r in templates if normalize_email(r['createdByEmail'])==normalized_email and not r.get('archivedAt')])
            if deduplicate:
                existing = next((r for r in templates if normalize_email(r['createdByEmail']) == normalized_email
                    and not r.get('archivedAt') and r.get('name') == template['name'] and r['sourceText'] == source_text and _origin(r) == origin), None)
                if existing:
                    return _public(existing)
            if len(templates) >= MAX_DRAFT_TEMPLATES or sum(
                normalize_email(str(item['createdByEmail'])) == normalized_email for item in templates
            ) >= MAX_DRAFT_TEMPLATES_PER_USER:
                raise ValueError('Draft capacity reached; delete unused drafts before adding more')
            templates.insert(0, template)
            self._write_templates(templates)
        return template

    def update_owned(self, draft_id, payload, email, expected_updated_at, *, validate_owned=None):
        with self._guard():
            templates = self._read_templates(strict=True)
            target = next((r for r in templates if r['id'] == draft_id and
                normalize_email(r['createdByEmail']) == normalize_email(email)), None)
            if target is None:
                raise KeyError('Owned draft not found')
            if target.get('archivedAt'):raise ValueError('Restore archived draft before editing')
            if target.get('updatedAt') != expected_updated_at:
                raise ValueError('Draft changed; reread it before editing')
            if validate_owned is not None:
                validate_owned([_public(r) for r in templates if normalize_email(r['createdByEmail'])==normalize_email(email) and not r.get('archivedAt')])
            if target.get('outputRaw') != payload['outputRaw']:
                target.pop('alternativeExclusions',None)
            target.update({k: payload[k] for k in ('name','outputRaw','recipe','sourceText')})
            target['updatedAt'] = max(expected_updated_at + 1, int(datetime.now(timezone.utc).timestamp()*1000))
            self._write_templates(templates)
            return _public(target)

    def set_alternative_exclusions(self, draft_id, email, expected_updated_at, ids, validate):
        with self._guard():
            templates=self._read_templates(strict=True)
            target=next((r for r in templates if r['id']==draft_id),None)
            if target is None:raise KeyError('Draft template not found')
            if normalize_email(target['createdByEmail'])!=normalize_email(email):
                raise PermissionError('Cannot change another user draft template')
            if target.get('archivedAt'):raise ValueError('Restore archived draft before editing')
            if target.get('updatedAt')!=expected_updated_at:
                raise ValueError('Draft changed; reread it before editing')
            validate(_public(target),ids)
            if (target.get('alternativeExclusions') or [])!=ids:
                target['alternativeExclusions']=list(ids)
                target['updatedAt']=max(expected_updated_at+1,int(datetime.now(timezone.utc).timestamp()*1000))
                self._write_templates(templates)
            return _public(target)

    def organize(self, refs, email, can_edit_all, operation, folder=None):
        """Atomic revision-checked operation over exact IDs, preserving recipe bytes."""
        if operation not in {'move','archive','restore'}:
            raise ValueError('Invalid draft operation')
        if not refs or len(refs)>1000 or len({r['id'] for r in refs})!=len(refs):
            raise ValueError('Invalid or duplicate draft selection')
        if operation=='move':
            if not isinstance(folder,str):raise ValueError('Folder name required')
            folder=' '.join(folder.split())
            if len(folder)>80 or any(ord(c)<32 or ord(c)==127 for c in folder):raise ValueError('Invalid folder name')
        normalized=normalize_email(email)
        with self._guard():
            templates=self._read_templates(strict=True)
            by_id={r['id']:r for r in templates};targets=[]
            for ref in refs:
                target=by_id.get(ref['id'])
                if target is None:raise KeyError('Draft template not found')
                if not can_edit_all and normalize_email(target['createdByEmail'])!=normalized:
                    raise PermissionError('Cannot organize another user draft')
                if target.get('updatedAt')!=ref['expected_updated_at']:
                    raise ValueError('Draft changed; reread it before organizing')
                targets.append(target)
            now=int(datetime.now(timezone.utc).timestamp()*1000)
            changed=False
            for target in targets:
                if operation=='move' and (target.get('folder') or '')!=folder:
                    target['folder']=folder
                elif operation=='archive' and not target.get('archivedAt'):
                    target['archivedAt']=now
                elif operation=='restore' and target.get('archivedAt'):
                    target['archivedAt']=None
                else:continue
                target['updatedAt']=max(target['updatedAt']+1,now);changed=True
            if changed:self._write_templates(templates)
            return [_public(r) for r in targets]

    def delete_owned(self, draft_id, email, expected_updated_at):
        with self._guard():
            templates = self._read_templates(strict=True)
            target = next((r for r in templates if r['id'] == draft_id and
                normalize_email(r['createdByEmail']) == normalize_email(email)), None)
            if target is None:
                raise KeyError('Owned draft not found')
            if target.get('updatedAt') != expected_updated_at:
                raise ValueError('Draft changed; reread it before deleting')
            self._write_templates([r for r in templates if r['id'] != draft_id])

    def delete_for_user(self, draft_id: str, email: str, can_delete_all: bool) -> None:
        normalized_email = normalize_email(email)
        with self._guard():
            templates = self._read_templates(strict=True)
            target = next((item for item in templates if item.get('id') == draft_id), None)
            if target is None:
                raise KeyError('Draft template not found')
            owner_email = normalize_email(str(target.get('createdByEmail', '')))
            if not can_delete_all and owner_email != normalized_email:
                raise PermissionError('Cannot delete another user draft template')
            self._write_templates([item for item in templates if item.get('id') != draft_id])

    def _read_templates(self, strict: bool = False) -> list[dict[str, Any]]:
        if not self.storage_path.is_file():
            return []
        try:
            payload = json.loads(self.storage_path.read_text(encoding='utf-8'))
        except (OSError, json.JSONDecodeError) as exc:
            if strict: raise ValueError("Draft storage is unreadable") from exc
            return []
        raw_templates = payload.get('templates') if isinstance(payload, dict) else payload
        if not isinstance(raw_templates, list):
            if strict: raise ValueError("Draft storage is corrupt")
            return []
        valid = [
            item for item in raw_templates
            if isinstance(item, dict)
            and isinstance(item.get('id'), str)
            and isinstance(item.get('outputRaw'), str)
            and isinstance(item.get('sourceText'), str)
            and isinstance(item.get('createdByEmail'), str)
        ]
        if strict and len(valid) != len(raw_templates):
            raise ValueError("Draft storage contains malformed records")
        return valid

    def _write_templates(self, templates: list[dict[str, Any]]) -> None:
        self.storage_path.parent.mkdir(parents=True, exist_ok=True)
        payload = {
            'schemaVersion': 1,
            'savedAt': int(datetime.now(timezone.utc).timestamp() * 1000),
            'templates': templates,
        }
        tmp_path = self.storage_path.with_suffix(f'{self.storage_path.suffix}.tmp')
        tmp_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
        tmp_path.replace(self.storage_path)
