import { useEffect, useState } from 'react'
import type { Step } from '../review/line'

/** Long enough to look at the board and read the text. */
export const readingTime = ({ text, note }: Step) => 1000 + 35 * (text.length + (note?.length ?? 0))

/** People can ask their device for less motion. */
export const prefersStillness = () =>
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

/** Steps through a line by itself until the end, or until it is paused. */
export function useAutoplay(steps: readonly Step[] | null, step: number, onNext: () => void) {
  const [playing, setPlaying] = useState(false)
  const current = steps?.[step]
  const atEnd = steps !== null && step >= steps.length - 1

  useEffect(() => {
    if (!playing || !current || atEnd) return
    const timer = setTimeout(onNext, readingTime(current))
    return () => clearTimeout(timer)
    // onNext changes on every render. Restarting for it would keep putting the move off.
  }, [playing, current, atEnd])

  return {
    playing: playing && !atEnd,
    /** People who ask their device for less motion press Play themselves. */
    start: () => setPlaying(!prefersStillness()),
    play: () => setPlaying(true),
    pause: () => setPlaying(false),
  }
}
