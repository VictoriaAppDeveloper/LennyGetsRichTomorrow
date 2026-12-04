#!/usr/bin/env python3
"""Prepare and inspect candidate second poses without changing published art."""
from __future__ import annotations

import argparse
import base64
import hashlib
import html
import io
import json
import sys
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from process import keyed_mask, normalize
from tools.character_faces import candidate_destination
from tools.common import MANIFEST, reference_path, save_new_image
from tools.pose_registration import register_body
from validate import validate_image

SIZE = (1024, 2048)
CONTRACT = {"size": list(SIZE), "background": "green"}
ASPECT_TOLERANCE = .025


def protection_mask(config: dict) -> Image.Image:
    """Validate and rasterize the optional head polygon or original row lock."""
    mask = Image.new("L", SIZE)
    if "head_polygon" not in config:
        bottom = config["locked_head_bottom"]
        if type(bottom) is not int or not 0 < bottom < SIZE[1]:
            raise ValueError("locked_head_bottom must be inside the pose")
        mask.paste(255, (0, 0, SIZE[0], bottom))
        return mask
    polygon = config["head_polygon"]
    if (not isinstance(polygon, list) or len(polygon) < 3
            or any(not isinstance(point, (list, tuple)) or len(point) != 2
                   or any(type(value) is not int for value in point)
                   or not (0 <= point[0] < SIZE[0] and 0 <= point[1] < SIZE[1])
                   for point in polygon)):
        raise ValueError("head_polygon requires at least three integer canvas vertices")
    points = [tuple(point) for point in polygon]
    area = sum(a[0] * b[1] - b[0] * a[1]
               for a, b in zip(points, points[1:] + points[:1]))
    if not area:
        raise ValueError("head_polygon must have nonzero area")
    ImageDraw.Draw(mask).polygon(points, fill=255)
    if not mask.getbbox():
        raise ValueError("head_polygon must have nonempty bounds")
    return mask


def pixel_changes(source: Image.Image, pose: Image.Image, mask: Image.Image) -> tuple[bool, int]:
    """Count changed pixels outside protection; compare every protected channel."""
    if source.size != pose.size:
        return False, 0
    head_exact, changed = True, 0
    for top in range(0, SIZE[1], 128):
        box = (0, top, SIZE[0], min(top + 128, SIZE[1]))
        for a, b, protected in zip(source.crop(box).getdata(), pose.crop(box).getdata(),
                                   mask.crop(box).getdata()):
            if a != b:
                if protected:
                    head_exact = False
                else:
                    changed += 1
    return head_exact, changed


def load_character(manifest: Path, character: str) -> tuple[dict, Image.Image]:
    """Load the approved, optionally hash-pinned source and validated head lock."""
    data = json.loads(manifest.read_text(encoding="utf-8"))
    try:
        config = dict(data["character_pose_variants"]["characters"][character])
        if config["references"] != [f"{character}_pose"]:
            raise ValueError("Second pose requires only its own approved pose reference")
        bottom = config["locked_head_bottom"]
        if type(bottom) is not int or not 0 < bottom < SIZE[1]:
            raise ValueError("locked_head_bottom must be inside the pose")
        protection_mask(config)
        path, approved = reference_path(data, config["references"][0])
    except (KeyError, TypeError, StopIteration) as error:
        raise ValueError(f"Missing or invalid pose config: {character}") from error
    if not approved:
        raise ValueError("Original pose is missing or unapproved")
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    if config.get("source_sha256") and config["source_sha256"] != digest:
        raise ValueError("Original pose source_sha256 differs from pinned source")
    errors = validate_image(path, CONTRACT)
    if errors:
        raise ValueError(f"Original pose invalid: {errors}")
    config["_source_sha256"] = digest
    with Image.open(path) as original:
        source = original.convert("RGB")
    return config, source


def build_pose(source: Image.Image, generated: Image.Image, bottom: int,
               head_polygon: list | None = None) -> Image.Image:
    """Retain generated body and restore the protected original head pixels."""
    if source.size != SIZE or generated.size != SIZE:
        raise ValueError("Both poses must be 1024x2048")
    result = generated.convert("RGB")
    config = {"locked_head_bottom": bottom}
    if head_polygon is not None:
        config["head_polygon"] = head_polygon
    result.paste(source.convert("RGB"), (0, 0), protection_mask(config))
    return result


def image_bounds(image: Image.Image) -> list[int] | None:
    """Return visible artwork bounds after removing the key for inspection."""
    bounds = ImageChops.invert(keyed_mask(image.convert("RGBA"))).getbbox()
    return list(bounds) if bounds else None


