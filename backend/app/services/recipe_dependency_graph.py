"""Bounded compilation/cache of exact observed dependency graph and owned drafts.

Never infer an absent game recipe or collapse metadata/NBT variants. Existing
cycles are evidence, not a declaration that all recipes are impossible. New
generated drafts must not introduce a confirmed route back to their own output.
"""
from collections import Counter, OrderedDict, defaultdict
from dataclasses import dataclass
from types import SimpleNamespace
import threading

from app.services.derived_recipe_prices import item_token
from app.services.recipe_item_rules import (ITEM_RAW_PATTERN, split_recipe_expression,
    normalize_recipe_script_expression, normalize_recipe_script_item, has_mutable_energy_nbt)
from app.services.progression_graph import (
    _Compiler, Option, SUPPORTED_RECIPES, current_server_records,
)
from app.storage.server_recipe_snapshots import ServerRecipeSnapshotStore, SnapshotStorageError

_MAX_RECORDS=60_000
_MAX_OPTIONS=1_000_000
_CACHE=OrderedDict()
_LOCK=threading.RLock()


class _Limit(Exception):
    pass


class _DependencyCompiler(_Compiler):
    """Reuse the exact script/server option decoder; overlays share only indexes."""
    def __init__(self,catalogue,base=None):
        if base is None:
            super().__init__(catalogue)
        else:
            self.catalogue=catalogue
            self.by_registry,self.by_ore,self.roles=base.by_registry,base.by_ore,base.roles
            self.branch_cache={}
            self.sources=defaultdict(Counter)
            self.routes=[]
            self.produced=defaultdict(list)
        self.option_count=0

    def resolve(self,text):
        known=super().resolve(text)
        if known is not None:
            return known
        # A literal, concrete NBT variant can be present in a script even when
        # the catalogue lacks that exact tag. Retain its identity, never replace
        # it with the untagged/base meta or assume an unknown registry exists.
        try:
            token=item_token(text) if isinstance(text,str) else None
            match=ITEM_RAW_PATTERN.fullmatch(token or '')
            if not match or match[1].startswith('ore:') or match[2] in ('*','32767'):
                return None
            registry=self.catalogue.resolve_registry(match[1])
            return '<'+registry+token[len(match[1])+1:] if registry is not None else None
        except (ValueError,OverflowError,TypeError):
            return None

    def route(self,output,amount,cells,station,source,uid):
        self.option_count+=sum(len(cell) for cell in cells)
        if len(self.routes)>=_MAX_RECORDS or self.option_count>_MAX_OPTIONS:
            raise _Limit()
        super().route(output,amount,cells,station,source,uid)

    def draft(self,draft):
        output=self.resolve(draft.get('outputRaw'))
        if output is None:
            return False
        self.sources[output]['owned_drafts']+=1
        spec=draft.get('recipe')
        if not isinstance(spec,dict):
            return False
        kind=spec.get('recipe_type')
        raw_output=spec.get('output')
        matrix=spec.get('matrix')
        if (kind not in SUPPORTED_RECIPES or not isinstance(matrix,list) or not matrix or len(matrix)>18
                or not isinstance(raw_output,dict) or self.resolve(raw_output.get('raw'))!=output
                or any(not isinstance(row,list) or len(row)>9 for row in matrix)):
            return False
        dimensions_ok=(len(matrix)==18 and all(len(row)==3 for row in matrix)) if kind=='hypercube' else (
            len(matrix)==9 and all(len(row)==9 for row in matrix)) if kind in {'avaritia_extreme_shaped','cubixcraft_shaped'} else (
            len(matrix)<=3 and 0<max(map(len,matrix),default=0)<=3)
        if not dimensions_ok or has_mutable_energy_nbt(raw_output['raw']):
            return False
        diagnostics=spec.get('diagnostics')
        if isinstance(diagnostics,dict) and diagnostics.get('parseWarnings'):
            return False
        if any(not isinstance(cell,dict) for row in matrix for cell in row):
            return False
        cells=[]
        for row in matrix:
            for cell in row:
                if not isinstance(cell,dict):
                    cells.append((Option(None),))
                    continue
                raw=cell.get('raw')
                if raw is None:
                    continue
                normalized=(normalize_recipe_script_expression(raw) if kind=='hypercube' else normalize_recipe_script_item(raw)) if isinstance(raw,str) else None
                options=[opt for branch in split_recipe_expression(normalized)
                         for opt in self.options(branch,kind in {'hypercube','cubixcraft_shaped'})] if normalized else []
                cells.append(self.dedup(options or [Option(None)]))
        if not cells:
            return False
        self.route(output,1,cells,None,'owned_drafts',str(draft.get('id','')))
        return True

    def candidate_cells(self,matrix,kind):
        cells=[]
        for r,row in enumerate(matrix):
            for col,raw in enumerate(row):
                if raw is not None:
                    options=self.dedup([opt for branch in split_recipe_expression(raw)
                                       for opt in self.options(branch,kind in {'hypercube','cubixcraft_shaped'})] or [Option(None)])
                    cells.append((r,col,options))
        return cells


