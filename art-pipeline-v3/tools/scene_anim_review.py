"""Exclusive standalone review pages for scene animation candidates."""
from __future__ import annotations

import base64
import html
import io
import json
from pathlib import Path
from urllib.parse import quote

from PIL import Image

from tools.character_faces import candidate_destination

STYLE = """body{margin:24px;background:#0c0c0c;color:#f4f3ee;font:16px system-ui}
main{max-width:1000px;margin:auto}a{color:#ff4fb8}button,input{font:inherit}
button{background:#f4f3ee;color:#0c0c0c;padding:8px 16px;border:2px solid #ff4fb8}
button:disabled{opacity:.55}.stage{position:relative;width:min(100%,600px)}
.stage img{display:block;width:100%;height:auto;image-rendering:pixelated}
.stage .overlay{position:absolute;inset:0;width:100%;height:100%}.overlay[hidden]{display:none}
label{display:block;margin:16px 0}.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr));gap:24px}
article{border:2px solid #f4f3ee;padding:16px}article img{width:100%;height:auto}a:focus-visible,button:focus-visible,input:focus-visible{outline:3px solid #ff4fb8;outline-offset:4px}"""


def _write(destination: Path, document: str) -> Path:
    candidate_destination(destination)
    destination.parent.mkdir(parents=True, exist_ok=True)
    with destination.open("x", encoding="utf-8") as output:
        output.write(document)
    return destination


def _page(title: str, content: str) -> str:
    return (f'<!doctype html><html lang="ru"><meta charset="utf-8">'
            f'<meta name="viewport" content="width=device-width,initial-scale=1">'
            f'<title>{html.escape(title)}</title><style>{STYLE}</style><main>{content}</main></html>')


def _image(path: Path, mode: str, size: tuple[int, int] | None = None) -> tuple[str, tuple[int, int]]:
    with Image.open(path) as image:
        if image.mode != mode or (size is not None and image.size != size):
            raise ValueError(f"Expected matching {mode} image: {path}")
        if image.width * image.height > 1_000_000:
            raise ValueError("Review cell exceeds 1M pixels")
        buffer = io.BytesIO()
        image.save(buffer, format="PNG")
        return "data:image/png;base64," + base64.b64encode(buffer.getvalue()).decode("ascii"), image.size


