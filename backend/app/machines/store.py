"""Transactional server-scoped mechanism catalog.

Catalog documents are website data, separate from the Minecraft scripts tree.
Writes use a cross-process file lock, optimistic revisions and atomic replace.
"""
from __future__ import annotations

from datetime import datetime, timezone
import json
import os
from pathlib import Path
import re
import tempfile
from typing import Any
from uuid import uuid4

from app.machines.model import (
    MAX_STORE_BYTES, MAX_TEMPLATES, MAX_RECIPES, MachineValidationError, identifier, revision,
    validate_adapter_binding, validate_recipe, validate_records, validate_template,
)
from app.services.item_price_store import _file_lock


class MachineConflict(ValueError):
    """The catalog or its selected record has changed."""


class MachineStoreError(RuntimeError):
    """Persistent storage is missing or unreadable."""


def store_for_context(context: Any) -> MachineCatalogStore:
    if context is None or not getattr(context,'admin_data_dir',None):
        raise MachineStoreError('Контекст сервера отсутствует')
    directory=Path(context.admin_data_dir).resolve()
    if any(os.environ.get(key) for key in ('RAILWAY_PROJECT_ID','RAILWAY_SERVICE_ID','RAILWAY_ENVIRONMENT')):
        volume=Path(os.environ.get('RAILWAY_VOLUME_MOUNT_PATH') or '/data').resolve()
        if not volume.is_dir() or not directory.is_relative_to(volume):
            raise MachineStoreError('Постоянное облачное хранилище механизмов недоступно')
    return MachineCatalogStore(directory/'machine_catalog.json')


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _empty() -> dict:
    return {'schemaVersion':1,'revision':0,'updatedAt':None,'templates':[],'recipes':[]}


def _exact(value: Any, keys: set[str], label: str) -> dict:
    if not isinstance(value,dict) or set(value)!=keys:
        raise MachineValidationError(f'Некорректная операция: {label}')
    return value


def _strict_pairs(pairs):
    result={}
    for key,value in pairs:
        if key in result:
            raise ValueError('duplicate key')
        result[key]=value
    return result


def _lookup(rows: list[dict], record_id: Any, expected: Any) -> tuple[int,dict]:
    record_id=identifier(record_id)
    rev=revision(expected)
    for i,row in enumerate(rows):
        if row['id']==record_id:
            if row['revision']!=rev:
                raise MachineConflict('Запись изменилась. Обновите редактор.')
            return i,row
    raise MachineConflict('Запись не найдена. Обновите редактор.')


def _new_id(rows: list[dict]) -> str:
    taken={r['id'] for r in rows}
    while True:
        candidate=uuid4().hex
        if candidate not in taken:
            return candidate


def validate_legacy_cleanup_ids(value: Any) -> list[str]:
    """Accept only the deterministic ID form emitted by the legacy importer."""
    if not isinstance(value,list) or not 1<=len(value)<=MAX_TEMPLATES:
        raise MachineValidationError('Invalid legacy cleanup selection')
    if any(not isinstance(x,str) or not re.fullmatch(r'legacy_[0-9a-f]{24}',x) for x in value):
        raise MachineValidationError('Invalid legacy cleanup ID')
    if len(set(value))!=len(value):
        raise MachineValidationError('Duplicate legacy cleanup ID')
    return list(value)


def _recipe_schema(template: dict) -> dict:
    """The declaration that controls recipe interpretation, excluding display geometry."""
    return {
        'modId':template['modId'],'status':template['status'],'adapter':template['adapter'],
        'slots':[{k:v for k,v in s.items() if k not in {'label','x','y'}} for s in template['slots']],
    }


def _binding_changed(old: dict, new: dict) -> bool:
    # Missing and explicit null have different presentation semantics.
    absent=object()
    return old.get('machineItem',absent)!=new.get('machineItem',absent)


