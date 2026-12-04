export type CharId = 'lyokha' | 'gosha' | 'dima' | 'sanya'

/** Выражение лица: у каждого — своя картинка-вариация `face_<mood>.webp`. */
export type Mood = 'sleepy' | 'dreamy' | 'grin' | 'smirk' | 'stern' | 'chill' | 'panic'

/** Вид пузыря: речь, мысль (облачко) или крик. */
export type Tone = 'say' | 'think' | 'shout'

/** Цвет кадра: основа плейсхолдер-фона и оттенок оформления. */
export type Tint = 'ink' | 'cream' | 'yellow' | 'mint' | 'sky'

/** Интерактивный виджет поверх кадра. */
export type WidgetId = 'idea' | 'strategy' | 'crypto'

export interface Line {
  who: CharId
  text: string
  tone?: Tone
}

/** Персонаж в кадре: выходит из `from` и приходит в `to` (по горизонтали, -1..1) пока кадр скроллится в экран. */
export interface ActorConfig {
  id: CharId
  mood: Mood
  from: number
  to: number
  /** Если Лёха занял у этого героя на бирже, показывается его вариант позы `<id>_pose_<variant>` (например, раздетый Гоша). */
  variantWhenBorrowed?: string
}

/** Предмет в кадре, на который можно нажать: открывается крупный план `dive_<dive>`. */
export interface Hotspot {
  /** Имя слоя предмета, например `obj_alarm`. */
  obj: string
  /** Имя крупного плана без префикса кадра, например `dive_alarm`. */
  dive: string
  label: string
  /** Призыв на кнопке-подсказке у предмета («Подсмотреть идеи»); нет — показывается `label`. */
  cta?: string
  /** Главный интерактив кадра: призыв у предмета крупнее и заметнее (монитор биржи). */
  emphasis?: boolean
  caption: string
  /** Виджет, который живёт на «экране» крупного плана. */
  widget?: WidgetId
  /** Короткий текст на пустой поверхности крупного плана (циферблат). */
  face?: string
}

/** Один кадр манги = один экран (100vh). */
export interface Frame {
  id: string
  time?: string
  title: string
  tint: Tint
  actors: ActorConfig[]
  lines?: Line[]
  /** Реплики в зависимости от исхода на бирже (см. story/outcome.ts); нет нужного — идут `lines`. */
  /** Реплики, если Лёха занял у Гоши на бирже (см. story/outcome.ts); приоритетнее `linesByResult`. */
  linesBorrowed?: Line[]
  linesByResult?: Partial<Record<'win' | 'lose' | 'none', Line[]>>
  caption?: string
  /** Врезка с крупным планом лица в углу кадра. */
  inset?: { who: CharId; mood: Mood }
  /** Ночной кадр: в стилизации фон остаётся чёрным, бумага только в светах. */
  night?: boolean
  /** Звукоподражание на фоне кадра. */
  sfx?: string
  /** Центр звукоподражания в процентах кадра; по умолчанию — справа в середине. */
  sfxAt?: { x: number; y: number }
  /** То же для вертикального режима (там кадр другой формы). */
  sfxAtPortrait?: { x: number; y: number }
  widget?: WidgetId
  hotspots?: Hotspot[]
  /** Кадр «глазами Лёхи»: самого героя в кадре нет, поверх кадра моргают веки (см. FrameOverlay). */
  pov?: boolean
  /** Кадрирование на узком экране (телефон в портрете): фокус по X и какую долю ширины кадра показывать. См. engine/fit.ts. */
  mobile?: { focus?: number; crop?: number; top?: number }
}

export interface Character {
  name: string
  hair: string
}

export interface IdeaOption {
  id: string
  title: string
  pitch: string
  reaction: Line[]
  verdict: string
}
