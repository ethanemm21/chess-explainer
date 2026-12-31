import { moveName } from '../chess/game'
import type { BetterMove } from '../openings/exercise'
import type { Practice } from './usePractice'

/** The moves that would have been right in an exercise. Each one opens the line that follows it. */
export function GoodMoves({
  practice,
  moves,
}: {
  practice: Practice
  moves: readonly BetterMove[]
}) {
  if (moves.length === 0) return null
  return (
    <div className="own-better">
      <h3>{moves.length === 1 ? 'The best move here' : 'Good moves here, best first'}</h3>
      <ul>
        {moves.map(({ move, score, line }) => (
          <li key={move.san}>
            <button
              type="button"
              className="what-if"
              onClick={() => practice.showLine(`What happens after ${moveName(move)}`, line)}
            >
              {moveName(move)} <small>Stockfish scores it {score}. Show me</small>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