def contour_span(image: Image.Image, y: int) -> tuple[int, int]:
    """Measure the largest garment silhouette run, with an exclusive right edge."""
    runs, start = [], None
    row = list(image.crop((0, y, SIZE[0], y + 1)).convert("RGB").getdata())
    for x, pixel in enumerate(row + [(0, 255, 0)]):
        if pixel != (0, 255, 0) and start is None:
            start = x
        elif pixel == (0, 255, 0) and start is not None:
            runs.append((start, x))
            start = None
    if not runs:
        raise ValueError(f"No visible silhouette at guide row {y}")
    return max(runs, key=lambda bounds: bounds[1] - bounds[0])


def hip_measurements(config: dict, source: Image.Image, pose: Image.Image) -> list[dict]:
    """Measure configured clothing guides; these do not infer anatomical landmarks."""
    rows = config.get("hip_guide_rows", [])
    if (not isinstance(rows, list) or len(rows) > 64
            or any(type(y) is not int or not 0 <= y < SIZE[1] for y in rows)
            or len(set(rows)) != len(rows)):
        raise ValueError("hip_guide_rows must contain unique integer canvas rows")
    result = []
    for y in rows:
        base, other = contour_span(source, y), contour_span(pose, y)
        result.append({"y": y, "base": list(base), "candidate": list(other),
                       "dx": (sum(other) - sum(base)) / 2})
    return result


def audit_pose(config: dict, source: Image.Image, candidate: Path) -> dict:
    """Report pixel facts; hip movement and seam quality still require review."""
    errors = validate_image(candidate, CONTRACT)
    palette_valid = not errors
    with Image.open(candidate) as opened:
        pose = opened.convert("RGB")
        bottom = config["locked_head_bottom"]
        head_exact, changed = pixel_changes(source.convert("RGBA"), opened.convert("RGBA"),
                                            protection_mask(config))
        if not head_exact:
            errors.append("locked head differs from original")
        if not changed:
            errors.append("no changed body pixels")
        measurements = hip_measurements(config, source, pose)
        amplitude_passed = None
        if measurements:
            target = config.get("hip_shift_px")
            if type(target) is not int or target == 0:
                raise ValueError("Nonzero integer hip_shift_px is required for guides")
            amplitude_passed = all(SIZE[0] * .02 <= abs(item["dx"]) <= SIZE[0] * .03
                                   and item["dx"] * target > 0 for item in measurements)
            if not amplitude_passed:
                errors.append("garment hip guides outside signed 2-3% canvas displacement")
        return {"valid": not errors, "errors": errors, "head_exact": head_exact,
                "locked_head_bottom": bottom, "changed_body_pixels": changed,
                "head_protection": "polygon" if "head_polygon" in config else "rows",
                "head_polygon": config.get("head_polygon"),
                "body_registration": config.get("body_registration"),
                "hip_measurements": measurements, "amplitude_passed": amplitude_passed,
                "size": list(pose.size), "palette": "valid" if palette_valid else "invalid",
                "source_sha256": config["_source_sha256"],
                "candidate_sha256": hashlib.sha256(candidate.read_bytes()).hexdigest(),
                "bounds": {"base": image_bounds(source), "candidate": image_bounds(pose)},
                "candidate_only": True, "visual_review_required": True}


def process_pose(config: dict, source: Image.Image, raw: Path, destination: Path) -> dict:
    """Normalize a registered full-body raw and exclusively save a valid candidate."""
    candidate_destination(destination)
    if destination.exists():
        raise FileExistsError(f"Refusing to overwrite: {destination}")
    with Image.open(raw) as original:
        if abs((original.width / original.height) / .5 - 1) > ASPECT_TOLERANCE:
            raise ValueError("Raw aspect ratio differs by >2.5% from 0.5")
    mask = protection_mask(config)
    generated = normalize(raw, CONTRACT)
    registration = config.get("body_registration")
    if registration is not None:
        allowed = {"dx", "start_y", "full_from_y", "full_to_y", "end_y"}
        if (not isinstance(registration, dict) or "dx" not in registration
                or not set(registration) <= allowed):
            raise ValueError("Invalid body_registration profile")
        generated = register_body(generated, **registration)
    result = build_pose(source, generated, config["locked_head_bottom"],
                        config.get("head_polygon"))
    if not pixel_changes(source, result, mask)[1]:
        raise ValueError("no changed body pixels")
    save_new_image(result, destination)
    report = audit_pose(config, source, destination)
    if not report["valid"]:
        raise ValueError(f"Saved candidate invalid: {report['errors']}")
    return report


def display_pose(image: Image.Image) -> Image.Image:
    """Remove green only in the review display; candidate remains opaque green."""
    display = image.convert("RGBA")
    display.putalpha(ImageChops.invert(keyed_mask(display)))
    return display


