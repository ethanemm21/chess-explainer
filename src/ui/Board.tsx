import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js'
import { useEffect, useRef, useState } from 'react'
import { Chessboard } from 'react-chessboard'
import { PIECE_NAMES } from '../chess/words'

const HIGHLIGHT = { backgroundColor: 'rgba(245, 200, 60, 0.5)' }
const SELECTED = { backgroundColor: 'rgba(47, 127, 209, 0.55)' }
const dot = (size: string) => ({
  backgroundImage: `radial-gradient(circle, rgba(20, 60, 45, 0.45) ${size}, transparent calc(${size} + 1%))`,
})
const HINT = { backgroundColor: 'rgba(46, 158, 91, 0.6)' }
const RING = { boxShadow: 'inset 0 0 0 4px rgba(20, 60, 45, 0.5)' }

export interface Arrow {
  startSquare: string
  endSquare: string
  color: string
}

interface Props {
  fen: string
  flipped: boolean
  /** The move that led here. */
  last: Move | undefined
  arrows: Arrow[]
  /** The board shows a line instead of the game. */
  exploring: boolean
  /** Nobody can move a piece right now. */
  locked?: boolean
  /** A square to point out. */
  hint?: Square | null
  /** Someone picked up a piece, so the board should hold still. */
  onPick: () => void
  /** Someone made a legal move on the board. */
  onMove: (move: Move) => void
}

/** The board. Pieces can be dragged, or tapped and then sent to a square. */
export function Board({
  fen,
  flipped,
  last,
  arrows,
  exploring,
  locked = false,
  hint = null,
  onPick,
  onMove,
}: Props) {
  const box = useRef<HTMLDivElement>(null)
  // Both belong to one position, so they stop counting as soon as the board changes.
  const [picked, setPicked] = useState<{ fen: string; square: Square } | null>(null)
  const [promoting, setPromoting] = useState<{ fen: string; options: Move[] } | null>(null)
  const selected = !locked && picked?.fen === fen ? picked.square : null
  const promotions = !locked && promoting?.fen === fen ? promoting.options : null
  const targets = selected ? movesFrom(fen, selected) : []
  const turn = fen.split(' ')[1]

  // The library makes every piece a tab stop, which puts 32 stops before the controls.
  useEffect(() => {
    const board = box.current!
    const clear = () => {
      for (const piece of board.querySelectorAll('[tabindex]')) piece.removeAttribute('tabindex')
    }
    clear()
    const observer = new MutationObserver(clear)
    observer.observe(board, { childList: true, subtree: true })
    return () => observer.disconnect()
  }, [])

  function pick(square: Square) {
    onPick()
    setPromoting(null)
    setPicked({ fen, square })
  }

  function choose(options: Move[]): boolean {
    setPicked(null)
    setPromoting(options.length > 1 ? { fen, options } : null)
    if (options.length !== 1) return false
    onMove(options[0]!)
    return true
  }

  function click(square: Square) {
    if (locked) return
    const options = targets.filter(({ to }) => to === square)
    if (options.length > 0) return void choose(options)
    // Not the piece the library reports: that one lags behind while pieces are still moving.
    if (new Chess(fen).get(square)?.color === turn && square !== selected) return pick(square)
    setPromoting(null)
    setPicked(null)
  }

  const squareStyles: Record<string, object> = {}
  if (last) squareStyles[last.from] = squareStyles[last.to] = HIGHLIGHT
  if (hint) squareStyles[hint] = HINT
  if (selected) squareStyles[selected] = SELECTED
  for (const { to, captured } of targets) {
    squareStyles[to] = { ...squareStyles[to], ...(captured ? RING : dot('16%')) }
  }

  return (
    <div className="board-frame">
      <div
        className={exploring ? 'board exploring' : 'board'}
        data-turn={locked ? 'none' : turn}
        ref={box}
      >
        <Chessboard
          options={{
            id: 'review',
            position: fen,
            boardOrientation: flipped ? 'black' : 'white',
            allowDrawingArrows: false,
            allowDragOffBoard: false,
            // Below this, a shaky click still counts as a click.
            dragActivationDistance: 5,
            animationDurationInMs: 200,
            canDragPiece: ({ piece }) => !locked && piece.pieceType.startsWith(turn!),
            onPieceDrag: ({ square }) => square && pick(square as Square),
            onPieceDragCancel: () => setPicked(null),
            onPieceDrop: ({ sourceSquare, targetSquare }) =>
              choose(
                movesFrom(fen, sourceSquare as Square).filter(({ to }) => to === targetSquare),
              ),
            onSquareClick: ({ square }) => click(square as Square),
            squareStyles,
            arrows,
          }}
        />
      </div>
      {promotions && (
        <div className="promotion" role="group" aria-label="Choose the new piece">
          <span>Turn the pawn into a:</span>
          {promotions.map((move) => (
            <button key={move.promotion} type="button" onClick={() => choose([move])}>
              {PIECE_NAMES[move.promotion as PieceSymbol]}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

const movesFrom = (fen: string, square: Square) => new Chess(fen).moves({ square, verbose: true })
