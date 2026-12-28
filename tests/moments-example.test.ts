import { expect, it } from 'vitest'
import { exampleGame } from './fixtures'
import { startNodeEngine } from './nodeEngine'
import { review, summary } from './review'

// One engine for each test file: this build can only be started once per process.
const engine = startNodeEngine()

it('finds the subtle miss and the brilliant sacrifice in the example game', async () => {
  const { moments } = await review(engine, exampleGame, 34)

  const miss = moments.find(({ move }) => move.san === 'g3')!
  expect(miss.kind).toBe('miss')
  expect(miss.before.over === null && miss.before.line.moves[0].san).toBe('dxc5')

  expect(summary(moments)).toContain('Rxd7 sacrifice')
  expect(moments.filter(({ kind }) => kind === 'sacrifice')).toHaveLength(1)
}, 60_000)
