import { createServer, type ViteDevServer } from 'vite'

import { installVirtualClock } from './clock.ts'

/**
 * Окно браузера видимое: так Chromium использует настоящую видеокарту. Без окна
 * (`RENDER_HEADLESS=1`) он уходит на программный WebGL — работает, но заметно медленнее.
 * Браузер: установленный Google Chrome, либо свой через `CHROMIUM_PATH`.
 */
const HEADLESS = process.env.RENDER_HEADLESS === '1'
const GPU_ARGS = ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--hide-scrollbars']

export interface DeviceProfile {
  viewport: { width: number; height: number }
  deviceScaleFactor: number
  isMobile: boolean
  hasTouch: boolean
}

/** Видео для компьютера: 16:9, 30 кадров/с. */
export const DESKTOP: DeviceProfile = {
  viewport: { width: 1920, height: 1080 },
  deviceScaleFactor: 1,
  isMobile: false,
  hasTouch: false,
}

/** Экран размером с iPhone 14/15; ×2 даёт чёткое вертикальное видео 780 × 1688. */
export const PHONE: DeviceProfile = {
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
}

/** Статичные кадры для карточки проекта на Contra (рекомендованный размер 1600 × 1200). */
export const STILLS: DeviceProfile = {
  viewport: { width: 1600, height: 1200 },
  deviceScaleFactor: 1,
  isMobile: false,
  hasTouch: false,
}

export interface RenderSession {
  page: import('playwright-core').Page
  close: () => Promise<void>
}

/** Поднимает dev-сервер Vite и открывает сайт в Chromium с виртуальными часами. */
export async function openRenderSession(device: DeviceProfile): Promise<RenderSession> {
  let playwright: typeof import('playwright-core')
  try {
    playwright = await import('playwright-core')
  } catch {
    throw new Error('Не найден playwright-core. Установи его: pnpm add -D playwright-core')
  }

  const server: ViteDevServer = await createServer({ server: { port: 0 }, logLevel: 'warn' })
  await server.listen()
  const base = server.resolvedUrls?.local[0]
  if (!base) throw new Error('Vite не вернул адрес dev-сервера')

  const executablePath = process.env.CHROMIUM_PATH
  const browser = await playwright.chromium.launch({
    headless: HEADLESS,
    args: GPU_ARGS,
    ...(executablePath ? { executablePath } : { channel: 'chrome' }),
  })
  const page = await browser.newPage(device)
  await page.addInitScript(installVirtualClock)
  await page.goto(base, { waitUntil: 'load' })
  // Служебные оверлеи dev-режима (кнопка Vue DevTools) живут вне #app.
  await page.addStyleTag({ content: 'body > :not(#app) { display: none !important; }' })

  return {
    page,
    close: async () => {
      await browser.close()
      await server.close()
    },
  }
}
