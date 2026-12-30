"""Read-only alternative discovery and explicit removal-aware draft export.

Only server-derived targets are executable. A draft stores opaque stable IDs,
never a client-provided removal statement. Source text remains independent.
"""
from __future__ import annotations

from collections import defaultdict
from hashlib import sha256
from pathlib import Path
import json
import re

from app.services.recipe_item_rules import ITEM_RAW_PATTERN, normalize_recipe_script_item, _expression_item_span
from app.parsers.recipe_parser import RecipeParser, CALL_PREFIXES
from app.services.server_recipe_editor import convert_server_recipe, UnsupportedServerRecipe
from app.storage.server_recipe_snapshots import ServerRecipeSnapshotStore, COVERAGE, SnapshotStorageError

MAX_ALTERNATIVES = 100
MAX_PREVIEW_CELLS = 3600
MAX_PREVIEW_BYTES = 256_000
REMOVAL_RE = re.compile(r'\b(?:recipes|mods\.[\w.]+)\s*\.\s*remove\w*\s*\(')
STATIONS = {'ct_shaped':'crafting','ct_shapeless':'crafting','avaritia_extreme_shaped':'avaritia','hypercube':'hypercube','cubixcraft_shaped':'cubixcraft'}


def identity(raw):
    """Plain exact item only. Omitted metadata is 0, not wildcard."""
    m = ITEM_RAW_PATTERN.fullmatch(str(raw or '').strip())
    if not m or m[1].casefold().startswith('ore:') or m[2] in ('*','32767') or m[3] is not None:
        return None
    if m[2] and not m[2].isdecimal():
        return None
    meta = int(m[2] or 0)
    if meta > 32766:
        return None
    return m[1], meta


def token(key):
    return f'<{key[0]}:{key[1]}>'


def _base_match(raw, target):
    m = ITEM_RAW_PATTERN.fullmatch(str(raw or '').strip())
    if not m or m[1] != target[0]:
        return False
    return m[2] in ('*','32767') or (m[2] is None or m[2].isdecimal()) and int(m[2] or 0) == target[1]


def _digest(value):
    return sha256(json.dumps(value,ensure_ascii=False,sort_keys=True,separators=(',',':')).encode()).hexdigest()[:32]


def _ingredient(raw):
    # Exact plain items only. OreDict/wildcard/NBT/transformations can match
    # more than one layout; never pretend the matching behavior is exact.
    if raw is None:
        return None
    key=identity(raw)
    m=ITEM_RAW_PATTERN.fullmatch(raw.strip())
    if not key or not m or m[4] not in (None,'1'):
        raise ValueError('Неоднозначный ингредиент: wildcard, OreDict, NBT или модификатор.')
    return token(key)


def _matrix(recipe):
    if recipe.diagnostics:
        raise ValueError('Исходная сетка распознана не полностью.')
    matrix=[[_ingredient(cell.raw) for cell in row] for row in recipe.matrix]
    if not matrix or not 1<=len(matrix)<=3 or not 1<=len(matrix[0])<=3 or any(len(row)!=len(matrix[0]) for row in matrix) or not any(cell for row in matrix for cell in row):
        raise ValueError('Неподдерживаемая сетка обычного верстака.')
    return matrix


def _shape_signature(matrix):
    # Do not silently rotate/trim the original recipe. Exact duplicated
    # matrices collapse, while other geometry remains a separate choice.
    return json.dumps(matrix,separators=(',',':'))


def _source_matches_output(draft,target):
    source=str(draft.get('sourceText') or '').strip()
    try:
        parsed=RecipeParser().parse(source)
        return (source.count(';')==1 and sum(source.count(prefix+'(') for prefix in CALL_PREFIXES)==1
                and parsed.recipe is not None and not parsed.diagnostics
                and identity(parsed.recipe.output.raw)==target)
    except (ValueError,TypeError):
        return False


