import { Chess } from 'chess.js'
import { expect, it } from 'vitest'
import { loadGame } from '../src/chess/game'
import type { Step } from '../src/review/line'
import { attempt, goOn, judge } from '../src/review/tryMove'
import { exampleGame } from './fixtures'
import { startNodeEngine } from './nodeEngine'
import { sans } from './review'

const context = { engine: startNodeEngine(), signal: new AbortController().signal }

/** Plays one move by hand, on top of the steps already on the board. */
async function play(san: string, before: readonly Step[] | string) {
  const fen = typeof before === 'string' ? before : before.at(-1)!.move.after
  const tried = attempt(new Chess(fen).move(san), typeof before === 'string' ? [] : before, 'yours')
  const judgement = await judge(tried, context)
  return { tried, ...judgement, line: await goOn(tried, judgement, context) }
}

function checkLegal(steps: readonly Step[]) {
  steps.reduce((fen, { move }) => {
    expect(new Chess(fen).move(move.san).after).toBe(move.after)
    return move.after
  }, steps[0]!.move.before)
}

const beforeG3 = loadGame(exampleGame).fens[20]!

it('knows the best move, and carries on from wherever you are', async () => {
  const first = await play('dxc5', beforeG3)
  expect(first.verdict).toMatchObject({ kind: 'best', better: null })
  expect(first.line.steps.map(({ source }) => source)).toEqual([
    'yours',
    ...first.line.steps.slice(1).map(() => 'stockfish'),
  ])
  checkLegal(first.line.steps)

  // Your explanation of the game, played by hand one move at a time.
  const second = await play('Nxc5', first.tried.steps)
  const third = await play('Qb5+', second.tried.steps)
  expect(third.verdict.kind).toBe('best')
  const fourth = await play('Qxb5', third.tried.steps)
  expect(sans(fourth.line)).toMatch(/^dxc5 Nxc5 Qb5\+ Qxb5 Bxb5\+/)
  expect(fourth.line.opening).toBe(3)
  expect(fourth.line.outcome.text).toMatch(/^White wins a knight\./)
  checkLegal(fourth.line.steps)
}, 60_000)

it('says what was better, and shows how a bad move is punished', async () => {
  const missed = await play('g3', beforeG3)
  expect(missed.verdict).toMatchObject({ kind: 'bad', better: { san: 'dxc5' } })
  expect(missed.verdict.text).toMatch(
    /^This gives a lot away\. dxc5 scores \+\d\.\d, and g3 scores/,
  )

  const blunder = await play('Qxe6+', beforeG3)
  expect(blunder.verdict.kind).toBe('bad')
  expect(blunder.line.outcome).toMatchObject({
    kind: 'material',
    prize: expect.stringMatching(/^Black wins a queen/),
  })
  checkLegal(blunder.line.steps)
}, 60_000)

it('leaves the end of the game to the rules of chess', async () => {
  const mate = await play('Ra8#', '6k1/5ppp/8/8/8/8/8/R6K w - - 0 1')
  expect(mate.verdict.text).toBe("That's checkmate!")
  expect(mate.line.outcome.text).toBe('White wins by checkmate.')
  const stalemate = await play('Qf7', '7k/8/6K1/8/8/8/8/5Q2 w - - 0 1')
  expect(stalemate.verdict.kind).toBe('bad')
  expect(stalemate.line.outcome.text).toBe('The game is a draw here.')
}, 60_000)
