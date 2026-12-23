"""Private, server-scoped script drafts. Source is opaque UTF-8 text, never executed."""
from __future__ import annotations

import json
import os
import re
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from uuid import uuid4

from app.services.item_price_store import _file_lock
from app.storage.recipe_save_presets import SavePresetValidationError, validate_save_preset_filename

MAX_DRAFTS = 30
MAX_SOURCE_BYTES = 2 * 1024 * 1024
_ID = re.compile(r'[a-f0-9]{32}')


class DraftValidationError(ValueError):
    pass


class DraftStoreError(RuntimeError):
    pass


class DraftNotFound(LookupError):
    pass


class DraftConflict(ValueError):
    pass


def bestiary_store_for_context(context: Any, user_id: int) -> BestiaryDraftStore:
    """Shared REST/MCP persistence guard for the bound server and authenticated owner."""
    if context is None or not getattr(context, 'admin_data_dir', None):
        raise DraftStoreError('Server context is unavailable')
    admin_dir = Path(context.admin_data_dir).resolve()
    if any(os.environ.get(key) for key in ('RAILWAY_PROJECT_ID', 'RAILWAY_SERVICE_ID', 'RAILWAY_ENVIRONMENT')):
        volume = Path(os.environ.get('RAILWAY_VOLUME_MOUNT_PATH') or '/data').resolve()
        if not volume.is_dir() or not admin_dir.is_relative_to(volume):
            raise DraftStoreError('Persistent Railway volume is not available for bestiary drafts')
    return BestiaryDraftStore(admin_dir, user_id)


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _filename(value: Any) -> str:
    try:
        # Keep the canonical, explicitly named .zs basename; never silently rename.
        result = validate_save_preset_filename(value)
    except SavePresetValidationError as exc:
        raise DraftValidationError(str(exc)) from exc
    if value != result:
        raise DraftValidationError('filename must not have leading or trailing whitespace')
    return result


def _source_size(value: Any) -> int:
    if not isinstance(value, str):
        raise DraftValidationError('source must be text')
    try:
        size = len(value.encode('utf-8'))
    except UnicodeError as exc:
        raise DraftValidationError('source must be valid UTF-8 text') from exc
    if size > MAX_SOURCE_BYTES:
        raise DraftValidationError('source exceeds the 2 MiB limit')
    return size


def _revision(value: Any) -> int:
    if isinstance(value, bool) or not isinstance(value, int) or value < 1:
        raise DraftValidationError('revision must be a positive integer')
    return value


def _validate_payload(payload: Any, *, update: bool) -> dict[str, Any]:
    expected = {'filename', 'source', 'revision'} if update else {'filename', 'source'}
    if not isinstance(payload, dict) or set(payload) != expected:
        raise DraftValidationError('expected ' + ', '.join(sorted(expected)))
    data = {
        'filename': _filename(payload['filename']),
        'source': payload['source'],
        'size_bytes': _source_size(payload['source']),
    }
    if update:
        data['revision'] = _revision(payload['revision'])
    return data


def _metadata(draft: dict[str, Any]) -> dict[str, Any]:
    return {key: value for key, value in draft.items() if key != 'source'}


