"""Read-only comparison of current server recipe observations to site outputs."""
from __future__ import annotations

import threading
from collections import Counter, OrderedDict, defaultdict
from app.domain.models import MetaMode
from app.services.recipe_item_rules import ITEM_RAW_PATTERN
from app.storage.server_recipe_snapshots import ServerRecipeSnapshotStore, COVERAGE

_ALIAS_CACHE=OrderedDict()
_ALIAS_LOCK=threading.RLock()


def output_stacks(recipe):
    stacks=[out['stack'] for out in recipe.get('outputs',[])]
    if not stacks and recipe.get('result'): stacks=[recipe['result']]
    return stacks


class OutputAliases:
    """Unique registry/meta display aliases only; never compare NBT."""
    def __init__(self,entries):
        self.by_exact=defaultdict(set)
        self.registry_spellings=defaultdict(set)
        for entry in entries:
            registry=entry.canonical_key
            self.registry_spellings[registry.casefold()].add(registry)
            if entry.display_ru or entry.display_en:
                self.by_exact[(registry,entry.meta)].add((entry.display_ru or '',entry.display_en or ''))

    def names(self,stack):
        registry=stack['delegate']
        variants=self.registry_spellings.get(registry.casefold(),())
        if registry not in variants:
            if len(variants)!=1: return None
            registry=next(iter(variants))
        names=self.by_exact.get((registry,stack['damage']),())
        if len(names)!=1: return None
        return next(iter(names))


def aliases_for_context(context):
    service=getattr(context,'item_catalog_service',None)
    entries=getattr(service,'entries',())
    key=(str(context.admin_data_dir),getattr(service,'last_cache_fingerprint',None),id(entries))
    with _ALIAS_LOCK:
        if key not in _ALIAS_CACHE:
            _ALIAS_CACHE[key]=(entries,OutputAliases(entries))
        _ALIAS_CACHE.move_to_end(key)
        while len(_ALIAS_CACHE)>4: _ALIAS_CACHE.popitem(last=False)
        return _ALIAS_CACHE[key][1]


class SiteOutputIndex:
    def __init__(self,recipes):
        self.by_exact=defaultdict(set)
        self.registry_spellings=defaultdict(set)
        for recipe in recipes:
            item=recipe.output
            if item.meta_mode==MetaMode.WILDCARD: continue
            registry=item.canonical_key
            self.registry_spellings[registry.casefold()].add(registry)
            self.by_exact[(registry,item.meta_value or 0,item.quantity)].add(recipe.recipe_uid)

    def match_count(self,recipe):
        matched=set()
        for stack in output_stacks(recipe):
            registry,meta,count=stack['delegate'],stack['damage'],stack['count']
            if count<=0: continue
            variants=self.registry_spellings.get(registry.casefold(),())
            if registry not in variants:
                if len(variants)!=1: continue
                registry=next(iter(variants))
            matched.update(self.by_exact.get((registry,meta,count),()))
        return len(matched)


class ServerRecipeCatalog:
    def __init__(self,context):
        self.ctx=context
        self.store=ServerRecipeSnapshotStore(context.admin_data_dir)

    def status(self,run_id=None):
        return {'server_id':self.ctx.server_id,**self.store.status(run_id)}

    @staticmethod
    def _output_comparison(summary,count):
        comparable=any(stack['count']>0 for stack in output_stacks(summary))
        return {'site_output_match':bool(count),'site_output_match_count':count,
                'site_output_match_status':'matched' if count else ('not_indexed' if comparable else 'unavailable')}

    def search(self,q='',mod='',source='',missing_site=False,offset=0,limit=30):
        if type(offset) is not int or offset<0 or type(limit) is not int or not 1<=limit<=100:
            raise ValueError('Invalid page')
        q=q.casefold().strip(); mod=mod.casefold().strip()
        outputs=SiteOutputIndex(self.ctx.storage.list_recipes())
        aliases=aliases_for_context(self.ctx)
        items=[]; total=0; mods=Counter()
        for run,summary,has_detail in self.store.records(source):
            stacks=output_stacks(summary)
            ids=[stack['delegate'] for stack in stacks]
            mods.update(set(registry.split(':',1)[0] for registry in ids))
            if mod and not any(registry.split(':',1)[0].casefold()==mod for registry in ids): continue
            names=[value for stack in stacks for value in (aliases.names(stack) or ()) if value]
            if q and q not in ' '.join([summary['id'],summary['source'],summary['handlerClass'],summary['layout'],*ids,*names]).casefold(): continue
            count=outputs.match_count(summary)
            presence=self._output_comparison(summary,count)
            if missing_site and presence['site_output_match_status']!='not_indexed': continue
            if offset<=total<offset+limit:
                row={**summary,'run_id':run,'has_detail':has_detail,**presence}
                display=summary.get('result') or (stacks[0] if len(stacks)==1 else None)
                labels=aliases.names(display) if display else None
                if labels:
                    row.update(display_ru=labels[0],display_en=labels[1],
                               output_name_scope='Unique base registry/meta name alias; NBT not compared.')
                items.append(row)
            total+=1
        return {'total':total,'offset':offset,'limit':limit,'items':items,'mods':[{'id':k,'count':v} for k,v in sorted(mods.items())],'coverage':COVERAGE}

    def detail(self,run_id,id):
        result=self.store.detail(run_id,id)
        count=SiteOutputIndex(self.ctx.storage.list_recipes()).match_count(result['summary'])
        return {**result,**self._output_comparison(result['summary'],count),'coverage':COVERAGE}

    def output_candidates(self,raw,limit=20):
        if not raw.startswith('<'): raw=f'<{raw}>'
        match=ITEM_RAW_PATTERN.fullmatch(raw.strip())
        if not match or match[1].startswith('ore:') or match[2] in ('*','32767'):
            return {'total':None,'items':[],'sources':self.status()['sources'],
                    'reason':'Requires exact item registry and metadata','coverage':COVERAGE}
        return self.store.output_candidates(match[1],int(match[2] or 0),int(match[4]) if match[4] else None,limit)
