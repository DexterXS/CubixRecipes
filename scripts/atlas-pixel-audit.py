#!/usr/bin/env python3
"""Independent pixel-level audit for the checked-in itempanel atlas fixture.

This intentionally uses Pillow rather than browser APIs. It validates source
rectangles and alpha bounds, and produces a small diagnostic PNG. It does not
replace a browser/CSS test because it cannot exercise layout, transforms, or
device-pixel-ratio rasterization.
"""

from __future__ import annotations

import json
from collections import Counter
from pathlib import Path

from PIL import Image, ImageDraw


ROOT = Path(__file__).resolve().parents[1]
MANIFEST_PATH = ROOT / "frontend" / "public" / "itempanel-atlas.json"
PNG_PATH = ROOT / "frontend" / "public" / "itempanel-atlas.png"
OUTPUT_DIR = ROOT / "artifacts" / "atlas-pixel-audit"


def alpha_bounds(image: Image.Image, threshold: int = 1) -> dict[str, int] | None:
    alpha = image.getchannel("A")
    mask = alpha.point(lambda value: 255 if value > threshold else 0)
    box = mask.getbbox()
    if box is None:
        return None
    left, top, right, bottom = box
    return {"left": left, "top": top, "right": right, "bottom": bottom, "width": right - left, "height": bottom - top}


def audit_synthetic() -> dict[str, object]:
    atlas = Image.new("RGBA", (128, 64), (0, 0, 0, 0))
    draw = ImageDraw.Draw(atlas)
    colors = [(239, 68, 68, 255), (34, 197, 94, 255), (59, 130, 246, 255), (234, 179, 8, 255)]
    for index, color in enumerate(colors):
        x = (index % 4) * 32
        draw.rectangle((x + 5, 3, x + 26, 28), fill=color)
    samples: list[dict[str, object]] = []
    leakage = False
    for index, color in enumerate(colors):
        x = (index % 4) * 32
        crop = atlas.crop((x, 0, x + 32, 32))
        opaque_colors = Counter(
            crop.getpixel((x, y))
            for y in range(crop.height)
            for x in range(crop.width)
            if crop.getpixel((x, y))[3] > 1
        )
        expected = opaque_colors.most_common(1)[0][0] if opaque_colors else None
        if expected != color:
            leakage = True
        samples.append({"index": index, "sourceX": x, "sourceY": 0, "opaqueColors": len(opaque_colors), "dominantColor": expected})
    return {"atlasWidth": atlas.width, "atlasHeight": atlas.height, "neighborLeakage": leakage, "samples": samples}


def main() -> None:
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    atlas = Image.open(PNG_PATH).convert("RGBA")
    expected_width = int(manifest.get("atlas_width") or manifest["columns"] * manifest["tile_size"])
    expected_height = int(manifest.get("atlas_height") or manifest["rows"] * manifest["tile_size"])
    entries = list(manifest.get("entries", {}).items())
    failures: list[str] = []
    if atlas.size != (expected_width, expected_height):
        failures.append(f"natural size {atlas.size} != manifest {(expected_width, expected_height)}")

    results: list[dict[str, object]] = []
    for raw, entry in entries:
        x, y, width, height = (int(entry[key]) for key in ("x", "y", "w", "h"))
        if x < 0 or y < 0 or x + width > atlas.width or y + height > atlas.height:
            failures.append(f"out-of-bounds source rect for {raw}: {(x, y, width, height)}")
        if x % int(manifest["tile_size"]) or y % int(manifest["tile_size"]):
            failures.append(f"non-cell-aligned source origin for {raw}: {(x, y)}")

    sample_indexes = sorted(set([0, len(entries) // 2, max(0, len(entries) - 1)]))
    for index in sample_indexes:
        raw, entry = entries[index]
        x, y, width, height = (int(entry[key]) for key in ("x", "y", "w", "h"))
        crop = atlas.crop((x, y, x + width, y + height))
        bounds = alpha_bounds(crop)
        visible_center = None
        center_error = None
        if bounds:
            visible_center = {"x": (bounds["left"] + bounds["right"]) / 2, "y": (bounds["top"] + bounds["bottom"]) / 2}
            center_error = {"x": visible_center["x"] - width / 2, "y": visible_center["y"] - height / 2}
        results.append({"raw": raw, "sourceRect": {"x": x, "y": y, "w": width, "h": height}, "alphaBounds": bounds, "visibleCenter": visible_center, "visibleCenterError": center_error})

    synthetic = audit_synthetic()
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    diagnostic = Image.new("RGBA", (len(results) * 128, 170), (15, 23, 42, 255))
    draw = ImageDraw.Draw(diagnostic)
    for index, result in enumerate(results):
        rect = result["sourceRect"]
        crop = atlas.crop((rect["x"], rect["y"], rect["x"] + rect["w"], rect["y"] + rect["h"]))
        enlarged = crop.resize((128, 128), Image.Resampling.NEAREST)
        left = index * 128
        diagnostic.alpha_composite(enlarged, (left, 24))
        draw.rectangle((left, 24, left + 127, 151), outline=(34, 211, 238, 255), width=1)
        draw.line((left + 64, 24, left + 64, 151), fill=(34, 211, 238, 220), width=1)
        draw.line((left, 88, left + 127, 88), fill=(34, 211, 238, 220), width=1)
        draw.text((left + 4, 4), str(index), fill=(226, 232, 240, 255))
    diagnostic_path = OUTPUT_DIR / "atlas-diagnostic.png"
    diagnostic.save(diagnostic_path)
    summary = {
        "manifest": str(MANIFEST_PATH),
        "png": str(PNG_PATH),
        "naturalSize": {"width": atlas.width, "height": atlas.height},
        "manifestSize": {"width": expected_width, "height": expected_height},
        "columns": manifest.get("columns"),
        "rows": manifest.get("rows"),
        "tileSize": manifest.get("tile_size"),
        "entryCount": len(entries),
        "checkedRectangles": len(entries),
        "failures": failures,
        "samples": results,
        "synthetic": synthetic,
        "diagnosticImage": str(diagnostic_path),
    }
    (OUTPUT_DIR / "summary.json").write_text(json.dumps(summary, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(json.dumps(summary, indent=2, ensure_ascii=False))
    raise SystemExit(1 if failures or synthetic["neighborLeakage"] else 0)


if __name__ == "__main__":
    main()
