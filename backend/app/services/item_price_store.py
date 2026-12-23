"""Durable, server-scoped storage for the MCP item price table.

The MCP export is intentionally kept separate from the item intelligence
database.  Prices are rules from the server, not inferred catalog data, so an
import must never silently discard rows or invent a currency.
"""

from __future__ import annotations

import json
import math
import os
import tempfile
import threading
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterator


PRICE_FLAGS = frozenset({'META', 'NBT'})
MAX_PRICE_ROWS = 100_000
MAX_META = 2_147_483_647  # Keep the full integer range accepted by the MCP schema.


class PriceStoreError(ValueError):
    """A malformed import or unreadable price store."""


class PriceRevisionConflict(PriceStoreError):
    """The caller tried to write against an old revision."""


_LOCKS: dict[str, threading.RLock] = {}
_LOCKS_GUARD = threading.Lock()


def _lock_for(path: Path) -> threading.RLock:
    key = str(path.resolve(strict=False))
    with _LOCKS_GUARD:
        return _LOCKS.setdefault(key, threading.RLock())


@contextmanager
def _file_lock(path: Path) -> Iterator[None]:
    """Use an OS lock when available, while retaining a thread lock fallback."""
    lock = _lock_for(path)
    with lock:
        handle = None
        try:
            path.parent.mkdir(parents=True, exist_ok=True)
            handle = path.with_suffix(path.suffix + '.lock').open('a+', encoding='utf-8')
            try:
                import fcntl
                fcntl.flock(handle.fileno(), fcntl.LOCK_EX)
            except (ImportError, OSError):
                pass
            yield
        finally:
            if handle is not None:
                try:
                    import fcntl
                    fcntl.flock(handle.fileno(), fcntl.LOCK_UN)
                except (ImportError, OSError):
                    pass
                handle.close()


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _positive_number(value: Any) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise PriceStoreError('price must be a positive finite number')
    number = float(value)
    if not math.isfinite(number) or number <= 0:
        raise PriceStoreError('price must be a positive finite number')
    return number


def _identity(row: dict[str, Any]) -> tuple[Any, ...]:
    return (
        row['registryName'], row['modId'], row['meta'], row.get('nbt'),
        tuple(row.get('flags', [])),
    )


def validate_rows(value: Any, *, reject_empty: bool = True) -> list[dict[str, Any]]:
    """Validate and canonicalize an MCP raw object or its prices array."""
    if isinstance(value, dict):
        if 'successful' in value and value['successful'] is not True:
            raise PriceStoreError('MCP export reports failure; refusing to import an incomplete table')
        # Accept both the MCP envelope and its inner {prices: [...]} object.
        if isinstance(value.get('data'), dict):
            value = value['data']
        rows = value.get('prices')
        if not isinstance(rows, list):
            raise PriceStoreError('data.prices must be an array')
    elif isinstance(value, list):
        rows = value
    else:
        raise PriceStoreError('data must be an object with prices or an array')
    if len(rows) > MAX_PRICE_ROWS:
        raise PriceStoreError(f'price import exceeds the {MAX_PRICE_ROWS} row limit')
    if reject_empty and not rows:
        raise PriceStoreError('empty price imports are rejected; use an explicit non-empty file')

    result: list[dict[str, Any]] = []
    seen: set[tuple[Any, ...]] = set()
    for index, raw in enumerate(rows):
        if not isinstance(raw, dict):
            raise PriceStoreError(f'price row {index} must be an object')
        registry = raw.get('registryName')
        mod_id = raw.get('modId')
        if not isinstance(registry, str) or not registry:
            raise PriceStoreError(f'price row {index} has an invalid registryName')
        if mod_id is None and ':' in registry:
            mod_id = registry.split(':', 1)[0]
        if not isinstance(mod_id, str) or not mod_id:
            raise PriceStoreError(f'price row {index} has an invalid modId')
        meta = raw.get('meta', 0)
        if isinstance(meta, bool) or not isinstance(meta, int) or meta < 0 or meta > MAX_META:
            raise PriceStoreError(f'price row {index} has an invalid meta')
        rule_id = raw.get('ruleId')
        if rule_id is not None and not isinstance(rule_id, str):
            raise PriceStoreError(f'price row {index} has an invalid ruleId')
        if ':' not in registry or registry.split(':', 1)[0] != mod_id:
            raise PriceStoreError(f'price row {index} modId must match the registryName namespace')
        nbt = raw.get('nbt')
        if nbt is not None and not isinstance(nbt, str):
            raise PriceStoreError(f'price row {index} nbt must be a raw SNBT string or null')
        flags = raw.get('flags', [])
        if not isinstance(flags, list) or any(not isinstance(flag, str) or flag not in PRICE_FLAGS for flag in flags):
            raise PriceStoreError(f'price row {index} flags must contain only META or NBT')
        if len(set(flags)) != len(flags):
            raise PriceStoreError(f'price row {index} contains duplicate flags')
        canonical_flags = sorted(flags)
        normalized: dict[str, Any] = {
            'registryName': registry,
            'modId': mod_id,
            'ruleId': rule_id,
            'meta': meta,
            'nbt': nbt,
            'flags': canonical_flags,
            'price': _positive_number(raw.get('price')),
        }
        # Preserve omitted nbt as null in the public contract, never a fake NBT.
        key = _identity(normalized)
        if key in seen:
            raise PriceStoreError(f'duplicate price identity at row {index}')
        seen.add(key)
        result.append(normalized)
    return result


