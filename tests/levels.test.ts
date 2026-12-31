// @vitest-environment jsdom
import { beforeEach, expect, it } from 'vitest'
import {
  chanceOf,
  commonReplies,
  rememberedLevel,
  rememberLevel,
  type Replies,
} from '../src/openings/levels'
import { replay } from '../src/openings/lines'
import type { Step } from '../src/review/line'
import { attempt } from '../src/review/tryMove'

beforeEach(() => localStorage.clear())

const steps = replay('e4 e5 Qh5 Nc6 Bc4 g6 Qf3 Nf6').reduce<readonly Step[]>(
  (before, move) => attempt(move, before, 'book').steps,
  [],
)
const replies: Replies = {
  'e4 e5': { Nf3: [0.4, 0.6, 0.7, 0.8], Qh5: [0.2, 0.1, 0.02, 0.001], Bc4: [0.1, null, 0.1, 0.1] },
}

it('lists the common moves of one level, most common first', () => {
  const before = steps.slice(0, 2)
  expect(commonReplies(replies, before, 0).map(({ san }) => san)).toEqual(['Nf3', 'Qh5', 'Bc4'])
  expect(commonReplies(replies, before, 1).map(({ san }) => san)).toEqual(['Nf3', 'Qh5'])
  expect(commonReplies(replies, before, 3).map(({ san }) => san)).toEqual(['Nf3', 'Bc4'])
  expect(commonReplies(replies, steps, 0)).toEqual([])
})

it('knows how likely a move is, also when a level has too few games', () => {
  const before = steps.slice(0, 2)
  expect(chanceOf(replies, before, 'Qh5', 0)).toBe(0.2)
  expect(chanceOf(replies, before, 'Nf3+', 0)).toBe(0.4)
  expect(chanceOf(replies, before, 'Bc4', 1)).toBeCloseTo(0.1)
  // Rare or unknown moves can still come up.
  expect(chanceOf(replies, before, 'Qh5', 3)).toBe(0.01)
  expect(chanceOf(replies, before, 'a3', 0)).toBe(0.01)
})

it('remembers the level on this device', () => {
  expect(rememberedLevel()).toBe(1)
  rememberLevel(3)
  expect(rememberedLevel()).toBe(3)
  localStorage.setItem('chess-explainer.level', 'nonsense')
  expect(rememberedLevel()).toBe(1)
})
