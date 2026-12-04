import { spawnSync } from 'node:child_process'
import { statSync } from 'node:fs'
import { join } from 'node:path'

/** Лимит Contra на видео и картинки — 200 МБ; предупреждаем, если подходим близко. */
const CONTRA_LIMIT_MB = 200
const WARN_AT_MB = 170

/**
 * Собирает MP4 (H.264, yuv420p, faststart, без звука) из кадров frame-00000.jpg …
 * `crf` ниже — лучше качество и больше файл; зернистая картинка сильно давится на низком битрейте.
 */
export function encodeVideo(framesDir: string, output: string, fps: number, crf = 18): void {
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
    String(crf),
    '-pix_fmt',
    'yuv420p',
    '-movflags',
    '+faststart',
    '-an',
    output,
  ]
  const result = spawnSync('ffmpeg', args, { stdio: 'inherit' })
  if (result.status !== 0) {
    throw new Error(`ffmpeg завершился с кодом ${String(result.status)} (ffmpeg установлен?)`)
  }
  const megabytes = statSync(output).size / 1024 / 1024
  console.log(`${output}: ${megabytes.toFixed(1)} МБ`)
  if (megabytes > WARN_AT_MB) {
    console.warn(`Файл близок к лимиту Contra (${String(CONTRA_LIMIT_MB)} МБ): подними crf (например, 22).`)
  }
}
