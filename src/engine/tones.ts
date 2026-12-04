/** Доли пикселей, которые уходят в заливку, плотную штриховку и редкую штриховку; остальное — бумага. */
const SHARES = [0.3, 0.42, 0.56] as const
/** Ночные кадры: почти всё чёрное, бумага остаётся в светах. */
const NIGHT_SHARES = [0.7, 0.8, 0.88] as const
const SAMPLE_W = 96
const SAMPLE_H = 54
const FALLBACK: [number, number, number] = [0.25, 0.5, 0.75]

/**
 * Пороги яркости для стилизации слоя: по гистограмме самой картинки (учитываются только непрозрачные пиксели),
 * поэтому тёмный и светлый кадры получают одинаково сбалансированное соотношение чёрного, штриховки и бумаги.
 */
export function lumaThresholds(image: CanvasImageSource, night = false): [number, number, number] {
  const shares = night ? NIGHT_SHARES : SHARES
  const canvas = document.createElement('canvas')
  canvas.width = SAMPLE_W
  canvas.height = SAMPLE_H
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return FALLBACK
  ctx.drawImage(image, 0, 0, SAMPLE_W, SAMPLE_H)
  const { data } = ctx.getImageData(0, 0, SAMPLE_W, SAMPLE_H)

  const values: number[] = []
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3]! < 128) continue
    values.push((0.2126 * data[i]! + 0.7152 * data[i + 1]! + 0.0722 * data[i + 2]!) / 255)
  }
  if (values.length < 50) return FALLBACK
  values.sort((a, b) => a - b)
  const at = (share: number) => values[Math.min(values.length - 1, Math.floor(values.length * share))]!
  return [at(shares[0]), at(shares[1]), at(shares[2])]
}
