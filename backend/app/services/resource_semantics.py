"""Conservative, explainable lexical taxonomy, not learned embeddings."""
from __future__ import annotations

import re
from collections import defaultdict

# Only explicit tokens from names/registry or exact conventional OreDict forms.
# No inference of physical color, supply rarity, or machine behavior from price.
_MATERIALS = {
    'iron': ('iron','железо','железный','железная','железный'),
    'gold': ('gold','golden','золото','золотой','золотая'),
    'copper': ('copper','медь','медный','медная'),
    'tin': ('tin','олово','оловянный','оловянная'),
    'silver': ('silver','серебро','серебряный','серебряная'),
    'lead': ('lead','свинец','свинцовый','свинцовая'),
    'steel': ('steel','сталь','стальной','стальная'),
    'bronze': ('bronze','бронза','бронзовый','бронзовая'),
    'aluminium': ('aluminum','aluminium','алюминий','алюминиевый','алюминиевая'),
    'nickel': ('nickel','никель','никелевый','никелевая'),
    'zinc': ('zinc','цинк','цинковый','цинковая'),
    'uranium': ('uranium','уран','урановый','урановая'),
    'titanium': ('titanium','титан','титановый','титановая'),
    'tungsten': ('tungsten','вольфрам','вольфрамовый'),
    'platinum': ('platinum','платина','платиновый'),
    'diamond': ('diamond','алмаз','алмазный','алмазная'),
    'emerald': ('emerald','изумруд','изумрудный'),
    'quartz': ('quartz','кварц','кварцевый'),
    'coal': ('coal','уголь','угольный'),
    'glass': ('glass','стекло','стеклянный','стеклянная'),
    'wood': ('wood','wooden','древесина','деревянный','деревянная'),
    'stone': ('stone','камень','каменный','каменная'),
    'rubber': ('rubber','резина','резиновый','резиновая'),
    'plastic': ('plastic','пластик','пластиковый'),
    'cloth': ('cloth','ткань','тканевый'),
    'leather': ('leather','кожа','кожаный'),
    'redstone': ('redstone','редстоун'),
    'obsidian': ('obsidian','обсидиан','обсидиановый'),
}
_FORMS = {
    'ingot': ('ingot','слиток','слитки'),
    'dust': ('dust','пыль','порошок'),
    'nugget': ('nugget','самородок','кусочек'),
    'ore': ('ore','руда','руды'),
    'gem': ('gem','самоцвет','драгоценный'),
    'plate': ('plate','plates','пластина','пластины'),
    'slab': ('slab','slabs','полублок','полублоки','storageslab'),
    'wire': ('wire','провод','проволока'),
    'cable': ('cable','кабель'),
    'gear': ('gear','шестерня','шестерёнка'),
    'rod': ('rod','стержень','прут'),
    'block': ('block','блок'),
    'sheet': ('sheet','лист'),
    'foil': ('foil','фольга'),
    'crystal': ('crystal','кристалл'),
    'cell': ('cell','ячейка','капсула'),
    'pipe': ('pipe','труба'),
    'circuit': ('circuit','схема','микросхема'),
}
_ROLES = {
    'machine': ('machine','механизм','машина','станок'),
    'power_storage': ('battery','accumulator','аккумулятор','батарея'),
    'power_transfer': ('cable','кабель','провод','wire'),
    'power_generation': ('generator','генератор'),
    'fluid_transfer': ('pipe','труба'),
    'storage': ('chest','сундук','tank','резервуар','контейнер'),
    'tool': ('wrench','гаечный','pickaxe','кирка','shovel','лопата','axe','топор','hammer','молот'),
    'weapon': ('sword','меч','bow'),
    'armor': ('helmet','шлем','chestplate','нагрудник','кираса','leggings','поножи','boots','ботинки','шлемы'),
    'food': ('bread','хлеб','apple','яблоко','cooked','жареный'),
}
_COLORS = {
    'red': ('red','красный','красная','красное'),
    'blue': ('blue','синий','синяя','синее'),
    'green': ('green','зелёный','зеленый','зелёная','зеленая'),
    'yellow': ('yellow','жёлтый','желтый','жёлтая','желтая'),
    'black': ('black','чёрный','черный','чёрная','черная'),
    'white': ('white','белый','белая','белое'),
    'orange': ('orange','оранжевый','оранжевая'),
    'purple': ('purple','violet','фиолетовый','фиолетовая'),
    'pink': ('pink','розовый','розовая'),
    'cyan': ('cyan','бирюзовый','бирюзовая'),
    'gray': ('gray','grey','серый','серая'),
    'brown': ('brown','коричневый','коричневая'),
}
_ORE_FORMS = ('ingot','dust','nugget','ore','gem','plate','wire','gear','rod','block','sheet','foil','crystal')
_MAT_SUFFIX = {alias: key for key, aliases in _MATERIALS.items() for alias in aliases if alias.isascii()}
_WEIGHTS = {'material': 4.0, 'form': 3.0, 'role': 3.0, 'color': 1.5, 'category': 1.0, 'custom': 2.0, 'domain': 0.5, 'mod_family': 1.2}


def words(value: str) -> set[str]:
    value = re.sub(r'([a-z0-9])([A-Z])', r'\1 \2', value)
    value = re.sub(r'([A-Z]+)([A-Z][a-z])', r'\1 \2', value)
    return set(re.findall(r'[^\W\d_]+', value.casefold(), flags=re.UNICODE))


