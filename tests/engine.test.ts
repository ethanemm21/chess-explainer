import { describe, expect, it } from 'vitest'
import { loadGame } from '../src/chess/game'
import { EngineError } from '../src/engine/engine'
import { formatScore, winChance } from '../src/engine/score'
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
    const run = (name: string, nodes: number, urgent = false) =>
      engine.search(START, { nodes, urgent }).then(() => order.push(name))
    await Promise.all([run('first', 1), run('waiting', 2), run('urgent', 3, true)])
    expect(order).toEqual(['first', 'urgent', 'waiting'])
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
