import { loadGame, type Game } from '../src/chess/game'
import type { Engine } from '../src/engine/engine'
import { evaluateGame } from '../src/review/analyze'
import { findMoments, type Moment } from '../src/review/moments'

/** Reviews a real game with the real Stockfish, like the app does. */
export async function review(engine: Engine, pgn: string, plies = Infinity) {
  const whole = loadGame(pgn)
  const game: Game = {
    ...whole,
    fens: whole.fens.slice(0, plies + 1),
    moves: whole.moves.slice(0, plies),
  }
  const { signal } = new AbortController()
  const evaluations = await evaluateGame(engine, game, () => {}, signal)
  const moments = await findMoments(engine, game, evaluations, () => {}, signal)
  return { game, evaluations, moments }
}

export const summary = (moments: Moment[]) => moments.map(({ move, kind }) => `${move.san} ${kind}`)
