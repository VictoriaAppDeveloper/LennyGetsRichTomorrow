#!/usr/bin/env python3
"""Build a bounded static portrait review without changing art or game code."""
from __future__ import annotations

import hashlib
import html
import io
import sys
from pathlib import Path

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from tools.character_faces import candidate_destination
from tools.character_poses import display_pose

MASTER_SIZE = (1200, 1800)
HERO_SIZE = (1024, 2048)
PHONE_SIZE = (390, 844)
MAX_SOURCE_BYTES = 32 * 1024 * 1024
CENTRAL_BOX = (240, 0, 960, 1800)
PHONE_WIDTH = round(MASTER_SIZE[1] * PHONE_SIZE[0] / PHONE_SIZE[1])
PHONE_LEFT = (MASTER_SIZE[0] - PHONE_WIDTH) // 2
PHONE_BOX = (PHONE_LEFT, 0, PHONE_LEFT + PHONE_WIDTH, MASTER_SIZE[1])
HERO_DISPLAY_SIZE = (450, 900)
HERO_CENTER_X = 432
FEET_Y = 1440
OUTPUTS = ("master.webp", "central60.png", "phone390.png", "phone390-hero.png",
           "zones.svg", "index.html")


def _source(path: Path, size: tuple[int, int], webp: bool = False) -> tuple[bytes, Image.Image]:
    """Read bounded bytes and decode only the expected opaque RGB canvas."""
    with path.open("rb") as source:
        data = source.read(MAX_SOURCE_BYTES + 1)
    if len(data) > MAX_SOURCE_BYTES:
        raise ValueError(f"Review input exceeds {MAX_SOURCE_BYTES} bytes: {path}")
    with Image.open(io.BytesIO(data)) as image:
        if image.size != size or image.mode != "RGB" or getattr(image, "n_frames", 1) != 1:
            raise ValueError(f"Expected single-frame RGB {size[0]}x{size[1]}: {path}")
        if webp and image.format != "WEBP":
            raise ValueError(f"Master must be WebP for byte-exact master.webp copy: {path}")
        return data, image.copy()


def _zones() -> str:
    """Return an explicitly technical SVG guide over the unchanged master."""
    return '''<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1800"
viewBox="0 0 1200 1800" role="img" aria-labelledby="title desc">
<title id="title">Техническая схема зон портретного мастера</title>
<desc id="desc">Центральные 60 процентов и границы зон на 12, 62 и 80 процентах высоты.</desc>
<image href="master.webp" width="1200" height="1800"/>
<g fill="none" stroke="#FF4FB8" stroke-width="5" stroke-dasharray="18 12">
<path d="M240 0V1800M960 0V1800M0 216H1200M0 1116H1200M0 1440H1200"/></g>
<g font-family="sans-serif" font-size="30" font-weight="bold" fill="#0C0C0C"
stroke="#F4F3EE" stroke-width="9" paint-order="stroke">
<text x="30" y="60">ТЕХНИЧЕСКАЯ СХЕМА — НЕ ЧАСТЬ АРТА</text>
<text x="30" y="195">Шапка: 0–12%</text>
<text x="270" y="270">Центральные 60%: x240–960</text>
<text x="30" y="1085">Сцена: 12–62%</text>
<text x="30" y="1405">Пол: 62–80%; стопы на y1440</text>
<text x="30" y="1500">Диалоги: нижние 20%</text></g></svg>'''


