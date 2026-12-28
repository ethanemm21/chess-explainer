import { chanceFor, describeEvaluation, type Evaluation } from '../review/analyze'

/** Fills with white as White's chances grow. The side at the bottom of the board fills from the bottom. */
export function EvalBar({ evaluation, flipped }: { evaluation?: Evaluation; flipped: boolean }) {
  const white = evaluation ? chanceFor(evaluation, 'w') : 50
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
