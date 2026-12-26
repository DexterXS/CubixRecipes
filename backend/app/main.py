import os

from app.api.routes import create_app
from app.api.cubixcraft_variants import router as cubixcraft_variants_router
from app.api.item_intelligence import router as item_intelligence_router
from app.api.item_intelligence_bootstrap import router as item_intelligence_bootstrap_router
from app.api.item_intelligence_enrichment import router as item_intelligence_enrichment_router
from app.api.item_intelligence_lazy import router as item_intelligence_lazy_router
from app.api.item_intelligence_prices import router as item_intelligence_prices_router
from app.api.item_prices import router as item_prices_router
from app.api.manual_item_prices import router as manual_item_prices_router
from app.api.derived_item_prices import router as derived_item_prices_router
from app.api.recipe_save_presets import router as recipe_save_presets_router
from app.api.bestiary_drafts import router as bestiary_drafts_router
from app.api.resource_catalog import router as resource_catalog_router
from app.api.server_recipes import router as server_recipes_router
from app.api.version import router as version_router
from app.api.command_reference import router as command_reference_router

from app.api.staff import router as staff_router

app = create_app(config_path=os.environ.get('CUBIXRECIPES_CONFIG'))
app.include_router(cubixcraft_variants_router)
app.include_router(item_intelligence_router)
app.include_router(item_intelligence_bootstrap_router)
app.include_router(item_intelligence_enrichment_router)
app.include_router(item_intelligence_lazy_router)
app.include_router(item_intelligence_prices_router)
app.include_router(item_prices_router)
app.include_router(manual_item_prices_router)
app.include_router(derived_item_prices_router)
app.include_router(recipe_save_presets_router)
app.include_router(bestiary_drafts_router)
app.include_router(resource_catalog_router)
app.include_router(server_recipes_router)
app.include_router(version_router)
app.include_router(command_reference_router)

app.include_router(staff_router)
