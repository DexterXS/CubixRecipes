"""Conservative, explainable lexical taxonomy, not learned embeddings."""
from __future__ import annotations

import re
from collections import defaultdict
from app.services.resource_lexicon import MATERIAL_TERMS, FORM_TERMS, FORM_ROLES, ROLE_CATEGORIES, PURPOSE_BY_ROLE, ORE_GROUP_FORMS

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
# Extend curated explicit bilingual words without stemming arbitrary registry IDs.
for key,values in MATERIAL_TERMS.items():
    _MATERIALS[key]=tuple(set(_MATERIALS.get(key,())) | set(values.split()))
for key,values in FORM_TERMS.items():
    _FORMS[key]=tuple(set(_FORMS.get(key,())) | set(values.split()))
_ORE_FORMS = ('ingot','dust','nugget','ore','gem','plate','wire','gear','rod','block','sheet','foil','crystal')
_MAT_SUFFIX = {alias: key for key, aliases in _MATERIALS.items() for alias in aliases if alias.isascii()}
_WEIGHTS = {'material': 4.0, 'form': 3.0, 'role': 3.0, 'color': 1.5, 'category': 1.0, 'custom': 2.0, 'domain': 0.5, 'mod_family': 1.2, 'rarity':0.7, 'display_color':0.35, 'display_shade':0.35, 'silhouette':0.25}
_MATERIAL_FORMS={'ingot','dust','powder','nugget','ore','gem','plate','wire','gear','rod','sheet','foil','crystal','fiber','ball'}
_TOOLPART_REGISTRY={'binding','toughbinding','crossbar','signhead','toolrod','toughrod','arrowhead','fletching','bowstring','crossbowlimbpart','crossbowbodypart','crossbowlimb','crossbowbody','largeswordblade','swordblade','knifeblade','shurikenblade','handguard','wideguard','fulguard'}
_GRAPH_ROLES={'recipe_ingredient','recipe_output'}


def words(value: str) -> set[str]:
    value = re.sub(r'([a-z0-9])([A-Z])', r'\1 \2', value)
    value = re.sub(r'([A-Z]+)([A-Z][a-z])', r'\1 \2', value)
    return set(re.findall(r'[^\W\d_]+', value.casefold(), flags=re.UNICODE))


def _inverse(mapping):
    index=defaultdict(set)
    for key,values in mapping.items():
        for word in values:index[word].add(key)
    return dict(index)


_MATERIAL_INDEX=_inverse(_MATERIALS)
_FORM_INDEX=_inverse(_FORMS)
_ROLE_INDEX=_inverse(_ROLES)
_COLOR_INDEX=_inverse(_COLORS)


def _matches(tokens,index):
    return {match for token in tokens for match in index.get(token,())}


def _ore_evidence(groups):
    forms=set();materials=set()
    for group in groups:
        folded=group.casefold()
        if folded in ORE_GROUP_FORMS:
            form=ORE_GROUP_FORMS[folded]
            # String and slimeball are not electrical wire or mineral shards.
            forms.add({'string':'fiber','slimeball':'ball'}.get(folded,form))
            if folded in {'logwood','plankwood','slabwood','stairwood','fencewood','doorwood','stickwood'}:
                materials.add('wood')
            if folded=='treesapling': materials.add('plant')
        if folded.startswith('crop') and len(group)>4: forms.add('crop')
        if folded.startswith('dye') or folded=='pigment': forms.add('dye')
        match=re.fullmatch(r'('+'|'.join(_ORE_FORMS)+r')([A-Z][A-Za-z]*)',group)
        if match and match[2].lower() in _MAT_SUFFIX:
            materials.add(_MAT_SUFFIX[match[2].lower()]); forms.add(match[1])
    return forms,materials


