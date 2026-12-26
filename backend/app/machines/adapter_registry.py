"""Reviewed MineTweaker / ModTweaker 1.7.10 recipe operation signatures.

Only these trusted operations can generate scripts. Documentation evidence is
not proof that Cubix's current server-side fork exposes the operation.
"""
from __future__ import annotations

from dataclasses import dataclass

IC2_DOC = 'https://docs.blamejared.com/MineTweaker/en/mods/ic2_support/'
TE_DOC = 'https://docs.blamejared.com/MineTweaker/en/modtweaker/thermal_expansion_support/'
FURNACE_DOC = 'https://docs.blamejared.com/MineTweaker/en/tutorials/1.7.x/furnace/'
IE_DOC = 'https://docs.blamejared.com/MineTweaker/en/mods/immersive_engineering_support/'
ENDERIO_DOC = 'https://github.com/GTNewHorizons/GT-New-Horizons-Modpack/blob/master/config/enderio/AlloySmelterRecipes_Core.xml'
TCON_DOC = 'https://docs.blamejared.com/MineTweaker/en/modtweaker/tconstruct_support/'
INT_MAX = 2_147_483_647


@dataclass(frozen=True)
class Field:
    id: str
    label: str
    kind: str = 'item'
    role: str = 'input'
    required: bool = True
    minimum: int | float = 1
    maximum: int | float = INT_MAX

    @property
    def slot_type(self) -> str:
        return {'int': 'number', 'float': 'number', 'item_list': 'list',
                'fluid_list': 'list'}.get(self.kind, self.kind)


@dataclass(frozen=True)
class Operation:
    id: str
    mod_id: str
    name: str
    call: str
    fields: tuple[Field, ...]
    doc: str
    observed: bool = False
    note: str = ''
    format: str = 'zs'

    @property
    def template(self) -> str:
        if self.format == 'xml':
            return ('<AlloySmelterRecipes><recipeGroup><recipe energyCost="{energy}">'
                    '<input>{input}{input2}{input3}</input><output>{output}{xp}</output>'
                    '</recipe></recipeGroup></AlloySmelterRecipes>')
        return self.call + '(' + ', '.join('{' + field.id + '}' for field in self.fields) + ');'


def input_item(id: str = 'input', label: str = 'Вход', *, required: bool = True) -> Field:
    return Field(id, label, required=required)


def output_item(id: str = 'output', label: str = 'Результат', *, required: bool = True) -> Field:
    return Field(id, label, role='output', required=required)


def fluid(id: str, label: str, role: str = 'input') -> Field:
    return Field(id, label, 'fluid', role)


def number(id: str, label: str, *, minimum: int | float = 1, maximum: int | float = INT_MAX,
           required: bool = True, decimal: bool = False) -> Field:
    return Field(id, label, 'float' if decimal else 'int', 'parameter', required, minimum, maximum)


def _ic2(id: str, name: str, method: str, *, observed: bool = False) -> Operation:
    return Operation('ic2.' + id, 'IC2', name, 'mods.ic2.' + method,
                     (output_item(), input_item()), IC2_DOC, observed,
                     'MineTweaker 3: добавление; удаление и повторная загрузка не гарантируются.')


def _thermal(id: str, name: str, method: str, *, two_inputs: bool = False,
             secondary: bool = False, observed: bool = False) -> Operation:
    fields = [RF, input_item()]
    if two_inputs:
        fields.append(input_item('input2', 'Второй вход'))
    fields.append(output_item())
    if secondary:
        fields += [SECONDARY, PERCENT]
    return Operation('thermal.' + id, 'ThermalExpansion', name,
                     'mods.thermalexpansion.' + method, tuple(fields), TE_DOC, observed)


RF = number('energy', 'Энергия за рецепт, RF')
RF_TICK = number('energyPerTick', 'Энергия за тик, RF/t')
TIME = number('time', 'Время, тики')
SECONDARY = output_item('secondary', 'Дополнительный результат', required=False)
PERCENT = number('chance', 'Шанс дополнительного результата, %', minimum=0, maximum=100, required=False)
DECIMAL_CHANCE = number('chance', 'Шанс дополнительного результата, 0–1', minimum=0, maximum=1,
                        required=False, decimal=True)