class BestiaryDraftStore:
    """One bounded document per file, with an owner-level lock for all revisions.

    Server context and owner ID must be provided by the authenticated request,
    never by user input. Store metadata is separate from recipes and live game files.
    """
    def __init__(self, admin_data_dir: Path, user_id: int) -> None:
        if isinstance(user_id, bool) or not isinstance(user_id, int) or user_id < 1:
            raise ValueError('authenticated numeric account ID required')
        self.directory = Path(admin_data_dir) / 'bestiary_drafts' / str(user_id)
        self.lock_path = self.directory / '.owner'

    def _path(self, draft_id: str) -> Path:
        if not isinstance(draft_id, str) or not _ID.fullmatch(draft_id):
            raise DraftNotFound('Draft not found')
        return self.directory / (draft_id + '.json')

    def _read(self, path: Path) -> dict[str, Any]:
        if not path.is_file():
            raise DraftNotFound('Draft not found')
        try:
            draft = json.loads(path.read_text(encoding='utf-8'))
            if not isinstance(draft, dict) or set(draft) != {
                'id', 'filename', 'source', 'size_bytes', 'revision', 'created_at', 'updated_at'
            }:
                raise ValueError('invalid document')
            if draft['id'] != path.stem or not _ID.fullmatch(draft['id']):
                raise ValueError('invalid document identity')
            if _filename(draft['filename']) != draft['filename']:
                raise ValueError('invalid filename')
            if type(draft['size_bytes']) is not int or _source_size(draft['source']) != draft['size_bytes']:
                raise ValueError('invalid document size')
            _revision(draft['revision'])
            for key in ('created_at', 'updated_at'):
                if not isinstance(draft[key], str) or datetime.fromisoformat(draft[key]).tzinfo is None:
                    raise ValueError('invalid timestamp')
            return draft
        except (OSError, UnicodeError, ValueError, TypeError) as exc:
            raise DraftStoreError('Bestiary draft is unreadable; refusing to overwrite it') from exc

    def _files(self) -> list[Path]:
        return sorted(path for path in self.directory.glob('*.json') if _ID.fullmatch(path.stem))

    def list(self) -> list[dict[str, Any]]:
        try:
            with _file_lock(self.lock_path):
                return sorted(
                    (_metadata(self._read(path)) for path in self._files()),
                    key=lambda row: (row['updated_at'], row['id']), reverse=True,
                )
        except OSError as exc:
            raise DraftStoreError('Bestiary draft store is unavailable') from exc

    def get(self, draft_id: str) -> dict[str, Any]:
        path = self._path(draft_id)
        try:
            with _file_lock(self.lock_path):
                return self._read(path)
        except OSError as exc:
            raise DraftStoreError('Bestiary draft store is unavailable') from exc

    def create(self, payload: Any) -> dict[str, Any]:
        data = _validate_payload(payload, update=False)
        try:
            with _file_lock(self.lock_path):
                if len(self._files()) >= MAX_DRAFTS:
                    raise DraftConflict('Cloud draft limit of 30 reached')
                draft_id = uuid4().hex
                while self._path(draft_id).exists():
                    draft_id = uuid4().hex
                now = _now()
                draft = {**data, 'id': draft_id, 'revision': 1, 'created_at': now, 'updated_at': now}
                self._write(self._path(draft_id), draft)
                return draft
        except OSError as exc:
            raise DraftStoreError('Bestiary draft store is unavailable') from exc

    def update(self, draft_id: str, payload: Any) -> dict[str, Any]:
        data = _validate_payload(payload, update=True)
        path = self._path(draft_id)
        try:
            with _file_lock(self.lock_path):
                current = self._read(path)
                if data['revision'] != current['revision']:
                    raise DraftConflict('Draft changed; reopen it before saving')
                draft = {**current, **data, 'revision': current['revision'] + 1, 'updated_at': _now()}
                self._write(path, draft)
                return draft
        except OSError as exc:
            raise DraftStoreError('Bestiary draft store is unavailable') from exc

    def delete(self, draft_id: str, revision: int) -> None:
        revision = _revision(revision)
        path = self._path(draft_id)
        try:
            with _file_lock(self.lock_path):
                current = self._read(path)
                if revision != current['revision']:
                    raise DraftConflict('Draft changed; reopen it before deleting')
                path.unlink()
        except OSError as exc:
            raise DraftStoreError('Bestiary draft store is unavailable') from exc

    def _write(self, path: Path, draft: dict[str, Any]) -> None:
        fd, temporary = tempfile.mkstemp(prefix='.bestiary-draft.', suffix='.tmp', dir=self.directory)
        try:
            with os.fdopen(fd, 'w', encoding='utf-8') as stream:
                json.dump(draft, stream, ensure_ascii=False, separators=(',', ':'))
                stream.flush()
                os.fsync(stream.fileno())
            os.replace(temporary, path)
        finally:
            if os.path.exists(temporary):
                os.unlink(temporary)
