import { mkdir, rm } from 'node:fs/promises'
import { join } from 'node:path'

import type { Page } from 'playwright-core'

/**
 * Часы страницы идут с шагом 1/60 с, а в видео уходит каждый второй шаг (30 кадров/с).
 * Шаг именно 1/60 с: движок сам снижает разрешение, если кадр длиннее ~30 мс,
 * и при шаге 33 мс это сработало бы на съёмке и размыло картинку.
 */
const TICK_MS = 1000 / 60
const TICKS_PER_FRAME = 2
export const VIDEO_FPS = 60 / TICKS_PER_FRAME

const JPEG_QUALITY = 92

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export interface RecorderOptions {
  /** Лёгкое движение мыши для параллакса (на телефоне выключено). */
  drift: boolean
  /** Слоу-мо: во сколько раз медленнее идёт сама анимация страницы (часы тикают реже). */
  slow: number
  /** Во сколько раз растянуть паузы и переходы между панелями. */
  pace: number
}

export class Recorder {
  private index = 0
  private startedAt = Date.now()
  private total = 0
  private readonly page: Page
  private readonly framesDir: string
  private readonly options: RecorderOptions

  // Параметры-свойства (`private readonly` в аргументах) Node в режиме strip-only не поддерживает.
  constructor(page: Page, framesDir: string, options: RecorderOptions) {
    this.page = page
    this.framesDir = framesDir
    this.options = options
  }

  /** Создаёт чистую папку для кадров. */
  async prepare(): Promise<void> {
    await rm(this.framesDir, { recursive: true, force: true })
    await mkdir(this.framesDir, { recursive: true })
  }

  /** Для расчёта оставшегося времени в логе. */
  expectFrames(total: number): void {
    this.total = total
  }

  get seconds(): number {
    return this.index / VIDEO_FPS
  }

  /** Двигает часы страницы на `ticks` шагов и ждёт, пока кадр дойдёт до экрана. */
  private async advance(ticks: number): Promise<void> {
    // сначала дать странице обработать события (скролл, клики), потом сдвигать часы
    await this.page.evaluate(() => window.__clock?.settle())
    await this.page.evaluate(
      async ([count, ms]) => {
        for (let i = 0; i < (count ?? 0); i += 1) window.__clock?.tick(ms ?? 0)
        await window.__clock?.settle()
      },
      [ticks, TICK_MS / this.options.slow] as const,
    )
  }

  /** Пока идёт загрузка арта, гоняем часы и ждём, когда пропадёт надпись загрузки. */
  async waitUntilReady(timeoutSeconds = 180): Promise<void> {
    const deadline = Date.now() + timeoutSeconds * 1000
    let clearChecks = 0
    while (clearChecks < 5) {
      if (Date.now() > deadline) throw new Error('Сайт не загрузился за отведённое время')
      await this.advance(1)
      const loading = await this.page.evaluate(() => document.body.innerText.includes('Printing the pages'))
      clearChecks = loading ? 0 : clearChecks + 1
      await sleep(40)
    }
    await this.advance(30)
  }

  /** Лёгкое движение мыши для параллакса на компьютере; на телефоне его нет. */
  private async drift(): Promise<void> {
    if (!this.options.drift) return
    const { width, height } = this.page.viewportSize() ?? { width: 1920, height: 1080 }
    const t = this.seconds
    const x = width / 2 + width * 0.09 * Math.sin((2 * Math.PI * t) / 9)
    const y = height / 2 + height * 0.08 * Math.sin((2 * Math.PI * t) / 6 + 1)
    await this.page.mouse.move(x, y)
  }

  /** Снимает один кадр видео. */
  private async capture(): Promise<void> {
    await this.drift()
    await this.advance(TICKS_PER_FRAME)
    await this.page.screenshot({
      path: join(this.framesDir, `frame-${String(this.index).padStart(5, '0')}.jpg`),
      type: 'jpeg',
      quality: JPEG_QUALITY,
    })
    this.index += 1
    if (this.index % 60 === 0) this.logProgress()
  }

  private logProgress(): void {
    const perFrame = (Date.now() - this.startedAt) / this.index
    const left = this.total > 0 ? Math.round((perFrame * (this.total - this.index)) / 1000) : 0
    const of = this.total > 0 ? `/${String(this.total)}` : ''
    console.log(
      `кадры ${String(this.index)}${of} · ${String(Math.round(perFrame))} мс/кадр${left > 0 ? ` · осталось ~${String(left)} с` : ''}`,
    )
  }

  /** Держит кадр `seconds` секунд видео (до растяжения `pace`). */
  async hold(seconds: number): Promise<void> {
    const frames = Math.round(seconds * this.options.pace * VIDEO_FPS)
    for (let i = 0; i < frames; i += 1) await this.capture()
  }

  /** Плавно листает к панели `to` за `seconds` секунд (положение — доля высоты окна). */
  async scrollTo(to: number, seconds: number): Promise<void> {
    const from = await this.page.evaluate(() => {
      const scroller = document.querySelector<HTMLElement>('.scroller')
      if (!scroller) throw new Error('Не найден .scroller')
      return scroller.scrollTop / scroller.clientHeight
    })
    const frames = Math.max(1, Math.round(seconds * this.options.pace * VIDEO_FPS))
    for (let i = 1; i <= frames; i += 1) {
      const position = from + (to - from) * easeInOut(i / frames)
      await this.page.evaluate((p) => {
        const scroller = document.querySelector<HTMLElement>('.scroller')
        if (scroller) scroller.scrollTop = p * scroller.clientHeight
      }, position)
      await this.capture()
    }
  }

  /**
   * Нажимает на первый видимый элемент (через `click()` страницы: проверки Playwright ждут
   * настоящие кадры). Крупный план `.dive` один на страницу и скрыт, пока закрыт.
   */
  async click(selector: string): Promise<void> {
    await this.page.evaluate((sel) => {
      const element = [...document.querySelectorAll<HTMLElement>(sel)].find((el) => el.getClientRects().length > 0)
      if (!element) throw new Error(`Не найден видимый элемент: ${sel}`)
      element.click()
    }, selector)
  }

  /** Для статичных кадров: прокрутка сразу и выдержка без съёмки, чтобы всё успело прорисоваться. */
  async jumpTo(position: number, settleSeconds: number): Promise<void> {
    await this.page.evaluate((p) => {
      const scroller = document.querySelector<HTMLElement>('.scroller')
      if (scroller) scroller.scrollTop = p * scroller.clientHeight
    }, position)
    const ticks = Math.round(settleSeconds * 60)
    for (let done = 0; done < ticks; done += 15) await this.advance(Math.min(15, ticks - done))
  }

  /** Сохраняет текущий вид как JPEG. */
  async still(path: string): Promise<void> {
    await this.page.screenshot({ path, type: 'jpeg', quality: JPEG_QUALITY })
  }
}
