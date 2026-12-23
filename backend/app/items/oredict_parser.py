from __future__ import annotations

import re
from pathlib import Path


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------

def build_oredict_indexes(
    path: Path,
) -> tuple[dict[str, list[str]], dict[str, list[str]]]:
    """Return (groups_index, reverse_index) in one pass."""
    return _parse(path)


# ---------------------------------------------------------------------------
# Internal parsing
# ---------------------------------------------------------------------------

_HEADER_RE = re.compile(r'^Ore entries for <ore:(\w+)> :')
_ITEM_RE = re.compile(r'^\s+<([^>]+)>')


def _parse(path: Path) -> tuple[dict[str, list[str]], dict[str, list[str]]]:
    if not path.is_file():
        return {}, {}

    groups: dict[str, list[str]] = {}
    reverse: dict[str, list[str]] = {}
    current_group: str | None = None

    for raw_line in _read_lines(path):
        header_match = _HEADER_RE.match(raw_line)
        if header_match:
            current_group = header_match.group(1)
            if current_group not in groups:
                groups[current_group] = []
            continue

        item_match = _ITEM_RE.match(raw_line)
        if item_match and current_group:
            item_spec = item_match.group(1)  # e.g. "minecraft:log:*" or "TConstruct:materials:9"
            item_raw = _normalise_item_raw(item_spec)
            item_key = _item_key(item_spec)   # lowercase "modid:itemname" (no meta)

            # Forward index
            if item_raw not in groups[current_group]:
                groups[current_group].append(item_raw)

            # Reverse index
            if item_key not in reverse:
                reverse[item_key] = []
            if current_group not in reverse[item_key]:
                reverse[item_key].append(current_group)

    return groups, reverse


def _read_lines(path: Path) -> list[str]:
    for encoding in ('utf-8', 'utf-8-sig', 'cp1251'):
        try:
            return path.read_text(encoding=encoding, errors='strict').splitlines()
        except (UnicodeDecodeError, LookupError):
            continue
    return path.read_text(encoding='utf-8', errors='replace').splitlines()


def _normalise_item_raw(item_spec: str) -> str:
    """Convert ``TConstruct:materials:9`` → ``<tconstruct:materials:9>``
    (lowercase, no wildcard normalisation — keep ``*`` as-is)."""
    return f'<{item_spec.lower()}>'


def _item_key(item_spec: str) -> str:
    """Extract ``modid:itemname`` (lowercase, drop meta / wildcard)."""
    parts = item_spec.lower().split(':')
    if len(parts) >= 2:
        return f'{parts[0]}:{parts[1]}'
    return item_spec.lower()


def _canonical_tag(value: str | None) -> str | None:
    if not value:
        return None
    tokens = re.findall(r'"(?:\\.|[^"\\])*"|\'(?:\\.|[^\'\\])*\'|[^\s]', value)
    return ''.join(t for i,t in enumerate(tokens) if not (t==',' and i+1<len(tokens) and tokens[i+1] in (']','}')))


class OreDictVariantIndex:
    """Parse observed exact and wildcard registrations for catalogue metadata.

    A bare reference applies to its metadata (or all meta if wildcard), while
    a reference that explicitly includes NBT only matches that tag. This
    deliberately avoids attaching other variants' ore groups to the item.
    Legacy base-name lookup endpoints retain their previous API.
    """
    def __init__(self,path:Path):
        from collections import defaultdict
        from app.services.recipe_item_rules import ITEM_RAW_PATTERN

        self.members = defaultdict(set)
        self.folded = defaultdict(set)
        group=None
        if not path.is_file():
            return
        for line in _read_lines(path):
            header=_HEADER_RE.match(line)
            if header:
                group=header.group(1)
                continue
            if not group:
                continue
            match=ITEM_RAW_PATTERN.fullmatch(line.strip())
            if not match:
                continue
            registry,meta,tag,_=match.groups()
            try:
                if meta in ('*','32767'):
                    meta_value=None
                else:
                    meta_value=int(meta or 0)
            except ValueError:
                continue
            self.members[registry].add((meta_value,_canonical_tag(tag),group))
            self.folded[registry.casefold()].add(registry)

    def groups(self,registry:str,meta:int,nbt_raw:str|None=None) -> list[str]:
        if registry not in self.members:
            matches=self.folded.get(registry.casefold(),())
            if len(matches)!=1:
                return []
            registry=next(iter(matches))
        nbt=_canonical_tag(nbt_raw)
        return sorted({group for registered_meta,registered_nbt,group in self.members[registry]
                       if (registered_meta is None or registered_meta==meta)
                       and (registered_nbt is None or registered_nbt==nbt)})