def _safe_source(source):
    # Preserve text, spacing and non-energy data. Existing raw remove calls
    # cannot be broadened by energy normalization; fail closed if necessary.
    cursor=0;parts=[];changed=False
    pattern=re.compile(r'''(?P<opaque>//[^\n]*|/\*[\s\S]*?\*/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(?P<item><[a-zA-Z0-9_|.-]+:[a-zA-Z0-9_./-]+(?::[0-9*]+)?>)''')
    while True:
        match=pattern.search(source,cursor)
        if not match:parts.append(source[cursor:]);break
        if match.group('opaque'):
            parts.append(source[cursor:match.end()]);cursor=match.end();continue
        start=match.start();span=_expression_item_span(source[start:])
        if re.match(r'\s*\.withTag\s*\(',source[match.end():]) and (span is None or start+span[1]<=match.end()):
            raise ValueError('Неполный NBT исходного скрипта. Проверьте текст перед экспортом.')
        end=start+span[1] if span else match.end()
        original=source[start:end]
        canonical=re.sub(r'>\s+\.withTag\(', '>.withTag(',original,count=1)
        normalized=normalize_recipe_script_item(canonical,preserve_other_tags=True) or canonical
        if normalized!=canonical:
            changed=True
        else:normalized=original
        parts.extend((source[cursor:start],normalized));cursor=end
    if changed and _has_legacy_removal(source):
        raise ValueError('Ручной скрипт содержит энергозависимый NBT и удаление. Исправьте его вручную перед экспортом.')
    return ''.join(parts)


def _has_legacy_removal(source):
    # Conservative: a comment/string containing a removal call can cause an
    # unnecessary block, never accidental removal or unsafe reordering.
    return bool(REMOVAL_RE.search(str(source or '')))


def _row(id, station, recipe_type, scope, provenance, reason=None, statement=None, matrix=None):
    return {'id':id,'station':station,'recipe_type':recipe_type,'scope':scope,
            'sources':[provenance], 'removable':statement is not None,
            'reason':reason,'statement':statement,'matrix':matrix}


def _indexed_source(recipe):
    return {'kind':'indexed','id':recipe.recipe_uid,'label':Path(recipe.source.path or 'Скрипт').name,
            'details_available':not bool(recipe.diagnostics),'fingerprint':_digest([recipe.output.raw,recipe.recipe_type,[[c.raw for c in r] for r in recipe.matrix]])}


def _native_source(row):
    return {'kind':'native','id':row['id'],'run_id':row['run_id'],'label':row['source'],
            'details_available':bool(row.get('has_detail')),'handler':row.get('handlerClass')}


def _candidate(recipe, target, source):
    typ=recipe.recipe_type;station=STATIONS.get(typ,'unknown');output=token(target)
    disabled=lambda reason:_row(_digest([source['kind'],source['id'],source.get('run_id')]),station,typ,'unavailable',source,reason)
    if identity(recipe.output.raw)!=target:
        return disabled('Выход wildcard/NBT или другой точный вариант; безопасное удаление не подтверждено.')
    if typ=='ct_shaped':
        try:matrix=_matrix(recipe)
        except ValueError as exc:return disabled(str(exc))
        signature=_shape_signature(matrix)
        # Preserve the original matrix geometry. No ore or wildcard.
        canonical=json.loads(signature)
        rendered='['+', '.join('['+', '.join(v or 'null' for v in row)+']' for row in canonical)+']'
        stmt=f'recipes.removeShaped({output}, {rendered});'
        return _row(_digest([target,'ct_shaped',signature]),station,typ,'exact_matrix',source,
                    statement=stmt,matrix=canonical)
    if typ=='ct_shapeless':
        # MineTweaker 1.7.x removeShapeless(output, ingredients) can match a
        # subset. Explicit no-ingredient overload removes all shapeless for
        # this exact output, without touching shaped recipes.
        stmt=f'recipes.removeShapeless({output});'
        return _row(_digest([target,'ct_shapeless','all']),station,typ,'station_group',source,
                    'Все бесформенные рецепты точного результата, не только показанный состав.',stmt)
    if typ=='avaritia_extreme_shaped':
        stmt=f'mods.avaritia.ExtremeCrafting.remove({output});'
        return _row(_digest([target,'avaritia','all']),station,typ,'station_group',source,
                    'Все рецепты этого точного результата на Невероятном верстаке.',stmt)
    if typ=='hypercube':
        stmt=f'mods.cubixhypercube.CubeWorkbench.remove({output});'
        return _row(_digest([target,'hypercube','all']),station,typ,'station_group',source,
                    'Все рецепты этого точного результата в Гиперкубе.',stmt)
    return disabled('API удаления этого верстака или обработчика не подтверждён.')


