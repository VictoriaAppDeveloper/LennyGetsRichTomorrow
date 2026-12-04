import type { Recorder } from './recorder.ts'

/** Номера панелей в прокрутке: порядок кадров в `src/story/story.en.ts`. */
const PANEL = { cover: 0, alarm: 1, idea: 2, friends: 3, strategy: 4, crypto: 5, finale: 6 } as const

const SCROLL = 1.6

/** Открывает крупный план предмета (`.spot`), выполняет действия внутри и закрывает его. */
async function inDive(rec: Recorder, label: string, body: () => Promise<void>): Promise<void> {
  await rec.click(`.spot[aria-label^="${label}:"]`)
  await rec.hold(1.3)
  await body()
  await rec.click('.dive__close')
  await rec.hold(0.9)
}

/**
 * Маршрут ролика (~80 с): обложка, будильник, идея с телефоном, друзья, салфетка со
 * стратегией, биржа, финал. Тот же сценарий для компьютера и для вертикального видео.
 */
export async function playTour(rec: Recorder): Promise<void> {
  // обложка: даём доиграть входную анимацию
  await rec.hold(7)

  await rec.scrollTo(PANEL.alarm, SCROLL)
  await rec.hold(4.5)

  await rec.scrollTo(PANEL.idea, SCROLL)
  await rec.hold(2)
  await inDive(rec, 'Phone', async () => {
    await rec.click('.ideas__btn')
    await rec.hold(3.2)
  })
  await rec.hold(1.2)

  await rec.scrollTo(PANEL.friends, SCROLL)
  await rec.hold(4.5)

  await rec.scrollTo(PANEL.strategy, SCROLL)
  await rec.hold(2)
  await inDive(rec, 'Napkin', async () => {
    for (let step = 0; step < 3; step += 1) {
      await rec.click('.strategy__btn')
      await rec.hold(1.3)
    }
  })
  await rec.hold(1)

  await rec.scrollTo(PANEL.crypto, SCROLL)
  await rec.hold(2)
  await inDive(rec, 'Monitor', async () => {
    for (let trade = 0; trade < 3; trade += 1) {
      await rec.click('.crypto__btn')
      await rec.hold(1.5)
    }
  })
  await rec.hold(1)

  await rec.scrollTo(PANEL.finale, SCROLL)
  await rec.hold(7)
}

export const STILL_PANELS: ReadonlyArray<{ name: string; position: number }> = [
  { name: 'cover', position: PANEL.cover },
  { name: '01-alarm', position: PANEL.alarm },
  { name: '02-idea', position: PANEL.idea },
  { name: '03-friends', position: PANEL.friends },
  { name: '04-strategy', position: PANEL.strategy },
  { name: '05-crypto', position: PANEL.crypto },
  { name: '06-finale', position: PANEL.finale },
]
