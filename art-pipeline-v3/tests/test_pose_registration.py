"""Pixel-exact checks for offline body registration of generated candidates."""
from __future__ import annotations

import sys
import unittest
from pathlib import Path

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from tools.pose_registration import KEY, SIZE, register_body

BLACK, PAPER, PINK = (12, 12, 12), (244, 243, 238), (255, 79, 184)


class PoseRegistrationTests(unittest.TestCase):
    def setUp(self):
        self.source = Image.new("RGB", SIZE, KEY)
        self.source.paste(BLACK, (400, 0, 600, SIZE[1]))
        self.source.paste(PAPER, (450, 100, 550, 1900))
        self.source.paste(PINK, (470, 900, 500, 1100))

    def test_plateau_exact_both_directions_and_padding(self):
        original = self.source.tobytes()
        for dx in (-64, -23, 23, 64):
            with self.subTest(dx=dx):
                result = register_body(self.source, dx)
                expected = Image.new("RGB", (SIZE[0], 451), KEY)
                expected.paste(self.source.crop((0, 800, SIZE[0], 1251)), (dx, 0))
                self.assertEqual(result.crop((0, 800, SIZE[0], 1251)).tobytes(),
                                 expected.tobytes())
                padding = ((0, 1000, dx, 1001) if dx > 0
                           else (SIZE[0] + dx, 1000, SIZE[0], 1001))
                self.assertEqual(result.crop(padding).getcolors(), [(abs(dx), KEY)])
                self.assertEqual(result.mode, "RGB")
                self.assertEqual(set(result.getdata()), set(self.source.getdata()))
                for box in ((0, 0, 1024, 501), (0, 1700, 1024, 2048)):
                    self.assertEqual(result.crop(box).tobytes(), self.source.crop(box).tobytes())
        self.assertEqual(self.source.tobytes(), original)

    def test_default_ramps_are_smooth_monotonic_and_symmetric(self):
        marker = Image.new("RGB", SIZE, KEY)
        marker.paste(BLACK, (500, 0, 501, SIZE[1]))
        for dx in (-64, 64):
            result = register_body(marker, dx)
            offsets = [next(x for x in range(430, 570)
                            if result.getpixel((x, y)) == BLACK) - 500
                       for y in range(SIZE[1])]
            self.assertLessEqual(max(abs(b - a) for a, b in zip(offsets, offsets[1:])), 1)
            self.assertEqual(offsets[500], 0)
            self.assertEqual(offsets[800:1251], [dx] * 451)
            self.assertEqual(offsets[1700], 0)
            sign = 1 if dx > 0 else -1
            self.assertTrue(all(sign * a <= sign * b
                                for a, b in zip(offsets[500:800], offsets[501:801])))
            self.assertTrue(all(sign * a >= sign * b
                                for a, b in zip(offsets[1250:1700], offsets[1251:1701])))

    def test_zero_copy_and_plateau_round_trip(self):
        result = register_body(self.source, 0)
        self.assertIsNot(result, self.source)
        self.assertEqual(result.tobytes(), self.source.tobytes())
        restored = register_body(register_body(self.source, 31), -31)
        self.assertEqual(restored.crop((64, 800, 960, 1251)).tobytes(),
                         self.source.crop((64, 800, 960, 1251)).tobytes())

    def test_invalid_inputs_are_rejected(self):
        for dx in (True, 1.5, "1", None, -65, 65):
            with self.subTest(dx=dx), self.assertRaisesRegex(ValueError, "dx"):
                register_body(self.source, dx)
        for profile in ((-1, 800, 1250, 1700), (500, 500, 1250, 1700),
                        (500, 1251, 1250, 1700), (500, 800, 1700, 1700),
                        (500, 800, 1250, 2049), (False, 800, 1250, 1700),
                        (500, 800.0, 1250, 1700)):
            with self.subTest(profile=profile), self.assertRaisesRegex(ValueError, "profile"):
                register_body(self.source, 1, *profile)
        for image in (None, Image.new("RGB", (10, 10)), self.source.convert("RGBA"),
                      self.source.convert("P")):
            with self.subTest(image=image), self.assertRaisesRegex(ValueError, "RGB"):
                register_body(image, 1)

    def test_clipping_rejected_without_mutation(self):
        for dx, x in ((64, 1023), (-64, 0)):
            source = self.source.copy()
            source.putpixel((x, 1000), PAPER)
            original = source.tobytes()
            with self.subTest(dx=dx), self.assertRaisesRegex(ValueError, "clip.*1000"):
                register_body(source, dx)
            self.assertEqual(source.tobytes(), original)

    def test_custom_profile_allows_single_plateau_row_and_canvas_end(self):
        result = register_body(self.source, 4, 0, 800, 800, SIZE[1])
        self.assertEqual(result.getpixel((404, 800)), BLACK)
        self.assertEqual(result.getpixel((400, 800)), KEY)
        self.assertEqual(result.crop((0, 0, 1024, 1)).tobytes(),
                         self.source.crop((0, 0, 1024, 1)).tobytes())


if __name__ == "__main__":
    unittest.main()
