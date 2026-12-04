<div align="center">

<img src="docs/screenshots/01-cover.jpg" alt="Lenny Gets Rich Tomorrow — cover panel" width="100%">

# Lenny Gets Rich Tomorrow

**An interactive manga about a guy who would do anything to avoid a job, except hard work.**

7 panels · 3 minutes · $0

Vue 3 · Three.js · TypeScript · Vite

**[▶ Live demo](https://lennygetsrichtomorrow.gh3dhl783.workers.dev/)**

</div>

---

## What is this

Lenny doesn't want to go to work. He has an alarm clock he hates, a business plan on a napkin,
a night at a crypto exchange (the one place he *does* work hard), and friends who keep lending
him money. Scroll down the page, poke the objects, and see whether he wins or loses.
Either way, the story comes full circle at 07:00.

It is a portfolio piece: a short story you read by scrolling, built as a real-time layered scene
rather than a video or a static comic.

## Screenshots

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/02-alarm.jpg" alt="Panel 2 — the alarm"></td>
    <td width="50%"><img src="docs/screenshots/03-friends.jpg" alt="Panel 4 — friends"></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/04-crypto.jpg" alt="Panel 6 — the exchange"></td>
    <td width="50%"><img src="docs/screenshots/05-finale.jpg" alt="Panel 7 — a new day"></td>
  </tr>
</table>

<div align="center">
  <img src="docs/screenshots/m1-cover.jpg" alt="Mobile cover" height="520">
  &nbsp;&nbsp;
  <img src="docs/screenshots/m2-scene.jpg" alt="Mobile scene" height="520">
  <br>
  <sub>The mobile layout is a separate portrait composition, not a squeezed desktop view.</sub>
</div>

## Features

- **Scroll-driven manga.** Seven panels, each a stack of art layers in 3D space; the camera sways
  with the pointer (or the device tilt on phones) to give the page real parallax.
- **Things to touch.** Hotspots open close-ups, and three small interactive scenes — the idea
  pitch, the napkin strategy and the crypto exchange — let you play along. Whether Lenny wins or
  loses at the exchange changes the finale.
- **Print look.** Halftone, ink bleed, a slight misregistration of the pink ink and a hand-cut
  panel edge, all done in shaders on top of the artwork.
- **Runs well on phones.** Adaptive resolution, 30 fps when nothing moves, a lighter effects
  profile on touch devices and compressed GPU textures (KTX2/BasisLZ, with WebP as a fallback).
- **Accessible by default.** Respects *reduce motion*, has keyboard navigation, readable captions
  and a no-WebGL fallback that lets you read the story without the animation.
- **Translatable.** All text lives in one file, `src/story/story.en.ts`.

## Tech stack

| Area | Tools |
| --- | --- |
| UI | Vue 3 (Composition API), TypeScript |
| Rendering | Three.js, custom GLSL shaders |
| Build | Vite, pnpm |
| Textures | WebP, KTX2 (BasisLZ) via the Basis transcoder |
| Art tooling | Python 3, Pillow (see *Art pipeline* below) |

## Getting started

Requirements: Node.js `^24.22.3 || >=26.13.1` (the patch levels that include the November 2026
security fixes) and [pnpm](https://pnpm.io).

```sh
pnpm install --frozen-lockfile
pnpm dev        # dev server, http://localhost:5173
pnpm build      # type-check + production build into dist/ (no Python needed)
pnpm build:art  # the same, preceded by art sync (needs Python)
pnpm preview    # serve the production build
```

`pnpm dev` and `pnpm build:art` first run `pnpm art:sync`, which needs Python 3.10+ and Pillow with
WebP support (`art-pipeline-v3/requirements.txt`). The generated registry is already committed
(`src/engine/art.generated.json`), so `pnpm build` works without Python — that is the command a
static host such as Cloudflare runs. Run `pnpm build:art` after changing artwork.

Useful URL parameters: `?ktx=0` / `?ktx=1` turns compressed textures off / on (they are on by
default on touch devices), `?lite=0` / `?lite=1` switches the lighter effects profile, and
`?gyro=debug` shows a small performance overlay (fps, slowest frame, texture memory, draw calls).

### Rendering the demo video

The demo videos are rendered frame by frame: a virtual clock steps the page by exactly 1/60 s,
so the result is smooth no matter how fast the machine is. Playwright drives a scripted tour
(scroll, close-ups, mini-games), takes a screenshot per frame, and ffmpeg encodes the MP4.

```sh
pnpm add -D playwright-core   # once; also needs Google Chrome (or CHROMIUM_PATH) and ffmpeg
pnpm render:video             # renders/lenny-tour.mp4, 1920 × 1080, 30 fps
pnpm render:mobile            # renders/lenny-tour-mobile.mp4, 780 × 1688
pnpm render:stills            # renders/contra/*.jpg, 1600 × 1200, one per panel
```

A visible browser window is used so the real GPU draws the scene (`RENDER_HEADLESS=1` renders
without a window, but much slower).

Options: `--slow=1.5` slows the animation itself (slow motion) and `--pace=1.5` stretches the
pauses and transitions (both default to 1.5; `1` is the original speed). The bitrate is capped so the
file stays under `--max-mb` (150 by default, Contra's limit is 200 MB); `--encode-only` re-encodes
the existing frames, e.g. `pnpm render:video --encode-only --max-mb=120`.

## Project structure

```
src/
  engine/       Three.js scene: layers, actors, shaders, texture loading, camera
  components/   Vue UI: panels, speech bubbles, close-ups, interactive widgets
  story/        The script, the frame definitions and the story outcome logic
public/
  art/v3/       Game-ready artwork (WebP + KTX2)
  basis/        Basis transcoder for compressed textures
art-pipeline-v3/  Prompts, specs, processing and validation tools for the artwork
```

## Art pipeline

The artwork is **AI-assisted**: characters, backgrounds and props were generated from written
prompts, then processed, curated and approved by hand. Nothing is used as it came out of the
generator.

The pipeline in [`art-pipeline-v3/`](art-pipeline-v3/) turns those generations into game files:

1. **Prompts and references** — one prompt file per asset (`prompts/`), plus a brief and a
   manifest that tracks the status of every asset.
2. **Processing** — green-key removal, a three-colour palette, layer export, WebP output.
3. **Validation and approval** — automated checks first, visual approval by a person second.
4. **Sync** — only approved assets are written to the engine registry.
5. **Compression** — `tools/ktx_export.py` produces KTX2 textures for the scene layers.

It is development tooling: it is not needed at runtime and not part of the deployed site. See the
[pipeline README](art-pipeline-v3/README.md) for the commands (`pnpm art summary`,
`pnpm art check`, `pnpm art:validate`, `pnpm art:test`).

## Credits

Visual direction is inspired by the poster typography of *santionispirits.com* and the colour
palette of the anime *Yani Neko*. This project is not affiliated with either.
