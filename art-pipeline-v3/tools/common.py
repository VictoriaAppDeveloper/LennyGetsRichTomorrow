"""Shared locations, manifest access and non-destructive file writes."""
from __future__ import annotations

import json
from pathlib import Path

PIPELINE = Path(__file__).resolve().parents[1]
PROJECT = PIPELINE.parent
MANIFEST = PIPELINE / "art-manifest.json"
ACCEPTED = {"approved_visual", "ready", "done"}
PUBLISHED = {"ready", "done"}


def load_manifest() -> dict:
    """Read the single production registry."""
    return json.loads(MANIFEST.read_text(encoding="utf-8"))


def save_manifest(data: dict) -> None:
    """Replace the registry atomically; artwork is never written here."""
    temporary = MANIFEST.with_suffix(".json.tmp")
    temporary.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    temporary.replace(MANIFEST)


def asset_by_id(data: dict, asset_id: str) -> dict:
    """Find an asset or fail visibly."""
    return next(item for item in data["assets"] if item["id"] == asset_id)


def confined(root: Path, relative: str) -> Path:
    """Reject absolute paths, traversal and symlinks leaving the expected root."""
    path = (root / relative).resolve()
    if Path(relative).is_absolute() or not path.is_relative_to(root.resolve()):
        raise ValueError(f"Path outside {root}: {relative}")
    return path


def reference_path(data: dict, reference: str) -> tuple[Path, bool]:
    """Resolve an approved local reference or an accepted asset dependency."""
    if reference.startswith("references/"):
        path = confined(PIPELINE, reference)
        accepted = data.get("reference_registry", {}).get(reference, {}).get("status") in ACCEPTED
    else:
        dependency = asset_by_id(data, reference)
        path = confined(PROJECT, dependency["path"])
        accepted = dependency["status"] in ACCEPTED
    return path, accepted and path.is_file()


def blockers(data: dict, asset: dict) -> list[str]:
    """Explain why an asset cannot use its declared references yet."""
    result = []
    for reference in asset.get("references", []):
        path, accepted = reference_path(data, reference)
        revision = asset["status"] == "needs_revision" and reference.startswith("references/")
        if not path.is_file() or not (accepted or revision):
            result.append(f"Reference missing or not approved: {reference}")
    return result


def save_new_image(image, destination: Path) -> None:
    """Create an image exclusively, including when the asset was already approved."""
    destination.parent.mkdir(parents=True, exist_ok=True)
    with destination.open("xb") as output:
        image.save(output, format="WEBP", lossless=True, method=6, exact=True)
