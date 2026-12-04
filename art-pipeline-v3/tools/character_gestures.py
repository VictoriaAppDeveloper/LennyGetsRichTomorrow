#!/usr/bin/env python3
"""Process and audit arm-only gesture candidates against their approved pose A.

Manifest config: character_gestures.characters.HERO contains references,
source_sha256, edit_polygons and head_polygon. Polygon edges are included.
This tool copies generated artwork only inside editable polygons, never draws
anatomy, publishes candidates, or modifies source references.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path

from PIL import Image, ImageChops

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from process import normalize
from tools.character_faces import candidate_destination
from tools.character_poses import ASPECT_TOLERANCE, CONTRACT, SIZE, pixel_changes, protection_mask
from tools.common import MANIFEST, reference_path, save_new_image
from validate import validate_image

MAX_POLYGONS = 16
MAX_VERTICES = 64


def gesture_masks(config: dict) -> tuple[Image.Image, Image.Image]:
    """Validate bounded arm regions and remove the exact head lock from their union."""
    polygons = config.get("edit_polygons")
    if not isinstance(polygons, list) or not 1 <= len(polygons) <= MAX_POLYGONS:
        raise ValueError("edit_polygons requires between one and sixteen polygons")
    head = config.get("head_polygon")
    if not isinstance(head, list) or len(head) > MAX_VERTICES:
        raise ValueError("head_polygon requires three to sixty-four canvas vertices")
    protected = protection_mask({"head_polygon": head})
    editable = Image.new("L", SIZE)
    for polygon in polygons:
        if not isinstance(polygon, list) or len(polygon) > MAX_VERTICES:
            raise ValueError("edit_polygons requires three to sixty-four canvas vertices each")
        try:
            part = protection_mask({"head_polygon": polygon})
        except ValueError as error:
            raise ValueError(f"Invalid edit_polygons: {error}") from error
        editable = ImageChops.lighter(editable, part)
    editable = ImageChops.subtract(editable, protected)
    if not editable.getbbox():
        raise ValueError("edit_polygons has no editable pixels outside head_polygon")
    return editable, protected


def load_character(manifest: Path, character: str) -> tuple[dict, Image.Image]:
    """Load only the character's own approved, hash-pinned pose A reference."""
    data = json.loads(manifest.read_text(encoding="utf-8"))
    try:
        config = dict(data["character_gestures"]["characters"][character])
        if config["references"] != [f"{character}_pose"]:
            raise ValueError("Gesture requires only its own approved pose reference")
        digest = config["source_sha256"]
        if (not isinstance(digest, str) or len(digest) != 64
                or any(char not in "0123456789abcdef" for char in digest)):
            raise ValueError("source_sha256 must be a lowercase SHA-256 digest")
        gesture_masks(config)
        path, approved = reference_path(data, config["references"][0])
    except (KeyError, TypeError, StopIteration) as error:
        raise ValueError(f"Missing or invalid gesture config: {character}") from error
    if not approved:
        raise ValueError("Original pose is missing or unapproved")
    if hashlib.sha256(path.read_bytes()).hexdigest() != digest:
        raise ValueError("Original pose source_sha256 differs from pinned source")
    errors = validate_image(path, CONTRACT)
    if errors:
        raise ValueError(f"Original pose invalid: {errors}")
    config["_source_sha256"] = digest
    with Image.open(path) as original:
        source = original.convert("RGB")
    return config, source


def build_gesture(source: Image.Image, generated: Image.Image, config: dict) -> Image.Image:
    """Copy the generated arms at their existing canvas coordinates over pose A."""
    if source.size != SIZE or generated.size != SIZE:
        raise ValueError("Both poses must be 1024x2048")
    editable, _ = gesture_masks(config)
    result = source.copy()
    result.paste(generated.convert(source.mode), (0, 0), editable)
    return result


def audit_gesture(config: dict, source: Image.Image, candidate: Path) -> dict:
    """Report contract, exact head/body preservation, changed arms and file hashes."""
    if source.size != SIZE:
        raise ValueError("Source pose must be 1024x2048")
    editable, protected = gesture_masks(config)
    errors = validate_image(candidate, CONTRACT)
    contract_valid = not errors
    with Image.open(candidate) as original:
        pose = original.convert("RGBA")
    head_exact, _ = pixel_changes(source.convert("RGBA"), pose, protected)
    outside_exact, changed = pixel_changes(source.convert("RGBA"), pose,
                                          ImageChops.invert(editable))
    if not head_exact:
        errors.append("protected head differs from original")
    if not outside_exact:
        errors.append("pixels outside editable arm mask differ from original")
    if not changed:
        errors.append("no changed arm pixels")
    return {"valid": not errors, "errors": errors, "head_exact": head_exact,
            "body_exact": outside_exact, "changed_arm_pixels": changed,
            "head_polygon": config["head_polygon"], "edit_polygons": config["edit_polygons"],
            "size": list(pose.size), "palette": "valid" if contract_valid else "invalid",
            "source_sha256": config["_source_sha256"],
            "candidate_sha256": hashlib.sha256(candidate.read_bytes()).hexdigest(),
            "candidate_only": True, "visual_review_required": True}


def process_gesture(config: dict, source: Image.Image, raw: Path, destination: Path) -> dict:
    """Normalize a full canvas and exclusively save the arm-only candidate."""
    candidate_destination(destination)
    if destination.exists():
        raise FileExistsError(f"Refusing to overwrite: {destination}")
    gesture_masks(config)
    with Image.open(raw) as original:
        if abs((original.width / original.height) / .5 - 1) > ASPECT_TOLERANCE:
            raise ValueError("Raw aspect ratio differs by >2.5% from 0.5")
    result = build_gesture(source, normalize(raw, CONTRACT), config)
    editable, _ = gesture_masks(config)
    if not pixel_changes(source.convert("RGBA"), result.convert("RGBA"),
                         ImageChops.invert(editable))[1]:
        raise ValueError("no changed arm pixels")
    save_new_image(result, destination)
    report = audit_gesture(config, source, destination)
    if not report["valid"]:
        raise ValueError(f"Saved candidate invalid: {report['errors']}")
    return report


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", type=Path, default=MANIFEST)
    commands = parser.add_subparsers(dest="command", required=True)
    for name in ("process", "audit"):
        command = commands.add_parser(name)
        command.add_argument("character")
        command.add_argument("source", type=Path)
        if name == "process":
            command.add_argument("destination", type=Path)
    args = parser.parse_args()
    try:
        config, source = load_character(args.manifest, args.character)
        report = (process_gesture(config, source, args.source, args.destination)
                  if args.command == "process" else audit_gesture(config, source, args.source))
        print(json.dumps(report))
        return int(not report["valid"])
    except (OSError, ValueError) as error:
        parser.exit(1, f"[gestures] {error}\n")


if __name__ == "__main__":
    raise SystemExit(main())
