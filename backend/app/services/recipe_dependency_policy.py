"""Target-specific recursion review over supported dependency routes.

A confirmed path is evidence, not proof that all alternative crafts fail.
"""
from collections import Counter, defaultdict, deque
from app.services.recipe_dependency_graph import _overlay

_MAX_PATHS=24
_MAX_PATH_LENGTH=60
_MAX_DISPLAY_TOKEN=240
_MAX_VISITS=100_000


def _route_map(base,overlay,token):
    return (*base.routes.get(token,()),*overlay.routes.get(token,()))


def _reach_target(base,overlay,target):
    # Reverse BFS gives one shortest exact supported dependency path per
    # ingredient, with source recipe ID per edge. No recursion on long chains.
    previous={target:None};pending=deque([target]);limited=False
    while pending:
        child=pending.popleft()
        for graph in (base,overlay):
            for parent,(source,uid) in graph.reverse.get(child,{}).items():
                if parent not in previous:
                    previous[parent]=(child,source,uid)
                    pending.append(parent)
                    if len(previous)>=_MAX_VISITS:
                        return previous,True
    return previous,limited


def _forced_and_avoiding(base,overlay,target,reachable):
    """AND cells / OR options / OR recipes; paths remain possible if opaque."""
    pending_force=defaultdict(list);pending_avoid=defaultdict(list)
    force_left={};avoid_left={};route_output={};remaining=Counter()
    force_queue=deque([target]);forced={target};forced_routes=set()
    avoid_queue=deque();avoiding=set();avoided_cells=set()
    for token in reachable:
        if token==target:
            continue
        routes=_route_map(base,overlay,token)
        remaining[token]=len(routes)+(token in base.opaque or token in overlay.opaque)
        for number,route in enumerate(routes):
            route_id=(token,number);route_output[route_id]=token
            avoid_left[route_id]=len(route.cells)
            for index,cell in enumerate(route.cells):
                cid=(route_id,index)
                options={opt.token for opt in cell}
                if options and None not in options and options<=reachable:
                    force_left[cid]=len(options)
                    for option in options:pending_force[option].append(cid)
                if any(option is not None and option not in reachable for option in options):
                    avoid_left[route_id]-=1
                    avoided_cells.add(cid)
                else:
                    for option in options-{None,target}:pending_avoid[option].append(cid)
            if avoid_left[route_id]==0 and token not in avoiding:
                avoiding.add(token);avoid_queue.append(token)
    while force_queue:
        token=force_queue.popleft()
        for cid in pending_force.get(token,()):
            route_id,_=cid
            if route_id in forced_routes:
                continue
            force_left[cid]-=1
            if force_left[cid]==0:
                forced_routes.add(route_id)
                output=route_output[route_id];remaining[output]-=1
                if remaining[output]==0 and output not in forced:
                    forced.add(output);force_queue.append(output)
    while avoid_queue:
        token=avoid_queue.popleft()
        for cid in pending_avoid.get(token,()):
            if cid in avoided_cells:
                continue
            avoided_cells.add(cid)
            route_id,_=cid
            avoid_left[route_id]-=1
            output=route_output[route_id]
            if avoid_left[route_id]==0 and output not in avoiding:
                avoiding.add(output);avoid_queue.append(output)
    return forced,avoiding


def _visit_inputs(base,overlay,options):
    seen=set();pending=deque(options);queued=set(options);unknown_leaves=opaque=unknown_options=0
    limited=False
    while pending:
        token=pending.popleft()
        if token is None:
            unknown_options+=1;continue
        if token in seen:continue
        seen.add(token)
        if len(seen)>=_MAX_VISITS:
            limited=True;break
        routes=_route_map(base,overlay,token)
        if not routes:unknown_leaves+=1
        if token in base.opaque or token in overlay.opaque:opaque+=1
        for route in routes:
            for cell in route.cells:
                for opt in cell:
                    if opt.token is None:unknown_options+=1
                    elif opt.token not in queued:
                        queued.add(opt.token);pending.append(opt.token)
    return {'visited_dependencies':len(seen),'unobserved_leaves':unknown_leaves,
            'opaque_reachable_outputs':opaque,'unknown_options':unknown_options,'traversal_limited':limited}


def _display_token(token):
    return token if len(token)<=_MAX_DISPLAY_TOKEN else token[:_MAX_DISPLAY_TOKEN-1]+'…'


def _proof(target,ingredient,previous):
    items=[_display_token(target),_display_token(ingredient)]
    truncated=any(len(t)>_MAX_DISPLAY_TOKEN for t in (target,ingredient))
    edges=[{'from':items[0],'to':items[1],'source':'candidate','recipe_id':None}]
    current=ingredient
    while current!=target and len(edges)<_MAX_PATH_LENGTH:
        nxt,source,uid=previous[current]
        edges.append({'from':_display_token(current),'to':_display_token(nxt),'source':source,'recipe_id':uid})
        truncated=truncated or len(nxt)>_MAX_DISPLAY_TOKEN
        items.append(_display_token(nxt));current=nxt
    return {'items':items,'edges':edges,'path_truncated':current!=target,'token_display_truncated':truncated}


