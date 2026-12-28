import { useMemo } from 'react'
import { moveLabel } from '../chess/game'
import { opposite } from '../chess/material'
import { describeLead, sideName } from '../chess/words'
import type { Line } from '../review/line'
import type { Reply } from '../review/replies'
import { askWhatIf, type OpenLine } from './MomentPanel'

const MAX_BRANCHES = 4

interface Props {
  open: OpenLine
  step: number
  /** A branch is being worked out. */
  loading: boolean
  onGo: (step: number) => void
  onBranch: (reply: Reply, step: number) => void
  /** Branches worked out so far, by `branchKey`. */
  prepared: ReadonlyMap<string, Line>
  /** Set while looking at a branch, to return to the line it came from. */
  onLeaveBranch: (() => void) | null
}

/** Tells the story of the line on the board, one move at a time, up to why it works. */
export function LineStory({ open, step, loading, onGo, onBranch, prepared, onLeaveBranch }: Props) {
  const { question, line, idea } = open
  const { text, note, whiteLead } = line.steps[step]!
  const isLast = step === line.steps.length - 1
  const { outcome } = line
  const failed = outcome.kind !== 'fine' && outcome.kind !== 'worse'
  const them = sideName(opposite(idea.side))
  const branches = useMemo(
    () => branchesOf(line).map((branch) => ({ ...branch, prize: prizeOf(branch, prepared) })),
    [line, prepared],
  )
  // Winning without material is hard to see, so point to a try that loses something.
  const example = outcome.kind === 'position' ? branches.find(({ prize }) => prize) : undefined

  return (
    <section className="card story" aria-label={question}>
      <h2>{question}</h2>
      <div className="telling" aria-live="polite">
        <p className="sentence">{text}</p>
        <p className="material">{describeLead(whiteLead)}.</p>
        {note && <p className="note">{note}</p>}
        {isLast && (
          <div className={`outcome-card ends-${outcome.kind}`}>
            {failed && <h3>Why this doesn't work for {them}</h3>}
            <p className="outcome-text">{outcome.text}</p>
            {example && (
              <>
                <p>
                  For example, if {them} tries to {example.reply.label} after{' '}
                  {line.steps[example.at]!.move.san}, {example.prize}.
                </p>
                <button
                  type="button"
                  className="watch"
                  disabled={loading}
                  onClick={() => onBranch(example.reply, example.at)}
                >
                  Show me
                </button>
              </>
            )}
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
      <ol className="line-moves" aria-label="Moves in this line">
        {line.steps.map(({ move }, index) => (
          <li key={index}>
            <button
              type="button"
              className={index > step ? 'upcoming' : undefined}
              aria-current={index === step ? 'step' : undefined}
              onClick={() => onGo(index)}
            >
              {(move.color === 'w' || index === 0) && <small>{moveLabel(move)}</small>}
              {move.san}
            </button>
          </li>
        ))}
      </ol>
      {branches.length > 0 && (
        <div className="branches">
          <h3>Other ideas along the way</h3>
          {branches.map(({ reply, at, prize }) => (
            <button
              key={`${at}:${reply.label}`}
              type="button"
              className="what-if"
              disabled={loading}
              onClick={() => onBranch(reply, at)}
            >
              {askWhatIf(reply)}
              <small>
                after {line.steps[at]!.move.san}
                {prize && `: ${prize}`}
              </small>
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
    </section>
  )
}

export interface Branch {
  reply: Reply
  /** The step it follows. */
  at: number
}

export const branchKey = ({ reply, at }: Branch) => `${at}:${reply.label}`

const prizeOf = (branch: Branch, prepared: ReadonlyMap<string, Line>) =>
  prepared.get(branchKey(branch))?.outcome.prize ?? null

/** The branches to offer, earliest first. The same question is only asked once. */
export function branchesOf(line: Line): Branch[] {
  const seen = new Set<string>()
  return line.steps
    .flatMap(({ branches }, at) => branches.map((reply) => ({ reply, at })))
    .filter(({ reply }) => !seen.has(reply.label) && seen.add(reply.label))
    .slice(0, MAX_BRANCHES)
}
