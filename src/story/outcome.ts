import { reactive } from 'vue'

/**
 * Что случилось на бирже: от этого зависит, с чем Лёха придёт к друзьям в финале.
 * Сюжет замыкается при любом исходе: выиграл он или проиграл, он идёт занимать.
 */
export const START_BALANCE = 12

export const outcome = reactive({ trades: 0, balance: START_BALANCE, borrowed: false })

export type Result = 'win' | 'lose' | 'none'

/** Итог для сюжета: не играл вовсе, выше стартового баланса — «выиграл», иначе — «проиграл». */
export const result = (): Result => (outcome.trades === 0 ? 'none' : outcome.balance > START_BALANCE ? 'win' : 'lose')
