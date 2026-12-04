#!/usr/bin/env python3
"""Процедурные черновики спрайт-листов (дым, пар, звон, график): три краски, бинарная альфа.

Это не утверждённый арт, а заготовки, чтобы увидеть анимацию в движке. Формат и размеры — `animated-art-spec.md`.
Запуск из корня проекта: python3 art-pipeline-v3/tools/gen_anim_drafts.py
"""
from __future__ import annotations

import math
import random
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw

INK = (12, 12, 12, 255)
PAPER = (244, 243, 238, 255)
PINK = (255, 79, 184, 255)
CLEAR = (0, 0, 0, 0)
OUT = Path("public/art/v3")


def sheet(cols: int, rows: int, cw: int, ch: int, draw_cell) -> Image.Image:
    """Собирает лист: draw_cell(i, draw, cw, ch) рисует ячейку i на прозрачном фоне."""
    img = Image.new("RGBA", (cols * cw, rows * ch), CLEAR)
    for i in range(cols * rows):
        cell = Image.new("RGBA", (cw, ch), CLEAR)
        draw_cell(i, ImageDraw.Draw(cell), cw, ch)
        img.paste(cell, ((i % cols) * cw, (i // cols) * ch))
    return img


def ring(i: int, d: ImageDraw.ImageDraw, cw: int, ch: int) -> None:
    """Звон будильника: ячейка 0 пустая (статика), дальше дуги по бокам корпуса растут и чуть поворачиваются."""
    if i == 0:
        return
    cx, cy = cw * 0.5, ch * 0.55
    for side, base in ((-1, 180), (1, 0)):
        for j, (r, color, w) in enumerate(((112 + i * 20, INK, 9), (92 + i * 20, PINK, 7))):
            shift = (i % 2 * 2 - 1) * 5 * (j + 1)
            box = (cx - r, cy - r, cx + r, cy + r)
            d.arc(box, base - 28 + shift, base + 28 + shift, fill=color, width=w)


def ribbon(i: int, d: ImageDraw.ImageDraw, cw: int, ch: int, x0: float, n: int, lean: float, top: float, width: int = 7) -> None:
    """Лента дыма/пара: n волнистых штрихов от низа ячейки; высота и снос растут с номером ячейки."""
    rnd = random.Random(7)
    height = (ch - top) * (0.35 + 0.13 * i)
    for k in range(n):
        phase = rnd.random() * 6.28
        px = x0 + (k - (n - 1) / 2) * 22
        pts = []
        for s in range(0, 41):
            t = s / 40
            x = px + math.sin(t * 5 + phase + i * 0.9) * (6 + 12 * t) + lean * t * t * 70
            y = ch - 6 - t * height
            pts.append((x, y))
        d.line(pts, fill=INK, width=width)


def smoke(i: int, d: ImageDraw.ImageDraw, cw: int, ch: int) -> None:
    """Клубы дыма: шесть шаров поднимаются по дуге, растут и распадаются. Сдвиг на слот за ячейку — цикл замкнут (ячейка 6 = ячейка 0)."""
    puffs = 6
    base = Image.new("RGBA", (cw, ch), CLEAR)
    layer = ImageDraw.Draw(base)
    order = sorted(range(puffs), key=lambda j: -(((j + i) / puffs) % 1.0))  # старые (высокие) первыми, новые поверх
    for j in order:
        q = ((j + i) / puffs) % 1.0
        r = 18 + 40 * q
        cx = 90 + 150 * q * q + math.sin(q * 7 + j * 1.3) * 12
        cy = ch - 30 - q * (ch - 110)
        lobes = [(0, 0, r), (-r * 0.7, r * 0.2, r * 0.7), (r * 0.7, r * 0.15, r * 0.75), (r * 0.1, -r * 0.55, r * 0.65)]
        if q > 0.82:  # на верхушке клуб рвётся: только контур дугами, без заливки
            for ox, oy, rr in lobes:
                layer.arc((cx + ox - rr, cy + oy - rr, cx + ox + rr, cy + oy + rr), 200 + j * 20, 330 + j * 20, fill=INK, width=6)
            continue
        for ox, oy, rr in lobes:
            layer.ellipse((cx + ox - rr - 6, cy + oy - rr - 6, cx + ox + rr + 6, cy + oy + rr + 6), fill=INK)
        for ox, oy, rr in lobes:
            layer.ellipse((cx + ox - rr, cy + oy - rr, cx + ox + rr, cy + oy + rr), fill=PAPER)
        # штриховка в правой нижней части клуба, как тень от света слева сверху
        hatch = Image.new("L", (cw, ch), 0)
        hd = ImageDraw.Draw(hatch)
        for k in range(-6, 7):
            hd.line((cx - r * 1.4 + k * 11, cy + r * 1.4, cx + r * 0.1 + k * 11, cy - r * 0.4), fill=255, width=4)
        shade = Image.new("L", (cw, ch), 0)
        sd = ImageDraw.Draw(shade)
        for ox, oy, rr in lobes:
            sd.ellipse((cx + ox - rr * 0.92, cy + oy - rr * 0.92, cx + ox + rr * 0.92, cy + oy + rr * 0.92), fill=255)
        sd.ellipse((cx - r * 0.9 - r * 0.35, cy - r * 0.9 - r * 0.35, cx + r * 0.9 - r * 0.35, cy + r * 0.9 - r * 0.35), fill=0)
        mask = ImageChops.multiply(hatch, shade)
        base.paste(INK, (0, 0), mask.point(lambda v: 255 if v > 127 else 0))
    d._image.alpha_composite(base)  # noqa: SLF001 — рисуем слоем поверх ячейки


def steam(i: int, d: ImageDraw.ImageDraw, cw: int, ch: int) -> None:
    """Клубистый белый пар над чашкой: пять бумажных клубов с чёрным контуром поднимаются, растут и сносятся вбок.
    Сдвиг на слот за ячейку, цикл замкнут; наверху клуб рвётся на дуги контура."""
    puffs = 5
    base = Image.new("RGBA", (cw, ch), CLEAR)
    layer = ImageDraw.Draw(base)
    order = sorted(range(puffs), key=lambda j: -(((j + i * 0.6) / puffs) % 1.0))  # верхние первыми, нижние поверх
    for j in order:
        q = ((j + i * 0.6) / puffs) % 1.0
        r = 16 + 30 * q
        cx = cw / 2 + math.sin(q * 5.5 + j * 1.9) * (10 + 26 * q) + 34 * q * q
        cy = ch - 22 - q * (ch - 58)
        lobes = [(0, 0, r), (-r * 0.75, r * 0.25, r * 0.65), (r * 0.75, r * 0.2, r * 0.7), (-r * 0.15, -r * 0.6, r * 0.6), (r * 0.5, -r * 0.45, r * 0.5)]
        if q > 0.84:
            for ox, oy, rr in lobes[:4]:
                layer.arc((cx + ox - rr, cy + oy - rr, cx + ox + rr, cy + oy + rr), 190 + j * 25, 330 + j * 25, fill=INK, width=6)
            continue
        for ox, oy, rr in lobes:
            layer.ellipse((cx + ox - rr - 6, cy + oy - rr - 6, cx + ox + rr + 6, cy + oy + rr + 6), fill=INK)
        for ox, oy, rr in lobes:
            layer.ellipse((cx + ox - rr, cy + oy - rr, cx + ox + rr, cy + oy + rr), fill=PAPER)
    d._image.alpha_composite(base)  # noqa: SLF001 — рисуем слоем поверх ячейки


def chart(i: int, d: ImageDraw.ImageDraw, cw: int, ch: int) -> None:
    """Экран монитора (replace): негатив, сетка, плавная линия-тикер, едет влево; сдвиг на 1/6 периода за ячейку — цикл замкнут."""
    mx, my = int(cw * 0.02), int(ch * 0.03)
    d.rectangle((mx, my, cw - mx, ch - my), fill=INK)
    w, h = cw - 2 * mx, ch - 2 * my
    for g in range(1, 4):
        y = my + h * g // 4
        d.line((mx + 8, y, cw - mx - 8, y), fill=PAPER, width=2)
    s = i / 6
    pts = []
    for k in range(0, 61):
        u = k / 60
        v = 0.5 + 0.26 * math.sin(math.tau * (u + s)) + 0.12 * math.sin(math.tau * (2 * u + 2 * s) + 1.1)
        pts.append((mx + 14 + (w - 28) * u, my + h * (1 - v) * 0.85 + h * 0.06))
    d.line(pts[:-6], fill=PAPER, width=6)
    d.line(pts[-7:], fill=PINK, width=7)
    x, y = pts[-1]
    d.ellipse((x - 9, y - 9, x + 9, y + 9), fill=PINK)


def save(frame: str, name: str, img: Image.Image) -> None:
    path = OUT / frame / name
    img.save(path, lossless=True)
    print(f"[anim] {path}: {img.size[0]}x{img.size[1]}")


def main() -> int:
    import sys
    if "--only-steam" in sys.argv:
        save("strategy", "anim_steam.webp", sheet(3, 2, 270, 304, steam))
        return 0
    save("alarm", "anim_ring.webp", sheet(2, 2, 376, 372, ring))
    save("finale", "anim_ring.webp", sheet(2, 2, 376, 372, ring))
    save("cover", "anim_smoke.webp", sheet(3, 2, 420, 404, smoke))
    save("strategy", "anim_steam.webp", sheet(3, 2, 270, 304, steam))
    save("crypto", "anim_chart.webp", sheet(3, 2, 620, 336, chart))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