def _document(title: str) -> str:
    """Render relative-only accessible HTML; the dialogue overlay is CSS only."""
    safe_title = html.escape(title, quote=True)
    return f'''<!doctype html>
<html lang="ru"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' file:; style-src 'unsafe-inline'">
<title>Портретный кандидат — {safe_title}</title>
<style>
:root{{color-scheme:dark;--ink:#0C0C0C;--paper:#F4F3EE;--pink:#FF4FB8}}
*{{box-sizing:border-box}}body{{margin:0;padding:clamp(16px,4vw,48px);background:var(--ink);
color:var(--paper);font:16px/1.5 system-ui,sans-serif}}main{{max-width:1440px;margin:auto}}
h1{{font-size:clamp(26px,5vw,54px);line-height:1.1}}h2{{font-size:22px}}
a{{color:var(--pink)}}p,ul{{max-width:85ch}}figure{{margin:0}}figcaption{{padding:12px 0}}
img{{display:block;width:100%;height:auto}}.grid{{display:grid;gap:24px;align-items:start}}
.phones{{grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr))}}
.phone{{position:relative;width:100%;max-width:390px;border:1px solid var(--paper)}}
.dialogue{{position:absolute;inset:80% 0 0;background:rgb(244 243 238 / 88%);
color:var(--ink);border-top:2px solid var(--pink);padding:12px;display:flex;
align-items:center;font-weight:700;font-size:clamp(13px,3vw,17px);overflow:hidden}}
.masters{{grid-template-columns:repeat(auto-fit,minmax(min(100%,360px),1fr))}}
.zones{{position:relative}}.zones img+img{{position:absolute;inset:0}}
.notice{{border-left:4px solid var(--pink);padding-left:16px}}
</style></head><body><main>
<h1>Портретный кандидат: {safe_title}</h1>
<p class="notice">Это статическое превью, не проверка игрового движка/камеры/кликов.</p>
<ul><li>Мастер 1200×1800 скопирован побайтно, без добавления героя.</li>
<li>Телефон 390×844: центральный кроп шириной {PHONE_WIDTH} px, затем уменьшение.</li>
<li>Герой добавлен только в превью: bitmap 450×900 (50% высоты сцены), центр x432;
нижняя граница видимых стоп — y1440 (80%).</li>
<li>Нижние 20% — зона реплик. Полупрозрачная плашка показывает её только здесь.</li></ul>
<h2>Сравнение на телефоне</h2><div class="grid phones">
<figure><div class="phone"><img src="phone390.png" width="390" height="844"
alt="Центральный телефонный кроп сцены без персонажа"><div class="dialogue">Место для реплик · нижние 20%</div></div>
<figcaption>Сцена без героя</figcaption></figure>
<figure><div class="phone"><img src="phone390-hero.png" width="390" height="844"
alt="Тот же телефонный кроп с героем и стопами на линии 80 процентов"><div class="dialogue">Место для реплик · нижние 20%</div></div>
<figcaption>Техническое превью масштаба героя</figcaption></figure></div>
<h2>Мастер и зоны</h2><div class="grid masters">
<figure><a href="master.webp"><img src="master.webp" width="1200" height="1800"
loading="lazy" alt="Полный исходный портретный мастер без персонажей"></a>
<figcaption>Исходный мастер · открыть в полном размере</figcaption></figure>
<figure><div class="zones"><img src="master.webp" width="1200" height="1800" loading="lazy" alt="">
<img src="zones.svg" width="1200" height="1800" loading="lazy"
alt="Техническая разметка центральных 60 процентов и зон шапки, сцены, пола и диалогов">
</div><figcaption>Технические направляющие, не часть арта</figcaption></figure>
<figure><img src="central60.png" width="720" height="1800" loading="lazy"
alt="Центральные 60 процентов мастера: полный рост кадра от x240 до x960">
<figcaption>Центральные 60% без боковых полей</figcaption></figure></div>
</main></body></html>'''


def build_review(candidate: Path, folder: Path, hero_path: Path) -> dict:
    """Exclusively create static review files and return their reproducible geometry."""
    folder = folder.resolve()
    paths = [folder / name for name in OUTPUTS]
    for path in paths:
        candidate_destination(path)
        if path.exists() or path.is_symlink():
            raise FileExistsError(f"Refusing to overwrite review artifact: {path}")
    source_data, master = _source(candidate, MASTER_SIZE, webp=True)
    hero_data, hero = _source(hero_path, HERO_SIZE)
    hero = display_pose(hero).resize(HERO_DISPLAY_SIZE, Image.Resampling.NEAREST)
    bounds = hero.getchannel("A").getbbox()
    if bounds is None:
        raise ValueError("Hero has no visible pixels after removing green")
    origin = (HERO_CENTER_X - HERO_DISPLAY_SIZE[0] // 2, FEET_Y - bounds[3])
    preview = master.convert("RGBA")
    preview.alpha_composite(hero, origin)
    phone = master.crop(PHONE_BOX).resize(PHONE_SIZE, Image.Resampling.NEAREST)
    phone_hero = preview.convert("RGB").crop(PHONE_BOX).resize(PHONE_SIZE, Image.Resampling.NEAREST)
    folder.mkdir(exist_ok=True)
    with paths[0].open("xb") as output:
        output.write(source_data)
    for path, image in zip(paths[1:4], (master.crop(CENTRAL_BOX), phone, phone_hero)):
        with path.open("xb") as output:
            image.save(output, format="PNG")
    for path, document in zip(paths[4:], (_zones(), _document(candidate.name))):
        with path.open("x", encoding="utf-8") as output:
            output.write(document)
    return {"source_sha256": hashlib.sha256(source_data).hexdigest(),
            "hero_source_sha256": hashlib.sha256(hero_data).hexdigest(),
            "source_size": list(MASTER_SIZE),
            "viewports": {"central60": {"crop": list(CENTRAL_BOX), "size": [720, 1800]},
                          "phone390": {"crop": list(PHONE_BOX), "size": list(PHONE_SIZE)}},
            "hero_origin": list(origin), "hero_size": list(HERO_DISPLAY_SIZE),
            "actual_feet_y": origin[1] + bounds[3]}
