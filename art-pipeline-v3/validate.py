#!/usr/bin/env python3
"""Validate the image contract; visual approval remains a human decision."""
from __future__ import annotations

import argparse
from collections import Counter
from pathlib import Path
from PIL import Image
from tools.common import PROJECT, PUBLISHED, asset_by_id, confined, load_manifest

INKS = {(12, 12, 12), (244, 243, 238), (255, 79, 184)}
KEY = (0, 255, 0)


def validate_image(path: Path, asset: dict) -> list[str]:
    """Check dimensions, inks and binary alpha in row blocks of bounded size."""
    errors = set()
    with Image.open(path) as image:
        if list(image.size) != asset["size"]:
            errors.add(f"size {image.size} != {asset['size']}")
        allowed = INKS | ({KEY} if asset["background"] == "green" else set())
        saw_opaque = saw_transparent = saw_green = saw_art = False
        for top in range(0, image.height, 128):
            block = image.crop((0, top, image.width, min(top + 128, image.height))).convert("RGBA")
            for red, green, blue, alpha in block.getdata():
                rgb = (red, green, blue)
                saw_opaque |= alpha == 255
                saw_transparent |= alpha == 0
                saw_green |= rgb == KEY and alpha == 255
                saw_art |= rgb in INKS and alpha == 255
                if alpha not in (0, 255):
                    errors.add("non-binary alpha")
                if alpha == 255 and rgb not in allowed:
                    errors.add("color outside palette")
        if not saw_art:
            errors.add("empty artwork")
        if asset["background"] == "alpha":
            if not (saw_opaque and saw_transparent):
                errors.add("alpha asset requires visible and transparent pixels")
        elif saw_transparent:
            errors.add("opaque/green asset contains transparent pixels")
        if asset["background"] == "green" and not saw_green:
            errors.add("green key missing")
    return sorted(errors)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=PROJECT)
    parser.add_argument("--asset")
    parser.add_argument("--source", type=Path, help="Validate a candidate against --asset")
    parser.add_argument("--strict", action="store_true", help="Require all non-optional outputs")
    args = parser.parse_args()
    if args.source and not args.asset:
        parser.error("--source requires --asset")
    data = load_manifest()
    selected = [asset_by_id(data, args.asset)] if args.asset else data["assets"]
    counts = Counter()
    failed = False
    for asset in selected:
        path = args.source or confined(args.root, asset["path"])
        if not path.is_file():
            required = asset["status"] in PUBLISHED or bool(args.asset) or (args.strict and not asset["optional"])
            status = "missing_required" if required else "missing_pending"
            errors = []
            failed |= required
        else:
            try:
                errors = validate_image(path, asset)
            except (OSError, ValueError) as error:
                errors = [str(error)]
            status = "invalid" if errors else "valid"
            failed |= bool(errors)
        counts[status] += 1
        print(status, asset["id"], "; ".join(errors))
    print(dict(counts))
    return int(failed)


if __name__ == "__main__":
    raise SystemExit(main())
