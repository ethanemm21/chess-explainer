import { useEffect, useState } from 'react'
import type { Game } from '../chess/game'
import { EngineError, type Engine } from '../engine/engine'
import { evaluateGame, type Evaluation } from '../review/analyze'
import { findMoments, type Moment } from '../review/moments'

export interface Analysis {
  /** Filled in from the start of the game while the engine works. */
  evaluations: Evaluation[]
  /** In game order. Grows while the second pass runs. */
  moments: Moment[]
  /** What the engine is doing now, or null when it has finished. */
  progress: { label: string; done: number; total: number } | null
  error: string | null
}

function starting(game: Game): Analysis {
  return {
    evaluations: [],
    moments: [],
    progress: { label: 'Checking every move with Stockfish...', done: 0, total: game.fens.length },
    error: null,
  }
}

function withDeeperScores(quick: Evaluation[], moments: Moment[]): Evaluation[] {
  const evaluations = [...quick]
  for (const { index, before, after } of moments) {
    evaluations[index] = before
    evaluations[index + 1] = after
  }
  return evaluations
}

export function useAnalysis(game: Game, engine: Engine): Analysis {
  const [analysis, setAnalysis] = useState(() => starting(game))

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller

    async function run() {
      setAnalysis(starting(game))
      const evaluations = await evaluateGame(
        engine,
        game,
        (ply, evaluation) =>
          setAnalysis((now) => ({
            ...now,
            evaluations: [...now.evaluations, evaluation],
            progress: now.progress && { ...now.progress, done: ply + 1 },
          })),
        signal,
      )
      await findMoments(
        engine,
        game,
        evaluations,
        ({ done, total, moments }) =>
          setAnalysis((now) => ({
            ...now,
            moments,
            // The deeper scores replace the quick ones, so the bar and the text agree.
            evaluations: withDeeperScores(evaluations, moments),
            progress: { label: 'Looking closer at the key moments...', done, total },
          })),
        signal,
      )
      setAnalysis((now) => ({ ...now, progress: null }))
    }

    run().catch((error: unknown) => {
      if (signal.aborted) return
      if (!(error instanceof EngineError)) throw error
      setAnalysis((now) => ({ ...now, progress: null, error: error.message }))
    })
    return () => controller.abort()
  }, [game, engine])

  return analysis
}
