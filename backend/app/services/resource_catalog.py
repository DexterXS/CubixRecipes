"""Semantic views of the active NEI catalogue, indexed recipes and price rules."""
from __future__ import annotations

import hashlib
import heapq
from pathlib import Path
import threading
from collections import Counter, OrderedDict, defaultdict

from app.items.item_catalog import build_item_raw
from app.mcp.costs import PriceLookup
from app.services.derived_price_cache import derived_prices_for_context, price_snapshots
from app.services.derived_recipe_prices import item_token, fold_registry
from app.services.manual_item_prices import manual_price_identity
from app.services.recipe_item_rules import ITEM_RAW_PATTERN, split_recipe_expression
from app.services.resource_semantics import infer, apply_annotation, weight
from app.services.resource_research import research_marker, research_index
from app.services.resource_enrichment import recipe_evidence, recipe_purpose_evidence, icon_evidence, field_coverage, has_semantic_overlap, coordinates
from app.services.resource_visual_similarity import VISUAL_METHOD, visual_similarity, palette_signature, cosine
from app.services.resource_mod_taxonomy import mod_profile, mod_tags
from app.storage.resource_annotations import ResourceAnnotationStore, default_annotation
from app.services.item_price_store import PriceStoreError
from app.services.resource_progression_index import resource_progression_snapshot, progression_info

RECIPE_SCOPE = 'Indexed .zs recipes only; exact, wildcard and OreDict references recognized. Complex modifiers and native/mod/machine recipes may be absent. Station is inferred from editor layout, not checked gameplay or exclusive in-game station.'
METHOD = 'Weighted sparse item semantics, recipe evidence, icon colors and explicit annotations. Recommendations require shared item-level role, material, form or specific tag; mod/color/rarity alone are insufficient. Not learned embeddings or proof of interchangeability.'
_CACHE = OrderedDict()
_RECIPE_CACHE = OrderedDict()
_SEMANTIC_CACHE = OrderedDict()
_LOCK = threading.RLock()


def _token(raw):
    raw = raw.strip()
    if not raw.startswith('<'):
        raw = f'<{raw}>'
    parsed = ITEM_RAW_PATTERN.fullmatch(raw)
    if not parsed or parsed[1].startswith('ore:') or parsed[2] == '*' or parsed[4]:
        return None
    token = item_token(raw)
    return token if token and ':*>' not in token else None


class CatalogIndex:
    def __init__(self, entries, research=None):
        self.items = {}
        self.mod_counts = Counter()
        self.domain_counts = Counter()
        self.family_counts = Counter()
        registry_case=defaultdict(set)
        for entry in entries:registry_case[entry.canonical_key.casefold()].add(entry.canonical_key)
        mod_names={entry.canonical_key.split(':',1)[0] for entry in entries}
        folded_names=defaultdict(set)
        for name in mod_names:
            folded_names[name.casefold()].add(name)
        # Both actual namespace identities survive any case collision. A
        # relationship target is case-normalized only where uniquely known.
        active_mods={key:next(iter(names)) for key,names in folded_names.items() if len(names)==1}
        self.mod_profiles={name:mod_profile(name,active_mods) for name in mod_names}
        self.tag_counts = Counter()
        self.tagged_items = 0
        self.folded_tokens = defaultdict(list)
        self.folded_registries = defaultdict(set)
        self.registries = set()
        for entry in entries:
            raw = entry.raw or build_item_raw(entry.canonical_key, entry.meta, entry.nbt_raw)
            token = _token(raw)
            if not token or token in self.items:
                continue
            mod = entry.canonical_key.split(':',1)[0]
            self.mod_counts[mod] += 1
            base = infer(entry)
            if research is not None:base=research.apply(base,entry,len(registry_case[entry.canonical_key.casefold()])==1)
            mod_data=self.mod_profiles.get(mod)
            if mod_data is None: # distinct case spelling: preserve source identity
                mod_data=self.mod_profiles.setdefault(mod,mod_profile(mod,active_mods))
            self.domain_counts[mod_data['domain'] or 'unknown'] += 1
            self.family_counts[mod_data['family'] or 'unknown'] += 1
            context_tags=mod_tags(mod_data)
            if context_tags:
                base['tags']=sorted(set(base['tags']+context_tags))
                base['provenance']['mod_taxonomy']='curated mod context; not runtime dependency evidence'
            name = entry.display_ru or entry.display_en or entry.canonical_key
            info = {'raw':raw, 'name':name,'display_ru':entry.display_ru,'display_en':entry.display_en,
                    'registry':entry.canonical_key,'mod':mod,'mod_profile':mod_data,'meta':entry.meta,'ore_groups':list(entry.ore_groups),
                    'has_icon':entry.has_icon,'icon_url':entry.icon_url}
            searchable = f'{entry.canonical_key} {entry.display_ru} {entry.display_en} {" ".join(entry.ore_groups)}'.casefold()
            self.items[token]=(entry, info, base, searchable)
            self.folded_tokens[fold_registry(token)].append(token)
            self.folded_registries[entry.canonical_key.casefold()].add(entry.canonical_key)
            self.registries.add(entry.canonical_key)
            self.tag_counts.update(base['tags'])
            self.tagged_items += bool(base['tags'])

    def resolve_registry(self, key):
        if key in self.registries: return key
        options=self.folded_registries.get(key.casefold(),())
        return next(iter(options)) if len(options)==1 else None

    def resolve(self, token):
        if token in self.items: return token
        if not token: return None
        match=ITEM_RAW_PATTERN.fullmatch(token)
        if not match or self.resolve_registry(match[1]) is None: return None
        candidates=self.folded_tokens.get(fold_registry(token),())
        if len(candidates)==1 and self.items[candidates[0]][1]['registry']==self.resolve_registry(match[1]):
            return candidates[0]
        return None


