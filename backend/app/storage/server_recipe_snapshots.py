"""Append-only observed Minecraft recipe snapshots, isolated per server.

No managed .zs scripts are read or written by this store. The current pointer
only advances after a complete, newer, transactionally validated snapshot.
"""
from __future__ import annotations

import hashlib
import json
import math
import os
import re
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

MAX_RECIPES=200_000
MAX_RECIPE_BYTES=256*1024
MAX_BATCH_BYTES=500*1024
SOURCE_RE=re.compile(r'[A-Za-z0-9_|.-]+:[A-Za-z0-9_./-]+')
ID_RE=re.compile(r'[A-Za-z0-9._:-]{1,128}')
COVERAGE=(
    'Observed current game snapshots only. Source minecraft:crafting is registered; native/special workbench '
    'managers are not inferred. detailsAvailable=false means composition is unavailable; a missing detail is '
    'not an empty recipe. Site output match compares exact registry/meta/count only, not NBT, layout or input equivalence. '
    'Dynamic zero-count or absent outputs cannot be compared to site outputs. Managed website scripts remain separate and are never deleted or changed by snapshot sync.'
)


class SnapshotConflict(ValueError):
    pass


class SnapshotStorageError(RuntimeError):
    pass


def registered_sources():
    explicit=os.environ.get('CUBIX_SERVER_RECIPE_SOURCES','')
    return {'minecraft:crafting'} | {value.strip() for value in explicit.split(',') if SOURCE_RE.fullmatch(value.strip())}


def _id(value,label):
    if not isinstance(value,str) or not ID_RE.fullmatch(value):
        raise ValueError(f'Invalid {label}')
    return value


def _source(value):
    if not isinstance(value,str) or value not in registered_sources():
        raise ValueError('Recipe source is not registered')
    return value


def _observed(value):
    if not isinstance(value,str) or len(value)>64:
        raise ValueError('observed_at requires an ISO 8601 timestamp')
    try:
        dt=datetime.fromisoformat(value.replace('Z','+00:00'))
        if dt.tzinfo is None: raise ValueError()
        return dt.astimezone(timezone.utc).isoformat(timespec='microseconds')
    except (ValueError,OverflowError) as exc:
        raise ValueError('observed_at requires a timezone-aware ISO 8601 timestamp') from exc


def _now():
    return datetime.now(timezone.utc).isoformat(timespec='microseconds')


def _json(value):
    try:
        result=json.dumps(value,ensure_ascii=False,sort_keys=True,separators=(',',':'),allow_nan=False)
        size=len(result.encode('utf-8'))
    except (ValueError,TypeError,UnicodeError,RecursionError) as exc:
        raise ValueError('Invalid recipe JSON') from exc
    return result,size


def _check_stack(value):
    if not isinstance(value,dict):
        raise ValueError('Recipe stack must be an object')
    name=value.get('delegate')
    damage=value.get('damage')
    count=value.get('count')
    if not isinstance(name,str) or len(name)>256 or not SOURCE_RE.fullmatch(name):
        raise ValueError('Recipe stack requires a registry ID')
    if type(damage) is not int or not 0<=damage<=2_147_483_647:
        raise ValueError('Invalid recipe stack damage')
    if type(count) is not int or not 0<=count<=1_000_000_000:
        raise ValueError('Invalid recipe stack count')
    if 'tag' in value and value['tag'] is not None and not isinstance(value['tag'],dict):
        raise ValueError('Recipe stack tag must be an object')
    # Preserve NBT exactly, including compressedNbt; never decode data.


