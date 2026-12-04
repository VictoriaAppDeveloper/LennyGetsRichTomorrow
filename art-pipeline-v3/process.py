#!/usr/bin/env python3
"""Normalize a generated source without modifying or replacing existing art."""
from __future__ import annotations

import argparse
from pathlib import Path
from PIL import Image, ImageChops, ImageOps
from tools.common import ACCEPTED, PIPELINE, PROJECT, asset_by_id, confined, load_manifest, save_new_image

INKS = [(12, 12, 12), (244, 243, 238), (255, 79, 184)]
KEY = (0, 255, 0)
PINK_RED_GREEN_DELTA = 35
PINK_BLUE_GREEN_DELTA = 20


def keyed_mask(image: Image.Image) -> Image.Image:
    """Detect green key and transparency using bounded native image buffers."""
    red, green, blue, alpha = image.split()
    threshold = lambda channel: channel.point(lambda value: 255 if value > 35 else 0)
    key = ImageChops.multiply(threshold(ImageChops.subtract(green, red)),
                              threshold(ImageChops.subtract(green, blue)))
    key = ImageChops.multiply(key, green.point(lambda value: 255 if value > 100 else 0))
    return ImageChops.lighter(key, alpha.point(lambda value: 255 if value < 128 else 0))


def spot_pink_mask(image: Image.Image) -> Image.Image:
    """Reserve spot ink for chromatic pink; neutral antialiasing must stay monochrome."""
    red, green, blue, _ = image.split()
    warm = ImageChops.subtract(red, green).point(
        lambda value: 255 if value > PINK_RED_GREEN_DELTA else 0)
    magenta = ImageChops.subtract(blue, green).point(
        lambda value: 255 if value > PINK_BLUE_GREEN_DELTA else 0)
    return ImageChops.multiply(warm, magenta)


def normalize(source: Path, asset: dict) -> Image.Image:
    """Fit characters without stretching and quantize into three flat inks."""
    with Image.open(source) as original:
        image = ImageOps.exif_transpose(original).convert("RGBA")
    width, height = asset["size"]
    mode = asset["background"]
    if mode == "green":
        fitted = ImageOps.contain(image, (width, height), Image.Resampling.LANCZOS)
        image = Image.new("RGBA", (width, height), (*KEY, 255))
        image.alpha_composite(fitted, ((width - fitted.width) // 2, height - fitted.height))
    else:
        if abs((image.width / image.height) / (width / height) - 1) > .025:
            raise ValueError("Aspect ratio differs by >2.5%; register scene layers manually.")
        image = image.resize((width, height), Image.Resampling.LANCZOS)
    mask = keyed_mask(image)
    if mode == "opaque" and mask.getbbox():
        raise ValueError("Opaque asset contains green/transparent pixels.")
    palette = Image.new("P", (1, 1))
    palette.putpalette([channel for color in INKS[:2] for channel in color] + list(INKS[0]) * 254)
    result = image.convert("RGB").quantize(palette=palette, dither=Image.Dither.NONE).convert("RGB")
    result.paste(INKS[2], mask=spot_pink_mask(image))
    if mode == "green":
        result.paste(KEY, mask=mask)
    elif mode == "alpha":
        result.putalpha(ImageChops.invert(mask))
    return result


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("asset")
    parser.add_argument("source", type=Path, help="Source path relative to current directory")
    parser.add_argument("--root", type=Path, default=PROJECT)
    parser.add_argument("--candidate", action="store_true", help="Write a versioned preview instead of a game asset")
    args = parser.parse_args()
    try:
        asset = asset_by_id(load_manifest(), args.asset)
        if args.candidate:
            folder = PIPELINE / "candidates" / args.asset
            version = 1
            while (folder / f"v{version:03}.webp").exists():
                version += 1
            destination = folder / f"v{version:03}.webp"
        else:
            if asset["status"] not in ACCEPTED:
                raise ValueError("Visual approval required for game output; use --candidate for review.")
            destination = confined(args.root, asset["path"])
        if destination.exists():
            raise FileExistsError(f"Refusing to overwrite: {destination}")
        save_new_image(normalize(args.source, asset), destination)
        print(destination)
    except (OSError, ValueError, StopIteration) as error:
        parser.exit(1, f"[art] {error}\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
