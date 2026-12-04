#!/usr/bin/env python3
"""Склеивает ячейки анимации в спрайт-лист: слева направо, сверху вниз. Ячейки не переразмеряются."""
from __future__ import annotations

import sys

from PIL import Image


def main(argv: list[str]) -> int:
    if len(argv) < 7:
        print("usage: anim_sheet.py OUT.webp COLS ROWS CELL_W CELL_H CELL0 [CELL1 ...]", file=sys.stderr)
        return 2
    out, cols, rows, cw, ch, *cells = argv[1], *map(int, argv[2:6]), *argv[6:]
    if len(cells) > cols * rows:
        print(f"[anim] {len(cells)} cells do not fit a {cols}x{rows} grid", file=sys.stderr)
        return 1
    sheet = Image.new("RGBA", (cols * cw, rows * ch), (0, 0, 0, 0))
    for i, path in enumerate(cells):
        cell = Image.open(path).convert("RGBA")
        if cell.size != (cw, ch):
            print(f"[anim] {path}: size {cell.size}, expected {(cw, ch)}", file=sys.stderr)
            return 1
        alphas = set(cell.getchannel("A").getdata())
        if not alphas <= {0, 255}:
            print(f"[anim] {path}: alpha is not binary", file=sys.stderr)
            return 1
        sheet.paste(cell, ((i % cols) * cw, (i // cols) * ch))
    sheet.save(out, lossless=True)
    print(f"[anim] wrote {out}: {sheet.size[0]}x{sheet.size[1]}, {len(cells)} cells")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
