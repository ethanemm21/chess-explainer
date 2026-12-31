import { Chess } from 'chess.js'
import { expect, it } from 'vitest'
import type { GameSummary } from '../src/chesscom/games'
import { advance, feedbackOn, startRound, turnOf } from '../src/openings/practice'
import { loadBook } from '../src/openings/book'
import { betterMoves, drillAfter, type BetterMove } from '../src/openings/exercise'
import { drillFor, groupFinds, lookBack, readGame, searchGame } from '../src/practice/ownGames'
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
  const finds = await searchGame(engine, readGame(game, await loadBook())!, signal)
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

  const lookback = await lookBack(spot, round.played, true, context)
  expect(lookback.theirs).toBe("Black's 10... c5 was a mistake, and you used it.")
  expect(lookback.verdict).toMatch(/^This gives a lot away\. dxc5 scores \+/)
  expect(lookback.line.steps[20]!.move.san).toBe('g3')

  // The better moves, each with a line that starts with it.
  const better: BetterMove[] = []
  await betterMoves(round.played, context, (found) => better.push(found))
  expect(better.map(({ move }) => move.san)).toEqual(['dxc5', 'e4'])
  // The same move never has two scores on one page.
  expect(lookback.verdict).toContain(`dxc5 scores ${better[0]!.score},`)
  for (const { move, score, line } of better) {
    expect(line.steps[20]!.move.san).toBe(move.san)
    expect(score).toMatch(/^\+\d\.\d$/)
  }
}, 60_000)
