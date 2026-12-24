from types import SimpleNamespace
import pytest

from app.services.resource_icon_semantics import summarize_pixels
from app.services.resource_icon_faces import pack_face_observation, unpack_face_observation
from app.services.recipe_face_color_review import face_color_guidance, review_face_colors


def isometric_fixture():
    # Projected cube fixture with demonstrably separate purple top, yellow/
    # brown sides. This is synthetic art, not a reconstruction of an item.
    w=h=32; depth=7
    rows=[]
    for y in range(h):
        row=bytearray()
        for x in range(w):
            frac=min(1.,(y+.5)/depth,(h-y-.5)/depth)
            if abs(x+.5-w/2)>w/2*frac:
                row.extend((255,0,255,0))
                continue
            seam=depth*(2-abs(x+.5-w/2)/(w/2))
            rgb=(195,52,235) if y+.5<seam else (218,168,45) if x<w/2 else (95,60,21)
            row.extend((*rgb,255))
        rows.append(bytes(row))
    return summarize_pixels(w,h,rows)


def swatch(rgb):
    return summarize_pixels(4,4,[bytes((*rgb,255))*4]*4)


def fixture_catalog():
    appearance=isometric_fixture()
    # Legacy ZIP name binding is not exact identity, even same registry/meta.
    appearance.update(source='nei_icon_fallback',icon_binding='legacy_display_fallback',
                      display_registry='test:panel',display_meta=0)
    entries = {
        '<test:panel>': (appearance, 1815),
        '<test:purple>': (swatch((195,52,235)), 6201),
        '<test:cyan>': (swatch((35,220,225)), 6202),
        '<test:gold>': (swatch((218,168,45)), 6203),
        '<test:unknown>': (None, 6204),
        '<test:wrongmeta>': ({**swatch((195,52,235)),'source':'nei_icon_fallback',
                             'display_registry':'test:wrongmeta','display_meta':1},6205),
    }
    class Catalogue:
        enrichment={'status':'complete'}
        appearances={raw:a for raw,(a,_) in entries.items() if a}
        def _find(self,raw):
            if raw not in entries:raise KeyError(raw)
            _,legacy=entries[raw]
            return raw,(SimpleNamespace(has_nbt=False,nbt_raw=None,legacy_id=legacy),
                        {'raw':raw,'registry':raw[1:-1],'meta':0})
    return Catalogue()


def test_pixel_segmentation_and_packed_roundtrip_never_hidden_faces():
    icon=isometric_fixture()
    planes=icon['visible_planes']
    assert planes['confidence']=='approximate_medium'
    assert planes['silhouette_fit']>=.95
    assert set(planes['faces'])=={'top','view_left','view_right'}
    assert planes['faces']['top']['palette'][0]['color'] in ('purple','pink')
    assert planes['faces']['view_left']['palette'][0]['color']=='yellow'
    assert planes['faces']['view_right']['palette'][0]['color']=='brown'
    assert unpack_face_observation(pack_face_observation(planes))==planes
    # Solid rectangle and low-res art lack reliable projected boundaries.
    assert 'visible_planes' not in summarize_pixels(24,24,[bytes((222,50,210,255))*24]*24)
    assert 'visible_planes' not in swatch((222,50,210))


def test_legacy_same_meta_face_guidance_is_approximate_and_scope_safe():
    catalog=fixture_catalog()
    result=face_color_guidance(catalog,'<test:panel>',{'form':'solar_panel'},'solar')
    assert result['status']=='observed_approximate'
    assert result['usable_for_review']
    assert result['binding']=='same_meta_display_fallback'
    assert result['confidence']=='approximate_medium'
    assert 'display_color:purple' in result['visible_palettes']['top']['search_tags']
    assert result['unobserved']==['back','bottom']
    assert 'game front/left/right' in result['orientation']
    assert 'physical' in result['scope']
    unknown=face_color_guidance(catalog,'<test:unknown>',{'form':'machine'},'machine')
    assert unknown['status']=='unknown'
    assert not unknown['usable_for_review']
    assert unknown['reason']=='no_exact_or_same_meta_display_evidence'
    assert not unknown['visible_palettes']
    # Unrelated item meta fallback cannot be used even if color happens to match.
    wrong=face_color_guidance(catalog,'<test:wrongmeta>',{'form':'machine'},'machine')
    assert not wrong['usable_for_review']
    assert wrong['reason']=='no_exact_or_same_meta_display_evidence'


def test_top_purple_improves_vs_cyan_and_side_scope_stays_unmapped():
    catalog=fixture_catalog()
    grid=[['<test:gold>']*3 for _ in range(18)]
    for r in range(12,15):grid[r]=['<test:cyan>']*3
    spec=SimpleNamespace(recipe_type='hypercube',output_raw='<test:panel>',matrix=grid)
    old=review_face_colors(catalog,spec,{'form':'solar_panel'},'solar')
    assert old['face_reviews']['top']['low_overlap_cells']==9
    assert old['face_reviews']['top']['status']=='approximate_top_comparison'
    assert old['face_reviews']['front']['status']=='orientation_unmapped_side_comparison'
    assert old['face_reviews']['front']['basis']=='either_screen_visible_side'
    assert old['face_reviews']['back']['status']=='unobserved'
    assert old['face_reviews']['bottom']['compared_cells']==0
    for r in range(12,15):grid[r]=['<test:purple>']*3
    revised=review_face_colors(catalog,spec,{'form':'solar_panel'},'solar')
    assert revised['face_reviews']['top']['low_overlap_cells']==0
    assert revised['face_reviews']['top']['cells'][0]['overlap']['max']>old['face_reviews']['top']['cells'][0]['overlap']['max']
    assert revised['face_reviews']['top']['cells'][0]['status']=='matching'
    # Unknown or unbound alternatives must not be assigned zero and no mismatch
    # is asserted until every available option was actually compared.
    grid[12][0]='<test:cyan> | <test:unknown>'
    grid[12][1]='<test:wrongmeta>'
    grid[12][2]='<test:cyan> | <test:purple>'
    mixed=review_face_colors(catalog,spec,{'form':'solar_panel'},'solar')
    cells=mixed['face_reviews']['top']['cells']
    assert cells[0]['status']=='partial_evidence' and cells[0]['unknown_alternatives']==1
    assert cells[1]['status']=='unknown' and cells[1]['overlap'] is None
    assert cells[2]['status']=='mixed_alternatives'
    assert mixed['face_reviews']['top']['low_overlap_cells']==0
