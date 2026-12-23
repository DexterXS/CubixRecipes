"""Lossless subset of imported workbench observations for the site editor.

Never create or save scripts here. A preview is an independent editor object,
not a mutable reference to a server recipe.
"""
from __future__ import annotations

from app.domain.models import BindingMode, Recipe
from app.parsers.recipe_parser import RecipeParser
from app.storage.server_recipe_snapshots import SOURCE_RE, ServerRecipeSnapshotStore


_HANDLERS = {
    'net.minecraft.item.crafting.ShapedRecipes': 'shaped',
    'net.minecraftforge.oredict.ShapedOreRecipe': 'shaped',
    'net.minecraft.item.crafting.ShapelessRecipes': 'shapeless',
    'net.minecraftforge.oredict.ShapelessOreRecipe': 'shapeless',
}


class UnsupportedServerRecipe(ValueError):
    def __init__(self, code: str, ru: str, en: str):
        super().__init__(ru)
        self.code, self.ru, self.en = code, ru, en


def _reject(code, ru, en):
    raise UnsupportedServerRecipe(code, ru, en)


def _stack(stack, *, output=False):
    if not isinstance(stack, dict) or set(stack) - {'delegate', 'damage', 'count', 'tag'}:
        _reject('unsupported_stack', 'Неизвестные свойства предмета.', 'Unknown item-stack properties.')
    registry, damage, count = stack.get('delegate'), stack.get('damage'), stack.get('count')
    if not isinstance(registry, str) or not SOURCE_RE.fullmatch(registry) or registry.startswith('ore:'):
        _reject('invalid_item', 'Не удалось однозначно определить предмет.', 'Item identity is not unambiguous.')
    if type(damage) is not int or damage < 0 or damage > 2_147_483_647:
        _reject('invalid_item', 'Недопустимый ID метаданных.', 'Unsupported metadata value.')
    if stack.get('tag') is not None:
        # The observed format carries opaque compressed NBT; dropping it,
        # decoding it as an untyped JSON object, or stripping energy would
        # change recipe matching/output. No tag-bearing stack is guessed.
        _reject('unsupported_nbt', 'Предмет содержит NBT, который нельзя перенести без потерь.',
                'Item contains NBT that cannot be transferred losslessly.')
    if output:
        if type(count) is not int or not 1 <= count <= 64 or damage == 32767:
            _reject('dynamic_output', 'Выход имеет динамическое или неподдерживаемое количество/метаданные.',
                    'Output has dynamic or unsupported count/metadata.')
    elif type(count) is not int or count != 1:
        _reject('ingredient_quantity', 'Обычный верстак не сохраняет количество больше одного в ячейке.',
                'The ordinary crafting editor cannot preserve ingredient quantities other than one per slot.')
    meta = ':*' if damage == 32767 else f':{damage}' if damage else ''
    raw = f'<{registry}{meta}>'
    return f'{raw} * {count}' if output and count != 1 else raw


def _ingredient(cell):
    if cell is None:
        return None
    if not isinstance(cell, dict) or set(cell) != {'alternatives', 'fluidAlternatives', 'consumed'}:
        _reject('unsupported_ingredient', 'Неизвестные свойства ингредиента.', 'Unknown ingredient properties.')
    if cell['consumed'] is not True:
        _reject('nonconsumed_ingredient', 'Ингредиент не расходуется; обычный редактор не сохраняет это условие.',
                'Ingredient is not consumed; the ordinary editor cannot preserve this rule.')
    if cell['fluidAlternatives'] != []:
        _reject('fluid_ingredient', 'Рецепт содержит жидкости.', 'Recipe contains fluid ingredients.')
    options = cell['alternatives']
    if not isinstance(options, list) or not options:
        _reject('unknown_ingredient', 'Состав ингредиента не раскрыт.', 'Ingredient composition is unavailable.')
    # The current ordinary CT parser strips composite cell expressions on
    # save/reload. Never select one of several different alternatives.
    raws = {_stack(option) for option in options}
    if len(raws) != 1:
        _reject('ingredient_alternatives', 'У ингредиента несколько вариантов; обычный редактор пока не сохраняет их все.',
                'Ingredient has multiple alternatives; the ordinary editor cannot preserve them all yet.')
    return next(iter(raws))


