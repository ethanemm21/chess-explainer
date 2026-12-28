import { expect, it } from 'vitest'
import { loadGame } from '../src/chess/game'
import { evaluate } from '../src/review/analyze'
import { ideasFor } from '../src/review/ideas'
import { playOut, repliesTo } from '../src/review/line'
import type { MomentKind } from '../src/review/moments'
import { CONFIRM_NODES } from '../src/review/thresholds'
import { exampleGame, operaGame } from './fixtures'
import { startNodeEngine } from './nodeEngine'
import { checkLine, sans } from './review'

const engine = startNodeEngine()
const context = { engine, signal: new AbortController().signal }

async function ideaAt(pgn: string, index: number, kind: MomentKind) {
  const { fens, moves } = loadGame(pgn)
  const options = { nodes: CONFIRM_NODES }
  return ideasFor({
    index,
    move: moves[index]!,
    kind,
    missedMaterial: false,
    before: await evaluate(engine, fens[index]!, options),
    after: await evaluate(engine, fens[index + 1]!, options),
  })[0]!
}

it('explains what happens if Black takes the rook on d7', async () => {
  const idea = await ideaAt(exampleGame, 28, 'sacrifice')
  const replies = await repliesTo(idea, context)
  const king = replies.find(({ label }) => label === 'take the rook with the king')!
  const line = await playOut(idea, context, king)
  checkLine(line, idea)
  expect(sans(line)).toMatch(/^Rxd7 Kxd7 Bxg7/)
  expect(line.steps[1]!.note).toMatch(/^This looks good for Black/)
  expect(line.steps[2]).toMatchObject({
    text: "White's bishop takes the pawn on g7, attacking the rook on h8.",
    threat: { from: 'g7', to: 'h8' },
  })
  expect(line.outcome.kind).toBe('material')
}, 60_000)

it("plays Morphy's queen sacrifice through to checkmate", async () => {
  const idea = await ideaAt(operaGame, 30, 'sacrifice')
  const [take] = await repliesTo(idea, context)
  expect(take!.label).toBe('take the queen')
  const line = await playOut(idea, context, take)
  checkLine(line, idea)
  expect(sans(line)).toBe('Qb8+ Nxb8 Rd8#')
  expect(line.steps.at(-1)!.text).toBe("White's rook moves to d8. That's checkmate.")
  expect(line.outcome).toMatchObject({ kind: 'checkmate', text: 'White wins by checkmate.' })
}, 60_000)
