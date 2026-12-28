import { expect, it } from 'vitest'
import { operaGame } from './fixtures'
import { startNodeEngine } from './nodeEngine'
import { review, summary } from './review'

const engine = startNodeEngine()

it("finds Morphy's sacrifices in the Opera Game", async () => {
  const { moments, evaluations } = await review(engine, operaGame)
  expect(summary(moments)).toEqual(
    expect.arrayContaining(['Nxb5 sacrifice', 'Rxd7 sacrifice', 'Qb8+ sacrifice']),
  )
  expect(evaluations.at(-1)).toEqual({ over: 'checkmate', winner: 'w' })
}, 60_000)
