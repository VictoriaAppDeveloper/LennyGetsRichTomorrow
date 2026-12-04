import type { Mood, Tint } from '@/story/story.types'
import type { BgLayer } from './rigs'
import { ART_V3 } from './art'

const INK = ART_V3 ? '#0C0C0C' : '#252525'
const PAPER = '#F4F3EE'
const PINK = '#FF4FB8'
const SKIN = ART_V3 ? PAPER : '#F4D7B6'
const KEY_GREEN = '#00FF00'

const TINTS: Record<Tint, string> = {
  ink: '#252525',
  cream: '#EFEEE2',
  yellow: '#FFB400',
  mint: '#9CCFA8',
  sky: '#5BA7DC',
}

function canvas(w: number, h: number) {
  const el = document.createElement('canvas')
  el.width = w
  el.height = h
  const ctx = el.getContext('2d')
  if (!ctx) throw new Error('2D canvas is unavailable')
  return { el, ctx }
}

/** Глаза и рот для выражения; координаты — вокруг центра головы (cx, cy). */
function drawFace(ctx: CanvasRenderingContext2D, mood: Mood, cx: number, cy: number) {
  ctx.strokeStyle = INK
  ctx.fillStyle = INK
  ctx.lineWidth = 7
  ctx.lineCap = 'round'
  const eye = (dx: number, draw: (x: number) => void) => draw(cx + dx)
  const dot = (x: number, y = cy, r = 8) => {
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }
  const line = (x: number, y = cy) => {
    ctx.beginPath()
    ctx.moveTo(x - 20, y)
    ctx.lineTo(x + 20, y)
    ctx.stroke()
  }
  const arc = (x: number, up: boolean) => {
    ctx.beginPath()
    ctx.arc(x, cy + (up ? 8 : -8), 20, up ? Math.PI : 0, up ? 0 : Math.PI)
    ctx.stroke()
  }
  const draw = {
    sleepy: (x: number) => line(x),
    dreamy: (x: number) => dot(x, cy - 8),
    grin: (x: number) => arc(x, true),
    smirk: (x: number) => dot(x),
    stern: (x: number) => dot(x),
    chill: (x: number) => arc(x, false),
    panic: (x: number) => dot(x, cy, 16),
  }[mood]
  eye(-40, draw)
  eye(40, draw)

  ctx.beginPath()
  if (mood === 'grin' || mood === 'panic') ctx.arc(cx, cy + 40, 24, 0, Math.PI)
  else if (mood === 'stern') (ctx.moveTo(cx - 20, cy + 50), ctx.lineTo(cx + 20, cy + 50))
  else ctx.arc(cx, cy + 36, 22, 0.2 * Math.PI, 0.8 * Math.PI)
  ctx.stroke()
}

/** Кукла-заглушка 512×1024 на ключевом зелёном фоне: тот же формат, что у настоящего арта. */
export function dollCanvas(hair: string, mood: Mood | null): HTMLCanvasElement {
  if (ART_V3) hair = INK
  const { el, ctx } = canvas(512, 1024)
  ctx.fillStyle = KEY_GREEN
  ctx.fillRect(0, 0, 512, 1024)
  ctx.strokeStyle = INK
  ctx.lineWidth = 6

  const part = (fill: string, draw: () => void) => {
    ctx.fillStyle = fill
    ctx.beginPath()
    draw()
    ctx.fill()
    ctx.stroke()
  }
  part(hair, () => ctx.ellipse(256, 150, 98, 100, 0, 0, Math.PI * 2))
  part(ART_V3 ? PINK : '#EFEEE2', () => ctx.roundRect(190, 250, 132, 300, 28))
  part(SKIN, () => ctx.roundRect(120, 270, 56, 240, 24))
  part(SKIN, () => ctx.roundRect(336, 270, 56, 240, 24))
  part(INK, () => ctx.roundRect(196, 540, 56, 420, 20))
  part(INK, () => ctx.roundRect(260, 540, 56, 420, 20))
  part(SKIN, () => ctx.ellipse(256, 175, 80, 88, 0, 0, Math.PI * 2))
  part(hair, () => ctx.ellipse(256, 118, 88, 44, 0, Math.PI, Math.PI * 2))
  drawFace(ctx, mood ?? 'chill', 256, 180)
  return el
}

/** Заглушки фона 960×540: далёкий слой цельный, средний и ближний с прозрачностью. */
export function layerCanvas(layer: BgLayer | string, tint: Tint): HTMLCanvasElement {
  const { el, ctx } = canvas(960, 540)
  // Пропавший предмет не должен добавлять посторонний силуэт поверх мебели.
  if (layer.startsWith('obj_')) return el
  if (layer === 'far') {
    if (ART_V3) {
      ctx.fillStyle = tint === 'ink' ? INK : PAPER
      ctx.fillRect(0, 0, 960, 540)
      return el
    }
    const g = ctx.createLinearGradient(0, 0, 0, 540)
    g.addColorStop(0, TINTS[tint])
    g.addColorStop(1, tint === 'ink' ? '#3a3a3a' : '#EFEEE2')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 960, 540)
  } else if (layer === 'mid' || layer === 'back') {
    ctx.fillStyle = ART_V3 ? (tint === 'ink' ? PAPER : INK)
      : tint === 'ink' ? 'rgb(239 238 226 / 0.1)' : 'rgb(37 37 37 / 0.18)'
    for (let i = 0; i < 6; i++) ctx.fillRect(40 + i * 160, 200 + ((i * 53) % 90), 110, 340)
  } else {
    ctx.fillStyle = ART_V3 ? INK : 'rgb(37 37 37 / 0.85)'
    ctx.fillRect(0, 500, 960, 40)
    ctx.beginPath()
    ctx.arc(0, 540, 120, Math.PI, Math.PI * 1.5)
    ctx.arc(960, 540, 90, Math.PI * 1.5, 0)
    ctx.fill()
  }
  return el
}
