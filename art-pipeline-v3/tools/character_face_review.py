#!/usr/bin/env python3
"""Create an offline contact sheet and HTML review: CHARACTER DIR [--manifest PATH]."""
from __future__ import annotations

import argparse
import base64
import html
import io
import json
import sys
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFont

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from process import INKS, keyed_mask
from tools.character_faces import SIZE, candidate_destination, check_cell, load_character
from tools.common import MANIFEST

LABELS = {0: "Eyes: original", 1: "Eyes: squint", 2: "Eyes: closed",
          4: "Mouth: rest closed", 5: "Mouth: slightly open", 6: "Mouth: open",
          7: "Mouth: O", 8: "Speech: A", 9: "Speech: I", 10: "Speech: U", 11: "Speech: closed"}


def clear_key(image: Image.Image) -> Image.Image:
    """Remove green only for review; the original pose remains untouched."""
    result = image.convert("RGBA").copy()
    result.putalpha(ImageChops.invert(keyed_mask(result)))
    return result


def png_uri(image: Image.Image) -> str:
    """Embed a bounded PNG without an external file or network dependency."""
    output = io.BytesIO()
    image.save(output, format="PNG")
    return "data:image/png;base64," + base64.b64encode(output.getvalue()).decode("ascii")


def contact_sheet(source: Image.Image, cells: dict[int, Image.Image]) -> Image.Image:
    """Show each state independently over the original pose; leave slot three empty."""
    label_height = 28
    contact = Image.new("RGB", (SIZE * 4, (SIZE + label_height) * 3), INKS[0])
    draw = ImageDraw.Draw(contact)
    font = ImageFont.load_default()
    for index, cell in cells.items():
        composite = clear_key(Image.alpha_composite(source, cell))
        x, y = (index % 4) * SIZE, (index // 4) * (SIZE + label_height)
        contact.paste(composite, (x, y), composite)
        draw.text((x + 8, y + SIZE + 7), f"{index}: {LABELS[index]}", font=font, fill=INKS[1])
    return contact


def review_html(character: str, source: Image.Image, cells: dict[int, Image.Image]) -> str:
    """Build a standalone review with motion controls and an exact reduced-motion poster."""
    source_uri = png_uri(clear_key(source))
    payload = json.dumps({"base": source_uri,
                          "cells": {index: png_uri(clear_key(cell)) for index, cell in cells.items()}})
    payload = payload.replace("<", "\\u003c")
    eye_options = "".join(f'<option value="{index}">{LABELS[index]}</option>' for index in (0, 1, 2))
    mouth_options = '<option value="-1">Исходный постер</option>' + "".join(
        f'<option value="{index}">{LABELS[index]}</option>' for index in range(4, 12))
    return f'''<!doctype html>
<html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Проверка лица — {html.escape(character)}</title>
<style>
:root{{color-scheme:dark;font:16px/1.5 system-ui;background:#0c0c0c;color:#f4f3ee}}
body{{max-width:850px;margin:auto;padding:20px}}h1{{font-size:1.5rem}}p{{max-width:70ch}}
.views{{display:flex;flex-wrap:wrap;gap:24px}}figure{{margin:0;flex:1 1 280px}}
img,canvas{{display:block;width:100%;max-width:320px;height:auto;background:#0c0c0c}}
fieldset{{margin-top:20px;border:1px solid #f4f3ee;display:flex;flex-wrap:wrap;gap:16px}}
label{{display:block}}select,button{{font:inherit;padding:6px;background:#0c0c0c;color:#f4f3ee;border:1px solid}}
button:focus-visible,select:focus-visible,input:focus-visible{{outline:3px solid #ff4fb8;outline-offset:3px}}
small{{display:block;margin-top:12px}}[role=alert]{{color:#ff4fb8}}
</style>
<body><h1>{html.escape(character)} — проверка лица</h1>
<p>Предпросмотр кандидата — не игровой движок. Каждый слой накладывается на исходную позу.
Режим reduced motion показывает точный исходный постер, включая улыбку Гоши.</p>
<div class="views"><figure><figcaption>Исходная поза</figcaption>
<img src="{source_uri}" width="320" height="320" alt="Исходный рисунок лица"></figure>
<figure><figcaption>Наложение состояний</figcaption><canvas id="face" width="320" height="320"
role="img" aria-label="Лицо с выбранными состояниями глаз и рта"></canvas></figure></div>
<p id="status" role="status">Загрузка встроенных изображений…</p>
<fieldset id="controls" disabled><legend>Управление предпросмотром</legend>
<label>Глаза <select id="eyes">{eye_options}</select></label>
<label>Рот <select id="mouth">{mouth_options}</select></label>
<label><input id="blink" type="checkbox" checked> Моргание каждые 4,5 с</label>
<label><input id="speak" type="checkbox"> Речь: 6 кадров/с</label>
<label><input id="reduced" type="checkbox"> Эмуляция reduced motion</label>
<button id="pause" type="button" aria-pressed="false">Пауза</button></fieldset>
<small>Ручной выбор отключает соответствующую автоматическую анимацию.
Скрытая вкладка и пауза останавливают обновления. Изображения встроены; запросов в сеть нет.</small>
<script>
'use strict';
const data = {payload};
const byId = id => document.getElementById(id);
const canvas = byId('face'), context = canvas.getContext('2d');
const eyes = byId('eyes'), mouth = byId('mouth'), blink = byId('blink');
const speak = byId('speak'), reduced = byId('reduced'), pause = byId('pause');
const preference = matchMedia('(prefers-reduced-motion: reduce)');
reduced.checked = preference.matches;
let base, cells, ready = false, paused = false, disposed = false;
let request = 0, elapsed = 0, lastTime = null, lastFrame = '';
function loadImage(uri) {{
  return new Promise((resolve, reject) => {{
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Не удалось прочитать встроенное изображение.'));
    image.src = uri;
  }});
}}
function render() {{
  if (!ready || disposed) return;
  const phase = elapsed % 4500;
  const eye = blink.checked ? (phase < 200 ? [0,1,2,1,0][Math.floor(phase / 40)] : 0) : Number(eyes.value);
  const oral = speak.checked ? [8,9,10,11][Math.floor(elapsed * 6 / 1000) % 4] : Number(mouth.value);
  const frame = reduced.checked ? 'poster' : `${{eye}}:${{oral}}`;
  if (frame === lastFrame) return;
  context.clearRect(0, 0, 320, 320);
  context.drawImage(base, 0, 0);
  if (!reduced.checked) {{
    context.drawImage(cells[eye], 0, 0);
    if (oral >= 0) context.drawImage(cells[oral], 0, 0);
  }}
  lastFrame = frame;
}}
function running() {{
  return ready && !disposed && !paused && !document.hidden && !reduced.checked && (blink.checked || speak.checked);
}}
function tick(now) {{
  request = 0;
  if (!running()) return;
  if (lastTime !== null) elapsed += now - lastTime;
  lastTime = now;
  render();
  request = requestAnimationFrame(tick);
}}
function sync() {{
  if (request) cancelAnimationFrame(request);
  request = 0;
  lastTime = null;
  render();
  if (running()) request = requestAnimationFrame(tick);
}}
eyes.addEventListener('change', () => {{ blink.checked = false; sync(); }});
mouth.addEventListener('change', () => {{ speak.checked = false; sync(); }});
for (const control of [blink, speak, reduced]) control.addEventListener('change', sync);
pause.addEventListener('click', () => {{
  paused = !paused;
  pause.textContent = paused ? 'Продолжить' : 'Пауза';
  pause.setAttribute('aria-pressed', String(paused));
  sync();
}});
function preferenceChanged(event) {{ reduced.checked = event.matches; sync(); }}
preference.addEventListener('change', preferenceChanged);
document.addEventListener('visibilitychange', sync);
window.addEventListener('pagehide', () => {{
  disposed = true;
  if (request) cancelAnimationFrame(request);
  preference.removeEventListener('change', preferenceChanged);
  document.removeEventListener('visibilitychange', sync);
}}, {{once:true}});
Promise.all([loadImage(data.base), ...Object.values(data.cells).map(loadImage)]).then(images => {{
  if (disposed) return;
  base = images[0];
  cells = Object.fromEntries(Object.keys(data.cells).map((key, index) => [key, images[index + 1]]));
  ready = true;
  byId('controls').disabled = false;
  byId('status').textContent = 'Готово. Слева исходник, справа выбранные состояния.';
  sync();
}}).catch(error => {{
  if (disposed) return;
  byId('status').setAttribute('role', 'alert');
  byId('status').textContent = error.message;
}});
</script></body></html>'''


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("character")
    parser.add_argument("folder", type=Path)
    parser.add_argument("--manifest", type=Path, default=MANIFEST)
    args = parser.parse_args()
    try:
        config, source = load_character(args.manifest, args.character)
        destinations = [args.folder / name for name in ("contact.png", "preview.html")]
        for destination in destinations:
            candidate_destination(destination)
            if destination.exists():
                raise FileExistsError(f"Refusing to overwrite: {destination}")
        cells = {}
        for state in config["states"]:
            with Image.open(args.folder / f"{state['id']}.webp") as original:
                cell = original.convert("RGBA")
            check_cell(cell, source, config, state)
            cells[state["cell"]] = cell
        contact = contact_sheet(source, cells)
        document = review_html(args.character, source, cells)
        with destinations[0].open("xb") as output:
            contact.save(output, format="PNG")
        with destinations[1].open("x", encoding="utf-8") as output:
            output.write(document)
        print(json.dumps({"character": args.character, "files": [str(path) for path in destinations]}))
    except (OSError, ValueError) as error:
        parser.exit(1, f"[face-review] {error}\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
