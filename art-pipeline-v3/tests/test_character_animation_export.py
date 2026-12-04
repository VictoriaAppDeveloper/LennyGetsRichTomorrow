"""Approval, integrity and coordinate checks for runtime actor metadata."""
from __future__ import annotations

import hashlib
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

PIPELINE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PIPELINE))
from tools.character_animation_export import character_animation_entries


class CharacterAnimationExportTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(dir=PIPELINE)
        self.addCleanup(self.temporary.cleanup)
        self.project = Path(self.temporary.name)
        folder = self.project / "public/art/v3/lyokha"
        folder.mkdir(parents=True)
        self.face_path = folder / "face_anim.webp"
        self.face_path.write_bytes(b"validated-face-fixture")
        self.face = {"status": "ready", "center": [570, 230],
                     "output": "public/art/v3/lyokha/face_anim.webp",
                     "output_sha256": hashlib.sha256(self.face_path.read_bytes()).hexdigest(),
                     "visual_approval": {"record": "accepted"},
                     "poster": {"mouth": "mouth_rest_closed"}}
        self.pose = {"id": "lyokha_pose_b", "status": "review",
                     "path": "public/art/v3/lyokha/pose_b.webp"}
        self.data = {"assets": [self.pose],
                     "character_animations": {"characters": {"lyokha": self.face}}}

    def test_drafts_are_never_exposed_or_requested_from_disk(self):
        self.face["status"] = "review"
        with patch("tools.character_animation_export.validate_image") as validate:
            self.assertEqual(character_animation_entries(self.data, self.project), {})
            validate.assert_not_called()

    def test_approved_atlas_has_correct_bottom_left_box_without_draft_pose(self):
        with patch("tools.character_animation_export.validate_image", return_value=[]):
            exported = character_animation_entries(self.data, self.project)["lyokha"]
        self.assertNotIn("poseB", exported)
        self.assertEqual(exported["face"]["box"], [410 / 1024, 1658 / 2048, 320 / 1024, 320 / 2048])
        self.assertEqual(exported["face"]["posterMouth"], 4)
        self.assertEqual(exported["face"]["url"], "/art/v3/lyokha/face_anim.webp")

    def test_missing_approval_corruption_and_unregistered_published_pose_fail(self):
        with patch("tools.character_animation_export.validate_image", return_value=[]):
            self.face["visual_approval"] = None
            with self.assertRaisesRegex(ValueError, "approval"):
                character_animation_entries(self.data, self.project)
            self.face["visual_approval"] = {"record": "accepted"}
            self.face_path.write_bytes(b"changed")
            with self.assertRaisesRegex(ValueError, "hash differs"):
                character_animation_entries(self.data, self.project)
            self.face["status"] = "review"
            self.pose["status"] = "ready"
            with self.assertRaisesRegex(ValueError, "registration checks"):
                character_animation_entries(self.data, self.project)

    def test_gesture_draft_is_excluded_and_published_gesture_requires_approval_and_body_lock(self):
        self.face["status"] = "review"
        gesture = {"id": "lyokha_pose_gesture", "status": "review",
                   "path": "public/art/v3/lyokha/pose_gesture.webp"}
        self.data["assets"].append(gesture)
        with patch("tools.character_animation_export.validate_image") as validate:
            self.assertEqual(character_animation_entries(self.data, self.project), {})
            validate.assert_not_called()
            gesture["status"] = "ready"
            with self.assertRaisesRegex(ValueError, "gesture lacks approval"):
                character_animation_entries(self.data, self.project)
            gesture["visual_approval"] = {"record": "accepted"}
            gesture["candidate_validation"] = {"head_exact": True, "sha256": "fixture"}
            with self.assertRaisesRegex(ValueError, "registration checks"):
                character_animation_entries(self.data, self.project)
            validate.assert_not_called()

    def test_approved_gesture_exports_exact_url_and_detects_changed_file(self):
        self.face["status"] = "review"
        path = self.face_path.with_name("pose_gesture.webp")
        path.write_bytes(b"validated-gesture-fixture")
        gesture = {"id": "lyokha_pose_gesture", "status": "ready",
                   "path": "public/art/v3/lyokha/pose_gesture.webp",
                   "visual_approval": {"record": "accepted"},
                   "candidate_validation": {"head_exact": True, "body_exact": True,
                       "sha256": hashlib.sha256(path.read_bytes()).hexdigest()}}
        self.data["assets"].append(gesture)
        with patch("tools.character_animation_export.validate_image", return_value=[]):
            exported = character_animation_entries(self.data, self.project)["lyokha"]
            self.assertEqual(exported["poseGesture"], "/art/v3/lyokha/pose_gesture.webp")
            self.assertNotIn("face", exported)
            self.assertNotIn("poseB", exported)
            path.write_bytes(b"corrupted-gesture")
            with self.assertRaisesRegex(ValueError, "hash differs"):
                character_animation_entries(self.data, self.project)


if __name__ == "__main__":
    unittest.main()
