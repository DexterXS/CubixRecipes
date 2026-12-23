"""Reviewed, source-attributed item facts, separate from manual annotations.

The published asset is produced from offline research and cannot execute code
or change a recipe, price, or hand-authored annotation. Unknown and local
server-specific mechanics remain unverified unless independently sourced.
"""
from __future__ import annotations

import base64
import json
import re
import zlib
from collections import defaultdict
from functools import lru_cache
from pathlib import Path
from urllib.parse import urlsplit

ASSET=Path(__file__).resolve().parents[1]/'assets'/'resource_research_hitech.json.gz.b64'
REGISTRY=re.compile(r'^[A-Za-z0-9_|.-]+:[A-Za-z0-9_./-]+$')
TAG=re.compile(r'^[a-z][a-z0-9_]{0,30}:[a-z0-9][a-z0-9_.-]{0,63}$')
# Facts only. Do not silently overwrite lexical material/color/rarity axes with
# arbitrary tags. A source may establish a function or role without proving
# the physical material, price, or server drop rarity.
ALLOWED_TAG_GROUPS={'function','subtype','role','mechanic','system','craft_grid','interaction','use','effect','energy','process','machine','storage','tool','food','crop','network','tier','variant','species','utility','property','technology','feature','mechanics','mechanism','compatibility','state','set','dimension','progression','resource','geometry','fuel','category','form','material','color'}
MAX_COMPRESSED=4*1024*1024
MAX_UNCOMPRESSED=32*1024*1024
MAX_RECORDS=60_000


def _url(value):
    if not isinstance(value,str) or not 1<=len(value)<=700:return False
    try:
        u=urlsplit(value);return u.scheme=='https' and bool(u.hostname) and not u.username and not u.password and not any(c.isspace() for c in value)
    except ValueError:return False


def validate_record(row):
    if not isinstance(row,dict):raise ValueError('record must be an object')
    registry,meta=row.get('registry'),row.get('meta')
    if not isinstance(registry,str) or not REGISTRY.fullmatch(registry):raise ValueError('invalid registry')
    if meta is not None and (type(meta) is not int or not 0<=meta<=2147483647 or meta==32767):raise ValueError('invalid exact meta')
    safe=row.get('variant_safe') is True
    if meta is None and not safe:raise ValueError('wildcard facts require verified common function')
    purpose=row.get('purpose');sources=row.get('sources');scope=row.get('scope');evidence=row.get('evidence')
    if not isinstance(purpose,str) or not 5<=len(purpose.strip())<=350 or any(ord(c)<32 for c in purpose):raise ValueError('invalid concise description')
    if not isinstance(sources,list) or not 1<=len(sources)<=8 or not all(_url(url) for url in sources):raise ValueError('missing or unsafe evidence URLs')
    if scope not in ('upstream_1.7.10','cubix','upstream_reference'):raise ValueError('unverified source scope')
    if not isinstance(evidence,str) or not 4<=len(evidence.strip())<=500:raise ValueError('missing evidence summary')
    tags=row.get('tags',[])
    if not isinstance(tags,list) or len(tags)>30:raise ValueError('invalid tags')
    tags=sorted({tag for tag in tags if isinstance(tag,str) and TAG.fullmatch(tag) and tag.split(':',1)[0] in ALLOWED_TAG_GROUPS})
    return {'registry':registry,'meta':meta,'purpose':purpose.strip(),'tags':tags,'sources':list(dict.fromkeys(sources)),
            'evidence':evidence.strip(),'scope':scope,'variant_safe':safe}


class ResearchIndex:
    def __init__(self,records=(),reviewed_at=None):
        self.exact={};self.folded=defaultdict(set);self.reviewed_at=reviewed_at
        for row in records:
            record=validate_record(row);key=(record['registry'],record['meta'])
            if key in self.exact:raise ValueError(f'duplicate researched identity {key}')
            self.exact[key]=record;self.folded[record['registry'].casefold()].add(record['registry'])

    def find(self,entry,unique_registry=True):
        registry=entry.canonical_key
        # Registry casing may differ in docs; only fold if actual catalogue
        # and curated data both contain a unique identity.
        if (registry,entry.meta) not in self.exact and (registry,None) not in self.exact and unique_registry:
            options=self.folded.get(registry.casefold(),())
            if len(options)==1:registry=next(iter(options))
        fact=self.exact.get((registry,entry.meta)) or self.exact.get((registry,None))
        if fact and (getattr(entry,'has_nbt',False) or getattr(entry,'nbt_raw',None)) and not fact['variant_safe']:
            return None
        return fact

    def apply(self,base,entry,unique_registry=True):
        fact=self.find(entry,unique_registry)
        if not fact:return base
        tags=set(base['tags']);roles=set(base['roles']);provenance=dict(base['provenance'])
        # Exact source facts take precedence over lexical guesses for a
        # single unambiguous semantic property; the manual overlay is applied
        # later and remains authoritative. Never infer rarity from sources
        # providing only item function or visual appearance.
        source='upstream item documentation; current version unverified' if fact['scope']=='upstream_reference' else 'source-verified item documentation'
        fields={}
        for name in ('category','material','form'):
            evidence_values={tag.split(':',1)[1] for tag in fact['tags'] if tag.startswith(name+':')}
            if len(evidence_values)==1:
                value=next(iter(evidence_values));fields[name]=value
                tags={tag for tag in tags if not tag.startswith(name+':')}
                tags.add(f'{name}:{value}');provenance[name]=source
        for tag in fact['tags']:
            group,value=tag.split(':',1)
            if group in {'category','material','form','color'}:continue
            tags.add(tag)
            if group=='role':roles.add(value)
        provenance['purpose']=source
        provenance['research_tags']=source
        if roles!=set(base['roles']):provenance['roles']='inferred + source-verified item documentation' if fact['scope']!='upstream_reference' else source
        result={**base,**fields,'purpose':fact['purpose'],'roles':sorted(roles),'tags':sorted(tags),'provenance':provenance,
                'research':{k:fact[k] for k in ('purpose','sources','scope','evidence','tags')}}
        return result


_EMPTY=ResearchIndex()
@lru_cache(maxsize=2)
def _load(marker):
    del marker
    if ASSET.stat().st_size>MAX_COMPRESSED*2:raise ValueError('research asset too large')
    compressed=base64.b64decode(ASSET.read_bytes().strip(),validate=True)
    if len(compressed)>MAX_COMPRESSED:raise ValueError('research asset compressed limit exceeded')
    decoder=zlib.decompressobj(16+zlib.MAX_WBITS)
    raw=decoder.decompress(compressed,MAX_UNCOMPRESSED+1)
    if len(raw)>MAX_UNCOMPRESSED or not decoder.eof or decoder.unconsumed_tail:raise ValueError('research asset exceeds bounds')
    data=json.loads(raw)
    if data.get('schema')!=1 or not isinstance(data.get('records'),list) or len(data['records'])>MAX_RECORDS:raise ValueError('invalid research asset schema')
    return ResearchIndex(data['records'],data.get('reviewed_at'))


def research_marker(context):
    if getattr(context,'server_id',None)!='hitech':return None
    try:
        stat=ASSET.stat();return (stat.st_mtime_ns,stat.st_size)
    except OSError:return None


def research_index(context,marker):
    if getattr(context,'server_id',None)!='hitech' or not marker:return _EMPTY
    try:return _load(marker)
    except (OSError,ValueError,TypeError,KeyError,zlib.error):return _EMPTY
