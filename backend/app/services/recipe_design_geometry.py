"""Deterministic geometry guidance; advice only, not a game recipe validator."""
from collections import Counter
from copy import deepcopy

FACES = ('front', 'back', 'left', 'right', 'top', 'bottom')
OPPOSING = (('front', 'back'), ('left', 'right'), ('top', 'bottom'))
ZONES = ('corner', 'edge', 'center', 'internal')
STATIONS = {
    'inventory': {'dimensions': [2, 2], 'recipe_types': ['ct_shaped', 'ct_shapeless'], 'hidden_cells': 0,
                  'guidance': 'Малые изделия и компоненты; все четыре позиции — углы, отдельной центральной ячейки нет.'},
    'crafting': {'dimensions': [3, 3], 'recipe_types': ['ct_shaped', 'ct_shapeless'], 'hidden_cells': 0,
                 'guidance': 'Центр — узел, углы и край — корпус, верх/низ — функциональные подсистемы.'},
    'avaritia': {'dimensions': [9, 9], 'recipe_types': ['avaritia_extreme_shaped'], 'hidden_cells': 0,
                 'guidance': 'Внешний периметр — оболочка, кольца внутри — подсистемы, центр — основной узел.'},
    'cubixcraft': {'dimensions': [9, 9], 'recipe_types': ['cubixcraft_shaped'], 'hidden_cells': 0,
                  'guidance': 'Используй кольца, локальные модули и соединения; количества следуют правилам станции.'},
    'hypercube': {'dimensions': [18, 3], 'face_dimensions': [3, 3], 'faces': list(FACES),
                  'recipe_types': ['hypercube'], 'hidden_cells': 0,
                  'guidance': '54 ячейки на шести гранях, не объём 3×3×3; новый сложный куб: 50–54 занятых клетки, по умолчанию 54.'},
}
CORE_RULES = (
    'Выбирай ингредиенты по документированной функции, происхождению, форме, цене и совместимости; цвет — только дополнительная подсказка.',
    'Углы и край формируют наружную оболочку/крепление; центральная и внутренние позиции обозначают функциональные узлы.',
    'Соседние компоненты должны объясняться связью функций: ядро–управление, корпус–крепление, источник–передача.',
    'Симметрия уместна для корпусов и повторяемых элементов, а управляемая асимметрия — для ручки, лезвия, входа, выхода, панели управления.',
    'В новом HyperCube заполняй 54 клетки функциональными материалами; до четырёх осмысленных отверстий — редкое исключение. Распределяй нужные количества, не добавляй случайный наполнитель. Точный импорт и ручные макеты сохраняют исходные пустоты.',
    'Геометрия не гарантирует работающую игровую механику; проверяй станцию, точные ID и правила сервера отдельно.',
    'Для бесформенного рецепта расположение не обладает структурным смыслом.',
    'Вращение вида куба не меняет рецепт; флаг cube_rotatable передаётся явно. Допустимые вращения определяет сервер, не этот анализатор.',
)
# IDs are durable; text describes conceptual positions, never new or invisible slots.
_TEMPLATES = {
    'solar': ('Панель сверху, каркас по краям, преобразователь и электрические компоненты в центре/снизу.',
              ['shell', 'collector', 'conversion', 'power'], {'top': 'светоприёмная поверхность', 'bottom': 'выход энергии', 'front': 'преобразователь', 'back': 'крепление', 'left': 'каркас', 'right': 'каркас'}, 'mirror_shell'),
    'machine': ('Оболочка и усиление снаружи, рабочий механизм внутри, отдельные вход и выход.',
                ['shell', 'core', 'control', 'input', 'output', 'power'], {'front': 'управление', 'back': 'ввод/вывод', 'left': 'корпус', 'right': 'корпус', 'top': 'рабочий узел', 'bottom': 'питание/опора'}, 'mirror_shell_asymmetric_ports'),
    'storage': ('Внешняя оболочка защищает содержимое; центральные позиции обозначают ёмкость, интерфейс управления асимметричен.',
                ['shell', 'capacity', 'access', 'control'], {'front': 'доступ', 'back': 'интерфейс', 'left': 'оболочка', 'right': 'оболочка', 'top': 'ёмкость', 'bottom': 'опора'}, 'mirror_shell_asymmetric_access'),
    'energy_core': ('Энергетический узел в центре; проводящий контур, стабилизация и защита вокруг.',
                    ['core', 'conductor', 'stabilizer', 'shell'], {'front': 'ядро', 'back': 'ввод/вывод', 'left': 'стабилизация', 'right': 'стабилизация', 'top': 'изоляция', 'bottom': 'энергоподвод'}, 'balanced_shell'),
    'bee_machine': ('Пчелиная среда, рамки/соты вокруг зоны обработки; управление, питание и отдельный выход по назначению.',
                    ['habitat', 'bee_component', 'control', 'shell', 'output'], {'front': 'управление', 'back': 'выход продукции', 'left': 'каркас/соты', 'right': 'каркас/соты', 'top': 'среда обитания', 'bottom': 'питание/опора'}, 'mirror_habitat_asymmetric_ports'),
    'block': ('Для сложного кубического блока: цельная структура из материала, симметричная оболочка и осмысленные соединения.',
              ['shell', 'structure', 'binding'], {'front': 'структура', 'back': 'структура', 'left': 'оболочка', 'right': 'оболочка', 'top': 'структура', 'bottom': 'основание'}, 'mirror_shell'),
    'armor': ('Форма брони напоминает силуэт изделия на плоской сетке; слои защиты и энергетические узлы по назначению. Предпочитай shaped/Avaritia.',
              ['protection', 'binding', 'power'], {}, 'visual_intent'),
    'tool': ('Сохраняй силуэт: рукоять на одном конце, рабочая головка на другом, связь через крепление.',
             ['handle', 'working_head', 'binding'], {'front': 'рабочая головка', 'back': 'рукоять', 'left': 'крепление', 'right': 'крепление', 'top': 'рабочая поверхность', 'bottom': 'рукоять/основание'}, 'intentional_asymmetry'),
    'handle': ('Продольная форма рукояти, материал стержня и покрытие захвата, крепление только на необходимом конце.',
               ['shaft', 'grip', 'binding'], {'front': 'крепление', 'back': 'захват', 'left': 'покрытие', 'right': 'покрытие', 'top': 'стержень', 'bottom': 'основание'}, 'intentional_asymmetry'),
    'blade': ('Продольная режущая форма, рабочая кромка с одной стороны, хвостовик и крепление с другой.',
              ['blade_material', 'edge', 'binding'], {'front': 'рабочая кромка', 'back': 'крепление', 'left': 'материал лезвия', 'right': 'материал лезвия', 'top': 'вершина', 'bottom': 'хвостовик'}, 'intentional_asymmetry'),
    'decor': ('Форма и сочетание материалов важнее механизмов; повторяющиеся части можно зеркалить, орнамент может быть асимметричным.',
              ['surface', 'structure', 'ornament'], {'front': 'видимая отделка', 'back': 'основание', 'left': 'боковая отделка', 'right': 'боковая отделка', 'top': 'верхняя поверхность', 'bottom': 'опора'}, 'visual_intent'),
}
_ALIASES = {'ct_shaped': 'crafting', 'ct_shapeless': 'crafting', 'avaritia_extreme_shaped': 'avaritia',
            'cubixcraft_shaped': 'cubixcraft', '2x2': 'inventory', '3x3': 'crafting', '9x9': 'avaritia'}


