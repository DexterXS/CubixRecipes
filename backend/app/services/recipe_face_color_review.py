"""Advisory HyperCube face color matching from exact/current display evidence."""
from app.services.derived_recipe_prices import item_token
from app.services.recipe_item_rules import split_recipe_expression
from app.services.recipe_design_geometry import FACES
from app.services.recipe_generation_policy import station_fit
from app.services.resource_icon_faces import VISIBLE_PLANES, VISIBLE_REGIONS, REGION_METHOD
from app.services.resource_visual_similarity import palette_distribution, visual_similarity

MAX_ALTERNATIVES = 32
_MISMATCH = .25
_MATCH = .45
_RULES = [
    'Сначала распределяй реальные функциональные компоненты по граням и сохраняй их количества.',
    'Для совпадения цвета используй измеренную палитру соответствующей видимой грани результата, а не общую палитру всей иконки.',
    'Среди функционально совместимых кандидатов на этой грани предпочитай похожие цвета; проверь role/form, этап, точный ID, цену и реальные рецепты.',
    'Пересчитай стоимость и прогрессию после замены; визуальное совпадение не доказывает функциональную совместимость и не оправдывает наполнитель.',
    'Не назначай цвет скрытым задней/нижней граням и не выдавай экранные стороны за точную игровую ориентацию.',
]


def _bound_appearance(catalog, raw):
    """Use the actual exact variant, or explicitly labelled same-meta display art."""
    if not raw:
        return None, None
    token = item_token(raw if raw.startswith('<') else '<' + raw + '>')
    if token is None:
        return None, None
    try:
        _, data = catalog._find(token)
    except KeyError:
        return None, None
    if not isinstance(data,(tuple,list)) or len(data)<2 or not isinstance(data[1],dict):
        return None, None
    entry, info = data[:2]
    detail=getattr(catalog,'appearance_detail',lambda raw:None)(token)
    if detail and detail.get('source')=='nei3d_exact':
        return detail,'exact_variant_model'
    if getattr(entry,'has_nbt',False) or getattr(entry,'nbt_raw',None):
        return None, None
    appearance = getattr(catalog,'appearances',{}).get(info.get('raw'))
    if not appearance or not appearance.get('palette'):
        return None, None
    if appearance.get('source') == 'nei_icon_exact':
        return appearance, 'exact_variant_display'
    registry, meta = appearance.get('display_registry'), appearance.get('display_meta')
    if (appearance.get('source')=='nei_icon_fallback' and isinstance(registry,str)
            and registry.casefold()==str(info.get('registry','')).casefold() and type(meta) is int
            and meta == info.get('meta')):
        return appearance, 'same_meta_display_fallback'
    # Registry-only or other-meta art cannot substantiate this variant's color.
    return None, None


