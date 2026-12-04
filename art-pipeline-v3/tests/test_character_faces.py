"""Pixel-level regression checks for candidate character feature overlays."""
from __future__ import annotations

import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from PIL import Image

PIPELINE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PIPELINE))
from tools.character_faces import (
    CELLS, PAPER, SIZE, assemble_cells, build_cell, candidate_destination, check_cell,
    load_character, main, register_ink, register_parts,
)
from tools.common import save_new_image

REGIONS = [[120, 120, 200, 145]]


class CharacterFacesTests(unittest.TestCase):
    def setUp(self):
        self.source = Image.new("RGBA", (SIZE, SIZE), PAPER)
        self.source.paste((12, 12, 12, 255), (130, 125, 190, 130))
        self.raw = Image.new("RGBA", (SIZE, SIZE))
        self.raw.paste((12, 12, 12, 255), (140, 135, 180, 138))
        self.sheet_raw = self.raw.copy()
        self.sheet_raw.paste((12, 12, 12, 255), (145, 180, 175, 183))
        self.config = {
            "regions": {"eyes": REGIONS, "mouth": [[130, 170, 190, 200]]},
            "states": [{"id": f"state_{index}", "cell": index,
                        "preserve_source": index in (0, 4)} for index in sorted(CELLS)],
        }

    def test_opaque_underlay_erases_old_lines_without_touching_other_features(self):
        cell = build_cell(self.source, self.raw, REGIONS)
        composite = Image.alpha_composite(self.source, cell)
        self.assertEqual(composite.getpixel((135, 127)), PAPER)
        self.assertEqual(composite.getpixel((150, 136)), (12, 12, 12, 255))
        self.assertEqual(cell.getpixel((119, 127))[3], 0)
        self.assertEqual(composite.getpixel((119, 127)), self.source.getpixel((119, 127)))
        self.assertEqual(cell.getpixel((200, 127))[3], 0)

    def test_neutral_overlay_preserves_pose_exactly(self):
        cell = build_cell(self.source, self.raw, REGIONS, preserve_source=True)
        check_cell(cell, self.source, self.config, self.config["states"][0])
        self.assertEqual(Image.alpha_composite(self.source, cell).tobytes(), self.source.tobytes())
        self.assertEqual(cell.getpixel((150, 136)), PAPER)

    def test_protected_glasses_pixels_restore_original(self):
        protected = [[140, 120, 145, 145]]
        cell = build_cell(self.source, self.raw, REGIONS, preserve_regions=protected)
        self.assertEqual(cell.getpixel((142, 127)), self.source.getpixel((142, 127)))
        self.assertEqual(cell.getpixel((150, 127)), PAPER)
        self.config["preserve_regions"] = protected
        check_cell(cell, self.source, self.config, self.config["states"][1])

    def test_protected_frame_without_new_eye_is_rejected(self):
        protected = [[140, 120, 145, 145]]
        self.config["preserve_regions"] = protected
        frame_only = build_cell(self.source, Image.new("RGBA", (SIZE, SIZE)), REGIONS,
                                preserve_regions=protected)
        self.assertEqual(frame_only.getpixel((142, 127)), (12, 12, 12, 255))
        with self.assertRaisesRegex(ValueError, "no visible black ink"):
            check_cell(frame_only, self.source, self.config, self.config["states"][1])
        real_eye = build_cell(self.source, self.raw, REGIONS, preserve_regions=protected)
        self.assertEqual(real_eye.getpixel((150, 136)), (12, 12, 12, 255))
        check_cell(real_eye, self.source, self.config, self.config["states"][1])
        self.config["preserve_regions"] = REGIONS
        no_editable = build_cell(self.source, self.raw, REGIONS, preserve_regions=REGIONS)
        with self.assertRaisesRegex(ValueError, "no editable feature region"):
            check_cell(no_editable, self.source, self.config, self.config["states"][1])

    def test_ink_registration_fits_target_and_preserves_paper_teeth(self):
        raw = Image.new("RGBA", (SIZE, SIZE))
        raw.paste((12, 12, 12, 255), (40, 60, 80, 80))
        raw.paste(PAPER, (50, 65, 70, 75))
        registered = register_ink(raw, [140, 174, 180, 194], self.config["regions"]["mouth"])
        self.assertEqual(registered.getchannel("A").getbbox(), (140, 174, 180, 194))
        self.assertEqual(registered.getpixel((160, 184)), PAPER)
        self.assertEqual(registered.getpixel((140, 174)), (12, 12, 12, 255))
        smaller = register_ink(raw, [150, 178, 170, 188], self.config["regions"]["mouth"])
        self.assertEqual(smaller.getchannel("A").getbbox(), (150, 178, 170, 188))
        self.assertEqual(smaller.getpixel((160, 183)), PAPER)

    def test_ink_registration_preserves_aspect_ratio_and_rejects_clipping(self):
        registered = register_ink(self.raw, [140, 174, 180, 194],
                                  self.config["regions"]["mouth"])
        self.assertEqual(registered.getchannel("A").getbbox(), (140, 182, 180, 185))
        with self.assertRaisesRegex(ValueError, "one-pixel margin"):
            register_ink(self.raw, [130, 174, 180, 194], self.config["regions"]["mouth"])
        invisible = Image.new("RGBA", (SIZE, SIZE), (12, 12, 12, 0))
        with self.assertRaisesRegex(ValueError, "no visible black ink"):
            register_ink(invisible, [140, 174, 180, 194], self.config["regions"]["mouth"])

    def test_parts_register_both_eyes_independently_without_clipping(self):
        raw = Image.new("RGBA", (SIZE, SIZE))
        raw.paste((12, 12, 12, 255), (20, 30, 80, 70))
        raw.paste((12, 12, 12, 255), (260, 240, 280, 280))
        regions = [[120, 90, 175, 130], [190, 95, 220, 130]]
        parts = [{"source_box": [4, 4, 180, 316], "target": [128, 94, 171, 126]},
                 {"source_box": [180, 4, 316, 316], "target": [196, 100, 212, 124]}]
        registered = register_parts(raw, parts, regions)
        self.assertEqual(registered.crop((0, 0, 180, 320)).getchannel("A").getbbox(),
                         (128, 95, 171, 124))
        self.assertEqual(registered.crop((180, 0, 320, 320)).getchannel("A").getbbox(),
                         (18, 100, 30, 124))
        config = {"regions": {"eyes": regions}, "states": []}
        cell = build_cell(self.source, registered, regions)
        check_cell(cell, self.source, config, {"id": "eyes_squint", "cell": 1})
        for x, y in ((128, 95), (170, 123), (198, 100), (209, 123)):
            self.assertEqual(cell.getpixel((x, y)), (12, 12, 12, 255))
        with self.assertRaisesRegex(ValueError, "source_box"):
            register_parts(raw, [{"source_box": [-1, 0, 180, 320], "target": parts[0]["target"]}], regions)
        with self.assertRaisesRegex(ValueError, "no visible black ink"):
            register_parts(raw, [{"source_box": [100, 100, 150, 150], "target": parts[0]["target"]}], regions)

    def test_registration_rejects_sparse_ink_disappearing_during_resize(self):
        raw = Image.new("RGBA", (SIZE, SIZE), PAPER)
        for point in ((10, 10), (309, 309)):
            raw.putpixel(point, (12, 12, 12, 255))
        target, regions = [149, 187, 183, 194], [[140, 180, 190, 200]]
        with self.assertRaisesRegex(ValueError, "lost all visible black ink"):
            register_ink(raw, target, regions)
        with self.assertRaisesRegex(ValueError, "lost all visible black ink"):
            register_parts(raw, [{"source_box": [0, 0, SIZE, SIZE], "target": target}], regions)

    def test_changed_opaque_paper_replacement_is_rejected(self):
        blank = build_cell(self.source, Image.new("RGBA", (SIZE, SIZE)), REGIONS)
        with self.assertRaisesRegex(ValueError, "no visible black ink"):
            check_cell(blank, self.source, self.config, self.config["states"][1])
        blank.putpixel((150, 130), (12, 12, 12, 0))
        with self.assertRaises(ValueError):
            check_cell(blank, self.source, self.config, self.config["states"][1])

    def test_invalid_masks_and_pixels_fail(self):
        for rect in ([[3, 10, 30, 40]], [[10, 10, 317, 40]], [[20, 10, 20, 30]]):
            with self.subTest(rect=rect), self.assertRaises(ValueError):
                build_cell(self.source, self.raw, rect)
        cell = build_cell(self.source, self.raw, REGIONS)
        for pixel in ((12, 12, 12, 128), (40, 40, 40, 255)):
            broken = cell.copy()
            broken.putpixel((140, 130), pixel)
            with self.assertRaises(ValueError):
                check_cell(broken, self.source, self.config, self.config["states"][1])
        cell.putpixel((10, 10), PAPER)
        with self.assertRaisesRegex(ValueError, "outside feature mask"):
            check_cell(cell, self.source, self.config, self.config["states"][1])

    def test_missing_state_is_not_fabricated(self):
        with tempfile.TemporaryDirectory(dir=PIPELINE) as temporary:
            with self.assertRaises(FileNotFoundError):
                assemble_cells(self.config, self.source, Path(temporary))

    def test_sheet_preserves_slot_three_and_exact_cell_positions(self):
        with tempfile.TemporaryDirectory(dir=PIPELINE) as temporary:
            folder = Path(temporary)
            for state in self.config["states"]:
                regions = self.config["regions"]["eyes" if state["cell"] < 4 else "mouth"]
                cell = build_cell(self.source, self.sheet_raw, regions, state["preserve_source"])
                save_new_image(cell, folder / f"{state['id']}.webp")
            sheet = assemble_cells(self.config, self.source, folder)
            self.assertEqual(sheet.size, (1280, 960))
            self.assertIsNone(sheet.crop((960, 0, 1280, 320)).getchannel("A").getbbox())
            self.assertEqual(sheet.getpixel((320 + 150, 136)), (12, 12, 12, 255))
            self.assertEqual(sheet.getpixel((130, 320 + 170)), PAPER)
            self.assertIsNone(sheet.crop((0, 0, 1280, 4)).getchannel("A").getbbox())

    def test_changed_neutral_and_underlay_holes_are_rejected(self):
        cell = build_cell(self.source, self.raw, REGIONS, True)
        cell.putpixel((150, 127), PAPER)
        with self.assertRaisesRegex(ValueError, "original feature differs"):
            check_cell(cell, self.source, self.config, self.config["states"][0])
        cell = build_cell(self.source, self.raw, REGIONS)
        cell.putpixel((150, 127), (0, 0, 0, 0))
        with self.assertRaisesRegex(ValueError, "underlay is incomplete"):
            check_cell(cell, self.source, self.config, self.config["states"][1])

    def test_cli_assembly_audit_detects_tampered_empty_slot(self):
        with tempfile.TemporaryDirectory(dir=PIPELINE) as temporary:
            folder = Path(temporary)
            for state in self.config["states"]:
                regions = self.config["regions"]["eyes" if state["cell"] < 4 else "mouth"]
                save_new_image(build_cell(self.source, self.sheet_raw, regions, state["preserve_source"]),
                               folder / f"{state['id']}.webp")
            with patch("tools.character_faces.load_character", return_value=(self.config, self.source)):
                for command in ("assemble", "audit"):
                    with patch.object(sys, "argv", ["faces", command, "test", str(folder)]):
                        self.assertEqual(main(), 0)
                self.assertTrue(json.loads((folder / "audit.json").read_text())["valid"])
                with patch.object(sys, "argv", ["faces", "assemble", "test", str(folder)]):
                    with self.assertRaises(SystemExit):
                        main()
                sheet_path = folder / "face_anim.webp"
                with Image.open(sheet_path) as saved:
                    sheet = saved.convert("RGBA")
                sheet.putpixel((1000, 100), PAPER)
                sheet.save(sheet_path, lossless=True, exact=True)
                with patch.object(sys, "argv", ["faces", "audit", "test", str(folder)]):
                    with self.assertRaises(SystemExit):
                        main()

    def test_missing_configuration_fails(self):
        with tempfile.TemporaryDirectory(dir=PIPELINE) as temporary:
            manifest = Path(temporary) / "manifest.json"
            manifest.write_text(json.dumps({}))
            with self.assertRaisesRegex(ValueError, "config"):
                load_character(manifest, "gosha")

    def test_candidate_tools_cannot_write_published_art_or_references(self):
        for path in (PIPELINE.parent / "public/art/v3/gosha/face_anim.webp",
                     PIPELINE / "references/gosha.png"):
            with self.assertRaisesRegex(ValueError, "protected art"):
                candidate_destination(path)

    def test_cli_requires_square_raw_and_never_overwrites(self):
        with tempfile.TemporaryDirectory(dir=PIPELINE) as temporary:
            folder = Path(temporary)
            raw, destination = folder / "raw.png", folder / "cell.webp"
            Image.new("RGBA", (640, 320), PAPER).save(raw)
            args = ["character_faces", "process", "test", "state_1", str(raw), str(destination)]
            with patch("tools.character_faces.load_character", return_value=(self.config, self.source)):
                with patch.object(sys, "argv", args), self.assertRaises(SystemExit):
                    main()
                self.assertFalse(destination.exists())
                self.raw.save(raw)
                with patch.object(sys, "argv", args):
                    self.assertEqual(main(), 0)
                before = destination.read_bytes()
                with patch.object(sys, "argv", args), self.assertRaises(SystemExit):
                    main()
                self.assertEqual(destination.read_bytes(), before)

    def test_cli_applies_state_registration_and_ignores_it_for_original(self):
        with tempfile.TemporaryDirectory(dir=PIPELINE) as temporary:
            folder = Path(temporary)
            raw = folder / "raw.png"
            Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0)).save(raw)
            self.config["states"][0]["ink_target"] = [0, 0, 0, 0]
            self.config["states"][1]["ink_target"] = [140, 124, 180, 140]
            with patch("tools.character_faces.load_character", return_value=(self.config, self.source)):
                with patch.object(sys, "argv", ["faces", "process", "test", "state_0",
                                               str(raw), str(folder / "original.webp")]):
                    self.assertEqual(main(), 0)
                shifted = Image.new("RGBA", (SIZE, SIZE))
                shifted.paste((12, 12, 12, 255), (20, 20, 60, 30))
                shifted.save(raw)
                with patch.object(sys, "argv", ["faces", "process", "test", "state_1",
                                               str(raw), str(folder / "registered.webp")]):
                    self.assertEqual(main(), 0)
                with Image.open(folder / "registered.webp") as cell:
                    self.assertEqual(cell.getpixel((150, 130)), (12, 12, 12, 255))
                    self.assertEqual(cell.getpixel((20, 20))[3], 0)
                self.config["states"][1]["ink_parts"] = []
                with patch.object(sys, "argv", ["faces", "process", "test", "state_1",
                                               str(raw), str(folder / "conflict.webp")]):
                    with self.assertRaises(SystemExit):
                        main()
                self.assertFalse((folder / "conflict.webp").exists())


if __name__ == "__main__":
    unittest.main()
