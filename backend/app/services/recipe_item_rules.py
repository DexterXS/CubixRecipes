from __future__ import annotations

import re
from typing import Optional


ITEM_RAW_PATTERN = re.compile(
    r'^<([a-zA-Z0-9_|.-]+:[a-zA-Z0-9_./-]+)(?::([0-9*]+))?>(?:\.withTag\(([\s\S]*)\))?(?:\s*\*\s*([0-9]+))?$'
)

MUTABLE_ENERGY_KEYS = frozenset(
    {
        'charge',
        'currentenergy',
        'currentpower',
        'energy',
        'euenergy',
        'energystored',
        'energystoredrf',
        'internalcurrentpower',
        'internalmaxpower',
        'powerstored',
        'rfenergy',
        'storedenergy',
        'storedenergyrf',
    }
)


def normalize_recipe_script_item(raw: Optional[str], preserve_other_tags: bool = False) -> Optional[str]:
    """Apply the recipe-script rule: never serialize live energy NBT."""
    if raw is None:
        return None
    trimmed = raw.strip()
    match = ITEM_RAW_PATTERN.fullmatch(trimmed)
    if not match or not match.group(3) or not _has_mutable_energy_key(match.group(3)):
        return trimmed
    wildcard = f'<{match.group(1)}:*>'
    safe_nbt = _remove_mutable_energy_fields(match.group(3)) if preserve_other_tags else ''
    base = f'{wildcard}.withTag({safe_nbt})' if safe_nbt else wildcard
    quantity = match.group(4)
    return f'{base} * {quantity}' if quantity else base


def _has_mutable_energy_key(nbt_raw: str) -> bool:
    for field in _split_top_level_fields(nbt_raw):
        separator = _find_top_level_separator(field, ':')
        if separator < 0:
            continue
        key = field[:separator].strip().strip('"\'').lower()
        if key in MUTABLE_ENERGY_KEYS:
            return True
    return False


def _split_top_level_fields(nbt_raw: str) -> list[str]:
    trimmed = nbt_raw.strip()
    body = trimmed[1:-1] if trimmed.startswith('{') and trimmed.endswith('}') else trimmed
    fields: list[str] = []
    start = 0
    curly_depth = 0
    square_depth = 0
    quote: Optional[str] = None
    escaped = False

    for index, char in enumerate(body):
        if escaped:
            escaped = False
            continue
        if char == '\\':
            escaped = True
            continue
        if quote:
            if char == quote:
                quote = None
            continue
        if char in {'"', "'"}:
            quote = char
            continue
        if char == '{':
            curly_depth += 1
        elif char == '}':
            curly_depth -= 1
        elif char == '[':
            square_depth += 1
        elif char == ']':
            square_depth -= 1
        elif char == ',' and curly_depth == 0 and square_depth == 0:
            fields.append(body[start:index].strip())
            start = index + 1

    last_field = body[start:].strip()
    if last_field:
        fields.append(last_field)
    return fields


def _find_top_level_separator(source: str, separator: str) -> int:
    curly_depth = 0
    square_depth = 0
    quote: Optional[str] = None
    escaped = False

    for index, char in enumerate(source):
        if escaped:
            escaped = False
            continue
        if char == '\\':
            escaped = True
            continue
        if quote:
            if char == quote:
                quote = None
            continue
        if char in {'"', "'"}:
            quote = char
            continue
        if char == '{':
            curly_depth += 1
        elif char == '}':
            curly_depth -= 1
        elif char == '[':
            square_depth += 1
        elif char == ']':
            square_depth -= 1
        elif char == separator and curly_depth == 0 and square_depth == 0:
            return index
    return -1


def normalize_recipe_script_expression(raw: Optional[str]) -> Optional[str]:
    """Normalize each CraftTweaker alternative independently (including energy NBT)."""
    if raw is None:
        return None
    branches = split_recipe_expression(raw)
    normalized = []
    for branch in branches:
        span = _expression_item_span(branch)
        if span is None:
            normalized.append(branch); continue
        start, end = span
        item = branch[start:end]
        replacement = normalize_recipe_script_item(item, preserve_other_tags=True) or item
        normalized.append(branch[:start] + replacement + branch[end:])
    return ' | '.join(normalized)


def _expression_item_span(branch: str) -> Optional[tuple[int, int]]:
    """Return the leading item token and complete ``withTag`` call span."""
    start = branch.find('<')
    if start < 0:
        return None
    close_item = branch.find('>', start + 1)
    if close_item < 0:
        return None
    end = close_item + 1
    suffix = branch[end:]
    match = re.match(r'\s*\.withTag\(', suffix)
    if not match:
        return start, end
    open_index = end + match.end() - 1
    depth = 0
    quote: Optional[str] = None
    escaped = False
    for index in range(open_index, len(branch)):
        char = branch[index]
        if escaped:
            escaped = False
            continue
        if char == '\\':
            escaped = True
            continue
        if quote:
            if char == quote:
                quote = None
            continue
        if char in {'"', "'"}:
            quote = char
            continue
        if char == '(':
            depth += 1
        elif char == ')':
            depth -= 1
            if depth == 0:
                return start, index + 1
    return None


def split_recipe_expression(raw: str) -> list[str]:
    """Split top-level CraftTweaker alternatives without touching nested NBT.

    The separator is only meaningful outside parentheses/brackets/braces and
    quoted strings.  Keeping this scanner in one place prevents the renderer
    and the ingredient index from disagreeing about expressions such as
    ``<a:x>.withTag({label:"a|b"}) | <b:y>``.
    """
    branches: list[str] = []
    current: list[str] = []
    depth = 0
    angle = 0
    quote: Optional[str] = None
    escaped = False
    for char in raw.strip():
        if escaped:
            current.append(char)
            escaped = False
            continue
        if char == '\\':
            current.append(char)
            escaped = True
            continue
        if quote:
            current.append(char)
            if char == quote:
                quote = None
            continue
        if char in {'"', "'"}:
            quote = char
            current.append(char)
            continue
        if char == '<':
            angle += 1
        elif char == '>':
            angle -= 1
        elif char in '({[':
            depth += 1
        elif char in ')}]':
            depth -= 1
        if char == '|' and depth == 0 and angle == 0:
            branch = ''.join(current).strip()
            if branch:
                branches.append(branch)
            current = []
            continue
        current.append(char)
    branch = ''.join(current).strip()
    if branch:
        branches.append(branch)
    return branches


def _remove_mutable_energy_fields(nbt_raw: str) -> str:
    trimmed = nbt_raw.strip()
    if not (trimmed.startswith('{') and trimmed.endswith('}')):
        return ''
    safe = []
    for field in _split_top_level_fields(nbt_raw):
        separator = _find_top_level_separator(field, ':')
        if separator < 0:
            continue
        key = field[:separator].strip().strip('"\'').lower()
        if key not in MUTABLE_ENERGY_KEYS:
            safe.append(field.strip())
    return '{' + ','.join(safe) + '}' if safe else ''


def has_mutable_energy_nbt(raw: Optional[str]) -> bool:
    if not raw:
        return False
    match = ITEM_RAW_PATTERN.fullmatch(raw.strip())
    return bool(match and match.group(3) and _has_mutable_energy_key(match.group(3)))
