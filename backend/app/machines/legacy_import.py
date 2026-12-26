"""Loss-aware import of CraftGenerator project pages as review-only templates.

Legacy scripts are untrusted data. This module never executes or authorizes them.
The original file remains the authoritative source for unsupported decorations.
"""
from __future__ import annotations

import hashlib
import json
import math
import re
from typing import Any

_ID = re.compile(r"[A-Za-z0-9_.-]{1,64}\Z")
_PLACEHOLDER = re.compile(r"\{([A-Za-z0-9_.-]+)\}")
_MAX_PAGES = 250
_MAX_NODES = 1000


def _text(value: Any, limit: int, *, fallback: str = "") -> str:
    if value is None:
        return fallback
    if not isinstance(value, str):
        raise ValueError("Некорректный текст в старом проекте")
    if len(value) > limit or any(ord(c) < 32 and c not in "\r\n\t" for c in value):
        raise ValueError("Слишком длинный или некорректный текст в старом проекте")
    return value


def _coordinate(value: Any) -> int:
    if value is None:
        return 0
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
        raise ValueError("Некорректная координата старого слота")
    if not 0 <= value <= 8096:
        raise ValueError("Старый слот за пределами допустимой области")
    return round(value)


def _number(value: Any) -> int | float | None:
    if value in ("", None):
        return None
    if isinstance(value, bool):
        raise ValueError("Некорректный числовой параметр")
    try:
        v = float(value)
    except (TypeError, ValueError):
        return None
    return (int(v) if v.is_integer() else v) if math.isfinite(v) and abs(v) <= 1e12 else None


def _entry(content: Any, kind: str) -> dict | None:
    if not isinstance(content, dict):
        return None
    code = _text(content.get("code"), 500).strip()
    if not code:
        return None
    count = _number(content.get("count", 1))
    if not isinstance(count, int) or not 1 <= count <= 2**31 - 1:
        return None
    return {"type": kind, "code": code, "count": count}


def _options(raw: Any) -> tuple[list[str], list[str]]:
    if raw is None:
        return [], []
    if not isinstance(raw, list) or len(raw) > 1000:
        raise ValueError("Некорректный список вариантов")
    values, labels = [], []
    for option in raw:
        if isinstance(option, dict):
            label = _text(option.get("label"), 500)
            value = _text(option.get("value"), 500)
            if label and label != value:
                labels.append(f"{label} → {value}")
        else:
            value = _text(option, 500)
        if value and value not in values:
            values.append(value)
    return values, labels


def _convert_slot(slot: dict, notes: list[str]) -> dict:
    key = slot.get("id")
    if not isinstance(key, str) or not _ID.fullmatch(key):
        raise ValueError("Некорректный ID старого слота")
    kind = slot.get("type")
    label = _text(slot.get("label") or key, 160)
    role = "parameter"
    value = None
    options = []
    content = slot.get("content")
    raw_value = slot.get("val")
    if kind in {"item", "any", "fluid"}:
        kind = "fluid" if kind == "fluid" else "item"
        role = "output" if re.search(r"^(out|result)", key, re.I) or re.search(r"выход|результат", label, re.I) else "input"
        value = _entry(content, kind)
    elif kind == "counter":
        kind = "number"
        value = _number(raw_value)
        if value is None and raw_value not in ("", None):
            notes.append(f"{key}: числовое значение требует проверки: {_text(str(raw_value), 500)}")
    elif kind in {"list", "pair_list"}:
        kind = "select"
        options, option_labels = _options(slot.get("options"))
        if option_labels:
            notes.append(f"{key}: " + "; ".join(option_labels))
        if raw_value in options:
            value = raw_value
        elif raw_value not in ("", None):
            notes.append(f"{key}: исходное значение {_text(str(raw_value), 500)} не найдено в вариантах")
    elif kind == "aspect_list":
        kind = "aspect"
        if isinstance(content, list):
            value = []
            for entry in content:
                if isinstance(entry, dict):
                    code = _text(entry.get("code"), 120)
                    count = _number(entry.get("val", 1))
                    if code and isinstance(count, int) and count > 0:
                        value.append({"code": code, "count": count})
    elif kind == "research":
        value = _text(content.get("code"), 500) if isinstance(content, dict) else _text(raw_value, 500)
    elif kind == "group":
        role = "display"
        children = slot.get("children")
        if isinstance(children, list):
            notes.append(f"{key}: исходная группа: " + ", ".join(_text(x, 64) for x in children))
    elif kind in {"text", "array"}:
        kind = "text"
        value = _text(raw_value, 1000)
    else:
        raise ValueError(f"Неизвестный тип слота: {kind!r}")
    # Missing values are allowed in layout drafts; review is required before export.
    result = {
        "id": key, "label": label, "type": kind, "role": role,
        "x": _coordinate(slot.get("x")), "y": _coordinate(slot.get("y")), "required": False,
        "defaultValue": value, "next": slot.get("next"), "options": options,
    }
    if "linkSep" in slot:
        result["separator"] = _text(slot["linkSep"], 32)
    return result


