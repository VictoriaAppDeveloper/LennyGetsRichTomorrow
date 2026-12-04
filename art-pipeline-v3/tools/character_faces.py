#!/usr/bin/env python3
"""Build candidate face cells; never publish them or overwrite existing files.

process CHARACTER STATE RAW DEST; assemble CHARACTER DIR; audit CHARACTER DIR.
DIR contains STATE.webp files. Rectangles are half-open coordinates in a
320px cell. Config comes from the manifest's character_animations.characters.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from PIL import Image, ImageChops, ImageOps

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from process import INKS, normalize
from tools.common import MANIFEST, PIPELINE, PROJECT, reference_path, save_new_image

SIZE = 320
GUTTER = 4
CELLS = {0, 1, 2, *range(4, 12)}
PAPER = (*INKS[1], 255)


def rectangles(value: list) -> list[tuple[int, int, int, int]]:
    """Validate bounded half-open masks with a transparent four-pixel gutter."""
    if not isinstance(value, list) or not value:
        raise ValueError("Expected at least one rectangle")
    result = []
    for rect in value:
        if (not isinstance(rect, (list, tuple)) or len(rect) != 4
                or any(type(part) is not int for part in rect)):
            raise ValueError(f"Invalid rectangle: {rect}")
        x0, y0, x1, y1 = rect
        if not (GUTTER <= x0 < x1 <= SIZE - GUTTER
                and GUTTER <= y0 < y1 <= SIZE - GUTTER):
            raise ValueError(f"Rectangle outside cell inset: {rect}")
        result.append(tuple(rect))
    return result


def mask_for(regions: list) -> Image.Image:
    """Return a binary mask using Pillow's half-open paste rectangles."""
    mask = Image.new("L", (SIZE, SIZE))
    for rect in rectangles(regions):
        mask.paste(255, rect)
    return mask


def build_cell(source: Image.Image, raw: Image.Image, regions: list,
               preserve_source: bool = False, preserve_regions: list | None = None) -> Image.Image:
    """Erase old features with opaque paper, then apply only registered patches."""
    if source.size != (SIZE, SIZE) or raw.size != (SIZE, SIZE):
        raise ValueError("Source crop and normalized patch must be 320x320")
    mask = mask_for(regions)
    cell = Image.new("RGBA", source.size)
    if preserve_source:
        cell.paste(source.convert("RGBA"), (0, 0), mask)
        return cell
    patch = Image.new("RGBA", source.size, PAPER)
    patch.alpha_composite(raw.convert("RGBA"))
    cell.paste(patch, (0, 0), mask)
    if preserve_regions:
        restore = ImageChops.multiply(mask, mask_for(preserve_regions))
        cell.paste(source.convert("RGBA"), (0, 0), restore)
    return cell


def has_visible_ink(image: Image.Image, mask: Image.Image | None = None) -> bool:
    """Require actual opaque black marks rather than paper or hidden RGB pixels."""
    pixels = image.convert("RGBA").getdata()
    if mask is not None:
        pixels = (pixel for pixel, allowed in zip(pixels, mask.getdata()) if allowed)
    return any(pixel[3] == 255 and pixel[:3] == INKS[0]
               for pixel in pixels)


