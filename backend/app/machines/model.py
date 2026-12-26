"""Canonical machine-template and recipe-draft data validation.

This module only handles declarative data. Adapter source is inert text; actual
script rendering is restricted to the versioned adapter registry.
"""
from __future__ import annotations

import math
import re
from typing import Any

MAX_TEMPLATES = 500
MAX_RECIPES = 2500
MAX_SLOTS = 128
MAX_REQUEST_BYTES = 8_000_000
MAX_STORE_BYTES = 24_000_000
SLOT_TYPES = {'item','fluid','number','text','select','group','list','aspect','research'}
SLOT_ROLES = {'input','output','parameter','display'}
STATUSES = {'active','archived'}
MAX_QUANTITY = 2_147_483_647
ID_RE = re.compile(r'[A-Za-z0-9_.-]{1,64}')
ITEM_CODE_RE = re.compile(r'[A-Za-z0-9_|.-]+:[A-Za-z0-9_./-]+(?::(?:[0-9]+|\*))?')
ASPECT_CODE_RE = re.compile(r'[A-Za-z0-9_.:-]{1,120}')


class MachineValidationError(ValueError):
    """Malformed or unsafe declarative payload."""


def _object(value: Any, required: set[str], optional: set[str] = frozenset(), label='object') -> dict:
    if not isinstance(value, dict) or not required <= value.keys() or value.keys() - required - optional:
        raise MachineValidationError(f'Некорректные поля: {label}')
    return value


def _text(value: Any, limit: int, label: str, *, required=False, multiline=False) -> str:
    if not isinstance(value, str) or len(value) > limit or required and not value.strip():
        raise MachineValidationError(f'Некорректное поле: {label}')
    if any((ord(c)<32 and not (multiline and c in '\n\r\t')) or ord(c)==127 or 0xD800<=ord(c)<=0xDFFF for c in value):
        raise MachineValidationError(f'Недопустимый символ: {label}')
    return value


def identifier(value: Any, label='id') -> str:
    if not isinstance(value,str) or not ID_RE.fullmatch(value):
        raise MachineValidationError(f'Некорректный ID: {label}')
    return value


def revision(value: Any, *, allow_zero=False) -> int:
    if type(value) is not int or value < (0 if allow_zero else 1) or value > 9_007_199_254_740_991:
        raise MachineValidationError('Ревизия должна быть целым положительным числом')
    return value


def _number(value: Any, label: str, *, lo=-1e12, hi=1e12) -> int | float:
    # Check bounds before isfinite: an arbitrary JSON integer can overflow float().
    if type(value) not in (int,float) or not lo <= value <= hi or not math.isfinite(value):
        raise MachineValidationError(f'Некорректное число: {label}')
    return value


def _integer(value: Any, label: str, lo: int, hi: int) -> int:
    if type(value) is not int or not lo<=value<=hi:
        raise MachineValidationError(f'Некорректное целое число: {label}')
    return value


def _stack(value: Any, kind: str, *, role='input') -> dict:
    optional={'nbt'} if kind=='item' else set()
    obj=_object(value, {'type','code','count'}, optional, label=kind)
    if obj['type']!=kind:
        raise MachineValidationError(f'Ожидается {kind}')
    code=_text(obj['code'],512,'code',required=True)
    if kind=='item':
        if not ITEM_CODE_RE.fullmatch(code) or role=='output' and code.endswith(':*'):
            raise MachineValidationError('Некорректный ID предмета (wildcard недопустим на выходе)')
    # Legacy non-standard fluid names may be retained, but adapters check exact
    # fluid identifiers before generating any code.
    result={'type':kind,'code':code,'count':_integer(obj['count'],'count',1,MAX_QUANTITY)}
    if 'nbt' in obj and obj['nbt'] is not None:
        result['nbt']=_text(obj['nbt'],16_384,'nbt',multiline=True)
    return result


def _machine_item(value: Any) -> dict | None:
    """Optional exact NEI item for display only, never a recipe ingredient."""
    if value is None:
        return None
    item=_stack(value,'item',role='output')
    parts=item['code'].split(':')
    if (item['count']!=1 or parts[0].lower() in {'ore','liquid','gas'}
        or len(parts)==3 and (parts[-1]=='*' or int(parts[-1])==32767)):
        raise MachineValidationError('Для иконки механизма укажите один точный предмет NEI без wildcard')
    return item


def _leaf(value: Any, role: str):
    if isinstance(value,dict):
        kind=value.get('type')
        if isinstance(kind,str) and kind in {'item','fluid'}:
            return _stack(value,kind,role=role)
        if set(value)=={'code','count'}:
            return _aspect(value)
        raise MachineValidationError('Недопустимое значение списка')
    if type(value) in (int,float):
        return _number(value,'element')
    if isinstance(value,str):
        return _text(value,4096,'element',multiline=True)
    raise MachineValidationError('Недопустимое значение')