@dataclass
class _Graph:
    compiler: _DependencyCompiler
    coverage: dict

    def __post_init__(self):
        self.routes=defaultdict(list)
        self.reverse=defaultdict(dict)
        for route in self.compiler.routes:
            self.routes[route.output].append(route)
            for cell in route.cells:
                for opt in cell:
                    if opt.token is not None:
                        # Keep a deterministic observed proof edge without
                        # storing every duplicate quantity/alternative.
                        self.reverse[opt.token].setdefault(route.output,(route.source,route.uid))
        self.opaque=set()
        for token,counts in self.compiler.sources.items():
            if sum(counts.values())>len(self.routes.get(token,())):
                self.opaque.add(token)
        self.coverage['known_routes']=len(self.compiler.routes)
        self.coverage['known_routes_by_source']=dict(Counter(r.source for r in self.compiler.routes))
        self.coverage['opaque_outputs']=len(self.opaque)
        self.coverage['opaque_scripts']=sum(c.get('opaque_scripts',0) for c in self.compiler.sources.values())
        self.coverage['server_summary_only_outputs']=sum(c.get('server_summary_only',0) for c in self.compiler.sources.values())


def _snapshot_signature(context):
    """Read only current pointer and detail counts, not older history."""
    try:
        store=ServerRecipeSnapshotStore(context.admin_data_dir)
        with store._db() as db:
            if db is None:
                return ('missing',())
            rows=db.execute(
                'SELECT c.source,c.run_id,COUNT(r.id),COUNT(r.detail) '
                'FROM current_snapshots c JOIN records r ON r.run_id=c.run_id '
                'GROUP BY c.source,c.run_id ORDER BY c.source').fetchall()
            return ('current' if rows else 'missing',tuple(tuple(row) for row in rows))
    except (OSError,ValueError,SnapshotStorageError):
        return ('unavailable',())


def build_dependency_graph(catalogue,recipes,server_records=(),*,snapshot_status='not_supplied',snapshot_sources=()):
    compiler=_DependencyCompiler(catalogue)
    limited=False
    observed=0
    indexed=unresolved_indexed=0
    server_error=False
    try:
        for i,recipe in enumerate(recipes):
            if i>=_MAX_RECORDS:
                raise _Limit()
            indexed+=1
            if compiler.resolve(recipe.output.raw) is None:unresolved_indexed+=1
            compiler.script(recipe)
        for summary,detail in server_records:
            observed+=1
            if observed>_MAX_RECORDS:
                raise _Limit()
            compiler.server(summary,detail)
    except _Limit:
        limited=True
    except (SnapshotStorageError,OSError,ValueError,TypeError):
        # Positive already decoded evidence remains useful; missing data
        # cannot establish absence of dependencies.
        server_error=True
    compiler.branch_cache.clear()
    return _Graph(compiler,{'indexed_records_seen':indexed,'unresolved_indexed_outputs':unresolved_indexed,'snapshot_status':'partial_error' if server_error else snapshot_status,
        'snapshot_sources':[{'source':a,'run_id':b,'records':c,'details':d} for a,b,c,d in snapshot_sources],
        'server_records_seen':observed,'limited':limited,
        'scope':'Indexed selected-server scripts, current observed server details, and only this account’s drafts. Native/opaque/unknown recipes may be missing.'})


def dependency_graph_for(catalog):
    context=catalog.ctx
    signature=_snapshot_signature(context)
    key=(str(context.admin_data_dir),catalog.catalogue,catalog.recipes,signature)
    with _LOCK:
        old=_CACHE.get(key)
        if old is not None:
            _CACHE.move_to_end(key)
            return old
        # The recipe index is already content-keyed; compile only on actual
        # script/catalogue/current snapshot changes, not on each draft write.
        recipes=context.storage.list_recipes()
        for attempt in range(2):
            graph=build_dependency_graph(catalog.catalogue,recipes,
                                        current_server_records(context) if signature[0]=='current' else (),
                                        snapshot_status=signature[0],snapshot_sources=signature[1])
            after=_snapshot_signature(context)
            if after==signature and graph.coverage['snapshot_status']!='partial_error':
                _CACHE[(str(context.admin_data_dir),catalog.catalogue,catalog.recipes,signature)]=graph
                while len(_CACHE)>3:_CACHE.popitem(last=False)
                return graph
            if after==signature:
                return graph
            signature=after
        # A concurrently replaced snapshot is not a sound basis for rejecting
        # a new draft using stale edges. Retain script evidence and report gap.
        graph=build_dependency_graph(catalog.catalogue,recipes,snapshot_status='unstable_snapshot')
        graph.coverage['snapshot_changed_or_unavailable']=True
        return graph


def dependency_spec(recipe):
    """Check the actual normalized matrix that will be serialized/exported."""
    return SimpleNamespace(output_raw=recipe.output.raw,recipe_type=recipe.recipe_type,
                           matrix=[[cell.raw for cell in row] for row in recipe.matrix])



def _overlay(base,drafts,exclude):
    compiler=_DependencyCompiler(base.compiler.catalogue,base.compiler)
    unknown=0;count=0;limited=False
    try:
        for draft in drafts:
            if draft.get('id')==exclude:
                continue
            count+=1
            if not compiler.draft(draft):unknown+=1
    except _Limit:
        limited=True
    return _Graph(compiler,{'owned_drafts_checked':count,'unknown_owned_draft_recipes':unknown,'limited':limited})
