"""Policy for newly AI-generated recipes, separate from game syntax and legacy layouts."""
from app.services.recipe_design_geometry import FACES

CAPACITY = 54
MAX_EMPTY = 4
# Prefer a full shell. A deliberately empty centre can represent a functional
# aperture in the conceptual layout; neither shape nor actual in-game IO is proven.
_PORTS = {
    'front': ('access', 'emission', 'input', 'output'),
    'back': ('input', 'output', 'vent', 'access'),
    'left': ('vent',),
    'right': ('vent',),
    'top': ('input', 'vent'),
    'bottom': ('output', 'vent'),
}
_CUBIC_FORMS = frozenset({
    'block', 'decorative_block', 'machine', 'apiary', 'solar_panel', 'generator',
    'mining_rig', 'oil_rig', 'refinery', 'substation',
})
_FLAT_FORMS = frozenset({
    'armor_piece', 'helmet', 'chestplate', 'leggings', 'boots', 'shield',
    'tool', 'tool_head', 'tool_component', 'handle', 'blade', 'sword', 'pickaxe',
    'axe', 'shovel', 'hoe', 'bow', 'plate', 'sheet', 'foil', 'pane', 'carpet',
    'pattern', 'module', 'upgrade', 'processor', 'chip', 'circuit', 'wire',
    'rod', 'ingot', 'dust', 'nugget', 'gem', 'gear', 'crystal',
})
_NONCUBIC_KINDS = frozenset({'armor', 'tool', 'handle', 'blade'})
_SIDE_FACES = ('front', 'back', 'left', 'right')
_EDGE_SLOTS = ((0, 1), (1, 0), (1, 2), (2, 1))


def station_fit(semantic=None, kind=None):
    """Conservative shape recommendation based on catalogue form, not model geometry."""
    semantic = semantic or {}
    form = semantic.get('form')
    category = semantic.get('category')
    roles = set(semantic.get('roles') or ())
    legacy_id = semantic.get('recipe_shape_legacy_id')
    appearance=semantic.get('appearance') or {}
    model_shape=appearance.get('geometry_type') if appearance.get('source')=='nei3d_exact' else None
    id_hint = ('likely_item' if legacy_id > 4095 else 'likely_block_slot') if type(legacy_id) is int and legacy_id >= 0 else None
    # Prefer the exact catalogue ID hint over a generic machine name when the
    # output is an item, not a likely block slot. IDs in the legacy range are
    # only a heuristic; strong flat-form evidence also overrides that hint.
    if id_hint == 'likely_item' or form in _FLAT_FORMS or category in {'armor', 'tool', 'weapon'} or kind in _NONCUBIC_KINDS:
        fit = 'prefer_2d'
        recommendation = ['crafting', 'avaritia']
    elif form in _CUBIC_FORMS or 'placeable_block' in roles or kind in {'solar', 'block', 'bee_machine'}:
        fit = 'prefer_hypercube'
        recommendation = ['hypercube', 'crafting', 'avaritia']
    elif id_hint == 'likely_block_slot' or kind in {'machine', 'storage'} or model_shape=='cube_like':
        fit = 'candidate'
        recommendation = ['hypercube', 'crafting', 'avaritia']
    else:
        fit = 'unknown'
        recommendation = ['crafting', 'avaritia']
    return {
        'fit': fit, 'form': form, 'category': category, 'output_kind': kind,
        'shape_evidence': {'legacy_id': legacy_id, 'legacy_id_hint': id_hint, 'model_geometry':model_shape,
                           'scope': 'NEI numeric ID is a heuristic; observed model geometry is visual evidence, not proof of actual placeability.'},
        'recommended_stations': recommendation,
        'guidance': {
            'prefer_2d': 'Плоский/переносимый предмет: по умолчанию используй обычный shaped или Avaritia, сохраняя силуэт.',
            'prefer_hypercube': 'Объёмный блок или механизм: HyperCube предпочтителен для сложной сборки.',
            'candidate': 'Возможный блок/механизм/хранилище: HyperCube уместен, если предмет действительно объёмный.',
            'unknown': 'Форма не подтверждена каталогом; не выбирай HyperCube автоматически, проверь модель предмета.',
        }[fit],
        'scope': 'Recommendation from exact item semantics and available visual shape evidence, not a runtime station requirement.',
    }


