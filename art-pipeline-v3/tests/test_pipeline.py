"""Regression checks for approval gates, immutable outputs and reference selection."""
from __future__ import annotations

import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from PIL import Image, ImageDraw

PIPELINE = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(PIPELINE), str(PIPELINE / "tools")]
from common import PROJECT, blockers, confined, save_new_image
from artctl import main, next_asset
from process import INKS, normalize
from production import run_request
from validate import validate_image


class PipelineTests(unittest.TestCase):
    def test_visual_approval_requires_explicit_confirmation(self):
        data = {"assets": [{"id": "test", "status": "review"}]}
        with patch("artctl.load_manifest", return_value=data), patch("artctl.save_manifest") as save:
            with patch.object(sys, "argv", ["artctl", "status", "test", "approved_visual"]):
                with self.assertRaises(SystemExit) as error:
                    main()
            self.assertEqual(error.exception.code, 1)
            save.assert_not_called()
            self.assertEqual(data["assets"][0]["status"], "review")

    def test_ready_requires_a_technically_valid_file(self):
        data = {"assets": [{"id": "test", "status": "approved_visual",
                             "path": "public/art/v3/nonexistent-test.webp"}]}
        with patch("artctl.load_manifest", return_value=data), patch("artctl.save_manifest") as save:
            with patch.object(sys, "argv", ["artctl", "status", "test", "ready"]):
                with self.assertRaises(SystemExit) as error:
                    main()
            self.assertEqual(error.exception.code, 1)
            save.assert_not_called()

    def test_next_obeys_explicit_order_and_skips_review(self):
        data = {
            "production_order": ["sanya_pose", "dima_pose"],
            "assets": [
                {"id": "sanya_pose", "status": "pending", "references": []},
                {"id": "dima_pose", "status": "needs_revision", "references": []},
            ],
        }
        self.assertEqual(next_asset(data)["id"], "sanya_pose")
        for asset in data["assets"]:
            if asset["id"] == "sanya_pose":
                asset["status"] = "review"
        self.assertEqual(next_asset(data)["id"], "dima_pose")

    def test_inset_waits_for_approved_reference(self):
        data = {"assets": [{"id": "base", "path": "public/art/v3/missing.webp", "status": "review"}]}
        inset = {"status": "pending", "references": ["base"]}
        self.assertTrue(blockers(data, inset))

    def test_unknown_and_traversing_paths_fail(self):
        for relative in ("../escape", "/tmp/escape"):
            with self.assertRaises(ValueError):
                confined(PIPELINE, relative)

    def test_approved_image_cannot_be_overwritten(self):
        with tempfile.TemporaryDirectory(dir=PIPELINE) as folder:
            path = Path(folder) / "approved.webp"
            original = Image.new("RGB", (8, 8), (12, 12, 12))
            save_new_image(original, path)
            before = path.read_bytes()
            with self.assertRaises(FileExistsError):
                save_new_image(Image.new("RGB", (8, 8), (255, 79, 184)), path)
            self.assertEqual(path.read_bytes(), before)

    def test_normalization_preserves_contract_for_green_and_alpha(self):
        with tempfile.TemporaryDirectory(dir=PIPELINE) as folder:
            source = Path(folder) / "source.png"
            image = Image.new("RGB", (16, 32), (0, 255, 0))
            ImageDraw.Draw(image).rectangle((4, 4, 12, 28), fill=(245, 80, 180))
            image.save(source)
            for background in ("green", "alpha"):
                asset = {"size": [16, 32], "background": background}
                destination = Path(folder) / f"{background}.webp"
                save_new_image(normalize(source, asset), destination)
                self.assertEqual(validate_image(destination, asset), [])

    def test_scene_aspect_mismatch_is_rejected(self):
        with tempfile.TemporaryDirectory(dir=PIPELINE) as folder:
            source = Path(folder) / "scene.png"
            Image.new("RGB", (16, 16), (244, 243, 238)).save(source)
            with self.assertRaisesRegex(ValueError, "Aspect ratio"):
                normalize(source, {"size": [32, 16], "background": "opaque"})

    def test_neutral_ramp_never_creates_spot_pink(self):
        with tempfile.TemporaryDirectory(dir=PIPELINE) as folder:
            source = Path(folder) / "gray.png"
            image = Image.new("RGB", (256, 1))
            image.putdata([(value, value, value) for value in range(256)])
            image.save(source)
            result = normalize(source, {"size": [256, 1], "background": "opaque"})
            self.assertLessEqual(set(result.getdata()), set(INKS[:2]))

    def test_chromatic_pink_is_preserved(self):
        with tempfile.TemporaryDirectory(dir=PIPELINE) as folder:
            source = Path(folder) / "pink.png"
            image = Image.new("RGB", (2, 1))
            image.putdata([INKS[2], (200, 50, 140)])
            image.save(source)
            result = normalize(source, {"size": [2, 1], "background": "opaque"})
            self.assertEqual(set(result.getdata()), {INKS[2]})

    def test_empty_green_is_not_valid_art(self):
        with tempfile.TemporaryDirectory(dir=PIPELINE) as folder:
            path = Path(folder) / "empty.png"
            Image.new("RGB", (16, 32), (0, 255, 0)).save(path)
            self.assertIn("empty artwork", validate_image(path, {"size": [16, 32], "background": "green"}))

    def test_complete_run_cannot_be_recorded_twice(self):
        with tempfile.TemporaryDirectory(dir=PIPELINE) as temporary:
            root = Path(temporary)
            folder = root / "runs" / "asset" / "test"
            folder.mkdir(parents=True)
            (folder / "request.json").write_text(json.dumps({"status": "prepared"}))
            (folder / "result.json").write_text('{}')
            with patch("production.PIPELINE", root):
                with self.assertRaisesRegex(ValueError, "already completed"):
                    run_request(str(folder.relative_to(PROJECT)))


if __name__ == "__main__":
    unittest.main()
