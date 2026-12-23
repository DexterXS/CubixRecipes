"""Per-server, revision-keyed snapshot of derived recipe prices."""
from __future__ import annotations

import hashlib
import threading
from collections import OrderedDict
from app.services.derived_recipe_prices import DerivedRecipePrices
from app.services.item_price_store import ItemPriceStore
from app.services.manual_item_prices import ManualItemPriceStore, merge_effective_item_prices

_cache = OrderedDict()
_lock = threading.RLock()


def price_snapshots(context):
    imported=ItemPriceStore(context.admin_data_dir).read()
    manual=ManualItemPriceStore(context.admin_data_dir).read()
    return imported,manual,merge_effective_item_prices(imported,manual)


def derived_prices_for_context(context, snapshots=None):
    imported,manual,effective=snapshots or price_snapshots(context)
    recipes=context.storage.list_recipes()
    entries=context.item_catalog_service.entries
    digest=hashlib.sha256()
    for recipe in recipes:
        digest.update(recipe.recipe_uid.encode())
        # Stable UIDs describe positions, not content. Same file/position may
        # be edited, so hash the actual output, amount, and cell expressions.
        digest.update(repr((recipe.recipe_type,recipe.output.raw,recipe.output.quantity,
                            tuple(tuple(c.raw for c in row) for row in recipe.matrix))).encode())
    recipe_revision=digest.hexdigest()
    catalogue_revision=getattr(context.item_catalog_service,'last_cache_fingerprint',None) or id(entries)
    key=(str(context.admin_data_dir),recipe_revision,imported['revision'],manual['revision'],catalogue_revision)
    with _lock:
        if key in _cache:
            _cache.move_to_end(key)
            return _cache[key]
        computed=DerivedRecipePrices(recipes,entries,effective).calculate()
        result={**computed,'server_id':context.server_id,'recipe_revision':recipe_revision,
                'revision':imported['revision'],'manual_revision':manual['revision'],
                'currency':'куб','coverage':'Indexed recipes only. Cheapest fully priced route preferred; X is an unresolved ingredient or cycle.'}
        _cache[key]=result
        while len(_cache)>8:
            _cache.popitem(last=False)
        return result