def write_preview(folder: Path, title: str, reference: Path, cells: list[Path], fps: int) -> Path:
    """Embed one RGB reference and four RGBA cells with manual, opt-in ping-pong playback."""
    destination = folder / "preview.html"
    candidate_destination(destination)
    if destination.exists():
        raise FileExistsError(destination)
    if len(cells) != 4 or type(fps) is not int or not 1 <= fps <= 60:
        raise ValueError("Expected four cells and integer fps between 1 and 60")
    base, size = _image(reference, "RGB")
    frames = [_image(path, "RGBA", size)[0] for path in cells]
    payload = json.dumps({"frames": frames, "fps": fps})
    content = f'''<h1>{html.escape(title)}</h1>
<p>Автономное превью. Игровые шейдеры здесь не проверяются.</p>
<div class="stage"><img id="base" src="{base}" alt="Исходная сцена">
<img class="overlay" id="frame" src="{frames[0]}" alt="Кадр анимации 0"></div>
<p id="status" role="status">Загрузка встроенных изображений…</p>
<button id="play" type="button" aria-pressed="false" disabled>Играть</button>
<label for="slider">Кадр <input id="slider" type="range" min="0" max="3" step="1" value="0" disabled>
<output id="value" for="slider">0 / 3</output></label>
<label><input id="overlay" type="checkbox" checked> Показывать анимацию поверх исходника</label>
<p>Воспроизведение: 0 → 1 → 2 → 3 → 2 → 1. При reduced motion доступен только кадр 0.</p>
<script>
'use strict';
const data = {payload};
const byId = id => document.getElementById(id);
const frame=byId('frame'), slider=byId('slider'), value=byId('value'), play=byId('play');
const motion=matchMedia('(prefers-reduced-motion: reduce)'), sequence=[0,1,2,3,2,1];
let ready=false, running=false, request=0, started=0, offset=0, disposed=false;
function show(index){{frame.src=data.frames[index];frame.alt='Кадр анимации '+index;slider.value=String(index);value.textContent=index+' / 3';}}
function stop(){{running=false;cancelAnimationFrame(request);request=0;play.textContent='Играть';play.setAttribute('aria-pressed','false');}}
function preference(){{if(motion.matches){{stop();show(0);}}play.disabled=!ready||motion.matches;slider.disabled=!ready||motion.matches;}}
function tick(now){{
 request=0;if(!running||document.hidden||disposed||motion.matches){{stop();return;}}
 const phase=(offset+Math.floor((now-started)*data.fps/1000))%sequence.length;
 if(Number(slider.value)!==sequence[phase])show(sequence[phase]);request=requestAnimationFrame(tick);
}}
play.addEventListener('click',()=>{{
 if(running){{stop();return;}}if(!ready||motion.matches||document.hidden||disposed)return;
 offset=sequence.indexOf(Number(slider.value));started=performance.now();running=true;
 play.textContent='Пауза';play.setAttribute('aria-pressed','true');request=requestAnimationFrame(tick);
}});
slider.addEventListener('input',()=>{{stop();show(motion.matches?0:Number(slider.value));}});
byId('overlay').addEventListener('change',event=>{{stop();frame.hidden=!event.target.checked;}});
motion.addEventListener('change',preference);
function visibility(){{if(document.hidden)stop();}}
document.addEventListener('visibilitychange',visibility);
addEventListener('pagehide',()=>{{disposed=true;stop();motion.removeEventListener('change',preference);document.removeEventListener('visibilitychange',visibility);}});
addEventListener('pageshow',event=>{{if(!event.persisted)return;disposed=false;motion.addEventListener('change',preference);document.addEventListener('visibilitychange',visibility);preference();}});
Promise.all([byId('base').src,...data.frames].map(src=>new Promise((resolve,reject)=>{{
 const image=new Image();image.onload=resolve;image.onerror=reject;image.src=src;
}}))).then(()=>{{ready=true;if(disposed)return;byId('status').textContent='Готово. Изображения встроены, сетевых запросов нет.';preference();}})
.catch(()=>{{stop();byId('status').textContent='Не удалось прочитать встроенное изображение.';}});
preference();
</script>'''
    return _write(destination, _page(title, content))


def write_index(root: Path, entries: list[dict]) -> Path:
    """Create a candidate index with relative scene previews, sheets and review contacts."""
    destination = root / "index.html"
    candidate_destination(destination)
    if not 1 <= len(entries) <= 2:
        raise ValueError("Expected one or two scene animation entries")
    cards = []
    for entry in entries:
        links = {}
        for name in ("preview", "contact", "sheet"):
            path = Path(entry[name])
            if path.is_absolute() or not (root / path).resolve().is_relative_to(root.resolve()):
                raise ValueError("Review links must remain relative to the review root")
            links[name] = html.escape(quote(path.as_posix()), quote=True)
        title = html.escape(str(entry["title"]))
        cards.append(f'<article><h2>{title}</h2><p>{html.escape(str(entry["id"]))}</p>'
                     f'<img src="{links["contact"]}" alt="Контактный лист: {title}" loading="lazy">'
                     f'<p><a href="{links["preview"]}">Предпросмотр</a> · '
                     f'<a href="{links["contact"]}">Контактный лист</a> · '
                     f'<a href="{links["sheet"]}">Спрайт-лист</a></p></article>')
    content = ('<h1>Анимации сцен — визуальная проверка</h1>'
               '<p>Автономное превью. Игровые шейдеры здесь не проверяются.</p>'
               '<p><a href="../../character_gestures/review-v004/index.html">4 жеста всё ещё на проверке</a></p>'
               '<div class="cards">' + ''.join(cards) + '</div>')
    return _write(destination, _page("Анимации сцен — проверка", content))
