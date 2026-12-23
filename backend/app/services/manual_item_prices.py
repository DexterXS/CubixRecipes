"""Server-scoped, local-only price proposals, intentionally separate from import data."""
from __future__ import annotations

import json
import os
import re
import tempfile
from pathlib import Path
from typing import Any
from uuid import uuid4

from app.services.item_price_store import (
    PriceRevisionConflict, PriceStoreError, _file_lock, _now, validate_rows,
)


def _canonical_nbt(value: str | None) -> str | None:
    if not value:
        return None
    result = []
    quote = None
    escaped = False
    for i, char in enumerate(value):
        if escaped:
            result.append(char)
            escaped = False
            continue
        if quote and char == '\\':
            result.append(char)
            escaped = True
            continue
        if not quote and char in ("'", '"'):
            quote = char
        elif quote and char == quote:
            quote = None
        elif not quote and char.isspace():
            continue
        elif not quote and char == ',' and value[i+1:].lstrip().startswith(('}', ']')):
            continue
        result.append(char)
    return ''.join(result) or None


def manual_price_identity(rule: dict[str, Any]) -> tuple:
    flags = tuple(sorted(rule.get('flags') or []))
    return (rule['registryName'], rule.get('meta') or 0, _canonical_nbt(rule.get('nbt')), flags)


def _validate_manual_rule(rule: Any) -> dict[str, Any]:
    if not isinstance(rule, dict):
        raise PriceStoreError('price must be an object')
    name = rule.get('registryName')
    if not isinstance(name, str) or name.startswith('ore:') or not re.fullmatch(r'[^:<>\s*]+:[^:<>\s*]+', name):
        raise PriceStoreError('exact registryName required')
    if 'meta' not in rule:
        raise PriceStoreError('exact meta required')
    item = validate_rows([{**rule, 'ruleId': None}])[0]
    if 'META' not in item['flags']:
        raise PriceStoreError('exact META flag required')
    nbt = item['nbt']
    if 'NBT' in item['flags']:
        if not nbt or not nbt.strip().startswith('{') or not nbt.strip().endswith('}') or len(nbt) > 65536:
            raise PriceStoreError('NBT flag requires a non-empty SNBT compound')
    elif nbt is not None:
        raise PriceStoreError('NBT data requires explicit NBT flag')
    return item


class ManualItemPriceStore:
    def __init__(self, admin_data_dir: Path):
        self.path = Path(admin_data_dir) / 'manual_item_prices.json'

    def _read_unlocked(self) -> dict[str, Any]:
        if not self.path.exists():
            return {'revision': 0, 'updated_at': None, 'prices': [], 'changes': []}
        try:
            payload = json.loads(self.path.read_text(encoding='utf-8'))
            revision = payload['revision']
            changes = payload['changes']
            if isinstance(revision, bool) or not isinstance(revision, int) or revision < 0 or not isinstance(changes, list):
                raise ValueError()
            rows = []
            seen = set()
            ids = set()
            for change in changes:
                row = _validate_manual_rule(change['rule'])
                identity = manual_price_identity(row)
                change_id = change['id']
                if not isinstance(change_id, str) or change_id in ids or identity in seen:
                    raise ValueError()
                ids.add(change_id)
                seen.add(identity)
                rows.append(row)
            return {'revision': revision, 'updated_at': payload.get('updated_at'), 'prices': rows, 'changes': changes}
        except (OSError, UnicodeError, ValueError, TypeError, KeyError) as exc:
            raise PriceStoreError('manual price store is unreadable; refusing to overwrite it') from exc

    def read(self) -> dict[str, Any]:
        with _file_lock(self.path):
            return self._read_unlocked()

    def _write(self, changes: list[dict[str, Any]], revision: int) -> dict[str, Any]:
        payload = {'revision': revision, 'updated_at': _now(), 'changes': changes}
        self.path.parent.mkdir(parents=True, exist_ok=True)
        fd, temp_name = tempfile.mkstemp(prefix='.manual_item_prices.', suffix='.tmp', dir=self.path.parent)
        try:
            with os.fdopen(fd, 'w', encoding='utf-8') as stream:
                json.dump(payload, stream, ensure_ascii=False, separators=(',', ':'))
                stream.flush()
                os.fsync(stream.fileno())
            os.replace(temp_name, self.path)
        finally:
            if os.path.exists(temp_name):
                os.unlink(temp_name)
        return {**payload, 'prices': [change['rule'] for change in changes]}

    @staticmethod
    def _require_revision(current: dict[str, Any], expected_revision: int) -> None:
        if isinstance(expected_revision, bool) or not isinstance(expected_revision, int) or expected_revision < 0:
            raise PriceStoreError('expected_revision must be a non-negative integer')
        if current['revision'] != expected_revision:
            raise PriceRevisionConflict(f'revision mismatch: expected {expected_revision}, current {current["revision"]}')

    def upsert(self, rule: dict[str, Any], expected_revision: int, imported_snapshot: dict[str, Any]) -> dict[str, Any]:
        row = _validate_manual_rule(rule)
        identity = manual_price_identity(row)
        with _file_lock(self.path):
            current = self._read_unlocked()
            self._require_revision(current, expected_revision)
            changes = list(current['changes'])
            existing = next((x for x in changes if manual_price_identity(x['rule']) == identity), None)
            now = _now()
            if existing is not None:
                if existing['rule'] == row:
                    return current
                changes[changes.index(existing)] = {**existing, 'rule': row, 'updatedAt': now}
            else:
                base = [x for x in imported_snapshot.get('prices', []) if manual_price_identity(x) == identity]
                changes.append({
                    'id': str(uuid4()), 'rule': row,
                    'basePrice': base[0]['price'] if len(base) == 1 else None,
                    'baseRevision': imported_snapshot.get('revision', 0),
                    'createdAt': now, 'updatedAt': now,
                })
            return self._write(changes, current['revision'] + 1)

    def revoke(self, change_id: str, expected_revision: int) -> dict[str, Any]:
        with _file_lock(self.path):
            current = self._read_unlocked()
            self._require_revision(current, expected_revision)
            changes = [x for x in current['changes'] if x['id'] != change_id]
            if len(changes) == len(current['changes']):
                raise KeyError(change_id)
            return self._write(changes, current['revision'] + 1)


def merge_effective_item_prices(imported_snapshot: dict[str, Any], manual_snapshot: dict[str, Any]) -> dict[str, Any]:
    manual = manual_snapshot.get('prices', [])
    identities = {manual_price_identity(rule) for rule in manual}
    prices = [rule for rule in imported_snapshot.get('prices', []) if manual_price_identity(rule) not in identities]
    return {**imported_snapshot, 'prices': prices + manual, 'manual_revision': manual_snapshot['revision']}
