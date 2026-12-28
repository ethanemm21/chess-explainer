import { useState } from 'react'
import { moveLabel } from '../chess/game'
import { describeEvaluation } from '../review/analyze'
import type { Moment, MomentKind } from '../review/moments'

export const KIND_LABELS: Record<MomentKind, string> = {
  miss: 'Miss',
  mistake: 'Mistake',
  sacrifice: 'Good sacrifice',
}

const FILTERS = { both: 'Both', w: 'White', b: 'Black' } as const

interface Props {
  moments: Moment[]
  /** Still looking, so an empty list doesn't mean there are none. */
  working: boolean
  onOpen: (moment: Moment) => void
}

export function MomentList({ moments, working, onOpen }: Props) {
  const [filter, setFilter] = useState<keyof typeof FILTERS>('both')
  const shown = moments.filter(({ move }) => filter === 'both' || move.color === filter)

  return (
    <section className="moments" aria-labelledby="moments-title">
      <div className="moments-header">
        <h2 id="moments-title">Key moments</h2>
        <div className="filter" role="group" aria-label="Whose moves to show">
          {(Object.keys(FILTERS) as (keyof typeof FILTERS)[]).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
            >
              {FILTERS[key]}
            </button>
          ))}
        </div>
      </div>
      {shown.length > 0 ? (
        <ul>
          {shown.map((moment) => (
            <li key={moment.index}>
              <button type="button" className="moment" onClick={() => onOpen(moment)}>
                <span className="moment-move">
                  {moveLabel(moment.move)} {moment.move.san}
                </span>
                <span className={`kind ${moment.kind}`}>{KIND_LABELS[moment.kind]}</span>
                <span className="moment-score">
                  {describeEvaluation(moment.before)} → {describeEvaluation(moment.after)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="status">
          {working ? 'They will appear here as they are found.' : 'No big moments to show here.'}
        </p>
      )}
    </section>
  )
}
