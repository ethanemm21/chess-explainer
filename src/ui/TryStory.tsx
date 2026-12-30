import type { Move } from 'chess.js'
import { moveName } from '../chess/game'
import { describeLead } from '../chess/words'
import type { Line } from '../review/line'
import type { Attempt, Judgement } from '../review/tryMove'
import { LineMoves } from './LineMoves'

/** A move made on the board, what Stockfish thinks of it, and the step being shown. */
export interface Trying {
  attempt: Attempt
  judgement: Judgement | null
  /** Best play from there. It takes longer than the judgement. */
  line: Line | null
  step: number
}

interface Props {
  trying: Trying
  error: string | null
  /** Where "Back" leads. */
  origin: 'game' | 'key moment' | 'opening' | 'line'
  onGo: (step: number) => void
  onShowBetter: (move: Move) => void
  onLeave: () => void
}

/** Says how good your own move is, and how the game would go on from there. */
export function TryStory({ trying, error, origin, onGo, onShowBetter, onLeave }: Props) {
  const { attempt, judgement, line, step } = trying
  const tried = attempt.steps.at(-1)!
  const steps = line?.steps ?? attempt.steps
  const { text, whiteLead, note } = steps[step]!
  const goesOn = steps.length > attempt.steps.length
  const better = judgement?.verdict.better

  return (
    <section className="card story" aria-label="Your move">
      <h2>
        {tried.source === 'yours' ? 'You tried' : "Stockfish's choice:"} {moveName(tried.move)}
      </h2>
      <div aria-live="polite">
        {judgement && (
          <p className={`verdict ${judgement.verdict.kind}`}>{judgement.verdict.text}</p>
        )}
        {!judgement && !error && <p className="status">Asking Stockfish...</p>}
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {better && (
        <button type="button" className="show-better" onClick={() => onShowBetter(better)}>
          Show {moveName(better)} instead
        </button>
      )}
      <div className="telling" aria-live="polite">
        <p className="sentence">{text}</p>
        <p className="material">{describeLead(whiteLead)}.</p>
        {note && <p className="note">{note}</p>}
      </div>
      {judgement && !line && !error && <p className="status">Working out what comes next...</p>}
      {line && goesOn && (
        <>
          <h3>If both sides play their best moves</h3>
          <LineMoves steps={steps} step={step} onGo={onGo} />
          <p className="outcome-text">{line.outcome.text}</p>
          <p className="status">Press Play to watch it, or make the next move yourself.</p>
        </>
      )}
      <button type="button" onClick={onLeave}>
        ← Back to the {origin}
      </button>
    </section>
  )
}