OUTPUTS = Field('outputs', 'Результаты', 'item_list', 'output')
WATER = number('water', 'Расход воды, mB')
TEMPERATURE = number('temperature', 'Минимальная температура')
LIQUID = fluid('fluid', 'Жидкость, mB')
FLUID_OUT = fluid('fluidOutput', 'Выход жидкости, mB', 'output')

OPERATIONS: tuple[Operation, ...] = (
    Operation('vanilla.furnace', 'minecraft', 'Обычная печь', 'furnace.addRecipe',
              (output_item(), Field('input', 'Вход (1 шт.)', maximum=1), number('xp', 'Опыт, XP', minimum=0, maximum=INT_MAX,
                                                 required=False, decimal=True)),
              FURNACE_DOC, True),
    Operation('enderio.alloy_smelter_xml', 'EnderIO', 'Завод сплавов (XML)', '',
              (RF, input_item(), output_item(), input_item('input2', 'Второй вход', required=False),
               input_item('input3', 'Третий вход', required=False),
               number('xp', 'Опыт, XP (0–1)', minimum=0, maximum=1, required=False, decimal=True)),
              ENDERIO_DOC, note='Нативный XML для AlloySmelterRecipes_User.xml. '
              'Добавьте группу в существующий пользовательский файл; Core не редактировать.',
              format='xml'),
    _ic2('compressor', 'Компрессор', 'Compressor.addRecipe', observed=True),
    _ic2('extractor', 'Экстрактор', 'Extractor.addRecipe'),
    _ic2('macerator', 'Дробитель', 'Macerator.addRecipe'),
    _ic2('metal_rolling', 'Металлоформовка: прокат', 'MetalFormer.addRollingRecipe', observed=True),
    _ic2('metal_cutting', 'Металлоформовка: резка', 'MetalFormer.addCuttingRecipe'),
    _ic2('metal_extruding', 'Металлоформовка: выдавливание', 'MetalFormer.addExtrudingRecipe'),
    Operation('ic2.ore_washer', 'IC2', 'Рудопромывочный механизм', 'mods.ic2.OreWasher.addRecipe',
              (OUTPUTS, input_item(), WATER), IC2_DOC),
    Operation('ic2.thermal_centrifuge', 'IC2', 'Термальная центрифуга',
              'mods.ic2.ThermalCentrifuge.addRecipe', (OUTPUTS, input_item(), TEMPERATURE), IC2_DOC),
    _thermal('furnace', 'Красная печь', 'Furnace.addRecipe'),
    _thermal('pulverizer', 'Измельчитель', 'Pulverizer.addRecipe', secondary=True),
    _thermal('sawmill', 'Лесопилка', 'Sawmill.addRecipe', secondary=True),
    _thermal('smelter', 'Индукционная плавильня', 'Smelter.addRecipe',
             two_inputs=True, secondary=True, observed=True),
    _thermal('insolator', 'Фитогенный светильник', 'Insolator.addRecipe', two_inputs=True, secondary=True),
    Operation('thermal.crucible', 'ThermalExpansion', 'Магмовый тигель',
              'mods.thermalexpansion.Crucible.addRecipe', (RF, input_item(), FLUID_OUT), TE_DOC),
    Operation('thermal.transposer_fill', 'ThermalExpansion', 'Распределитель жидкости: заполнение',
              'mods.thermalexpansion.Transposer.addFillRecipe',
              (RF, input_item(), output_item(), LIQUID), TE_DOC),
    Operation('thermal.transposer_extract', 'ThermalExpansion', 'Распределитель жидкости: извлечение',
              'mods.thermalexpansion.Transposer.addExtractRecipe',
              (RF, input_item(), FLUID_OUT, SECONDARY, PERCENT), TE_DOC),
    Operation('immersive.blast_furnace', 'ImmersiveEngineering', 'Доменная печь',
              'mods.immersiveengineering.BlastFurnace.addRecipe',
              (output_item(), input_item(), TIME, output_item('slag', 'Шлак', required=False)), IE_DOC),
    Operation('immersive.arc_furnace', 'ImmersiveEngineering', 'Дуговая печь',
              'mods.immersiveengineering.ArcFurnace.addRecipe',
              (output_item(), input_item(), output_item('slag', 'Шлак'), TIME, RF_TICK), IE_DOC),
    Operation('immersive.crusher', 'ImmersiveEngineering', 'Дробитель',
              'mods.immersiveengineering.Crusher.addRecipe',
              (output_item(), input_item(), RF, SECONDARY, DECIMAL_CHANCE), IE_DOC),
    Operation('immersive.bottling', 'ImmersiveEngineering', 'Разливочная машина',
              'mods.immersiveengineering.BottlingMachine.addRecipe', (output_item(), input_item(), LIQUID), IE_DOC),
    Operation('immersive.fermenter', 'ImmersiveEngineering', 'Ферментер',
              'mods.immersiveengineering.Fermenter.addRecipe',
              (output_item(), FLUID_OUT, input_item(), TIME), IE_DOC),
    Operation('immersive.squeezer', 'ImmersiveEngineering', 'Соковыжималка',
              'mods.immersiveengineering.Squeezer.addRecipe',
              (output_item(), FLUID_OUT, input_item(), TIME), IE_DOC),
    Operation('immersive.metal_press', 'ImmersiveEngineering', 'Пресс',
              'mods.immersiveengineering.MetalPress.addRecipe',
              (output_item(), input_item(), input_item('mold', 'Форма'), RF,
               number('size', 'Размер', required=False)), IE_DOC),
    Operation('immersive.refinery', 'ImmersiveEngineering', 'Нефтеперерабатывающий завод',
              'mods.immersiveengineering.Refinery.addRecipe',
              (FLUID_OUT, LIQUID, fluid('fluid2', 'Вторая жидкость, mB')), IE_DOC),
    Operation('tconstruct.drying', 'TConstruct', 'Сушилка', 'mods.tconstruct.Drying.addRecipe',
              (input_item(), output_item(), TIME), TCON_DOC),
    Operation('tconstruct.melting', 'TConstruct', 'Плавильня: плавление',
              'mods.tconstruct.Smeltery.addMelting',
              (input_item(), FLUID_OUT, number('temperature', 'Температура'),
               input_item('renderBlock', 'Блок для отображения', required=False)), TCON_DOC),
    Operation('tconstruct.alloy', 'TConstruct', 'Плавильня: сплав',
              'mods.tconstruct.Smeltery.addAlloy',
              (FLUID_OUT, Field('fluids', 'Входные жидкости, mB', 'fluid_list')), TCON_DOC),
)

OPERATIONS_BY_ID = {operation.id: operation for operation in OPERATIONS}

# These documented Thermal Expansion removal methods target the input recipe
# keys; do not generate output-targeted removal for other APIs.
REPLACE_OPERATIONS: dict[str, tuple[str, tuple[str, ...]]] = {
    'thermal.furnace': ('mods.thermalexpansion.Furnace.removeRecipe', ('input',)),
    'thermal.pulverizer': ('mods.thermalexpansion.Pulverizer.removeRecipe', ('input',)),
    'thermal.sawmill': ('mods.thermalexpansion.Sawmill.removeRecipe', ('input',)),
    'thermal.smelter': ('mods.thermalexpansion.Smelter.removeRecipe', ('input', 'input2')),
    'thermal.insolator': ('mods.thermalexpansion.Insolator.removeRecipe', ('input', 'input2')),
    'thermal.crucible': ('mods.thermalexpansion.Crucible.removeRecipe', ('input',)),
    'thermal.transposer_fill': ('mods.thermalexpansion.Transposer.removeFillRecipe', ('input', 'fluid')),
    'thermal.transposer_extract': ('mods.thermalexpansion.Transposer.removeExtractRecipe', ('input',)),
}
