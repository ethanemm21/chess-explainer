import { readdirSync, readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { loadGame } from '../src/chess/game'
import { parseInfo } from '../src/engine/uci'
import { ENGINE_VERSION } from '../src/engine/store'
import { OPENINGS, SECTIONS } from '../src/openings/catalog'
import type { OffData, OpeningData } from '../src/openings/data'
import { openingOf } from '../src/openings/identify'
import { openLine, replay } from '../src/openings/lines'
import { evaluate, chanceFor } from '../src/review/analyze'
import { BIG_DROP, LINE_NODES } from '../src/review/thresholds'
import { LEVELS } from '../src/openings/levels'
import { describeLine, describeLines, howOften } from '../src/ui/describeLine'
import { berlinDraw, operaGame } from './fixtures'
import { startScriptedEngine } from './scriptedEngine'

const FOLDER = 'src/openings/data'
const read = (slug: string) => readFileSync(`${FOLDER}/${slug}.json`, 'utf8')
const dataOf = (slug: string) => JSON.parse(read(slug)) as OpeningData
const offOf = (slug: string) => JSON.parse(read(`off/${slug}`)) as OffData

it('has an address, a section and possible moves for every opening', () => {
  expect(new Set(OPENINGS.map(({ slug }) => slug)).size).toBe(OPENINGS.length)
  for (const { slug, side, section, moves, also = [] } of OPENINGS) {
    expect(slug).toMatch(/^[a-z-]+$/)
    expect(SECTIONS.find(({ id }) => id === section)?.side).toBe(side)
    for (const order of [moves, ...also]) {
      expect(replay(order)).toHaveLength(order.split(' ').length)
    }
  }
  const files = OPENINGS.map(({ slug }) => `${slug}.json`).sort()
  expect(readdirSync(FOLDER).sort()).toEqual([...files, 'off'].sort())
  expect(readdirSync(`${FOLDER}/off`).sort()).toEqual(files)
})

it.each(OPENINGS)(
  '$name comes with legal lines and Stockfish’s own answers',
  async (opening) => {
    const { engine: version, lines, replies, searches: main } = dataOf(opening.slug)
    const off = offOf(opening.slug)
    const searches = { ...main, ...off.searches }
    expect(off.engine).toBe(ENGINE_VERSION)
    expect(version).toBe(ENGINE_VERSION)
    expect(lines.filter(({ kind }) => kind === 'main').length).toBeGreaterThanOrEqual(2)
    expect(read(opening.slug) + read(`off/${opening.slug}`)).not.toMatch(/https?:|@|Elo|Site/)
    const titles = [...describeLines(lines, 1).values()].map(({ title }) => title)
    expect(new Set(titles).size).toBe(titles.length)
    for (const [before, moves] of Object.entries(replies)) {
      for (const [san, shares] of Object.entries(moves)) {
        expect(replay(`${before} ${san}`)).toHaveLength(before.split(' ').length + 1)
        expect(shares).toHaveLength(LEVELS.length)
      }
    }
    for (const [key, text] of Object.entries(searches)) {
      expect(parseInfo(text, key.split('|')[0]!)).not.toBeNull()
    }

    // Everything the page shows is already answered, so Stockfish is never asked.
    const { engine, sent } = startScriptedEngine()
    engine.learn(searches)
    const context = { engine, signal: new AbortController().signal }
    for (const data of lines) {
      expect(data.moves.startsWith(opening.moves)).toBe(true)
      const played = replay(data.moves)
      expect(played).toHaveLength(data.moves.split(' ').length)
      const line = await openLine(opening, data, context)
      expect(line.steps.length).toBeGreaterThanOrEqual(played.length)

      if (data.kind === 'off') {
        // It leaves a main line, and doesn't lead back into any of them.
        const main = lines.filter(({ kind }) => kind === 'main').map(({ moves }) => moves)
        const before = data.moves.split(' ').slice(0, -1).join(' ')
        expect(main).toContain(data.from)
        expect(data.from!.startsWith(`${before} `)).toBe(true)
        expect(main.some((moves) => `${moves} `.startsWith(`${data.moves} `))).toBe(false)
        expect(played.at(-1)!.color).not.toBe(opening.side)
        expect(data.shares!.some((share) => share !== null && share >= 0.05)).toBe(true)
      }
      if (data.kind !== 'trap') continue
      const { before, after, color } = played.at(-1)!
      const [had, has] = await Promise.all(
        [before, after].map((fen) => evaluate(engine, fen, { nodes: LINE_NODES })),
      )
      expect(chanceFor(had!, color) - chanceFor(has!, color)).toBeGreaterThanOrEqual(BIG_DROP)
      expect(['checkmate', 'material']).toContain(line.outcome.kind)
    }
    expect(sent).toEqual([])
  },
  20_000,
)

it.each([
  ['1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6', 'Italian Game'],
  ['1. d4 d5 2. c4 c6 3. Nf3', 'Slav Defence'],
  ['1. d4 d5 2. Nf3 Nf6 3. c4 c6', 'Slav Defence'],
  ['1. Nf3 d5 2. d4 Nf6 3. c4 e6', "Queen's Gambit Declined"],
  ['1. d4 f5 2. c4', 'Dutch Defence'],
  ['1. a3 a6 2. h3', undefined],
])('recognises %s', (pgn, name) => {
  expect(openingOf(loadGame(pgn))?.name).toBe(name)
})

it('shows how 4... e6 in the Tal Variation of the Caro-Kann loses a bishop', async () => {
  const opening = OPENINGS.find(({ slug }) => slug === 'caro-kann-defence')!
  const { lines, searches } = dataOf(opening.slug)
  const trap = lines.find(({ name, kind }) => kind === 'trap' && name === 'Tal Variation')!
  expect(describeLine(trap, 1)).toEqual({ title: 'After 4. h4: 4... e6', detail: 'Tal Variation' })

  const { engine } = startScriptedEngine()
  engine.learn(searches)
  const line = await openLine(opening, trap, { engine, signal: new AbortController().signal })
  expect(line.steps[8]).toMatchObject({ move: { san: 'g4' }, source: 'stockfish' })
  expect(line.outcome.prize).toBe('White wins a bishop for a pawn')
  expect(line.outcome.changes).toContain('White has 1 piece off its starting square, against 0.')
})

it.each([
  [0.714, '71% play this here'],
  [0.004, 'rare at this level'],
  [null, 'too few games at this level to say how often'],
])('says how often a move is played (%s)', (share, words) => {
  expect(howOften([0.5, share, 0.5, 0.5], 1)).toBe(words)
})

it('recognises the openings of real games', () => {
  expect(openingOf(loadGame(operaGame))?.name).toBe('Philidor Defence')
  expect(openingOf(loadGame(berlinDraw))?.name).toBe('Ruy Lopez')
})
