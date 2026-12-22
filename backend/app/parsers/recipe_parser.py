from __future__ import annotations

import ast
import hashlib
import json
import re
from dataclasses import dataclass
from typing import Optional

from app.domain.models import BindingMode, ItemRef, MetaMode, Recipe, RecipeCell, RecipeSource

# CraftTweaker registry namespaces may contain the legacy pipe separator used
# by ProjectRed (for example ``ProjRed|Illumination``).  The pipe is allowed
# only inside the namespace portion of an item token; hypercube alternatives
# are split separately at top level.
ITEM_RE = re.compile(r"^<([a-zA-Z0-9_|\-.]+):([a-zA-Z0-9_\-/\.]+)(?::([0-9*]+))?>(?:\.withTag\(([\s\S]*)\))?$")
CALL_PREFIXES = (
    'recipes.addShaped',
    'recipes.addShapeless',
    'mods.avaritia.ExtremeCrafting.addShaped',
    'mods.cubixhypercube.CubeWorkbench.addRecipe',
    'mods.cubixcraft.Astral.addRecipe',
)
HYPERCUBE_FACE_NAMES = ('front', 'back', 'left', 'right', 'top', 'bottom')
HYPERCUBE_FACE_SIZE = 3
HYPERCUBE_FACE_COUNT = 6
HYPERCUBE_MATRIX_ROWS = HYPERCUBE_FACE_COUNT * HYPERCUBE_FACE_SIZE
CUBIXCRAFT_GRID_SIZE = 9
# CubixCraft's editor allows values up to one billion.  Keep the backend in
# lock-step with that limit so an editor round-trip cannot silently reject or
# rewrite an existing high-quantity recipe.
CUBIXCRAFT_MAX_AMOUNT = 1_000_000_000
ITEM_QUANTITY_RE = re.compile(r'^\*\s*([0-9]+)$')


@dataclass
class ParseResult:
    kind: str
    recipe: Optional[Recipe] = None
    item: Optional[ItemRef] = None
    diagnostics: Optional[list[str]] = None


