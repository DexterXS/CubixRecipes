"""Visual palette distributions from observed display art.

No item material or physical color is inferred. Shares are normalized against
visible sprite pixels by the image analyzer; an omitted remainder contributes
no evidence instead of being assigned to a named color.
"""
from collections import defaultdict
from math import isfinite,sqrt

VISUAL_METHOD='Observed hue/shade overlap; for exact model pairs also geometry and corresponding directional colors. No semantic/material equivalence implied.'


def palette_distribution(appearance):
    hues,shades=defaultdict(float),defaultdict(float)
    for row in (appearance or {}).get('palette',[]):
        if not isinstance(row,dict):continue
        hue,shade,share=row.get('color'),row.get('shade'),row.get('share')
        if not isinstance(share,(int,float)) or not isfinite(share) or not 0<share<=1:continue
        if isinstance(hue,str) and hue not in ('other','unknown',''):
            hues[hue]+=share
            if isinstance(shade,str) and shade not in ('other','unknown',''):
                shades[shade]+=share
    # Rounded bins may sum slightly over 1; retain proportions but never
    # give an overlap above 100%. Omitted residual is not normalized away.
    for axis in (hues,shades):
        total=sum(axis.values())
        if total>1:
            for k in axis:axis[k]/=total
    return dict(hues),dict(shades)


def visual_features(appearance):
    hues,shades=palette_distribution(appearance)
    return {**{f'display_color:{key}':round(share,4) for key,share in hues.items()},
            **{f'display_shade:{key}':round(share,4) for key,share in shades.items()}}


def palette_signature(appearance):
    base=tuple(sorted(visual_features(appearance).items()))
    if not base:return base
    a=appearance or {}
    return base+((('geometry',a.get('geometry_type')),tuple((k,tuple(sorted(v.items()))) for k,v in sorted(a.get('face_hues',{}).items()))) if a.get('source')=='nei3d_exact' else ())


def visual_similarity(a,b):
    ah,ash=palette_distribution(a);bh,bsh=palette_distribution(b)
    if not ah or not bh:return 0.0,[]
    hue=sum(min(ah[k],bh[k]) for k in ah.keys() & bh.keys())
    shade=sum(min(ash[k],bsh[k]) for k in ash.keys() & bsh.keys())
    # Both shade and hue matter; if only one image has old hue-only data,
    # fall back to hue so comparison is not artificially penalized.
    score=.65*hue+.35*shade if ash and bsh else hue
    if a.get('source')==b.get('source')=='nei3d_exact':
        af,bf=a.get('face_hues',{}),b.get('face_hues',{})
        common=af.keys() & bf.keys()
        if common:
            overlap=sum(sum(min(af[f][h],bf[f][h]) for h in af[f].keys() & bf[f].keys()) for f in common)/len(common)
            score=.75*score+.25*overlap
        if a.get('geometry_type')!=b.get('geometry_type'):score*=.85
    shared=[f'display_color:{key}' for key in sorted(ah.keys() & bh.keys(),key=lambda k:(-min(ah[k],bh[k]),k))]
    shared += [f'display_shade:{key}' for key in sorted(ash.keys() & bsh.keys(),key=lambda k:(-min(ash[k],bsh[k]),k))]
    return round(min(1.0,score),6),shared


def semantic_coordinates(tags,weight,appearance=None):
    visual=visual_features(appearance)
    return {tag:round(sqrt(weight(tag)*visual.get(tag,1.0)),6) for tag in tags}


def cosine(a,b):
    shared=a.keys() & b.keys()
    if not shared:return 0.0,[]
    norm=sqrt(sum(v*v for v in a.values())*sum(v*v for v in b.values()))
    if not norm:return 0.0,[]
    score=sum(a[t]*b[t] for t in shared)/norm
    return round(min(1.0,score),6),sorted(shared,key=lambda k:(-a[k]*b[k],k))
