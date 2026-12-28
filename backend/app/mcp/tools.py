"""MCP tool registry. There is deliberately no live recipe write or publish tool."""
from __future__ import annotations

from pathlib import Path
from app.auth.permissions import user_has_permission
from app.services.derived_price_cache import derived_prices_for_context, price_snapshots
from app.services.derived_recipe_prices import item_token
from app.services.recipe_service import RecipeService
from app.services.draft_alternatives import alternatives,validate_choices,export_drafts
from app.domain.models import MetaMode
from app.mcp import models
from app.mcp.costs import PriceLookup
from app.services.resource_catalog import ResourceCatalog
from app.services.recipe_design import get_design_rules, review_design, semantic_for, output_kind
from app.services.recipe_generation_policy import review_generation_policy, enforce_generation_policy
from app.services.recipe_dependency_graph import dependency_graph_for, dependency_spec
from app.services.recipe_dependency_policy import review_dependencies, add_dependency_report
from app.services.server_recipe_catalog import ServerRecipeCatalog
from app.storage.server_recipe_snapshots import SnapshotStorageError
from app.mcp.recipes import Catalogue, construct
from app.mcp.bestiary import BESTIARY_TOOL_NAMES, call_bestiary

COVERAGE = 'Only recipes indexed in CubixRecipes scripts; missing recipe is not proof of no native/mod/machine recipe.'
INFO = {
'sync_server_recipe_batch': (models.ServerRecipeBatch,'Admin: append original game summary page to a server snapshot; idempotent and never writes .zs or game.',False),
'finalize_server_recipe_snapshot': (models.ServerRecipeRun,'Admin: atomically mark a complete newer game snapshot current. Retains previous observations and every website script.',False),
'sync_server_recipe_details': (models.ServerRecipeDetailsBatch,'Admin: append original inspected game details matching existing snapshot summaries, never invent composition or edit scripts.',False),
'get_server_recipe_sync_status': (models.ServerRecipeStatus,'Read snapshot progress, registered/current sources and coverage.',True),
'list_server_recipes': (models.ServerRecipeSearch,'Read current observed game recipes, compare output registry/meta/count only to website; not input equivalence.',True),
'get_server_recipe': (models.ServerRecipeDetail,'Read exact historical/current observation by run and game recipe ID, with original detail or null.',True),
'get_context': (models.Empty,'Current server, catalogue size, source coverage and draft-only policy.',True),
'search_resources': (models.ResourceSearch,'Search active resources by development stage (1–7; 0 unknown), lexical/source-verified tags (AND), descriptions, names or mods.',True),
'get_progression_stages': (models.Empty,'Read seven estimated development stages, coverage and confidence counts from the active server catalogue; not verified unlock order.',True),
'get_resource_profile': (models.Item,'Read exact resource variant, source-verified research and provenance, inferred/manual fields, indexed recipes and price status.',True),
'annotate_resource': (models.ResourceAnnotation,'Admin: update exact resource annotations with revision protection. Omitted fields unchanged; null removes override. No game/recipe/price write. Use verified facts, not guessed rarity. progression_stage sets a manual 1–7 assignment or null restores auto.',False),
'find_similar_resources': (models.ResourceSimilar,'Compare sparse weighted semantic tags or displayed icon color/ shade shares using mode visual; not proof of substitution.',True),
'list_mods': (models.Empty,'List available mod namespaces and catalogue entry counts.',True),
'find_uncatalogued_crafts': (models.FindUncataloguedCrafts,'Find items by optional development stage without a matching indexed output; NOT proof of no native/mod recipe.',True),
'search_items': (models.SearchItems,'Search NEI item catalogue by Russian/English name, registry name, OreDict and mod; paginate.',True),
'get_item': (models.Item,'Find exact item registry variants / OreDictionary members. No guessed item IDs.',True),
'list_recipes': (models.RecipeList,'Browse indexed recipes by workbench, output progression stage, mod and search query. Absence does not rule out native mod recipes.',True),
'find_recipes': (models.RecipeSearch,'Find indexed recipes producing the specified item (metadata-aware).',True),
'find_usages': (models.RecipeSearch,'Find indexed recipes using an item. Complex alternative/ore matching may not be indexed.',True),
'get_recipe': (models.RecipeID,'Read exact indexed recipe, grid and recipe type by ID.',True),
'get_price': (models.Item,'Lookup effective minimum price rule, including pending local overrides. No game mutation.',True),
'get_calculated_price': (models.Item,'Estimate minimum crafted value using indexed recipes, alternatives and output quantities; incomplete indicates unknown X.',True),
'list_manual_price_changes': (models.Empty,'List pending local minimum-price proposals for this server. Read-only; no transfer to the game server.',True),
'get_recipe_design_rules': (models.RecipeDesignRules,'Read reusable workbench geometry, semantic ingredient placement and tier economy rules before generating recipes. New generated HyperCube: default 54/54, minimum 50/54; prefer cubic outputs, document purposeful openings; never create a confirmed direct/indirect dependency cycle; use approximate observed visible-plane color palettes when available, never infer hidden faces.',True),
'review_recipe_design': (models.RecipeDesignReview,'Review validated recipe geometry, resource roles, symmetry, adjacency and economic tier bounds; includes generation density, station suitability, opening diagnostics, direct/indirect dependency paths, and advisory visible-face color overlap; advisory only, no saves.',True),
'validate_recipe': (models.RecipeSpec,'Validate item IDs, matrix size and safe syntax; render script and estimate minimum input/output value; nothing saved.',True),
'list_drafts': (models.Page,'List drafts belonging to this account and server.',True),
'get_draft': (models.RecipeID,'Read owned draft and revision (updatedAt).',True),
'create_draft': (models.DraftCreate,'Create a validated draft; generated mode (default) requires 50–54 occupied HyperCube cells and declared openings, and rejects confirmed direct/indirect dependency cycles across available recipes and owned drafts. Use preserve only for exact manual/imported layouts; never changes .zs or game.',False),
'update_draft': (models.DraftUpdate,'Replace an owned draft based on its exact updatedAt. Use generation_mode=generated for regenerated layouts; checks dependency cycles excluding only the replaced owned draft; default preserve for ordinary edits. Never edits active recipe.',False),
'delete_draft': (models.DraftDelete,'Delete only the selected owned draft using its current updatedAt.',False),
'list_bestiary_drafts': (models.Empty,'List only your private Bestiary cloud drafts for the key-bound server, with browser editor links.',True),
'get_bestiary_draft': (models.BestiaryDraftID,'Read exact source and current revision of your owned Bestiary draft.',True),
'create_bestiary_draft': (models.BestiaryDraftCreate,'Save a new private .zs Bestiary cloud draft, not an active game script. Exact source; entire MCP request max 512 KiB.',False),
'update_bestiary_draft': (models.BestiaryDraftUpdate,'Replace only your owned Bestiary draft at its exact revision. Preserve untouched comments and unknown calls; never publish or execute. Entire MCP request max 512 KiB.',False),
'get_draft_alternatives': (models.RecipeID,'Read exact-output existing recipe alternatives and saved keep/remove choices of an owned draft; unsupported sources and incomplete coverage are explicit.',True),
'update_draft_alternatives': (models.DraftAlternativesUpdate,'Persist only explicitly excluded removal IDs for an owned draft at its current revision. IDs must come from get_draft_alternatives. Does not publish or edit game scripts.',False),
'export_drafts': (models.DraftExport,'Return .zs text for explicitly selected owned recipe drafts with requested removals once before additions. Supply expected_updated_at revisions when any removals are selected. Does not publish or write files.',True),
}


