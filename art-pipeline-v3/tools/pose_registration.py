"""Static candidate geometry registration; body drawings originate in ImageGen.

This offline preparation step moves existing pixels without interpolation. It is
not runtime deformation or a replacement for generating actual body drawings.
"""
from __future__ import annotations

from PIL import Image, ImageChops

SIZE = (1024, 2048)
KEY = (0, 255, 0)
MAX_SHIFT = 64


def _row_offset(y: int, dx: int, start: int, full_from: int,
                full_to: int, end: int) -> int:
    if y <= start or y >= end:
        return 0
    if full_from <= y <= full_to:
        return dx
    progress = ((y - start) / (full_from - start) if y < full_from
                else (end - y) / (end - full_to))
    return round(dx * progress * progress * (3 - 2 * progress))


def register_body(image: Image.Image, dx: int, start_y: int = 500,
                  full_from_y: int = 800, full_to_y: int = 1250,
                  end_y: int = 1700) -> Image.Image:
    """Return an opaque RGB candidate with bounded static row registration.

    Integer row offsets follow smoothstep ramps and equal ``dx`` throughout
    the inclusive full-shift range. Rows at/outside the endpoints stay exact,
    protecting the default head and feet. Vacated pixels use the green key;
    artwork that would leave the canvas raises ValueError. The source is never
    mutated, and no color resampling or interpolation occurs.
    """
    if not isinstance(image, Image.Image) or image.size != SIZE or image.mode != "RGB":
        raise ValueError("image must be an opaque RGB image of size 1024x2048")
    if type(dx) is not int or abs(dx) > MAX_SHIFT:
        raise ValueError(f"dx must be an integer with abs(dx) <= {MAX_SHIFT}")
    profile = (start_y, full_from_y, full_to_y, end_y)
    if (any(type(value) is not int for value in profile)
            or not 0 <= start_y < full_from_y <= full_to_y < end_y <= image.height):
        raise ValueError("profile requires integer rows: 0 <= start < full_from "
                         "<= full_to < end <= height")

    result = image.copy()
    for y in range(start_y + 1, end_y):
        offset = _row_offset(y, dx, *profile)
        if not offset:
            continue
        # Inspect only the edge that would be discarded, with one-row memory.
        edge_box = ((image.width - offset, y, image.width, y + 1) if offset > 0
                    else (0, y, -offset, y + 1))
        edge = image.crop(edge_box)
        if ImageChops.difference(edge, Image.new("RGB", edge.size, KEY)).getbbox():
            raise ValueError(f"registration would clip non-green artwork at row {y}")
        row = image.crop((max(0, -offset), y, min(image.width, image.width - offset), y + 1))
        result.paste(KEY, (0, y, image.width, y + 1))
        result.paste(row, (max(0, offset), y))
    return result
