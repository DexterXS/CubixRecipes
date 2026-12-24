from typing import Annotated, Literal
from pydantic import BaseModel, ConfigDict, Field

class Args(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)

class Empty(Args):
    pass

class Page(Args):
    offset: int = Field(default=0, ge=0)
    limit: int = Field(default=30, ge=1, le=100)

class SearchItems(Page):
    q: str = Field(default='', max_length=160)
    mod: str = Field(default='', max_length=100)

class FindUncataloguedCrafts(SearchItems):
    stage: int | None = Field(default=None,ge=0,le=7,description="Output progression stage; absence of indexed recipe is not proof of no native recipe.")

class Item(Args):
    raw: str = Field(min_length=1, max_length=8192)

class RecipeSearch(Page):
    raw: str = Field(min_length=1, max_length=8192)

class RecipeList(Page):
    stage: int | None = Field(default=None,ge=0,le=7,description='Output progression stage 1–7; 0 unknown; omitted all.')
    q: str = Field(default='', max_length=160)
    station: Literal['all','inventory','crafting','hypercube','avaritia','cubixcraft'] = 'all'
    mod: str = Field(default='', max_length=100)

class RecipeID(Args):
    id: str = Field(min_length=1, max_length=200)

class RecipeSpec(Args):
    recipe_type: Literal['ct_shaped','ct_shapeless','hypercube','avaritia_extreme_shaped','cubixcraft_shaped']
    output_raw: str = Field(min_length=1, max_length=8192)
    output_amount: int = Field(default=1, ge=1, le=1_000_000_000)
    matrix: list[list[str | None]] = Field(min_length=1, max_length=18, description='Hypercube: 18x3 rows, ordered front/back/left/right/top/bottom. Avaritia/CubixCraft: 9x9. Vanilla: 2x2 or 3x3; null empty. Counts in item expressions only on HyperCube/CubixCraft.')
    cube_parameter: int = Field(default=0, ge=0, le=32767)
    cube_rotatable: bool = False
    recipe_group: str = Field(default='common', min_length=1, max_length=64)
    preferred: bool = False
    binding_mode: Literal['soft','strict'] = 'soft'

class RecipeDesignRules(Args):
    station: Literal['inventory','crafting','hypercube','avaritia','cubixcraft'] | None = None
    raw: str | None = Field(default=None,min_length=1,max_length=8192)
    output_kind: str | None = Field(default=None,min_length=1,max_length=80)
    stage: int | None = Field(default=None,ge=1,le=7)

class FunctionalOpening(Args):
    face: Literal['front','back','left','right','top','bottom']
    row: int = Field(strict=True,ge=0,le=2,description='Zero-based within face; centre is 1.')
    column: int = Field(strict=True,ge=0,le=2,description='Zero-based within face; centre is 1.')
    purpose: Literal['input','output','vent','access','emission']
    reason: str = Field(min_length=8,max_length=300,description='Specific conceptual role of this aperture in the output layout (not verified game IO).')

class RecipeDesignReview(RecipeSpec):
    generation_mode: Literal['generated','preserve'] = Field(default='generated',description='Generated layout policy or exact existing/manual layout review.')
    functional_openings: list[FunctionalOpening] = Field(default_factory=list,max_length=4,description='Generated HyperCube only: explicit purposeful empty face centres or justified side-edge vents.')
    target_stage: int | None = Field(default=None,ge=1,le=7,description='Desired development stage, if specified.')
    existing_draft_id: str | None = Field(default=None,min_length=1,max_length=200,description='Owned previous draft being replaced; exclude only that draft from read-only dependency review.')

class DraftCreate(Args):
    name: str = Field(min_length=1, max_length=255)
    recipe: RecipeSpec
    generation_mode: Literal['generated','preserve'] = Field(default='generated',description='New AI HyperCube drafts require 50–54 occupied cells. preserve is only for exact manual/imported/existing layouts.')
    functional_openings: list[FunctionalOpening] = Field(default_factory=list,max_length=4,description='Generated HyperCube only: exact empty face centres or justified side-edge vents and intended function.')

class DraftUpdate(DraftCreate):
    generation_mode: Literal['generated','preserve'] = Field(default='preserve',description='Ordinary edits preserve layout; explicitly use generated when regenerating a new layout.')
    id: str = Field(min_length=1, max_length=200)
    expected_updated_at: int = Field(ge=0)

class DraftDelete(RecipeID):
    expected_updated_at: int = Field(ge=0)

