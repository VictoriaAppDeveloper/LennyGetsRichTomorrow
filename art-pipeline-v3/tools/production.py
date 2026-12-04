"""Persist isolated generation requests and immutable result history."""
from __future__ import annotations

import hashlib
import json
import shutil
from datetime import datetime, timezone
from pathlib import Path
from common import PIPELINE, PROJECT, asset_by_id, blockers, confined, reference_path, save_manifest


def prepare_run(data: dict, asset_id: str) -> None:
    """Freeze one prompt and only its declared references before generation."""
    asset = asset_by_id(data, asset_id)
    if asset["status"] not in {"pending", "needs_revision"}:
        raise ValueError("Generate only pending/revision assets; accepted artwork is protected.")
    reasons = blockers(data, asset)
    if reasons:
        raise ValueError("; ".join(reasons))
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
    folder = PIPELINE / "runs" / asset_id / stamp
    folder.mkdir(parents=True, exist_ok=False)
    prompt = confined(PIPELINE, asset["prompt"]).read_bytes()
    (folder / "prompt.txt").write_bytes(prompt)
    references = []
    for reference in asset.get("references", []):
        source, accepted = reference_path(data, reference)
        destination = folder / "references" / source.name
        destination.parent.mkdir(exist_ok=True)
        with destination.open("xb") as output, source.open("rb") as incoming:
            shutil.copyfileobj(incoming, output)
        references.append({"source": str(source.relative_to(PROJECT)),
                           "snapshot": str(destination.relative_to(PROJECT)),
                           "sha256": hashlib.sha256(destination.read_bytes()).hexdigest(),
                           "approved": accepted})
    request = {"asset_id": asset_id, "created_at": stamp, "tool": "image_gen.imagegen",
               "status": "prepared", "status_before": asset["status"], "prompt": asset["prompt"],
               "prompt_sha256": hashlib.sha256(prompt).hexdigest(), "references": references}
    (folder / "request.json").write_text(json.dumps(request, ensure_ascii=False, indent=2) + "\n")
    asset["active_run"] = str(folder.relative_to(PROJECT))
    save_manifest(data)
    print(folder.relative_to(PROJECT))


def run_request(relative: str) -> tuple[Path, dict]:
    """Locate a prepared run inside the pipeline, never elsewhere in the workspace."""
    folder = confined(PROJECT, relative)
    if not folder.is_relative_to(PIPELINE / "runs"):
        raise ValueError("Run must be inside art-pipeline-v3/runs")
    request = json.loads((folder / "request.json").read_text(encoding="utf-8"))
    if request["status"] != "prepared" or (folder / "result.json").exists():
        raise ValueError("This run has already completed; prepare a new run.")
    return folder, request


def record_result(data: dict, relative: str, source: str) -> None:
    """Copy the original locally and submit a candidate for human review."""
    from PIL import Image
    folder, request = run_request(relative)
    asset = asset_by_id(data, request["asset_id"])
    if asset["status"] not in {"pending", "needs_revision"}:
        raise ValueError("Asset is no longer pending/revision; refusing to replace its state.")
    incoming = Path(source).resolve()
    with Image.open(incoming) as image:
        image.verify()
    extension = incoming.suffix.lower()
    if extension not in {".png", ".webp", ".jpg", ".jpeg"}:
        raise ValueError("Unsupported source image extension")
    destination = folder / f"raw{extension}"
    with destination.open("xb") as output, incoming.open("rb") as original:
        shutil.copyfileobj(original, output)
    request.update(status="review", output=str(destination.relative_to(PROJECT)),
                   output_sha256=hashlib.sha256(destination.read_bytes()).hexdigest())
    (folder / "result.json").write_text(json.dumps(request, ensure_ascii=False, indent=2) + "\n")
    # Keep the request immutable; result.json is the completion marker.
    asset["status"] = "review"
    asset.setdefault("attempts", []).append(str((folder / "result.json").relative_to(PROJECT)))
    asset["candidate_source"] = str(destination.relative_to(PROJECT))
    save_manifest(data)
    print(f"{asset['id']}: {request['status_before']} -> review; {destination.relative_to(PROJECT)}")


def record_failure(data: dict, relative: str, reason: str) -> None:
    """Persist a tool failure without inventing artwork or visual acceptance."""
    folder, request = run_request(relative)
    request.update(status="failed", reason=reason)
    (folder / "result.json").write_text(json.dumps(request, ensure_ascii=False, indent=2) + "\n")
    asset_by_id(data, request["asset_id"]).setdefault("attempts", []).append(
        str((folder / "result.json").relative_to(PROJECT)))
    save_manifest(data)
    print(f"[art] Failed run recorded: {relative}")