def _aspect(value: Any) -> dict:
    obj=_object(value,{'code','count'},label='aspect')
    if not isinstance(obj['code'],str) or not ASPECT_CODE_RE.fullmatch(obj['code']):
        raise MachineValidationError('Некорректный код аспекта')
    return {'code':obj['code'],'count':_integer(obj['count'],'aspect count',1,MAX_QUANTITY)}


def validate_value(value: Any, slot: dict) -> Any:
    """Canonicalize one field. Empty values are permitted in incomplete drafts."""
    if value is None:
        return None
    kind=slot['type']; role=slot['role']
    if role=='display' or kind=='group':
        raise MachineValidationError('Декоративному слоту нельзя назначить значение')
    if kind in {'item','fluid'}:
        return _stack(value,kind,role=role)
    if kind=='number':
        return _number(value,slot['id'])
    if kind in {'text','select','research'}:
        result=_text(value,4096,slot['id'],multiline=kind=='text')
        if kind=='select' and slot['options'] and result not in slot['options']:
            raise MachineValidationError('Значение отсутствует в списке вариантов')
        return result
    if kind in {'list','aspect'}:
        if not isinstance(value,list) or len(value)>128:
            raise MachineValidationError('Некорректный размер списка')
        return [_aspect(x) if kind=='aspect' else _leaf(x,role) for x in value]
    raise MachineValidationError('Неизвестный тип слота')


def _slot(value: Any, layout: dict) -> dict:
    raw=_object(value,{'id','label','type','role','x','y','required'},
                {'defaultValue','next','separator','options'},label='slot')
    slot_id=identifier(raw['id'],'slot')
    kind=raw['type'];role=raw['role']
    if not isinstance(kind,str) or kind not in SLOT_TYPES or not isinstance(role,str) or role not in SLOT_ROLES:
        raise MachineValidationError('Неизвестный тип или роль слота')
    if kind=='group' and role!='display':
        raise MachineValidationError('Группа должна быть декоративным слотом')
    if type(raw['required']) is not bool or role=='display' and raw['required']:
        raise MachineValidationError('Некорректный обязательный слот')
    options=raw.get('options',[])
    if not isinstance(options,list) or len(options)>1000:
        raise MachineValidationError('Некорректные варианты выбора')
    options=list(dict.fromkeys(_text(x,500,'option',required=True) for x in options))
    if kind!='select' and options:
        raise MachineValidationError('Варианты выбора допустимы только в select')
    next_id=raw.get('next')
    if next_id is not None: next_id=identifier(next_id,'next slot')
    result={'id':slot_id,'label':_text(raw['label'],500,'label',multiline=True),'type':kind,'role':role,
            'x':_number(raw['x'],'x',lo=0,hi=layout['width']),
            'y':_number(raw['y'],'y',lo=0,hi=layout['height']),
            'required':raw['required'],'next':next_id,
            'separator':_text(raw.get('separator',', '),32,'separator',multiline=True),'options':options}
    result['defaultValue']=validate_value(raw.get('defaultValue'),result)
    return result


def _validate_links(slots: list[dict]) -> None:
    by_id={s['id']:s for s in slots}
    if len(by_id)!=len(slots):
        raise MachineValidationError('Дубли ID слотов')
    for s in slots:
        current=s; visited={s['id']}
        while current['next'] is not None:
            target=current['next']
            if target not in by_id:
                raise MachineValidationError('Связь указывает на отсутствующий слот')
            if target in visited:
                raise MachineValidationError('Циклическая связь слотов')
            visited.add(target);current=by_id[target]


def validate_template(value: Any, *, require_identity=True) -> dict:
    required={'name','modId','description','status','layout','slots','adapter'}
    if require_identity: required|={'id','revision'}
    raw=_object(value,required,{'machineItem'},label='template')
    status=raw['status']
    if not isinstance(status,str) or status not in STATUSES:
        raise MachineValidationError('Неизвестный статус механизма')
    l=_object(raw['layout'],{'width','height'},label='layout')
    layout={k:_integer(l[k],k,1,8192) for k in ('width','height')}
    if not isinstance(raw['slots'],list) or len(raw['slots'])>MAX_SLOTS:
        raise MachineValidationError('Некорректное количество слотов')
    slots=[_slot(v,layout) for v in raw['slots']]
    _validate_links(slots)
    a=_object(raw['adapter'],{'kind','template'},{'operationId'},label='adapter')
    if not isinstance(a['kind'],str) or a['kind'] not in {'verified','custom','legacy'}:
        raise MachineValidationError('Неизвестный тип адаптера')
    adapter={'kind':a['kind'],'template':_text(a['template'],50_000,'adapter template',multiline=True)}
    if 'operationId' in a and a['operationId'] is not None:
        adapter['operationId']=identifier(a['operationId'],'operation')
    if a['kind']=='verified' and not adapter.get('operationId'):
        raise MachineValidationError('Проверенный адаптер требует ID операции')
    if a['kind']!='verified' and adapter.get('operationId'):
        raise MachineValidationError('Непроверенный адаптер не может ссылаться на проверенную операцию')
    result={'name':_text(raw['name'],160,'name',required=True).strip(),
            'modId':_text(raw['modId'],120,'modId',required=True).strip(),
            'description':_text(raw['description'],6000,'description',multiline=True),
            'status':status,'layout':layout,'slots':slots,'adapter':adapter}
    # Preserve the tri-state metadata: absent means automatic lookup, null
    # explicitly disables binding, and a typed item is a manual choice.
    if 'machineItem' in raw: result['machineItem']=_machine_item(raw['machineItem'])
    if require_identity: result.update(id=identifier(raw['id']),revision=revision(raw['revision']))
    return result


