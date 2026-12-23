"""Per-server, persistent, revision-keyed progression projection.

This is generated catalogue data, not a game write or a manual stage override.
All exact variants participate, including rows without sufficient evidence.
"""
from __future__ import annotations

import gzip
import hashlib
import json
import logging
import os
import tempfile
import threading
from collections import Counter, OrderedDict, defaultdict
from pathlib import Path

from app.mcp.costs import PriceLookup
from app.services.derived_price_cache import derived_prices_for_context, price_snapshots
from app.services.item_price_store import PriceStoreError
from app.services.manual_item_prices import manual_price_identity
from app.services.recipe_item_rules import ITEM_RAW_PATTERN
from app.storage.resource_annotations import default_annotation
from app.storage.server_recipe_snapshots import ServerRecipeSnapshotStore, SnapshotStorageError
from app.services.resource_progression import estimate_stage, stages
from app.services.progression_graph import build_progression_graph_for_context
from app.services.progression_mod_evidence import mod_progression_evidence
from app.services.progression_variants_network import network_progression_evidence
from app.services.progression_variants_breeding import breeding_progression_evidence
from app.services.progression_variants_custom import custom_progression_evidence
from app.services.progression_variants_building import building_progression_evidence
from app.services.progression_variants_tools import tools_progression_evidence

VERSION = 2
_MAX_SNAPSHOT = 96 * 1024 * 1024
_LOCK = threading.RLock()
_CACHE = OrderedDict()
LOG = logging.getLogger(__name__)


def _json(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',',':'), default=str)


def _digest(value):
    return hashlib.sha256(_json(value).encode()).hexdigest()


def _price_inputs(catalog):
    """Build one lookup and one exact derived-price index for the entire catalogue."""
    try:
        snapshots = price_snapshots(catalog.ctx)
        derived = derived_prices_for_context(catalog.ctx, snapshots)
    except (OSError, ValueError, PriceStoreError):
        return None, {}, set(), {'revision': None, 'manual_revision': None, 'recipe_revision': None}
    index = {}
    for value in derived['prices']:
        token = catalog.catalogue.resolve(value['raw'])
        if token is not None:
            index[token] = value
    return PriceLookup(snapshots[2]), index, {manual_price_identity(rule) for rule in snapshots[1]['prices']}, {
        'revision':snapshots[0]['revision'], 'manual_revision':snapshots[1]['revision'],
        'recipe_revision':derived.get('recipe_revision')}


def _price_map(catalog, lookup, derived, manual_identities):
    manual_registries={identity[0].casefold() for identity in manual_identities}
    def exact_status(token, matched):
        parsed=ITEM_RAW_PATTERN.fullmatch(token)
        if not parsed or parsed[1].casefold() not in manual_registries:
            return 'installed'
        registry=parsed[1]
        rows=lookup.index[registry.casefold()]
        exact=[row for row in rows if row['registryName']==registry]
        candidates=[]
        for row in exact or rows:
            single=PriceLookup({'revision':0,'updated_at':None,'prices':[row]}).match(token)
            if single.get('status')=='exact' and single.get('unit_price')==matched['unit_price']:
                candidates.append(row)
        if candidates:
            highest=max(len(row['flags']) for row in candidates)
            if any(manual_price_identity(row) in manual_identities for row in candidates if len(row['flags'])==highest):
                return 'manual'
        return 'installed'

    values = {}
    for token in catalog.catalogue.items:
        matched = lookup.match(token) if lookup else {'status':'unknown'}
        if matched['status']=='exact':
            values[token]={'price':matched['unit_price'], 'status':exact_status(token,matched)}
        elif matched['status']=='unknown' and matched.get('reason')=='No imported price rule' and token in derived:
            row=derived[token]
            values[token]={'price':row['price'],'status':'derived_partial' if row['incomplete'] or row.get('unpriced_options') else 'derived',
                           'unpriced_options':bool(row.get('unpriced_options'))}
        else:
            values[token]={'price':None,'status':matched['status']}
    return values


def _source_signature(context):
    try:
        current = ServerRecipeSnapshotStore(context.admin_data_dir).status()['sources']
    except (OSError, SnapshotStorageError, ValueError):
        current = []
    return [{key:source.get(key) for key in ('run_id','source','received','details_available','details_stored','observed_at')} for source in current]


def _snapshot_path(catalog):
    return Path(catalog.ctx.admin_data_dir)/'resource_progression_v1.json.gz'


