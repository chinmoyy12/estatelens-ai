from __future__ import annotations

import io
from typing import Any

import numpy as np
from PIL import Image, ImageChops, ImageStat
from scipy import ndimage


def _compute_dhash(img: Image.Image, hash_size: int = 8) -> str:
    gray = img.convert("L").resize((hash_size + 1, hash_size), Image.Resampling.LANCZOS)
    arr = np.asarray(gray, dtype=np.int16)
    diff = arr[:, 1:] > arr[:, :-1]
    bits = "".join("1" if b else "0" for b in diff.flatten())
    return f"{int(bits, 2):016x}"


def _ela_score(img: Image.Image) -> float:
    """Estimate JPEG Error Level Analysis discrepancy (higher means stronger local recompression variance)."""
    rgb = img.convert("RGB")
    buf = io.BytesIO()
    rgb.save(buf, format="JPEG", quality=90)
    buf.seek(0)
    recompressed = Image.open(buf)
    diff = ImageChops.difference(rgb, recompressed)
    extrema = ImageStat.Stat(diff).rms
    return round(float(np.mean(extrema)), 2)


def analyze_property_image(
    image_bytes: bytes,
    filename: str,
    known_hashes: set[str] | None = None,
) -> dict[str, Any]:
    """
    Deterministic Computer Vision image quality & visual condition signal analyzer.
    Distinguishes visually observed pixel signals from physical/structural verification.
    """
    img = Image.open(io.BytesIO(image_bytes))
    width, height = img.size
    megapixels = round((width * height) / 1_000_000.0, 2)
    rgb = img.convert("RGB")
    hsv = rgb.convert("HSV")

    # Resize down to max 512px for fast deterministic feature computation
    work_rgb = rgb.copy()
    work_rgb.thumbnail((512, 512))
    gray_arr = np.asarray(work_rgb.convert("L"), dtype=np.float32)
    hsv_arr = np.asarray(hsv.resize(work_rgb.size), dtype=np.float32)

    # 1. Blur (Laplacian variance)
    lap = ndimage.laplace(gray_arr)
    blur_var = float(np.var(lap))

    # 2. Brightness & contrast
    mean_lum = float(np.mean(gray_arr))
    std_lum = float(np.std(gray_arr))

    # 3. Perceptual dHash & ELA manipulation heuristic
    dhash = _compute_dhash(work_rgb)
    is_duplicate = bool(known_hashes and dhash in known_hashes)
    ela_rms = _ela_score(work_rgb)

    # 4. Visual scene signals (HSV masks)
    h = hsv_arr[:, :, 0]  # 0..255 (179~255 scale in PIL HSV: hue 0..255)
    s = hsv_arr[:, :, 1] / 255.0
    v = hsv_arr[:, :, 2] / 255.0

    # Greenery (hue ~60-165 deg -> 42..118 in 0..255)
    green_mask = (h >= 40) & (h <= 120) & (s >= 0.20) & (v >= 0.15)
    greenery_ratio = float(np.mean(green_mask))

    # Sky / pool blue (hue ~180-240 deg -> 125..175 in 0..255)
    blue_mask = (h >= 125) & (h <= 178) & (s >= 0.18) & (v >= 0.35)
    sky_or_water_ratio = float(np.mean(blue_mask))

    # Warm neutral / interior wall finish (low saturation, high brightness)
    bright_neutral_ratio = float(np.mean((s < 0.22) & (v > 0.65)))
    # Dark/shadowed or distressed patches
    dark_patch_ratio = float(np.mean(v < 0.18))

    # Edge density (structural lines / architectural detail)
    gx = ndimage.sobel(gray_arr, axis=0)
    gy = ndimage.sobel(gray_arr, axis=1)
    edge_mag = np.hypot(gx, gy)
    edge_density = float(np.mean(edge_mag > 45.0))

    # Quality warnings
    quality_warnings: list[str] = []
    if width < 640 or height < 480:
        quality_warnings.append(f"Low resolution ({width}x{height} px); fine surface condition details cannot be reliably assessed.")
    if blur_var < 85.0:
        quality_warnings.append(f"Image appears blurry (Laplacian variance {blur_var:.1f} < 85); sharpness is insufficient for material inspection.")
    if mean_lum < 55.0:
        quality_warnings.append(f"Underexposed / dark photograph (mean luminance {mean_lum:.1f}/255).")
    elif mean_lum > 225.0:
        quality_warnings.append(f"Overexposed photograph (mean luminance {mean_lum:.1f}/255).")
    if std_lum < 22.0:
        quality_warnings.append("Very low contrast / flat tone; possible blank, obstructed, or non-property image.")
    if is_duplicate:
        quality_warnings.append("Duplicate perceptual hash detected relative to previously uploaded image.")
    if ela_rms > 14.0:
        quality_warnings.append(f"Elevated JPEG re-compression variance (ELA RMS {ela_rms:.1f}); inspect for heavy editing or compositing.")

    # Visual cues (explicitly probabilistic / signal-based)
    observed_cues: list[dict[str, Any]] = []
    if greenery_ratio > 0.08:
        observed_cues.append(
            {
                "label": "Exterior Landscaping / Foliage",
                "confidence": round(min(0.92, 0.55 + greenery_ratio), 2),
                "evidence": f"{greenery_ratio * 100:.1f}% natural green pixel coverage",
            }
        )
    if sky_or_water_ratio > 0.12:
        observed_cues.append(
            {
                "label": "Exterior Facade / Sky Exposure (or Water Feature)",
                "confidence": round(min(0.9, 0.5 + sky_or_water_ratio), 2),
                "evidence": f"{sky_or_water_ratio * 100:.1f}% high-value blue sky/water coverage",
            }
        )
    if bright_neutral_ratio > 0.35:
        observed_cues.append(
            {
                "label": "Bright / Well-Lit Wall & Surface Finish",
                "confidence": round(min(0.88, 0.5 + bright_neutral_ratio * 0.6), 2),
                "evidence": f"{bright_neutral_ratio * 100:.1f}% bright low-saturation interior/facade surface",
            }
        )
    if edge_density > 0.22:
        observed_cues.append(
            {
                "label": "High Architectural Trim / Structural Detail",
                "confidence": round(min(0.85, 0.5 + edge_density * 0.8), 2),
                "evidence": f"{edge_density * 100:.1f}% strong edge density",
            }
        )
    if dark_patch_ratio > 0.30 and mean_lum < 95:
        observed_cues.append(
            {
                "label": "Heavy Shadowing / Low Surface Visibility",
                "confidence": 0.72,
                "evidence": f"{dark_patch_ratio * 100:.1f}% shadowed pixels reduce condition visibility",
            }
        )

    # Heuristic visual presentation score (NOT a structural rating)
    quality_score = 100.0
    if blur_var < 85.0:
        quality_score -= 25.0
    if mean_lum < 55.0 or mean_lum > 225.0:
        quality_score -= 20.0
    if width < 640 or height < 480:
        quality_score -= 20.0
    if std_lum < 22.0:
        quality_score -= 15.0
    quality_score = max(10.0, min(100.0, quality_score))

    return {
        "filename": filename,
        "dimensions": {"width": width, "height": height, "megapixels": megapixels},
        "perceptual_dhash": dhash,
        "is_duplicate": is_duplicate,
        "quality_assessment": {
            "overall_quality_score": round(quality_score, 1),
            "sharpness_laplacian_var": round(blur_var, 2),
            "mean_luminance": round(mean_lum, 2),
            "contrast_std": round(std_lum, 2),
            "ela_recompression_rms": ela_rms,
            "usable_for_inspection": len(quality_warnings) == 0,
            "warnings": quality_warnings,
        },
        "visually_observed_signals": {
            "greenery_coverage_pct": round(greenery_ratio * 100, 1),
            "sky_or_water_pct": round(sky_or_water_ratio * 100, 1),
            "bright_surface_pct": round(bright_neutral_ratio * 100, 1),
            "architectural_edge_pct": round(edge_density * 100, 1),
            "shadowed_area_pct": round(dark_patch_ratio * 100, 1),
        },
        "detected_cues": observed_cues,
        "evidence_classification": {
            "visually_observed": [c["label"] for c in observed_cues],
            "model_inferred_condition": (
                "Well-lit, high-clarity visual presentation"
                if quality_score >= 75 and bright_neutral_ratio > 0.25
                else "Inconclusive visual presentation — inspect in person"
            ),
            "professionally_verified": "Not verified — physical inspection by a licensed structural engineer is required.",
        },
        "limitations": [
            "Pixel-based CV signal analysis evaluates surface brightness, blur, geometry, and color composition only.",
            "Photographs cannot prove structural safety, foundation integrity, hidden dampness, plumbing, or electrical code compliance.",
        ],
    }