def _specific_registry(mod,path,tokens):
    """Strong exact family/path evidence overrides generic base-ID words."""
    if mod=='cubix_crypto':
        specs=(
            (r'(?:immersion_)?mining_rig_', 'mining_rig'),
            (r'(?:broken_)?asic_', 'asic'), (r'gpu_', 'gpu'),
            (r'oil_rig_core$', 'oil_rig'), (r'oil_refinery_core$', 'refinery'),
            (r'(?:diesel|petrol|solid_fuel|wind)_generator_core$', 'generator'),
            (r'substation$', 'substation'),(r'mr_fan_|sfg_fan$', 'fan'),
            (r'(?:mr|pj)_pump_', 'pump'),(r'mr_radiator_', 'radiator'),
        )
        for regex,form in specs:
            if re.match(regex,path): return form
    if mod in {'appliedenergistics2','ae2stuff','ae2fc','cubix_ae','cubixae_forestry','cubixaespawners'}:
        ae_specs=((r'(?=.*storage)(?=.*cell)|.*storagecell','storage_cell'),
                  (r'.*assembler','assembler'),(r'.*interface','interface'),
                  (r'.*controller','controller'),(r'.*terminal','terminal'),
                  (r'.*(?:importbus|exportbus|storagebus|import_bus|export_bus|storage_bus)','network_bus'),
                  (r'.*drive','network_drive'))
        for regex,form in ae_specs:
            if re.fullmatch(regex+r'.*',path): return form
        if {'ячейка','хранения'}<=tokens: return 'storage_cell'
        if {'мэ','накопитель'}<=tokens: return 'network_drive'
    if mod=='energyadditions':
        if 'solar' in path: return 'solar_panel'
        if 'charger' in path: return 'charger'
        if 'furnace' in path: return 'furnace'
        if 'quarry' in path: return 'quarry'
        if 'replicator' in path: return 'replicator'
        if 'radar' in path: return 'radar'
        if 'vajra' in path: return 'tool'
        if 'autokiller' in path or 'rectifier' in path: return 'machine'
        if 'powerconfigurator' in path: return 'tool'
        if path.endswith('core') and 'energy' in path: return 'energy_core'
    if mod=='forestry':
        if path.startswith(('apiculture','alveary','apiary')): return 'apiary'
        if path.startswith('crated'): return 'crate'
        if path.startswith('butterfly'): return 'butterfly'
        if path in {'factory','factory2','factory3'}:
            return 'machine'
        if 'fertilizer' in path or path in {'mulch','humus'}:
            return 'crop'
    if mod=='ic2':
        if path.startswith('reactor'): return 'reactor_part'
        if path.startswith('itemmox') or path.startswith('itemuranium'): return 'fuel'
        if 'treetap' in path: return 'treetap'
        if 'toolpainter' in path: return 'tool'
        if 'energypack' in path or 'lappack' in path: return 'battery'
    if mod=='thermalexpansion':
        if path in {'augment','augments'}: return 'augment'
        if path in {'strongbox','cache'}: return 'strongbox'
        if path in {'device','transfuser'}: return 'machine'
    if mod=='enderio':
        if re.search(r'(?:sagmill|crusher|alloysmelter|alloy_smelter|sliceandsplice|poweredspawner)',path): return 'machine'
    if mod in {'appliedenergistics2','ae2stuff','ae2fc','cubix_ae'}:
        if 'paintball' in path: return 'paintball'
        if 'cellworkbench' in path: return 'workbench'
    if mod=='chisel':
        if path in {'chisel','diamondchisel','ironchisel'}: return 'tool'
        if 'autochisel' in path: return 'machine'
    if 'spawnegg' in path or 'spawn_egg' in path: return 'spawn_egg'
    if 'spawner' in path: return 'spawner'
    if mod=='forgemicroblock':
        return 'microblock'
    if path.startswith(('armor.','armour.','armor/','armour/')):
        return 'armor_piece'
    if mod in {'tconstruct','extratic'}:
        if re.search(r'(?:pickaxe|axe|shovel|hammer|excavator|mattock|scythe|sword|lumberaxe|broadaxe)head$',path):
            return 'tool_head'
        if path in _TOOLPART_REGISTRY or path.endswith(('binding','crossbar','blade','limbpart','bodypart')):
            return 'tool_component'
        if path.endswith('pattern'): return 'pattern'
    if path.endswith('slab') or path.endswith('slabs'): return 'slab'
    return None