def register_ink(raw: Image.Image, target: list, regions: list) -> Image.Image:
    """Fit visible black ink into a safe target, preserving proportions and teeth."""
    rectangle = rectangles([target])[0]
    x0, y0, x1, y1 = rectangle
    safe = mask_for(regions)
    margin = mask_for([[x0 - 1, y0 - 1, x1 + 1, y1 + 1]])
    if ImageChops.subtract(margin, safe).getbbox():
        raise ValueError("Ink target needs a one-pixel margin inside the feature mask")
    ink = Image.new("L", raw.size)
    ink.putdata([255 if pixel[3] == 255 and pixel[:3] == INKS[0] else 0
                 for pixel in raw.convert("RGBA").getdata()])
    bounds = ink.getbbox()
    if bounds is None:
        raise ValueError("Generated patch has no visible black ink to register")
    # The bounding crop retains paper teeth; nearest sampling keeps flat ink edges.
    fitted = ImageOps.contain(raw.crop(bounds), (x1 - x0, y1 - y0), Image.Resampling.NEAREST)
    if not has_visible_ink(fitted):
        raise ValueError("Registered patch lost all visible black ink during resizing")
    registered = Image.new("RGBA", (SIZE, SIZE))
    registered.paste(fitted, (x0 + (x1 - x0 - fitted.width) // 2,
                              y0 + (y1 - y0 - fitted.height) // 2))
    return registered


def register_parts(raw: Image.Image, parts: list, regions: list) -> Image.Image:
    """Register disjoint generated features independently into their safe masks."""
    if not isinstance(parts, list) or not 1 <= len(parts) <= 16:
        raise ValueError("ink_parts must contain between one and sixteen parts")
    registered = Image.new("RGBA", (SIZE, SIZE))
    for part in parts:
        if not isinstance(part, dict) or "source_box" not in part or "target" not in part:
            raise ValueError("Each ink part requires source_box and target")
        box = part["source_box"]
        if (not isinstance(box, (list, tuple)) or len(box) != 4
                or any(type(value) is not int for value in box)
                or not (0 <= box[0] < box[2] <= raw.width
                        and 0 <= box[1] < box[3] <= raw.height)):
            raise ValueError("Ink part source_box must be inside the raw cell")
        registered.alpha_composite(register_ink(raw.crop(box), part["target"], regions))
    return registered


def load_character(manifest: Path, character: str) -> tuple[dict, Image.Image]:
    """Resolve the declared approved pose and its registered face crop."""
    data = json.loads(manifest.read_text(encoding="utf-8"))
    try:
        config = data["character_animations"]["characters"][character]
        states = config["states"]
        ids = [state["id"] for state in states]
        indexes = [state["cell"] for state in states]
        if (len(states) != len(CELLS) or set(indexes) != CELLS
                or any(type(index) is not int for index in indexes)
                or len(set(ids)) != len(ids)
                or any(not isinstance(name, str) or not name
                       or any(c not in "abcdefghijklmnopqrstuvwxyz0123456789_" for c in name)
                       for name in ids)):
            raise ValueError("States must uniquely cover cells 0,1,2,4..11 with safe IDs")
        for group in ("eyes", "mouth"):
            rectangles(config["regions"][group])
        if config.get("preserve_regions"):
            rectangles(config["preserve_regions"])
        if not all(type(state.get("preserve_source", False)) is bool for state in states):
            raise ValueError("preserve_source must be boolean")
        if any("ink_target" in state and "ink_parts" in state for state in states):
            raise ValueError("ink_target and ink_parts are mutually exclusive")
        if not next(state for state in states if state["cell"] == 0).get("preserve_source"):
            raise ValueError("Cell 0 must preserve the original eyes")
        references = config["references"]
        if not references:
            raise ValueError("An approved pose reference is required")
        pose, accepted = reference_path(data, references[0])
        if not accepted:
            raise ValueError(f"Pose reference is missing or unapproved: {references[0]}")
        center = config["center"]
        if len(center) != 2 or any(type(value) is not int for value in center):
            raise ValueError("Face center must contain two integer coordinates")
    except (KeyError, StopIteration, TypeError) as error:
        raise ValueError(f"Missing or invalid character animation config: {character}") from error
    with Image.open(pose) as original:
        if original.size != (1024, 2048):
            raise ValueError("Pose must be 1024x2048")
        x, y = center
        if not (SIZE // 2 <= x <= original.width - SIZE // 2
                and SIZE // 2 <= y <= original.height - SIZE // 2):
            raise ValueError("Face crop extends outside the pose")
        source = original.convert("RGBA").crop((x - 160, y - 160, x + 160, y + 160))
    return config, source


def regions_for(config: dict, state: dict) -> list:
    """Choose the feature mask from the fixed sheet row layout."""
    return config["regions"]["eyes" if state["cell"] < 4 else "mouth"]


def check_cell(cell: Image.Image, source: Image.Image, config: dict, state: dict) -> None:
    """Reject wrong dimensions, palette, alpha, masks and changed neutral features."""
    if cell.size != (SIZE, SIZE):
        raise ValueError(f"{state['id']}: expected 320x320")
    if not set(cell.getchannel("A").getdata()) <= {0, 255}:
        raise ValueError(f"{state['id']}: nonbinary alpha")
    if any(pixel[3] and pixel[:3] not in INKS for pixel in cell.getdata()):
        raise ValueError(f"{state['id']}: invalid palette")
    mask = mask_for(regions_for(config, state))
    alpha = cell.getchannel("A")
    if ImageChops.multiply(alpha, ImageChops.invert(mask)).getbbox():
        raise ValueError(f"{state['id']}: pixels outside feature mask")
    if not alpha.getbbox():
        raise ValueError(f"{state['id']}: empty cell")
    if state.get("preserve_source"):
        expected = build_cell(source, source, regions_for(config, state), True)
        if ImageChops.difference(cell, expected).convert("RGB").getbbox() or alpha.tobytes() != expected.getchannel("A").tobytes():
            raise ValueError(f"{state['id']}: original feature differs")
        if Image.alpha_composite(source, cell).tobytes() != source.tobytes():
            raise ValueError(f"{state['id']}: poster composition differs from pose")
    else:
        if ImageChops.subtract(mask, alpha).getbbox():
            raise ValueError(f"{state['id']}: paper underlay is incomplete")
        editable = mask
        if config.get("preserve_regions"):
            editable = ImageChops.subtract(mask, mask_for(config["preserve_regions"]))
        if not editable.getbbox():
            raise ValueError(f"{state['id']}: no editable feature region")
        if not has_visible_ink(cell, editable):
            raise ValueError(f"{state['id']}: changed feature has no visible black ink")
        if config.get("preserve_regions"):
            restore = ImageChops.multiply(mask, mask_for(config["preserve_regions"]))
            difference = ImageChops.difference(cell, source)
            if any(ImageChops.multiply(channel, restore).getbbox() for channel in difference.split()):
                raise ValueError(f"{state['id']}: protected pose pixels differ")


def assemble_cells(config: dict, source: Image.Image, folder: Path) -> Image.Image:
    """Require all eleven states, validate each, and leave slot three transparent."""
    sheet = Image.new("RGBA", (SIZE * 4, SIZE * 3))
    for state in config["states"]:
        with Image.open(folder / f"{state['id']}.webp") as original:
            cell = original.convert("RGBA")
        check_cell(cell, source, config, state)
        index = state["cell"]
        sheet.paste(cell, ((index % 4) * SIZE, (index // 4) * SIZE))
    return sheet


def candidate_destination(path: Path) -> None:
    """Keep candidate processing away from published art and approved references."""
    resolved = path.resolve()
    for protected in (PROJECT / "public", PIPELINE / "references"):
        if resolved.is_relative_to(protected.resolve()):
            raise ValueError(f"Candidate output cannot modify protected art: {path}")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", type=Path, default=MANIFEST)
    commands = parser.add_subparsers(dest="command", required=True)
    process = commands.add_parser("process")
    process.add_argument("character")
    process.add_argument("state")
    process.add_argument("raw", type=Path)
    process.add_argument("destination", type=Path)
    for name in ("assemble", "audit"):
        command = commands.add_parser(name)
        command.add_argument("character")
        command.add_argument("folder", type=Path)
    args = parser.parse_args()
    try:
        config, source = load_character(args.manifest, args.character)
        if args.command == "process":
            candidate_destination(args.destination)
            state = next((item for item in config["states"] if item["id"] == args.state), None)
            if state is None:
                raise ValueError(f"Unknown state: {args.state}")
            if "ink_target" in state and "ink_parts" in state:
                raise ValueError("ink_target and ink_parts are mutually exclusive")
            with Image.open(args.raw) as raw:
                if raw.width != raw.height:
                    raise ValueError("Raw patch must be square")
            raw = normalize(args.raw, {"size": [SIZE, SIZE], "background": "alpha"})
            if not state.get("preserve_source") and "ink_target" in state:
                raw = register_ink(raw, state["ink_target"], regions_for(config, state))
            if not state.get("preserve_source") and "ink_parts" in state:
                raw = register_parts(raw, state["ink_parts"], regions_for(config, state))
            if not state.get("preserve_source") and not ImageChops.multiply(
                    raw.getchannel("A"), mask_for(regions_for(config, state))).getbbox():
                raise ValueError("Generated patch has no visible pixels inside feature mask")
            cell = build_cell(source, raw, regions_for(config, state),
                              state.get("preserve_source", False), config.get("preserve_regions"))
            check_cell(cell, source, config, state)
            save_new_image(cell, args.destination)
            print(args.destination)
        else:
            sheet = assemble_cells(config, source, args.folder)
            if args.command == "assemble":
                candidate_destination(args.folder / "face_anim.webp")
                for filename in ("face_anim.webp", "audit.json"):
                    if (args.folder / filename).exists():
                        raise FileExistsError(f"Refusing to overwrite: {args.folder / filename}")
                save_new_image(sheet, args.folder / "face_anim.webp")
            else:
                with Image.open(args.folder / "face_anim.webp") as original:
                    existing = original.convert("RGBA")
                if existing.size != sheet.size or existing.tobytes() != sheet.tobytes():
                    raise ValueError("Sheet differs from validated cells (including empty slot 3)")
            report = {"character": args.character, "valid": True, "states": len(config["states"]),
                      "size": list(sheet.size), "empty_slots": [3], "candidate_only": True}
            if args.command == "assemble":
                with (args.folder / "audit.json").open("x", encoding="utf-8") as output:
                    output.write(json.dumps(report, indent=2) + "\n")
            print(json.dumps(report))
    except (OSError, ValueError) as error:
        parser.exit(1, f"[faces] {error}\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
