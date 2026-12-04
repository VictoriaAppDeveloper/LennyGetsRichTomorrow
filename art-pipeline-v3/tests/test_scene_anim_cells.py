"""Scene overlay alignment, source preservation and output safety."""
from __future__ import annotations

import hashlib
import sys
import tempfile
import unittest
from pathlib import Path

from PIL import Image

PIPELINE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PIPELINE))
from tools.common import PROJECT
from tools.scene_anim_cells import INK, PAPER, PINK, normalize_cell, process_laundry, process_phone


class SceneAnimCellsTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory(dir=PIPELINE)
        self.addCleanup(temporary.cleanup)
        self.folder = Path(temporary.name)
        self.raw, self.dest = self.folder / "raw.png", self.folder / "cell.webp"
        self.size = (32, 32)
        self.generated = Image.new("RGBA", self.size)
        self.generated.paste((*INK, 255), (5, 5, 10, 10))
        self.generated.paste((*PINK, 255), (12, 12, 20, 20))
        self.generated.save(self.raw)
        self.mask = Image.new("L", self.size)
        self.mask.paste(255, (6, 6, 24, 24))
        self.clean = Image.new("L", self.size)
        self.clean.paste(255, (8, 8, 18, 22))
        self.fixed = Image.new("L", self.size)
        self.fixed.paste(255, (6, 6, 20, 9))
        self.source = Image.new("RGB", self.size, PAPER)
        self.source.paste(PINK, (8, 8, 18, 22))
        self.source.paste(INK, (6, 6, 20, 9))

    def laundry(self):
        return process_laundry(self.raw, self.dest, self.size, self.source,
                               self.mask, self.clean, self.fixed)

    def test_normalize_whole_canvas_palette_alpha_and_nearest(self):
        image = Image.new("RGBA", (64, 64), (200, 100, 25, 0))
        image.putpixel((12, 14), (10, 8, 9, 128))
        image.putpixel((14, 14), (242, 240, 237, 127))
        image.putpixel((16, 14), (254, 80, 183, 255))
        image.save(self.raw)
        result = normalize_cell(self.raw, (64, 64))
        self.assertEqual(result.getpixel((12, 14)), (*INK, 255))
        self.assertEqual(result.getpixel((14, 14)), (0, 0, 0, 0))
        self.assertEqual(result.getpixel((16, 14)), (*PINK, 255))
        enlarged = normalize_cell(self.raw, (128, 128))
        self.assertEqual(enlarged.getpixel((24, 28)), (*INK, 255))
        self.assertEqual(enlarged.getpixel((25, 29)), (*INK, 255))
        self.assertEqual(enlarged.getpixel((23, 28)), (0, 0, 0, 0))

    def test_phone_only_opaque_black_inside_mask_and_no_crop(self):
        self.generated.putpixel((7, 7), (*INK, 127))
        self.generated.save(self.raw)
        report = process_phone(self.raw, self.dest, self.size, self.mask)
        self.assertTrue(report["valid"])
        self.assertEqual(report["pixelcounts"], {"ink": 15, "paper": 0, "pink": 0})
        self.assertEqual(report["sha256"], hashlib.sha256(self.dest.read_bytes()).hexdigest())
        with Image.open(self.dest) as image:
            image = image.convert("RGBA")
            self.assertEqual(image.getpixel((6, 6)), (*INK, 255))
            for point in ((5, 5), (7, 7), (12, 12), (0, 0)):
                self.assertEqual(image.getpixel(point), (0, 0, 0, 0))

    def test_laundry_fixed_last_and_paper_underlay_erases_old_silhouette(self):
        original = self.source.tobytes()
        report = self.laundry()
        self.assertTrue(report["fixed_exact"] and report["clean_covered"])
        self.assertEqual(original, self.source.tobytes())
        with Image.open(self.dest) as saved:
            image = saved.convert("RGBA")
            self.assertEqual(image.getpixel((9, 20)), (*PAPER, 255))
            self.assertEqual(image.getpixel((15, 15)), (*PINK, 255))
            for before, after, fixed, clean in zip(self.source.getdata(), image.getdata(),
                                                 self.fixed.getdata(), self.clean.getdata()):
                if fixed:
                    self.assertEqual(after, (*before, 255))
                if clean:
                    self.assertEqual(after[3], 255)
            self.assertEqual(image.getpixel((0, 0)), (0, 0, 0, 0))

    def test_phone_whole_overlay_placement_preserves_stroke_and_rejects_canvas_clipping(self):
        report = process_phone(self.raw, self.dest, self.size, self.mask, offset=(2, 1))
        self.assertEqual(report["placement"], [2, 1])
        self.assertEqual(report["pixelcounts"]["ink"], 25)
        self.assertEqual(report["input_ink_pixels"], 25)
        with Image.open(self.dest) as image:
            self.assertEqual(image.convert("RGBA").getpixel((7, 6)), (*INK, 255))
            self.assertEqual(image.convert("RGBA").getpixel((6, 6)), (0, 0, 0, 0))
        for offset in ((65, 0), (0.5, 0), (-4, 0)):
            rejected = self.folder / "rejected.webp"
            with self.assertRaises(ValueError):
                process_phone(self.raw, rejected, self.size, self.mask, offset=offset)
            self.assertFalse(rejected.exists())

    def test_laundry_generated_paper_becomes_pink_but_source_peg_hole_stays_paper(self):
        self.generated.putpixel((15, 15), (*PAPER, 255))
        self.generated.putpixel((8, 7), (*PAPER, 255))
        self.generated.save(self.raw)
        self.source.putpixel((8, 7), PAPER)
        report = self.laundry()
        self.assertTrue(report["fixed_exact"])
        with Image.open(self.dest) as saved:
            image = saved.convert("RGBA")
            self.assertEqual(image.getpixel((15, 15)), (*PINK, 255))
            self.assertEqual(image.getpixel((8, 7)), (*PAPER, 255))
            self.assertEqual(image.getpixel((9, 20)), (*PAPER, 255))
            self.assertEqual(image.getpixel((0, 0)), (0, 0, 0, 0))

    def test_phone_contour_registers_to_common_bounds_with_limited_scale(self):
        report = process_phone(self.raw, self.dest, self.size, self.mask,
                               target_box=(8, 8, 14, 14))
        self.assertEqual(report["registered_ink_pixels"], 36)
        self.assertEqual(report["pixelcounts"]["ink"], 36)
        with Image.open(self.dest) as saved:
            self.assertEqual(saved.getchannel("A").getbbox(), (8, 8, 14, 14))
        for box in ((0, 0, 6, 6), (8, 8, 20, 20), (8, 8, 8, 14)):
            rejected = self.folder / "rejected.webp"
            with self.assertRaises(ValueError):
                process_phone(self.raw, rejected, self.size, self.mask, target_box=box)
            self.assertFalse(rejected.exists())

    def test_masks_aspect_and_blank_raw_rejected_before_save(self):
        bad_masks = [Image.new("RGB", self.size), Image.new("L", (16, 16)),
                     Image.new("L", self.size), Image.new("L", self.size, 127),
                     Image.new("L", self.size, 255)]
        for mask in bad_masks:
            with self.subTest(mask=mask):
                with self.assertRaises(ValueError):
                    process_phone(self.raw, self.dest, self.size, mask)
                self.assertFalse(self.dest.exists())
        for field in ("mask", "clean", "fixed"):
            original = getattr(self, field)
            setattr(self, field, bad_masks[-1])
            with self.assertRaises(ValueError):
                self.laundry()
            setattr(self, field, original)
        Image.new("RGBA", (32, 16)).save(self.raw)
        with self.assertRaisesRegex(ValueError, "aspect"):
            normalize_cell(self.raw, self.size)
        Image.new("RGBA", self.size).save(self.raw)
        with self.assertRaisesRegex(ValueError, "pink"):
            self.laundry()
        with self.assertRaisesRegex(ValueError, "black"):
            process_phone(self.raw, self.dest, self.size, self.mask)
        self.assertFalse(self.dest.exists())

    def test_laundry_enclosed_alpha_void_and_detached_ink_ring_become_pink(self):
        self.generated = Image.new("RGBA", self.size)
        self.generated.paste((*INK, 255), (6, 6, 24, 24))
        self.generated.paste((*PINK, 255), (7, 7, 23, 23))
        self.generated.paste((*INK, 255), (11, 11, 21, 21))
        self.generated.paste((0, 0, 0, 0), (12, 12, 20, 20))
        self.generated.save(self.raw)
        self.source.putpixel((8, 7), PAPER)
        report = self.laundry()
        self.assertTrue(report["fixed_exact"])
        with Image.open(self.dest) as saved:
            image = saved.convert("RGBA")
            for x in range(11, 21):
                for y in range(11, 21):
                    self.assertEqual(image.getpixel((x, y)), (*PINK, 255))
            self.assertEqual(image.getpixel((6, 15)), (*INK, 255))
            self.assertEqual(image.getpixel((23, 15)), (*INK, 255))
            self.assertEqual(image.getpixel((8, 7)), (*PAPER, 255))
            self.assertEqual(image.getpixel((5, 15)), (0, 0, 0, 0))
            self.assertEqual(image.getpixel((15, 24)), (0, 0, 0, 0))

    def test_laundry_cleanup_rejects_unbounded_canvas(self):
        with self.assertRaisesRegex(ValueError, "1M pixel limit"):
            process_laundry(self.raw, self.dest, (1001, 1000), self.source,
                            self.mask, self.clean, self.fixed)
        self.assertFalse(self.dest.exists())

    def test_exclusive_write_and_public_reference_guards(self):
        process_phone(self.raw, self.dest, self.size, self.mask)
        before = self.dest.read_bytes()
        with self.assertRaises(FileExistsError):
            process_phone(self.raw, self.dest, self.size, self.mask)
        self.assertEqual(before, self.dest.read_bytes())
        for destination in (PROJECT / "public" / "cell.webp", PIPELINE / "references" / "cell.webp"):
            with self.assertRaisesRegex(ValueError, "protected"):
                process_phone(self.raw, destination, self.size, self.mask)
            with self.assertRaisesRegex(ValueError, "protected"):
                process_laundry(self.raw, destination, self.size, self.source,
                                self.mask, self.clean, self.fixed)


if __name__ == "__main__":
    unittest.main()