class DraftAlternativesUpdate(RecipeID):
    expected_updated_at: int = Field(ge=0)
    excluded_ids: list[str] = Field(max_length=100)

class DraftExport(Args):
    ids: list[str] = Field(min_length=1, max_length=30)
    expected_updated_at: dict[str,int] | None = Field(default=None,max_length=30,description='Current draft revisions; required when any selected draft has automatic removal choices.')

class KeyCreate(Args):
    label: str = Field(min_length=1, max_length=100)
    days: int = Field(default=90, ge=1, le=365)

class ResourceSearch(SearchItems):
    stage: int | None = Field(default=None,ge=0,le=7,description='Development stage 1–7, 0 unknown, omitted all.')
    domain: str = Field(default='',max_length=80)
    family: str = Field(default='',max_length=80)
    tag: str = Field(default='', max_length=80)
    tags: list[Annotated[str, Field(min_length=1,max_length=80)]] = Field(default_factory=list,max_length=8,description='All specified tags must match (AND), in addition to the optional single tag.')

class ResourceAnnotation(Item):
    expected_revision: int = Field(strict=True,ge=0)
    progression_stage: int | None = Field(default=None,strict=True,ge=1,le=7,description='Manual progression stage; null restores automatic estimate; omission preserves current stage.')
    category: str | None = Field(default=None,max_length=80)
    material: str | None = Field(default=None,max_length=80)
    form: str | None = Field(default=None,max_length=80)
    color: str | None = Field(default=None,max_length=80)
    rarity: str | None = Field(default=None,max_length=80,description='Only known rarity; do not infer supply scarcity from price.')
    roles: list[Annotated[str,Field(min_length=1,max_length=80)]] | None = Field(default=None,max_length=20)
    tags: list[Annotated[str,Field(min_length=1,max_length=80)]] = Field(default_factory=list,max_length=30)
    purpose: str | None = Field(default=None,max_length=1000)
    local_notes: str | None = Field(default=None,max_length=2000)

class ResourceSimilar(Item):
    limit: int = Field(default=12, ge=1, le=50)
    mode: Literal['semantic','visual'] = Field(default='semantic',description='Visual: compare observed displayed sprite color shares and shades across item categories.')

class ServerRecipeRun(Args):
    run_id: str = Field(min_length=1,max_length=128)

class ServerRecipeBatch(ServerRecipeRun):
    source: str = Field(min_length=1,max_length=128)
    observed_at: str = Field(min_length=1,max_length=64)
    expected_total: int = Field(strict=True,ge=1,le=200000)
    offset: int = Field(strict=True,ge=0,le=200000)
    recipes: list[dict] = Field(min_length=1,max_length=100,description='Raw game recipe summaries, preserved exactly. Do not invent missing fields.')

class ServerRecipeDetailsBatch(ServerRecipeRun):
    recipes: list[dict] = Field(min_length=1,max_length=30,description='Raw full game detail records. A matching summary and detailsAvailable=true are required.')

class ServerRecipeStatus(Args):
    run_id: str | None = Field(default=None,max_length=128)

class ServerRecipeSearch(SearchItems):
    source: str = Field(default='',max_length=128)
    missing_site: bool = Field(default=False,description='Only include outputs with no exact registry/meta/count site match; this does not establish missing recipes.')

class ServerRecipeDetail(ServerRecipeRun):
    id: str = Field(min_length=1,max_length=128)

# Source and filename must never be whitespace-normalized by the MCP schema.
# The shared store enforces the UTF-8 byte limit. The transport's existing
# 512 KiB cap includes the entire JSON-RPC envelope, not just this source.
class BestiaryArgs(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True, str_strip_whitespace=False)

class BestiaryDraftID(BestiaryArgs):
    id: str = Field(pattern=r'^[a-f0-9]{32}$', min_length=32, max_length=32)

class BestiaryDraftCreate(BestiaryArgs):
    filename: str = Field(min_length=4, max_length=180, description='Safe .zs basename; do not include a path.')
    source: str = Field(max_length=2*1024*1024, description='Exact literal UTF-8 ZenScript text, never executed. Full MCP JSON-RPC request limited to 512 KiB.')

class BestiaryDraftUpdate(BestiaryDraftCreate):
    id: str = Field(pattern=r'^[a-f0-9]{32}$', min_length=32, max_length=32)
    revision: int = Field(strict=True, ge=1, description='Exact current draft revision from get_bestiary_draft.')