def review_dependencies(base,spec,drafts=(),exclude_draft_id=None):
    overlay=_overlay(base,drafts,exclude_draft_id)
    compiler=overlay.compiler
    target=compiler.resolve(spec.output_raw)
    cells=compiler.candidate_cells(spec.matrix,spec.recipe_type)
    coverage={**base.coverage,'owned_drafts_checked':overlay.coverage['owned_drafts_checked'],
              'unknown_owned_draft_recipes':overlay.coverage['unknown_owned_draft_recipes'],
              'known_owned_draft_routes':overlay.coverage['known_routes'],
              'draft_graph_limited':overlay.coverage['limited']}
    if target is None:
        return {'status':'unknown','output_raw':spec.output_raw,'cycle_count':0,'cycles':[],
                'coverage':{**coverage,'uncertain':True,'game_coverage_complete':False},'reason':'exact_output_unresolved'}
    previous,reach_limited=_reach_target(base,overlay,target)
    reachable=set(previous)
    forced,avoiding=_forced_and_avoiding(base,overlay,target,reachable)
    found=defaultdict(list);affected=[]
    for r,c,options in cells:
        tokens={opt.token for opt in options}
        cyclic=tokens&reachable
        if not cyclic:continue
        for token in cyclic:found[token].append((r,c))
        if tokens and None not in tokens and tokens<=forced and not reach_limited:
            status='mandatory_in_documented_routes'
        elif not reach_limited and any(t is not None and (t not in reachable or t in avoiding) for t in tokens):
            status='optional_known_avoiding_choice'
        else:
            status='possible_unresolved_alternatives'
        affected.append({'row':r,'column':c,'status':status,'cyclic_options':len(cyclic),'options':len(tokens)})
    stats=_visit_inputs(base,overlay,{option.token for _,_,opts in cells for option in opts})
    coverage.update(stats,reach_limited=reach_limited,uncertain=bool(
        coverage.get('snapshot_status')!='current' or coverage.get('snapshot_changed_or_unavailable')
        or coverage.get('limited') or coverage.get('draft_graph_limited')
        or coverage.get('unknown_owned_draft_recipes') or coverage.get('unresolved_indexed_outputs') or stats['unknown_options'] or stats['opaque_reachable_outputs']
        or stats['unobserved_leaves'] or stats['traversal_limited'] or reach_limited),
        # Native/mod/special managers can be absent even with an observed snapshot.
        game_coverage_complete=False)
    cycles=[]
    for ingredient,positions in sorted(found.items())[:_MAX_PATHS]:
        cycles.append({'ingredient':_display_token(ingredient),'cells':[{'row':r,'column':c} for r,c in positions],
                       'dependency':('mandatory_in_documented_routes' if ingredient in forced and not reach_limited else
                                     'known_avoiding_route' if ingredient in avoiding and not reach_limited else 'possible_unresolved'),
                       **_proof(target,ingredient,previous)})
    return {'status':'confirmed_cycle' if found else 'no_confirmed_cycle','output_raw':target,
            'cycle_count':len(found),'cycles':cycles,'affected_cells':affected,'paths_truncated':len(found)>_MAX_PATHS,
            'coverage':coverage,'message':('Есть подтверждённый путь к собственному результату. '
                'Это не означает, что все существующие альтернативные или обратимые рецепты невозможны; исправь новый крафт.'
                if found else 'Подтверждённый цикл не найден в доступном графе. Неполные данные не доказывают отсутствие цикла.')}


def add_dependency_report(generation,report):
    generation['dependencies']=report
    if report['status']=='confirmed_cycle':
        path=report['cycles'][0]['items'] if report['cycles'] else []
        short_path=' → '.join(path[:10])+(' → …' if len(path)>10 else '')
        if any(cell['status']=='optional_known_avoiding_choice' for cell in report['affected_cells']):
            generation['advice'].append({'code':'recipe_dependency_optional_path',
                'message':'Есть альтернативный путь без известной петли; выбери его или убери циклическую ветвь. Это не доказательство полной доступности.'})
        generation['issues'].append({'code':'recipe_dependency_cycle',
            'message':'Циклическая зависимость: '+short_path+'; убери циклическую альтернативу или ингредиент.',
            'cycle_count':report['cycle_count']})
        generation['passes_generation_constraints']=False
    elif report['coverage']['uncertain']:
        generation['advice'].append({'code':'recipe_dependency_coverage_incomplete',
            'message':'Проверь неизвестные подкрафты: отсутствие подтверждённой петли не доказывает её невозможность.'})
    return generation
