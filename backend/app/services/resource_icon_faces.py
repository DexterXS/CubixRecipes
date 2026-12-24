"""Conservative visible-plane sampling of isometric display sprites.

We fit a symmetric projected hexagonal silhouette, not a 3D model. Colors
outside the three visible estimated planes (especially back/bottom) are never
inferred. The bounded sampler returns no face evidence for unsuitable art.
"""
from app.services.resource_visual_similarity import visual_similarity

VISIBLE_PLANES = ('top', 'view_left', 'view_right')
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


def pack_face_observation(observation):
    """Compact summaries for the deterministic bundled atlas asset, no pixels."""
    if not observation:
        return None
    return [observation['confidence'],round(observation['silhouette_fit']*10000),
            round(observation['top_contrast']*10000),observation['sample_step'],
            [[[[p['color'],p['shade'],p['hex'],round(p['share']*1000)] for p in observation['faces'][face]['palette']],
              round(observation['faces'][face]['other_share']*1000),observation['faces'][face]['pixel_samples']]
             for face in VISIBLE_PLANES]]


def unpack_face_observation(data):
    if data is None:
        return None
    confidence, fit, contrast, step, packed = data
    if (confidence not in {'approximate_medium','approximate_low'} or type(fit) is not int
            or not 9200 <= fit <= 10000 or type(contrast) is not int or not 0 <= contrast <= 10000
            or type(step) is not int or not 1 <= step <= 4 or len(packed) != 3):
        raise ValueError('invalid bundled face evidence')
    faces = {}
    for name, (palette, other, count) in zip(VISIBLE_PLANES, packed):
        if not 1 <= len(palette) <= 6 or not 0 <= other <= 1000 or not _MIN_SAMPLE_PIXELS <= count <= 4096:
            raise ValueError('invalid bundled face palette')
        faces[name] = {'palette': [{'color':color,'shade':shade,'hex':rgb,'share':share/1000}
                                  for color,shade,rgb,share in palette],
                       'other_share': other/1000, 'pixel_samples': count}
    return {'method': 'isometric_alpha_projection_interior_pixels',
            'confidence': confidence, 'silhouette_fit': fit/10000,
            'top_contrast': contrast/10000, 'sample_step': step, 'faces': faces,
            'scope': 'Visible 2D icon planes only; screen-left/right do not establish game front/left/right orientation. Back and bottom unobserved.'}
