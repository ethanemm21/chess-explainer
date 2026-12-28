import { useRef } from 'react'
import { chanceFor, describeEvaluation, type Evaluation } from '../review/analyze'

/** Fills with white as White's chances grow. The side at the bottom of the board fills from the bottom. */
export function EvalBar({ evaluation, flipped }: { evaluation?: Evaluation; flipped: boolean }) {
  // While a new score is on its way, stay where it was instead of jumping to the middle.
  const latest = useRef(50)
  if (evaluation) latest.current = chanceFor(evaluation, 'w')
  const white = latest.current
  const text = evaluation ? describeEvaluation(evaluation) : ''
  return (
    <div
      className={flipped ? 'eval-bar flipped' : 'eval-bar'}
      role="img"
      aria-label={text ? `Evaluation ${text}` : 'Evaluation not ready yet'}
    >
      <div className="eval-white" style={{ height: `${white}%` }} />
      <span className={white >= 50 ? 'eval-text on-white' : 'eval-text on-black'}>{text}</span>
    </div>
  )
}
