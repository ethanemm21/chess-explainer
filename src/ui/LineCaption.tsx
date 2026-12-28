import { describeLead } from '../chess/words'
import type { Line } from '../review/line'
import type { Reply } from '../review/replies'
import { askWhatIf } from './MomentPanel'

interface Props {
  question: string
  line: Line
  step: number
  loading: boolean
  onBranch: (reply: Reply) => void
  /** Set while looking at a branch, to return to the line it came from. */
  onLeaveBranch: (() => void) | null
}

/** Explains the move on the board: one sentence, the material, and how the line ends. */
export function LineCaption({ question, line, step, loading, onBranch, onLeaveBranch }: Props) {
  const { text, note, whiteLead, branches } = line.steps[step]!
  const isLast = step === line.steps.length - 1
  const { outcome } = line

  return (
    <div className="caption">
      <p className="question">
        {question}{' '}
        <span className="count">
          Move {step + 1} of {line.steps.length}
        </span>
      </p>
      <div aria-live="polite">
        <p className="sentence">{text}</p>
        <p className="material">{describeLead(whiteLead)}.</p>
        {note && <p className="note">{note}</p>}
        {isLast && (
          <div className={`outcome-card ${outcome.kind}`}>
            <p className="outcome-text">{outcome.text}</p>
            {outcome.changes.length > 0 && (
              <>
                <p>What changed on the board:</p>
                <ul>
                  {outcome.changes.map((change) => (
                    <li key={change}>{change}</li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}
      </div>
      {branches.length > 0 && (
        <div className="branches">
          {branches.map((reply) => (
            <button
              key={reply.label}
              type="button"
              disabled={loading}
              onClick={() => onBranch(reply)}
            >
              {askWhatIf(reply)}
            </button>
          ))}
        </div>
      )}
      {loading && <p className="status">Working it out...</p>}
      {onLeaveBranch && (
        <button type="button" onClick={onLeaveBranch}>
          ← Back to the first line
        </button>
      )}
    </div>
  )
}
