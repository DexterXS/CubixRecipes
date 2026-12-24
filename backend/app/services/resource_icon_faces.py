"""Conservative visible-plane sampling of isometric display sprites.

We fit a symmetric projected hexagonal silhouette, not a 3D model. Colors
outside the three visible estimated planes (especially back/bottom) are never
inferred. The bounded sampler returns no face evidence for unsuitable art.
"""
from app.services.resource_visual_similarity import palette_distribution, visual_similarity

VISIBLE_PLANES = ('top', 'view_left', 'view_right')
VISIBLE_REGIONS = ('upper_region', 'lower_region')
REGION_METHOD = 'upper_region_approximation'
_REGION_SCOPE = 'Upper and lower interior icon pixel bands only; not isolated physical faces or side orientation. Back and bottom unobserved.'
_MIN_FIT = .92
_MIN_SAMPLE_PIXELS = 12


def _fit_mask(mask, width, height):
    # Compare horizontal silhouette spans with exact integer bit masks. This is
    # O(rows * candidate heights), not O(area * candidates), bounded to 64 rows.
    def score(top_height):
        intersection = union = 0
        for y, row in enumerate(mask):
            frac = min(1., (y + .5) / top_height, (height - y - .5) / top_height)
            lo = max(0, int(width / 2 * (1 - frac)))
            hi = min(width, int(width / 2 * (1 + frac) + .99999))
            expected = ((1 << max(0, hi - lo)) - 1) << lo
            intersection += (row & expected).bit_count()
            union += (row | expected).bit_count()
        return intersection / union if union else 0.
    heights = range(max(2, int(.12 * height * 2)), int(.34 * height * 2) + 1)
    if not heights:
        return 0., 0.
    return max((score(t * .5), t * .5) for t in heights)


