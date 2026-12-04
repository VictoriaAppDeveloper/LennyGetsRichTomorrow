"""Normalize generated scene cells and save audited candidate-only overlays."""
from __future__ import annotations

import hashlib
from collections import deque
from collections.abc import Iterable, Iterator
from pathlib import Path

from PIL import Image, ImageChops

from tools.character_faces import candidate_destination
from tools.common import save_new_image

INK, PAPER, PINK = (12, 12, 12), (244, 243, 238), (255, 79, 184)
PALETTE = (INK, PAPER, PINK)
PAD, MAX_PIXELS = 4, 16_777_216
MAX_LAUNDRY_PIXELS = 1_000_000


def _size(size: tuple[int, int]) -> None:
    if (len(size) != 2 or any(type(v) is not int or v <= PAD * 2 for v in size)
            or size[0] * size[1] > MAX_PIXELS):
        raise ValueError("Invalid or oversized cell size")


def normalize_cell(raw: Path, size: tuple[int, int]) -> Image.Image:
    """Resize the entire canvas with nearest sampling and quantize opaque pixels."""
    _size(size)
    with Image.open(raw) as opened:
        if opened.width * opened.height > MAX_PIXELS:
            raise ValueError("Raw cell exceeds pixel limit")
        if abs((opened.width / opened.height) / (size[0] / size[1]) - 1) > .025:
            raise ValueError("Raw aspect ratio differs by >2.5%")
        image = opened.convert("RGBA").resize(size, Image.Resampling.NEAREST)
    palette = Image.new("P", (1, 1))
    palette.putpalette([v for color in PALETTE for v in color] + list(INK) * 253)
    result = image.convert("RGB").quantize(palette=palette, dither=Image.Dither.NONE).convert("RGBA")
    alpha = image.getchannel("A").point(lambda v: 255 if v >= 128 else 0)
    result.putalpha(alpha)
    result.paste((0, 0, 0, 0), mask=ImageChops.invert(alpha))
    return result


def _mask(mask: Image.Image, size: tuple[int, int], name: str) -> None:
    if mask.mode != "L" or mask.size != size:
        raise ValueError(f"{name} must be a cell-sized L mask")
    if any(v not in (0, 255) for v in mask.getdata()):
        raise ValueError(f"{name} must be binary")
    box = mask.getbbox()
    if box is None or min(box[:2]) < PAD or box[2] > size[0] - PAD or box[3] > size[1] - PAD:
        raise ValueError(f"{name} must be nonempty inside {PAD}px padding")


def _color_mask(image: Image.Image, color: tuple[int, int, int]) -> Image.Image:
    difference = ImageChops.difference(image.convert("RGB"), Image.new("RGB", image.size, color))
    red, green, blue = difference.split()
    return ImageChops.lighter(ImageChops.lighter(red, green), blue).point(lambda v: 0 if v else 255)


def _neighbors(index: int, size: tuple[int, int], diagonal: bool = False) -> Iterator[int]:
    x, y = index % size[0], index // size[0]
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            if (dx or dy) and (diagonal or not (dx and dy)):
                if 0 <= x + dx < size[0] and 0 <= y + dy < size[1]:
                    yield (y + dy) * size[0] + x + dx


def _flood(mask: bytes, seeds: Iterable[int], size: tuple[int, int], diagonal: bool = False) -> bytearray:
    visited = bytearray(len(mask))
    pending: deque[int] = deque()
    for index in seeds:
        if mask[index] and not visited[index]:
            visited[index] = 255
            pending.append(index)
    while pending:
        for index in _neighbors(pending.popleft(), size, diagonal):
            if mask[index] and not visited[index]:
                visited[index] = 255
                pending.append(index)
    return visited


def _clean_cloth(generated: Image.Image, allowed: Image.Image) -> Image.Image:
    """Fill enclosed voids and remove ink detached from the exterior cloth contour."""
    alpha = ImageChops.multiply(generated.getchannel("A"), allowed)
    exterior = _flood(ImageChops.invert(alpha).tobytes(), (0,), generated.size)
    ink = ImageChops.multiply(_color_mask(generated, INK), alpha).tobytes()
    seeds = (i for i, value in enumerate(ink) if value and any(
        exterior[n] for n in _neighbors(i, generated.size)))
    contour = _flood(ink, seeds, generated.size, diagonal=True)
    # Only existing silhouette interiors change; exterior transparency stays exact.
    interior = ImageChops.multiply(Image.frombytes("L", generated.size,
                                  bytes(255 - v for v in exterior)), allowed)
    result = Image.new("RGBA", generated.size)
    result.paste((*PINK, 255), mask=interior)
    result.paste((*INK, 255), mask=Image.frombytes("L", generated.size, bytes(contour)))
    return result


def _report(image: Image.Image, footprint: Image.Image) -> dict:
    alpha = image.getchannel("A")
    colors = set(image.getdata())
    counts = {name: sum(ImageChops.multiply(_color_mask(image, color), alpha).histogram()[255:])
              for name, color in zip(("ink", "paper", "pink"), PALETTE)}
    box = alpha.getbbox()
    padding = (min(box[0], box[1], image.width - box[2], image.height - box[3]) if box else 0)
    palette_ok = all(pixel[:3] in PALETTE if pixel[3] else pixel[:3] == (0, 0, 0) for pixel in colors)
    alpha_ok = all(pixel[3] in (0, 255) for pixel in colors)
    errors = []
    if not palette_ok:
        errors.append("Invalid palette or transparent RGB")
    if not alpha_ok:
        errors.append("Alpha must be binary")
    if padding < PAD:
        errors.append("Missing transparent 4px edge")
    if ImageChops.subtract(alpha, footprint).getbbox():
        errors.append("Opaque pixels outside allowed footprint")
    return {"size": list(image.size), "palette": palette_ok, "alpha": alpha_ok,
            "padding": padding, "pixelcounts": counts, "valid": not errors, "errors": errors}