def catalog_index(context):
    service=context.item_catalog_service
    entries=service.entries
    marker=research_marker(context)
    key=(str(context.admin_data_dir), getattr(service,'last_cache_fingerprint',None),id(entries),marker)
    with _LOCK:
        if key not in _CACHE:
            _CACHE[key]=CatalogIndex(entries,research_index(context,marker))
        _CACHE.move_to_end(key)
        while len(_CACHE)>4: _CACHE.popitem(last=False)
        return _CACHE[key]


def _station(recipe):
    if recipe.recipe_type=='hypercube': return 'hypercube'
    if recipe.recipe_type=='avaritia_extreme_shaped': return 'avaritia'
    if recipe.recipe_type=='cubixcraft_shaped': return 'cubixcraft'
    if recipe.recipe_type=='ct_shaped':
        return 'inventory' if recipe.grid_w<=2 and recipe.grid_h<=2 else 'crafting'
    if recipe.recipe_type=='ct_shapeless':
        return 'inventory' if sum(bool(c.raw) for row in recipe.matrix for c in row)<=4 else 'crafting'
    return None


class RecipeIndex:
    def __init__(self, recipes, catalogue):
        self.produced=defaultdict(list)
        self.direct_uses=defaultdict(set)
        self.ore_uses=defaultdict(set)
        self.wildcard_uses=defaultdict(set)
        self.summary={}
        for recipe in recipes:
            token=catalogue.resolve(item_token(recipe.output.raw))
            info=catalogue.items.get(token)
            self.summary[recipe.recipe_uid]={'uid':recipe.recipe_uid,'raw':recipe.output.raw,
                'name':info[1]['name'] if info else recipe.name or recipe.output.raw,
                'output_mod':info[1]['mod'] if info else recipe.output.canonical_key.split(':',1)[0],
                'recipe_type':recipe.recipe_type,'station':_station(recipe),'output_amount':recipe.output.quantity}
            if token and token in catalogue.items:
                self.produced[token].append(recipe.recipe_uid)
            for row in recipe.matrix:
                for cell in row:
                    if not cell.raw: continue
                    for branch in split_recipe_expression(cell.raw):
                        # Resolve only known exact expressions, not modified ingredients
                        # whose matching semantics may differ.
                        value=item_token(branch)
                        if not value: continue
                        m=ITEM_RAW_PATTERN.fullmatch(value)
                        if not m: continue
                        key,meta,nbt,_=m.groups()
                        if key.startswith('ore:') and meta is None and not nbt:
                            self.ore_uses[key[4:]].add(recipe.recipe_uid)
                        elif meta=='*' and not nbt:
                            registry=catalogue.resolve_registry(key)
                            if registry: self.wildcard_uses[registry].add(recipe.recipe_uid)
                        else:
                            target=catalogue.resolve(value)
                            if target: self.direct_uses[target].add(recipe.recipe_uid)

    def usage(self, token, info):
        ids=set(self.direct_uses.get(token,()))
        ids.update(self.wildcard_uses.get(info['registry'],()))
        for group in info['ore_groups']: ids.update(self.ore_uses.get(group,()))
        return sorted(ids)