def _matches(tokens, mapping):
    return {key for key, values in mapping.items() if tokens.intersection(values)}


def infer(entry) -> dict:
    name_tokens = words(f'{entry.display_ru} {entry.display_en}')
    registry_tokens = words(entry.canonical_key.split(':', 1)[-1])
    tokens = name_tokens | registry_tokens
    material = _matches(tokens, _MATERIALS)
    form = _matches(tokens, _FORMS)
    roles = _matches(tokens, _ROLES)
    colors = _matches(tokens, _COLORS)
    provenance: dict[str, str] = {}
    for group in entry.ore_groups:
        match = re.fullmatch(r'(' + '|'.join(_ORE_FORMS) + r')([A-Z][A-Za-z]*)', group)
        if match and match[2].lower() in _MAT_SUFFIX:
            material.add(_MAT_SUFFIX[match[2].lower()])
            form.add(match[1])
            provenance['ore_groups'] = 'oredict exact form/material names'
    # Disambiguate contextual meanings of "plate" before emitting a material
    # feature. Armor.plateCopper is wearable armor, storageSlab is a building
    # slab, and the head of a Tinkers tool is a tool component, not a generic
    # copper plate. These cases are observed in the real HiTech catalogue.
    registry_path=entry.canonical_key.split(':',1)[-1].casefold()
    if registry_path.startswith(('armor.','armour.','armor/','armour/')):
        roles.add('armor')
    if 'armor' in roles:
        form={'armor_piece'}
        roles.discard('crafting_material')
    elif entry.canonical_key.split(':',1)[0].casefold()=='tconstruct' and (
            re.search(r'(?:pickaxe|axe|shovel|hammer|excavator|mattock|scythe|sword|lumberaxe|broadaxe)head$',registry_path)
            or {'head','excavator'} <= registry_tokens):
        form={'tool_head'}
        roles.discard('tool')
        roles.add('tool_component')
    elif 'slab' in form or registry_path.endswith('slab'):
        form={'slab'}
        roles.add('building_material')
    mat = next(iter(material)) if len(material) == 1 else None
    frm = next(iter(form)) if len(form) == 1 else None
    if frm in {'ingot','dust','nugget','ore','gem','plate','wire','gear','rod','sheet','foil','crystal'}:
        roles.add('crafting_material')
    role_category = {
        'machine':'machine', 'power_storage':'technology','power_transfer':'technology',
        'power_generation':'technology','fluid_transfer':'technology','storage':'storage',
        'tool':'tool','tool_component':'component','building_material':'building','weapon':'weapon','armor':'armor','food':'food',
    }
    categories = {role_category[r] for r in roles if r in role_category}
    category = next(iter(categories)) if len(categories) == 1 else ('material' if not categories and 'crafting_material' in roles else None)
    tags = {f'role:{role}' for role in roles} | {f'color:{color}' for color in colors}
    if mat: tags.add(f'material:{mat}')
    if frm: tags.add(f'form:{frm}')
    if category: tags.add(f'category:{category}')
    for field in ('category','material','form','colors','roles'):
        value = {'category':category,'material':mat,'form':frm,'colors':colors,'roles':roles}[field]
        if value:
            provenance[field] = 'name/registry/OreDict lexical evidence'
    return {'category':category,'material':mat,'form':frm,'colors':sorted(colors),'roles':sorted(roles),
            'tags':sorted(tags),'purpose':None,'rarity':None,'provenance':provenance}


def apply_annotation(base: dict, annotation: dict) -> dict:
    result = {**base, 'provenance':dict(base['provenance'])}
    tags = set(base['tags'])
    for name in ('purpose','rarity','form'):
        if annotation[name] is not None:
            result[name] = annotation[name]
            result['provenance'][name] = 'manual annotation'
            if name == 'form':
                tags = {tag for tag in tags if not tag.startswith('form:')}
                tags.add(f'form:{annotation[name].casefold()}')
    if annotation['color'] is not None:
        result['colors'] = [annotation['color']]
        result['provenance']['colors'] = 'manual annotation'
        tags = {tag for tag in tags if not tag.startswith('color:')}
        tags.add(f'color:{annotation["color"].casefold()}')
    if annotation['tags']:
        tags.update(annotation['tags'])
        result['provenance']['tags'] = 'inferred lexical/mod context + manual annotation'
    elif tags:
        result['provenance']['tags'] = 'name/registry/OreDict lexical evidence and curated mod context' if 'mod_taxonomy' in result['provenance'] else 'name/registry/OreDict lexical evidence'
    result['tags'] = sorted(tags)
    return result


def weight(tag: str) -> float:
    return _WEIGHTS.get(tag.split(':',1)[0], _WEIGHTS['custom'])


def similarity(a: list[str], b: list[str]) -> tuple[float,list[str]]:
    from math import sqrt
    a, b = set(a), set(b)
    shared = a & b
    if not shared:
        return 0.0, []
    # Weighted binary cosine, no learned embedding. A weight contributes once
    # to the dot product, so common broad categories have less influence.
    score = sum(weight(t) for t in shared) / sqrt(sum(weight(t) for t in a) * sum(weight(t) for t in b))
    # Weak mod-context matches must not become a 100% cosine match solely
    # because both items have no individual lexical evidence.
    if all(t.startswith(('domain:','mod_family:')) for t in shared):
        score=min(score,0.15)
    return round(min(1.0, score), 6), sorted(shared, key=lambda x:(-weight(x),x))
