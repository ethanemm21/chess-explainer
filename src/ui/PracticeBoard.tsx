import type { Move } from 'chess.js'
import { ARROWS } from './BoardColumn'
import { Board } from './Board'
import type { Practice } from './usePractice'

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

interface Props {
  practice: Practice
  side: 'w' | 'b'
  /** The position to show until the round is ready. */
  before?: string
  /** The move that led to it. */
  last?: Move
}

/** The board of a practice round. No evaluation and no best move, because they give the answer away. */
export function PracticeBoard({ practice, side, before = START, last }: Props) {
  const { round, tried, question } = practice
  return (
    <section className="board-column" aria-label="Board" ref={practice.boardColumn}>
      <Board
        fen={practice.fen ?? before}
        flipped={side === 'b'}
        last={practice.last ?? last}
        arrows={
          tried?.feedback && !tried.accepted && !practice.why
            ? [{ startSquare: tried.move.from, endSquare: tried.move.to, color: ARROWS.played }]
            : []
        }
        exploring={practice.why !== null}
        locked={!practice.canMove}
        hint={practice.hinted && question ? question.move.from : null}
        onPick={() => {}}
        onMove={practice.play}
      />
      <div className="controls">
        <button type="button" disabled={!practice.canMove} onClick={practice.hint}>
          {practice.hinted ? 'Show the move' : 'Hint'}
        </button>
        <button type="button" disabled={!round} onClick={practice.again}>
          Start again
        </button>
      </div>
    </section>
  )
}