def recipe_index(context,catalogue):
    recipes=context.storage.list_recipes()
    # Identity of parsed recipe objects changes on save/rescan; actual cell
    # fingerprint guards against in-place mutations with a stable uid.
    digest=hashlib.sha256()
    for recipe in recipes:
        digest.update(repr((recipe.recipe_uid, recipe.recipe_type, recipe.output.raw, recipe.output.quantity,
                            tuple(getattr(recipe,'diagnostics',()) or ()),
                            tuple(tuple(cell.raw for cell in row) for row in recipe.matrix))).encode())
    key=(str(context.admin_data_dir),id(catalogue),digest.hexdigest())
    with _LOCK:
        if key not in _RECIPE_CACHE: _RECIPE_CACHE[key]=RecipeIndex(recipes,catalogue)
        _RECIPE_CACHE.move_to_end(key)
        while len(_RECIPE_CACHE)>4: _RECIPE_CACHE.popitem(last=False)
        return _RECIPE_CACHE[key]


def _direct_price(token, effective, manual):
    match=PriceLookup(effective).match(token)
    if match['status']!='exact':
        return match
    # Identify selected rule origin using the same concrete candidate matching
    # and specificity as PriceLookup, never label a stronger imported rule manual.
    candidates=[r for r in effective['prices'] if r['registryName'].casefold()==ITEM_RAW_PATTERN.fullmatch(token)[1].casefold()]
    exact=[r for r in candidates if r['registryName']==ITEM_RAW_PATTERN.fullmatch(token)[1]]
    candidates=exact or candidates
    candidates=[r for r in candidates if PriceLookup({'revision':0,'updated_at':None,'prices':[r]}).match(token)['status']=='exact']
    if not candidates: return {**match,'source':'installed'}
    best=max(len(r['flags']) for r in candidates)
    manual_ids={manual_price_identity(r) for r in manual['prices']}
    source='manual' if any(manual_price_identity(r) in manual_ids for r in candidates if len(r['flags'])==best) else 'installed'
    return {**match,'source':source}