def _convert_page(node: dict, folder: tuple[str, ...]) -> dict:
    name = _text(node.get("name"), 160).strip()
    if not name:
        raise ValueError("Страница без названия")
    source_id = _text(node.get("id"), 160, fallback=name)
    script = _text(node.get("template") or "", 16000)
    slots = node.get("slots", [])
    if not isinstance(slots, list) or len(slots) > 128 or not all(isinstance(s, dict) for s in slots):
        raise ValueError(f"Некорректные слоты: {name}")
    notes = ["Импорт из старого редактора. Роли и синтаксис требуют проверки; экспорт в игру отключён.",
             "Папка источника: " + " / ".join(folder or ("Без папки",))]
    converted = [_convert_slot(s, notes) for s in slots]
    keys = [s["id"] for s in converted]
    if len(keys) != len(set(keys)):
        raise ValueError(f"Повторяющиеся слоты: {name}")
    missing = sorted(set(_PLACEHOLDER.findall(script)) - set(keys))
    if missing:
        notes.append("Отсутствуют параметры шаблона: " + ", ".join(missing))
    identity = json.dumps([*folder, source_id], ensure_ascii=False, separators=(",", ":"))
    return {
        "id": "legacy_" + hashlib.sha256(identity.encode()).hexdigest()[:24],
        "revision": 1, "name": name, "modId": folder[0] if folder else "Legacy",
        "description": "\n".join(notes)[:6000], "status": "active",
        "layout": {"width": max(320, max((s["x"] for s in converted), default=0) + 96),
                   "height": max(200, max((s["y"] for s in converted), default=0) + 96)},
        "slots": converted, "adapter": {"kind": "legacy", "template": script},
    }


def convert_legacy_project(tree: Any) -> list[dict]:
    """Convert layout trees to stable, versioned review-only templates."""
    if not isinstance(tree, list) or not tree:
        raise ValueError("Ожидается непустой массив страниц CraftGenerator")
    pages: list[dict] = []
    nodes_seen = 0

    def visit(nodes: list, folder: tuple[str, ...]) -> None:
        nonlocal nodes_seen
        if len(folder) > 16:
            raise ValueError("Слишком глубокая структура папок")
        for node in nodes:
            nodes_seen += 1
            if nodes_seen > _MAX_NODES or len(pages) >= _MAX_PAGES:
                raise ValueError("Старый проект слишком большой")
            if not isinstance(node, dict):
                raise ValueError("Некорректная страница старого проекта")
            if node.get("type") == "folder":
                name = _text(node.get("name"), 120).strip()
                children = node.get("children")
                if not name or not isinstance(children, list):
                    raise ValueError("Некорректная папка старого проекта")
                visit(children, (*folder, name))
            elif node.get("type") == "page":
                pages.append(_convert_page(node, folder))
            else:
                raise ValueError("Неизвестный тип узла старого проекта")
    visit(tree, ())
    if not pages or len({p["id"] for p in pages}) != len(pages):
        raise ValueError("Пустой проект или повторяющиеся страницы")
    return pages
