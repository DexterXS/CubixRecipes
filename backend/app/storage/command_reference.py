"""Global staff command reference, independent of game execution and recipe files."""
from __future__ import annotations

import json
import base64
import gzip
import hashlib
import io
import os
import re
import tempfile
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any

from app.services.item_price_store import _file_lock

STATUSES = {'log','documented','review','archive','verified'}
KINDS = {'command','inferred','examples'}
SCOPES = {'unknown','pc','mobile','both'}
MAX_ENTRIES = 3000
MAX_REQUEST_BYTES = 8_000_000

class ReferenceConflict(ValueError): pass
class ReferenceUnavailable(RuntimeError): pass

def text_field(value: Any, label: str, limit: int, required=False, multiline=False) -> str:
    if not isinstance(value, str) or len(value) > limit or (required and not value.strip()):
        raise ValueError(f'Некорректное поле: {label}')
    if any((ord(c)<32 and not (multiline and c in '\n\r\t')) or 0xD800<=ord(c)<=0xDFFF for c in value):
        raise ValueError(f'Недопустимый символ: {label}')
    return value.strip()

def strings(value: Any, label: str, limit=500, length=8192) -> list[str]:
    if not isinstance(value,list) or len(value)>limit: raise ValueError(f'Некорректный список: {label}')
    return list(dict.fromkeys(text_field(v,label,length,True,True) for v in value))

def validate_entry(value: Any) -> dict:
    if not isinstance(value,dict): raise ValueError('Карточка должна быть объектом')
    result={}
    result['id']=text_field(value.get('id'),'id',64,True)
    if not re.fullmatch(r'[A-Za-z0-9_-]+', result['id']): raise ValueError('Некорректный ID карточки')
    for key,limit in [('command',1024),('description',6000),('category',120),('subcategory',120),('notes',20000),('verifiedAt',40)]:
        result[key]=text_field(value.get(key,''),key,limit,key in {'command','category'},key in {'description','notes'})
    for key,choices in [('status',STATUSES),('kind',KINDS),('scope',SCOPES)]:
        v=value.get(key)
        if v not in choices: raise ValueError(f'Некорректное поле: {key}')
        result[key]=v
    if result['kind']!='examples' and not result['command'].startswith('/'):
        raise ValueError('Команда должна начинаться с /')
    if result['status']=='verified':
        if result['scope']=='unknown': raise ValueError('Подтверждённая команда требует указания сервера')
        try: date.fromisoformat(result['verifiedAt'])
        except ValueError as exc: raise ValueError('Подтверждённая команда требует дату проверки') from exc
    for key,limit,length in [('sources',2000,1024),('sourceRows',5000,100),('examples',3000,4096),('exampleWarnings',3000,4096)]:
        result[key]=strings(value.get(key,[]),key,limit,length)
    if set(result['exampleWarnings'])-set(result['examples']):
        raise ValueError('Предупреждения должны ссылаться на существующие примеры')
    return result

def validate_entries(raw: Any) -> list[dict]:
    if not isinstance(raw,list) or len(raw)>MAX_ENTRIES: raise ValueError('Некорректный размер базы')
    entries=[validate_entry(e) for e in raw]
    if len({e['id'] for e in entries})!=len(entries): raise ValueError('Дубли ID')
    # Two distinct overloads are allowed; exact identical syntax and scope are not.
    keys=[(e['command'],e['scope'],e['kind'], e['category'] if e['kind']=='examples' else '') for e in entries]
    if len(set(keys))!=len(keys): raise ValueError('Дубли одинакового синтаксиса и области применения')
    return entries

class CommandReferenceStore:
    def __init__(self, path: Path, seed: Path|None=None):
        self.path=Path(path);self.seed=Path(seed) if seed is not None else None

    def _read(self):
        try:
            path=self.path if self.path.is_file() else self.seed
            if path is None:
                return {'schemaVersion':1,'revision':0,'updatedAt':None,'entries':[],'audit':{}}
            raw=json.loads(path.read_text(encoding='utf-8'))
            if raw.get('schemaVersion')!=1 or type(raw.get('revision')) is not int or raw['revision']<0:
                raise ValueError('Invalid reference revision')
            return {'schemaVersion':1,'revision':raw['revision'],'updatedAt':raw.get('updatedAt'),
                    'entries':validate_entries(raw['entries']),'audit':raw.get('audit',{})}
        except (OSError,ValueError,TypeError,KeyError) as exc:
            raise ReferenceUnavailable('Справочник недоступен; существующая база не будет перезаписана.') from exc

    def read(self):
        try:
            with _file_lock(self.path): return self._read()
        except OSError as exc: raise ReferenceUnavailable('Хранилище справочника недоступно') from exc

    def change(self, expected: int, action: str, raw: Any):
        if type(expected) is not int or expected<0: raise ValueError('Некорректная ревизия')
        try:
            with _file_lock(self.path):
                current=self._read()
                if current['revision']!=expected: raise ReferenceConflict('База изменилась. Обновите справочник, чтобы не потерять чужие изменения.')
                entries=current['entries']
                if action=='upsert':
                    e=validate_entry(raw)
                    entries=[x for x in entries if x['id']!=e['id']]+[e]
                elif action=='archive':
                    if not isinstance(raw,str) or not any(x['id']==raw for x in entries): raise ValueError('Карточка не найдена')
                    entries=[{**x,'status':'archive'} if x['id']==raw else x for x in entries]
                elif action=='merge':
                    incoming=validate_entries(raw)
                    by_id={x['id']:x for x in entries};by_id.update({x['id']:x for x in incoming})
                    entries=list(by_id.values())
                else: raise ValueError('Неизвестная операция')
                updated={**current,'entries':validate_entries(entries),'revision':current['revision']+1,
                         'updatedAt':datetime.now(timezone.utc).isoformat()}
                self._write(updated)
                return updated
        except OSError as exc: raise ReferenceUnavailable('Хранилище справочника недоступно') from exc

    def _write(self,value):
        self.path.parent.mkdir(parents=True,exist_ok=True)
        fd,tmp=tempfile.mkstemp(prefix='.command_reference.',suffix='.tmp',dir=self.path.parent)
        try:
            with os.fdopen(fd,'w',encoding='utf-8') as stream:
                json.dump(value,stream,ensure_ascii=False,separators=(',',':'));stream.flush();os.fsync(stream.fileno())
            os.replace(tmp,self.path)
        finally:
            if os.path.exists(tmp): os.unlink(tmp)

