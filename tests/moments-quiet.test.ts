import { expect, it } from 'vitest'
import { berlinDraw } from './fixtures'
import { startNodeEngine } from './nodeEngine'
import { review, summary } from './review'

const engine = startNodeEngine()

it('finds nothing to explain in a quiet grandmaster draw', async () => {
  const { moments } = await review(engine, berlinDraw)
  expect(summary(moments)).toEqual([])
}, 60_000)