def _choose_form(forms):
    # A specific named part outweighs generic “block”, “machine”, or
    # “component”; genuine contradictory specific forms remain unknown.
    if len(forms)>1:
        forms=forms-{'block','machine','machine_part','decorative_block'}
    if forms=={'dust','powder'}: return 'dust'
    if forms=={'seed','crop'}: return 'seed'
    if forms=={'sapling','seed'}: return 'sapling'
    if forms=={'log','plank'}: return None
    if forms=={'flower','crop'}: return 'flower'
    if forms=={'fruit','food'}: return 'fruit'
    if forms=={'cell','container'}: return 'cell'
    if forms=={'cell','capsule'}: return 'capsule'
    if forms=={'core','energy_core'}: return 'energy_core'
    if forms=={'condenser','capacitor'}: return 'capacitor'
    if forms=={'plant','sapling'}: return 'sapling'
    if forms=={'plant','flower'}: return 'flower'
    if forms=={'plate','plate_mold'}: return 'plate_mold'
    if forms=={'module','machine_part'}: return 'module'
    if forms=={'battery','container'}: return 'battery'
    if forms=={'upgrade','module'}: return 'upgrade'
    if forms=={'solar_panel','generator'}: return 'solar_panel'
    return next(iter(forms)) if len(forms)==1 else None


