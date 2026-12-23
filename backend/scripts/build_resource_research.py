"""Merge ordered, validated agent evidence batches into an immutable app asset.

Usage: PYTHONPATH=backend python backend/scripts/build_resource_research.py /path/to/group-files
The source batch files remain separate from this code; only validated facts are
shipped. Exact duplicate conflicts are reported and not silently overwritten.
"""
from __future__ import annotations
import argparse
import base64
import gzip
import json
from datetime import datetime,timezone
from pathlib import Path
from collections import Counter,defaultdict
from app.services.resource_research import validate_record, ResearchIndex, ASSET


def main():
    parser=argparse.ArgumentParser();parser.add_argument('directory',type=Path);args=parser.parse_args()
    grouped=defaultdict(list);rejected=[];summary={}
    for path in sorted(args.directory.glob('group[1-6]*.json')):
        if 'supplement' in path.stem: continue # private/unsourced supplements never ship in the public asset
        data=json.loads(path.read_text(encoding='utf-8'));rows=data.get('records',[]);summary[path.name]={'records':len(rows),'unresolved':len(data.get('unresolved',[]))}
        for row in rows:
            try:
                value=validate_record(row);grouped[(value['registry'],value['meta'])].append(value)
            except (TypeError,ValueError,KeyError) as error:rejected.append({'group':path.name,'registry':row.get('registry') if isinstance(row,dict) else None,'meta':row.get('meta') if isinstance(row,dict) else None,'reason':str(error)})
    records=[]
    for key,rows in grouped.items():
        # Server-specific firsthand documentation wins over upstream docs
        # where both explicitly address the identical item. Otherwise don't
        # choose between disagreeing source claims without review.
        scope=max((r['scope'] for r in rows),key={'upstream_reference':0,'upstream_1.7.10':1,'cubix':2}.get)
        preferred=[r for r in rows if r['scope']==scope];purposes={r['purpose'] for r in preferred}
        if len(purposes)>1:
            rejected.append({'registry':key[0],'meta':key[1],'reason':'conflicting researched descriptions'});continue
        value={**preferred[0], 'sources':list(dict.fromkeys(url for row in preferred for url in row['sources']))[:8],
               'tags':sorted({tag for row in preferred for tag in row['tags']})[:30],
               'variant_safe':all(row['variant_safe'] for row in preferred)}
        records.append(validate_record(value))
    records.sort(key=lambda r:(r['registry'].casefold(),r['registry'],r['meta'] if r['meta'] is not None else -1))
    if not records:raise SystemExit('No validated research facts, asset not replaced')
    ResearchIndex(records)
    payload={'schema':1,'reviewed_at':datetime.now(timezone.utc).isoformat(),'records':records}
    raw=json.dumps(payload,ensure_ascii=False,separators=(',',':'),sort_keys=True).encode()
    ASSET.parent.mkdir(parents=True,exist_ok=True);ASSET.write_bytes(base64.b64encode(gzip.compress(raw,compresslevel=9,mtime=0))+b'\n')
    report={'groups':summary,'validated':len(records),'rejected':rejected,'by_scope':dict(Counter(r['scope'] for r in records)), 'bytes':ASSET.stat().st_size}
    (args.directory/'merge-report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
    print(json.dumps({**report,'rejected':len(rejected)},ensure_ascii=False))


if __name__=='__main__':main()
