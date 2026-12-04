/** Published, accepted character assets; absent fields never request draft art. */
export interface CharacterAnimationArt {
  face?: {
    url: string
    /** Bottom-left origin and size in source-pose UV coordinates. */
    box: readonly [number, number, number, number]
    grid: readonly [number, number]
    cellSize: readonly [number, number]
    posterMouth: number
  }
  poseB?: string
  /** Approved full source-sized keyed pose, aligned with the base body and head. */
  poseGesture?: string
  posePeriod: number
}