def infer(entry) -> dict:
    name_tokens=words(f'{entry.display_ru} {entry.display_en}')
    mod,path=entry.canonical_key.split(':',1)
    mod,path=mod.casefold(),path.casefold()
    registry_tokens=words(entry.canonical_key.split(':',1)[-1])
    tokens=name_tokens | registry_tokens
    name_material=_matches(name_tokens,_MATERIAL_INDEX)
    reg_material=_matches(registry_tokens,_MATERIAL_INDEX)
    ore_forms,ore_material=_ore_evidence(entry.ore_groups)
    # Display name is variant-level information; only fill from exact OreDict
    # or explicit registry terms if the more specific source gives no material.
    material=name_material or ore_material or reg_material
    mat=next(iter(material)) if len(material)==1 else None
    compound=(
        ('dark_steel',{'dark','steel'},{'тёмная','сталь'}),
        ('redstone_alloy',{'redstone','alloy'},{'редстоуновый','сплав'}),
        ('conductive_iron',{'conductive','iron'},{'проводящее','железо'}),
        ('energetic_alloy',{'energetic','alloy'},{'энергетический','сплав'}),
        ('vibrant_alloy',{'vibrant','alloy'},{'вибрирующий','сплав'}),
        ('pulsating_iron',{'pulsating','iron'},{'пульсирующее','железо'}),
        ('certus_quartz',{'certus','quartz'},{'истинный','кварц'}),
        ('dark_oak',{'dark','oak'},{'тёмный','дуб'}),
    )
    for value,english,russian in compound:
        if english<=tokens or russian<=tokens:
            mat=value;break
    # Prefer the exact variant name and OreDict group over generic base IDs
    # (e.g. dozens of variants under a single registry with “multiMaterial”).
    name_forms=_matches(name_tokens,_FORM_INDEX)
    registry_forms=_matches(registry_tokens,_FORM_INDEX)
    lexical_roles=_matches(tokens,_ROLE_INDEX)
    frm=_specific_registry(mod,path,tokens)
    forced=frm is not None
    if 'armor' in lexical_roles:
        # A part named "plateCopper" is wearable armor in ThermalFoundation.
        frm='armor_piece';forced=True
    if not frm:
        if len(ore_forms)==1 and (not name_forms or not _choose_form(name_forms)):
            frm=next(iter(ore_forms))
        else:
            frm=_choose_form(name_forms) or _choose_form(ore_forms) or _choose_form(registry_forms)
    if frm in {'sapling','seed','flower','leaves','crop','fruit','pollen','plant','root','moss','fungus'} and mat not in {'fertilizer'}:
        mat='plant'
    if frm in {'log','plank'}:
        mat='wood'
    if frm in {'bee','larva'}:
        # Bee species are living creatures; material composition unavailable.
        mat=None
    # Known block building forms and dedicated decorative namespaces.
    if not frm and mod=='chisel' and (mat or not lexical_roles):
        frm='decorative_block'
    if not frm and mod in {'cubixdeco','chisel'} and not lexical_roles and mod=='cubixdeco':
        # This is content-family scope, not a claim about exact shape.
        lexical_roles={'decorative'}
    if not frm and mod=='botany' and ('ceramic' in path or 'stained' in path):
        frm='decorative_block'
    if frm in {'decorative_block','block'} and mod in {'chisel','botany','cubixdeco'}:
        lexical_roles.add('building_material')
    roles=set(FORM_ROLES.get(frm,()))
    if frm in _MATERIAL_FORMS:
        roles.add('crafting_material')
    if frm=='tool_head': roles.add('tool_component')
    if frm=='tool': roles.add('tool')
    if frm=='armor_piece': roles.add('armor')
    if frm=='slab': roles.add('building_material')
    if frm=='block':
        # Block is a named shape only; material-based general blocks are
        # construction resources, but never assign this to a named machine.
        if mat and not lexical_roles.intersection({'machine','storage','power_storage','power_generation'}):
            roles.add('building_material')
        elif not lexical_roles:
            roles.add('placeable_block')
    # A recognized form provides the most specific role context. Suppress
    # misleading secondary nouns in upgrade/parts descriptions, e.g.
    # "модуль улучшения меча" is not a weapon itself.
    if frm in {'module','upgrade','machine_part','tool_component','tool_head','pattern','gpu','armor_piece','mining_rig','asic','oil_rig','refinery'}:
        if frm=='module' and 'upgrade' in name_forms: roles.add('upgrade')
    elif roles:
        # Add only compatible lexical roles, not contradictory categories.
        base_categories={ROLE_CATEGORIES.get(r) for r in roles}
        roles.update(r for r in lexical_roles if ROLE_CATEGORIES.get(r) in base_categories)
    else:
        roles.update(lexical_roles)
    # Named raw materials without a distinct shape remain useful resources.
    if not roles and mat:
        roles.add('crafting_material')
    category=None
    categories={ROLE_CATEGORIES[r] for r in roles if r in ROLE_CATEGORIES}
    if len(categories)==1:
        category=next(iter(categories))
    elif 'machine' in roles:
        category='machine'
    elif 'plant_growth' in roles or 'plant_resource' in roles:
        category='plant'
    elif 'building_material' in roles:
        category='building'
    elif 'bee_breeding' in roles or 'bee_product' in roles:
        category='bee'
    elif roles.intersection({'upgrade','machine_component','tool_component'}):
        category='component'
    # Lexical colors use the variant display name first to avoid inheriting
    # default/base-ID colors from a different metadata variant.
    colors=_matches(name_tokens,_COLOR_INDEX) or _matches(registry_tokens,_COLOR_INDEX)
    if len(colors)>1:
        colors=set()  # ambiguous wording; actual sprite palette is separate.
    purpose=None
    for role in ('crypto_mining','oil_extraction','oil_processing','plant_growth','bee_breeding','bee_product','upgrade',
                 'tool_component','machine_component','power_generation','power_storage','power_transfer','fluid_transfer',
                 'wood_resource','building_material','decorative','food','potion','agriculture','plant_resource','machine',
                 'armor','weapon','tool','storage','data_storage','data_network','data_transfer','crafting_machine','mining_machine','weapon_component','fuel','item_transfer','creature_item','container','fluid_resource','dye','crafting_material','crafting_template',
                 'magic_component','sensor','currency','utility','transport','equipment','redstone_control','entity_spawn','cooking_tool','progression','decoration','component','placeable_block'):
        if role in roles:
            purpose=PURPOSE_BY_ROLE.get(role)
            break
    if frm=='sapling': purpose='Саженец для выращивания дерева.'
    tags={f'role:{role}' for role in roles} | {f'color:{color}' for color in colors}
    if mat: tags.add(f'material:{mat}')
    if frm: tags.add(f'form:{frm}')
    if category: tags.add(f'category:{category}')
    if frm in {'sapling','log','plank','leaves'}:
        species={'oak':{'oak','дуб','дуба','дубовый'},'dark_oak':{'darkoak','тёмнодубовый','темнодубовый','тёмнодубовая','темнодубовая'},
                 'birch':{'birch','берёза','береза','берёзы','березы','берёзовый','березовый'},
                 'spruce':{'spruce','ель','ели','еловый'},'acacia':{'acacia','акация','акации'},
                 'jungle':{'jungle','тропический','тропического'}}
        trees=[n for n,terms in species.items() if tokens&terms]
        # Minecraft's Russian variant label uses the genitive: «тёмного дуба».
        # Accept the explicit adjective in its inflected forms, with or without
        # ё, only when an oak marker is also present.
        dark_modifiers={'dark','тёмный','темный','тёмного','темного','тёмная','темная',
                        'тёмной','темной','тёмное','темное','тёмные','темные','тёмным','темным'}
        if (tokens & species['oak'] and tokens & dark_modifiers) or tokens & species['dark_oak']:
            trees=['dark_oak']
        if len(trees)==1:tags.add(f'species:{trees[0]}')
    provenance={}
    if ore_forms or ore_material: provenance['ore_groups']='OreDict exact registry/meta/NBT or explicit wildcard evidence'
    fields={'category':category,'material':mat,'form':frm,'colors':colors,'roles':roles,'purpose':purpose}
    for field,value in fields.items():
        if value:
            provenance[field]='curated item-name/registry/OreDict inference' if forced or field=='purpose' else 'name/registry/OreDict lexical evidence'
    # No reliable rarity field exists in the source catalogue; labels like
    # "limited edition" in product names are not objective game rarity.
    return {'category':category,'material':mat,'form':frm,'colors':sorted(colors),'roles':sorted(roles),
            'tags':sorted(tags),'purpose':purpose,'rarity':None,'provenance':provenance}


