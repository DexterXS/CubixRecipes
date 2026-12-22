from __future__ import annotations

import json
import re
from typing import Optional

from app.domain.models import BindingMode, ItemRef, Recipe
from app.parsers.recipe_parser import CUBIXCRAFT_GRID_SIZE, CUBIXCRAFT_MAX_AMOUNT, HYPERCUBE_FACE_NAMES, HYPERCUBE_FACE_SIZE, HYPERCUBE_MATRIX_ROWS, RecipeParser
from app.services.recipe_item_rules import has_mutable_energy_nbt, normalize_recipe_script_expression, normalize_recipe_script_item
from app.storage.zs_storage import ZsStorage


ALLOWED_REMOVE_TEMPLATE_PREFIXES = (
    'recipes.remove(',
    'recipes.removeShaped(',
    'recipes.removeShapeless(',
    'mods.cubixhypercube.CubeWorkbench.remove(',
)


class RecipeService:
    def __init__(self, storage: ZsStorage, parser: RecipeParser):
        self.storage = storage
        self.parser = parser

    def parse_text(self, text: str):
        return self.parser.parse(text)

    def create_recipe(
        self,
        recipe_type: str,
        output_raw: Optional[str] = None,
        grid: int = 3,
        binding_mode: BindingMode | str = BindingMode.SOFT,
        cube_parameter: int = 0,
        cube_rotatable: bool = False,
        recipe_group: Optional[str] = None,
        output_amount: Optional[int] = None,
        preferred: bool = False,
    ) -> Recipe:
        if recipe_type == 'hypercube':
            matrix = [[None for _ in range(HYPERCUBE_FACE_SIZE)] for _ in range(HYPERCUBE_MATRIX_ROWS)]
        elif recipe_type == 'cubixcraft_shaped':
            matrix = [[None for _ in range(CUBIXCRAFT_GRID_SIZE)] for _ in range(CUBIXCRAFT_GRID_SIZE)]
        else:
            size = 9 if recipe_type == 'avaritia_extreme_shaped' else max(1, grid)
            matrix = [[None for _ in range(size)] for _ in range(size)]
        if output_amount is not None:
            output_raw = self._apply_output_amount(
                output_raw or '<minecraft:stone>',
                output_amount,
                max_amount=CUBIXCRAFT_MAX_AMOUNT if recipe_type == 'cubixcraft_shaped' else 64,
            )
        return self.parser.build_recipe_from_matrix(
            recipe_type=recipe_type,
            output_raw=output_raw or '<minecraft:stone>',
            matrix=matrix,
            source_kind='generated',
            recipe_uid='new-recipe',
            binding_mode=binding_mode,
            cube_parameter=cube_parameter,
            cube_rotatable=cube_rotatable,
            recipe_group=recipe_group or ('common' if recipe_type == 'cubixcraft_shaped' else None),
            preferred=preferred,
        )

    def update_recipe(
        self,
        recipe: Recipe,
        output_raw: str,
        matrix: list[list[Optional[str]]],
        name: Optional[str],
        binding_mode: BindingMode | str | None = None,
        recipe_type: Optional[str] = None,
        remove_template: Optional[str] = None,
        cube_parameter: Optional[int] = None,
        cube_rotatable: Optional[bool] = None,
        recipe_group: Optional[str] = None,
        output_amount: Optional[int] = None,
        preferred: Optional[bool] = None,
    ) -> Recipe:
        effective_type = recipe_type or recipe.recipe_type
        normalized_output = normalize_recipe_script_item(output_raw) or output_raw.strip()
        if output_amount is not None:
            normalized_output = self._apply_output_amount(
                normalized_output,
                output_amount,
                max_amount=CUBIXCRAFT_MAX_AMOUNT if effective_type == 'cubixcraft_shaped' else 64,
            )
        normalize_cell = normalize_recipe_script_expression if effective_type == 'hypercube' else normalize_recipe_script_item
        normalized_matrix = [[normalize_cell(cell) for cell in row] for row in matrix]
        next_recipe = self.parser.build_recipe_from_matrix(
            recipe_type=effective_type,
            output_raw=normalized_output,
            matrix=normalized_matrix,
            source_kind=recipe.source.kind,
            name=name,
            recipe_uid=recipe.recipe_uid,
            source_path=recipe.source.path,
            binding_mode=binding_mode or recipe.binding_mode,
            cube_parameter=recipe.cube_parameter if cube_parameter is None else cube_parameter,
            cube_rotatable=recipe.cube_rotatable if cube_rotatable is None else cube_rotatable,
            recipe_group=recipe.recipe_group if recipe_group is None else recipe_group,
            preferred=recipe.preferred if preferred is None else preferred,
        )
        next_recipe.source.start_offset = recipe.source.start_offset
        next_recipe.source.end_offset = recipe.source.end_offset
        next_recipe.remove_template = remove_template if remove_template is not None else recipe.remove_template
        return next_recipe

    def _apply_output_amount(self, output_raw: str, amount: Optional[int], max_amount: int = 64) -> str:
        """Apply the editor's explicit amount without producing ``* N * M``."""
        if amount is None:
            return output_raw
        if not 1 <= amount <= max_amount:
            label = 'CubixCraft' if max_amount == CUBIXCRAFT_MAX_AMOUNT else 'Recipe'
            raise ValueError(f'{label} output quantity must be between 1 and {max_amount}')
        base, _existing = self.parser._split_item_quantity(output_raw, max_quantity=max_amount)
        return base if amount == 1 else f'{base} * {amount}'

    def render_recipe(self, recipe: Recipe, remove_template: Optional[str] = None) -> str:
        output_raw = normalize_recipe_script_item(recipe.output.raw) or recipe.output.raw
        if recipe.recipe_type in {'ct_shaped', 'ct_shapeless', 'avaritia_extreme_shaped'}:
            output_base = self.parser._strip_quantity_from_item(output_raw) or output_raw
            output_raw = output_base if recipe.output.quantity == 1 else f'{output_base} * {recipe.output.quantity}'
        if recipe.recipe_type == 'cubixcraft_shaped':
            return self._render_cubixcraft(recipe)
        if recipe.recipe_type == 'ct_shapeless':
            ingredients = [
                normalize_recipe_script_item(cell.raw) or ''
                for row in recipe.matrix
                for cell in row
                if cell.raw is not None
            ]
            ingredient_list = '[' + ', '.join(ingredients) + ']'
            if recipe.name:
                rendered_recipe = f'recipes.addShapeless("{recipe.name}", {output_raw}, {ingredient_list});'
            else:
                rendered_recipe = f'recipes.addShapeless({output_raw}, {ingredient_list});'
            return self._with_remove_template(recipe, rendered_recipe, remove_template)

        if recipe.recipe_type == 'hypercube':
            rendered_recipe = self._render_hypercube(recipe)
            return self._with_remove_template(recipe, rendered_recipe, remove_template)

        matrix = self._render_matrix(recipe)
        if recipe.recipe_type == 'avaritia_extreme_shaped':
            rendered_recipe = f'mods.avaritia.ExtremeCrafting.addShaped({output_raw}, {matrix});'
        elif recipe.name:
            rendered_recipe = f'recipes.addShaped("{recipe.name}", {output_raw}, {matrix});'
        else:
            rendered_recipe = f'recipes.addShaped({output_raw}, {matrix});'
        return self._with_remove_template(recipe, rendered_recipe, remove_template)

    def _render_cubixcraft(self, recipe: Recipe) -> str:
        if len(recipe.matrix) != CUBIXCRAFT_GRID_SIZE or any(len(row) != CUBIXCRAFT_GRID_SIZE for row in recipe.matrix):
            raise ValueError('CubixCraft matrix must contain exactly 9 rows by 9 columns')
        group = recipe.recipe_group or 'common'
        rows = []
        for row in recipe.matrix:
            rendered = ', '.join(
                normalize_recipe_script_item(cell.raw) if cell.raw is not None else 'null'
                for cell in row
            )
            rows.append(f'        [{rendered}]')
        rendered_recipe = (
            f'mods.cubixcraft.Astral.addRecipe({json.dumps(group, ensure_ascii=False)}, '
            f'{normalize_recipe_script_item(recipe.output.raw) or recipe.output.raw},\n'
            '    [\n' + ',\n'.join(rows) + '\n    ]);'
        )
        return f'// CubixRecipes:preferred\n{rendered_recipe}' if recipe.preferred else rendered_recipe

    def _render_matrix(self, recipe: Recipe) -> str:
        rows = []
        for index, row in enumerate(recipe.matrix):
            rendered = ', '.join(
                normalize_recipe_script_item(cell.raw) if cell.raw is not None else 'null'
                for cell in row
            )
            comma = ',' if index < len(recipe.matrix) - 1 else ''
            rows.append(f'  [{rendered}]{comma}')
        return '[\n' + '\n'.join(rows) + '\n]'

    def _render_hypercube(self, recipe: Recipe) -> str:
        if len(recipe.matrix) != HYPERCUBE_MATRIX_ROWS or any(len(row) != HYPERCUBE_FACE_SIZE for row in recipe.matrix):
            raise ValueError('Hypercube matrix must contain exactly 18 rows by 3 columns')
        if has_mutable_energy_nbt(recipe.output.raw):
            raise ValueError('Hypercube output cannot contain mutable energy NBT')
        faces: list[str] = []
        for face_index, face_name in enumerate(HYPERCUBE_FACE_NAMES):
            start = face_index * HYPERCUBE_FACE_SIZE
            rows = []
            for row_index, row in enumerate(recipe.matrix[start : start + HYPERCUBE_FACE_SIZE]):
                rendered = ', '.join(
                    normalize_recipe_script_expression(cell.raw) if cell.raw is not None else 'null'
                    for cell in row
                )
                comma = ',' if row_index < HYPERCUBE_FACE_SIZE - 1 else ''
                rows.append(f'    [{rendered}]{comma}')
            faces.append(f'  // {face_name}\n  [\n' + '\n'.join(rows) + '\n  ]')
        return (
            f'mods.cubixhypercube.CubeWorkbench.addRecipe('
            f'{normalize_recipe_script_expression(recipe.output.raw) or recipe.output.raw}, [\n'
            + ',\n'.join(faces)
            + f'\n], {recipe.cube_parameter}' + (', true);' if recipe.cube_rotatable else ');')
        )

    def _with_remove_template(self, recipe: Recipe, rendered_recipe: str, remove_template: Optional[str]) -> str:
        template = remove_template if remove_template is not None else recipe.remove_template
        remove_line = self.render_remove_template(template, recipe)
        if not remove_line:
            return rendered_recipe
        return f'{remove_line}\n{rendered_recipe}'

    def render_remove_template(self, template: Optional[str], recipe: Recipe) -> str:
        normalized = (template or '').strip()
        if not normalized or normalized == 'none':
            return ''
        normalized = normalized.replace('\r\n', '\n').replace('\r', '\n')
        if '\n' in normalized:
            raise ValueError('Remove template must be a single statement')
        if not normalized.endswith(';'):
            normalized = f'{normalized};'
        if not normalized.startswith(ALLOWED_REMOVE_TEMPLATE_PREFIXES):
            raise ValueError('Remove template uses an unsupported removal function')
        is_hypercube_remove = normalized.startswith('mods.cubixhypercube.CubeWorkbench.remove(')
        if recipe.recipe_type == 'hypercube' and not is_hypercube_remove:
            raise ValueError('Hypercube recipes must use CubeWorkbench.remove(output)')
        if recipe.recipe_type != 'hypercube' and is_hypercube_remove:
            raise ValueError('CubeWorkbench.remove is only valid for hypercube recipes')
        matrix = self._render_matrix(recipe)
        ingredients = '[' + ', '.join(
            normalize_recipe_script_item(cell.raw) or ''
            for row in recipe.matrix
            for cell in row
            if cell.raw is not None
        ) + ']'
        rendered = normalized.format(
            output=self.parser._strip_quantity_from_item(normalize_recipe_script_item(recipe.output.raw) or recipe.output.raw) or recipe.output.raw,
            output_wildcard=self._item_with_meta(recipe.output, '*'),
            output_meta0=self._item_with_meta(recipe.output, '0'),
            matrix=matrix,
            ingredients=ingredients,
        )
        if rendered.count(';') != 1 or not rendered.endswith(';'):
            raise ValueError('Remove template must render to exactly one statement')
        if is_hypercube_remove:
            self._validate_hypercube_remove(rendered, recipe)
        return rendered

    def _validate_hypercube_remove(self, rendered: str, recipe: Recipe) -> None:
        """Keep CubeWorkbench.remove restricted to this recipe's plain output."""
        match = re.fullmatch(
            r'mods\.cubixhypercube\.CubeWorkbench\.remove\(\s*(<[^>]+>)\s*\);',
            rendered,
        )
        if not match:
            raise ValueError('CubeWorkbench.remove must contain exactly one item output without quantity')
        try:
            removed = self.parser.parse_item_ref(match.group(1))
        except ValueError as exc:
            raise ValueError('CubeWorkbench.remove output is invalid') from exc
        if removed.base_key != recipe.output.base_key:
            raise ValueError('CubeWorkbench.remove output must match the recipe output')

    def _item_with_meta(self, item: ItemRef, meta: str) -> str:
        return f'<{item.canonical_key}:{meta}>'
