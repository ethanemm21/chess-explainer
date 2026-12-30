import { Chess } from 'chess.js'
import { expect } from 'vitest'
import { loadGame, type Game } from '../src/chess/game'
import type { Engine } from '../src/engine/engine'
import { OPENINGS } from '../src/openings/catalog'
import { evaluateGame } from '../src/review/analyze'
import type { Idea } from '../src/review/ideas'
import type { Line } from '../src/review/line'
import { findMoments, type Moment } from '../src/review/moments'
import { MAX_LINE } from '../src/review/thresholds'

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

/** Every shown line must be unbroken legal play, and say which moves were asked about. */
export function checkLine(line: Line, idea: Idea) {
  let fen = line.start
  for (const { move } of line.steps) {
    expect(new Chess(fen).move(move.san).after).toBe(move.after)
    fen = move.after
  }
  const asked = line.steps.filter(({ source }) => source === 'reply')
  expect(asked.length).toBeLessThanOrEqual(2) // The reply, and one more in a branch.
  expect(line.steps.length).toBeLessThanOrEqual(idea.lead.length + MAX_LINE * 2)
  for (const { text } of line.steps) expect(text).toMatch(/^(White|Black)('s)? .+\.$/)
}

export const sans = (line: Line) => line.steps.map(({ move }) => move.san).join(' ')

export const openingNamed = (slug: string) => OPENINGS.find((opening) => opening.slug === slug)!
