"""Draft-only recipe construction and safe export using the shared parser."""
from __future__ import annotations

import re
from collections import defaultdict
from app.domain.models import MetaMode
from app.parsers.recipe_parser import RecipeParser
from app.services.recipe_service import RecipeService
from app.services.recipe_item_rules import ITEM_RAW_PATTERN, split_recipe_expression, has_mutable_energy_nbt


class Catalogue:
    def __init__(self, entries):
        self.entries = entries
        self.by_key = defaultdict(list)
        self.ore_groups = defaultdict(list)
        for e in entries:
            self.by_key[e.canonical_key].append(e)
            for name in e.ore_groups:
                self.ore_groups[name].append(e)

    def item_exists(self, ref):
        if ref.modid == 'ore':
            return bool(self.ore_groups.get(ref.canonical_name))
        variants = self.by_key.get(ref.canonical_key, [])
        return bool(variants) and (ref.meta_mode == MetaMode.WILDCARD or
            any(e.meta == (ref.meta_value or 0) for e in variants))

    def search(self, q, mod, offset, limit):
        query = q.casefold()
        matches = [e for e in self.entries if
            (not mod or e.canonical_key.split(':',1)[0].casefold() == mod.casefold()) and
            (not query or query in f'{e.canonical_key} {e.display_ru} {e.display_en} {" ".join(e.ore_groups)}'.casefold())]
        return {'total':len(matches),'offset':offset,'items':[e.to_api() for e in matches[offset:offset+limit]]}


def branch_item(parser, raw, max_quantity, modifiers=False):
    """Validate the entire expression, never accept trailing injected code."""
    if len(raw) > 8192 or '\n' in raw or '\r' in raw:
        raise ValueError('Item expression too long or contains newline')
    base = raw.strip()
    qty = re.search(r'\s*\*\s*(\d+)\s*$', base)
    if qty:
        if not 1 <= int(qty.group(1)) <= max_quantity:
            raise ValueError(f'Quantity must be 1..{max_quantity}')
        base = base[:qty.start()].strip()
    parser._validate_hypercube_branch(base)
    ref = parser._extract_item_reference(base)
    if not ref or (not modifiers and ref != base):
        raise ValueError('Expected a complete item reference')
    if not ITEM_RAW_PATTERN.fullmatch(ref):
        raise ValueError('Unsupported item reference')
    return parser.parse_item_ref(ref), int(qty.group(1)) if qty else 1


def construct(context, spec, catalogue):
    parser = context.parser
    service = RecipeService(context.storage, parser)
    matrix = spec.matrix
    kind = spec.recipe_type
    width = max((len(row) for row in matrix), default=0)
    if kind == 'hypercube':
        if len(matrix) != 18 or any(len(row) != 3 for row in matrix):
            raise ValueError('Hypercube: exactly 18x3 matrix in face order')
    elif kind in {'avaritia_extreme_shaped','cubixcraft_shaped'}:
        if len(matrix) != 9 or any(len(row) != 9 for row in matrix):
            raise ValueError('Avaritia and CubixCraft: exactly 9x9 matrix')
    elif len(matrix) > 3 or width > 3 or not width:
        raise ValueError('Vanilla: at most 3x3 matrix')
    max_quantity = 1_000_000_000 if kind == 'cubixcraft_shaped' else 64
    if spec.output_amount > max_quantity:
        raise ValueError(f'Output quantity must be 1..{max_quantity}')
    output, qty = branch_item(parser,spec.output_raw,max_quantity)
    if qty != 1:
        raise ValueError('Specify output quantity in output_amount, not output_raw')
    if output.meta_mode == MetaMode.WILDCARD or output.modid == 'ore':
        raise ValueError('Output must be a concrete item')
    if has_mutable_energy_nbt(spec.output_raw):
        raise ValueError('Output must not contain live energy NBT')
    if not catalogue.item_exists(output):
        raise ValueError(f'Output not found in current server item catalogue: {spec.output_raw}')
    cells = 0
    for row in matrix:
        for raw in row:
            if raw is None:
                continue
            if not raw.strip() or raw == 'null':
                raise ValueError('Use JSON null for empty cells')
            cells += 1
            if kind == 'hypercube':
                parser._is_hypercube_expression(raw)
                branches = split_recipe_expression(raw)
            else:
                branches = [raw]
            for branch in branches:
                item, amount = branch_item(parser,branch,max_quantity,modifiers=kind=='hypercube')
                if kind not in {'hypercube','cubixcraft_shaped'} and amount != 1:
                    raise ValueError('Vanilla/Avaritia ingredient count is one per cell')
                if not catalogue.item_exists(item):
                    raise ValueError(f'Ingredient not found in current server item catalogue: {branch}')
    if not cells:
        raise ValueError('Recipe must contain at least one ingredient')
    recipe = service.create_recipe(kind,spec.output_raw, len(matrix),spec.binding_mode,spec.cube_parameter,spec.cube_rotatable,
                                   spec.recipe_group,spec.output_amount,spec.preferred)
    recipe = service.update_recipe(recipe,spec.output_raw,matrix,None,spec.binding_mode,kind,None,
                                   spec.cube_parameter,spec.cube_rotatable,spec.recipe_group,spec.output_amount,spec.preferred)
    if recipe.diagnostics:
        raise ValueError('; '.join(recipe.diagnostics))
    source = service.render_recipe(recipe)
    parsed = parser.parse(source)
    if parsed.kind != 'recipe' or parsed.recipe.recipe_type != kind or parsed.recipe.output.quantity != recipe.output.quantity:
        raise ValueError('Rendered recipe did not round-trip')
    return recipe, source
