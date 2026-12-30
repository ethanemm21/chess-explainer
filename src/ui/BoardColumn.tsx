import type { Move } from 'chess.js'
import { useState } from 'react'
import { moveName } from '../chess/game'
import { LINE_NODES } from '../review/thresholds'

import { Board, type Arrow } from './Board'
import { EvalBar } from './EvalBar'
import { useEvaluation, type Explorer } from './useExplorer'

export const ARROWS = { move: '#2f7fd1', threat: '#d1453b', better: '#2e9e5b', played: '#e08a1e' }

interface Props {
  explorer: Explorer
  /** What to write above and below the board. */
  names?: { w: string; b: string }
  /** A choice in the game: the move played, and a better one. */
  choice?: { played: Move; better: Move } | null
}

/** The board with its controls. */
export function BoardColumn({ explorer, names, choice = null }: Props) {
  const { engine, fen, move, step, line, position, last, watching, playing, trying } = explorer
  const { go, flipped } = explorer
  const [showBest, setShowBest] = useState(false)
  // The arrows of a choice already show the better move.
  const best = useEvaluation(engine, showBest && !choice ? fen : null, LINE_NODES)
  const bestMove = best && best.over === null ? best.line.moves[0] : null
  const arrows: Arrow[] = []
  if (step) {
    arrows.push(arrow(step.move, ARROWS.move))
    if (step.threat) arrows.push(arrow(step.threat, ARROWS.threat))
  } else if (choice) {
    arrows.push(arrow(choice.played, ARROWS.played), arrow(choice.better, ARROWS.better))
  }
  if (bestMove) arrows.push(arrow(bestMove, ARROWS.better))

  const name = (side: 'w' | 'b') => names && <p className="player">{names[side]}</p>

  return (
    <section className="board-column" aria-label="Board" ref={explorer.boardColumn}>
      {name(flipped ? 'w' : 'b')}
      <div className="board-row">
        <EvalBar evaluation={explorer.evaluation} flipped={flipped} />
        <Board
          fen={fen}
          flipped={flipped}
          last={move}
          arrows={arrows}
          exploring={watching}
          onPick={explorer.pause}
          onMove={explorer.tryHere}
        />
      </div>
      {name(flipped ? 'b' : 'w')}
      <div className="controls">
        {!watching && (
          <button type="button" disabled={position === 0} onClick={() => go(0)}>
            Start
          </button>
        )}
        <button type="button" disabled={position === 0 && !trying} onClick={() => go(position - 1)}>
          Back
        </button>
        {watching && (
          <button
            type="button"
            className="play"
            disabled={!line || line.opening === last}
            onClick={explorer.togglePlay}
          >
            {playing ? 'Pause' : position === last ? 'Watch again' : 'Play'}
          </button>
        )}
        <button type="button" disabled={position === last} onClick={() => go(position + 1)}>
          Next
        </button>
        {!watching && (
          <button type="button" disabled={position === last} onClick={() => go(last)}>
            End
          </button>
        )}
        <button type="button" onClick={explorer.flip}>
          Flip
        </button>
        <button
          type="button"
          aria-label="Best move"
          aria-pressed={showBest}
          onClick={() => setShowBest(!showBest)}
        >
          Best<span className="wide-only"> move</span>
        </button>
      </div>
      <p
        className={watching ? 'position visually-hidden' : 'position'}
        role="status"
        aria-label="Current move"
      >
        {move ? moveName(move) : 'Starting position'}
      </p>
      {choice && !step && (
        <p className="legend">
          <span className="key played" /> Played: {choice.played.san}
          <span className="key better" /> Better: {choice.better.san}
        </p>
      )}
      {showBest && !choice && (
        <p className="legend" aria-live="polite">
          <span className="key better" />
          {!best
            ? 'Finding the best move...'
            : bestMove
              ? `Best move: ${moveName(bestMove)}`
              : 'The game is over here.'}
        </p>
      )}
      {!watching && (
        <p className="status hint">Try your own move: drag a piece, or tap it and then a square.</p>
      )}
      {explorer.branchError && (
        <p className="error" role="alert">
          {explorer.branchError}
        </p>
      )}
    </section>
  )
}

const arrow = ({ from, to }: { from: string; to: string }, color: string): Arrow => ({
  startSquare: from,
  endSquare: to,
  color,
})
