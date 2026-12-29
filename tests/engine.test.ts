import { describe, expect, it, vi } from 'vitest'
import packageJson from '../package.json'
import { loadGame } from '../src/chess/game'
import { EngineError, type Priority } from '../src/engine/engine'
import { formatScore, winChance } from '../src/engine/score'
import { ENGINE_VERSION, openBrowserStore, type SearchStore } from '../src/engine/store'
import { copiesFor } from '../src/engine/worker'
import { parseInfo, toUci } from '../src/engine/uci'
import { chanceFor, describeEvaluation, evaluate } from '../src/review/analyze'
import { exampleGame, operaGame } from './fixtures'
import { startNodeEngine } from './nodeEngine'
import { startScriptedEngine } from './scriptedEngine'

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const BLACK_TO_MOVE = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'
const info = (score: string, pv: string) =>
  `info depth 12 seldepth 18 multipv 1 score ${score} nodes 5000 nps 900000 hashfull 1 time 5 pv ${pv}`

describe('parseInfo', () => {
  it('reads the score, depth, nodes and moves', () => {
    const line = parseInfo(info('cp 31', 'e2e4 e7e5 g1f3'), START)!
    expect(line).toMatchObject({ score: { type: 'cp', value: 31 }, depth: 12, nodes: 5000 })
    expect(line.moves.map((move) => move.san)).toEqual(['e4', 'e5', 'Nf3'])
  })

  it("turns Black's score around to White's side", () => {
    expect(parseInfo(info('cp 40', 'e7e5'), BLACK_TO_MOVE)!.score.value).toBe(-40)
    expect(parseInfo(info('mate -3', 'e7e5'), BLACK_TO_MOVE)!.score).toEqual({
      type: 'mate',
      value: 3,
    })
  })

  it('reads promotions', () => {
    const line = parseInfo(info('cp 900', 'a7a8q'), '8/P3k3/8/8/8/8/8/4K3 w - - 0 1')!
    expect(line.moves[0].san).toBe('a8=Q')
    expect(toUci(line.moves[0])).toBe('a7a8q')
  })

  it.each([
    ['an unfinished score', info('cp 31 lowerbound', 'e2e4')],
    ['an illegal first move', info('cp 31', 'e2e5')],
    ['an illegal later move', info('cp 31', 'e2e4 e7e5 e4e5')],
    ['other chatter', 'info string NNUE evaluation using nn.nnue'],
    ['the best move message', 'bestmove e2e4 ponder e7e5'],
  ])('ignores %s', (_name, text) => {
    expect(parseInfo(text, START)).toBeNull()
  })
})

describe('scores', () => {
  it.each([
    [{ type: 'cp', value: 414 }, '+4.1'],
    [{ type: 'cp', value: -28 }, '-0.3'],
    [{ type: 'cp', value: -4 }, '0.0'],
    [{ type: 'mate', value: 2 }, 'M2'],
    [{ type: 'mate', value: -5 }, '-M5'],
  ] as const)('writes %o as %s', (score, text) => {
    expect(formatScore(score)).toBe(text)
  })

  it('gives both sides chances that add up to 100', () => {
    expect(winChance({ type: 'cp', value: 0 }, 'w')).toBe(50)
    expect(winChance({ type: 'cp', value: 300 }, 'w')).toBeGreaterThan(70)
    expect(winChance({ type: 'cp', value: 300 }, 'b')).toBeLessThan(30)
    expect(winChance({ type: 'mate', value: -1 }, 'b')).toBe(100)
  })
})

describe('Engine', () => {
  it('starts each search fresh and remembers answers', async () => {
    const { sent, engine } = startScriptedEngine()
    await engine.search(START, { nodes: 10, only: ['e2e4', 'd2d4'] })
    await engine.search(START, { nodes: 10, only: ['d2d4', 'e2e4'] })
    expect(sent).toEqual([
      'uci',
      'ucinewgame',
      'isready',
      `position fen ${START}`,
      'go nodes 10 searchmoves d2d4 e2e4',
    ])
  })

  it('does urgent searches before waiting ones', async () => {
    const { engine } = startScriptedEngine()
    const order: string[] = []
    const run = (name: string, nodes: number, priority?: Priority) =>
      engine.search(START, { nodes, priority }).then(() => order.push(name))
    await Promise.all([
      run('first', 1),
      run('waiting', 2),
      run('soon', 3, 'soon'),
      run('now', 4, 'now'),
    ])
    expect(order).toEqual(['first', 'now', 'soon', 'waiting'])
  })

  it('drops cancelled searches and carries on', async () => {
    const { engine } = startScriptedEngine()
    const controller = new AbortController()
    const cancelled = engine.search(START, { nodes: 1, signal: controller.signal })
    controller.abort()
    await expect(cancelled).rejects.toMatchObject({ name: 'AbortError' })
    await expect(engine.search(START, { nodes: 1 })).resolves.toBeTruthy()
  })

  it('reports a crash to everyone waiting', async () => {
    const { engine, crash } = startScriptedEngine()
    const waiting = [engine.search(START, { nodes: 1 }), engine.search(START, { nodes: 2 })]
    crash()
    for (const search of waiting) await expect(search).rejects.toBeInstanceOf(EngineError)
    await expect(engine.search(START, { nodes: 3 })).rejects.toBeInstanceOf(EngineError)
  })

  it('shares the work between copies, without doing the same search twice', async () => {
    const { sent, engine } = startScriptedEngine({ copies: 3 })
    const lines = await Promise.all(
      [1, 2, 3, 1, 2, 4].map((nodes) => engine.search(START, { nodes })),
    )
    expect(sent.filter((command) => command === 'uci')).toHaveLength(3)
    expect(sent.filter((command) => command.startsWith('go')).sort()).toEqual([
      'go nodes 1',
      'go nodes 2',
      'go nodes 3',
      'go nodes 4',
    ])
    expect(lines[3]).toBe(lines[0])
  })

  it('carries on with the other copies when one crashes in the middle of a search', async () => {
    const { engine, crash } = startScriptedEngine({ copies: 2 })
    const searches = [1, 2, 3].map((nodes) => engine.search(START, { nodes }))
    await Promise.resolve()
    crash(0)
    expect(await Promise.all(searches)).toHaveLength(3)
    crash(1)
    await expect(engine.search(START, { nodes: 4 })).rejects.toBeInstanceOf(EngineError)
  })

  it('still does a search that someone else cancelled', async () => {
    const { engine } = startScriptedEngine({ copies: 2 })
    const controller = new AbortController()
    const cancelled = engine.search(START, { nodes: 1, signal: controller.signal })
    const wanted = engine.search(START, { nodes: 1 })
    controller.abort()
    await expect(cancelled).rejects.toMatchObject({ name: 'AbortError' })
    await expect(wanted).resolves.toBeTruthy()
  })
})

