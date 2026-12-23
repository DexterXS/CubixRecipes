"""NEI output lookup over the current observed game catalogue.

Return evidence separately from managed scripts. No publication or editing of
observations. Output existence is not proof of an identical ingredient matrix.
"""
from app.services.recipe_item_rules import ITEM_RAW_PATTERN
from app.storage.server_recipe_snapshots import ServerRecipeSnapshotStore,SnapshotStorageError


def _identity(raw):
    if not isinstance(raw,str) or len(raw)>8192:return None
    raw=raw.strip()
    if not raw.startswith('<'):raw=f'<{raw}>'
    match=ITEM_RAW_PATTERN.fullmatch(raw)
    if not match or match[1].startswith('ore:') or match[2] in ('*','32767') or match[3]:
        return None
    try:
        meta=int(match[2] or 0);count=int(match[4]) if match[4] else None
    except (ValueError,OverflowError):
        return None
    if not 0<=meta<=2_147_483_647 or (count is not None and not 1<=count<=1_000_000_000):return None
    return match[1],meta,count


def lookup_server_output(context,raw):
    key=_identity(raw)
    if key is None:return {'server_total':None,'server_matches':[]}
    try:
        evidence=ServerRecipeSnapshotStore(context.admin_data_dir).output_candidates(*key,limit=30)
        known=bool(evidence['sources']) and not evidence.get('reason')
        return {'server_total':evidence['total'] if known else None,'server_matches':evidence['items'] if known else []}
    except (SnapshotStorageError, ValueError):
        # The existing cloud lookup must remain usable when the snapshot is unavailable.
        return {'server_total':None,'server_matches':[]}


def lookup_server_output_counts(context,raws):
    identities={raw:_identity(raw) for raw in raws}
    try:
        counts=ServerRecipeSnapshotStore(context.admin_data_dir).output_counts(key for key in identities.values() if key is not None)
        return {raw:counts.get(key) for raw,key in identities.items()}
    except (SnapshotStorageError,ValueError):
        return {raw:None for raw in identities}