def convert_server_recipe(detail: dict | None) -> Recipe:
    if detail is None or detail.get('detailsAvailable') is not True:
        _reject('details_unavailable', 'Полный состав серверного рецепта пока недоступен.',
                'Full server recipe composition is not available.')
    layout = detail.get('layout')
    if (detail.get('source') != 'minecraft:crafting' or detail.get('type') != 'crafting'
            or detail.get('station') != 'minecraft:crafting_table'
            or _HANDLERS.get(detail.get('handlerClass')) != layout):
        _reject('unsupported_handler', 'Механика этого верстака или обработчика пока не поддерживается редактором.',
                'The crafting station or handler is not supported by the editor.')
    known_fields = {'source','type','sourceIndex','handlerClass','detailsAvailable','layout',
                    'width','height','mirrored','station','ingredients','outputs','result','conditions','id'}
    if set(detail) - known_fields or detail.get('conditions') != {}:
        _reject('custom_conditions', 'Рецепт содержит неизвестные или дополнительные условия.',
                'Recipe contains unknown or additional conditions.')
    outputs = detail.get('outputs')
    if (not isinstance(outputs, list) or len(outputs) != 1
            or not isinstance(outputs[0], dict) or set(outputs[0]) != {'stack','chance'}
            or type(outputs[0]['chance']) not in {int,float} or outputs[0]['chance'] != 1
            or outputs[0]['stack'] != detail.get('result')):
        _reject('multiple_or_dynamic_outputs', 'Рецепт содержит несколько, случайный или неизвестный выход.',
                'Recipe has multiple, probabilistic, or unknown outputs.')
    output = _stack(outputs[0]['stack'], output=True)
    ingredients = detail.get('ingredients')
    if not isinstance(ingredients, list) or not 1 <= len(ingredients) <= 9:
        _reject('invalid_geometry', 'Размер рецепта не помещается в обычный верстак.', 'Recipe does not fit an ordinary crafting grid.')
    raw_cells = [_ingredient(cell) for cell in ingredients]
    if not any(raw_cells):
        _reject('invalid_geometry', 'Рецепт не содержит раскрытых ингредиентов.', 'Recipe has no disclosed ingredients.')
    if layout == 'shaped':
        width, height = detail.get('width'), detail.get('height')
        if type(width) is not int or type(height) is not int or not 1 <= width <= 3 or not 1 <= height <= 3 or width * height != len(raw_cells):
            _reject('invalid_geometry', 'Размер сетки или состав ячеек не совпадает.', 'Grid geometry or slot count does not match.')
        if detail.get('mirrored') is not True:
            _reject('unsupported_mirror', 'Зеркальность рецепта не совпадает со стандартным верстаком или неизвестна.',
                    'Recipe mirror behavior differs from the ordinary crafting editor or is unknown.')
        matrix = [raw_cells[i:i+width] for i in range(0, len(raw_cells), width)]
    else:
        if any(cell is None for cell in raw_cells) or any(key in detail for key in ('width','height','mirrored')):
            _reject('invalid_geometry', 'У бесформенного рецепта неизвестные или пустые ячейки.', 'Shapeless recipe has unknown or empty slots.')
        width = 2 if len(raw_cells) <= 4 else 3
        raw_cells += [None] * (width * width - len(raw_cells))
        matrix = [raw_cells[i:i+width] for i in range(0, len(raw_cells), width)]
    parser = RecipeParser()
    recipe = parser.build_recipe_from_matrix(
        recipe_type=f'ct_{layout}', output_raw=output, matrix=matrix,
        source_kind='server_snapshot', recipe_uid='new-recipe', binding_mode=BindingMode.STRICT,
    )
    if recipe.diagnostics or [[cell.raw for cell in row] for row in recipe.matrix] != matrix:
        _reject('editor_conversion_loss', 'Редактор не может сохранить исходный состав без изменений.',
                'The editor cannot preserve the original ingredient composition.')
    return recipe


def server_recipe_editor_preview(context, run_id, id):
    from app.api.routes import serialize_recipe
    stored = ServerRecipeSnapshotStore(context.admin_data_dir).detail(run_id, id)
    identity = {'server_id': context.server_id, 'run_id': stored['run_id'], 'id': stored['id']}
    try:
        recipe = convert_server_recipe(stored['detail'])
    except UnsupportedServerRecipe as error:
        return {**identity, 'supported': False, 'reason_code': error.code,
                'reason': error.ru, 'reason_en': error.en, 'recipe': None}
    return {**identity, 'supported': True, 'reason_code': None, 'reason': None,
            'reason_en': None, 'recipe': serialize_recipe(recipe)}