class ResourceCatalog:
    def __init__(self, context):
        self.ctx=context
        self.catalogue=catalog_index(context)
        self.store=ResourceAnnotationStore(context.admin_data_dir)
        self.annotations=self.store.read()
        self.recipes=recipe_index(context,self.catalogue)
        self._appearance_state=None
        self.appearances,self.enrichment=self._icon_snapshot()
        self.semantics=self._semantic_snapshot()
        self._progression=None

    def _icon_snapshot(self):
        # Implemented separately by resource icon enrichment service. All
        # readers use a single published snapshot of color observations.
        from app.services.nei3d_appearance_index import active_appearance
        active=active_appearance(self.ctx)
        if active is not None:
            records,meta,self._appearance_state=active
            return records,meta
        from app.services.resource_icon_enrichment import resource_icon_observations
        return resource_icon_observations(self.ctx)

    def appearance_detail(self,raw):
        from app.services.nei3d_appearance_index import get_detail
        return get_detail(self._appearance_state,raw)

    def _semantic_snapshot(self):
        # Use the same merged semantic vector for list, profile, and similarity.
        # New icon revisions or recipe graph revisions invalidate the projection.
        key=str(self.ctx.admin_data_dir)
        with _LOCK:
            old=_SEMANTIC_CACHE.get(key)
            if old is None or old[0] is not self.catalogue or old[1] is not self.recipes or old[2] is not self.appearances:
                values={}
                for token,(_,info,base,_) in self.catalogue.items.items():
                    produced=bool(self.recipes.produced.get(token)); usages=self.recipes.usage(token,info)
                    value=recipe_evidence(base,produced=produced,used=bool(usages))
                    if not base.get('research'):
                        # Names are observed from indexed output records, not guessed
                        # from a missing game recipe or a third-party mod description.
                        names=[self.recipes.summary[uid]['name'] for uid in usages[:8]]
                        value=recipe_purpose_evidence(value,output_names=names,produced=produced)
                    values[token]=icon_evidence(value,self.appearances.get(token) if self._appearance_state else self.appearances.get(info['raw']))
                # One projection per server; retain references for identity comparison.
                _SEMANTIC_CACHE[key]=(self.catalogue,self.recipes,self.appearances,values,
                                      field_coverage(values.values()),Counter(tag for value in values.values() for tag in value['tags']))
            _SEMANTIC_CACHE.move_to_end(key)
            while len(_SEMANTIC_CACHE)>2: _SEMANTIC_CACHE.popitem(last=False)
            return _SEMANTIC_CACHE[key]

    @property
    def progression(self):
        if self._progression is None:
            self._progression=resource_progression_snapshot(self)
        return self._progression

    def progression_summary(self):
        return progression_info(self.progression)

    def _find(self, raw):
        token=self.catalogue.resolve(_token(raw))
        if token not in self.catalogue.items:
            raise KeyError('Exact item variant not found in current catalogue')
        return token,self.catalogue.items[token]

    def _effective(self, token, data):
        annotation=self.annotations.get(token)
        # Baseline semantic data is immutable and shared across indexed readers.
        # Only materialize overlays for explicitly annotated records.
        base=self.semantics[3][token]
        if annotation is None: return base,default_annotation()
        return apply_annotation(base,annotation),annotation

    def _summary(self, token, data):
        info=data[1]
        semantic,_=self._effective(token,data)
        return {key:info[key] for key in ('raw','name','display_ru','display_en','mod','meta','has_icon','icon_url')} | {
            'tags':semantic['tags'],'category':semantic['category'],
            'progression':{field:self.progression['items'][token].get(field) for field in ('stage','stage_id','label','stage_band','confidence','confidence_score','reasons','limitations','manual','revision','automatic_stage','automatic_confidence','source')}}

    def search(self, q='', mod='', tag='', offset=0, limit=30, tags=None, domain='', family='', stage=None):
        if not 1<=limit<=100 or offset<0:
            raise ValueError('Invalid page')
        if stage is not None and (type(stage) is not int or not 0<=stage<=7):
            raise ValueError('Stage must be 0 (unknown) or 1–7')
        progression=self.progression
        q=q.casefold().strip(); mod=mod.casefold().strip(); tag=tag.casefold().strip()
        domain=domain.casefold().strip(); family=family.casefold().strip()
        tags=[] if tags is None else tags
        if not isinstance(tags,list) or len(tags)>8 or any(not isinstance(v,str) or not v.strip() or len(v)>80 for v in tags):
            raise ValueError('Specify at most 8 non-empty tags, each at most 80 characters')
        required={v.casefold().strip() for v in tags}
        if tag: required.add(tag)
        results=[]; counts=self.semantics[5].copy(); tagged=sum(bool(v['tags']) for v in self.semantics[3].values()); total=0
        fields=self.semantics[4].copy()
        for token in self.annotations:
            if token not in self.catalogue.items: continue
            data=self.catalogue.items[token]
            old=self.semantics[3][token]
            new=self._effective(token,data)[0]
            counts.subtract(old['tags']); counts.update(new['tags'])
            tagged+=int(bool(new['tags']))-int(bool(old['tags']))
            old_fields=field_coverage([old]); new_fields=field_coverage([new])
            for field in fields: fields[field]+=new_fields[field]-old_fields[field]
        for token,data in self.catalogue.items.items():
            info=data[1]
            if stage is not None and (progression['items'][token].get('stage') or 0)!=stage: continue
            if mod and info['mod'].casefold()!=mod: continue
            if domain and (info['mod_profile']['domain'] or 'unknown')!=domain: continue
            if family and (info['mod_profile']['family'] or 'unknown')!=family: continue
            effective=self._effective(token,data)[0] if token in self.annotations else self.semantics[3][token]
            item_tags=effective['tags']
            if required and not required.issubset({v.casefold() for v in item_tags}): continue
            if q and q not in data[3] and q not in (effective.get('purpose') or '').casefold() and not any(q in v.casefold() for v in item_tags): continue
            if offset<=total<offset+limit: results.append(self._summary(token,data))
            total+=1
        source_path=getattr(self.ctx.item_catalog_service,'csv_path',None)
        bundled=bool(source_path and not Path(source_path).resolve().is_relative_to(Path(self.ctx.admin_data_dir).resolve()))
        source='Bundled fallback catalogue' if bundled else 'Active NEI catalogue'
        return {'total':total,'offset':offset,'limit':limit,'items':results,'progression_counts':progression['counts'],
                'progression_summary':{key:value for key,value in progression_info(progression).items() if key!='by_mod'},
                'mods':[{**self.catalogue.mod_profiles[k],'count':v} for k,v in sorted(self.catalogue.mod_counts.items())],
                'domains':[{'id':k,'count':v} for k,v in sorted(self.catalogue.domain_counts.items())],
                'families':[{'id':k,'count':v} for k,v in sorted(self.catalogue.family_counts.items())],
                'tags':[{'id':k,'count':v} for k,v in sorted(((k,v) for k,v in counts.items() if v>0),key=lambda x:(-x[1],x[0]))[:300]],
                'coverage':{'catalog_items':len(self.catalogue.items),'tagged_items':tagged,
                            'source':source+' + explicit user annotations; inferred lexical taxonomy and curated mod context (not runtime dependency verification)',
                            'recipe_scope':RECIPE_SCOPE,'fields':fields,'enrichment':self.enrichment}}

    def _price(self, token):
        try:
            snapshots=price_snapshots(self.ctx)
            match=_direct_price(token,snapshots[2],snapshots[1])
            base={'price':None,'currency':'куб','status':'unknown',
                  'revision':snapshots[0]['revision'],'manual_revision':snapshots[1]['revision'],
                  'coverage':RECIPE_SCOPE}
            if match['status']=='exact':
                return {**base,'status':match['source'],'price':match['unit_price']}
            if match['status']=='ambiguous':
                return {**base,'status':'ambiguous','reason':'Conflicting exact minimum-price rules'}
            if match.get('reason')!='No imported price rule':
                return {**base,'reason':match.get('reason')}
            derived=derived_prices_for_context(self.ctx,snapshots)
            row=next((x for x in derived['prices'] if x['raw']==token),None)
            if row is None:
                alternatives=[x for x in derived['prices'] if fold_registry(x['raw'])==fold_registry(token)
                              and self.catalogue.resolve(x['raw'])==token]
                if len(alternatives)==1: row=alternatives[0]
            if row:
                return {**base,'status':'derived_partial' if row['incomplete'] else 'derived',
                        'price':row['price'],'unpriced_options':row['unpriced_options'],
                        'recipe_id':row['recipe_id'],'recipe_revision':derived.get('recipe_revision')}
            return {**base,'reason':'No installed rule or indexed recipe estimate'}
        except (OSError,ValueError,PriceStoreError):
            return {'status':'unknown','price':None,'currency':'куб','reason':'Price data unavailable'}

    def profile(self,raw):
        token,data=self._find(raw)
        entry,info,_,_=data
        semantic,annotation=self._effective(token,data)
        semantic={**semantic,'provenance':dict(semantic['provenance']), 'progression':self.progression['items'].get(token)}
        # These are actual sparse-vector coordinates used by weighted cosine.
        # Numeric economic data is deliberately not part of this vector.
        semantic['vector']=coordinates(semantic['tags'],weight,semantic.get('appearance'))
        detail=self.appearance_detail(token)
        if detail is not None:semantic['appearance']=detail
        recipes=self.recipes
        produced=recipes.produced.get(token,[])
        used=recipes.usage(token,info)
        usage_counts=Counter(recipes.summary[i]['output_mod'] for i in used)
        station_counts=Counter(recipes.summary[i]['station'] for i in produced if recipes.summary[i]['station'] is not None)
        from app.services.server_recipe_catalog import ServerRecipeCatalog
        from app.storage.server_recipe_snapshots import SnapshotStorageError
        try:
            server_snapshot=ServerRecipeCatalog(self.ctx).output_candidates(token,limit=0)
        except SnapshotStorageError:
            server_snapshot={'total':None,'items':[],'unavailable':True}
        return {'item':info,'global':semantic,
                'local':{'price':self._price(token),'server_snapshot':server_snapshot,'recipe_counts':{'produced':len(produced),'used':len(used)},
                         'produced_by':[recipes.summary[i] for i in produced[:20]],
                         'used_in':[recipes.summary[i] for i in used[:20]],
                         'usage_by_mod':[{'mod':mod,'count':count} for mod,count in sorted(usage_counts.items(),key=lambda x:(-x[1],x[0]))[:10]],
                         'production_by_station':[{'station':station,'count':count} for station,count in sorted(station_counts.items(),key=lambda x:(-x[1],x[0]))],
                         'notes':annotation['local_notes'],
                         'recipe_scope':RECIPE_SCOPE},'annotation':annotation}

    def similar(self,raw,limit=12,mode='semantic'):
        if not 1<=limit<=50: raise ValueError('Invalid limit')
        if mode not in ('semantic','visual'): raise ValueError('Invalid similarity mode')
        token,data=self._find(raw)
        source,_=self._effective(token,data)
        score_cache={}
        source_palette=source.get('appearance')
        source_vector=coordinates(source['tags'],weight,source_palette)
        def candidates():
            if mode=='visual' and not palette_signature(source_palette):return
            if mode=='semantic' and not source['tags']:return
            for key,other in self.catalogue.items.items():
                if key==token: continue
                semantic=self._effective(key,other)[0] if key in self.annotations else self.semantics[3][key]
                tags=semantic['tags'];appearance=semantic.get('appearance')
                palette=palette_signature(appearance)
                signature=(tuple(tags),palette) if mode=='semantic' else palette
                if signature not in score_cache:
                    if mode=='visual':
                        score_cache[signature]=visual_similarity(source_palette,appearance)
                    elif has_semantic_overlap(source['tags'],tags):
                        score_cache[signature]=cosine(source_vector,coordinates(tags,weight,appearance))
                    else:score_cache[signature]=(0.0,[])
                score,shared=score_cache[signature]
                if score>0: yield (score,key,shared)
        ranked=candidates()
        if mode=='visual':
            # Thousands of NBT variants can display the same sprite. Show
            # distinct registry/palette options, not a page of identical art.
            unique={}
            for row in ranked:
                _score,key,_shared=row
                entry,info,_,_=self.catalogue.items[key]
                identity=(info['registry'],palette_signature(self.semantics[3][key].get('appearance')))
                prior=unique.get(identity)
                if prior is None or (bool(getattr(entry,'has_nbt',False)),key)<(bool(getattr(self.catalogue.items[prior[1]][0],'has_nbt',False)),prior[1]):
                    unique[identity]=row
            ranked=iter(unique.values())
        scores=heapq.nsmallest(limit,ranked,key=lambda row:(-row[0],row[1]))
        items=[]
        for score,key,shared in scores:
            row={**self._summary(key,self.catalogue.items[key]),'score':score,'shared_tags':shared}
            if mode=='visual':
                appearance=self.semantics[3][key].get('appearance') or {}
                row['visual_palette']=appearance.get('palette',[])
                row['visual_source']=appearance.get('source')
            items.append(row)
        return {'raw':data[1]['raw'],'items':items,'mode':mode,'method':VISUAL_METHOD if mode=='visual' else METHOD}

    def annotate(self,payload):
        raw=payload.get('raw')
        if not isinstance(raw,str): raise ValueError('raw is required')
        token,_=self._find(raw)
        prior=self.annotations.get(token,default_annotation())
        self.annotations[token]=self.store.save(token,payload.get('expected_revision'),{
            field:payload.get(field,prior[field]) for field in ('tags','purpose','local_notes','rarity','color','form','category','material','roles','progression_stage')})
        self._progression=None
        return self.profile(raw)