def face_color_guidance(catalog, raw=None, semantic=None, kind=None):
    """Expose available plane palettes and explicit reasons when absent."""
    result = {
        'status': 'unknown', 'usable_for_review': False, 'rules': list(_RULES),
        'visible_palettes': {}, 'unobserved': ['back','bottom'],
        'orientation': 'top inferred from isometric projection; view_left and view_right are screen planes, not game front/left/right.',
        'binding': None, 'confidence': None,
        'scope': 'Approximate measured 2D icon pixel regions; never physical texture, material, exact face orientation, or hidden faces.',
    }
    if not raw:
        result['reason']='output_not_specified'
        return result
    appearance,binding=_bound_appearance(catalog,raw)
    if binding=='exact_variant_model':
        faces=(appearance or {}).get('faces',{})
        if appearance.get('geometry_type') in {'flat','unknown'} or not faces:
            result.update(reason='no_volumetric_model',binding=binding,unobserved=list(FACES))
            return result
        palettes={}
        for face,observation in faces.items():
            hues,_=palette_distribution(observation)
            palettes[face]={**observation,'search_tags':[f'face_{face}:{h}' for h,share in sorted(hues.items(),key=lambda x:-x[1]) if share>=.10],
                            'flat_search_tags':[f'display_color:{h}' for h,share in sorted(hues.items(),key=lambda x:-x[1]) if share>=.10]}
        result.update(status='observed_model',usable_for_review=True,binding=binding,confidence='sampled_model',method='orthographic_model',
                      visible_palettes=palettes,unobserved=[f for f in FACES if f not in faces],geometry_type=appearance.get('geometry_type'),
                      orientation='Local model coordinates: +Z front, -Z back, +X right, -X left, +Y top, -Y bottom; not world placement.',
                      scope=appearance.get('scope'),rules=result['rules'][:-1]+['Используй палитру одноимённого направления 3D модели; для плоского ингредиента используй общую палитру текстуры. Не установленные направления не оценивай.'])
        return result
    fit=station_fit(semantic,kind)['fit']
    if fit=='prefer_2d':
        result['reason']='flat_or_portable_output'
        return result
    if fit=='unknown':
        result['reason']='uncertain_output_shape'
        return result
    appearance,binding=_bound_appearance(catalog,raw)
    if appearance is None:
        result['reason']='no_exact_or_same_meta_display_evidence'
        result['enrichment_status']=getattr(catalog,'enrichment',{}).get('status')
        return result
    result.update(binding=binding,atlas_revision=appearance.get('atlas_revision'))
    planes=appearance.get('visible_planes') or {}
    regional=planes.get('method')==REGION_METHOD
    names=VISIBLE_REGIONS if regional else VISIBLE_PLANES
    if not all(name in planes.get('faces',{}) for name in names):
        result['reason']='no_reliable_isometric_projection'
        return result
    result.update(confidence=planes.get('confidence'), silhouette_fit=planes.get('silhouette_fit'),
                  sample_step=planes.get('sample_step'),method=planes.get('method'))
    if regional:
        result.update(orientation='Upper/lower icon bands only; no geometric plane or physical side orientation established.',
                      hue_overlap=planes.get('hue_overlap'),upper_chromatic_share=planes.get('upper_chromatic_share'))
        # Region color alone cannot establish a volume. Require strong
        # catalogue shape preference, rather than a legacy-ID-only candidate.
        if fit!='prefer_hypercube':
            result.update(status='tentative',reason='region_sampling_requires_known_cubic_output')
            return result
    for name in names:
        face=planes['faces'][name]
        hues,_=palette_distribution(face)
        result['visible_palettes'][name]={
            'palette':face['palette'],'other_share':face['other_share'],'pixel_samples':face.get('pixel_samples'),
            'search_tags':[f'display_color:{color}' for color,share in sorted(hues.items(),key=lambda pair:-pair[1]) if share>=.10],
        }
    if planes.get('confidence') not in ('approximate_medium','approximate_region'):
        result['status']='tentative'
        result['reason']='insufficient_silhouette_or_palette_separation'
        return result
    result['status']='observed_region_approximation' if regional else 'observed_approximate'
    result['usable_for_review']=True
    return result


def _cell_visual(catalog, cell, targets, cache, face=None):
    alternatives=split_recipe_expression(cell)
    scores=[]; exact=0; fallback=0; known=0
    for raw in alternatives[:MAX_ALTERNATIVES]:
        if raw not in cache:
            cache[raw]=_bound_appearance(catalog,raw)
        appearance,binding=cache[raw]
        if not appearance or not palette_distribution(appearance)[0]:
            continue
        # A cubic ingredient is compared using the corresponding local
        # outward projection. Flat ingredients retain their texture palette.
        projected=(appearance.get('faces') or {}).get(face) if face else None
        if face and binding=='exact_variant_model' and appearance.get('geometry_type')!='flat' and not projected:
            continue
        scores.append(max(visual_similarity(projected or appearance,target)[0] for target in targets))
        known+=1
        exact+=binding in {'exact_variant_display','exact_variant_model'}
        fallback+=binding=='same_meta_display_fallback'
    unknown=len(alternatives)-known
    status='unknown'
    if scores:
        best,worst=max(scores),min(scores)
        if unknown:
            status='partial_evidence'
        elif best<_MISMATCH:
            status='low_overlap'
        elif worst>=_MATCH:
            status='matching'
        elif best>=_MATCH:
            status='mixed_alternatives'
        else:
            status='limited_overlap'
        overlap={'min':worst,'max':best}
    else:
        overlap=None
    return {'status':status,'overlap':overlap,'alternatives':len(alternatives),
            'measured_alternatives':known,'unknown_alternatives':unknown,
            'exact_display_alternatives':exact,'fallback_display_alternatives':fallback}