def _normalized_tag(value):
    return re.sub(r'\s+',' ',value.strip().casefold())


def apply_annotation(base: dict, annotation: dict) -> dict:
    result={**base,'provenance':dict(base['provenance'])}
    tags=set(base['tags'])
    overrides=set()
    for name in ('purpose','rarity','form','material','category'):
        value=annotation.get(name)
        if value is not None:
            result[name]=value
            result['provenance'][name]='manual annotation'
            if name!='purpose':
                tags={tag for tag in tags if not tag.startswith(name+':')}
                tags.add(f'{name}:{_normalized_tag(value)}')
                overrides.add(name)
    if annotation.get('color') is not None:
        result['colors']=[annotation['color']]
        result['provenance']['colors']='manual annotation'
        tags={tag for tag in tags if not tag.startswith('color:')}
        tags.add(f'color:{_normalized_tag(annotation["color"])}')
        overrides.add('color')
    if annotation.get('roles') is not None:
        graph=[role for role in base.get('roles',()) if role in _GRAPH_ROLES]
        result['roles']=list(dict.fromkeys([*annotation['roles'],*graph]))
        result['provenance']['roles']='manual annotation + observed graph roles' if graph else 'manual annotation'
        tags={tag for tag in tags if not tag.startswith('role:')}
        tags.update(f'role:{_normalized_tag(role)}' for role in result['roles'])
        overrides.add('role')
    if annotation.get('tags'):
        tags.update(tag for tag in annotation['tags'] if tag.split(':',1)[0].casefold() not in overrides)
        result['provenance']['tags']='inferred lexical/mod context + manual annotation'
    elif tags:
        result['provenance']['tags']='name/registry/OreDict lexical evidence and curated mod context' if 'mod_taxonomy' in result['provenance'] else 'name/registry/OreDict lexical evidence'
    result['tags']=sorted(tags)
    return result


def weight(tag: str) -> float:
    if tag in {'role:recipe_ingredient','role:recipe_output'}: return 0.4
    if tag.startswith('species:'): return 1.2
    if tag.startswith(('geometry:','face_','appearance:')): return .12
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
