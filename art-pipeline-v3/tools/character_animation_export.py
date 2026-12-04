"""Export approved actor animation metadata without exposing draft artwork."""
from __future__ import annotations

import hashlib
from pathlib import Path

from tools.common import PROJECT, PUBLISHED, confined
from validate import validate_image

PERIODS = {"lyokha": 8.2, "gosha": 6.8, "dima": 9.4, "sanya": 7.6}


def checked_url(project: Path, relative: str, character: str, filename: str,
                contract: dict, digest: str | None = None) -> str:
    """Require the exact public location, image contract and optional frozen hash."""
    expected = project / "public/art/v3" / character / filename
    path = confined(project, relative)
    if path != expected.resolve():
        raise ValueError(f"Unexpected character animation path: {relative}")
    if digest is not None and hashlib.sha256(path.read_bytes()).hexdigest() != digest:
        raise ValueError(f"Published animation hash differs: {character}/{filename}")
    errors = validate_image(path, contract)
    if errors:
        raise ValueError(f"{character}/{filename}: {'; '.join(errors)}")
    return "/" + path.relative_to(project.resolve() / "public").as_posix()


def character_animation_entries(data: dict, project: Path = PROJECT) -> dict:
    """Expose only published, visually approved atlases, idle poses and gestures."""
    entries = {}
    faces = data.get("character_animations", {}).get("characters", {})
    assets = {asset["id"]: asset for asset in data["assets"]}
    for character, period in PERIODS.items():
        entry = {"posePeriod": period}
        face = faces.get(character, {})
        if face.get("status") in PUBLISHED:
            if not face.get("visual_approval") or not face.get("output_sha256"):
                raise ValueError(f"Published face lacks approval/hash: {character}")
            center = face.get("center")
            if not isinstance(center, list) or len(center) != 2:
                raise ValueError(f"Invalid registered face center: {character}")
            x, y = center
            if (type(x) is not int or type(y) is not int
                    or not 160 <= x <= 864 or not 160 <= y <= 1888):
                raise ValueError(f"Invalid registered face center: {character}")
            url = checked_url(project, face["output"], character, "face_anim.webp",
                              {"size": [1280, 960], "background": "alpha"},
                              face["output_sha256"])
            entry["face"] = {"url": url,
                             "box": [(x - 160) / 1024, 1 - (y + 160) / 2048,
                                     320 / 1024, 320 / 2048],
                             "grid": [4, 3], "cellSize": [320, 320],
                             "posterMouth": -1 if face["poster"]["mouth"] == "base_pose" else 4}
        pose = assets.get(f"{character}_pose_b", {})
        if pose.get("status") in PUBLISHED:
            validation = pose.get("candidate_validation", {})
            if (not pose.get("visual_approval") or not validation.get("head_exact")
                    or not validation.get("amplitude_passed") or not validation.get("sha256")):
                raise ValueError(f"Published pose B lacks approval/registration checks: {character}")
            entry["poseB"] = checked_url(project, pose["path"], character, "pose_b.webp",
                                         {"size": [1024, 2048], "background": "green"},
                                         validation["sha256"])
        gesture = assets.get(f"{character}_pose_gesture", {})
        if gesture.get("status") in PUBLISHED:
            validation = gesture.get("candidate_validation", {})
            if (not gesture.get("visual_approval") or not validation.get("head_exact")
                    or not validation.get("body_exact") or not validation.get("sha256")):
                raise ValueError(f"Published gesture lacks approval/registration checks: {character}")
            entry["poseGesture"] = checked_url(project, gesture["path"], character, "pose_gesture.webp",
                                               {"size": [1024, 2048], "background": "green"},
                                               validation["sha256"])
        if "face" in entry or "poseB" in entry or "poseGesture" in entry:
            entries[character] = entry
    return entries