def review_face_colors(catalog, spec, semantic=None, kind=None):
    """Separate pixel evidence from economy/progression and never block saving.

    Occupied slots, not stack quantity, determine visual representation.
    Unknown and wildcard alternatives are not scored as zero. Side comparison
    is explicitly relative to either screen-visible side, not physical mapping.
    """
    report=face_color_guidance(catalog,spec.output_raw,semantic,kind)
    report.update(advisory=True,face_reviews={},
                  comparison='Observed hue/shade overlap 0..1. Low overlap < 0.25, matching >= 0.45; not a material or compatibility check.',
                  weighting='One occupied cell = one visual position; quantities handled in economy separately.')
    if spec.recipe_type!='hypercube':
        report['status']='not_hypercube'
        return report
    if len(spec.matrix)!=18 or any(len(row)!=3 for row in spec.matrix):
        report['status']='invalid_shape'
        return report
    cache={}
    palettes=report['visible_palettes']
    for i,face in enumerate(FACES):
        cells=[(r,c,cell) for r,row in enumerate(spec.matrix[i*3:i*3+3])
               for c,cell in enumerate(row) if cell is not None]
        item={'occupied':len(cells),'compared_cells':0,'low_overlap_cells':0,
              'unknown_cells':len(cells),'cells':[],'status':'unknown'}
        report['face_reviews'][face]=item
        model=report.get('method')=='orthographic_model'
        if (model and face not in palettes) or (not model and face in ('back','bottom')):
            item['status']='unobserved'
            continue
        if not report['usable_for_review']:
            continue
        regional=report.get('method')==REGION_METHOD
        if model:
            targets=[palettes[face]]
            item['basis']='corresponding_model_direction'
            item['status']='sampled_model_comparison'
        elif regional:
            targets=[palettes['upper_region'] if face=='top' else palettes['lower_region']]
            item['basis']='upper_icon_region_approximation' if face=='top' else 'lower_icon_region_approximation'
            item['status']='approximate_upper_region_comparison' if face=='top' else 'orientation_unmapped_lower_region_comparison'
        elif face=='top':
            targets=[palettes['top']]
            item['basis']='estimated_top_plane'
            item['status']='approximate_top_comparison'
        else:
            # Names front/left/right cannot be mapped to absolute sides by one
            # icon. Give a contextual comparison to either visible side only.
            targets=[palettes['view_left'],palettes['view_right']]
            item['basis']='either_screen_visible_side'
            item['status']='orientation_unmapped_side_comparison'
        for row,column,cell in cells:
            score=_cell_visual(catalog,cell,targets,cache,face if model else None)
            item['cells'].append({'row':row,'column':column,**score})
            if score['status'] not in ('unknown','partial_evidence'):
                item['compared_cells']+=1
                item['unknown_cells']-=1
            if score['status']=='low_overlap':
                item['low_overlap_cells']+=1
        if item['low_overlap_cells']:
            if model:
                item['advice']='Сравнение с соответствующей стороной модели; учитывай назначение и цену. '
            elif regional:
                item['advice']='Низкое совпадение с измеренной областью иконки; это приближение, не проверенная поверхность блока. '
            else:
                item['advice']=('Проверь цвета верхней грани: есть несовпадения с наблюдаемым оттенком. '
                            if face=='top' else 'Низкое совпадение с обеими видимыми боковыми палитрами; точная ориентация не установлена. ')
            item['advice']+='Переставляй или заменяй только функционально совместимые материалы после проверки стоимости и прогрессии.'
    return report