def validate_adapter_binding(template: dict) -> None:
    """Only trusted, exact operation schemas can be called verified."""
    a=template['adapter']
    if a['kind']!='verified':
        return
    from app.machines.adapters import adapter_catalog
    trusted=next((x for x in adapter_catalog() if x['adapter'].get('operationId')==a['operationId']),None)
    if trusted is None or trusted['modId']!=template['modId'] or trusted['adapter']['template']!=a['template']:
        raise MachineValidationError('Проверенный адаптер не соответствует реестру операций')
    expected={s['id']:s for s in trusted['slots']}
    actual={s['id']:s for s in template['slots']}
    if set(expected)!=set(actual):
        raise MachineValidationError('Состав проверенных слотов нельзя менять')
    semantic_fields=('type','role','required','defaultValue','next','separator','options')
    for key,slot in expected.items():
        if any(slot.get(f)!=actual[key].get(f) for f in semantic_fields):
            raise MachineValidationError(f'Параметры проверенного слота нельзя менять: {key}')


def validate_values(values: Any, template: dict | None) -> dict:
    if not isinstance(values,dict) or len(values)>MAX_SLOTS:
        raise MachineValidationError('Некорректные значения рецепта')
    by_id={s['id']:s for s in template['slots']} if template else {}
    result={}
    for key,v in values.items():
        identifier(key,'value slot')
        if template is not None:
            if key not in by_id:
                raise MachineValidationError(f'Неизвестный слот рецепта: {key}')
            result[key]=validate_value(v,by_id[key])
        else:
            # Stale drafts retain historical values when template structure is
            # changed. Validate generic shapes without reinterpreting their roles.
            if v is None: result[key]=None
            elif isinstance(v,list):
                if len(v)>128: raise MachineValidationError('Некорректный размер списка')
                result[key]=[_leaf(x,'input') for x in v]
            else: result[key]=_leaf(v,'input')
    return result


def validate_recipe(value: Any, templates: dict[str,dict], *, require_identity=True, allow_stale=False) -> dict:
    required={'name','templateId','templateRevision','values','status'}
    if require_identity: required|={'id','revision'}
    raw=_object(value,required,label='recipe')
    template_id=identifier(raw['templateId'],'template')
    template_revision=revision(raw['templateRevision'])
    t=templates.get(template_id)
    if t is None or template_revision>t['revision']:
        raise MachineValidationError('Механизм рецепта отсутствует или ревизия не существует')
    status=raw['status']
    if not isinstance(status,str) or status not in STATUSES:
        raise MachineValidationError('Неизвестный статус рецепта')
    stale=template_revision!=t['revision']
    if stale and not allow_stale:
        raise MachineValidationError('Рецепт привязан к другой ревизии механизма')
    result={'name':_text(raw['name'],160,'name',required=True).strip(),
            'templateId':template_id,'templateRevision':template_revision,
            'values':validate_values(raw['values'],None if stale else t),'status':status}
    if require_identity: result.update(id=identifier(raw['id']),revision=revision(raw['revision']))
    return result


def validate_records(templates: Any, recipes: Any) -> tuple[list[dict],list[dict]]:
    if not isinstance(templates,list) or not isinstance(recipes,list) or len(templates)>MAX_TEMPLATES or len(recipes)>MAX_RECIPES:
        raise MachineValidationError('Превышен размер базы механизмов')
    ts=[validate_template(t) for t in templates]; by_id={t['id']:t for t in ts}
    if len(by_id)!=len(ts):
        raise MachineValidationError('Дубли ID механизмов')
    rs=[validate_recipe(r,by_id,allow_stale=True) for r in recipes]
    if len({r['id'] for r in rs})!=len(rs):
        raise MachineValidationError('Дубли ID рецептов')
    return ts,rs
