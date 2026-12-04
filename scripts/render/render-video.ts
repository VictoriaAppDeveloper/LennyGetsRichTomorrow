import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'

import { DESKTOP, openRenderSession, PHONE, STILLS } from './browser.ts'
import { DEFAULT_ENCODE, encodeVideo, type EncodeOptions } from './encode.ts'
import { Recorder, VIDEO_FPS } from './recorder.ts'
import { playTour, STILL_PANELS } from './tour.ts'

/**
 * Покадровый рендер ролика для портфолио: часы страницы шагают вручную, поэтому видео плавное
 * при любой скорости этого компьютера. Окно браузера открывается видимым (так работает видеокарта).
 *
 *   pnpm render:video     renders/lenny-tour.mp4         1920 × 1080, 30 кадров/с
 *   pnpm render:mobile    renders/lenny-tour-mobile.mp4  780 × 1688, 30 кадров/с
 *   pnpm render:stills    renders/contra/*.jpg           1600 × 1200, по кадру на панель
 *
 * Темп: `--slow=1.5` замедляет саму анимацию, `--pace=1.5` растягивает паузы и переходы
 * (оба по умолчанию 1.5; 1 — исходная скорость). Размер файла: `--max-mb=150` (потолок, МБ, по
 * умолчанию 150; лимит Contra 200), `--crf=20`. `--encode-only` пересобирает MP4 из готовых кадров.
 *
 * Нужны: playwright-core (pnpm add -D playwright-core), Google Chrome или CHROMIUM_PATH, ffmpeg.
 */
const MODE = process.argv.includes('--stills') ? 'stills' : process.argv.includes('--mobile') ? 'mobile' : 'desktop'
/** Число из `--name=1.5` или значение по умолчанию (по умолчанию допустимо от 0.5 до 4). */
function numberArgument(name: string, fallback: number, min = 0.5, max = 4): number {
  const raw = process.argv.find((arg) => arg.startsWith(`--${name}=`))
  if (!raw) return fallback
  const value = Number(raw.slice(name.length + 3))
  if (!Number.isFinite(value) || value < min || value > max) throw new Error(`--${name}: ожидается число от ${String(min)} до ${String(max)}`)
  return value
}

/** Слоу-мо анимации и растяжение пауз: по умолчанию ×1.5 (оригинальный темп казался слишком быстрым). */
const SLOW = numberArgument('slow', 1.5)
const PACE = numberArgument('pace', 1.5)

const ENCODE: EncodeOptions = {
  crf: numberArgument('crf', DEFAULT_ENCODE.crf, 10, 40),
  maxMegabytes: numberArgument('max-mb', DEFAULT_ENCODE.maxMegabytes, 20, 195),
}
const ENCODE_ONLY = process.argv.includes('--encode-only')

const OUT_DIR = 'renders'
await mkdir(OUT_DIR, { recursive: true })

// Только пересобрать MP4 из уже снятых кадров (другой размер файла) без нового рендера.
if (ENCODE_ONLY) {
  const mobile = MODE === 'mobile'
  encodeVideo(join(OUT_DIR, mobile ? 'frames-mobile' : 'frames-desktop'), join(OUT_DIR, mobile ? 'lenny-tour-mobile.mp4' : 'lenny-tour.mp4'), VIDEO_FPS, ENCODE)
  process.exit(0)
}

const session = await openRenderSession(MODE === 'stills' ? STILLS : MODE === 'mobile' ? PHONE : DESKTOP)
try {
  if (MODE === 'stills') {
    const rec = new Recorder(session.page, join(OUT_DIR, 'frames-stills'), { drift: false, slow: 1, pace: 1 })
    await rec.waitUntilReady()
    const dir = join(OUT_DIR, 'contra')
    await mkdir(dir, { recursive: true })
    for (const { name, position } of STILL_PANELS) {
      await rec.jumpTo(position, 3)
      await rec.still(join(dir, `${name}.jpg`))
      console.log(`снимок: ${name}.jpg`)
    }
  } else {
    const framesDir = join(OUT_DIR, MODE === 'mobile' ? 'frames-mobile' : 'frames-desktop')
    const rec = new Recorder(session.page, framesDir, { drift: MODE === 'desktop', slow: SLOW, pace: PACE })
    await rec.prepare()
    await rec.waitUntilReady()
    const startedAt = Date.now()
    await playTour(rec)
    console.log(`снято ${rec.seconds.toFixed(1)} с видео за ${Math.round((Date.now() - startedAt) / 1000)} с`)
    encodeVideo(framesDir, join(OUT_DIR, MODE === 'mobile' ? 'lenny-tour-mobile.mp4' : 'lenny-tour.mp4'), VIDEO_FPS, ENCODE)
  }
} finally {
  await session.close()
}
