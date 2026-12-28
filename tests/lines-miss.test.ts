import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { loadGame } from '../src/chess/game'
import { evaluate } from '../src/review/analyze'
import { ideasFor } from '../src/review/ideas'
import { playOut, repliesTo } from '../src/review/line'
import { CONFIRM_NODES } from '../src/review/thresholds'
import { branchKey, LineStory } from '../src/ui/LineStory'
import { exampleGame } from './fixtures'
import { startNodeEngine } from './nodeEngine'
import { checkLine, sans } from './review'

const engine = startNodeEngine()

it('explains why 11. g3 missed 11. dxc5, even though Black can take back', async () => {
  const game = loadGame(exampleGame)
  const { signal } = new AbortController()
  const context = { engine, signal }
  const options = { nodes: CONFIRM_NODES, signal }
  const ideas = ideasFor({
    index: 20,
    move: game.moves[20]!,
    kind: 'miss',
    missedMaterial: false,
    before: await evaluate(engine, game.fens[20]!, options),
    after: await evaluate(engine, game.fens[21]!, options),
  })
  expect(ideas.map(({ title }) => title)).toEqual(['What was better: 11. dxc5', 'After 11. g3'])
  const better = ideas[0]!

  const replies = await repliesTo(better, context)
  expect(replies.filter(({ isBest }) => isBest)).toHaveLength(1)
  const knight = replies.find(({ label }) => label === 'take back with the knight')!

  // It looks fine for Black, but White is winning without having won anything yet.
  const line = await playOut(better, context, knight)
  checkLine(line, better)
  expect(sans(line)).toMatch(/^dxc5 Nxc5 Qb5\+ Qc6/)
  expect(line.steps[1]!.whiteLead).toBe(0)
  expect(line.steps[1]!.note).toMatch(/^This looks fine for Black/)
  expect(line.outcome.kind).toBe('position')
  expect(line.outcome.text).toMatch(
    /^Material is even, but Stockfish gives White a winning position/,
  )

  // The obvious answer to the check trades queens, and loses the knight.
  const trade = line.steps[2]!.branches.find(({ label }) => label === 'trade queens')!
  const branch = await playOut(better, context, trade, line.steps.slice(0, 3))
  checkLine(branch, better)
  expect(sans(branch)).toBe('dxc5 Nxc5 Qb5+ Qxb5 Bxb5+ Ke7 Bd6+ Kf6 Bxc5')
  expect(branch.steps[6]!.text).toBe(
    "White's bishop moves to d6 with check, protected by the rook on d1.",
  )
  expect(branch.outcome.kind).toBe('material')
  expect(branch.outcome.text).toMatch(/^White wins a knight\./)
  expect(branch.outcome.changes).toEqual([
    'The queens have been traded.',
    "White's rook on d1 is on an open file, with no pawns in its way.",
    "Black's king can no longer castle.",
  ])

  // The first line wins nothing you can see, so its ending points to the trade.
  expect(line.outcome.prize).toBeNull()
  const story = renderToStaticMarkup(
    createElement(LineStory, {
      open: { question: 'What if they take back with the knight?', line, idea: better },
      step: line.steps.length - 1,
      loading: false,
      onGo: () => {},
      onBranch: () => {},
      prepared: new Map([[branchKey({ reply: trade, at: 2 }), branch]]),
      onLeaveBranch: null,
    }),
  )
  expect(story).toContain(
    'For example, if Black tries to trade queens after Qb5+, White wins a knight.',
  )

  // Search again from scratch: the same question must get the same line.
  ;(engine as unknown as { done: Map<string, unknown> }).done.clear()
  expect(sans(await playOut(better, context, knight))).toBe(sans(line))
}, 60_000)