def png_url(image: Image.Image) -> str:
    """Embed a full-resolution PNG so review HTML needs no network or file fetch."""
    buffer = io.BytesIO()
    image.save(buffer, format="PNG")
    return "data:image/png;base64," + base64.b64encode(buffer.getvalue()).decode("ascii")


def review_pose(character: str, source: Image.Image, candidate: Path, folder: Path) -> None:
    """Create exclusive static comparison and standalone preview, never game code."""
    outputs = [folder / "comparison.png", folder / "preview.html"]
    for path in outputs:
        candidate_destination(path)
        if path.exists():
            raise FileExistsError(f"Refusing to overwrite: {path}")
    with Image.open(candidate) as opened:
        base, other = display_pose(source), display_pose(opened)
    comparison = Image.new("RGB", (1024, 1024), (40, 40, 40))
    for index, image in enumerate((base, other)):
        small = image.resize((512, 1024), Image.Resampling.NEAREST)
        comparison.paste(small, (index * 512, 0), small)
    folder.mkdir(parents=True, exist_ok=True)
    with outputs[0].open("xb") as output:
        comparison.save(output, format="PNG")
    title = html.escape(character)
    document = """<!doctype html><html lang="ru"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Проверка позы — TITLE</title><style>
body{background:#222;color:#f4f3ee;font:16px system-ui;margin:16px}button,input{font:inherit}
.stage{position:relative;width:min(100%,420px);aspect-ratio:1/2;background:#383838}
.stage img{position:absolute;width:100%;height:100%;object-fit:contain}#b{opacity:0}
label{display:block;margin:12px 0}button{margin:4px}p{max-width:600px}
</style><h1>TITLE: A ⇄ B</h1><p>Только просмотр кандидата. Движок игры не меняется.
Проверьте шов у шеи, неподвижную голову, руки и перенос веса.</p>
<button id="aButton">Поза A</button><button id="bButton">Поза B</button>
<button id="play" aria-pressed="false">Играть</button>
<label>Доля B <input id="mix" type="range" min="0" max="100" value="0"> <output id="value">0%</output></label>
<div class="stage"><img src="BASE" alt="Исходная поза A"><img id="b" src="OTHER" alt="Вторая поза B"></div>
<script>
const b=document.querySelector('#b'),mix=document.querySelector('#mix'),value=document.querySelector('#value');
const play=document.querySelector('#play'),motion=matchMedia('(prefers-reduced-motion: reduce)');
let running=false,frame=0,start=0;
function show(amount){b.style.opacity=String(amount/100);mix.value=String(amount);value.textContent=Math.round(amount)+'%';}
function stop(){running=false;cancelAnimationFrame(frame);frame=0;play.textContent='Играть';play.setAttribute('aria-pressed','false');}
function tick(time){if(!running||document.hidden)return;show((1-Math.cos((time-start)*Math.PI/8000))*50);frame=requestAnimationFrame(tick);}
play.addEventListener('click',()=>{if(running){stop();return;}if(motion.matches)return;running=true;start=performance.now();play.textContent='Пауза';play.setAttribute('aria-pressed','true');frame=requestAnimationFrame(tick);});
mix.addEventListener('input',()=>{stop();show(Number(mix.value));});
document.querySelector('#aButton').addEventListener('click',()=>{stop();show(0);});
document.querySelector('#bButton').addEventListener('click',()=>{stop();show(100);});
function preference(){if(motion.matches){stop();show(0);}play.disabled=motion.matches;mix.disabled=motion.matches;document.querySelector('#bButton').disabled=motion.matches;}
motion.addEventListener('change',preference);preference();
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
addEventListener('pagehide',stop);
</script></html>"""
    document = document.replace("TITLE", title).replace("BASE", png_url(base)).replace("OTHER", png_url(other))
    with outputs[1].open("x", encoding="utf-8") as output:
        output.write(document)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", type=Path, default=MANIFEST)
    commands = parser.add_subparsers(dest="command", required=True)
    for name in ("process", "audit", "review"):
        command = commands.add_parser(name)
        command.add_argument("character")
        command.add_argument("source", type=Path)
        if name != "audit":
            command.add_argument("destination", type=Path)
    args = parser.parse_args()
    try:
        config, source = load_character(args.manifest, args.character)
        if args.command == "process":
            report = process_pose(config, source, args.source, args.destination)
        else:
            report = audit_pose(config, source, args.source)
            if args.command == "review":
                if not report["valid"]:
                    raise ValueError(f"Candidate invalid: {report['errors']}")
                review_pose(args.character, source, args.source, args.destination)
        print(json.dumps(report))
        return int(not report["valid"])
    except (OSError, ValueError) as error:
        parser.exit(1, f"[poses] {error}\n")


if __name__ == "__main__":
    raise SystemExit(main())