def _preview_member(source,recipe,reason,budget):
    """Independent read-only member view, never an input to removal IDs."""
    member={'source':source,'matrix':None,'reason':reason}
    if recipe is None:
        member['reason']=reason or 'Исходный состав недоступен.'
        return member
    if recipe.diagnostics:
        member['reason']='Исходная сетка распознана не полностью; достоверный предпросмотр недоступен.'
        return member
    matrix=[[cell.raw for cell in row] for row in recipe.matrix]
    if (not matrix or not 1<=recipe.grid_h<=18 or not 1<=recipe.grid_w<=9
            or len(matrix)!=recipe.grid_h or any(len(row)!=recipe.grid_w for row in matrix)):
        member['reason']='Геометрия исходного рецепта не подтверждена.'
        return member
    preview={'matrix':matrix,'reason':None,'recipe_type':recipe.recipe_type,
        'output_raw':recipe.output.raw,'output_amount':recipe.output.quantity,
        'grid_w':recipe.grid_w,'grid_h':recipe.grid_h,
        'cube_parameter':recipe.cube_parameter,'cube_rotatable':recipe.cube_rotatable}
    cells=recipe.grid_w*recipe.grid_h
    size=len(json.dumps(preview,ensure_ascii=False,separators=(',',':')).encode('utf-8'))
    if cells>budget['cells'] or size>budget['bytes']:
        budget['limited']=True
        member['reason']='Предпросмотр недоступен из-за ограничения размера списка. Источник сохранён без выдуманной сетки.'
        return member
    budget['cells']-=cells;budget['bytes']-=size
    member.update(preview)
    return member


