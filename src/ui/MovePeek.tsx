import type { Move } from 'chess.js'
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from 'react'
import { moveName } from '../chess/game'
import { describeMove } from '../review/sentences'
import { Board } from './Board'
import { prefersStillness } from './useAutoplay'

/** Long enough to skip lines the pointer only passes over. */
const HOVER_DELAY = 120
/** How long the position before the move stays in view. */
const BEFORE_MOVE = 700
/** Between the pointer and the board. */
const GAP = 28
const EDGE = 8

interface Props {
  move: Move
  /** The move before it, for the sentence. */
  previous: Move | undefined
  /** Who the visitor played. Their side is at the bottom. */
  side: 'w' | 'b'
  /** What this position is about. */
  note: string
  /** The text in `.peek-label` is kept clear of the board. */
  children: ReactNode
}

/**
 * A line about a move, with that move on a small board: beside the pointer with
 * a mouse, and under the line with the button, for touch screens and keyboards.
 */
export function MovePeek({ children, ...picture }: Props) {
  const [open, setOpen] = useState(false)
  const [pointer, setPointer] = useState<{ x: number; y: number } | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const id = useId()

  function leave() {
    clearTimeout(timer.current)
    setPointer(null)
  }
  function enter({ pointerType, currentTarget, clientX, clientY: y }: PointerEvent) {
    if (pointerType !== 'mouse') return
    const label = currentTarget.querySelector('.peek-label')
    const x = Math.max(clientX, label?.getBoundingClientRect().right ?? 0)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setPointer({ x, y }), HOVER_DELAY)
  }
  useEffect(() => () => clearTimeout(timer.current), [])

  return (
    <div className="peek">
      <div className="peek-line" onPointerEnter={enter} onPointerLeave={leave}>
        {children}
        <button
          type="button"
          className="peek-button"
          aria-expanded={open}
          aria-controls={id}
          aria-label={`Show ${moveName(picture.move)} on a board`}
          onClick={() => setOpen(!open)}
        >
          <BoardIcon />
        </button>
      </div>
      <div id={id}>{open && <Picture {...picture} />}</div>
      {pointer && !open && (
        <Floating at={pointer} onScroll={leave}>
          <Picture {...picture} />
        </Floating>
      )}
    </div>
  )
}

/** The position before the move, and then the move. */
function Picture({ move, previous, side, note }: Omit<Props, 'children'>) {
  const [played, setPlayed] = useState(prefersStillness)
  useEffect(() => {
    const timer = setTimeout(() => setPlayed(true), BEFORE_MOVE)
    return () => clearTimeout(timer)
  }, [])
  return (
    <div className="peek-picture">
      <Board
        fen={played ? move.after : move.before}
        flipped={side === 'b'}
        last={played ? move : undefined}
        arrows={[]}
        exploring={false}
        locked
        onPick={() => {}}
        onMove={() => {}}
      />
      <p>{describeMove(move, previous).text}</p>
      <p className="status">{note}</p>
    </div>
  )
}

/** Beside the pointer, and always whole on the screen. */
function Floating(props: {
  at: { x: number; y: number }
  onScroll: () => void
  children: ReactNode
}) {
  const { at, onScroll, children } = props
  const box = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const { style, offsetWidth: width, offsetHeight: height } = box.current!
    const right = at.x + GAP
    const fits = right + width + EDGE <= window.innerWidth
    const top = Math.min(at.y - height / 2, window.innerHeight - height - EDGE)
    style.left = `${Math.max(fits ? right : at.x - GAP - width, EDGE)}px`
    style.top = `${Math.max(top, EDGE)}px`
  }, [at])
  // The line moves away from under the pointer.
  useEffect(() => {
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  })
  // Screen readers get the same from the button.
  return (
    <div className="peek-floating" ref={box} aria-hidden="true">
      {children}
    </div>
  )
}

export const BoardIcon = () => (
  <svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true">
    <rect x="1" y="1" width="14" height="14" rx="1.5" fill="none" stroke="currentColor" />
    <path
      d="M1 1h4.7v4.7H1zM10.3 1H15v4.7h-4.7zM5.7 5.7h4.6v4.6H5.7zM1 10.3h4.7V15H1zM10.3 10.3H15V15h-4.7z"
      fill="currentColor"
    />
  </svg>
)
