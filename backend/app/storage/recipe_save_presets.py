"""Private, server-scoped save destination preferences; never edit recipe files."""
from __future__ import annotations

import json
import os
import re
import tempfile
import unicodedata
from pathlib import Path
from typing import Any

from app.services.item_price_store import _file_lock

MAX_PRESETS = 30
_RESERVED_NAMES = {'CON', 'PRN', 'AUX', 'NUL', *(f'COM{i}' for i in range(1, 10)), *(f'LPT{i}' for i in range(1, 10))}


class SavePresetValidationError(ValueError):
    pass


class SavePresetStoreError(RuntimeError):
    pass


class SavePresetRevisionConflict(ValueError):
    def __init__(self, revision: int):
        super().__init__('Save destination presets changed; reload them before saving')
        self.revision = revision


def _text(value: Any, label: str, *, max_length: int, required: bool = True) -> str:
    if not isinstance(value, str):
        raise SavePresetValidationError(f'{label} must be a string')
    value = value.strip()
    if (required and not value) or len(value) > max_length:
        raise SavePresetValidationError(f'{label} has an invalid length')
    # ZWJ is needed in composed emoji, but controls and unpaired surrogates
    # cannot be persisted or safely displayed.
    if any(unicodedata.category(char) in {'Cc', 'Cs'} or (unicodedata.category(char) == 'Cf' and char != '\u200d') for char in value):
        raise SavePresetValidationError(f'{label} contains unsupported characters')
    return value


def validate_save_preset_filename(value: Any) -> str:
    """Match the cloud-save path constraints, with explicit .zs extension."""
    filename = _text(value, 'filename', max_length=180)
    if len(filename.encode('utf-8')) > 180:
        raise SavePresetValidationError('filename is too long')
    if (
        filename.startswith('.') or '..' in filename
        or any(char in '/\\<>:"|?*' for char in filename)
        or not filename.lower().endswith('.zs')
        or not filename[:-3].strip()
        or filename.split('.', 1)[0].strip().upper() in _RESERVED_NAMES
    ):
        raise SavePresetValidationError('filename must be a safe .zs basename')
    return filename


def _validate_id(value: Any) -> str:
    if not isinstance(value, str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,64}', value):
        raise SavePresetValidationError('id must contain 1–64 letters, digits, hyphens or underscores')
    return value


def validate_presets(payload: Any) -> dict[str, Any]:
    if not isinstance(payload, dict) or set(payload) != {'presets', 'defaultId', 'revision'}:
        raise SavePresetValidationError('expected presets, defaultId and revision')
    revision = payload['revision']
    if isinstance(revision, bool) or not isinstance(revision, int) or revision < 0:
        raise SavePresetValidationError('revision must be a non-negative integer')
    presets = payload['presets']
    if not isinstance(presets, list) or len(presets) > MAX_PRESETS:
        raise SavePresetValidationError(f'presets must be a list of at most {MAX_PRESETS} entries')
    normalized = []
    ids = set()
    for preset in presets:
        if not isinstance(preset, dict) or set(preset) != {'id', 'name', 'filename', 'emoji'}:
            raise SavePresetValidationError('each preset must contain id, name, filename and emoji')
        preset_id = _validate_id(preset['id'])
        if preset_id in ids:
            raise SavePresetValidationError('duplicate preset id')
        ids.add(preset_id)
        normalized.append({
            'id': preset_id,
            'name': _text(preset['name'], 'name', max_length=80),
            'filename': validate_save_preset_filename(preset['filename']),
            'emoji': _text(preset['emoji'], 'emoji', max_length=32, required=False),
        })
    default_id = payload['defaultId']
    if default_id is not None and _validate_id(default_id) not in ids:
        raise SavePresetValidationError('defaultId must reference a saved preset')
    return {'presets': normalized, 'defaultId': default_id, 'revision': revision}


class RecipeSavePresetStore:
    def __init__(self, admin_data_dir: Path, user_id: int) -> None:
        if isinstance(user_id, bool) or not isinstance(user_id, int) or user_id < 1:
            raise ValueError('authenticated numeric account ID required')
        self.path = Path(admin_data_dir) / 'recipe_save_presets' / f'{user_id}.json'

    def _read_unlocked(self) -> dict[str, Any]:
        if not self.path.exists():
            return {'revision': 0, 'presets': [], 'defaultId': None}
        try:
            return validate_presets(json.loads(self.path.read_text(encoding='utf-8')))
        except (OSError, UnicodeError, ValueError, TypeError) as exc:
            raise SavePresetStoreError('Save destination preset store is unreadable; refusing to overwrite it') from exc

    def read(self) -> dict[str, Any]:
        try:
            with _file_lock(self.path):
                return self._read_unlocked()
        except OSError as exc:
            raise SavePresetStoreError('Save destination preset store is unavailable') from exc

    def save(self, payload: Any) -> dict[str, Any]:
        validated = validate_presets(payload)
        try:
            with _file_lock(self.path):
                current = self._read_unlocked()
                if validated['revision'] != current['revision']:
                    raise SavePresetRevisionConflict(current['revision'])
                next_payload = {**validated, 'revision': current['revision'] + 1}
                self._write_unlocked(next_payload)
                return next_payload
        except OSError as exc:
            raise SavePresetStoreError('Save destination preset store is unavailable') from exc

    def _write_unlocked(self, payload: dict[str, Any]) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        fd, temporary = tempfile.mkstemp(prefix='.recipe_save_presets.', suffix='.tmp', dir=self.path.parent)
        try:
            with os.fdopen(fd, 'w', encoding='utf-8') as stream:
                json.dump(payload, stream, ensure_ascii=False, separators=(',', ':'))
                stream.flush()
                os.fsync(stream.fileno())
            os.replace(temporary, self.path)
        finally:
            if os.path.exists(temporary):
                os.unlink(temporary)