class RecipeParser:
    def parse(self, text: str, source_kind: str = 'clipboard') -> ParseResult:
        stripped = self._normalize_input_text(text)
        if self._looks_like_item_query(stripped) and '.addShaped' not in stripped and '.addShapeless' not in stripped:
            return ParseResult(kind='item_query', item=self.parse_item_ref(stripped), diagnostics=[])
        code = self._strip_comments(stripped)
        if any(prefix in code for prefix in CALL_PREFIXES):
            recipe = self._parse_recipe(code, source_kind=source_kind, preferred='// CubixRecipes:preferred' in stripped)
            return ParseResult(kind='recipe', recipe=recipe, diagnostics=recipe.diagnostics)
        raise ValueError('Unsupported input format')

    def parse_item_ref(self, raw: str, max_quantity: int = 64) -> ItemRef:
        raw_value = raw.strip()
        item_raw, quantity = self._split_item_quantity(raw_value, max_quantity=max_quantity)
        match = ITEM_RE.fullmatch(item_raw)
        if not match:
            raise ValueError(f'Invalid item reference: {raw}')
        canonical_modid, canonical_name, meta, _nbt = match.groups()
        modid = canonical_modid.lower()
        name = canonical_name.lower()
        if meta is None:
            return ItemRef(
                raw=raw.strip(),
                modid=modid,
                name=name,
                canonical_modid=canonical_modid,
                canonical_name=canonical_name,
                quantity=quantity,
            )
        if meta == '*':
            return ItemRef(
                raw=raw.strip(),
                modid=modid,
                name=name,
                meta_mode=MetaMode.WILDCARD,
                canonical_modid=canonical_modid,
                canonical_name=canonical_name,
                quantity=quantity,
            )
        return ItemRef(
            raw=raw.strip(),
            modid=modid,
            name=name,
            meta_mode=MetaMode.EXACT,
            meta_value=int(meta),
            canonical_modid=canonical_modid,
            canonical_name=canonical_name,
            quantity=quantity,
        )

    def _looks_like_item_query(self, text: str) -> bool:
        candidate = self._extract_item_reference(text)
        if not candidate or candidate != text.strip():
            return False
        try:
            self.parse_item_ref(text)
            return True
        except ValueError:
            return False

    def parse_item_ref_safe(self, raw: str, max_quantity: int = 64) -> tuple[Optional[ItemRef], Optional[str]]:
        try:
            return self.parse_item_ref(raw, max_quantity=max_quantity), None
        except Exception as exc:
            return None, str(exc)

    def normalize_editor_matrix(
        self,
        matrix: list[list[Optional[str]]],
        recipe_type: str,
        binding_mode: BindingMode | str = BindingMode.SOFT,
    ) -> list[list[Optional[str]]]:
        normalized = [[self._normalize_cell_value(cell) for cell in row] for row in matrix]
        if recipe_type not in {'hypercube', 'cubixcraft_shaped'}:
            normalized = [[self._strip_quantity_from_item(cell) for cell in row] for row in normalized]
        normalized_binding = self._coerce_binding_mode(binding_mode)
        if recipe_type == 'hypercube':
            if len(normalized) > HYPERCUBE_MATRIX_ROWS or any(len(row) > HYPERCUBE_FACE_SIZE for row in normalized):
                raise ValueError('Hypercube matrix must be at most 18 rows by 3 columns')
            normalized = [list(row[:HYPERCUBE_FACE_SIZE]) + [None] * max(0, HYPERCUBE_FACE_SIZE - len(row)) for row in normalized[:HYPERCUBE_MATRIX_ROWS]]
            while len(normalized) < HYPERCUBE_MATRIX_ROWS:
                normalized.append([None] * HYPERCUBE_FACE_SIZE)
            return normalized
        if recipe_type == 'avaritia_extreme_shaped':
            size = max(9, len(normalized), max((len(row) for row in normalized), default=0))
            normalized = [list(row[:size]) + [None] * max(0, size - len(row)) for row in normalized[:size]]
            while len(normalized) < size:
                normalized.append([None] * size)
            return normalized
        if recipe_type == 'cubixcraft_shaped':
            if len(normalized) > CUBIXCRAFT_GRID_SIZE or any(len(row) > CUBIXCRAFT_GRID_SIZE for row in normalized):
                raise ValueError('CubixCraft matrix must be at most 9 rows by 9 columns')
            normalized = [list(row[:CUBIXCRAFT_GRID_SIZE]) + [None] * max(0, CUBIXCRAFT_GRID_SIZE - len(row)) for row in normalized[:CUBIXCRAFT_GRID_SIZE]]
            while len(normalized) < CUBIXCRAFT_GRID_SIZE:
                normalized.append([None] * CUBIXCRAFT_GRID_SIZE)
            return normalized

        if recipe_type == 'ct_shapeless' or normalized_binding == BindingMode.STRICT:
            return self._pad_matrix(normalized)

        trimmed = self._trim_empty_edges(normalized)
        if not trimmed:
            return [[None]]
        width = max((len(row) for row in trimmed), default=1)
        return [list(row) + [None] * max(0, width - len(row)) for row in trimmed]

    def build_recipe_from_matrix(
        self,
        recipe_type: str,
        output_raw: str,
        matrix: list[list[Optional[str]]],
        source_kind: str = 'generated',
        name: Optional[str] = None,
        recipe_uid: str = 'new-recipe',
        source_path: Optional[str] = None,
        binding_mode: BindingMode | str = BindingMode.SOFT,
        cube_parameter: int = 0,
        cube_rotatable: bool = False,
        recipe_group: Optional[str] = None,
        preferred: bool = False,
    ) -> Recipe:
        normalized_binding = self._coerce_binding_mode(binding_mode)
        normalized_cube_parameter = max(0, min(int(cube_parameter), 32767))
        normalized = self.normalize_editor_matrix(matrix, recipe_type, normalized_binding)
        diagnostics: list[str] = []
        cells: list[list[RecipeCell]] = []
        for row_index, row in enumerate(normalized):
            cell_row: list[RecipeCell] = []
            for col_index, raw in enumerate(row):
                item = None
                if raw is not None:
                    if recipe_type == 'hypercube':
                        self._is_hypercube_expression(raw)
                    if recipe_type == 'cubixcraft_shaped' and self._extract_item_reference(raw) != raw.strip():
                        raise ValueError(f'CubixCraft cell ({row_index}, {col_index}) must be one complete item token, optional withTag and quantity')
                    item, error = self.parse_item_ref_safe(raw, max_quantity=CUBIXCRAFT_MAX_AMOUNT if recipe_type == 'cubixcraft_shaped' else 64)
                    if recipe_type == 'cubixcraft_shaped' and item is not None and not 1 <= item.quantity <= CUBIXCRAFT_MAX_AMOUNT:
                        raise ValueError(f'CubixCraft item quantity must be between 1 and {CUBIXCRAFT_MAX_AMOUNT}')
                    if error and recipe_type == 'cubixcraft_shaped':
                        raise ValueError(f'CubixCraft cell ({row_index}, {col_index}) is invalid: {error}')
                    if error and recipe_type != 'hypercube':
                        diagnostics.append(f'Cell ({row_index}, {col_index}) failed to parse: {error}')
                cell_row.append(RecipeCell(row=row_index, col=col_index, raw=raw, item=item))
            cells.append(cell_row)

        normalized_output = output_raw if recipe_type in {'hypercube', 'cubixcraft_shaped'} else self._strip_quantity_from_item(output_raw)
        if recipe_type == 'hypercube':
            self._validate_hypercube_branch(normalized_output)
            if self._extract_item_reference(normalized_output) != normalized_output.strip():
                raise ValueError('Hypercube output must be a single item, optional tag and quantity')
            output_item = self.parse_item_ref(normalized_output)
            if output_item.meta_mode == MetaMode.WILDCARD or output_item.modid == 'ore':
                raise ValueError('Hypercube output must be a specific item without wildcard metadata')
        else:
            if recipe_type == 'cubixcraft_shaped' and self._extract_item_reference(normalized_output) != normalized_output.strip():
                raise ValueError('CubixCraft output must be one complete item token, optional withTag and quantity')
            if recipe_type == 'cubixcraft_shaped':
                output_item = self.parse_item_ref(normalized_output, max_quantity=CUBIXCRAFT_MAX_AMOUNT)
            else:
                # Keep the existing API representation (output.raw is the
                # base item token) while retaining the script's output stack
                # count in ItemRef.quantity for a lossless render.
                output_item = self.parse_item_ref(output_raw, max_quantity=64)
                output_item.raw = normalized_output or output_item.raw
        if recipe_type == 'cubixcraft_shaped' and not 1 <= output_item.quantity <= CUBIXCRAFT_MAX_AMOUNT:
            raise ValueError(f'CubixCraft output quantity must be between 1 and {CUBIXCRAFT_MAX_AMOUNT}')
        return Recipe(
            recipe_uid=recipe_uid,
            recipe_type=recipe_type,
            binding_mode=normalized_binding,
            output=output_item,
            matrix=cells,
            grid_w=max((len(row) for row in normalized), default=0),
            grid_h=len(normalized),
            source=RecipeSource(kind=source_kind, path=source_path),
            raw_text='',
            cube_parameter=normalized_cube_parameter,
            cube_rotatable=cube_rotatable,
            recipe_group=recipe_group,
            preferred=preferred,
            name=name,
            diagnostics=diagnostics,
        )

    def _normalize_input_text(self, text: str) -> str:
        normalized = text.strip()
        if normalized.startswith('```'):
            fence_match = re.match(r'^```[a-zA-Z0-9_-]*\n(?P<body>[\s\S]*?)\n```$', normalized)
            if fence_match:
                normalized = fence_match.group('body').strip()
        normalized = normalized.replace('\\r\\n', '\n').replace('\\n', '\n').replace('\\t', ' ')
        return normalized.strip()

    def _strip_comments(self, text: str) -> str:
        """Remove CraftTweaker line/block comments without touching quoted NBT strings."""
        result: list[str] = []
        index = 0
        quote: Optional[str] = None
        escaped = False
        while index < len(text):
            char = text[index]
            next_char = text[index + 1] if index + 1 < len(text) else ''
            if escaped:
                result.append(char)
                escaped = False
                index += 1
                continue
            if quote:
                result.append(char)
                if char == '\\':
                    escaped = True
                elif char == quote:
                    quote = None
                index += 1
                continue
            if char in {'"', "'"}:
                quote = char
                result.append(char)
                index += 1
                continue
            if char == '/' and next_char == '/':
                result.extend('  ')
                index += 2
                while index < len(text) and text[index] not in {'\r', '\n'}:
                    result.append(' ')
                    index += 1
                continue
            if char == '/' and next_char == '*':
                result.extend('  ')
                index += 2
                while index < len(text):
                    if text[index] == '*' and index + 1 < len(text) and text[index + 1] == '/':
                        result.extend('  ')
                        index += 2
                        break
                    result.append('\n' if text[index] in {'\r', '\n'} else ' ')
                    index += 1
                continue
            result.append(char)
            index += 1
        return ''.join(result)

    def _parse_recipe(self, text: str, source_kind: str, preferred: bool = False) -> Recipe:
        recipe_call = self._extract_recipe_call(text)
        remove_template = self._extract_remove_template(text, recipe_call)
        func, args = self._split_call(recipe_call)
        if 'mods.avaritia.ExtremeCrafting.addShaped' in func:
            recipe_type = 'avaritia_extreme_shaped'
        elif 'recipes.addShapeless' in func:
            recipe_type = 'ct_shapeless'
        elif 'mods.cubixhypercube.CubeWorkbench.addRecipe' in func:
            recipe_type = 'hypercube'
        elif 'mods.cubixcraft.Astral.addRecipe' in func:
            recipe_type = 'cubixcraft_shaped'
        else:
            recipe_type = 'ct_shaped'
        parsed_args = self._split_top_level_args(args)
        if len(parsed_args) < 2:
            raise ValueError('Recipe call must contain at least output and recipe body')

        name = None
        recipe_group = None
        start_index = 0
        if recipe_type == 'cubixcraft_shaped':
            recipe_group = self._parse_cubixcraft_group(parsed_args[0])
            start_index = 1
        elif parsed_args[0].startswith('"'):
            name = ast.literal_eval(parsed_args[0])
            start_index = 1

        required_args = 2
        if len(parsed_args) < start_index + required_args:
            raise ValueError('CubixCraft recipe must contain group, output and 9x9 matrix') if recipe_type == 'cubixcraft_shaped' else ValueError('Recipe call must contain at least output and recipe body')
        output_raw = parsed_args[start_index].strip()
        recipe_body = parsed_args[start_index + 1 :]
        cube_parameter = 0
        cube_rotatable = False
        if recipe_type == 'ct_shapeless':
            matrix, diagnostics = self._parse_shapeless_body(recipe_body)
            cube_parameter = 0
        elif recipe_type == 'hypercube':
            matrix, diagnostics, cube_parameter, cube_rotatable = self._parse_hypercube_body(recipe_body)
        elif recipe_type == 'cubixcraft_shaped':
            matrix, diagnostics = self._parse_cubixcraft_body(recipe_body)
        else:
            matrix, diagnostics = self._parse_recipe_body(recipe_body)
            cube_parameter = 0
            cube_rotatable = False
        recipe = self.build_recipe_from_matrix(
            recipe_type=recipe_type,
            output_raw=output_raw,
            matrix=matrix,
            source_kind=source_kind,
            name=name,
            recipe_uid=hashlib.sha1(text.encode('utf-8')).hexdigest()[:12],
            binding_mode=BindingMode.SOFT,
            cube_parameter=cube_parameter,
            cube_rotatable=cube_rotatable,
            recipe_group=recipe_group,
            preferred=preferred,
        )
        recipe.raw_text = text
        recipe.diagnostics.extend(diagnostics)
        recipe.remove_template = remove_template
        return recipe

    def _parse_cubixcraft_group(self, raw: str) -> str:
        value = raw.strip()
        try:
            parsed = json.loads(value)
        except (TypeError, ValueError):
            try:
                parsed = ast.literal_eval(value)
            except (SyntaxError, ValueError) as exc:
                raise ValueError('CubixCraft group must be a quoted string') from exc
        if not isinstance(parsed, str) or not re.fullmatch(r'[A-Za-z0-9_.-]{0,64}', parsed):
            raise ValueError('CubixCraft group must be a plain string')
        return parsed

    def _parse_cubixcraft_body(self, recipe_body: list[str]) -> tuple[list[list[Optional[str]]], list[str]]:
        if len(recipe_body) != 1:
            raise ValueError('CubixCraft recipe must contain exactly one 9x9 matrix')
        matrix = self._parse_matrix(recipe_body[0], preserve_raw=True)
        if len(matrix) > CUBIXCRAFT_GRID_SIZE or any(len(row) > CUBIXCRAFT_GRID_SIZE for row in matrix):
            raise ValueError('CubixCraft matrix must be at most 9 rows by 9 columns')
        return matrix, []

    def _extract_recipe_call(self, text: str) -> str:
        candidates = [(index, prefix) for prefix in CALL_PREFIXES if (index := text.find(prefix)) >= 0]
        if not candidates:
            raise ValueError('Recipe call is missing')
        call_start, prefix = min(candidates, key=lambda item: item[0])
        open_index = text.find('(', call_start + len(prefix))
        if open_index < 0:
            raise ValueError('Recipe call is missing opening parenthesis')
        close_index = self._find_matching_paren(text, open_index)
        if close_index is None:
            raise ValueError('Recipe call is missing closing parenthesis')
        end_index = close_index + 1
        while end_index < len(text) and text[end_index].isspace():
            end_index += 1
        if end_index < len(text) and text[end_index] == ';':
            end_index += 1
        return text[call_start:end_index].strip()

    def _extract_remove_template(self, text: str, recipe_call: str) -> Optional[str]:
        call_index = text.find(recipe_call)
        if call_index <= 0:
            return None
        prefix = text[:call_index].strip()
        if not prefix:
            return None
        is_hypercube = 'mods.cubixhypercube.CubeWorkbench.addRecipe' in recipe_call
        remove_pattern = (
            r'mods\.cubixhypercube\.CubeWorkbench\.remove\((?P<body>[\s\S]*?)\)\s*;'
            if is_hypercube
            else r'recipes\.remove\((?P<body>[\s\S]*?)\)\s*;'
        )
        matches = list(re.finditer(remove_pattern, prefix))
        if not matches:
            return None
        trailing = prefix[matches[-1].end():].strip()
        if trailing:
            return None
        return matches[-1].group(0).strip()

    def _parse_shapeless_body(self, recipe_body: list[str]) -> tuple[list[list[Optional[str]]], list[str]]:
        if not recipe_body:
            raise ValueError('Recipe body is empty')
        first = recipe_body[0].strip()
        tokens = self._split_list_items(first) if first.startswith('[') else recipe_body
        ingredients = [self._parse_mapping_value(token) for token in tokens]
        if not ingredients:
            return [[None, None], [None, None]], []
        size = 2 if len(ingredients) <= 4 else 3
        matrix: list[list[Optional[str]]] = []
        for row_index in range(size):
            row: list[Optional[str]] = []
            for col_index in range(size):
                row.append(ingredients[row_index * size + col_index] if row_index * size + col_index < len(ingredients) else None)
            matrix.append(row)
        return matrix, []

    def _parse_recipe_body(self, recipe_body: list[str]) -> tuple[list[list[Optional[str]]], list[str]]:
        if not recipe_body:
            raise ValueError('Recipe body is empty')
        first = recipe_body[0].strip()
        if first.startswith('['):
            return self._parse_matrix(first), []
        return self._parse_pattern_recipe(recipe_body)

    def _parse_hypercube_body(self, recipe_body: list[str]) -> tuple[list[list[Optional[str]]], list[str], int, bool]:
        if not recipe_body:
            raise ValueError('Hypercube recipe body is empty')
        first = recipe_body[0].strip()
        if first.startswith('['):
            faces_raw = self._split_list_items(first)
            parameter_raw = recipe_body[1].strip() if len(recipe_body) > 1 else ''
        else:
            faces_raw = recipe_body[:HYPERCUBE_FACE_COUNT]
            parameter_raw = recipe_body[HYPERCUBE_FACE_COUNT].strip() if len(recipe_body) > HYPERCUBE_FACE_COUNT else ''
        if len(faces_raw) > HYPERCUBE_FACE_COUNT:
            raise ValueError('Hypercube recipe cannot contain more than six faces')
        # CubeWorkbench treats omitted faces as empty. Normalize the parsed
        # shape here so storage and the editor always see the fixed 18x3 grid.
        faces_raw = list(faces_raw) + ['[]'] * (HYPERCUBE_FACE_COUNT - len(faces_raw))
        matrix: list[list[Optional[str]]] = []
        for face_index, face_raw in enumerate(faces_raw):
            face = [] if face_raw.strip() in {'null', 'None'} else self._parse_matrix(face_raw, preserve_raw=True)
            if len(face) > HYPERCUBE_FACE_SIZE or any(len(row) > HYPERCUBE_FACE_SIZE for row in face):
                face_name = HYPERCUBE_FACE_NAMES[face_index]
                raise ValueError(f'Hypercube face {face_name} must be at most a 3x3 matrix')
            face = [list(row[:HYPERCUBE_FACE_SIZE]) + [None] * max(0, HYPERCUBE_FACE_SIZE - len(row)) for row in face]
            while len(face) < HYPERCUBE_FACE_SIZE:
                face.append([None] * HYPERCUBE_FACE_SIZE)
            matrix.extend(face)
        cube_parameter = 0
        cube_rotatable = False
        if parameter_raw:
            try:
                cube_parameter = int(parameter_raw)
            except ValueError as exc:
                raise ValueError('Hypercube cube parameter must be an integer') from exc
            if cube_parameter <= 0:
                cube_parameter = 0
            cube_parameter = min(cube_parameter, 32767)
        if len(recipe_body) > 2:
            rotatable_raw = recipe_body[2].strip().lower()
            if rotatable_raw not in {'true', 'false'}:
                raise ValueError('Hypercube rotatable parameter must be true or false')
            cube_rotatable = rotatable_raw == 'true'
        return matrix, [], cube_parameter, cube_rotatable

    def _is_hypercube_expression(self, raw: Optional[str]) -> bool:
        """Strictly validate a CraftTweaker cell expression before preserving it."""
        if not raw:
            return False
        if raw.strip().startswith('|') or raw.strip().endswith('|'):
            raise ValueError('Hypercube alternatives cannot be empty')
        branches = self._split_top_level_pipe(raw)
        if not branches:
            raise ValueError('Hypercube ingredient expression is empty')
        for branch in branches:
            if not branch.strip():
                raise ValueError('Hypercube alternatives cannot be empty')
            self._validate_hypercube_branch(branch)
        return True

    def _validate_hypercube_branch(self, branch: str) -> None:
        text = branch.strip()
        match = re.match(r'^<([A-Za-z0-9_|.-]+):([A-Za-z0-9_./*-]+)(?::([0-9*]+))?>', text)
        if not match:
            raise ValueError(f'Invalid hypercube ingredient expression: {branch}')
        index = match.end()
        while index < len(text):
            if text.startswith('.withTag(', index):
                close = self._find_matching_paren(text, index + len('.withTag'))
                if close is None:
                    raise ValueError(f'Invalid hypercube ingredient modifier: {branch}')
                self._validate_hypercube_tag(text[index + len('.withTag') + 1 : close], branch)
                index = close + 1
                continue
            modifier = re.match(r'\.(reuse|giveBack|noReturn)\(\)', text[index:])
            if modifier:
                index += modifier.end()
                continue
            modifier = re.match(r'\.transformDamage(?:\((?:[0-9]+)?\))', text[index:])
            if modifier:
                index += modifier.end()
                continue
            quantity = re.match(r'\s*\*\s*([0-9]+)\s*$', text[index:])
            if quantity:
                value = int(quantity.group(1))
                if not 1 <= value <= 64:
                    raise ValueError('Item quantity must be between 1 and 64')
                index = len(text)
                continue
            raise ValueError(f'Invalid hypercube ingredient suffix: {branch}')

    def _validate_hypercube_tag(self, tag: str, branch: str) -> None:
        """Validate the safe, object-shaped argument accepted by ``withTag``.

        Tags are data, not a second CraftTweaker program.  In particular,
        semicolons and calls outside quoted string values must never make it
        through the raw-cell path.
        """
        value = tag.strip()
        if not (value.startswith('{') and value.endswith('}')):
            raise ValueError(f'Hypercube withTag must contain an object: {branch}')
        curly = square = 0
        quote: Optional[str] = None
        escaped = False
        for char in value:
            if escaped:
                escaped = False
                continue
            if char == '\\':
                escaped = True
                continue
            if quote:
                if char == quote:
                    quote = None
                continue
            if char in {'"', "'"}:
                quote = char
                continue
            if char == ';' or char in {'(', ')'}:
                raise ValueError(f'Invalid hypercube withTag data: {branch}')
            if char == '{':
                curly += 1
            elif char == '}':
                curly -= 1
                if curly < 0:
                    raise ValueError(f'Invalid hypercube withTag data: {branch}')
            elif char == '[':
                square += 1
            elif char == ']':
                square -= 1
                if square < 0:
                    raise ValueError(f'Invalid hypercube withTag data: {branch}')
        if quote or escaped or curly != 0 or square != 0:
            raise ValueError(f'Invalid hypercube withTag data: {branch}')

    def _split_top_level_pipe(self, raw: str) -> list[str]:
        result, current = [], []
        curly = square = paren = angle = 0
        quote = None
        escaped = False
        for char in raw:
            if escaped:
                current.append(char); escaped = False; continue
            if char == '\\':
                current.append(char); escaped = True; continue
            if quote:
                current.append(char)
                if char == quote: quote = None
                continue
            if char in {'"', "'"}: quote = char; current.append(char); continue
            if char == '<': angle += 1
            elif char == '>': angle -= 1
            elif char == '{': curly += 1
            elif char == '}': curly -= 1
            elif char == '[': square += 1
            elif char == ']': square -= 1
            elif char == '(': paren += 1
            elif char == ')': paren -= 1
            if char == '|' and curly == square == paren == angle == 0:
                result.append(''.join(current).strip()); current = []; continue
            current.append(char)
        if current: result.append(''.join(current).strip())
        if quote or curly != 0 or square != 0 or paren != 0 or angle != 0:
            raise ValueError('Unbalanced hypercube ingredient expression')
        return result

    def _parse_pattern_recipe(self, recipe_body: list[str]) -> tuple[list[list[Optional[str]]], list[str]]:
        pattern_rows: list[str] = []
        index = 0
        while index < len(recipe_body):
            token = recipe_body[index].strip()
            if not (token.startswith('"') or token.startswith("'")):
                break
            value = ast.literal_eval(token)
            if not isinstance(value, str):
                break
            remaining = len(recipe_body) - (index + 1)
            if len(value) == 1 and remaining % 2 == 1:
                break
            pattern_rows.append(value)
            index += 1

        if not pattern_rows:
            raise ValueError('Recipe pattern is missing')
        if (len(recipe_body) - index) % 2 != 0:
            raise ValueError('Recipe key mapping must contain character/item pairs')

        mapping: dict[str, Optional[str]] = {' ': None}
        diagnostics: list[str] = []
        while index < len(recipe_body):
            symbol_token = recipe_body[index].strip()
            value_token = recipe_body[index + 1].strip()
            symbol_value = ast.literal_eval(symbol_token)
            if not isinstance(symbol_value, str) or len(symbol_value) != 1:
                raise ValueError(f'Invalid recipe key symbol: {symbol_token}')
            mapping[symbol_value] = self._parse_mapping_value(value_token)
            index += 2

        width = max((len(row) for row in pattern_rows), default=0)
        matrix: list[list[Optional[str]]] = []
        for row_index, row in enumerate(pattern_rows):
            matrix_row: list[Optional[str]] = []
            for col_index in range(width):
                symbol = row[col_index] if col_index < len(row) else ' '
                if symbol not in mapping:
                    diagnostics.append(f"Cell ({row_index}, {col_index}) uses unknown key '{symbol}' and was cleared")
                    matrix_row.append(None)
                    continue
                matrix_row.append(mapping[symbol])
            matrix.append(matrix_row)
        return matrix, diagnostics

    def _parse_mapping_value(self, raw: str) -> Optional[str]:
        normalized = raw.strip()
        if normalized == 'null':
            return None
        item_ref = self._extract_item_reference(normalized)
        if item_ref:
            return item_ref
        raise ValueError(f'Unsupported recipe key value: {raw}')

    def _parse_output_item(self, output_raw: str) -> ItemRef:
        item_ref = self._extract_item_reference(output_raw)
        if not item_ref:
            raise ValueError(f'Cannot parse output item from: {output_raw}')
        return self.parse_item_ref(item_ref)

    def _parse_matrix(self, matrix_raw: str, preserve_raw: bool = False) -> list[list[Optional[str]]]:
        rows_raw = self._split_list_items(matrix_raw)
        matrix: list[list[Optional[str]]] = []
        for row_raw in rows_raw:
            row_text = row_raw.strip()
            if not row_text.startswith('['):
                raise ValueError('Recipe matrix rows must be lists')
            matrix.append([self._parse_matrix_cell_value(cell_raw, preserve_raw=preserve_raw) for cell_raw in self._split_list_items(row_text)])
        return matrix

    def _split_list_items(self, list_raw: str) -> list[str]:
        normalized = list_raw.strip()
        if not normalized.startswith('[') or not normalized.endswith(']'):
            raise ValueError('Recipe matrix must be a list')
        inner = normalized[1:-1].strip()
        if not inner:
            return []
        return self._split_top_level_args(inner)

    def _parse_matrix_cell_value(self, raw: str, preserve_raw: bool = False) -> Optional[str]:
        normalized = raw.strip()
        if preserve_raw and normalized not in {'null', 'None'} and '<' in normalized:
            return normalized
        if not normalized or normalized in {'null', 'None'}:
            return None
        item_ref = self._extract_item_reference(normalized)
        if item_ref:
            return item_ref
        if normalized.startswith(("'", '"')):
            try:
                value = ast.literal_eval(normalized)
            except (SyntaxError, ValueError):
                return normalized
            return self._normalize_cell_value(value)
        return normalized

    def _extract_item_reference(self, raw: str) -> Optional[str]:
        item_match = re.search(r'<[^>]+>', raw)
        if not item_match:
            return None

        item_end = item_match.end()
        suffix = raw[item_end:]
        suffix_stripped = suffix.lstrip()
        end_index = item_end
        if not suffix_stripped:
            return item_match.group(0)
        if suffix_stripped.startswith('.withTag('):
            suffix_offset = item_end + (len(suffix) - len(suffix_stripped))
            open_paren_index = suffix_offset + len('.withTag')
            close_paren_index = self._find_matching_paren(raw, open_paren_index)
            if close_paren_index is None:
                return item_match.group(0)
            end_index = close_paren_index + 1
        elif suffix_stripped.startswith('*'):
            return raw[item_match.start() :].strip()
        else:
            return item_match.group(0)
        remainder = raw[end_index:].strip()
        if remainder and remainder.startswith('*'):
            end_index = len(raw)
        return raw[item_match.start() : end_index].strip()

    def _split_item_quantity(self, raw: str, max_quantity: int = 64) -> tuple[str, int]:
        item_ref = self._extract_item_reference(raw)
        if not item_ref:
            return raw, 1
        item_match = re.search(r'<[^>]+>', item_ref)
        if not item_match:
            return item_ref, 1
        end_index = item_match.end()
        suffix = item_ref[end_index:]
        suffix_stripped = suffix.lstrip()
        if suffix_stripped.startswith('.withTag('):
            suffix_offset = end_index + len(suffix) - len(suffix_stripped)
            close_paren_index = self._find_matching_paren(item_ref, suffix_offset + len('.withTag'))
            if close_paren_index is not None:
                end_index = close_paren_index + 1
        remainder = item_ref[end_index:].strip()
        if not remainder:
            return item_ref[:end_index].strip(), 1
        quantity_match = ITEM_QUANTITY_RE.fullmatch(remainder)
        if not quantity_match:
            return item_ref, 1
        quantity = int(quantity_match.group(1))
        if not 1 <= quantity <= max_quantity:
            raise ValueError(f'Item quantity must be between 1 and {max_quantity}')
        return item_ref[:end_index].strip(), quantity

    def _strip_quantity_from_item(self, raw: Optional[str]) -> Optional[str]:
        if raw is None:
            return None
        item_ref = self._extract_item_reference(raw)
        if not item_ref:
            return raw
        item_match = re.search(r'<[^>]+>', item_ref)
        if not item_match:
            return raw
        end_index = item_match.end()
        suffix = item_ref[end_index:]
        suffix_stripped = suffix.lstrip()
        if suffix_stripped.startswith('.withTag('):
            suffix_offset = end_index + len(suffix) - len(suffix_stripped)
            close_paren_index = self._find_matching_paren(item_ref, suffix_offset + len('.withTag'))
            if close_paren_index is not None:
                end_index = close_paren_index + 1
        return item_ref[:end_index].strip()

    def _find_matching_paren(self, text: str, open_index: int) -> Optional[int]:
        if open_index >= len(text) or text[open_index] != '(':
            return None

        depth = 0
        in_string = False
        string_quote = ''
        escape = False
        for index in range(open_index, len(text)):
            char = text[index]
            if escape:
                escape = False
                continue
            if char == '\\':
                escape = True
                continue
            if char in {'"', "'"}:
                if in_string and char == string_quote:
                    in_string = False
                    string_quote = ''
                elif not in_string:
                    in_string = True
                    string_quote = char
                continue
            if in_string:
                continue
            if char == '(':
                depth += 1
            elif char == ')':
                depth -= 1
                if depth == 0:
                    return index
        return None

    def _split_call(self, text: str) -> tuple[str, str]:
        call_start = text.index('(')
        func = text[:call_start]
        inner = text[call_start + 1 : text.rfind(')')]
        return func.strip(), inner.strip().rstrip(';')

    def _split_top_level_args(self, args: str) -> list[str]:
        result = []
        current = []
        depth = 0
        in_string = False
        string_quote = ''
        escape = False
        for char in args:
            if escape:
                current.append(char)
                escape = False
                continue
            if char == '\\':
                current.append(char)
                escape = True
                continue
            if char in {'"', "'"}:
                if in_string and char == string_quote:
                    in_string = False
                    string_quote = ''
                elif not in_string:
                    in_string = True
                    string_quote = char
                current.append(char)
                continue
            if not in_string:
                if char in '([{<':
                    depth += 1
                elif char in ')]}>':
                    depth -= 1
                elif char == ',' and depth == 0:
                    result.append(''.join(current).strip())
                    current = []
                    continue
            current.append(char)
        if current:
            result.append(''.join(current).strip())
        return result

    def _normalize_cell_value(self, value: Optional[object]) -> Optional[str]:
        if value is None:
            return None
        text = str(value).strip()
        if not text or text == 'null':
            return None
        return text

    def _coerce_binding_mode(self, binding_mode: BindingMode | str) -> BindingMode:
        if isinstance(binding_mode, BindingMode):
            return binding_mode
        try:
            return BindingMode(str(binding_mode))
        except ValueError:
            return BindingMode.SOFT

    def _pad_matrix(self, matrix: list[list[Optional[str]]]) -> list[list[Optional[str]]]:
        if not matrix:
            return [[None]]
        width = max(1, max((len(row) for row in matrix), default=1))
        padded = [list(row) + [None] * max(0, width - len(row)) for row in matrix]
        return padded or [[None]]

    def _trim_empty_edges(self, matrix: list[list[Optional[str]]]) -> list[list[Optional[str]]]:
        if not matrix:
            return []

        top = 0
        bottom = len(matrix)
        while top < bottom and self._row_is_empty(matrix[top]):
            top += 1
        while bottom > top and self._row_is_empty(matrix[bottom - 1]):
            bottom -= 1
        cropped = [list(row) for row in matrix[top:bottom]]
        if not cropped:
            return []

        max_width = max((len(row) for row in cropped), default=0)
        left = 0
        right = max_width
        while left < right and self._column_is_empty(cropped, left):
            left += 1
        while right > left and self._column_is_empty(cropped, right - 1):
            right -= 1
        return [row[left:right] for row in cropped]

    def _row_is_empty(self, row: list[Optional[str]]) -> bool:
        return all(cell is None for cell in row)

    def _column_is_empty(self, matrix: list[list[Optional[str]]], index: int) -> bool:
        return all(index >= len(row) or row[index] is None for row in matrix)
