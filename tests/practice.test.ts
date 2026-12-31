// @vitest-environment jsdom
import { Chess, type Move } from 'chess.js'
import { beforeEach, expect, it, vi } from 'vitest'
import { OPENINGS, type Opening } from '../src/openings/catalog'
import { openLine } from '../src/openings/lines'
import { chanceOf, commonReplies } from '../src/openings/levels'
import { loadOffSearches, loadOpening } from '../src/openings/load'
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
  steer,
  turnOf,
  type Drill,
  type Mix,
  type Round,
} from '../src/openings/practice'
import { markPracticed, practicedAmong, progressOf } from '../src/openings/progress'
import { startScriptedEngine } from './scriptedEngine'

beforeEach(() => localStorage.clear())

async function drillsOf(opening: Opening): Promise<Drill[]> {
  const { lines, searches } = await loadOpening(opening.slug)
  const { engine, sent } = startScriptedEngine()
  engine.learn({ ...searches, ...(await loadOffSearches(opening.slug)) })
  const context = { engine, signal: new AbortController().signal }
  const drills: Drill[] = []
  for (const data of linesToPractice(opening, lines)) {
    drills.push(makeDrill(opening, data, await openLine(opening, data, context)))
  }
  expect(sent).toEqual([])
  return drills
}

const named = (slug: string) => OPENINGS.find((opening) => opening.slug === slug)!

const evenly = (drills: Drill[]): Mix => ({ drills, chance: () => 1 })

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
    if (drill.kind !== 'main') {
      expect(alone.asked).toBeLessThanOrEqual(3)
      // The mistake is the other side's, and the first question comes right after it.
      expect(drill.line.steps[drill.start]!.move.color).not.toBe(opening.side)
      expect(drill.asks.has(drill.start + 1)).toBe(true)
    }

    // In a mix, either choice leads to an end when the lines split.
    const mixed = startRound(drill, evenly(drills))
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
    let round = startRound(drill, evenly(drills))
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

it('plays the other side of a mix as often as people do', async () => {
  const opening = named('caro-kann-defence')
  const drills = await drillsOf(opening)
  const { replies } = await loadOpening(opening.slug)
  const chance: Mix['chance'] = (played, san) => chanceOf(replies, played, san, 1)
  const start = startRound(drills[0]!, { drills, chance })
  const wanted = Object.fromEntries(
    commonReplies(replies, start.played, 1).map(({ san, share }) => [san, share]),
  )
  expect(Object.keys(wanted).length).toBeGreaterThan(2)

  // Evenly spread "random" numbers give each move its share of the rounds.
  const seen: Record<string, number> = {}
  const rounds = 1000
  for (let index = 0; index < rounds; index++) {
    const { drill, at } = steer(start, () => (index + 0.5) / rounds)
    const { san } = drill.line.steps[at]!.move
    seen[san] = (seen[san] ?? 0) + 1 / rounds
  }
  for (const [san, share] of Object.entries(wanted)) expect(seen[san]).toBeCloseTo(share, 0)
  const total = Object.values(wanted).reduce((sum, share) => sum + share, 0)
  expect(seen['d4']! / seen['Nf3']!).toBeCloseTo(wanted['d4']! / wanted['Nf3']!, 0)
  expect(total).toBeGreaterThan(0.6)
})

it('stays with an unusual move once it was played, and always comes to an end', async () => {
  const drills = await drillsOf(named('caro-kann-defence'))
  const mix = evenly(drills)
  const kinds = new Set<string>()
  let seed = 1
  // A fixed series, so the test is the same every time.
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let index = 0; index < 60; index++) {
    let round = startRound(draw(drills, null, random)!, mix)
    let left: Drill | null = null
    for (let turn = turnOf(round); turn.by !== 'nobody'; turn = turnOf(round)) {
      if (turn.by === 'app') {
        round = advance(steer(round, random))
        if (round.drill.kind !== 'main' && round.at > round.drill.start) left ??= round.drill
      } else {
        const { drill, at } = turn.answers[0]!
        round = answer(round, drill.line.steps[at]!.move, random)!
      }
      if (left) expect(round.drill).toBe(left)
    }
    kinds.add(round.drill.kind)
    round.played.reduce((chess, { move }) => {
      expect(chess.move(move.san).after).toBe(move.after)
      return chess
    }, new Chess())
  }
  expect(kinds).toEqual(new Set(['main', 'trap', 'what-if']))
})

it('steers only the other side, and only in a mix', async () => {
  const drills = await drillsOf(named('caro-kann-defence'))
  const alone = startRound(drills[0]!)
  expect(steer(alone)).toBe(alone)
  const mine = advance(startRound(drills[0]!, evenly(drills)))
  expect(turnOf(mine).by).toBe('you')
  expect(steer(mine)).toBe(mine)
})