def _read_snapshot(path, fingerprint, tokens):
    try:
        with gzip.open(path,'rb') as f:
            raw=f.read(_MAX_SNAPSHOT+1)
        if len(raw)>_MAX_SNAPSHOT:
            return None
        data=json.loads(raw)
        if not isinstance(data,dict) or data.get('fingerprint')!=fingerprint or data.get('version')!=VERSION:
            return None
        items=data['items']
        if not isinstance(items,dict) or items.keys()!=tokens.keys():
            return None
        if any(not isinstance(value,dict) or value.get('stage') not in (None,1,2,3,4,5,6,7)
               or value.get('confidence') not in ('high','medium','low','unknown') for value in items.values()):
            return None
        return data
    except (OSError, EOFError, ValueError, TypeError, KeyError):
        return None


def _persist(path, snapshot):
    temp=None
    try:
        path.parent.mkdir(parents=True,exist_ok=True)
        fd,temp=tempfile.mkstemp(prefix='.resource_progression.',suffix='.tmp',dir=path.parent)
        with os.fdopen(fd,'wb') as out:
            with gzip.GzipFile(fileobj=out,mode='wb',mtime=0) as encoded:
                encoded.write(_json(snapshot).encode())
            out.flush(); os.fsync(out.fileno())
        os.replace(temp,path)
        return True
    except OSError:
        LOG.warning('Progression snapshot could not be persisted')
        return False
    finally:
        if temp is not None and os.path.exists(temp):
            os.unlink(temp)


def resource_progression_snapshot(catalog):
    lookup, derived, manual, revisions = _price_inputs(catalog)
    sources=_source_signature(catalog.ctx)
    # A stage-only edit does not alter automatic semantic/graph evidence. Keep
    # the expensive persisted projection independent of manual stage/revision.
    semantic_annotations={}
    for token, annotation in catalog.annotations.items():
        value={k:v for k,v in annotation.items() if k not in ('revision','progression_stage')}
        if any(v!=default_annotation().get(k) for k,v in value.items()):
            semantic_annotations[token]=value
    annotations=_digest(semantic_annotations)
    # Fast in-memory cache: effective semantic and recipe projections are
    # immutable shared objects. Disk fingerprint uses their actual data.
    key=(str(catalog.ctx.admin_data_dir),id(catalog.catalogue),id(catalog.semantics),id(catalog.recipes),
         annotations,_digest(revisions),_digest(sources),VERSION)
    with _LOCK:
        old=_CACHE.get(key)
        if old is not None:
            _CACHE.move_to_end(key)
            return _with_manual_overrides(old[0],catalog)
        # Avoid scanning unrelated appearance pixels in the stable disk key;
        # only progression evidence actually used by the classifier.
        fields={}
        digest=hashlib.sha256()
        for token,data in catalog.catalogue.items.items():
            value=catalog._effective(token,data)[0]
            info=data[1]
            fields[token]=value
            digest.update(_json((token, info['name'], info['mod_profile'], {
                k:value.get(k) for k in ('category','roles','form','material','tags','purpose','research','rarity')
                if k in value})).encode())
        fingerprint=_digest([VERSION,catalog.ctx.server_id,digest.hexdigest(),revisions,sources,annotations])
        path=_snapshot_path(catalog)
        snapshot=_read_snapshot(path,fingerprint,catalog.catalogue.items)
        if snapshot is None:
            prices=_price_map(catalog,lookup,derived,manual)
            roles={token:field.get('roles') or [] for token,field in fields.items()}
            graph=build_progression_graph_for_context(catalog.ctx,catalog.catalogue,roles_by_token=roles,price_by_token=prices)
            result={}
            evidence_by_token={}
            for token,data in catalog.catalogue.items.items():
                semantic=fields[token];info=data[1]
                evidence=dict(graph.get(token,{}) or {})
                landmark=(mod_progression_evidence(info,semantic) or network_progression_evidence(info,semantic)
                          or breeding_progression_evidence(info,semantic) or custom_progression_evidence(info,semantic)
                          or building_progression_evidence(info,semantic) or tools_progression_evidence(info,semantic))
                if landmark is not None:
                    evidence['mod_landmark']=landmark
                evidence_by_token[token]=evidence
                result[token]=estimate_stage(semantic,info,prices[token],evidence)
            # One nonrecursive corroboration pass: only known stages of the
            # chosen observed ingredient route, never propagation of guesses.
            anchors={token:value['stage'] for token,value in result.items()
                     if value.get('stage') and value.get('confidence') in ('medium','high')
                     and any(x.get('source') in ('curated_tier_family','curated_vanilla_progression','mod_landmark','source_progression')
                             for x in value.get('evidence',()))}
            for token,evidence in evidence_by_token.items():
                inputs=evidence.get('input_tokens') or ()
                known=[anchors[x] for x in inputs if x in anchors]
                if known and not evidence.get('cycle_detected'):
                    # The exact observed route is not necessarily the cheapest
                    # native route; the graph's lower-bound flag remains set.
                    updated={**evidence,'max_input_stage':max(known),'depth_is_lower_bound':True}
                    result[token]=estimate_stage(fields[token],catalog.catalogue.items[token][1],prices[token],updated)
            counts=Counter(str(value.get('stage') or 0) for value in result.values())
            confidence=Counter(value.get('confidence','unknown') for value in result.values())
            by_mod=defaultdict(Counter)
            for token,value in result.items():
                by_mod[catalog.catalogue.items[token][1]['mod']][str(value.get('stage') or 0)]+=1
            snapshot={'version':VERSION,'fingerprint':fingerprint,'items':result,
                      'counts':{str(i):counts.get(str(i),0) for i in range(8)},
                      'confidence_counts':dict(confidence),'stages':stages(),
                      'by_mod':{mod:{str(i):row.get(str(i),0) for i in range(8)} for mod,row in sorted(by_mod.items())},
                      'sources':sources,'price_revisions':revisions,
                      'catalogue_count':len(result),
                      'graph_evidence_count':sum(bool(graph.get(token,{}).get('recipe_count')) for token in result),
                      'indexed_recipe_count':len(catalog.ctx.storage.list_recipes()),
                      'documented_recipe_item_count':sum(bool(graph.get(token,{}).get('documented_recipe_count')) for token in result),
                      'sourced_band_count':sum(value.get('stage_band') is not None for value in result.values()),
                      'method':'Estimated progression from exact item semantics, documented tier and variant-family landmarks, prices and known recipe dependencies. Typical stage bands do not establish variant access or a verified in-game unlock order.'}
            snapshot['persisted']=_persist(path,snapshot)
        else:
            snapshot['persisted']=True
        # Retain identity-key objects to prevent Python id reuse on cache eviction.
        snapshot=_prepare_automatic(snapshot)
        _CACHE[key]=(snapshot,catalog.catalogue,catalog.semantics,catalog.recipes)
        _CACHE.move_to_end(key)
        while len(_CACHE)>3:
            _CACHE.popitem(last=False)
        return _with_manual_overrides(snapshot,catalog)