describe('saved answers', () => {
  function memory() {
    const texts = new Map<string, string>()
    const store: SearchStore = {
      get: async (key) => texts.get(key) ?? null,
      put: (key, text) => void texts.set(key, text),
    }
    return { texts, store }
  }

  it('are used on the next visit instead of searching', async () => {
    const { store } = memory()
    const first = await startScriptedEngine({ store }).engine.search(START, { nodes: 10 })
    const { sent, engine } = startScriptedEngine({ store })
    expect(await engine.search(START, { nodes: 10 })).toEqual(first)
    expect(sent).toEqual([])
    // Another amount of work, or other moves to choose from, is another question.
    await engine.search(START, { nodes: 11 })
    await engine.search(START, { nodes: 10, only: ['e2e4'] })
    expect(sent.filter((command) => command.startsWith('go'))).toHaveLength(2)
  })

  it.each(['', 'nonsense', info('cp 900', 'e2e5')])(
    'are ignored when damaged: "%s"',
    async (text) => {
      const { texts, store } = memory()
      await startScriptedEngine({ store }).engine.search(START, { nodes: 10 })
      const [[key, good]] = [...texts] as [[string, string]]
      texts.set(key, text)
      const { sent, engine } = startScriptedEngine({ store })
      expect((await engine.search(START, { nodes: 10 })).score.value).toBe(20)
      expect(sent).toContain('go nodes 10')
      expect(texts.get(key)).toBe(good)
    },
  )

  it('are not kept from a cancelled search', async () => {
    const { texts, store } = memory()
    const controller = new AbortController()
    const { engine } = startScriptedEngine({ store })
    const cancelled = engine.search(START, { nodes: 1, signal: controller.signal })
    controller.abort()
    await expect(cancelled).rejects.toBeTruthy()
    expect(texts.size).toBe(0)
  })

  it('belong to the installed version of Stockfish', () => {
    expect(ENGINE_VERSION).toBe(`${packageJson.dependencies.stockfish}-lite-single`)
  })

  it('are optional: without storage everything still works', async () => {
    vi.stubGlobal('indexedDB', undefined)
    const { engine } = startScriptedEngine({ store: openBrowserStore() })
    await expect(engine.search(START, { nodes: 1 })).resolves.toBeTruthy()
    vi.unstubAllGlobals()
  })
})

it.each([
  [1, false, 1],
  [2, false, 1],
  [4, false, 3],
  [16, false, 4],
  [8, true, 2],
])('with %i cores (touch: %s) runs %i copies', (cores, isTouch, copies) => {
  expect(copiesFor(cores, isTouch)).toBe(copies)
})

describe('with the real Stockfish', () => {
  const engine = startNodeEngine()

  it('gives the same answer twice, whatever was searched in between', async () => {
    const { fens } = loadGame(exampleGame)
    const strip = async (nodes: number) => {
      const { score, depth, moves } = await engine.search(fens[20]!, { nodes })
      return { score, depth, moves: moves.map(toUci) }
    }
    const first = await strip(60_000)
    await engine.search(fens[40]!, { nodes: 60_000 })
    // Clear the memory so it really searches again.
    ;(engine as unknown as { done: Map<string, unknown> }).done.clear()
    expect(await strip(60_000)).toEqual(first)
  })

  it('only plays the moves it was allowed to', async () => {
    const line = await engine.search(START, { nodes: 5_000, only: ['a2a3', 'h2h4'] })
    expect(['a3', 'h4']).toContain(line.moves[0].san)
  })

  it('uses the rules of chess when the game is over', async () => {
    const { fens } = loadGame(operaGame)
    const mated = await evaluate(engine, fens.at(-1)!, { nodes: 1000 })
    expect(mated).toEqual({ over: 'checkmate', winner: 'w' })
    expect(chanceFor(mated, 'b')).toBe(0)
    expect(describeEvaluation(mated)).toBe('1-0')
    const mateInOne = await evaluate(engine, fens.at(-2)!, { nodes: 5000 })
    expect(describeEvaluation(mateInOne)).toBe('M1')
    const stalemate = await evaluate(engine, '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1', { nodes: 1000 })
    expect(stalemate).toEqual({ over: 'draw' })
  })
})