def design_templates(station=None, output_kind=None):
    """Return a fresh JSON-serializable rulebook, optionally scoped by known ID."""
    station_key = _ALIASES.get(station, station)
    stations = [{'station': key, **deepcopy(value)} for key, value in STATIONS.items() if station_key is None or key == station_key]
    templates = [{'output_kind': key, 'layout': value[0], 'functional_roles': list(value[1]),
                  'cube_faces': dict(value[2]), 'symmetry_intent': value[3]}
                 for key, value in _TEMPLATES.items() if output_kind is None or output_kind == key]
    return {'version': 1, 'advisory': True, 'stations': stations, 'templates': templates, 'rules': list(CORE_RULES),
            'supported_stations': list(STATIONS), 'supported_output_kinds': list(_TEMPLATES),
            'unknown_station': station if station is not None and not stations else None,
            'unknown_output_kind': output_kind if output_kind is not None and not templates else None}


def _zone(row, col, n):
    border_r, border_c = row in (0, n-1), col in (0, n-1)
    if border_r and border_c:
        return 'corner'
    if border_r or border_c:
        return 'edge'
    return 'center' if row == col == n//2 else 'internal'


def _roles(cell, ingredient_roles):
    if cell is None:
        return ()
    value = ingredient_roles.get(cell, ())
    if isinstance(value, str):
        return (value,)
    if isinstance(value, (tuple, list, set)):
        return tuple(sorted({v for v in value if isinstance(v, str) and v}))
    return ()


def _symmetry(grid):
    n = len(grid)
    transforms = {'horizontal': lambda r,c: (r,n-1-c), 'vertical': lambda r,c: (n-1-r,c),
                  'rotation_180': lambda r,c: (n-1-r,n-1-c), 'rotation_90': lambda r,c: (c,n-1-r)}
    result = {}
    for key, transform in transforms.items():
        comparisons = [(grid[r][c], grid[s][t]) for r in range(n) for c in range(n)
                       for s,t in [transform(r,c)] if (r,c) != (s,t) and (grid[r][c] is not None or grid[s][t] is not None)]
        total = len(comparisons)
        result[key] = {'occupied': round(sum((a is None) == (b is None) for a,b in comparisons)/total, 4) if total else None,
                       'identity': round(sum(a == b for a,b in comparisons)/total, 4) if total else None,
                       'compared': total}
    return result


