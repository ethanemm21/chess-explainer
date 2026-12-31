import { describe, expect, it } from 'vitest'
import { aboutDeviation, crossroadsAt } from '../src/openings/deviation'
import { replay } from '../src/openings/lines'
import { attempt } from '../src/review/tryMove'
import type { Step } from '../src/review/line'

const steps = replay('e4 c6 d4 d5 e5').reduce<readonly Step[]>(
  (before, move) => attempt(move, before, 'book').steps,
  [],
)

describe('crossroadsAt', () => {
  it("finds the other side's last move and what came before it", () => {
    const found = crossroadsAt(steps, 4, 'b')!
    expect(found.usual.san).toBe('e5')
    expect(found.before).toHaveLength(4)
    expect(crossroadsAt(steps, 3, 'b')!.usual.san).toBe('d4')
    expect(crossroadsAt(steps, 4, 'w')!.usual.san).toBe('d5')
  })

  it('finds nothing before the other side has moved', () => {
    expect(crossroadsAt(steps, 0, 'w')).toBeNull()
  })
})

it('only calls a move a mistake when the verdict does', () => {
  const { move } = steps[4]!
  const scores = 'Nc3 scores +0.4, and e5 scores +0.3.'
  const say = (kind: 'best' | 'good' | 'weaker' | 'bad') =>
    aboutDeviation(move, { kind, text: '', scores: kind === 'best' ? null : scores, better: null })
  expect(say('best')).toBe("3. e5 is Stockfish's best move here, so there was nothing to punish.")
  expect(say('good')).toContain('about as good')
  expect(say('weaker')).toBe(
    `3. e5 is a bit weaker than the best move, but not a mistake. ${scores}`,
  )
  expect(say('bad')).toBe(`3. e5 is a mistake. ${scores}`)
  expect(aboutDeviation(move, { kind: 'weaker', text: '', scores, better: null }, true)).toBe(
    `White was already losing before 3. e5, and it makes things worse. ${scores}`,
  )
})
