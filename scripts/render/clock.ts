/**
 * Виртуальные часы страницы: `requestAnimationFrame` и `performance.now` двигаются только
 * когда скрипт рендера вызывает `tick()`, поэтому каждый снятый кадр ровно на один шаг
 * позже предыдущего — как бы медленно ни работал браузер при съёмке.
 */
export interface VirtualClock {
  /** Сдвигает время на `ms` и запускает накопленные колбэки анимации. */
  tick: (ms: number) => void
  /** Ждёт два настоящих кадра браузера: события скролла и отрисовка дошли до экрана. */
  settle: () => Promise<void>
}

declare global {
  interface Window {
    __clock?: VirtualClock
  }
}

/**
 * Запускается внутри страницы до любых её скриптов (`page.addInitScript`), поэтому
 * самодостаточна: никаких импортов и обращений к переменным модуля.
 */
export function installVirtualClock(): void {
  let now = 0
  let nextId = 0
  const queue = new Map<number, FrameRequestCallback>()
  const nativeFrame = window.requestAnimationFrame.bind(window)

  performance.now = () => now
  window.requestAnimationFrame = (callback) => {
    nextId += 1
    queue.set(nextId, callback)
    return nextId
  }
  window.cancelAnimationFrame = (id) => {
    queue.delete(id)
  }
  // CSS-анимации и переходы (веки в POV-кадре, пузыри реплик, пульсация предметов) идут по
  // настоящим часам браузера, а съёмка кадра занимает сотни миллисекунд: без этого они в видео
  // моргали бы и пульсировали в разы чаще. Ставим их на паузу и ведём по виртуальному времени.
  const startedAt = new WeakMap<Animation, number>()
  function syncAnimations(): void {
    for (const animation of document.getAnimations()) {
      let start = startedAt.get(animation)
      if (start === undefined) {
        start = now
        startedAt.set(animation, start)
        animation.pause()
      }
      animation.currentTime = now - start
    }
  }

  window.__clock = {
    tick(ms) {
      now += ms
      syncAnimations()
      const callbacks = [...queue.values()]
      queue.clear()
      for (const callback of callbacks) callback(now)
    },
    settle() {
      return new Promise((resolve) => {
        nativeFrame(() => {
          nativeFrame(() => {
            resolve()
          })
        })
      })
    },
  }
}
