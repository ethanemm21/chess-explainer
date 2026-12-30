import { Chess } from 'chess.js'
import { expect, it } from 'vitest'
import type { GameSummary } from '../src/chesscom/games'
import { loadOpening } from '../src/openings/load'
import { advance, feedbackOn, startRound, turnOf } from '../src/openings/practice'
import { drillAfter, drillFor, groupFinds, lookBack, searchGame } from '../src/practice/ownGames'
import { attempt, judge } from '../src/review/tryMove'
import { exampleGame } from './fixtures'
import { startNodeEngine } from './nodeEngine'

const engine = startNodeEngine()
const { signal } = new AbortController()
const context = { engine, signal }

const game: GameSummary = {
  id: '1',
  month: '2026/12',
  pgn: exampleGame,
  color: 'w',
  outcome: 'win',
  opponent: 'Rival',
  opponentRating: 180,
  timeClass: 'rapid',
  timeControl: '10 min',
  endedAt: new Date(0),
}

it('makes an exercise of 11. g3 in the example game', async () => {
  const finds = await searchGame(engine, game, signal)
  const spots = groupFinds(finds)
  const spot = spots.find(({ finds }) => finds[0].played.san === 'g3')!
  expect(finds.every(({ played }) => played.color === 'w')).toBe(true)
  expect(spot.finds[0].lead).toHaveLength(20)

  const drill = await drillFor(spot, context)
  let round = startRound(drill)
  expect(turnOf(round).by).toBe('app') // The other side's move is shown first.
  round = advance(round)
  const turn = turnOf(round)
  expect(turn.by === 'you' && turn.answers[0]!.drill.line.steps[round.at]!.move.san).toBe('dxc5')

  // The move from the game is not accepted.
  const at = round.played.at(-1)!.move.after
  const inGame = attempt(new Chess(at).move('g3'), round.played, 'yours')
  expect(feedbackOn(inGame.steps.at(-1)!.move, await judge(inGame, context)).kind).toBe('bad')

  // Another move that is about as good is right too, and Stockfish goes on from there.
  const other = attempt(new Chess(at).move('e4'), round.played, 'yours')
  expect(feedbackOn(other.steps.at(-1)!.move, await judge(other, context)).kind).toBe('good')
  const next = await drillAfter(drill, other.steps, context)
  const { steps } = next.line
  expect(steps[20]!.move.san).toBe('e4')
  expect(steps.length).toBeGreaterThan(21)
  steps.reduce((fen, { move }) => {
    expect(new Chess(fen).move(move.san).after).toBe(move.after)
    return move.after
  }, steps[0]!.move.before)

  const { opening } = spot.finds[0]
  const lines = opening ? (await loadOpening(opening.slug)).lines : []
  const lookback = await lookBack(spot, round.played, lines, true, context)
  expect(lookback.theirs).toMatch(/^Black's 10\.\.\. \S+ was a mistake, and you used it\./)
  expect(lookback.verdict).toMatch(/^This gives a lot away\. dxc5 scores \+/)
  expect(lookback.line.steps[20]!.move.san).toBe('g3')
}, 60_000)
