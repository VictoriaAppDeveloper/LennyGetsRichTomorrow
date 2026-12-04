import { CanvasTexture, SRGBColorSpace, Texture, TextureLoader, type WebGLRenderer } from 'three'
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js'
import ktxMap from './ktx.generated.json'

const loader = new TextureLoader()

/** Слои v3 — 3000×1688: в видеопамяти это ~20 МБ на слой. Шире 2048 экрану не нужно, на телефоне ещё меньше. */
const COARSE = window.matchMedia('(pointer: coarse)').matches
const MAX_TEXTURE_WIDTH = COARSE ? 1600 : 2048
/** Отладка медленной сети: `?slow=400` добавляет по 400 мс к загрузке каждой текстуры. */
const SLOW_MS = Number(new URLSearchParams(location.search).get('slow')) || 0

function prepare(texture: Texture): Texture {
  texture.colorSpace = SRGBColorSpace
  return texture
}

/** Крупную картинку перерисовывает в канвас меньшего размера; исходник освобождается. */
function downscaled(texture: Texture): Texture {
  const image = texture.image as HTMLImageElement
  if (!image || image.width <= MAX_TEXTURE_WIDTH) return texture
  const scale = MAX_TEXTURE_WIDTH / image.width
  const canvas = document.createElement('canvas')
  canvas.width = MAX_TEXTURE_WIDTH
  canvas.height = Math.round(image.height * scale)
  const ctx = canvas.getContext('2d')
  if (!ctx) return texture
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
  texture.dispose()
  return new CanvasTexture(canvas)
}

/**
 * Быстрый путь: скачивание, декодирование и уменьшение идут вне главного потока (createImageBitmap), без подвисаний при
 * загрузке кадров в фоне. Возвращает null, если файла нет, это не картинка или браузер не умеет — тогда работает запасной путь.
 */
async function loadBitmapTexture(url: string): Promise<Texture | null> {
  if (typeof createImageBitmap !== 'function') return null
  try {
    if (SLOW_MS) await new Promise((resolve) => setTimeout(resolve, SLOW_MS))
    const res = await fetch(url)
    if (!res.ok) return null
    const blob = await res.blob()
    if (!blob.type.startsWith('image/')) return null
    let bitmap = await createImageBitmap(blob, { premultiplyAlpha: 'none', imageOrientation: 'flipY' })
    if (bitmap.width > MAX_TEXTURE_WIDTH) {
      const small = await createImageBitmap(bitmap, {
        resizeWidth: MAX_TEXTURE_WIDTH,
        resizeQuality: 'high',
        premultiplyAlpha: 'none',
      })
      bitmap.close()
      bitmap = small
    }
    const texture = new Texture(bitmap)
    texture.flipY = false // отражено при декодировании
    texture.needsUpdate = true
    return prepare(texture)
  } catch {
    return null
  }
}

/** Запасной путь: загрузчик three.js и уменьшение через canvas. */
function loadClassic(url: string): Promise<Texture | null> {
  return new Promise((resolve) => {
    loader.load(
      url,
      (texture) => resolve(prepare(downscaled(texture))),
      undefined,
      () => resolve(null),
    )
  })
}

/** Сжатые текстуры слоёв (KTX2/BasisLZ, см. art-pipeline-v3/tools/ktx_export.py): по умолчанию на тач-устройствах (замер: 45–55 fps против 38–45), `?ktx=1` / `?ktx=0` — принудительно; WebP остаётся запасным путём. */
const ktxParam = new URLSearchParams(location.search).get('ktx')
const KTX_ON = ktxParam === '1' || (ktxParam !== '0' && COARSE)
const ktxUrls: Readonly<Record<string, string>> = ktxMap
let ktxLoader: KTX2Loader | null = null

async function loadKtx(url: string): Promise<Texture | null> {
  const compressed = ktxLoader && ktxUrls[url]
  if (!ktxLoader || !compressed) return null
  try {
    if (SLOW_MS) await new Promise((resolve) => setTimeout(resolve, SLOW_MS))
    const texture = await ktxLoader.loadAsync(compressed)
    return prepare(texture)
  } catch (err) {
    console.warn(`[stage] KTX2 failed, WebP used: ${url}`, err)
    return null
  }
}

const loadTexture = async (url: string): Promise<Texture | null> =>
  (await loadKtx(url)) ?? (await loadBitmapTexture(url)) ?? loadClassic(url)

const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))

/**
 * Загружает текстуру; если файла нет (арт ещё не положили) — рисует плейсхолдер.
 * Кэш конечный: ключи — только URL арта из конфигов, он не растёт во время работы.
 */
export class TextureStore {
  private cache = new Map<string, Promise<Texture | null>>()

  /** Определяет, какие сжатые форматы умеет видеокарта (ASTC, BC7, ETC2…), и готовит загрузчик KTX2. */
  setRenderer(renderer: WebGLRenderer) {
    if (!KTX_ON || ktxLoader) return
    ktxLoader = new KTX2Loader().setTranscoderPath('/basis/').detectSupport(renderer)
  }

  /** Необязательный арт: если файла нет (или это не картинка), вернёт null и ничего не рисует. */
  loadOptional(url: string): Promise<Texture | null> {
    const key = `optional:${url}`
    let promise = this.cache.get(key)
    if (!promise) {
      promise = loadTexture(url)
      this.cache.set(key, promise)
    }
    return promise
  }

  load(url: string, fallback: () => HTMLCanvasElement): Promise<Texture> {
    let promise = this.cache.get(url) as Promise<Texture> | undefined
    if (!promise) {
      promise = (async () => {
        if (!url.startsWith('placeholder:')) {
          const texture = await loadTexture(url)
          if (texture) return texture
          console.debug(`[stage] art not found, placeholder used: ${url}`)
        }
        return prepare(new CanvasTexture(fallback()))
      })()
      this.cache.set(url, promise)
    }
    return promise
  }

  private warmed = new WeakSet<Texture>()

  /** Заливает загруженные текстуры в видеопамять заранее, чтобы первый показ кадра не подвисал. `gate` — фоновый режим: по одной за отрисовку и только когда скролл спокоен. */
  async warm(renderer: WebGLRenderer, gate?: () => Promise<void>): Promise<void> {
    const textures = await Promise.all(this.cache.values())
    for (const texture of textures) {
      if (!texture || this.warmed.has(texture)) continue
      this.warmed.add(texture)
      renderer.initTexture(texture)
      if (gate) {
        await nextFrame()
        await gate()
      }
    }
  }

  async dispose(): Promise<void> {
    const textures = await Promise.all(this.cache.values())
    textures.forEach((texture) => texture?.dispose())
    this.cache.clear()
  }
}
