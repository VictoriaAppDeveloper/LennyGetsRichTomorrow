import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'

import { DESKTOP, openRenderSession, PHONE, STILLS } from './browser.ts'
import { encodeVideo } from './encode.ts'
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
 * Нужны: playwright-core (pnpm add -D playwright-core), Google Chrome или CHROMIUM_PATH, ffmpeg.
 */
const MODE = process.argv.includes('--stills') ? 'stills' : process.argv.includes('--mobile') ? 'mobile' : 'desktop'
const crfArgument = process.argv.find((arg) => arg.startsWith('--crf='))
const CRF = crfArgument ? Number(crfArgument.slice('--crf='.length)) : 18

const OUT_DIR = 'renders'
await mkdir(OUT_DIR, { recursive: true })

const session = await openRenderSession(MODE === 'stills' ? STILLS : MODE === 'mobile' ? PHONE : DESKTOP)
try {
  if (MODE === 'stills') {
    const rec = new Recorder(session.page, join(OUT_DIR, 'frames-stills'), { drift: false })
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
    const rec = new Recorder(session.page, framesDir, { drift: MODE === 'desktop' })
    await rec.prepare()
    await rec.waitUntilReady()
    const startedAt = Date.now()
    await playTour(rec)
    console.log(`снято ${rec.seconds.toFixed(1)} с видео за ${Math.round((Date.now() - startedAt) / 1000)} с`)
    encodeVideo(framesDir, join(OUT_DIR, MODE === 'mobile' ? 'lenny-tour-mobile.mp4' : 'lenny-tour.mp4'), VIDEO_FPS, CRF)
  }
} finally {
  await session.close()
}
