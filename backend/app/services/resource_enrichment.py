"""Merge evidence into a resource profile, without pretending unknown facts are known."""
from __future__ import annotations

from collections import Counter
from math import sqrt

FIELDS=('category','roles','material','form','colors','rarity','purpose','appearance','accessibility')
_GENERIC={'role:recipe_ingredient','role:recipe_output','role:crafting_material'}


def recipe_evidence(base:dict, *, produced:bool, used:bool) -> dict:
    """Only a positive indexed edge is evidence. Missing edge is not uncraftability."""
    tags=set(base['tags']); roles=set(base['roles']); provenance=dict(base['provenance'])
    if produced:
        roles.add('recipe_output'); tags.add('role:recipe_output')
    if used:
        roles.add('recipe_ingredient'); tags.add('role:recipe_ingredient')
    if produced or used:
        provenance['recipe_roles']='indexed site recipe edges; not whole game coverage'
    tier=('craftable_and_ingredient' if used else 'craftable') if produced else ('ingredient' if used else 'unknown')
    return {**base,'roles':sorted(roles),'tags':sorted(tags),'provenance':provenance,
            'accessibility':{'tier':tier,'source':'indexed_recipe_graph'}}


def icon_evidence(base:dict, appearance:dict|None) -> dict:
    result={**base,'appearance':appearance,'provenance':dict(base['provenance'])}
    if not appearance: return result
    result['provenance']['appearance']=appearance.get('source','icon_pixels')
    # Measured dominant icon colors are more reliable than an arbitrary name.
    # Preserve the lexical descriptors as evidence, not as measured colors.
    palette=appearance.get('palette') or []
    colors=[p['color'] for p in palette if p.get('color') and p.get('share',0)>=.10]
    if colors and appearance.get('source')=='nei_icon_fallback':
        result['tags']=sorted(set(base['tags'])|{f'display_color:{c}' for c in colors})
        result['provenance']['display_colors']='approximate display icon; not verified variant colors'
    if colors and appearance.get('source')=='nei_icon_exact':
        result['colors']=colors
        tags={tag for tag in base['tags'] if not tag.startswith('color:')}
        tags.update(f'color:{c}' for c in colors)
        result['tags']=sorted(tags)
        result['provenance']['colors']=f"observed 2D icon palette ({appearance.get('source','icon_pixels')}); not physical material"
    if appearance.get('source')=='nei_icon_exact' and appearance.get('silhouette') in {'wide','tall','balanced'}:
        result['tags']=sorted(set(result['tags'])|{f"silhouette:{appearance['silhouette']}"})
    return result


def field_coverage(values) -> dict[str,int]:
    counts=Counter({field:0 for field in FIELDS})
    for value in values:
        for field in FIELDS:
            data=value.get(field)
            if field=='accessibility': data=(data or {}).get('tier') not in (None,'unknown')
            elif field=='appearance': data=(data or {}).get('source')=='nei_icon_exact'
            if data: counts[field]+=1
    return dict(counts)


def has_semantic_overlap(a,b):
    """Color, rarity, and shared mod alone cannot recommend a recipe resource."""
    shared=set(a)&set(b)
    return any(t not in _GENERIC and t.startswith(('role:','material:','form:','custom:','function:','subtype:')) for t in shared)


def coordinates(tags, weight):
    return {tag:round(sqrt(weight(tag)),6) for tag in tags}