def _destination(destination: Path) -> None:
    candidate_destination(destination)
    if destination.exists():
        raise FileExistsError(f"Refusing to overwrite: {destination}")


def _save(image: Image.Image, destination: Path, report: dict) -> dict:
    if not report["valid"]:
        raise ValueError("; ".join(report["errors"]))
    save_new_image(image, destination)
    report["sha256"] = hashlib.sha256(destination.read_bytes()).hexdigest()
    return report


def process_phone(raw: Path, dest: Path, size: tuple[int, int], screen_mask: Image.Image,
                  offset: tuple[int, int] = (0, 0),
                  target_box: tuple[int, int, int, int] | None = None) -> dict:
    """Keep only generated ink intersecting the accepted screen, excluding its phone."""
    _destination(dest)
    _size(size)
    _mask(screen_mask, size, "screen_mask")
    if (len(offset) != 2 or any(type(v) is not int or abs(v) > 64 for v in offset)):
        raise ValueError("Phone placement requires two integer offsets within 64px")
    generated = normalize_cell(raw, size)
    alpha = ImageChops.multiply(_color_mask(generated, INK), generated.getchannel("A"))
    input_ink = alpha.histogram()[255]
    input_box = alpha.getbbox()
    if target_box is not None:
        if (offset != (0, 0) or len(target_box) != 4
                or any(type(v) is not int for v in target_box)
                or target_box[0] < PAD or target_box[1] < PAD
                or target_box[2] > size[0] - PAD or target_box[3] > size[1] - PAD
                or target_box[2] <= target_box[0] or target_box[3] <= target_box[1]):
            raise ValueError("Invalid notification registration box")
        if not input_box:
            raise ValueError("No generated black ink to register")
        width, height = target_box[2] - target_box[0], target_box[3] - target_box[1]
        ratios = (width / (input_box[2] - input_box[0]), height / (input_box[3] - input_box[1]))
        if any(not .8 <= ratio <= 1.2 for ratio in ratios):
            raise ValueError("Notification registration scale exceeds 20%")
        stamp = alpha.crop(input_box).resize((width, height), Image.Resampling.NEAREST)
        alpha = Image.new("L", size)
        alpha.paste(stamp, target_box[:2])
    if offset != (0, 0):
        box = alpha.getbbox()
        dx, dy = offset
        if box and (box[0] + dx < PAD or box[1] + dy < PAD
                    or box[2] + dx > size[0] - PAD or box[3] + dy > size[1] - PAD):
            raise ValueError("Phone placement would clip ink or lose transparent padding")
        placed = Image.new("L", size)
        placed.paste(alpha, offset)
        alpha = placed
    registered_ink = alpha.histogram()[255]
    alpha = ImageChops.multiply(alpha, screen_mask)
    result = Image.new("RGBA", size)
    result.paste((*INK, 255), mask=alpha)
    report = _report(result, screen_mask)
    report.update(placement=list(offset), registration_box=list(target_box) if target_box else None,
                  input_ink_box=list(input_box) if input_box else None,
                  input_ink_pixels=input_ink, registered_ink_pixels=registered_ink)
    if not report["pixelcounts"]["ink"]:
        report["errors"].append("No generated black ink inside screen")
    report["valid"] = not report["errors"]
    return _save(result, dest, report)


def process_laundry(raw: Path, dest: Path, size: tuple[int, int], source: Image.Image,
                    allowed_mask: Image.Image, clean_mask: Image.Image,
                    fixed_mask: Image.Image) -> dict:
    """Erase old cloth with paper, copy generated cloth and restore original fixed pixels."""
    _destination(dest)
    _size(size)
    if size[0] * size[1] > MAX_LAUNDRY_PIXELS:
        raise ValueError("Laundry cleanup exceeds 1M pixel limit")
    if source.mode != "RGB" or source.size != size:
        raise ValueError("source must be a cell-sized RGB crop")
    for name, mask in (("allowed_mask", allowed_mask), ("clean_mask", clean_mask), ("fixed_mask", fixed_mask)):
        _mask(mask, size, name)
    generated = normalize_cell(raw, size)
    generated_alpha = ImageChops.multiply(generated.getchannel("A"), allowed_mask)
    movable_pink = ImageChops.multiply(_color_mask(generated, PINK), generated_alpha)
    movable_pink = ImageChops.subtract(movable_pink, fixed_mask)
    if not movable_pink.getbbox():
        raise ValueError("No generated pink cloth outside fixed mask")
    generated = _clean_cloth(generated, allowed_mask)
    generated_alpha = generated.getchannel("A")
    result = Image.new("RGBA", size)
    result.paste((*PAPER, 255), mask=clean_mask)
    result.paste(generated, mask=generated_alpha)
    result.paste(source.convert("RGBA"), mask=fixed_mask)
    footprint = ImageChops.lighter(ImageChops.lighter(allowed_mask, clean_mask), fixed_mask)
    report = _report(result, footprint)
    fixed_difference = ImageChops.difference(result, source.convert("RGBA"))
    fixed_exact = all(not ImageChops.multiply(channel, fixed_mask).getbbox()
                      for channel in fixed_difference.split())
    covered = not ImageChops.subtract(clean_mask, result.getchannel("A")).getbbox()
    if not fixed_exact:
        report["errors"].append("Fixed source pixels changed")
    if not covered:
        report["errors"].append("Original cloth footprint is not covered")
    report.update(fixed_exact=fixed_exact, clean_covered=covered,
                  generated_pink_pixels=movable_pink.histogram()[255], valid=not report["errors"])
    return _save(result, dest, report)