def generation_rules(semantic=None, kind=None):
    """Fresh, serializable contract exposed by get_recipe_design_rules."""
    return {
        'mode': 'generated',
        'dependencies': {
            'policy': 'Never generate a recipe with a confirmed direct or indirect dependency path back to its own exact output.',
            'scope': 'Selected-server indexed recipes, current observed game details, and only account-owned drafts; opaque inputs and unobserved recipes remain uncertain.',
            'alternatives': 'Distinguish mandatory and optional observed paths; remove a cyclic option or use an independent ingredient. Existing reversible/decompression recipes are not invalidated.',
        },
        'station_suitability': station_fit(semantic, kind),
        'hypercube': {
            'capacity': CAPACITY, 'default_occupied': CAPACITY,
            'min_occupied': CAPACITY - MAX_EMPTY, 'max_empty': MAX_EMPTY,
            'default_empty': 0, 'coordinate_base': 0,
            'opening_slots': [{'face': face, 'row': 1, 'column': 1, 'purposes': list(purposes)}
                              for face, purposes in _PORTS.items()] + [
                                  {'face': face, 'row': row, 'column': column, 'purposes': ['vent']}
                                  for face in _SIDE_FACES for row,column in _EDGE_SLOTS],
            'instructions': [
                'Новый HyperCube по умолчанию заполняй полностью (54 из 54); минимум 50 из 54.',
                'Пустота редка и только функциональна: например, вход сверху и выход снизу у соответствующего механизма.',
                'Для каждой пустой клетки укажи functional_openings: грань, row, column, purpose и конкретное reason. Обычный вариант — центр (1,1); обоснованная вентиляция возможна на боковом ребре, не в углу.',
                'Грань света солнечной панели должна быть рабочей поверхностью, а не случайным отверстием.',
                'Не раздувай цену заполнением: сначала распределяй уже нужное количество компонентов по клеткам; затем выбирай материалы по функции, зоне, тиру и цене.',
                'После заполнения пересчитай количество каждого ингредиента, стоимость, доступность и сравнение соседних тиров; не используй случайный наполнитель.',
            ],
        },
        'preserve_mode': 'Для точного импорта или ручного/существующего макета: generation_mode=preserve; плотность диагностируется, но не запрещает сохранение.',
        'scope': 'Only newly AI-generated MCP draft layouts; syntax validation, manual editor, legacy export and live game recipes remain unchanged.',
    }


def review_generation_policy(recipe_type, matrix, semantic=None, kind=None,
                             mode='generated', openings=()):
    """Assess density + documented conceptual openings without modifying the layout."""
    fit = station_fit(semantic, kind)
    report = {
        'mode': mode, 'policy_applies': mode == 'generated', 'station_suitability': fit, 'density': None,
        'issues': [], 'advice': [], 'passes_generation_constraints': True,
        'scope': 'Hard limit applies only in generated mode; semantics and openings are conceptual.',
    }
    if recipe_type != 'hypercube':
        if openings:
            report['issues'].append({'code': 'openings_require_hypercube',
                                     'message': 'functional_openings допустимы только для HyperCube.'})
        report['passes_generation_constraints'] = not report['issues']
        return report
    if fit['fit'] in ('prefer_2d', 'unknown', 'candidate'):
        report['advice'].append({'code': 'station_shape_review', 'message': fit['guidance']})
    if len(matrix) != 18 or any(len(row) != 3 for row in matrix):
        report['issues'].append({'code': 'invalid_shape', 'message': 'HyperCube: 18×3.'})
        report['passes_generation_constraints'] = False
        return report
    empty_cells = {(FACES[r // 3], r % 3, c) for r,row in enumerate(matrix) for c,cell in enumerate(row) if cell is None}
    occupied = CAPACITY - len(empty_cells)
    report['density'] = {
        'occupied': occupied, 'capacity': CAPACITY, 'empty': len(empty_cells),
        'fill_percent': round(100 * occupied / CAPACITY, 2),
        'default_occupied': CAPACITY, 'min_occupied': CAPACITY - MAX_EMPTY,
        'max_empty': MAX_EMPTY,
        'empty_cells': [{'face': f, 'row': r, 'column': c} for f,r,c in sorted(empty_cells)],
        'functional_openings': [],
    }
    issues = report['issues']
    if len(empty_cells) > MAX_EMPTY:
        issues.append({'code': 'hypercube_too_sparse',
                       'message': f'Заполнено {occupied}/54; для нового HyperCube необходимо 50–54 ячейки.'})
    declared = set()
    for opening in openings:
        slot = (opening['face'], opening['row'], opening['column'])
        center = slot[1:] == (1, 1) and opening['purpose'] in _PORTS.get(slot[0], ())
        edge_vent = slot[0] in _SIDE_FACES and slot[1:] in _EDGE_SLOTS and opening['purpose'] == 'vent'
        allowed = (center or edge_vent) and not (kind == 'solar' and slot[0] == 'top')
        if slot in declared or slot not in empty_cells or not allowed or not opening['reason'].strip():
            issues.append({'code': 'invalid_functional_opening',
                           'message': 'Отверстие должно быть уникальной пустой клеткой допустимого положения и функции (центр или боковое ребро для вентиляции), с обоснованием.',
                           'opening': dict(opening)})
        else:
            report['density']['functional_openings'].append(dict(opening))
            declared.add(slot)
    undocumented = empty_cells - declared
    if undocumented:
        issues.append({'code': 'undocumented_openings',
                       'message': 'Каждой пустой клетке требуется осмысленное functional_openings.',
                       'count': len(undocumented)})
    if len(empty_cells):
        report['advice'].append({'code': 'functional_openings_rare',
                                 'message': 'Отверстия — редкие исключения: проверь роль каждого и сохрани полный корпус в остальных местах.'})
    report['passes_generation_constraints'] = not issues
    return report


def enforce_generation_policy(report):
    """Used only by generated MCP draft writes; read-only reviews remain advisory."""
    if report['mode'] == 'generated' and not report['passes_generation_constraints']:
        raise ValueError('Генерация рецепта: ' + '; '.join(item['message'] for item in report['issues']))
