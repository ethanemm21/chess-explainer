import { LEVELS } from '../openings/levels'

interface Props {
  /** What comes before and after the choice, as one sentence. */
  before: string
  after: string
  level: number
  onChange: (level: number) => void
}

/** Whose games the percentages and the other side's moves come from. */
export function LevelChoice({ before, after, level, onChange }: Props) {
  return (
    <div className="level-choice">
      <label>
        {before}{' '}
        <select value={level} onChange={(event) => onChange(Number(event.target.value))}>
          {LEVELS.map((name, index) => (
            <option key={name} value={index}>
              {name}
            </option>
          ))}
        </select>{' '}
        {after}
      </label>
      <p className="status">
        These are Lichess ratings, which are often higher than chess.com ones.
      </p>
    </div>
  )
}
