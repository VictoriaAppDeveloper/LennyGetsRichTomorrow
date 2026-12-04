# Кейс для Contra: «Lenny Gets Rich Tomorrow»

Каждое поле ниже — отдельный блок: копируй текст под заголовком целиком.
Редактор Contra визуальный, не Markdown: текст для вставки — без разметки.
Медиафайлы создаются командами `pnpm render:*` и лежат в `renders/` (в git не попадают).

Требования Contra к медиа: до 200 МБ на видео и картинку, рекомендуемый размер картинки
1600 × 1200 ([справка](https://help.contra.com/en/articles/9322393-creating-projects-on-contra)).
Список форматов видео в справке не найден: берём MP4 (H.264) как самый распространённый.

---

## 1. Title

Lenny Gets Rich Tomorrow — an interactive manga you read by scrolling (concept)

## 2. Preview description

Self-initiated concept: a short manga rendered as a live 3D scene in the browser, with parallax, print-style shaders and three tiny games.

## 3. Cover image

`renders/contra/cover.jpg` (1600 × 1200), делается командой `pnpm render:stills`

## 4. Client

Оставить пустым — это концепт без заказчика.

## 5. Description (тело кейса)

Чистый текст без разметки: вставляется в визуальный редактор как есть.
Заголовков в редакторе Contra нет, поэтому названия разделов — строки заглавными.

```text
OVERVIEW

A self-initiated concept project — no client, no brief. "Lenny Gets Rich Tomorrow" is a short interactive manga about a guy who would do anything to avoid a job, except hard work. Seven panels, about three minutes, and you read it by scrolling. It is a portfolio piece: I wanted to see how a story can feel on the web when it is a real-time scene instead of a video or a static comic.

THE IDEA

Each panel is a stack of art layers placed in 3D space. The camera sways with your pointer (or with the tilt of your phone), so the page has real depth. Along the way you can poke objects: a phone full of terrible startup ideas, a business plan on a napkin, and a crypto exchange where Lenny "analyses" the market at 4:47 a.m. Whether he wins or loses there changes the finale. Either way, he ends up borrowing money again at 07:00.

WHAT I BUILT

• A scroll-driven manga rendered live with Three.js and custom GLSL shaders: layered parallax, a print look with halftone, ink bleed, slightly misregistered pink ink and hand-cut panel edges, all computed on top of the artwork.
• Interactive close-ups and three small mini-games (idea pitch, napkin strategy, crypto exchange) that feed into the story.
• A separate portrait composition for phones, not a squeezed desktop view, with gyroscope parallax.
• An art pipeline for the artwork: AI-assisted generation from written prompts, then processing, checks and manual approval of every asset before it reaches the game.
• Accessibility basics: reduced-motion support, keyboard navigation, captions and a no-WebGL fallback that lets you read the story without animation.
• All text lives in one file, so another language is one copy of that file.

PERFORMANCE

The scene adapts to the device: it lowers the rendering resolution when frames get slow, draws at 30 fps when nothing moves, and uses a lighter effects profile on touch devices. Layer textures are shipped as compressed GPU textures (KTX2 / BasisLZ) on phones with WebP as a fallback; in a manual test on one phone this took the frame rate from roughly 38–45 fps to 45–55 fps. The site is static and served from Cloudflare.

STACK

Vue 3 · TypeScript · Three.js · GLSL · Vite · Cloudflare Workers (static assets) · Python + Pillow (art pipeline) · Playwright + ffmpeg (deterministic frame-by-frame video rendering)

MY ROLE

Concept, story, art direction, front-end, WebGL, performance, video.

LINKS

Live demo: https://lennygetsrichtomorrow.gh3dhl783.workers.dev/
Code: https://github.com/VictoriaAppDeveloper/LennyGetsRichTomorrow
```

## 6. Медиа в тело кейса (по порядку)

1. `renders/lenny-tour.mp4` — видео для компьютера, 1920 × 1080, 30 кадров/с. Команда: `pnpm render:video`.
2. `renders/contra/01-alarm.jpg` … `06-finale.jpg` — по кадру на панель, 1600 × 1200. Команда: `pnpm render:stills`.
3. `renders/lenny-tour-mobile.mp4` — вертикальное видео, 780 × 1688. Команда: `pnpm render:mobile`.

Перед загрузкой проверь размер файлов: у Contra лимит 200 МБ. Скрипт сам ограничивает битрейт (по умолчанию файл ≤ 150 МБ); если нужно меньше, пересобери MP4 из готовых кадров: `pnpm render:video --encode-only --max-mb=120`.

## 7. Что проверить перед публикацией

- В тексте «MY ROLE» поправь роли под себя: я не знаю, что из этого делала ты сама.
- Слова про AI-арт оставлены намеренно: так честнее, а у Contra могут быть правила про AI-контент, которых я не проверял.
- Цифры про fps взяты из одного ручного замера на одном телефоне, это не лабораторный бенчмарк.