def _validate_recipe(recipe,source,detail=False):
    if not isinstance(recipe,dict): raise ValueError('Recipe must be an object')
    uid=_id(recipe.get('id'),'recipe ID')
    if recipe.get('source')!=source:
        raise ValueError('Recipe source must match the run source')
    for key in ('type','layout','handlerClass'):
        value=recipe.get(key)
        if not isinstance(value,str) or not value.strip() or len(value)>512:
            raise ValueError(f'Recipe requires {key}')
    available=recipe.get('detailsAvailable')
    if type(available) is not bool:
        raise ValueError('detailsAvailable must be a boolean')
    outputs=recipe.get('outputs')
    if not isinstance(outputs,list) or len(outputs)>100:
        raise ValueError('Recipe outputs must be a bounded list')
    for output in outputs:
        if not isinstance(output,dict):
            raise ValueError('Invalid recipe output')
        _check_stack(output.get('stack'))
        chance=output.get('chance')
        if type(chance) not in (int,float) or not 0<=chance<=1 or not math.isfinite(chance):
            raise ValueError('Invalid recipe output chance')
    if recipe.get('result') is not None:
        _check_stack(recipe['result'])
    if detail:
        if not available:
            raise ValueError('Unavailable composition must never be stored as recipe detail')
        ingredients=recipe.get('ingredients')
        if not isinstance(ingredients,list) or len(ingredients)>1000:
            raise ValueError('Detail requires bounded ingredients list')
        for ingredient in ingredients:
            if ingredient is None: continue
            if not isinstance(ingredient,dict) or not isinstance(ingredient.get('alternatives'),list):
                raise ValueError('Invalid ingredient alternatives')
            for stack in ingredient['alternatives']:
                _check_stack(stack)
            if 'fluidAlternatives' in ingredient and not isinstance(ingredient['fluidAlternatives'],list):
                raise ValueError('Invalid fluid alternatives')
        if recipe['layout']=='shaped':
            width,height=recipe.get('width'),recipe.get('height')
            if type(width) is not int or type(height) is not int or not 1<=width<=100 or not 1<=height<=100 or width*height!=len(ingredients):
                raise ValueError('Shaped detail dimensions do not match ingredient slots')
    result,size=_json(recipe)
    if size>MAX_RECIPE_BYTES:
        raise ValueError('Recipe record exceeds size limit')
    return uid,result,size


_SCHEMA="""
CREATE TABLE IF NOT EXISTS runs (
 run_id TEXT PRIMARY KEY, source TEXT NOT NULL, observed_at TEXT NOT NULL,
 expected_total INTEGER NOT NULL, finalized_at TEXT
);
CREATE TABLE IF NOT EXISTS pages (
 run_id TEXT NOT NULL REFERENCES runs(run_id), page_offset INTEGER NOT NULL,
 count INTEGER NOT NULL, digest TEXT NOT NULL, PRIMARY KEY(run_id,page_offset)
);
CREATE TABLE IF NOT EXISTS records (
 run_id TEXT NOT NULL REFERENCES runs(run_id), id TEXT NOT NULL, row_offset INTEGER NOT NULL,
 summary TEXT NOT NULL, details_available INTEGER NOT NULL, detail TEXT,
 PRIMARY KEY(run_id,id), UNIQUE(run_id,row_offset)
);
CREATE TABLE IF NOT EXISTS output_refs (
 run_id TEXT NOT NULL, id TEXT NOT NULL, registry TEXT NOT NULL, registry_fold TEXT NOT NULL,
 damage INTEGER NOT NULL, count INTEGER NOT NULL,
 PRIMARY KEY(run_id,id,registry,damage,count),
 FOREIGN KEY(run_id,id) REFERENCES records(run_id,id)
);
CREATE INDEX IF NOT EXISTS output_ref_lookup ON output_refs(registry_fold,damage,run_id);
CREATE TABLE IF NOT EXISTS current_snapshots (
 source TEXT PRIMARY KEY, run_id TEXT NOT NULL REFERENCES runs(run_id)
);
CREATE INDEX IF NOT EXISTS runs_observed ON runs(source,observed_at);
"""


