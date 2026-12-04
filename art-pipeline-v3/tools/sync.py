#!/usr/bin/env python3
"""Export only technically accepted game assets into a small frontend registry."""
from __future__ import annotations

import json
import sys
from common import PIPELINE, PROJECT, PUBLISHED, confined, load_manifest

sys.path.insert(0, str(PIPELINE))
from validate import validate_image
from tools.character_animation_export import character_animation_entries


def main() -> int:
    entries = {}
    data = load_manifest()
    for asset in data["assets"]:
        if asset["status"] not in PUBLISHED or "/_masters/" in asset["path"]:
            continue
        path = confined(PROJECT, asset["path"])
        if not path.is_relative_to(PROJECT / "public/art/v3"):
            raise ValueError(f"Asset outside v3: {asset['id']}")
        errors = validate_image(path, asset)
        if errors:
            raise ValueError(f"{asset['id']}: {'; '.join(errors)}")
        entries[asset["id"]] = "/" + path.relative_to(PROJECT / "public").as_posix()
    animations = character_animation_entries(data)
    for character, animation in animations.items():
        if "face" in animation:
            entries[f"{character}_face_anim"] = animation["face"]["url"]
    destination = PROJECT / "src/engine/art.generated.json"
    animation_destination = PROJECT / "src/engine/character-anim.generated.json"
    destination.write_text(json.dumps(entries, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    animation_destination.write_text(json.dumps(animations, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"[art] Exported {len(entries)} accepted assets to {destination.relative_to(PROJECT)}")
    print(f"[art] Exported {len(animations)} accepted character animation entries")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except (OSError, ValueError) as error:
        raise SystemExit(f"[art] {error}") from error