class ItemPriceStore:
    def __init__(self, admin_data_dir: Path) -> None:
        self.path = Path(admin_data_dir) / 'item_prices.json'
        self.lock_path = self.path.with_suffix(self.path.suffix + '.lock')

    def _read_unlocked(self) -> dict[str, Any]:
        if not self.path.exists():
            return {'revision': 0, 'updated_at': None, 'prices': []}
        try:
            payload = json.loads(self.path.read_text(encoding='utf-8'))
        except (OSError, UnicodeError, json.JSONDecodeError) as exc:
            raise PriceStoreError('item price store is unreadable; refusing to overwrite it') from exc
        if (
            not isinstance(payload, dict)
            or isinstance(payload.get('revision'), bool)
            or not isinstance(payload.get('revision'), int)
            or payload['revision'] < 0
            or not isinstance(payload.get('prices'), list)
        ):
            raise PriceStoreError('item price store is corrupt; refusing to overwrite it')
        # Strictly validate persisted data too, so corruption cannot be carried forward.
        prices = validate_rows(payload['prices'], reject_empty=False)
        return {
            'revision': payload['revision'],
            'updated_at': payload.get('updated_at'),
            'prices': prices,
        }

    def read(self) -> dict[str, Any]:
        with _file_lock(self.path):
            return self._read_unlocked()

    @staticmethod
    def compare(current: list[dict[str, Any]], incoming: list[dict[str, Any]], mode: str) -> dict[str, int]:
        old = {_identity(row): row for row in current}
        new = {_identity(row): row for row in incoming}
        added = sum(key not in old for key in new)
        updated = sum(key in old and old[key] != row for key, row in new.items())
        unchanged = sum(key in old and old[key] == row for key, row in new.items())
        removed = sum(key not in new for key in old) if mode == 'replace' else 0
        final_count = len(new) if mode == 'replace' else len(old) + added
        return {'added': added, 'updated': updated, 'unchanged': unchanged, 'removed': removed, 'final_count': final_count}

    def preview(self, incoming: list[dict[str, Any]], mode: str) -> dict[str, Any]:
        with _file_lock(self.path):
            current = self._read_unlocked()
            return {
                'revision': current['revision'],
                'current_count': len(current['prices']),
                'incoming_count': len(incoming),
                **self.compare(current['prices'], incoming, mode),
            }

    def import_rows(self, incoming: list[dict[str, Any]], mode: str, expected_revision: int) -> dict[str, Any]:
        with _file_lock(self.path):
            current = self._read_unlocked()
            if expected_revision != current['revision']:
                raise PriceRevisionConflict(f'revision mismatch: expected {expected_revision}, current {current["revision"]}')
            counts = self.compare(current['prices'], incoming, mode)
            old = {_identity(row): row for row in current['prices']}
            if mode == 'replace':
                final = list(incoming)
            else:
                old.update({_identity(row): row for row in incoming})
                final = list(old.values())
            payload = {'revision': current['revision'] + 1, 'updated_at': _now(), 'prices': final}
            self.path.parent.mkdir(parents=True, exist_ok=True)
            fd, temp_name = tempfile.mkstemp(prefix='.item_prices.', suffix='.tmp', dir=self.path.parent)
            try:
                with os.fdopen(fd, 'w', encoding='utf-8') as stream:
                    json.dump(payload, stream, ensure_ascii=False, separators=(',', ':'))
                    stream.flush()
                    os.fsync(stream.fileno())
                os.replace(temp_name, self.path)
            finally:
                if os.path.exists(temp_name):
                    os.unlink(temp_name)
            return {**payload, **counts}