def scoped_tool_allowed(user,name,args=None):
    """Match opted-in MCP capability to the same selected-server UI rights.
    Legacy keys preserve their established behaviour until root opts in.
    Draft construction remains available through the intentionally shared proposal
    permission; explicit recipe/resource inspection and bulk export stay scoped.
    """
    if not user or user.get('is_root_admin') or user.get('access_mode') in (None,'legacy'):
        return True
    needed=set()
    if name=='export_drafts':
        needed.update({'files:download','tab:recipe'})
    if name in {'list_recipes','find_recipes','find_usages','get_recipe','find_uncatalogued_crafts',
                'sync_server_recipe_batch','finalize_server_recipe_snapshot','sync_server_recipe_details',
                'get_server_recipe_sync_status','list_server_recipes','get_server_recipe',
                'review_recipe_design'}:
        needed.add('tab:editor')
    if name in {'get_recipe_design_rules','review_recipe_design','search_resources','get_progression_stages',
                'get_resource_profile','find_similar_resources','annotate_resource'}:
        needed.add('tab:itemdb')
    if name in {'list_recipes','find_uncatalogued_crafts'} and args is not None and getattr(args,'stage',None) is not None:
        needed.add('tab:itemdb')
    if name in BESTIARY_TOOL_NAMES:
        needed.add('tab:bestiary')
        if not INFO[name][2]:needed.add('bestiary:edit')
    if name in {'sync_server_recipe_batch','finalize_server_recipe_snapshot','sync_server_recipe_details'}:
        needed.add('recipes:edit')
    if name=='annotate_resource':needed.add('resources:edit')
    if name=='list_manual_price_changes':needed.add('prices:manage')
    return all(user_has_permission(user,p) for p in needed)


