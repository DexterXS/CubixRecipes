"""Revision-controlled annotations stored separately from source item data."""
from __future__ import annotations
import json
import os
import tempfile
from pathlib import Path
from typing import Any
from app.services.item_price_store import _file_lock


class AnnotationConflict(ValueError):
    pass


class AnnotationStoreError(RuntimeError):
    pass


def default_annotation():
    return {'revision':0,'tags':[],'purpose':None,'local_notes':None,'rarity':None,'color':None,'form':None,'category':None,'material':None,'roles':None,'progression_stage':None}


def _optional_text(value, field, limit):
    if value is None:
        return None
    if not isinstance(value, str) or len(value) > limit or any(ord(c)<32 and c not in '\n\t' for c in value):
        raise ValueError(f'Invalid {field}')
    return value.strip() or None


def validate_annotation(payload):
    revision = payload.get('revision')
    if type(revision) is not int or revision < 0:
        raise ValueError('Invalid annotation revision')
    raw_tags = payload.get('tags')
    if not isinstance(raw_tags, list) or len(raw_tags)>30:
        raise ValueError('At most 30 tags are allowed')
    tags=[]
    for tag in raw_tags:
        value = _optional_text(tag, 'tag', 80)
        if not value or '\n' in value or '\t' in value:
            raise ValueError('Empty or invalid tag')
        if value not in tags:
            tags.append(value)
    roles=payload.get('roles')
    if roles is not None:
        if not isinstance(roles,list) or len(roles)>20:
            raise ValueError('At most 20 roles allowed')
        roles=list(dict.fromkeys(_optional_text(role,'role',80) for role in roles))
        if any(not role or '\n' in role or '\t' in role for role in roles):
            raise ValueError('Invalid role')
    stage=payload.get('progression_stage')
    if stage is not None and (type(stage) is not int or not 1<=stage<=7):
        raise ValueError('progression_stage must be 1–7 or null')
    return {'revision':revision,'tags':tags,'progression_stage':stage,
            'purpose':_optional_text(payload.get('purpose'),'purpose',1000),
            'local_notes':_optional_text(payload.get('local_notes'),'local_notes',2000),
            'rarity':_optional_text(payload.get('rarity'),'rarity',80),
            'color':_optional_text(payload.get('color'),'color',80),
            'form':_optional_text(payload.get('form'),'form',80),
            'category':_optional_text(payload.get('category'),'category',80),
            'material':_optional_text(payload.get('material'),'material',80),'roles':roles}


class ResourceAnnotationStore:
    def __init__(self, root: Path):
        self.path=Path(root)/'resource_annotations.json'

    def _read(self):
        if not self.path.exists():
            return {}
        try:
            values=json.loads(self.path.read_text(encoding='utf-8'))
            if not isinstance(values,dict) or len(values)>100_000:
                raise ValueError('Invalid store')
            return {key:validate_annotation(value) for key,value in values.items()}
        except (OSError,ValueError,TypeError,AttributeError) as exc:
            raise AnnotationStoreError('Resource annotations unavailable; refusing to overwrite') from exc

    def read(self):
        try:
            with _file_lock(self.path):
                return self._read()
        except OSError as exc:
            raise AnnotationStoreError('Resource annotations unavailable') from exc

    def save(self, raw, expected, annotation):
        if type(expected) is not int or expected<0:
            raise ValueError('expected_revision must be a non-negative integer')
        try:
            with _file_lock(self.path):
                records=self._read()
                if records.get(raw,default_annotation())['revision']!=expected:
                    raise AnnotationConflict('Annotation changed; reload before saving')
                if raw not in records and len(records)>=100_000:
                    raise ValueError('Annotation limit reached')
                normalized=validate_annotation({**records.get(raw,default_annotation()),**annotation,'revision':expected+1})
                records[raw]=normalized
                self.path.parent.mkdir(parents=True,exist_ok=True)
                fd, temp=tempfile.mkstemp(prefix='.resource_annotations.',suffix='.tmp',dir=self.path.parent)
                try:
                    with os.fdopen(fd,'w',encoding='utf-8') as out:
                        json.dump(records,out,ensure_ascii=False,separators=(',',':'))
                        out.flush(); os.fsync(out.fileno())
                    os.replace(temp,self.path)
                finally:
                    if os.path.exists(temp): os.unlink(temp)
                return normalized
        except OSError as exc:
            raise AnnotationStoreError('Resource annotations unavailable') from exc
