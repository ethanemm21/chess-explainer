import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { parseInfo } from '../src/engine/uci'
import { OPENINGS } from '../src/openings/catalog'
import type { OpeningData } from '../src/openings/data'
import { LINE_NODES } from '../src/review/thresholds'
import { startNodeEngine } from './nodeEngine'

const engine = startNodeEngine()

it('ships the same answers Stockfish gives today', async () => {
  for (const { slug } of OPENINGS) {
    const file = readFileSync(`src/openings/data/${slug}.json`, 'utf8')
    const { searches } = JSON.parse(file) as OpeningData
    // One deep search from each opening is enough to notice a different Stockfish.
    const [key, text] = Object.entries(searches).find(([key]) => key.endsWith(`|${LINE_NODES}`))!
    const fen = key.split('|')[0]!
    const { score, depth, moves } = await engine.search(fen, { nodes: LINE_NODES })
    const shipped = parseInfo(text, fen)!
    expect({ score, depth }).toEqual({ score: shipped.score, depth: shipped.depth })
    expect(moves.map(({ san }) => san)).toEqual(shipped.moves.map(({ san }) => san))
  }
}, 90_000)
