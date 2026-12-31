import { Chess } from 'chess.js'
import { expect, it } from 'vitest'
import { drillAgainst, judgeTheirs, thinkAhead } from '../src/openings/deviation'
import { betterMoves, drillAfter, type BetterMove } from '../src/openings/exercise'
import { replay } from '../src/openings/lines'
import { goAlong, isSettled, startRound, turnOf } from '../src/openings/practice'
import type { Step } from '../src/review/line'
import { attempt } from '../src/review/tryMove'
import { startNodeEngine } from './nodeEngine'

const engine = startNodeEngine()
const { signal } = new AbortController()
const context = { engine, signal }

const stepsOf = (moves: string) =>
  replay(moves).reduce<readonly Step[]>((steps, move) => attempt(move, steps, 'book').steps, [])

it('answers 5. dxc5 in the Caro-Kann, which is not a mistake', async () => {
  const theirs = stepsOf('e4 c6 d4 d5 e5 c5 c3 Nc6 dxc5')
  const drill = (await drillAgainst(theirs, context))!
  expect(drill).toMatchObject({ kind: 'what-if', side: 'b', start: 9, unfinished: true })
  expect([...drill.asks]).toEqual([9, 11, 13])

  const round = startRound(drill)
  expect(round.played.at(-1)!.move.san).toBe('dxc5')
  expect(turnOf(round).by).toBe('you')

  // The right move is where Stockfish's own line starts, and the exercise goes on from there.
  await thinkAhead(drill, context)
  const next = await drillAfter(drill, drill.line.steps, context)
  expect(next.unfinished).toBe(false)
  expect(next.line.steps.length).toBeGreaterThan(10)
  const after = goAlong(round, next)
  expect(after.played).toHaveLength(10)
  expect(isSettled(after)).toBe(false)
  next.line.steps.reduce((fen, { move }) => {
    expect(new Chess(fen).move(move.san).after).toBe(move.after)
    return move.after
  }, new Chess().fen())

  const opinion = await judgeTheirs(theirs, context)
  expect(opinion).toMatch(/^5\. dxc5 is (Stockfish's best move|about as good as|a bit weaker)/)

  const better: BetterMove[] = []
  await betterMoves(theirs, context, (found) => better.push(found))
  expect(better[0]!.move.san).toBe(drill.line.steps[9]!.move.san)
}, 60_000)

it('calls a real mistake a mistake', async () => {
  const theirs = stepsOf('e4 e5 Qh5 Nc6 Qxf7+')
  const opinion = await judgeTheirs(theirs, context)
  const drill = (await drillAgainst(theirs, context))!
  expect(opinion).toMatch(/^3\. Qxf7\+ is a mistake\. \S+ scores .*, and Qxf7\+ scores -/)
  expect(drill.line.steps.at(-1)!.move.san).toBe('Kxf7')
}, 60_000)

it('says when they were already losing', async () => {
  const opinion = await judgeTheirs(stepsOf('e4 e5 Qh5 Nc6 Qxf7+ Kxf7 Bc4+ Ke8 Bxg8'), context)
  expect(opinion).toMatch(/^White was already losing|but White was already losing/)
}, 60_000)

it('has nothing to ask when their move ends the game', async () => {
  expect(await drillAgainst(stepsOf('f3 e5 g4 Qh4#'), context)).toBeNull()
})