def analyze_floorplan_image(
    image_bytes: bytes,
    filename: str,
    known_total_area_sqft: float | None = None,
) -> dict[str, Any]:
    """
    Experimental floor-plan connected-component room segmentation.
    Estimates relative room proportions and adjacency; refuses to invent absolute dimensions unless scale is provided.
    """
    img = Image.open(io.BytesIO(image_bytes)).convert("L")
    img.thumbnail((640, 640))
    arr = np.asarray(img, dtype=np.float32)
    h, w = arr.shape

    # White interior space vs dark architectural walls using midpoint contrast threshold
    lo_val, hi_val = float(np.min(arr)), float(np.max(arr))
    wall_thresh = min(210.0, max(80.0, (lo_val + hi_val) * 0.5))
    interior = arr > wall_thresh
    # Remove outer border connected to edge (exterior background)
    labeled, num_features = ndimage.label(interior)
    border_labels = set(np.unique(labeled[0, :])) | set(np.unique(labeled[-1, :])) | set(np.unique(labeled[:, 0])) | set(np.unique(labeled[:, -1]))

    min_room_pixels = int(h * w * 0.015)
    max_room_pixels = int(h * w * 0.65)
    rooms: list[dict[str, Any]] = []
    total_room_px = 0

    slices = ndimage.find_objects(labeled)
    for label_id in range(1, num_features + 1):
        if label_id in border_labels:
            continue
        sl = slices[label_id - 1]
        if sl is None:
            continue
        mask = labeled[sl] == label_id
        px = int(np.sum(mask))
        if px < min_room_pixels or px > max_room_pixels:
            continue
        total_room_px += px
        y1, y2 = sl[0].start, sl[0].stop
        x1, x2 = sl[1].start, sl[1].stop
        aspect = round((x2 - x1) / max(1, y2 - y1), 2)
        rooms.append(
            {
                "room_id": f"R{len(rooms) + 1}",
                "pixel_area": px,
                "bbox_norm": {
                    "x": round(x1 / w, 3),
                    "y": round(y1 / h, 3),
                    "w": round((x2 - x1) / w, 3),
                    "h": round((y2 - y1) / h, 3),
                },
                "aspect_ratio": aspect,
                "_cx": (x1 + x2) / (2.0 * w),
                "_cy": (y1 + y2) / (2.0 * h),
            }
        )

    rooms.sort(key=lambda r: r["pixel_area"], reverse=True)
    rooms = rooms[:12]

    # Classify heuristic room role by relative size rank & aspect
    for idx, r in enumerate(rooms):
        share = r["pixel_area"] / max(1, total_room_px)
        r["area_share_pct"] = round(share * 100.0, 1)
        r["estimated_sqft"] = (
            round(known_total_area_sqft * share, 1) if known_total_area_sqft and known_total_area_sqft > 0 else None
        )
        if idx == 0 and share > 0.22:
            r["suggested_label"] = "Primary Living / Great Room"
        elif share < 0.09:
            r["suggested_label"] = "Bath / Utility / Corridor"
        elif r["aspect_ratio"] > 2.2 or r["aspect_ratio"] < 0.45:
            r["suggested_label"] = "Hallway / Gallery / Kitchen"
        else:
            r["suggested_label"] = "Bedroom / Study"

    # Adjacency graph via close normalized bounding boxes
    adjacencies: list[dict[str, str]] = []
    for i in range(len(rooms)):
        for j in range(i + 1, len(rooms)):
            dist = float(np.hypot(rooms[i]["_cx"] - rooms[j]["_cx"], rooms[i]["_cy"] - rooms[j]["_cy"]))
            if dist < 0.38:
                adjacencies.append({"from": rooms[i]["room_id"], "to": rooms[j]["room_id"]})

    for r in rooms:
        r.pop("_cx", None)
        r.pop("_cy", None)

    return {
        "filename": filename,
        "status": "experimental_segmentation_complete" if rooms else "no_enclosed_rooms_detected",
        "detected_room_count": len(rooms),
        "scale_provided": bool(known_total_area_sqft and known_total_area_sqft > 0),
        "known_total_area_sqft": known_total_area_sqft,
        "rooms": rooms,
        "adjacencies": adjacencies,
        "limitations": [
            "Experimental morphological segmentation detects high-contrast enclosed white regions separated by dark wall lines.",
            "Absolute square-foot estimates are shown ONLY when total scale is explicitly provided; otherwise only relative area shares are reported.",
            "Not a substitute for CAD/architectural blueprints or legal area certification.",
        ],
    }