def alternatives(context,draft,*,include_preview=True):
    raw=draft.get('outputRaw');target=identity(raw);rows={};notes=[];sources=[];truncated=False
    budget={'cells':MAX_PREVIEW_CELLS,'bytes':MAX_PREVIEW_BYTES,'limited':False}
    def add(row,recipe=None,preview_reason=None):
        if row['id'] in rows:
            existing=rows[row['id']]
            if row['sources'][0] in existing['sources']:return
            existing['sources'].extend(row['sources'])
            if include_preview:existing['members'].append(_preview_member(row['sources'][0],recipe,preview_reason,budget))
        else:
            if include_preview:row['members']=[_preview_member(row['sources'][0],recipe,preview_reason,budget)]
            rows[row['id']]=row
    if target:
        # Search index is base-key-aware; recheck exact spelling/meta ourselves.
        indexed=[r for r in context.storage.search_by_output(raw) if _base_match(r.output.raw,target)]
        truncated=len(indexed)>MAX_ALTERNATIVES
        for recipe in indexed[:MAX_ALTERNATIVES]:
            add(_candidate(recipe,target,_indexed_source(recipe)),recipe)
        store=ServerRecipeSnapshotStore(context.admin_data_dir)
        try:
            native=store.output_candidates(*target,limit=MAX_ALTERNATIVES)
            sources=native['sources'];truncated|=native['total']>len(native['items'])
            if native.get('reason'):notes.append(native['reason'])
            for row in native['items']:
                prov=_native_source(row);native_id=_digest(['native',row['run_id'],row['id']]);reason=None
                if row.get('has_detail'):
                    try:
                        detail=store.detail(row['run_id'],row['id'])['detail'];recipe=convert_server_recipe(detail)
                        add(_candidate(recipe,target,prov),recipe);continue
                    except (UnsupportedServerRecipe,ValueError,KeyError) as exc:reason=str(exc)
                else:reason='Состав серверного рецепта недоступен; нельзя подтвердить индивидуальное удаление.'
                add(_row(native_id,'crafting' if row['source']=='minecraft:crafting' else 'unknown',row.get('layout','unknown'),'unavailable',prov,reason),preview_reason=reason)
        except SnapshotStorageError:
            notes.append('Снимок серверных рецептов временно недоступен.');truncated=True
    else:notes.append('Точный результат без NBT и wildcard необходим для безопасного удаления.')
    # If an unresolved same-station observation could be shapeless, don't
    # offer a station-wide shapeless action that may silently remove it.
    opaque_indexed_shapes=any(row['scope']=='unavailable' and row['recipe_type']=='ct_shaped' and any(s['kind']=='indexed' for s in row['sources']) for row in rows.values())
    unknown_crafting=any(row['scope']=='unavailable' and row['station']=='crafting' for row in rows.values())
    for row in rows.values():
        if row['scope']=='exact_matrix' and opaque_indexed_shapes:
            row.update(removable=False,statement=None,reason='Есть другой индексированный фигурный рецепт с неоднозначным составом; точное совпадение удаления не гарантируется.')
        if row['recipe_type']=='ct_shapeless' and row['scope']=='station_group' and unknown_crafting:
            row.update(removable=False,statement=None,reason='Есть рецепты обычного верстака с неподтверждённым составом; групповое удаление небезопасно.')
    truncated|=len(rows)>MAX_ALTERNATIVES
    legacy=_has_legacy_removal(draft.get('sourceText'))
    mismatched=bool(target and not _source_matches_output(draft,target))
    if mismatched:notes.append('Исходный текст не подтверждает единственный точный результат шаблона; автоматическое удаление недоступно.')
    if budget['limited']:notes.append('Часть предпросмотров превышает лимит размера; эти источники показаны без сетки. Выбор удаления проверяется независимо.')
    if legacy:notes.append('В исходном скрипте уже есть ручное удаление. Оно сохранено без изменений; автоматический выбор недоступен.')
    if truncated:notes.append('Показана неполная выборка. Автоматические удаления отключены до полной проверки.')
    if not sources:notes.append('Нет текущего снимка сервера; отсутствие найденных рецептов не означает отсутствие рецептов в игре.')
    if legacy or truncated or mismatched:
        for row in rows.values():row.update(removable=False,statement=None,reason='Ручное удаление или неполная выборка; автоматическое удаление недоступно.')
    # A station-wide choice is bound to the exact observed member set. A
    # later additional recipe in that station makes the saved choice stale.
    for row in rows.values():
        if row['scope']=='station_group':
            row['id']=_digest([row['id'],sorted((p['kind'],p['id'],p.get('run_id') or '',p.get('fingerprint') or '') for p in row['sources'])])
    selected=draft.get('alternativeExclusions') or []
    valid={r['id'] for r in rows.values() if r['removable']}
    stale=[id for id in selected if id not in valid]
    return {'draft_id':draft['id'],'updated_at':draft['updatedAt'],'output_raw':token(target) if target else raw,
            'rows':list(rows.values()),'excluded_ids':selected,'stale_ids':stale,
            'coverage':COVERAGE,'notes':notes,'sources':sources,'complete':False,'legacy_removal':legacy,'preview_limited':budget['limited']}


def validate_choices(context,draft,ids):
    if len(set(ids))!=len(ids):raise ValueError('Duplicate alternative IDs')
    report=alternatives(context,draft,include_preview=False);allowed={r['id'] for r in report['rows'] if r['removable']}
    if not set(ids)<=allowed:raise ValueError('Альтернативы изменились или не поддерживают безопасное удаление. Обновите список.')


