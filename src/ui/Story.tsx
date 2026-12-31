import { crossroadsAt, type Crossroads } from '../openings/deviation'
import { LineStory } from './LineStory'
import { TryStory } from './TryStory'
import type { Explorer } from './useExplorer'
import { AskWhatIf } from './WhatIf'

interface Props {
  explorer: Explorer
  /** Where your own move leads back to when no line is open. */
  origin: 'game' | 'key moment' | 'opening'
  /** Set when the open line can be practiced. */
  onPractice?: (() => void) | undefined
  /** Set when the other side's moves can be swapped for others. */
  onWhatIf?: (crossroads: Crossroads) => void
}

/** Tells what is happening on the board: your own move, or the open line. */
export function Story({ explorer, origin, onPractice, onWhatIf }: Props) {
  const { trying, view, go, tryMove, branch } = explorer
  if (trying) {
    return (
      <TryStory
        trying={trying}
        error={explorer.tryError}
        origin={view ? 'line' : origin}
        onGo={go}
        onShowBetter={(move) => tryMove(move, trying.attempt.steps.slice(0, -1), 'stockfish')}
        onLeave={explorer.leaveTry}
      />
    )
  }
  if (!view) return null
  const crossroads = onWhatIf && crossroadsAt(view.line.steps, view.step, explorer.side)
  return (
    <>
      <LineStory
        open={view}
        step={view.step}
        loading={explorer.branching}
        prepared={explorer.prepared}
        onGo={go}
        onBranch={(reply, at) => void branch(view, reply, at)}
        onPractice={view.parent ? undefined : onPractice}
        onLeaveBranch={view.parent && explorer.leaveBranch}
      />
      {crossroads && <AskWhatIf usual={crossroads.usual} onAsk={() => onWhatIf(crossroads)} />}
    </>
  )
}