def _grid_stats(grid, ingredient_roles, shaped=True):
    n = len(grid)
    stats = {zone: {'capacity': 0, 'occupied': 0} for zone in ZONES}
    roles, zone_roles, adjacency = Counter(), {zone: Counter() for zone in ZONES}, Counter()
    edges = 0
    for row in range(n):
        for col in range(n):
            cell, zone = grid[row][col], _zone(row,col,n)
            stats[zone]['capacity'] += 1
            if cell is None:
                continue
            stats[zone]['occupied'] += 1
            rc = _roles(cell, ingredient_roles)
            roles.update(rc)
            zone_roles[zone].update(rc)
            for nr,nc in ((row+1,col),(row,col+1)):
                if nr < n and nc < n and grid[nr][nc] is not None:
                    edges += 1
                    pairs = {'|'.join(sorted((a,b))) for a in rc for b in _roles(grid[nr][nc], ingredient_roles)}
                    adjacency.update(pairs)
    return {'occupied': sum(z['occupied'] for z in stats.values()), 'capacity': n*n,
            'zones': stats if shaped else {}, 'roles': dict(roles),
            'zone_roles': {z: dict(c) for z,c in zone_roles.items()} if shaped else {},
            'symmetry': _symmetry(grid) if shaped else {},
            'adjacency': {'occupied_edges': edges, 'role_pairs': dict(adjacency)} if shaped else {}}


def review_geometry(recipe_type, matrix, ingredient_roles=None, output_kind=None):
    """Review declared occupied cells/roles; never enforce aesthetic choices or mutate the input."""
    valid_type = recipe_type in ('ct_shaped','ct_shapeless','hypercube','avaritia_extreme_shaped','cubixcraft_shaped')
    n = 3 if recipe_type == 'hypercube' else 9 if recipe_type in ('avaritia_extreme_shaped','cubixcraft_shaped') else len(matrix) if isinstance(matrix,(tuple,list)) else 0
    rows_expected = 18 if recipe_type == 'hypercube' else n
    valid = (valid_type and isinstance(matrix,(tuple,list)) and n in (2,3,9) and
             (recipe_type not in ('ct_shaped','ct_shapeless') or n in (2,3)) and len(matrix)==rows_expected and
             all(isinstance(row,(tuple,list)) and len(row)==n and all(v is None or isinstance(v,str) and bool(v.strip()) for v in row) for row in matrix))
    if not valid:
        return {'valid_shape': False, 'advisory': True, 'recipe_type': recipe_type,
                'warnings': [{'code':'invalid_shape','message':'Размеры или тип клеток не соответствуют ожидаемой сетке станции; проверь формат рецепта.'}]}
    ingredient_roles = ingredient_roles or {}
    result = {'valid_shape': True, 'advisory': True, 'recipe_type': recipe_type, 'warnings': [],
              'output_kind': output_kind, 'template': (design_templates(output_kind=output_kind)['templates'] or [None])[0] if output_kind else None}
    if recipe_type != 'hypercube':
        result.update(_grid_stats(matrix, ingredient_roles, recipe_type != 'ct_shapeless'))
        return result
    faces = {face: _grid_stats(matrix[i*3:i*3+3],ingredient_roles) for i,face in enumerate(FACES)}
    total_roles = Counter(); total_zone_roles = {zone: Counter() for zone in ZONES}; total_zones = {z:{'capacity':0,'occupied':0} for z in ZONES}; adjacency = Counter()
    for stats in faces.values():
        total_roles.update(stats['roles']); adjacency.update(stats['adjacency']['role_pairs'])
        for z in ZONES:
            total_zone_roles[z].update(stats['zone_roles'][z]); total_zones[z]['capacity'] += stats['zones'][z]['capacity']; total_zones[z]['occupied'] += stats['zones'][z]['occupied']
    occupied = sum(f['occupied'] for f in faces.values())
    result.update({'faces':faces, 'occupied':occupied,'capacity':54,'zones':total_zones,'roles':dict(total_roles),
                   'zone_roles':{z:dict(v) for z,v in total_zone_roles.items()},
                   'symmetry':{'per_face': {f:s['symmetry'] for f,s in faces.items()}, 'scope':'face-local only; no assumed 3D orientation mapping'},
                   'adjacency':{'occupied_edges':sum(s['adjacency']['occupied_edges'] for s in faces.values()),'role_pairs':dict(adjacency),'scope':'same-face orthogonal neighbors only'},
                   'opposing_faces':[{'a':a,'b':b,'occupied_a':faces[a]['occupied'],'occupied_b':faces[b]['occupied'],'roles_a':faces[a]['roles'],'roles_b':faces[b]['roles']} for a,b in OPPOSING],
                   'hidden_cells':0,'rotation_note': CORE_RULES[-1]})
    empty = [name for name,s in faces.items() if not s['occupied']]
    if empty and occupied >= 8:
        result['warnings'].append({'code':'complex_empty_faces','faces':empty,'message':'Для сложного куба проверь, оправданы ли пустые грани; не заполняй их только ради симметрии.'})
    return result
