"""Preservation and candidate-output safety for generated arm gestures."""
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
from tools.character_gestures import (
    SIZE, audit_gesture, build_gesture, gesture_masks, load_character, main, process_gesture,
)
from tools.common import save_new_image

GREEN, BLACK, PAPER = (0, 255, 0), (12, 12, 12), (244, 243, 238)


class CharacterGesturesTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(dir=PIPELINE)
        self.addCleanup(self.temporary.cleanup)
        self.folder = Path(self.temporary.name)
        self.source = Image.new("RGB", SIZE, GREEN)
        self.source.paste(BLACK, (400, 100, 620, 1900))
        self.source.paste(PAPER, (450, 200, 550, 250))
        self.config = {"_source_sha256": "fixture", "head_polygon": [
            [400, 90], [630, 90], [630, 350], [400, 350]], "edit_polygons": [
                [[200, 100], [500, 100], [500, 800], [200, 800]],
                [[700, 400], [900, 400], [900, 800], [700, 800]]]}
        self.raw, self.destination = self.folder / "raw.png", self.folder / "pose_gesture.webp"
        self.generated = Image.new("RGB", SIZE, PAPER)
        self.generated.save(self.raw)

    def test_union_edits_and_exact_preservation_for_rgb_and_rgba(self):
        editable, protected = gesture_masks(self.config)
        for mode in ("RGB", "RGBA"):
            with self.subTest(mode=mode):
                source = self.source.convert(mode)
                original_bytes = source.tobytes()
                result = build_gesture(source, self.generated, self.config)
                self.assertEqual(source.tobytes(), original_bytes)
                for before, after, allowed, head in zip(source.getdata(), result.getdata(),
                                                       editable.getdata(), protected.getdata()):
                    if not allowed or head:
                        self.assertEqual(before, after)
                self.assertEqual(result.getpixel((250, 100))[:3], PAPER)
                self.assertEqual(result.getpixel((750, 500))[:3], PAPER)
                self.assertEqual(result.getpixel((600, 700))[:3], BLACK)

    def test_process_and_hashes_leave_source_and_raw_unchanged(self):
        original = self.source.tobytes(), self.raw.read_bytes()
        report = process_gesture(self.config, self.source, self.raw, self.destination)
        self.assertTrue(report["valid"])
        self.assertTrue(report["head_exact"])
        self.assertTrue(report["body_exact"])
        self.assertGreater(report["changed_arm_pixels"], 0)
        self.assertEqual(report["candidate_sha256"], hashlib.sha256(self.destination.read_bytes()).hexdigest())
        self.assertEqual(original, (self.source.tobytes(), self.raw.read_bytes()))

    def test_invalid_masks_fail_before_writing(self):
        invalid = (None, [], [[1, 1], [2, 2]], [[1, 1], [2, 2], [3, 3]],
                   [[0, 0], [1024, 0], [1, 1]], [[0, 0], [10.5, 1], [1, 10]],
                   [[False, 0], [10, 1], [1, 10]])
        for field in ("head_polygon", "edit_polygons"):
            for polygon in invalid:
                with self.subTest(field=field, polygon=polygon):
                    config = dict(self.config)
                    config[field] = [polygon] if field == "edit_polygons" else polygon
                    with self.assertRaises(ValueError):
                        process_gesture(config, self.source, self.raw, self.destination)
                    self.assertFalse(self.destination.exists())
        config = dict(self.config, edit_polygons=[self.config["head_polygon"]])
        with self.assertRaisesRegex(ValueError, "no editable pixels"):
            gesture_masks(config)

    def test_outside_head_alpha_size_and_palette_tampering_are_rejected(self):
        valid = build_gesture(self.source, self.generated, self.config)
        for name, point, color in (("body", (500, 1000), PAPER),
                                   ("head", (500, 150), PAPER),
                                   ("head-alpha", (500, 150), (*BLACK, 0)),
                                   ("palette", (250, 500), (90, 90, 90))):
            with self.subTest(name=name):
                candidate = valid.convert("RGBA")
                candidate.putpixel(point, color if len(color) == 4 else (*color, 255))
                path = self.folder / f"{name}.webp"
                save_new_image(candidate, path)
                report = audit_gesture(self.config, self.source, path)
                self.assertFalse(report["valid"])
                if name.startswith("head"):
                    self.assertFalse(report["head_exact"])
                if name != "palette":
                    self.assertFalse(report["body_exact"])
        path = self.folder / "small.webp"
        save_new_image(valid.resize((512, 1024)), path)
        self.assertFalse(audit_gesture(self.config, self.source, path)["valid"])
        path = self.folder / "no-key.webp"
        save_new_image(Image.new("RGB", SIZE, PAPER), path)
        self.assertIn("green key missing", audit_gesture(self.config, self.source, path)["errors"])

    def test_no_arm_changes_aspect_and_output_guards(self):
        self.source.save(self.raw)
        with self.assertRaisesRegex(ValueError, "no changed arm"):
            process_gesture(self.config, self.source, self.raw, self.destination)
        Image.new("RGB", (1024, 1024), GREEN).save(self.raw)
        with self.assertRaisesRegex(ValueError, "aspect ratio"):
            process_gesture(self.config, self.source, self.raw, self.destination)
        self.assertFalse(self.destination.exists())
        self.destination.write_bytes(b"existing")
        with self.assertRaises(FileExistsError):
            process_gesture(self.config, self.source, self.raw, self.destination)
        self.assertEqual(self.destination.read_bytes(), b"existing")
        for path in (PIPELINE / "references/gesture.webp", PIPELINE.parent / "public/art/gesture.webp"):
            with self.assertRaisesRegex(ValueError, "protected art"):
                process_gesture(self.config, self.source, self.raw, path)

    def test_only_gesture_local_approved_hash_pinned_source_is_loaded(self):
        path, manifest = self.folder / "source.webp", self.folder / "manifest.json"
        save_new_image(self.source, path)
        config = dict(self.config, references=["test_pose"],
                      source_sha256=hashlib.sha256(path.read_bytes()).hexdigest())
        def write():
            manifest.write_text(json.dumps({"character_gestures": {"characters": {"test": config}}}))
        write()
        with patch("tools.character_gestures.reference_path", return_value=(path, True)):
            loaded, source = load_character(manifest, "test")
            self.assertEqual(loaded["_source_sha256"], config["source_sha256"])
            self.assertEqual(source.tobytes(), self.source.tobytes())
            config["source_sha256"] = "0" * 64
            write()
            with self.assertRaisesRegex(ValueError, "source_sha256"):
                load_character(manifest, "test")
        with patch("tools.character_gestures.reference_path", return_value=(path, False)):
            with self.assertRaisesRegex(ValueError, "unapproved"):
                load_character(manifest, "test")

    def test_cli_returns_failure_for_audit_rejection(self):
        save_new_image(self.source, self.destination)
        with patch("tools.character_gestures.load_character", return_value=(self.config, self.source)):
            with patch.object(sys, "argv", ["gestures", "audit", "test", str(self.destination)]):
                self.assertEqual(main(), 1)


if __name__ == "__main__":
    unittest.main()
