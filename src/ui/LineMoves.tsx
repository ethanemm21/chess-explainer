import { moveLabel } from '../chess/game'
import type { Step } from '../review/line'

interface Props {
  steps: readonly Step[]
  step: number
  onGo: (step: number) => void
}

/** The moves of a line as buttons, with the one on the board marked. */
export function LineMoves({ steps, step, onGo }: Props) {
  return (
    <ol className="line-moves" aria-label="Moves in this line">
      {steps.map(({ move }, index) => (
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
  )
}