def initialize_from_environment(admin_data_dir: Path) -> int | None:
    """One-time private seed via backend-only variables; never embeds staff data in source."""
    count_raw=os.environ.get('CUBIX_COMMAND_REFERENCE_IMPORT_COUNT')
    if not count_raw:
        return None
    directory=Path(admin_data_dir).resolve()
    if any(os.environ.get(key) for key in ('RAILWAY_PROJECT_ID','RAILWAY_SERVICE_ID','RAILWAY_ENVIRONMENT')):
        volume=Path(os.environ.get('RAILWAY_VOLUME_MOUNT_PATH') or '/data').resolve()
        if not volume.is_dir() or not directory.is_relative_to(volume):
            raise ReferenceUnavailable('Persistent command-reference storage unavailable')
    store=CommandReferenceStore(directory/'command_reference.json')
    with _file_lock(store.path):
        if store.path.exists():
            return None  # never overwrite a user-edited catalog
        try:
            count=int(count_raw)
            if not 1<=count<=32: raise ValueError('invalid chunk count')
            encoded=''.join(os.environ[f'CUBIX_COMMAND_REFERENCE_IMPORT_{i}'] for i in range(count))
            if len(encoded)>2_000_000: raise ValueError('seed too large')
            compressed=base64.b64decode(encoded,validate=True)
            with gzip.GzipFile(fileobj=io.BytesIO(compressed)) as stream:
                raw=stream.read(MAX_REQUEST_BYTES+1)
            if len(raw)>MAX_REQUEST_BYTES: raise ValueError('seed too large')
            if hashlib.sha256(raw).hexdigest()!=os.environ.get('CUBIX_COMMAND_REFERENCE_IMPORT_SHA256'):
                raise ValueError('seed checksum mismatch')
            data=json.loads(raw)
            entries=validate_entries(data['entries'])
            audit=data.get('audit',{})
            if data.get('schemaVersion')!=1 or not entries or not isinstance(audit,dict):
                raise ValueError('invalid seed')
            store._write({'schemaVersion':1,'revision':1,'updatedAt':datetime.now(timezone.utc).isoformat(),
                          'entries':entries,'audit':audit})
            return len(entries)
        except (ValueError,TypeError,KeyError,OSError) as exc:
            raise ReferenceUnavailable('Invalid private command-reference seed') from exc


def append_from_environment(admin_data_dir: Path) -> int | None:
    """Apply a private, append-only catalog update once; never replace staff edits."""
    raw=os.environ.get('CUBIX_COMMAND_REFERENCE_APPEND_JSON')
    if not raw:
        return None
    directory=Path(admin_data_dir).resolve()
    if any(os.environ.get(key) for key in ('RAILWAY_PROJECT_ID','RAILWAY_SERVICE_ID','RAILWAY_ENVIRONMENT')):
        volume=Path(os.environ.get('RAILWAY_VOLUME_MOUNT_PATH') or '/data').resolve()
        if not volume.is_dir() or not directory.is_relative_to(volume):
            raise ReferenceUnavailable('Persistent command-reference storage unavailable')
    store=CommandReferenceStore(directory/'command_reference.json')
    try:
        if len(raw.encode('utf-8'))>MAX_REQUEST_BYTES: raise ValueError('append too large')
        digest=hashlib.sha256(raw.encode('utf-8')).hexdigest()
        incoming=validate_entries(json.loads(raw))
        if not incoming: raise ValueError('empty append')
        with _file_lock(store.path):
            if not store.path.is_file(): raise ReferenceUnavailable('Existing reference required')
            current=store._read()
            audit=current['audit']
            applied=audit.get('privateAppendDigests',[])
            if not isinstance(applied,list): raise ValueError('invalid audit')
            if digest in applied: return None
            entries=current['entries']
            ids={e['id'] for e in entries}
            syntax={(e['command'].casefold(),e['kind'],e['scope']) for e in entries}
            additions=[]
            for e in incoming:
                key=(e['command'].casefold(),e['kind'],e['scope'])
                if e['id'] in ids or key in syntax:
                    raise ValueError('existing command conflict; use authenticated editor to reconcile')
                additions.append(e)
            updated={**current,'entries':validate_entries(entries+additions),
                     'revision':current['revision']+1,'updatedAt':datetime.now(timezone.utc).isoformat(),
                     'audit':{**audit,'privateAppendDigests':applied+[digest]}}
            store._write(updated)
            return len(additions)
    except (ValueError,TypeError,KeyError,OSError) as exc:
        raise ReferenceUnavailable('Invalid private command-reference append; existing data untouched') from exc