def descriptors(user=None):
    return [{'name': name, 'description': desc, 'inputSchema': model.model_json_schema(),
             'annotations':{'readOnlyHint': ro,'destructiveHint':name=='delete_draft',
                            'idempotentHint':ro or name in {'sync_server_recipe_batch','finalize_server_recipe_snapshot','sync_server_recipe_details'},'openWorldHint':False}}
            for name,(model,desc,ro) in INFO.items() if scoped_tool_allowed(user,name)]


class RecipeTools:
    def __init__(self, context, user, serialize, station):
        self.ctx = context
        self.user = user
        self.serialize = serialize
        self.station = station
        self._catalogue = None
        self._prices = None
        self._snapshots = None

    @property
    def catalogue(self):
        if self._catalogue is None:
            self._catalogue = Catalogue(self.ctx.item_catalog_service.entries)
        return self._catalogue

    @property
    def prices(self):
        if self._prices is None:
            self._snapshots=price_snapshots(self.ctx)
            self._prices = PriceLookup(self._snapshots[2])
        return self._prices

    def summary(self, recipe):
        entries = self.catalogue.by_key.get(recipe.output.canonical_key, [])
        entry = next((e for e in entries if e.meta == (recipe.output.meta_value or 0)), None)
        return {'id':recipe.recipe_uid,'output_raw':recipe.output.raw,'output_amount':recipe.output.quantity,
                'name':entry.display_ru or entry.display_en if entry else recipe.output.raw,
                'recipe_type':recipe.recipe_type,'station':self.station(recipe),'grid_w':recipe.grid_w,'grid_h':recipe.grid_h}

    def safe_serialized(self, recipe):
        result = self.serialize(recipe)
        if result['source']['path']:
            result['source']['path'] = Path(result['source']['path']).name
        return result

    @staticmethod
    def page(items,args, key='items'):
        return {'total':len(items),'offset':args.offset,key:items[args.offset:args.offset+args.limit]}

    def owned_drafts(self):
        return self.ctx.recipe_draft_store.list_for_user(self.user['email'],False,strict=True)

    def draft(self,id):
        found = next((r for r in self.owned_drafts() if r['id']==id),None)
        if found is None:
            raise KeyError('Owned draft not found')
        return found

    def catalogue_scope(self):
        path=getattr(self.ctx.item_catalog_service,'csv_path',None)
        if path is None: return 'server-catalogue'
        return 'server-catalogue' if Path(path).resolve().is_relative_to(Path(self.ctx.admin_data_dir).resolve()) else 'bundled-fallback'

    def validate(self,spec):
        if self.catalogue_scope()=='bundled-fallback' and self.ctx.server_id!='hitech':
            raise ValueError('Upload this server’s own item catalogue before creating recipes; the shared fallback is not authoritative')
        recipe, script = construct(self.ctx,spec,self.catalogue)
        duplicate_candidates = self.ctx.storage.search_by_output(recipe.output.raw)
        existing = [self.summary(r) for r in duplicate_candidates
                    if r.output.base_key == recipe.output.base_key and
                    (r.output.meta_value or 0)==(recipe.output.meta_value or 0)]
        lookup=self.prices
        derived=derived_prices_for_context(self.ctx,self._snapshots)
        cost=lookup.recipe_cost(recipe,{v['raw']:v for v in derived['prices']})
        return recipe,script,{'valid':True,'recipe':self.safe_serialized(recipe),'script':script,
                               'cost':cost,'existing_indexed_recipes':existing[:30],
                               'existing_count':len(existing),'coverage':COVERAGE}

    def call(self,name,raw):
        if name not in INFO:
            raise ValueError('Unknown tool')
        model,_,readonly = INFO[name]
        args = model.model_validate(raw)
        if not user_has_permission(self.user, 'templates:create'):
            raise PermissionError('Current role does not allow recipe draft access')
        if not scoped_tool_allowed(self.user,name,args):
            raise PermissionError('Tool access denied by selected server permission policy')
        if name in BESTIARY_TOOL_NAMES:
            if not user_has_permission(self.user,'tab:bestiary') or (not readonly and not user_has_permission(self.user,'bestiary:edit')):raise PermissionError('Bestiary access denied')
            return call_bestiary(self.ctx,self.user['id'],name,args)
        if name in {'search_resources','get_progression_stages','get_resource_profile','find_similar_resources','annotate_resource'} and not user_has_permission(self.user,'tab:itemdb'):raise PermissionError('Item database access denied')
        if name in {'sync_server_recipe_batch','finalize_server_recipe_snapshot','sync_server_recipe_details',
                    'get_server_recipe_sync_status','list_server_recipes','get_server_recipe'}:
            server=ServerRecipeCatalog(self.ctx)
            if not readonly and not user_has_permission(self.user, 'recipes:edit'):
                raise PermissionError('Snapshot imports require recipe administrator access')
            if name=='sync_server_recipe_batch':
                return server.store.append_batch(args.run_id,args.source,args.observed_at,args.expected_total,args.offset,args.recipes)
            if name=='finalize_server_recipe_snapshot':
                return server.store.finalize(args.run_id)
            if name=='sync_server_recipe_details':
                return server.store.append_details(args.run_id,args.recipes)
            if name=='get_server_recipe_sync_status':
                return server.status(args.run_id)
            if name=='list_server_recipes':
                return server.search(args.q,args.mod,args.source,args.missing_site,args.offset,args.limit)
            if name=='get_server_recipe':
                return server.detail(args.run_id,args.id)
        if name=='search_resources':
            return ResourceCatalog(self.ctx).search(args.q,args.mod,args.tag,args.offset,args.limit,args.tags,args.domain,args.family,args.stage)
        if name=='get_progression_stages':
            return ResourceCatalog(self.ctx).progression_summary()
        if name=='get_resource_profile':
            return ResourceCatalog(self.ctx).profile(args.raw)
        if name=='annotate_resource':
            if not user_has_permission(self.user, 'resources:edit'):
                raise PermissionError('Resource annotations require recipe administrator access')
            return ResourceCatalog(self.ctx).annotate(args.model_dump(exclude_unset=True))
        if name=='find_similar_resources':
            return ResourceCatalog(self.ctx).similar(args.raw,args.limit,args.mode)
        if name=='get_context':
            try:
                observed={'sources':ServerRecipeCatalog(self.ctx).status()['sources']}
            except SnapshotStorageError:
                observed={'sources':[],'unavailable':True}
            return {'server_id':self.ctx.server_id,'server_name':self.ctx.name,'items':len(self.catalogue.entries),
                    'recipes':len(self.ctx.storage.list_recipes()),'policy':'draft_only','server_recipe_sync':observed,'coverage':COVERAGE,'catalogue_scope':self.catalogue_scope(),
                    'price_revision':self.prices.revision,'price_updated_at':self.prices.updated_at,'manual_price_revision':self._snapshots[1]['revision'],
                    'recipe_design_workflow':['get_progression_stages','search_resources','get_resource_profile','find_recipes','get_recipe_design_rules','review_recipe_design','create_draft']}
        if name=='list_mods':
            from collections import Counter
            counts=Counter(e.canonical_key.split(':',1)[0] for e in self.catalogue.entries)
            return {'mods':[{'id':k,'items':v} for k,v in sorted(counts.items())]}
        if name=='find_uncatalogued_crafts':
            outputs={(r.output.canonical_key, r.output.meta_value or 0) for r in self.ctx.storage.list_recipes()}
            wildcard={r.output.canonical_key for r in self.ctx.storage.list_recipes() if r.output.meta_mode==MetaMode.WILDCARD}
            query=args.q.casefold()
            entries=[e for e in self.catalogue.entries if e.canonical_key not in wildcard
                     and (e.canonical_key,e.meta) not in outputs
                     and (not args.mod or e.canonical_key.split(':',1)[0].casefold()==args.mod.casefold())
                     and (not query or query in f'{e.canonical_key} {e.display_ru} {e.display_en}'.casefold())]
            resources=ResourceCatalog(self.ctx) if args.stage is not None else None
            if resources is not None:
                progression=resources.progression['items']
                entries=[e for e in entries if (progression.get(resources.catalogue.resolve(item_token(e.raw or e.to_api()['raw'])),{}).get('stage') or 0)==args.stage]
            items=[e.to_api() for e in entries[args.offset:args.offset+args.limit]]
            if resources is not None:
                for item in items:
                    p=progression.get(resources.catalogue.resolve(item_token(item['raw'])),{})
                    item['progression']={field:p.get(field) for field in ('stage','stage_id','label','stage_band','confidence','reasons','manual','revision','automatic_stage','automatic_confidence','source')}
            return {'total':len(entries),'offset':args.offset,'items':items,'coverage':COVERAGE,'stage':args.stage}
        if name=='search_items':
            return self.catalogue.search(args.q,args.mod,args.offset,args.limit)
        if name=='get_item':
            ref=self.ctx.parser.parse_item_ref(args.raw if args.raw.startswith('<') else '<'+args.raw+'>')
            entries=self.catalogue.ore_groups.get(ref.canonical_name,[]) if ref.modid=='ore' else self.catalogue.by_key.get(ref.canonical_key,[])
            if ref.meta_mode==MetaMode.EXACT:
                entries=[e for e in entries if e.meta==ref.meta_value]
            return {'total':len(entries),'items':[e.to_api() for e in entries[:100]]}
        if name=='list_manual_price_changes':
            if not user_has_permission(self.user, 'prices:manage'):
                raise PermissionError('Manual price proposals require price administration access')
            snapshot=price_snapshots(self.ctx)[1]
            return {'server_id':self.ctx.server_id,'manual_revision':snapshot['revision'],
                    'changes':snapshot['changes'],'transferred':False}
        if name=='get_calculated_price':
            raw=args.raw if args.raw.startswith('<') else '<'+args.raw+'>'
            # Installed rule is always authoritative; never replace it with a lower estimate.
            explicit=self.prices.match(raw)
            if explicit['status']=='exact':
                return {**explicit,'source':'effective minimum price rule','currency':'куб'}
            snapshot=derived_prices_for_context(self.ctx,self._snapshots)
            token=item_token(raw)
            value=next((v for v in snapshot['prices'] if v['raw']==token),None)
            return {'estimated':value,'coverage':snapshot['coverage'],'manual_revision':snapshot['manual_revision'],'revision':snapshot['revision'],'currency':'куб'}
        if name=='get_price':
            raw=args.raw if args.raw.startswith('<') else '<'+args.raw+'>'
            return {**self.prices.match(raw),'revision':self.prices.revision,'updated_at':self.prices.updated_at,
                    'currency':'куб','source':'Effective minimum price rules (import plus pending local overrides)','manual_revision':self._snapshots[1]['revision']}
        if name=='list_recipes':
            results=[]
            resources=ResourceCatalog(self.ctx) if args.stage is not None else None
            progression=resources.progression['items'] if resources is not None else None
            for recipe in self.ctx.storage.list_recipes():
                item=self.summary(recipe)
                if progression is not None:
                    token=resources.catalogue.resolve(item_token(recipe.output.raw))
                    if (progression.get(token,{}).get('stage') or 0)!=args.stage: continue
                    item['progression']=progression.get(token)
                if args.station!='all' and item['station']!=args.station and not (args.station=='crafting' and item['station']=='inventory'):
                    continue
                if args.mod and recipe.output.modid!=args.mod.casefold():
                    continue
                if args.q and args.q.casefold() not in f"{item['output_raw']} {item['name']}".casefold():
                    continue
                results.append(item)
            return {**self.page(results,args,'recipes'),'coverage':COVERAGE}
        if name in {'find_recipes','find_usages'}:
            raw=args.raw if args.raw.startswith('<') else '<'+args.raw+'>'
            ref=self.ctx.parser.parse_item_ref(raw)
            found=(self.ctx.storage.search_by_output(raw) if name=='find_recipes' else self.ctx.storage.search_by_ingredient(raw))
            if name=='find_recipes' and ref.meta_mode!=MetaMode.WILDCARD:
                found=[r for r in found if r.output.meta_mode==MetaMode.WILDCARD or (r.output.meta_value or 0)==(ref.meta_value or 0)]
            result={**self.page([self.summary(r) for r in found],args,'recipes'),'coverage':COVERAGE}
            if name=='find_recipes':
                try:
                    result['server_snapshot']=ServerRecipeCatalog(self.ctx).output_candidates(raw)
                except SnapshotStorageError:
                    result['server_snapshot']={'total':None,'items':[],'unavailable':True}
            return result
        if name=='get_recipe':
            return self.safe_serialized(self.ctx.storage.get_recipe(args.id))
        if name=='get_recipe_design_rules':
            return get_design_rules(ResourceCatalog(self.ctx), args.station, args.raw, args.output_kind, args.stage)
        if name=='review_recipe_design':
            validated_recipe,_,validated=self.validate(args)
            derived=derived_prices_for_context(self.ctx,self._snapshots)
            catalog=ResourceCatalog(self.ctx)
            drafts=self.owned_drafts()
            if args.existing_draft_id and not any(x['id']==args.existing_draft_id for x in drafts):
                raise KeyError('Owned draft not found')
            report=review_design(catalog, args, validated['cost'], self.prices,
                                 self.ctx.storage, {v['raw']:v for v in derived['prices']})
            dependencies=review_dependencies(dependency_graph_for(catalog),dependency_spec(validated_recipe),drafts,args.existing_draft_id)
            add_dependency_report(report['generation'],dependencies)
            report['dependencies']=dependencies
            return report
        if name=='validate_recipe':
            return self.validate(args)[2]
        if name=='list_drafts':
            small=[{k:r[k] for k in ('id','outputRaw','name','updatedAt','createdAt','origin')} for r in self.owned_drafts()]
            return self.page(small,args,'drafts')
        if name=='get_draft':
            return self.draft(args.id)
        if name in {'create_draft','update_draft'}:
            recipe,script,details=self.validate(args.recipe)
            # Generation policy is deliberately separate from parser, export,
            # browser edits and the normal validation of a preserved grid.
            generation = None
            validate_owned = None
            if args.generation_mode == 'generated' or args.functional_openings:
                catalog=ResourceCatalog(self.ctx)
                semantic = semantic_for(catalog, args.recipe.output_raw)
                generation = review_generation_policy(args.recipe.recipe_type, args.recipe.matrix, semantic,
                                                       output_kind(semantic), args.generation_mode,
                                                       [o.model_dump() for o in args.functional_openings])
                enforce_generation_policy(generation)
                if args.generation_mode=='generated':
                    base=dependency_graph_for(catalog)
                    # Verify against the fresh account draft set under the
                    # store's write lock; the replaced draft is not an input.
                    def validate_owned(drafts):
                        report=review_dependencies(base,dependency_spec(recipe),drafts,args.id if name=='update_draft' else None)
                        add_dependency_report(generation,report)
                        enforce_generation_policy(generation)
            payload={'outputRaw':recipe.output.raw,'name':args.name,'recipe':self.serialize(recipe),'sourceText':script}
            store=self.ctx.recipe_draft_store
            draft=(store.create_for_user(payload,self.user['email'],deduplicate=True,origin='mcp',validate_owned=validate_owned) if name=='create_draft' else
                   store.update_owned(args.id,payload,self.user['email'],args.expected_updated_at,validate_owned=validate_owned))
            return {'draft':draft,'existing_indexed_recipes':details['existing_indexed_recipes'],'cost':details['cost'],'generation':generation,'published':False}
        if name=='delete_draft':
            self.ctx.recipe_draft_store.delete_owned(args.id,self.user['email'],args.expected_updated_at)
            return {'deleted':args.id,'published':False}
        if name=='get_draft_alternatives':
            return {**alternatives(self.ctx,self.draft(args.id)),'can_edit':True}
        if name=='update_draft_alternatives':
            draft=self.ctx.recipe_draft_store.set_alternative_exclusions(args.id,self.user['email'],args.expected_updated_at,
                args.excluded_ids,lambda d,ids:validate_choices(self.ctx,d,ids))
            return {'template':draft,'alternatives':{**alternatives(self.ctx,draft),'can_edit':True},'published':False}
        if name=='export_drafts':
            if len(set(args.ids))!=len(args.ids):raise ValueError('Duplicate draft IDs')
            owned={d['id']:d for d in self.owned_drafts()}
            drafts=[]
            for id in args.ids:
                if id not in owned:raise KeyError('Owned draft not found')
                draft=owned[id]
                if args.expected_updated_at is not None and args.expected_updated_at.get(id)!=draft['updatedAt']:
                    raise ValueError('Draft changed; reread it before exporting')
                if draft.get('alternativeExclusions') and args.expected_updated_at is None:
                    raise ValueError('Current draft revisions required to export automatic removals')
                drafts.append(draft)
            if args.expected_updated_at is not None and set(args.expected_updated_at)!=set(args.ids):
                raise ValueError('Expected revisions must match selected draft IDs')
            return export_drafts(self.ctx,drafts,comments=True)
        raise ValueError('Unknown tool')