def observe_visible_planes(width, height, rows, summarize_samples):
    """Estimate top and the two screen-facing sides from sampled RGBA pixels.

    A high fit is necessary but does not establish model orientation. Interior
    samples avoid ambiguous edges; require evidence for every visible plane
    and reject weak fits and insufficient samples. Never invent missing faces.
    """
    if min(width, height) < 12:
        return None
    step = max(1, (max(width, height) + 63) // 64)
    if step > 1:
        rows = [b''.join(row[i:i+4] for i in range(0,len(row),step*4)) for row in rows[::step]]
        width, height = (width+step-1)//step, (height+step-1)//step
    if len(rows) != height or any(len(row) != width*4 for row in rows):
        return None
    raw_masks = [sum(1 << x for x in range(width) if row[x * 4 + 3] >= 128) for row in rows]
    visible_rows = [y for y, row in enumerate(raw_masks) if row]
    if not visible_rows:
        return None
    combined = 0
    for row in raw_masks:
        combined |= row
    x0 = (combined & -combined).bit_length() - 1
    x1 = combined.bit_length()
    y0, y1 = visible_rows[0], visible_rows[-1] + 1
    w, h = x1 - x0, y1 - y0
    if min(w,h) < 12 or not .72 <= w/h <= 1.36:
        return None
    masks = [(row >> x0) for row in raw_masks[y0:y1]]
    fit, top_height = _fit_mask(masks, w, h)
    if fit < _MIN_FIT:
        return None
    samples = {face: bytearray() for face in VISIBLE_PLANES}
    margin = max(1., .035 * min(w,h))
    for y, row in enumerate(rows[y0:y1]):
        for x in range(w):
            rgba = row[(x+x0)*4:(x+x0+1)*4]
            if rgba[3] < 128:
                continue
            center_offset = (x + .5) - w / 2
            # Lower edge of the top diamond, sloping to its front corner.
            seam_y = top_height * (2 - abs(center_offset) / (w / 2))
            if y + .5 < seam_y - margin:
                face = 'top'
            elif y + .5 > seam_y + margin and abs(center_offset) >= margin:
                face = 'view_left' if center_offset < 0 else 'view_right'
            else:
                continue
            samples[face].extend(rgba)
    faces = {}
    for face, rgba in samples.items():
        count = len(rgba) // 4
        if count < _MIN_SAMPLE_PIXELS:
            return None
        summary = summarize_samples(count, 1, [bytes(rgba)])
        if not summary:
            return None
        faces[face] = {'palette': summary['palette'], 'other_share': summary['other_share'],
                       'pixel_samples': count}
    top_contrast = max(1 - visual_similarity(faces['top'], faces[side])[0]
                       for side in ('view_left','view_right'))
    # A marginal silhouette fit with no independent palette contrast is too
    # ambiguous. Even a very strong fit is an approximation, never exact 3D.
    if fit < .95 and top_contrast < .22:
        return None
    return {'method': 'isometric_alpha_projection_interior_pixels',
            'confidence': 'approximate_medium' if fit >= .95 and top_contrast >= .22 else 'approximate_low',
            'silhouette_fit': round(fit, 4), 'top_contrast': round(top_contrast, 4),
            'sample_step': step, 'faces': faces,
            'scope': 'Visible 2D icon planes only; screen-left/right do not establish game front/left/right orientation. Back and bottom unobserved.'}


def observe_upper_lower_regions(width, height, rows, summarize_samples):
    """Strongly contrasting upper/lower bands for irregular solid-looking icons.

    This does NOT locate geometric faces. It is only interpreted by recipe
    review for a separately identified block/solar/volumetric output. Erode
    alpha edges and require both sufficient area and substantial hue contrast.
    """
    if min(width,height)<14:
        return None
    step=max(1,(max(width,height)+63)//64)
    if step>1:
        rows=[b''.join(row[i:i+4] for i in range(0,len(row),step*4)) for row in rows[::step]]
        width,height=(width+step-1)//step,(height+step-1)//step
    if len(rows)!=height or any(len(row)!=width*4 for row in rows):
        return None
    masks=[sum(1<<x for x in range(width) if row[x*4+3]>=128) for row in rows]
    ys=[y for y,mask in enumerate(masks) if mask]
    if not ys:
        return None
    combined=0
    for mask in masks:combined|=mask
    x0=(combined&-combined).bit_length()-1
    x1=combined.bit_length()
    y0,y1=ys[0],ys[-1]+1
    w,h=x1-x0,y1-y0
    if min(w,h)<14 or not .70<=w/h<=1.40:
        return None
    if sum(mask.bit_count() for mask in masks)<.38*w*h:
        return None
    samples={name:bytearray() for name in VISIBLE_REGIONS}
    for y in range(y0+1,y1-1):
        relative=(y+.5-y0)/h
        band='upper_region' if relative<=.30 else 'lower_region' if .47<=relative<=.90 else None
        if not band:
            continue
        mask=masks[y]
        interior=mask & (mask<<1) & (mask>>1) & masks[y-1] & masks[y+1]
        # Iterating set bits samples only interior opaque pixels. Avoid the
        # edge, silhouette gaps and ambiguous seam between bands.
        while interior:
            bit=interior&-interior
            x=bit.bit_length()-1
            samples[band].extend(rows[y][x*4:x*4+4])
            interior^=bit
    regions={}
    for name,pixels in samples.items():
        count=len(pixels)//4
        if count<max(18,int((.045 if name=='upper_region' else .05)*w*h)):
            return None
        summary=summarize_samples(count,1,[bytes(pixels)])
        if not summary:
            return None
        regions[name]={'palette':summary['palette'],'other_share':summary['other_share'],'pixel_samples':count}
    upper,_=palette_distribution(regions['upper_region'])
    lower,_=palette_distribution(regions['lower_region'])
    upper_chroma=sum(share for color,share in upper.items() if color not in ('black','white','gray'))
    hue_overlap=sum(min(upper[color],lower[color]) for color in upper.keys()&lower.keys())
    # Strong chromatic dominance and low hue overlap protect monochrome
    # shading, generic backgrounds, tiny decorations and weak evidence.
    if upper_chroma<.45 or max((v for k,v in upper.items() if k not in ('black','white','gray')),default=0)<.22 or hue_overlap>.44:
        return None
    return {'method':REGION_METHOD,'confidence':'approximate_region',
            'hue_overlap':round(hue_overlap,4),'upper_chromatic_share':round(upper_chroma,4),
            'sample_step':step,'faces':regions,'scope':_REGION_SCOPE}


def _pack_palettes(observation,names):
    return [[[[p['color'],p['shade'],p['hex'],round(p['share']*1000)] for p in observation['faces'][face]['palette']],
             round(observation['faces'][face]['other_share']*1000),observation['faces'][face]['pixel_samples']]
            for face in names]


def _unpack_palettes(packed,names):
    if len(packed)!=len(names):
        raise ValueError('invalid bundled face evidence')
    faces={}
    for name,(palette,other,count) in zip(names,packed):
        if not 1<=len(palette)<=6 or not 0<=other<=1000 or not _MIN_SAMPLE_PIXELS<=count<=4096:
            raise ValueError('invalid bundled face palette')
        faces[name]={'palette':[{'color':color,'shade':shade,'hex':rgb,'share':share/1000}
                                for color,shade,rgb,share in palette],
                     'other_share':other/1000,'pixel_samples':count}
    return faces


def pack_face_observation(observation):
    """Compact summaries for the deterministic bundled atlas asset, no pixels."""
    if not observation:
        return None
    if observation.get('method')==REGION_METHOD:
        return [REGION_METHOD,round(observation['hue_overlap']*10000),
                round(observation['upper_chromatic_share']*10000),observation['sample_step'],
                _pack_palettes(observation,VISIBLE_REGIONS)]
    return [observation['confidence'],round(observation['silhouette_fit']*10000),
            round(observation['top_contrast']*10000),observation['sample_step'],
            _pack_palettes(observation,VISIBLE_PLANES)]


def unpack_face_observation(data):
    if data is None:
        return None
    confidence, fit, contrast, step, packed=data
    if confidence==REGION_METHOD:
        if (type(fit) is not int or not 0<=fit<=4400 or type(contrast) is not int
                or not 4500<=contrast<=10000 or type(step) is not int or not 1<=step<=4):
            raise ValueError('invalid bundled region evidence')
        return {'method':REGION_METHOD,'confidence':'approximate_region',
                'hue_overlap':fit/10000,'upper_chromatic_share':contrast/10000,
                'sample_step':step,'faces':_unpack_palettes(packed,VISIBLE_REGIONS),'scope':_REGION_SCOPE}
    if (confidence not in {'approximate_medium','approximate_low'} or type(fit) is not int
            or not 9200<=fit<=10000 or type(contrast) is not int or not 0<=contrast<=10000
            or type(step) is not int or not 1<=step<=4):
        raise ValueError('invalid bundled face evidence')
    return {'method':'isometric_alpha_projection_interior_pixels',
            'confidence':confidence,'silhouette_fit':fit/10000,
            'top_contrast':contrast/10000,'sample_step':step,'faces':_unpack_palettes(packed,VISIBLE_PLANES),
            'scope':'Visible 2D icon planes only; screen-left/right do not establish game front/left/right orientation. Back and bottom unobserved.'}
