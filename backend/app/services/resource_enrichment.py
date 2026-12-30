"""Merge evidence into a resource profile, without pretending unknown facts are known."""
from __future__ import annotations

from collections import Counter
from app.services.resource_visual_similarity import palette_distribution, visual_features, semantic_coordinates

FIELDS=('category','roles','material','form','colors','display_palette','rarity','purpose','research','research_reference','recipe_description','appearance','accessibility')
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


_GENERIC_PURPOSES={None,'','Вспомогательный технический компонент.','Компонент технической сети.',
                   'Предмет с обозначением блока; конкретная функция не установлена.',
                   'Материал или компонент для крафта.','Технический компонент для механизмов.',
                   'Вспомогательный предмет.','Компонент улучшения предмета или механизма.'}

def recipe_purpose_evidence(base:dict, *, output_names:list[str], produced:bool) -> dict:
    """Use a positive site recipe observation if public documentation is missing.

    This is not a statement of the item's general gameplay function or proof
    that the recipe is executable on the real server. Never overwrite research
    or a specific inferred purpose, and never turn a missing recipe into a fact.
    """
    if base.get('research') or base.get('purpose') not in _GENERIC_PURPOSES:return base
    names=[]
    for value in output_names:
        name=' '.join(value.split()).strip('«»')[:120] if isinstance(value,str) else ''
        if name and name not in names:names.append(name)
        if len(names)>=2:break
    if names:
        destination=' и '.join(f'«{name}»' for name in names)
        purpose=f'Подходит для изготовления {destination} по рецептам сайта.'
    elif produced:purpose='Имеет рецепт получения в каталоге сайта; другое назначение не установлено.'
    else:return base
    return {**base,'purpose':purpose,'provenance':{**base['provenance'],'purpose':'indexed_recipe_graph'}}


def icon_evidence(base:dict, appearance:dict|None) -> dict:
    result={**base,'appearance':appearance,'provenance':dict(base['provenance'])}
    if not appearance: return result
    result['provenance']['appearance']=appearance.get('source','icon_pixels')
    model=appearance.get('source')=='nei3d_exact'
    if model:
        import sys
        shape=appearance.get('geometry_type','unknown')
        tags={sys.intern('geometry:'+shape)} if shape!='unknown' else set()
        for face,hues in appearance.get('face_hues',{}).items():
            tags.update(sys.intern(f'face_{face}:{hue}') for hue,share in hues.items() if share>0)
        if appearance.get('translucent_share',0)>.05:tags.add('appearance:translucent')
        result['tags']=sorted(set(base['tags'])|tags)
        result['provenance']['geometry']='sampled verified NEI model; not world placement'
    # Measured dominant icon colors are more reliable than an arbitrary name.
    # Preserve the lexical descriptors as evidence, not as measured colors.
    hues,_=palette_distribution(appearance)
    colors=[hue for hue,share in sorted(hues.items(),key=lambda pair:(-pair[1],pair[0])) if share>=.05]
    # Search all observed display art by hue and shade, exact or approximate.
    # Those measured shares are visual facts, not claims about the material.
    features=visual_features(appearance)
    result['tags']=sorted(set(result['tags'])|{tag for tag,share in features.items() if share>0})
    if colors:
        result['provenance']['display_colors']='sampled model texture colors' if model else 'observed displayed 2D icon pixel shares; not physical item material'
        if appearance.get('source') in {'nei_icon_exact','nei3d_exact'}:
            result['colors']=colors
            tags={tag for tag in result['tags'] if not tag.startswith('color:')}
            tags.update(f'color:{c}' for c in colors)
            result['tags']=sorted(tags)
            result['provenance']['colors']='sampled exact model palette; not physical material' if model else 'exact 2D icon palette; not physical material'
    if appearance.get('source')=='nei_icon_exact' and appearance.get('silhouette') in {'wide','tall','balanced'}:
        result['tags']=sorted(set(result['tags'])|{f"silhouette:{appearance['silhouette']}"})
    return result


def field_coverage(values) -> dict[str,int]:
    counts=Counter({field:0 for field in FIELDS})
    for value in values:
        for field in FIELDS:
            data=value.get(field)
            if field=='accessibility': data=(data or {}).get('tier') not in (None,'unknown')
            elif field=='appearance': data=(data or {}).get('source') in {'nei_icon_exact','nei3d_exact'} and bool((data or {}).get('palette'))
            elif field=='display_palette': data=bool((value.get('appearance') or {}).get('palette'))
            elif field=='research_reference': data=(value.get('research') or {}).get('scope')=='upstream_reference'
            elif field=='recipe_description': data=(value.get('provenance') or {}).get('purpose')=='indexed_recipe_graph'
            if data: counts[field]+=1
    return dict(counts)


def has_semantic_overlap(a,b):
    """Color, rarity, and shared mod alone cannot recommend a recipe resource."""
    shared=set(a)&set(b)
    return any(t not in _GENERIC and t.startswith(('role:','material:','form:','custom:','function:','subtype:')) for t in shared)


def coordinates(tags, weight, appearance=None):
    return semantic_coordinates(tags,weight,appearance)