class MachineCatalogStore:
    def __init__(self,path: Path):
        self.path=Path(path)

    def _read(self) -> dict:
        if self.path.is_symlink():
            raise MachineStoreError('Недопустимый путь каталога механизмов')
        if not self.path.exists():
            return _empty()
        try:
            if not self.path.is_file() or self.path.stat().st_size>MAX_STORE_BYTES:
                raise ValueError('invalid catalog file')
            raw=json.loads(self.path.read_text(encoding='utf-8'),object_pairs_hook=_strict_pairs)
            _exact(raw,{'schemaVersion','revision','updatedAt','templates','recipes'},'catalog')
            if type(raw['schemaVersion']) is not int or raw['schemaVersion']!=1:
                raise ValueError('unsupported schema')
            rev=revision(raw['revision'],allow_zero=True)
            stamp=raw['updatedAt']
            if stamp is not None and (not isinstance(stamp,str) or datetime.fromisoformat(stamp).tzinfo is None):
                raise ValueError('invalid timestamp')
            ts,rs=validate_records(raw['templates'],raw['recipes'])
            return {'schemaVersion':1,'revision':rev,'updatedAt':stamp,'templates':ts,'recipes':rs}
        except (OSError,ValueError,TypeError,KeyError,UnicodeError,RecursionError) as exc:
            raise MachineStoreError('Каталог механизмов повреждён; перезапись запрещена') from exc

    def read(self) -> dict:
        try:
            with _file_lock(self.path):
                return self._read()
        except OSError as exc:
            raise MachineStoreError('Хранилище механизмов недоступно') from exc

    def change(self, expected: int, action: str, raw: Any) -> dict:
        expected=revision(expected,allow_zero=True)
        try:
            with _file_lock(self.path):
                current=self._read()
                if current['revision']!=expected:
                    raise MachineConflict('Каталог изменился. Обновите страницу, чтобы не потерять чужие изменения.')
                templates=current['templates'];recipes=current['recipes']
                by_id={t['id']:t for t in templates}

                if action=='createTemplate':
                    t=validate_template(raw,require_identity=False)
                    t.update(id=_new_id(templates),revision=1)
                    validate_adapter_binding(t)
                    templates.append(t)

                elif action=='updateTemplate':
                    t=validate_template(raw)
                    index,old=_lookup(templates,t['id'],t['revision'])
                    validate_adapter_binding(t)
                    if t==old:
                        return current
                    new_revision=revision(old['revision']+1)
                    templates[index]={**t,'revision':new_revision}
                    if (_recipe_schema(old)==_recipe_schema(t)
                        and (_binding_changed(old,t)
                             or (old['name']==t['name'] and old['description']==t['description']))):
                        # This is presentation-only geometry, labels or icon metadata, not a new machine
                        # recipe schema. Keep every currently bound recipe
                        # usable, but preserve already stale drafts. The
                        # template revision still advances to protect CAS and
                        # private version-1 legacy archival safeguards.
                        recipes=[
                            {**r,'templateRevision':new_revision}
                            if r['templateId']==t['id'] and r['templateRevision']==old['revision']
                            else r for r in recipes
                        ]
                    # Genuine schema edits still require an explicit rebind.

                elif action=='archiveTemplate':
                    data=_exact(raw,{'id','revision'},action)
                    index,old=_lookup(templates,data['id'],data['revision'])
                    templates[index]={**old,'status':'archived','revision':revision(old['revision']+1)}

                elif action in {'createRecipe','updateRecipe'}:
                    if not isinstance(raw,dict): raise MachineValidationError('Рецепт должен быть объектом')
                    template_id=identifier(raw.get('templateId'),'template')
                    pinned=revision(raw.get('templateRevision'))
                    target=by_id.get(template_id)
                    if target is None:
                        raise MachineValidationError('Механизм рецепта отсутствует')
                    if target['status']!='active':
                        raise MachineConflict('Механизм в архиве. Сначала восстановите его.')
                    if pinned!=target['revision']:
                        raise MachineConflict('Ревизия механизма изменилась. Перепривяжите рецепт.')
                    r=validate_recipe(raw,by_id,require_identity=action=='updateRecipe')
                    if action=='createRecipe':
                        r.update(id=_new_id(recipes),revision=1);recipes.append(r)
                    else:
                        index,old=_lookup(recipes,r['id'],r['revision'])
                        recipes[index]={**r,'revision':revision(old['revision']+1)}

                elif action=='archiveRecipe':
                    data=_exact(raw,{'id','revision'},action)
                    index,old=_lookup(recipes,data['id'],data['revision'])
                    recipes[index]={**old,'status':'archived','revision':revision(old['revision']+1)}

                elif action in {'importCatalog','importLegacy'}:
                    if action=='importLegacy':
                        from app.machines.legacy_import import convert_legacy_project
                        incoming={'templates':convert_legacy_project(raw),'recipes':[]}
                        if not isinstance(incoming['templates'],list) or any(t.get('adapter',{}).get('kind')!='legacy' for t in incoming['templates']):
                            raise MachineValidationError('Импорт старого проекта разрешён только в режиме просмотра')
                    else:
                        incoming=_exact(raw,{'templates','recipes'},action)
                    if not isinstance(incoming['templates'],list) or not isinstance(incoming['recipes'],list):
                        raise MachineValidationError('Импорт требует списки механизмов и рецептов')
                    if not incoming['templates'] and not incoming['recipes']:
                        raise MachineValidationError('Пустой импорт')
                    if len(templates)+len(incoming['templates'])>MAX_TEMPLATES or len(recipes)+len(incoming['recipes'])>MAX_RECIPES:
                        raise MachineValidationError('Превышен размер базы механизмов')
                    # Validate every imported record and reject collisions; do
                    # not overwrite existing records or silently drop duplicates.
                    incoming_ts=[validate_template(t) for t in incoming['templates']]
                    taken=set(by_id)
                    for t in incoming_ts:
                        if t['id'] in taken:
                            raise MachineConflict(f'ID механизма уже существует: {t["id"]}')
                        taken.add(t['id'])
                        validate_adapter_binding(t)
                    templates.extend(incoming_ts)
                    all_templates={t['id']:t for t in templates}
                    incoming_rs=[validate_recipe(r,all_templates,allow_stale=True) for r in incoming['recipes']]
                    taken={r['id'] for r in recipes}
                    for r in incoming_rs:
                        if r['id'] in taken:
                            raise MachineConflict(f'ID рецепта уже существует: {r["id"]}')
                        taken.add(r['id'])
                    recipes.extend(incoming_rs)

                else:
                    raise MachineValidationError('Неизвестная операция')

                templates,recipes=validate_records(templates,recipes)
                result={'schemaVersion':1,'revision':revision(expected+1),'updatedAt':_now(),'templates':templates,'recipes':recipes}
                self._write(result)
                return result
        except OSError as exc:
            raise MachineStoreError('Постоянное хранилище механизмов недоступно') from exc

    def archive_initial_legacy(self, ids: Any) -> dict[str,int]:
        """Private, idempotent maintenance: only selected unused version-1 imports.

        The selection is never exposed as a public CRUD action. Check the
        latest catalog, all requested identities and recipe references in one
        locked transaction. Any edit or explicit restoration increments the
        template version and protects it against an obsolete cleanup request.
        """
        selected=set(validate_legacy_cleanup_ids(ids))
        try:
            with _file_lock(self.path):
                current=self._read()
                templates=current['templates'];recipes=current['recipes']
                if not selected <= {t['id'] for t in templates}:
                    # Fail the entire run rather than retaining a stale
                    # selection for a record that might be imported later.
                    raise MachineValidationError('Legacy cleanup selection is not present in the catalog')
                attached={r['templateId'] for r in recipes}
                archived=0
                updated=[]
                for t in templates:
                    if (t['id'] in selected and t['revision']==1 and t['status']=='active'
                        and t['adapter']['kind']=='legacy' and t['id'] not in attached):
                        updated.append({**t,'status':'archived','revision':2})
                        archived+=1
                    else:
                        updated.append(t)
                if archived:
                    ts,rs=validate_records(updated,recipes)
                    self._write({**current,'templates':ts,'recipes':rs,
                                 'revision':revision(current['revision']+1),'updatedAt':_now()})
                return {'requested':len(selected),'archived':archived,'skipped':len(selected)-archived}
        except OSError as exc:
            raise MachineStoreError('Постоянное хранилище механизмов недоступно') from exc

    def _write(self,value: dict) -> None:
        self.path.parent.mkdir(parents=True,exist_ok=True)
        encoded=json.dumps(value,ensure_ascii=False,separators=(',',':'),allow_nan=False).encode('utf-8')
        if len(encoded)>MAX_STORE_BYTES:
            raise MachineValidationError('Превышен допустимый размер каталога механизмов')
        fd,tmp=tempfile.mkstemp(prefix='.machine_catalog.',suffix='.tmp',dir=self.path.parent)
        try:
            with os.fdopen(fd,'wb') as stream:
                stream.write(encoded);stream.flush();os.fsync(stream.fileno())
            os.replace(tmp,self.path)
        finally:
            if os.path.exists(tmp):os.unlink(tmp)