def _prepare_automatic(snapshot):
    """Enrich cached automatic rows once; persisted graph remains auto-only."""
    items=snapshot['items']
    for value in items.values():
        value.update(manual=False,revision=0,automatic_stage=value.get('stage'),
                     automatic_confidence=value.get('confidence'),source='automatic')
    return {**snapshot,'manual_count':0,
            'method':snapshot['method']+' Exact manual annotations override automatic estimates; automatic evidence is retained.'}


def _with_manual_overrides(snapshot,catalog):
    """Copy only affected records and adjust aggregates from the auto cache."""
    if not catalog.annotations:
        return snapshot
    labels={row['stage']:row for row in stages()}
    items=snapshot['items'].copy()
    counts=snapshot['counts'].copy()
    confidence=Counter(snapshot['confidence_counts'])
    by_mod=snapshot['by_mod'].copy()
    touched_mods=set()
    manual_count=0
    for token,annotation in catalog.annotations.items():
        value=items.get(token)
        if value is None:
            continue
        stage=annotation.get('progression_stage')
        result={**value,'revision':annotation.get('revision',0)}
        if stage is not None:
            manual_count+=1
            label=labels[stage]
            reason='Этап задан вручную администратором каталога.'
            result.update(stage=stage,stage_id=label['id'],label=label['label'],
                          label_ru=label['label_ru'],label_en=label['label_en'],
                          manual=True,source='manual_annotation',stage_band=None,confidence='unknown',
                          confidence_score=0,estimated=False,verified=False,
                          reasons=[reason],evidence=[{'source':'manual_annotation','reason':reason,'stage':stage}],
                          limitations=['Ручной выбор не доказывает условие разблокировки предмета.'],
                          method='Manual exact-item annotation',automatic=value)
            old_key,new_key=str(value.get('stage') or 0),str(stage)
            counts[old_key]-=1
            counts[new_key]+=1
            confidence[value['confidence']]-=1
            confidence[result['confidence']]+=1
            mod=catalog.catalogue.items[token][1]['mod']
            if mod not in touched_mods:
                by_mod[mod]=by_mod[mod].copy()
                touched_mods.add(mod)
            by_mod[mod][old_key]-=1
            by_mod[mod][new_key]+=1
        items[token]=result
    return {**snapshot,'items':items,'counts':counts,
            'confidence_counts':{k:v for k,v in confidence.items() if v},
            'by_mod':by_mod,'manual_count':manual_count}


def progression_info(snapshot):
    return {key:value for key,value in snapshot.items() if key!='items' and key!='fingerprint'}
