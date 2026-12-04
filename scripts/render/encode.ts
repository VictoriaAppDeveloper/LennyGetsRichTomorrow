import { spawnSync } from 'node:child_process'
import { readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

/** Лимит Contra на видео и картинки — 200 МБ. */
const CONTRA_LIMIT_MB = 200

export interface EncodeOptions {
  /** Качество x264: ниже — лучше и тяжелее. */
  crf: number
  /** Потолок размера файла, МБ: из него считается максимальный битрейт под длительность. */
  maxMegabytes: number
}

export const DEFAULT_ENCODE: EncodeOptions = { crf: 20, maxMegabytes: 150 }

/**
 * Собирает MP4 (H.264, yuv420p, faststart, без звука) из кадров frame-00000.jpg …
 * Зернистая картинка (растр, шум) сильно давится, и при постоянном качестве видео легко
 * вылезает за лимит, поэтому битрейт ещё и ограничен сверху: размер ≈ maxMegabytes.
 */
export function encodeVideo(framesDir: string, output: string, fps: number, options: EncodeOptions = DEFAULT_ENCODE): void {
  const frames = readdirSync(framesDir).filter((name) => /^frame-\d{5}\.jpg$/.test(name)).length
  if (frames === 0) throw new Error(`В ${framesDir} нет кадров frame-00000.jpg …`)
  const seconds = frames / fps
  // 0.92: запас на заголовки и неточность ограничения битрейта
  const maxBitsPerSecond = Math.floor(((options.maxMegabytes * 8 * 1024 * 1024) / seconds) * 0.92)

  const args = [
    '-hide_banner',
    '-loglevel',
    'error',
    '-y',
    '-framerate',
    String(fps),
    '-i',
    join(framesDir, 'frame-%05d.jpg'),
    '-c:v',
    'libx264',
    '-preset',
    'slow',
    '-crf',
    String(options.crf),
    '-maxrate',
    String(maxBitsPerSecond),
    '-bufsize',
    String(maxBitsPerSecond * 2),
    '-pix_fmt',
    'yuv420p',
    '-movflags',
    '+faststart',
    '-an',
    output,
  ]
  console.log(`кодирование: ${seconds.toFixed(1)} с, потолок ${String(options.maxMegabytes)} МБ (≈ ${(maxBitsPerSecond / 1e6).toFixed(1)} Мбит/с), crf ${String(options.crf)}`)
  const result = spawnSync('ffmpeg', args, { stdio: 'inherit' })
  if (result.status !== 0) {
    throw new Error(`ffmpeg завершился с кодом ${String(result.status)} (ffmpeg установлен?)`)
  }
  const megabytes = statSync(output).size / 1024 / 1024
  console.log(`${output}: ${megabytes.toFixed(1)} МБ (лимит Contra ${String(CONTRA_LIMIT_MB)} МБ)`)
  if (megabytes > CONTRA_LIMIT_MB) {
    console.warn('Файл больше лимита Contra: уменьши --max-mb (например, 120).')
  }
}
