"""Pixel and output-safety checks for second-pose candidate tooling."""
from __future__ import annotations

import hashlib
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from PIL import Image

PIPELINE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PIPELINE))
from tools.character_poses import (
    SIZE, audit_pose, hip_measurements, load_character, main, process_pose,
    protection_mask, review_pose,
)
from tools.common import save_new_image

GREEN, BLACK, PAPER = (0, 255, 0), (12, 12, 12), (244, 243, 238)


class CharacterPosesTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(dir=PIPELINE)
        self.addCleanup(self.temporary.cleanup)
        self.folder = Path(self.temporary.name)
        self.source = Image.new("RGB", SIZE, GREEN)
        self.source.paste(BLACK, (400, 100, 620, 1900))
        self.source.paste(PAPER, (450, 200, 550, 250))
        self.config = {"locked_head_bottom": 384, "_source_sha256": "fixture"}
        self.raw, self.destination = self.folder / "raw.png", self.folder / "pose_b.webp"
        generated = Image.new("RGB", SIZE, GREEN)
        generated.paste(PAPER, (200, 30, 800, 1800))
        generated.save(self.raw)

    def test_process_restores_entire_head_and_retains_generated_body(self):
        report = process_pose(self.config, self.source, self.raw, self.destination)
        with Image.open(self.destination) as saved:
            self.assertEqual(saved.crop((0, 0, 1024, 384)).tobytes(),
                             self.source.crop((0, 0, 1024, 384)).tobytes())
            self.assertEqual(saved.getpixel((250, 500)), PAPER)
            self.assertEqual(saved.getpixel((250, 100)), GREEN)
        self.assertTrue(report["valid"])
        self.assertTrue(report["head_exact"])
        self.assertGreater(report["changed_body_pixels"], 0)

    def test_wrong_aspect_and_clone_do_not_create_outputs(self):
        Image.new("RGB", (1024, 1024), GREEN).save(self.raw)
        with self.assertRaisesRegex(ValueError, "aspect ratio"):
            process_pose(self.config, self.source, self.raw, self.destination)
        self.assertFalse(self.destination.exists())
        self.source.save(self.raw)
        with self.assertRaisesRegex(ValueError, "no changed body"):
            process_pose(self.config, self.source, self.raw, self.destination)
        self.assertFalse(self.destination.exists())

    def test_static_registration_reaches_signed_hip_range_and_preserves_feet(self):
        generated = self.source.copy()
        generated.paste(GREEN, (0, 384, 1024, 2048))
        generated.paste(BLACK, (440, 384, 660, 1900))
        generated.save(self.raw)
        self.config.update(hip_shift_px=26, hip_guide_rows=[900, 1040, 1120],
                           body_registration={"dx": -14})
        report = process_pose(self.config, self.source, self.raw, self.destination)
        self.assertTrue(report["amplitude_passed"])
        self.assertEqual([item["dx"] for item in report["hip_measurements"]], [26, 26, 26])
        with Image.open(self.destination) as pose:
            self.assertEqual(pose.crop((0, 1700, 1024, 2048)).tobytes(),
                             generated.crop((0, 1700, 1024, 2048)).tobytes())

    def test_amplitude_audit_rejects_excess_or_wrong_direction(self):
        self.config.update(hip_shift_px=26, hip_guide_rows=[900])
        for dx in (40, -26):
            pose = self.source.copy()
            pose.paste(GREEN, (0, 384, 1024, 2048))
            pose.paste(BLACK, (400 + dx, 384, 620 + dx, 1900))
            path = self.folder / f"displacement-{dx}.webp"
            save_new_image(pose, path)
            report = audit_pose(self.config, self.source, path)
            self.assertFalse(report["valid"])
            self.assertFalse(report["amplitude_passed"])
        for rows in ([True], [[900]], [900, 900], [-1]):
            with self.assertRaises(ValueError):
                hip_measurements({"hip_guide_rows": rows}, self.source, self.source)

    def test_existing_and_protected_outputs_are_rejected(self):
        self.destination.write_bytes(b"existing")
        with self.assertRaises(FileExistsError):
            process_pose(self.config, self.source, self.raw, self.destination)
        self.assertEqual(self.destination.read_bytes(), b"existing")
        for path in (PIPELINE / "references/pose_b.webp",
                     PIPELINE.parent / "public/art/v3/test/pose_b.webp"):
            with self.assertRaisesRegex(ValueError, "protected art"):
                process_pose(self.config, self.source, self.raw, path)

    def test_audit_detects_tampered_head_and_palette(self):
        process_pose(self.config, self.source, self.raw, self.destination)
        with Image.open(self.destination) as saved:
            tampered = saved.convert("RGB")
        tampered.putpixel((0, 0), PAPER)
        tampered.putpixel((100, 600), (100, 100, 100))
        path = self.folder / "tampered.webp"
        save_new_image(tampered, path)
        report = audit_pose(self.config, self.source, path)
        self.assertFalse(report["valid"])
        self.assertFalse(report["head_exact"])
        self.assertEqual(report["palette"], "invalid")
        with patch("tools.character_poses.load_character", return_value=(self.config, self.source)):
            with patch.object(sys, "argv", ["poses", "audit", "test", str(path)]):
                self.assertEqual(main(), 1)

    def test_review_is_exclusive_embedded_and_respects_motion_lifecycle(self):
        process_pose(self.config, self.source, self.raw, self.destination)
        folder = self.folder / "review"
        review_pose("test", self.source, self.destination, folder)
        document = (folder / "preview.html").read_text()
        self.assertEqual(document.count("data:image/png;base64,"), 2)
        for expected in ("prefers-reduced-motion", "visibilitychange", "pagehide",
                         "cancelAnimationFrame", "type=\"range\""):
            self.assertIn(expected, document)
        with Image.open(folder / "comparison.png") as image:
            self.assertEqual(image.size, (1024, 1024))
            self.assertEqual(image.getpixel((0, 0)), (40, 40, 40))
        with self.assertRaises(FileExistsError):
            review_pose("test", self.source, self.destination, folder)

    def test_source_hash_and_reference_approval_are_enforced(self):
        original = self.folder / "original.webp"
        save_new_image(self.source, original)
        config = {"locked_head_bottom": 384, "references": ["test_pose"],
                  "source_sha256": hashlib.sha256(original.read_bytes()).hexdigest()}
        manifest = self.folder / "manifest.json"
        def write_config():
            manifest.write_text(json.dumps({"character_pose_variants": {
                "characters": {"test": config}}}))
        write_config()
        with patch("tools.character_poses.reference_path", return_value=(original, True)):
            loaded, source = load_character(manifest, "test")
            self.assertEqual(loaded["_source_sha256"], config["source_sha256"])
            self.assertEqual(source.tobytes(), self.source.tobytes())
            config["source_sha256"] = "bad"
            write_config()
            with self.assertRaisesRegex(ValueError, "source_sha256"):
                load_character(manifest, "test")
        with patch("tools.character_poses.reference_path", return_value=(original, False)):
            with self.assertRaisesRegex(ValueError, "unapproved"):
                load_character(manifest, "test")

    def test_polygon_restores_every_protected_pixel_and_keeps_body_above_row_lock(self):
        self.config["head_polygon"] = [[400, 90], [630, 100], [600, 330], [420, 350]]
        report = process_pose(self.config, self.source, self.raw, self.destination)
        mask = protection_mask(self.config)
        with Image.open(self.destination) as saved:
            for old, new, protected in zip(self.source.getdata(), saved.getdata(), mask.getdata()):
                if protected:
                    self.assertEqual(old, new)
            # Inside the old top-row lock but outside the narrower polygon.
            self.assertEqual(saved.getpixel((250, 100)), PAPER)
        self.assertEqual(report["head_protection"], "polygon")
        self.assertEqual(report["head_polygon"], self.config["head_polygon"])
        self.assertTrue(report["head_exact"])

    def test_invalid_polygons_fail_before_output(self):
        for polygon in (None, [], [[1, 1], [2, 2]], [[1, 1], [2, 2], [3, 3]],
                        [[0, 0], [1024, 10], [20, 20]],
                        [[0, 0], [20, 10.5], [20, 20]],
                        [[False, 0], [20, 10], [20, 20]]):
            with self.subTest(polygon=polygon):
                self.config["head_polygon"] = polygon
                with self.assertRaisesRegex(ValueError, "head_polygon"):
                    process_pose(self.config, self.source, self.raw, self.destination)
                self.assertFalse(self.destination.exists())

    def test_polygon_clone_checks_only_outside_mask_and_head_tampering_fails(self):
        self.config["head_polygon"] = [[400, 100], [620, 100], [620, 350], [400, 350]]
        generated = self.source.copy()
        generated.putpixel((500, 150), PAPER)
        generated.save(self.raw)
        with self.assertRaisesRegex(ValueError, "no changed body"):
            process_pose(self.config, self.source, self.raw, self.destination)
        # A body change above locked_head_bottom is enough when outside the polygon.
        generated.putpixel((250, 100), PAPER)
        generated.save(self.raw)
        report = process_pose(self.config, self.source, self.raw, self.destination)
        self.assertEqual(report["changed_body_pixels"], 1)
        with Image.open(self.destination) as saved:
            tampered = saved.convert("RGBA")
        tampered.putpixel((500, 150), (*BLACK, 0))
        path = self.folder / "polygon-tampered.webp"
        save_new_image(tampered, path)
        report = audit_pose(self.config, self.source, path)
        self.assertFalse(report["head_exact"])
        self.assertFalse(report["valid"])


if __name__ == "__main__":
    unittest.main()
