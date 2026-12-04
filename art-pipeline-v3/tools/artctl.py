#!/usr/bin/env python3
"""Inspect production work, isolate generation requests and track human approval."""
from __future__ import annotations

import argparse
from collections import Counter
from common import (ACCEPTED, PIPELINE, PROJECT, PUBLISHED, asset_by_id, blockers,
                    confined, load_manifest, reference_path, save_manifest)

VALID_STATUSES = ["pending", "review", "needs_revision", "approved_visual", "ready", "done"]


def next_asset(data: dict) -> dict | None:
    """Respect the brief's explicit production order and reference readiness."""
    priority = data.get("production_order", [])
    ordered = sorted(data["assets"], key=lambda asset: (
        priority.index(asset["id"]) if asset["id"] in priority else len(priority),
        0 if asset["status"] == "needs_revision" else 1,
    ))
    return next((asset for asset in ordered if asset["status"] in {"pending", "needs_revision"}
                 and not asset.get("optional") and not blockers(data, asset)), None)


def check(data: dict) -> None:
    """Validate registry links, output locations and frozen reference hashes."""
    import hashlib
    ids = [asset["id"] for asset in data["assets"]]
    paths = [asset["path"] for asset in data["assets"]]
    if len(ids) != len(set(ids)) or len(paths) != len(set(paths)):
        raise ValueError("Duplicate asset IDs or output paths")
    for asset in data["assets"]:
        if asset["status"] not in VALID_STATUSES or asset["background"] not in {"green", "alpha", "opaque"}:
            raise ValueError(f"Invalid status/background: {asset['id']}")
        if len(asset["size"]) != 2 or any(not isinstance(n, int) or n <= 0 for n in asset["size"]):
            raise ValueError(f"Invalid dimensions: {asset['id']}")
        path = confined(PROJECT, asset["path"])
        if not path.is_relative_to(PROJECT / "public/art/v3"):
            raise ValueError(f"Output outside v3 art: {asset['id']}")
        if not confined(PIPELINE, asset["prompt"]).is_file():
            raise ValueError(f"Missing prompt: {asset['id']}")
        for reference in asset.get("references", []):
            reference_path(data, reference)
        if asset["status"] in PUBLISHED and not path.is_file():
            raise ValueError(f"Published asset missing: {asset['id']}")
    for reference, info in data.get("reference_registry", {}).items():
        path = confined(PIPELINE, reference)
        if not path.is_file() or hashlib.sha256(path.read_bytes()).hexdigest() != info["sha256"]:
            raise ValueError(f"Frozen reference missing or changed: {reference}")
    def visit(asset_id: str, trail: set[str]) -> None:
        if asset_id in trail:
            raise ValueError(f"Cyclic reference: {asset_id}")
        for reference in asset_by_id(data, asset_id).get("references", []):
            if not reference.startswith("references/"):
                visit(reference, trail | {asset_id})
    for asset_id in ids:
        visit(asset_id, set())
    print(f"[art] Registry valid: {len(ids)} assets, frozen reference hashes intact")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    for command in ("summary", "next", "check"):
        sub.add_parser(command)
    listing = sub.add_parser("list")
    listing.add_argument("--status", choices=VALID_STATUSES)
    for command in ("show", "prompt"):
        sub.add_parser(command).add_argument("asset_id")
    status = sub.add_parser("status")
    status.add_argument("asset_id")
    status.add_argument("status", choices=VALID_STATUSES)
    status.add_argument("--user-approved", action="store_true", help="Only after explicit human acceptance")
    prepare = sub.add_parser("prepare")
    prepare.add_argument("asset_id")
    record = sub.add_parser("record")
    record.add_argument("run", help="Run folder relative to project root")
    record.add_argument("source", help="Generated local image relative to current directory")
    failure = sub.add_parser("failure")
    failure.add_argument("run")
    failure.add_argument("reason")
    args = parser.parse_args()
    try:
        data = load_manifest()
        if args.command == "summary":
            counts = Counter(asset["status"] for asset in data["assets"])
            print(f"Total assets: {len(data['assets'])}")
            for name in VALID_STATUSES:
                print(f"{name:16} {counts[name]}")
        elif args.command == "check":
            check(data)
        elif args.command == "list":
            for asset in data["assets"]:
                if not args.status or asset["status"] == args.status:
                    print(f"{asset['id']:24} {asset['status']:16} {asset['path']}")
        elif args.command == "next":
            asset = next_asset(data)
            print(asset["id"] if asset else "No generatable work; review approvals and references.")
        elif args.command in {"prepare", "record", "failure"}:
            from production import prepare_run, record_result, record_failure
            if args.command == "prepare":
                prepare_run(data, args.asset_id)
            elif args.command == "record":
                record_result(data, args.run, args.source)
            else:
                record_failure(data, args.run, args.reason)
        else:
            asset = asset_by_id(data, args.asset_id)
            if args.command == "show":
                for key in ("id", "status", "path", "size", "background", "optional"):
                    print(f"{key}: {asset[key]}")
                print(f"prompt: {confined(PIPELINE, asset['prompt'])}")
                print("references:")
                for reference in asset.get("references", []):
                    path, accepted = reference_path(data, reference)
                    print(f"  - {path} (approved and present: {accepted})")
                if not asset.get("references"):
                    print("  - (none; isolated character generation)")
                for reason in blockers(data, asset):
                    print(f"BLOCKED: {reason}")
            elif args.command == "prompt":
                print(confined(PIPELINE, asset["prompt"]).read_text(encoding="utf-8"))
            elif args.command == "status":
                if args.status in ACCEPTED and asset["status"] not in ACCEPTED and not args.user_approved:
                    raise ValueError("Human approval required: use --user-approved only after user acceptance.")
                if args.status in PUBLISHED:
                    import sys
                    sys.path.insert(0, str(PIPELINE))
                    from validate import validate_image
                    errors = validate_image(confined(PROJECT, asset["path"]), asset)
                    if errors:
                        raise ValueError("; ".join(errors))
                old = asset["status"]
                asset["status"] = args.status
                save_manifest(data)
                print(f"{asset['id']}: {old} -> {args.status}")
    except (OSError, ValueError, StopIteration, KeyError) as error:
        parser.exit(1, f"[art] {error}\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
