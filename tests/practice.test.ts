// @vitest-environment jsdom
import { Chess, type Move } from 'chess.js'
import { beforeEach, expect, it, vi } from 'vitest'
import { OPENINGS, type Opening } from '../src/openings/catalog'
import { openLine } from '../src/openings/lines'
import { loadOpening } from '../src/openings/load'
import {
  advance,
  answer,
  draw,
  following,
  isPunishing,
  isSettled,
  linesToPractice,
  makeDrill,
  slip,
  startRound,
  turnOf,
  type Drill,
  type Round,
} from '../src/openings/practice'
import { markPracticed, practicedAmong, progressOf } from '../src/openings/progress'
import { startScriptedEngine } from './scriptedEngine'

beforeEach(() => localStorage.clear())

async function drillsOf(opening: Opening): Promise<Drill[]> {
  const { lines, searches } = await loadOpening(opening.slug)
  const { engine, sent } = startScriptedEngine()
  engine.learn(searches)
  const context = { engine, signal: new AbortController().signal }
  const drills: Drill[] = []
  for (const data of linesToPractice(opening, lines)) {
    drills.push(makeDrill(opening, data, await openLine(opening, data, context)))
  }
  expect(sent).toEqual([])
  return drills
}

const named = (slug: string) => OPENINGS.find((opening) => opening.slug === slug)!

/** Plays a round to its end, always finding a right move. */
function finish(round: Round, choose = (moves: Move[]) => moves[0]!) {
  let asked = 0
  for (let turn = turnOf(round); turn.by !== 'nobody'; turn = turnOf(round)) {
    if (turn.by === 'app') {
      round = advance(round)
      continue
    }
    asked++
    const moves = turn.answers.map(({ drill, at }) => drill.line.steps[at]!.move)
    for (const move of moves) expect(move.color).toBe(round.drill.side)
    round = answer(round, choose(moves), () => 0)!
  }
  round.played.reduce((chess, { move }) => {
    expect(chess.move(move.san).after).toBe(move.after)
    return chess
  }, new Chess())
  return { round, asked }
}

it.each(OPENINGS)('$name can be played to the end of every line', async (opening) => {
  const drills = await drillsOf(opening)
  expect(drills.filter(({ kind }) => kind === 'main').length).toBeGreaterThanOrEqual(2)
  expect(new Set(drills.map(({ id }) => id)).size).toBe(drills.length)
  for (const drill of drills) {
    const alone = finish(startRound(drill))
    expect(alone.round.drill).toBe(drill)
    expect(alone.round.played).toEqual(drill.line.steps)
    expect(alone.asked).toBe(drill.asks.size)
    expect(alone.asked).toBeGreaterThan(0)
    if (drill.kind === 'trap') {
      expect(alone.asked).toBeLessThanOrEqual(3)
      // The mistake is the other side's, and the first question comes right after it.
      expect(drill.line.steps[drill.start]!.move.color).not.toBe(opening.side)
      expect(drill.asks.has(drill.start + 1)).toBe(true)
    }

    // In a mix, either choice leads to an end when the lines split.
    const mixed = startRound(drill, drills)
    expect(mixed.played).toHaveLength(opening.moves.split(' ').length)
    expect(finish(mixed).round.drill).toBe(drill)
    expect(finish(mixed, (moves) => moves.at(-1)!).asked).toBeGreaterThan(0)
  }
})

it('only accepts the move of the line that is practiced', async () => {
  const drills = await drillsOf(named('queens-gambit-declined'))
  const [exchange, orthodox] = drills as [Drill, Drill]
  // White plays 3. Nc3 in one and 3. Nf3 in the other, but Black is the one practicing.
  const start = startRound(exchange)
  expect(turnOf(start).by).toBe('app')
  const asked = advance(start)
  const wrong = new Chess(asked.played.at(-1)!.move.after).move('Nf6')
  expect(answer(asked, wrong)).toBeNull()
  expect(slip(asked).slips).toEqual(new Set([1]))
  expect(orthodox.id).not.toBe(exchange.id)
})

it('accepts either move in a mix where the lines split, and goes on from there', async () => {
  const drills = await drillsOf(named('scotch-game'))
  const split = drills.flatMap((drill) => {
    let round = startRound(drill, drills)
    for (let turn = turnOf(round); turn.by !== 'nobody'; turn = turnOf(round)) {
      const other =
        turn.by === 'you' &&
        turn.answers.find(({ drill, at }) => {
          return drill.line.steps[at]!.move.san !== round.drill.line.steps[round.at]!.move.san
        })
      if (other) return [{ round, other }]
      round = advance(round)
    }
    return []
  })[0]!
  const { move } = split.other.drill.line.steps[split.other.at]!
  const next = answer(split.round, move, () => 0)!
  expect(next.drill).not.toBe(split.round.drill)
  expect(next.played.at(-1)!.move.san).toBe(move.san)
  // By itself, the same line only takes its own move.
  expect(answer({ ...split.round, mix: null }, move)).toBeNull()
})

it('says when a mistake was made, and when it has been punished', async () => {
  const trap = (await drillsOf(named('italian-game'))).find(({ kind }) => kind === 'trap')!
  let round = startRound(trap)
  expect([isPunishing(round), isSettled(round)]).toEqual([false, false])
  round = advance(round)
  expect([isPunishing(round), isSettled(round)]).toEqual([true, false])
  expect(isSettled(finish(round).round)).toBe(true)
})

it('never draws the same line twice in a row', async () => {
  const drills = await drillsOf(named('catalan-opening'))
  for (const { id } of drills) {
    for (const random of [0, 0.3, 0.6, 0.999]) {
      expect(draw(drills, id, () => random)!.id).not.toBe(id)
    }
  }
  expect(draw(drills.slice(0, 1), drills[0]!.id)).toBe(drills[0])
})

it('goes to the next line still to do', () => {
  const lines = ['a', 'b', 'c', 'd']
  const done =
    (...ids: string[]) =>
    (id: string) =>
      ids.includes(id)
  expect(following(lines, undefined, done('a'))).toBe('b')
  expect(following(lines, 'b', done('c'))).toBe('d')
  expect(following(lines, 'd', done('a', 'd'))).toBe('b')
  expect(following(lines, 'b', done(...lines))).toBe('c')
  expect(following([], undefined, done())).toBeUndefined()
})

it('remembers practiced lines until they change', () => {
  expect(progressOf('slav-defence')).toBeNull()
  markPracticed('slav-defence', 'one', ['one', 'two', 'three'])
  markPracticed('slav-defence', 'three', ['one', 'two', 'three'])
  markPracticed('italian-game', 'one', ['one'])
  expect(progressOf('slav-defence')).toEqual({ done: 2, of: 3 })
  expect(practicedAmong('slav-defence', ['one', 'two', 'new', 'newer'])).toEqual(new Set(['one']))
  expect(progressOf('slav-defence')).toEqual({ done: 1, of: 4 })
  expect(progressOf('italian-game')).toEqual({ done: 1, of: 1 })
})

it('works without storage, or with something else in it', () => {
  for (const text of ['nonsense', 'null', '[1]', '{"slav-defence":{"done":5}}']) {
    localStorage.setItem('chess-explainer.practiced', text)
    expect(progressOf('slav-defence')).toBeNull()
  }
  vi.stubGlobal('localStorage', {
    getItem() {
      throw new Error('Switched off')
    },
    setItem() {
      throw new Error('Switched off')
    },
  })
  markPracticed('slav-defence', 'one', ['one'])
  expect(practicedAmong('slav-defence', ['one'])).toEqual(new Set())
  vi.unstubAllGlobals()
})
