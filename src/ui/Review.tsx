import { useEffect, useState } from 'react'
import { Chessboard } from 'react-chessboard'
import { moveLabel, playerName, type Game } from '../chess/game'
import type { Engine } from '../engine/engine'
import { EvalBar } from './EvalBar'
import { MomentList } from './MomentList'
import { MoveList } from './MoveList'
import { useAnalysis } from './useAnalysis'

const HIGHLIGHT = { backgroundColor: 'rgba(245, 200, 60, 0.5)' }

interface Props {
  game: Game
  /** Whose side of the board to start from. */
  side: 'w' | 'b'
  engine: Engine
}

export function Review({ game, side, engine }: Props) {
  const { evaluations, moments, progress, error } = useAnalysis(game, engine)
  const [ply, setPly] = useState(0)
  const [flipped, setFlipped] = useState(side === 'b')
  const last = game.moves.length

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
      const target = event.target as HTMLElement
      if (target.closest('input, textarea, select')) return
      if (event.key === 'ArrowLeft') setPly((now) => Math.max(0, now - 1))
      else if (event.key === 'ArrowRight') setPly((now) => Math.min(last, now + 1))
      else if (event.key === 'Home') setPly(0)
      else if (event.key === 'End') setPly(last)
      else return
      event.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [last])

  const move = ply > 0 ? game.moves[ply - 1] : undefined
  const top = flipped ? 'w' : 'b'
  const bottom = flipped ? 'b' : 'w'

  return (
    <div className="review">
      <section className="board-column" aria-label="Board">
        <p className="player">{playerName(game, top)}</p>
        {/* Display only. Without inert, every piece is a tab stop and blocks scrolling on phones. */}
        <div className="board-row">
          <EvalBar evaluation={evaluations[ply]} flipped={flipped} />
          <div className="board" inert>
            <Chessboard
              options={{
                id: 'review',
                position: game.fens[ply]!,
                boardOrientation: flipped ? 'black' : 'white',
                allowDragging: false,
                allowDrawingArrows: false,
                animationDurationInMs: 200,
                squareStyles: move ? { [move.from]: HIGHLIGHT, [move.to]: HIGHLIGHT } : {},
              }}
            />
          </div>
        </div>
        <p className="player">{playerName(game, bottom)}</p>
        <p className="position" role="status" aria-label="Current move">
          {move ? `${moveLabel(move)} ${move.san}` : 'Starting position'}
        </p>
        <div className="controls">
          <button type="button" disabled={ply === 0} onClick={() => setPly(0)}>
            Start
          </button>
          <button type="button" disabled={ply === 0} onClick={() => setPly(ply - 1)}>
            Back
          </button>
          <button type="button" disabled={ply === last} onClick={() => setPly(ply + 1)}>
            Next
          </button>
          <button type="button" disabled={ply === last} onClick={() => setPly(last)}>
            End
          </button>
          <button type="button" onClick={() => setFlipped(!flipped)}>
            Flip
          </button>
        </div>
      </section>
      <div className="side-column">
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {progress && (
          <label className="progress">
            {progress.label}
            <progress value={progress.done} max={progress.total || 1} />
          </label>
        )}
        {!error && (
          <MomentList
            moments={moments}
            working={progress !== null}
            onOpen={(moment) => setPly(moment.index + 1)}
          />
        )}
        <MoveList game={game} ply={ply} onSelect={setPly} />
      </div>
    </div>
  )
}