def export_drafts(context,drafts,*,comments=False):
    if any(draft.get('archivedAt') for draft in drafts):raise ValueError('Restore archived drafts before exporting')
    if not drafts:raise ValueError('Нет рецептов для выгрузки.')
    if len({d['id'] for d in drafts})!=len(drafts):raise ValueError('Duplicate draft IDs')
    removals={};choices=defaultdict(set);source_texts=[];has_legacy=False
    # Keep untouched imported/manual source text verbatim, but preserve the
    # longstanding mutable energy rule at emission boundaries.
    for d in drafts:
        source=str(d.get('sourceText') or '').strip()
        if not source:raise ValueError('У выбранного шаблона нет исходного текста.')
        ids=d.get('alternativeExclusions') or []
        target=identity(d.get('outputRaw'))
        if target:choices[(target[0].casefold(),target[1])].add(tuple(sorted(ids)))
        if ids:
            report=alternatives(context,d,include_preview=False)
            by_id={r['id']:r for r in report['rows'] if r['removable']}
            if not set(ids)<=set(by_id):raise ValueError('Список альтернатив устарел. Откройте шаблон и подтвердите выбор снова.')
            for id in ids:removals[by_id[id]['statement']]=None
        has_legacy|=_has_legacy_removal(source)
        source_texts.append(('// Draft '+d['id']+'\n' if comments else '')+_safe_source(source))
    if any(len(variants)>1 for variants in choices.values()):
        raise ValueError('Для одного результата выбраны разные правила сохранения старых рецептов. Согласуйте галочки всех выбранных шаблонов.')
    if removals and has_legacy:
        raise ValueError('Нельзя безопасно объединить автоматические удаления с ручными строками удаления. Выгрузите шаблоны отдельными файлами.')
    if has_legacy and len(drafts)>1:
        # Preserve manual source order, but don't concatenate a manual removal
        # that could target another new addition in the batch. Unknown target
        # expressions and multi-add scripts are safely exported individually.
        targets=[]
        for d in drafts:
            source=str(d.get('sourceText') or '')
            target=identity(d.get('outputRaw'))
            try:
                parsed=RecipeParser().parse(source)
                valid=(target and parsed.recipe and identity(parsed.recipe.output.raw)==target
                       and sum(source.count(prefix+'(') for prefix in CALL_PREFIXES)==1)
            except (ValueError,TypeError):valid=False
            if not valid:raise ValueError('Нельзя безопасно объединить ручное удаление и неоднозначный исходный текст. Выгрузите отдельно.')
            targets.append(target)
        for index,d in enumerate(drafts):
            source=str(d.get('sourceText') or '')
            for call in REMOVAL_RE.finditer(source):
                first=re.match(r'\s*(<[a-zA-Z0-9_|.-]+:[a-zA-Z0-9_./-]+(?::[0-9*]+)?>)',source[call.end():])
                if not first:raise ValueError('У ручного удаления неизвестен точный результат. Выгрузите отдельно.')
                raw=first[1];m=ITEM_RAW_PATTERN.fullmatch(raw)
                key=m[1].casefold();meta=m[2]
                if any(j!=index and other[0].casefold()==key and (meta in ('*','32767') or int(meta or 0)==other[1]) for j,other in enumerate(targets)):
                    raise ValueError('Ручное удаление может удалить другой новый рецепт выбранной партии. Выгрузите отдельно.')
    prefix='\n'.join(removals)
    if len(prefix)+sum(map(len,source_texts))>12_000_000:raise ValueError('Слишком большой экспорт. Разделите шаблоны на несколько файлов.')
    return {'filename':'CubixRecipes_drafts.zs','sourceText':(prefix+'\n\n' if prefix else '')+'\n\n'.join(source_texts)+'\n',
            'count':len(drafts),'removal_count':len(removals),'requires_new_file':bool(removals or has_legacy),'published':False}
