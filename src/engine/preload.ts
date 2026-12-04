/**
 * Предзагрузка и декодирование картинок крупных планов: окно открывается уже с готовым рисунком, без «проявления» на глазах.
 * Объекты Image хранятся в карте, иначе браузер выбросит декодированную картинку из памяти.
 */
const cache = new Map<string, Promise<void>>()
const held: HTMLImageElement[] = []

export function preloadImage(url: string): Promise<void> {
  let promise = cache.get(url)
  if (!promise) {
    const img = new Image()
    img.decoding = 'async'
    img.src = url
    held.push(img)
    promise = img.decode().catch(() => undefined)
    cache.set(url, promise)
  }
  return promise
}

/** Ждёт картинку, но не дольше `ms`: на медленной сети окно всё равно откроется. */
export const whenReady = (url: string, ms = 900): Promise<void> =>
  Promise.race([preloadImage(url), new Promise<void>((resolve) => setTimeout(resolve, ms))])
