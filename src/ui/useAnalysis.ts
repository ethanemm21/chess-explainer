import { useEffect, useState } from 'react'
import type { Game } from '../chess/game'
import { EngineError, type Engine } from '../engine/engine'
import { evaluateGame, type Evaluation } from '../review/analyze'

export interface Analysis {
  /** Filled in from the start of the game while the engine works. */
  evaluations: Evaluation[]
  error: string | null
}

const EMPTY: Analysis = { evaluations: [], error: null }

export function useAnalysis(game: Game, engine: Engine): Analysis {
  const [analysis, setAnalysis] = useState(EMPTY)

  useEffect(() => {
    const controller = new AbortController()
    setAnalysis(EMPTY)
    evaluateGame(
      engine,
      game,
      (_ply, evaluation) =>
        setAnalysis((now) => ({ ...now, evaluations: [...now.evaluations, evaluation] })),
      controller.signal,
    ).catch((error: unknown) => {
      if (controller.signal.aborted) return
      if (!(error instanceof EngineError)) throw error
      setAnalysis((now) => ({ ...now, error: error.message }))
    })
    return () => controller.abort()
  }, [game, engine])

  return analysis
}