class ServerRecipeSnapshotStore:
    def __init__(self,admin_data_dir:Path):
        parent=Path(admin_data_dir).resolve()
        if any(os.environ.get(key) for key in ('RAILWAY_PROJECT_ID','RAILWAY_SERVICE_ID','RAILWAY_ENVIRONMENT')):
            volume=Path(os.environ.get('RAILWAY_VOLUME_MOUNT_PATH') or '/data').resolve()
            if not volume.is_dir() or not parent.is_relative_to(volume):
                raise SnapshotStorageError('Persistent snapshot volume unavailable')
        self.path=parent/'server_recipe_snapshots.sqlite3'

    @contextmanager
    def _db(self,write=False):
        db=None
        try:
            if write:
                self.path.parent.mkdir(parents=True,exist_ok=True)
                db=sqlite3.connect(self.path,timeout=15)
                db.execute('PRAGMA foreign_keys=ON')
                db.executescript(_SCHEMA)
                db.execute('BEGIN IMMEDIATE')
            elif self.path.exists():
                db=sqlite3.connect(self.path.as_uri()+'?mode=ro',uri=True,timeout=15)
                db.execute('PRAGMA query_only=ON')
                db.execute('BEGIN')
            else:
                yield None
                return
            db.row_factory=sqlite3.Row
            yield db
            if write: db.commit()
        except sqlite3.IntegrityError as exc:
            if db is not None: db.rollback()
            raise SnapshotConflict('Duplicate recipe ID or overlapping snapshot row') from exc
        except (sqlite3.Error,OSError) as exc:
            if db is not None: db.rollback()
            raise SnapshotStorageError('Server recipe snapshot storage unavailable') from exc
        except BaseException:
            if db is not None: db.rollback()
            raise
        finally:
            if db is not None: db.close()

    @staticmethod
    def _run(db,run_id):
        row=db.execute('SELECT * FROM runs WHERE run_id=?',(run_id,)).fetchone() if db else None
        if row is None: raise KeyError('Snapshot run not found')
        return row

    @staticmethod
    def _status(db,run):
        received,available,stored=db.execute(
            'SELECT COUNT(*),COALESCE(SUM(details_available),0),COUNT(detail) FROM records WHERE run_id=?',
            (run['run_id'],)).fetchone()
        current=db.execute('SELECT run_id FROM current_snapshots WHERE source=?',(run['source'],)).fetchone()
        return {**dict(run),'received':received,'details_available':available,'details_stored':stored,
                'uninspectable':received-available,'complete':received==run['expected_total'],
                'current':bool(current and current['run_id']==run['run_id'])}

    def status(self,run_id=None):
        with self._db() as db:
            if db is None:
                if run_id is not None: raise KeyError('Snapshot run not found')
                return {'sources':[],'runs':[],'registered_sources':sorted(registered_sources()),'coverage':COVERAGE}
            current=db.execute('SELECT r.* FROM current_snapshots c JOIN runs r ON r.run_id=c.run_id ORDER BY r.source').fetchall()
            recent=db.execute('SELECT * FROM runs ORDER BY observed_at DESC,run_id LIMIT 30').fetchall()
            result={'sources':[self._status(db,run) for run in current],
                    'runs':[self._status(db,run) for run in recent],
                    'registered_sources':sorted(registered_sources()),'coverage':COVERAGE}
            if run_id is not None: result['run']=self._status(db,self._run(db,_id(run_id,'run ID')))
            return result

    def append_batch(self,run_id,source,observed_at,expected_total,offset,recipes):
        run_id=_id(run_id,'run ID');source=_source(source);observed_at=_observed(observed_at)
        if type(expected_total) is not int or not 1<=expected_total<=MAX_RECIPES: raise ValueError('Invalid expected_total')
        if type(offset) is not int or offset<0 or not isinstance(recipes,list) or not 1<=len(recipes)<=100 or offset+len(recipes)>expected_total:
            raise ValueError('Invalid snapshot page bounds')
        rows=[_validate_recipe(recipe,source) for recipe in recipes]
        if sum(row[2] for row in rows)>MAX_BATCH_BYTES: raise ValueError('Snapshot page exceeds size limit')
        if len({row[0] for row in rows})!=len(rows): raise SnapshotConflict('Duplicate recipe ID in page')
        digest=hashlib.sha256('\n'.join(row[1] for row in rows).encode()).hexdigest()
        with self._db(write=True) as db:
            existing=db.execute('SELECT * FROM runs WHERE run_id=?',(run_id,)).fetchone()
            if existing is None:
                db.execute('INSERT INTO runs(run_id,source,observed_at,expected_total) VALUES(?,?,?,?)',(run_id,source,observed_at,expected_total))
                existing=self._run(db,run_id)
            if (existing['source'],existing['observed_at'],existing['expected_total'])!=(source,observed_at,expected_total):
                raise SnapshotConflict('Run source, observation time or total changed')
            page=db.execute('SELECT count,digest FROM pages WHERE run_id=? AND page_offset=?',(run_id,offset)).fetchone()
            if page:
                if (page['count'],page['digest'])!=(len(rows),digest): raise SnapshotConflict('Snapshot page changed')
                return self._status(db,existing)
            if existing['finalized_at']: raise SnapshotConflict('Finalized snapshot pages are immutable')
            db.execute('INSERT INTO pages VALUES(?,?,?,?)',(run_id,offset,len(rows),digest))
            db.executemany('INSERT INTO records(run_id,id,row_offset,summary,details_available) VALUES(?,?,?,?,?)',[
                (run_id,uid,offset+i,encoded,int(recipes[i]['detailsAvailable'])) for i,(uid,encoded,_) in enumerate(rows)])
            output_rows=set()
            for recipe in recipes:
                stacks=[output['stack'] for output in recipe['outputs']]
                if not stacks and recipe.get('result'): stacks=[recipe['result']]
                for stack in stacks:
                    if stack['count']==0: continue  # Dynamic observed placeholder, not a crafted output.
                    registry=stack['delegate']
                    output_rows.add((run_id,recipe['id'],registry,registry.casefold(),stack['damage'],stack['count']))
            db.executemany('INSERT INTO output_refs VALUES(?,?,?,?,?,?)',output_rows)
            return self._status(db,existing)

    def finalize(self,run_id):
        run_id=_id(run_id,'run ID')
        with self._db(write=True) as db:
            run=self._run(db,run_id)
            if run['finalized_at']:
                return self._status(db,run)
            position=0
            for page in db.execute('SELECT page_offset,count FROM pages WHERE run_id=? ORDER BY page_offset',(run_id,)):
                if page['page_offset']!=position: raise SnapshotConflict('Snapshot pages are not contiguous')
                position+=page['count']
            if position!=run['expected_total'] or self._status(db,run)['received']!=run['expected_total']:
                raise SnapshotConflict('Snapshot is incomplete')
            current=db.execute('SELECT r.* FROM current_snapshots c JOIN runs r ON r.run_id=c.run_id WHERE c.source=?',(run['source'],)).fetchone()
            if current and current['observed_at']>=run['observed_at']:
                raise SnapshotConflict('A newer or equally recent snapshot is already current')
            db.execute('UPDATE runs SET finalized_at=? WHERE run_id=?',(_now(),run_id))
            db.execute('INSERT INTO current_snapshots(source,run_id) VALUES(?,?) ON CONFLICT(source) DO UPDATE SET run_id=excluded.run_id',(run['source'],run_id))
            return self._status(db,self._run(db,run_id))

    def append_details(self,run_id,recipes):
        run_id=_id(run_id,'run ID')
        if not isinstance(recipes,list) or not 1<=len(recipes)<=30: raise ValueError('Invalid detail batch size')
        with self._db(write=True) as db:
            run=self._run(db,run_id)
            rows=[_validate_recipe(recipe,run['source'],detail=True) for recipe in recipes]
            if sum(row[2] for row in rows)>MAX_BATCH_BYTES: raise ValueError('Detail page exceeds size limit')
            if len({row[0] for row in rows})!=len(rows): raise SnapshotConflict('Duplicate detail recipe ID in batch')
            for i,(uid,encoded,_) in enumerate(rows):
                record=db.execute('SELECT summary,detail,details_available,row_offset FROM records WHERE run_id=? AND id=?',(run_id,uid)).fetchone()
                if record is None: raise KeyError('Detail has no matching summary in this run')
                if not record['details_available']: raise SnapshotConflict('Summary reports composition unavailable')
                summary=json.loads(record['summary'])
                raw=recipes[i]
                if run['source']=='minecraft:crafting' and 'sourceIndex' in raw and (type(raw['sourceIndex']) is not int or raw['sourceIndex']!=record['row_offset']):
                    raise SnapshotConflict('Detail source index differs from observed summary row; game catalogue may have changed')
                if any(raw.get(field)!=summary.get(field) for field in ('source','type','layout','handlerClass','outputs','result','detailsAvailable')) or ('station' in summary and raw.get('station')!=summary['station']):
                    raise SnapshotConflict('Detail differs from matching summary')
                if record['detail'] is not None:
                    if record['detail']!=encoded: raise SnapshotConflict('Existing detail differs; use a new observed run')
                    continue
                db.execute('UPDATE records SET detail=? WHERE run_id=? AND id=?',(encoded,run_id,uid))
            return self._status(db,run)

    def records(self,source=''):
        if source: _source(source)
        with self._db() as db:
            if db is None: return
            query=('SELECT r.run_id,r.id,r.summary,r.detail IS NOT NULL AS has_detail FROM records r '
                   'JOIN current_snapshots c ON c.run_id=r.run_id')
            args=()
            if source: query+=' WHERE c.source=?';args=(source,)
            query+=' ORDER BY c.source,r.row_offset'
            for row in db.execute(query,args):
                yield row['run_id'],json.loads(row['summary']),bool(row['has_detail'])

    def detail(self,run_id,id):
        run_id=_id(run_id,'run ID');id=_id(id,'recipe ID')
        with self._db() as db:
            record=db.execute('SELECT summary,detail FROM records WHERE run_id=? AND id=?',(run_id,id)).fetchone() if db else None
            if record is None: raise KeyError('Recipe not found in snapshot')
            return {'run_id':run_id,'id':id,'summary':json.loads(record['summary']),
                    'detail':json.loads(record['detail']) if record['detail'] is not None else None,
                    'has_detail':record['detail'] is not None}

    def output_counts(self, identities):
        """One read transaction for a bounded NEI page; None means no reliable snapshot.

        Keys are (registry, damage, optional count). The existing indexed output
        table is used without parsing recipe JSON or touching cloud recipes.
        """
        identities=list(dict.fromkeys(identities))
        if len(identities)>300: raise ValueError('Too many output identities')
        totals={key:None for key in identities}
        with self._db() as db:
            if db is None or not db.execute('SELECT 1 FROM current_snapshots LIMIT 1').fetchone():
                return totals
            for registry,damage,count in identities:
                rows=db.execute('SELECT DISTINCT o.registry FROM output_refs o JOIN current_snapshots c ON c.run_id=o.run_id WHERE o.registry_fold=?',(registry.casefold(),)).fetchall()
                variants={row[0] for row in rows}
                actual=registry if registry in variants else (next(iter(variants)) if len(variants)==1 else None)
                if actual is None:
                    if not variants:totals[(registry,damage,count)]=0
                    continue
                args=[registry.casefold(),actual,damage]
                clause='WHERE o.registry_fold=? AND o.registry=? AND o.damage=?'
                if count is not None:
                    clause+=' AND o.count=?';args.append(count)
                totals[(registry,damage,count)]=db.execute('SELECT COUNT(*) FROM (SELECT DISTINCT o.run_id,o.id FROM output_refs o JOIN current_snapshots c ON c.run_id=o.run_id '+clause+')',args).fetchone()[0]
            return totals

    def output_candidates(self,registry,damage,count=None,limit=20):
        """Read indexed output identities; no recipe-composition comparison."""
        result={'total':0,'items':[],'sources':[],'match_scope':'Exact registry/meta (and output count if requested); NBT and ingredients not compared.', 'coverage':COVERAGE}
        with self._db() as db:
            if db is None: return result
            result['sources']=[dict(x) for x in db.execute(
                'SELECT r.run_id,r.source,r.observed_at,r.expected_total FROM current_snapshots c JOIN runs r ON r.run_id=c.run_id ORDER BY r.source')]
            variants=[x[0] for x in db.execute('SELECT DISTINCT o.registry FROM output_refs o JOIN current_snapshots c ON c.run_id=o.run_id WHERE o.registry_fold=?',(registry.casefold(),))]
            if registry not in variants:
                if len(variants)!=1:
                    if variants: result['reason']='Ambiguous registry name case'
                    return result
                registry=variants[0]
            args=[registry.casefold(),registry,damage]
            filter_sql='WHERE o.registry_fold=? AND o.registry=? AND o.damage=?'
            if count is not None:
                filter_sql+=' AND o.count=?';args.append(count)
            cte=('WITH matches AS (SELECT DISTINCT o.run_id,o.id FROM output_refs o JOIN current_snapshots c ON c.run_id=o.run_id '+filter_sql+') ')
            result['total']=db.execute(cte+'SELECT COUNT(*) FROM matches',args).fetchone()[0]
            if limit:
                matches=db.execute(cte+'SELECT r.run_id,r.summary,r.detail IS NOT NULL AS has_detail FROM matches m JOIN records r ON r.run_id=m.run_id AND r.id=m.id ORDER BY r.run_id,r.row_offset LIMIT ?',(*args,limit))
                result['items']=[{**json.loads(row['summary']),'run_id':row['run_id'],'has_detail':bool(row['has_detail'])} for row in matches]
            return result
