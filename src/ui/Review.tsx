import { useMemo, useState } from 'react'
import { playerName, type Game } from '../chess/game'
import type { Engine } from '../engine/engine'
import { openingOf } from '../openings/identify'
import type { Moment } from '../review/moments'
import { BoardColumn } from './BoardColumn'
import { Link } from './Link'
import { MomentList } from './MomentList'
import { MomentPanel } from './MomentPanel'
import { MoveList } from './MoveList'
import type { Route } from './routes'
import { Story } from './Story'
import { useAnalysis } from './useAnalysis'
import { rootOf, useExplorer } from './useExplorer'

interface Props {
  game: Game
  /** Whose side of the board to start from. */
  side: 'w' | 'b'
  engine: Engine
  /** False while another page covers this one. */
  active: boolean
  onNavigate: (to: Route) => void
}

export function Review({ game, side, engine, active, onNavigate }: Props) {
  const { evaluations, moments, progress, error } = useAnalysis(game, engine)
  const explorer = useExplorer({ game, side, engine, evaluations, active })
  const [moment, setMoment] = useState<Moment | null>(null)
  const { view, watching, ply } = explorer
  const opening = useMemo(() => openingOf(game), [game])

  function openMoment(next: Moment) {
    setMoment(next)
    // For a slip, show the choice the player had. For a sacrifice, show the move.
    explorer.goToPly(next.kind === 'sacrifice' ? next.index + 1 : next.index)
  }

  function closeMoment() {
    if (moment) explorer.goToPly(moment.index + 1)
    setMoment(null)
  }

  const choosing = moment && !watching && moment.kind !== 'sacrifice' && ply === moment.index
  const choice =
    choosing && moment.before.over === null
      ? { played: moment.move, better: moment.before.line.moves[0] }
      : null
  const topView = view && rootOf(view)

  return (
    <div className={watching ? 'review watching' : 'review'} hidden={!active}>
      <BoardColumn
        explorer={explorer}
        names={{ w: playerName(game, 'w'), b: playerName(game, 'b') }}
        choice={choice}
      />
      <div className="side-column">
        <Story explorer={explorer} origin={moment ? 'key moment' : 'game'} />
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
        {moment ? (
          <MomentPanel
            key={moment.index}
            moment={moment}
            engine={engine}
            current={topView && `${topView.idea.id}:${topView.question}`}
            onShow={(open) => explorer.showLine(open)}
            onClose={closeMoment}
          />
        ) : (
          <>
            {!error && (
              <MomentList moments={moments} working={progress !== null} onOpen={openMoment} />
            )}
            <MoveList game={game} ply={explorer.ply} onSelect={explorer.goToPly} />
            {opening && (
              <p className="status opening-note">
                Opening: {opening.name}.{' '}
                <Link to={{ page: 'opening', slug: opening.slug }} onNavigate={onNavigate}>
                  Read about it
                </Link>
              </p>
            )}
          </>
        )}
      </div>
    </div>
  )
}
