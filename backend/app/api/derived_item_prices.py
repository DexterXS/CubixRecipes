from fastapi import APIRouter, HTTPException, Request
from app.services.derived_price_cache import derived_prices_for_context
from app.services.item_price_store import PriceStoreError
from app.api.item_prices import _store as imported_store

router=APIRouter(tags=['item-prices'])

@router.get('/api/item-prices/derived')
def get_derived_prices(request: Request):
    context=getattr(request.state,'server_context',None)
    if context is None:
        raise HTTPException(503,'Server context unavailable')
    try:
        imported_store(request)  # fail closed outside the persistent mount
        return derived_prices_for_context(context)
    except (OSError,ValueError,PriceStoreError):
        raise HTTPException(503,'Price calculation data unavailable')
