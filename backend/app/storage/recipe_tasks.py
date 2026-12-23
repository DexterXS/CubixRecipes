from __future__ import annotations

import hashlib
import json
import os
import threading
import tempfile
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from app.auth.permissions import normalize_email


MAX_RECIPE_TASKS = 2000
TASK_STATUSES = {'planned', 'in_progress', 'review', 'done'}
TASK_PRIORITIES = {'low', 'normal', 'high', 'urgent'}
BOARD_MODES = {'free', 'priority', 'deadline', 'created'}
MAX_TASK_DEPTH = 10
MAX_EMOJI_LENGTH = 32
MAX_CHECKLIST_GROUPS = 100
MAX_CHECKLIST_ITEMS = 200


class RecipeTaskConflict(ValueError):
    pass


class RecipeTaskStale(RecipeTaskConflict):
    pass


class RecipeTaskStorageError(ValueError):
    pass


class RecipeTaskStore:
    _locks: dict[str, threading.RLock] = {}
    _locks_guard = threading.Lock()

    def __init__(self, storage_path: Path) -> None:
        self.storage_path = storage_path
        key = str(storage_path.resolve(strict=False))
        with self._locks_guard:
            self._lock = self._locks.setdefault(key, threading.RLock())

    @contextmanager
    def _guard(self):
        with self._lock:
            handle = None
            try:
                self.storage_path.parent.mkdir(parents=True, exist_ok=True)
                handle = self.storage_path.with_suffix(self.storage_path.suffix + '.lock').open('a+', encoding='utf-8')
                try:
                    import fcntl
                    fcntl.flock(handle.fileno(), fcntl.LOCK_EX)
                except ImportError:
                    # Non-POSIX runtimes have no fcntl; the process lock still
                    # protects callers within this process.
                    pass
                except OSError as exc:
                    raise RecipeTaskStorageError('Cannot acquire the task storage file lock; refusing to write') from exc
                yield
            finally:
                if handle is not None:
                    try:
                        import fcntl
                        fcntl.flock(handle.fileno(), fcntl.LOCK_UN)
                    except (ImportError, OSError):
                        pass
                    handle.close()

    def list_board(self) -> dict[str, Any]:
        with self._guard():
            payload = self._read_payload()
            return {
                'boardMode': self._coerce_board_mode(payload.get('boardMode')),
                'tasks': sorted(self._read_tasks(payload), key=lambda item: (str(item.get('status')), int(item.get('sortOrder', 0) or 0), -int(item.get('updatedAt', 0) or 0))),
            }

    def save_board_mode(self, board_mode: str) -> dict[str, Any]:
        with self._guard():
            payload = self._read_payload()
            payload['boardMode'] = self._coerce_board_mode(board_mode)
            self._write_payload(payload)
        return self.list_board()

    def create(self, raw_payload: dict[str, Any], user_email: str) -> dict[str, Any]:
        normalized_email = normalize_email(user_email)
        with self._guard():
            payload = self._read_payload()
            tasks = self._read_tasks(payload)
            if len(tasks) >= MAX_RECIPE_TASKS:
                raise RecipeTaskConflict(f'Maximum of {MAX_RECIPE_TASKS} tasks reached; delete or archive a task first')
            previous = max((self._timestamp(item.get('updatedAt')) for item in tasks), default=0)
            now = max(self._now_ms(), previous + 1)
            task = self._task_from_payload(raw_payload, normalized_email, now, existing=None)
            task['id'] = self._task_id(normalized_email, task['itemRaw'], task['title'], now)
            task['createdByEmail'] = normalized_email
            task['createdAt'] = now
            task['updatedAt'] = now
            task['sortOrder'] = self._next_sort_order(tasks, task['status'])
            tasks.insert(0, task)
            self._validate_tree(tasks)
            payload['tasks'] = tasks
            self._write_payload(payload)
        return task

    def update(self, task_id: str, raw_payload: dict[str, Any], user_email: str) -> dict[str, Any]:
        normalized_email = normalize_email(user_email)
        with self._guard():
            payload = self._read_payload()
            tasks = self._read_tasks(payload)
            target = next((item for item in tasks if item.get('id') == task_id), None)
            if target is None:
                raise KeyError('Task not found')
            now = max(self._now_ms(), self._timestamp(target.get('updatedAt')) + 1)
            expected = raw_payload.get('expectedUpdatedAt')
            if expected is not None and int(expected) != int(target.get('updatedAt', 0) or 0):
                raise RecipeTaskStale('Task was changed by another user; reload it before saving')
            updated = self._task_from_payload(raw_payload, normalized_email, now, existing=target)
            updated['id'] = task_id
            updated['createdByEmail'] = target.get('createdByEmail') or normalized_email
            updated['createdAt'] = int(target.get('createdAt', now) or now)
            updated['updatedAt'] = now
            updated['sortOrder'] = int(raw_payload.get('sortOrder', target.get('sortOrder', 0)) or 0)
            self._apply_status_audit(target, updated, normalized_email, now)
            next_tasks = [updated if item.get('id') == task_id else item for item in tasks]
            self._validate_tree(next_tasks)
            payload['tasks'] = next_tasks
            self._write_payload(payload)
        return updated

    def reorder(self, updates: list[dict[str, Any]], user_email: str) -> list[dict[str, Any]]:
        normalized_email = normalize_email(user_email)
        update_by_id = {str(item.get('id') or ''): item for item in updates if item.get('id')}
        with self._guard():
            payload = self._read_payload()
            tasks = self._read_tasks(payload)
            next_tasks: list[dict[str, Any]] = []
            for task in tasks:
                task_id = str(task.get('id') or '')
                update = update_by_id.get(task_id)
                if update is None:
                    next_tasks.append(task)
                    continue
                next_status = self._coerce_status(update.get('status', task.get('status')))
                next_order = int(update.get('sortOrder', task.get('sortOrder', 0)) or 0)
                if next_status == task.get('status') and next_order == int(task.get('sortOrder', 0) or 0):
                    next_tasks.append(task)
                    continue
                updated = {**task}
                updated['status'] = next_status
                updated['sortOrder'] = next_order
                updated['updatedAt'] = max(self._now_ms(), self._timestamp(task.get('updatedAt')) + 1)
                self._apply_status_audit(task, updated, normalized_email, now)
                next_tasks.append(updated)
            payload['tasks'] = next_tasks
            self._write_payload(payload)
        return self.list_board()['tasks']

    def delete(self, task_id: str) -> None:
        with self._guard():
            payload = self._read_payload()
            tasks = self._read_tasks(payload)
            if not any(item.get('id') == task_id for item in tasks):
                raise KeyError('Task not found')
            if any(str(item.get('parentId') or '') == task_id for item in tasks):
                raise RecipeTaskConflict('Cannot delete a task that has children; move or delete the children first')
            payload['tasks'] = [item for item in tasks if item.get('id') != task_id]
            self._write_payload(payload)

    def _task_from_payload(self, raw_payload: dict[str, Any], user_email: str, now: int, existing: dict[str, Any] | None) -> dict[str, Any]:
        payload = raw_payload if isinstance(raw_payload, dict) else {}
        fallback = existing or {}
        item_raw = str(payload.get('itemRaw', fallback.get('itemRaw', '')) or '').strip()
        title = str(payload.get('title', fallback.get('title', '')) or '').strip()
        if not item_raw and not title:
            raise RecipeTaskConflict('A task without a linked item requires a title')
        assignee = normalize_email(str(payload.get('assigneeEmail', fallback.get('assigneeEmail', '')) or ''))
        helper_emails = self._coerce_email_list(payload.get('helperEmails', fallback.get('helperEmails', [])))
        status = self._coerce_status(payload.get('status', fallback.get('status', 'planned')))
        if status == 'in_progress' and not assignee:
            assignee = user_email
        checklist = payload.get('checklistGroups', fallback.get('checklistGroups', []))
        if checklist is None:
            checklist = []
        return {
            'id': str(fallback.get('id', '')),
            'itemRaw': item_raw,
            'itemTitle': str(payload.get('itemTitle', fallback.get('itemTitle', '')) or '').strip(),
            'title': title or item_raw,
            'description': str(payload.get('description', fallback.get('description', '')) or '').strip()[:8192],
            'status': status,
            'priority': self._coerce_priority(payload.get('priority', fallback.get('priority', 'normal'))),
            'estimatedDays': self._coerce_int(payload.get('estimatedDays', fallback.get('estimatedDays', 1)), 1, 365),
            'deadlineDate': self._coerce_date(payload.get('deadlineDate', fallback.get('deadlineDate', ''))),
            'assigneeEmail': assignee,
            'helperEmails': helper_emails,
            # Audit fields are always copied from storage, never from a client payload.
            'createdByEmail': str(fallback.get('createdByEmail', user_email)),
            'createdAt': self._timestamp(fallback.get('createdAt'), now),
            'updatedAt': self._timestamp(fallback.get('updatedAt'), now),
            'submittedByEmail': normalize_email(str(fallback.get('submittedByEmail', '') or '')),
            'submittedAt': int(fallback.get('submittedAt', 0) or 0),
            'reviewedByEmail': normalize_email(str(fallback.get('reviewedByEmail', '') or '')),
            'approvedAt': int(fallback.get('approvedAt', 0) or 0),
            'sortOrder': int(payload.get('sortOrder', fallback.get('sortOrder', 0)) or 0),
            'emoji': self._coerce_emoji(payload.get('emoji', fallback.get('emoji', ''))),
            'parentId': str(payload.get('parentId', fallback.get('parentId', '')) or '').strip(),
            'checklistGroups': self._coerce_checklist(checklist),
        }

    def _apply_status_audit(self, previous: dict[str, Any], updated: dict[str, Any], user_email: str, now: int) -> None:
        previous_status = str(previous.get('status') or 'planned')
        next_status = str(updated.get('status') or 'planned')
        if next_status == 'review' and previous_status != 'review':
            updated['submittedByEmail'] = user_email
            updated['submittedAt'] = now
        if next_status == 'done' and previous_status != 'done':
            updated['reviewedByEmail'] = user_email
            updated['approvedAt'] = now
        if next_status == 'in_progress' and not updated.get('assigneeEmail'):
            updated['assigneeEmail'] = user_email

    def _read_payload(self) -> dict[str, Any]:
        if not self.storage_path.is_file():
            return {'schemaVersion': 1, 'boardMode': 'free', 'tasks': []}
        try:
            payload = json.loads(self.storage_path.read_text(encoding='utf-8'))
        except (OSError, UnicodeError, json.JSONDecodeError) as exc:
            raise RecipeTaskStorageError('Task storage is unreadable; refusing to overwrite it') from exc
        if not isinstance(payload, dict) or not isinstance(payload.get('tasks'), list):
            raise RecipeTaskStorageError('Task storage is corrupt; refusing to overwrite it')
        return payload

    def _read_tasks(self, payload: dict[str, Any]) -> list[dict[str, Any]]:
        raw_tasks = payload.get('tasks')
        if not isinstance(raw_tasks, list):
            raise RecipeTaskStorageError('Task storage has an invalid tasks list')
        tasks: list[dict[str, Any]] = []
        for raw in raw_tasks:
            if not isinstance(raw, dict) or not isinstance(raw.get('id'), str) or not raw.get('id'):
                raise RecipeTaskStorageError('Task storage contains an invalid task')
            try:
                tasks.append(self._task_from_payload(raw, normalize_email(str(raw.get('createdByEmail', ''))), self._now_ms(), existing=raw))
            except (RecipeTaskConflict, ValueError, TypeError) as exc:
                raise RecipeTaskStorageError('Task storage contains invalid task data; refusing to overwrite it') from exc
        try:
            self._validate_tree(tasks)
        except RecipeTaskConflict as exc:
            raise RecipeTaskStorageError('Task storage contains an invalid task hierarchy; refusing to overwrite it') from exc
        return tasks

    def _write_payload(self, payload: dict[str, Any]) -> None:
        self.storage_path.parent.mkdir(parents=True, exist_ok=True)
        normalized = {
            'schemaVersion': 1,
            'savedAt': self._now_ms(),
            'boardMode': self._coerce_board_mode(payload.get('boardMode')),
            'tasks': self._read_tasks(payload),
        }
        fd, tmp_name = tempfile.mkstemp(prefix=f'.{self.storage_path.name}.', suffix='.tmp', dir=self.storage_path.parent)
        try:
            with os.fdopen(fd, 'w', encoding='utf-8') as stream:
                stream.write(json.dumps(normalized, ensure_ascii=False, indent=2) + '\n')
                stream.flush()
                os.fsync(stream.fileno())
            os.replace(tmp_name, self.storage_path)
        finally:
            if os.path.exists(tmp_name):
                os.unlink(tmp_name)

    def _bounded_tasks(self, tasks: list[dict[str, Any]]) -> list[dict[str, Any]]:
        return sorted(tasks, key=lambda item: int(item.get('updatedAt', 0) or 0), reverse=True)

    def _next_sort_order(self, tasks: list[dict[str, Any]], status: str) -> int:
        status_orders = [int(item.get('sortOrder', 0) or 0) for item in tasks if item.get('status') == status]
        return (max(status_orders) if status_orders else 0) + 1000

    def _coerce_status(self, value: Any) -> str:
        status = str(value or 'planned')
        return status if status in TASK_STATUSES else 'planned'

    def _coerce_priority(self, value: Any) -> str:
        priority = str(value or 'normal')
        return priority if priority in TASK_PRIORITIES else 'normal'

    def _coerce_board_mode(self, value: Any) -> str:
        board_mode = str(value or 'free')
        return board_mode if board_mode in BOARD_MODES else 'free'

    def _coerce_int(self, value: Any, minimum: int, maximum: int) -> int:
        try:
            parsed = int(value)
        except (TypeError, ValueError):
            parsed = minimum
        return max(minimum, min(parsed, maximum))

    def _coerce_date(self, value: Any) -> str:
        raw = str(value or '').strip()
        if not raw:
            return ''
        try:
            datetime.strptime(raw[:10], '%Y-%m-%d')
        except ValueError:
            return ''
        return raw[:10]

    def _coerce_email_list(self, value: Any) -> list[str]:
        if isinstance(value, str):
            raw_values = value.replace(',', '\n').splitlines()
        elif isinstance(value, list):
            raw_values = [str(item) for item in value]
        else:
            raw_values = []
        result: list[str] = []
        seen: set[str] = set()
        for raw in raw_values:
            email = normalize_email(raw)
            if not email or email in seen:
                continue
            seen.add(email)
            result.append(email)
        return result[:12]

    def _coerce_emoji(self, value: Any) -> str:
        if value is None:
            return ''
        if not isinstance(value, str):
            raise RecipeTaskConflict('emoji must be a string')
        value = value.strip()
        if len(value) > MAX_EMOJI_LENGTH:
            raise RecipeTaskConflict(f'emoji must not exceed {MAX_EMOJI_LENGTH} characters')
        return value

    def _coerce_checklist(self, value: Any) -> list[dict[str, Any]]:
        if not isinstance(value, list):
            raise RecipeTaskConflict('checklistGroups must be an array')
        if len(value) > MAX_CHECKLIST_GROUPS:
            raise RecipeTaskConflict(f'checklistGroups must not exceed {MAX_CHECKLIST_GROUPS} groups')
        groups: list[dict[str, Any]] = []
        group_ids: set[str] = set()
        for raw_group in value:
            if not isinstance(raw_group, dict):
                raise RecipeTaskConflict('Each checklist group must be an object')
            group_id = str(raw_group.get('id') or '').strip()
            if not group_id or len(group_id) > 64 or group_id in group_ids:
                raise RecipeTaskConflict('Checklist group IDs must be unique non-empty strings')
            group_ids.add(group_id)
            title = str(raw_group.get('title') or '').strip()
            emoji = self._coerce_emoji(raw_group.get('emoji', ''))
            raw_items = raw_group.get('items', [])
            if not isinstance(raw_items, list) or len(raw_items) > MAX_CHECKLIST_ITEMS:
                raise RecipeTaskConflict(f'Checklist items must be an array of at most {MAX_CHECKLIST_ITEMS} items')
            items: list[dict[str, Any]] = []
            item_ids: set[str] = set()
            for raw_item in raw_items:
                if not isinstance(raw_item, dict):
                    raise RecipeTaskConflict('Each checklist item must be an object')
                item_id = str(raw_item.get('id') or '').strip()
                text = str(raw_item.get('text') or '').strip()
                if not item_id or len(item_id) > 64 or item_id in item_ids:
                    raise RecipeTaskConflict('Checklist item IDs must be unique within a group')
                if not text or len(text) > 8192:
                    raise RecipeTaskConflict('Checklist item text must contain 1–8192 characters')
                checked = raw_item.get('checked', False)
                if not isinstance(checked, bool):
                    raise RecipeTaskConflict('Checklist item checked must be boolean')
                item_ids.add(item_id)
                items.append({'id': item_id, 'text': text, 'checked': checked})
            groups.append({'id': group_id, 'title': title[:255], 'emoji': emoji, 'items': items})
        return groups

    def _validate_tree(self, tasks: list[dict[str, Any]]) -> None:
        by_id = {str(task.get('id') or ''): task for task in tasks}
        if len(by_id) != len(tasks) or '' in by_id:
            raise RecipeTaskConflict('Task IDs must be unique and non-empty')
        for task in tasks:
            parent_id = str(task.get('parentId') or '')
            if parent_id and parent_id not in by_id:
                raise RecipeTaskConflict(f'Parent task {parent_id} does not exist')
            current = str(task.get('id'))
            seen: set[str] = set()
            depth = 0
            while current:
                if current in seen:
                    raise RecipeTaskConflict('Task hierarchy cannot contain cycles')
                seen.add(current)
                parent = str(by_id[current].get('parentId') or '')
                if not parent:
                    break
                depth += 1
                current = parent
                if depth > MAX_TASK_DEPTH:
                    raise RecipeTaskConflict(f'Task hierarchy cannot exceed {MAX_TASK_DEPTH} levels')

    def _task_id(self, email: str, item_raw: str, title: str, timestamp_ms: int) -> str:
        # IDs must remain unique even when two creates share the same ms.
        # Existing IDs are never rewritten during migration.
        key = f'{email}:{item_raw}:{title}:{timestamp_ms}:{uuid.uuid4().hex}'
        return hashlib.sha1(key.encode('utf-8')).hexdigest()[:16]

    def _timestamp(self, value: Any, fallback: int = 0) -> int:
        """Normalize missing/zero legacy timestamps to a deterministic fallback."""
        if isinstance(value, bool):
            return fallback
        try:
            parsed = int(value)
        except (TypeError, ValueError):
            return fallback
        return parsed if parsed > 0 else fallback

    def _now_ms(self) -> int:
        return int(datetime.now(timezone.utc).timestamp() * 1000)
