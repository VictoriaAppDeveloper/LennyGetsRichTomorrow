#!/usr/bin/env python3
"""Сжатые текстуры слоёв сцен: `<слой>.webp` → `<слой>.ktx2` (BasisLZ/ETC1S, мипы, sRGB) рядом с исходником.

Зачем: WebP в видеопамяти разворачивается в RGBA8 (3000×1688 → 2048×1152 ≈ 12.6 МБ со всеми мипами), а KTX2 на видеокарту
уходит блоками 1 байт/пиксель или меньше, и браузер не тратит CPU на декодирование. Файл больше WebP, поэтому в движке
включается только по `?ktx=1` (пока не проверено на устройстве), WebP остаётся запасным путём.

Берутся только слои сцен (far/back/mid/near/fore, obj_*, p_*). Герои (зелёный ключ), листы анимации (ячейки не должны
смешиваться) и крупные планы (это <img>, не текстуры) не трогаются.
Нужен `ktx` из KTX-Software 5.x (`ktx create`) и Pillow. Запуск из корня проекта: python3 art-pipeline-v3/tools/ktx_export.py [--force]
Результат: src/engine/ktx.generated.json — карта «URL WebP → URL KTX2» только для существующих файлов.
"""
from __future__ import annotations

import json
import re
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[2]
ART = ROOT / "public/art/v3"
LAYER = re.compile(r"^(far|back|mid|near|fore|obj_[a-z_]+|p_(far|mid|near|obj_[a-z_]+))\.webp$")
MAX_W = 2048
QLEVEL = "200"


def encode(source: Path, force: bool) -> tuple[str, str] | None:
    target = source.with_suffix(".ktx2")
    url = "/" + source.relative_to(ROOT / "public").as_posix()
    if target.exists() and not force and target.stat().st_mtime >= source.stat().st_mtime:
        return url, "/" + target.relative_to(ROOT / "public").as_posix()
    image = Image.open(source).convert("RGBA")
    if image.width > MAX_W:
        height = round(image.height * MAX_W / image.width / 4) * 4
        image = image.resize((MAX_W, height), Image.LANCZOS)
    elif image.width % 4 or image.height % 4:
        image = image.resize((image.width // 4 * 4, image.height // 4 * 4), Image.LANCZOS)
    opaque = image.getchannel("A").getextrema()[0] == 255
    # сжатые текстуры нельзя перевернуть при загрузке (flipY), поэтому переворачиваем сами: тот же вид, что у обычной текстуры
    image = ImageOps.flip(image)
    with tempfile.TemporaryDirectory() as tmp:
        png = Path(tmp) / "in.png"
        (image.convert("RGB") if opaque else image).save(png)
        fmt = "R8G8B8_SRGB" if opaque else "R8G8B8A8_SRGB"
        command = ["ktx", "create", "--format", fmt, "--assign-tf", "srgb", "--generate-mipmap",
                   "--encode", "basis-lz", "--qlevel", QLEVEL, "--no-warn-on-color-conversions",
                   str(png), str(target)]
        result = subprocess.run(command, capture_output=True, text=True)
    if result.returncode != 0:
        print(f"[ktx] {source.relative_to(ROOT)}: {result.stderr.strip()}", file=sys.stderr)
        target.unlink(missing_ok=True)
        return None
    print(f"[ktx] {source.relative_to(ROOT)}: {source.stat().st_size // 1024} КБ WebP → {target.stat().st_size // 1024} КБ KTX2")
    return url, "/" + target.relative_to(ROOT / "public").as_posix()


def main() -> int:
    force = "--force" in sys.argv
    sources = sorted(p for p in ART.glob("*/*.webp") if LAYER.match(p.name) and p.parent.name != "_masters")
    with ThreadPoolExecutor(max_workers=2) as pool:
        done = [r for r in pool.map(lambda p: encode(p, force), sources) if r]
    mapping = dict(sorted(done))
    (ROOT / "src/engine/ktx.generated.json").write_text(json.dumps(mapping, indent=2) + "\n", encoding="utf-8")
    print(f"[ktx] {len(mapping)} из {len(sources)} слоёв, итог: {sum((ROOT / 'public' / u[1:]).stat().st_size for u in mapping.values()) // 1024} КБ")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
