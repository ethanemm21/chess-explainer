// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent, { type UserEvent } from '@testing-library/user-event'
import { Chess } from 'chess.js'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { replay } from '../src/openings/lines'
import { loadOpening } from '../src/openings/load'
import { App } from '../src/ui/App'
import { describeLines } from '../src/ui/describeLine'
import { startScriptedEngine } from './scriptedEngine'

beforeEach(() => {
  localStorage.clear()
  // With less motion, the end of a trap doesn't have to be waited for.
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function openAt(path: string, answers = {}) {
  window.history.replaceState(null, '', path)
  render(<App startEngine={() => startScriptedEngine({ answers }).engine} />)
  return userEvent.setup()
}

const card = () => screen.getByRole('region', { name: 'Practice' })
const square = (name: string) =>
  screen
    .getByRole('region', { name: 'Board' })
    .querySelector<HTMLElement>(`[data-square="${name}"]`)!
const says = (text: string | RegExp) =>
  waitFor(() => expect(card()).toHaveTextContent(text), { timeout: 8000 })

async function move(user: UserEvent, from: string, to: string) {
  await user.click(square(from))
  await user.click(square(to))
}

/** Plays every move of one side, waiting for the other side to answer. */
async function playAll(user: UserEvent, moves: string, side: 'w' | 'b', from = 0) {
  for (const [index, { color, from: start, to }] of replay(moves).entries()) {
    if (color !== side || index < from) continue
    await waitFor(() => expect(square(start)).not.toBeNull())
    if (index > 0) await says(new RegExp(`${side === 'w' ? '' : '.'}What|How do you`))
    await move(user, start, to)
  }
}

it('plays a line from memory, ticks it off and remembers that', async () => {
  const user = openAt('/openings/dutch-defence')
  await user.click(await screen.findByRole('button', { name: 'Practice this opening' }))
  expect(window.location.pathname).toBe('/openings/dutch-defence/practice')
  expect(document.title).toBe('Practice: Dutch Defence - Chess Explainer')

  const { lines } = await loadOpening('dutch-defence')
  await says(/Queen's Knight Variation/)
  await playAll(user, lines[0]!.moves, 'b')
  await says('You found every move.')
  expect(card()).toHaveTextContent('Where this leads')
  expect(screen.getByRole('button', { name: "Queen's Knight Variation ✓ Practiced" })).toBeVisible()

  // Next is the first one that isn't done.
  await user.click(screen.getByRole('button', { name: 'Next line' }))
  expect(within(card()).getByRole('heading')).not.toHaveTextContent("Queen's Knight")

  await user.click(screen.getByRole('link', { name: /← Back/ }))
  expect(screen.getByText(/^1 of \d+ practiced$/)).toBeVisible()
  await user.click(screen.getByRole('link', { name: /All openings/ }))
  expect(screen.getByRole('link', { name: /Dutch Defence.*1 of \d+ practiced/ })).toBeVisible()
}, 30_000)

it('answers a mistake, shows why, and gives no tick', async () => {
  const chess = new Chess()
  const start = chess.fen()
  const bad = chess.move('g4').after
  const user = openAt('/openings/vienna-game/practice', {
    [start]: { cp: 30, move: 'e2e4' },
    [bad]: { cp: 400, move: 'd7d5' },
  })
  await says("You play White. What's your first move?")
  await move(user, 'g2', 'g4')
  await says('g4 gives a lot away. Try again.')
  expect(card()).not.toHaveTextContent('e4')
  await waitFor(() => expect(screen.getByRole('button', { name: 'Show me why' })).toBeEnabled())
  await user.click(screen.getByRole('button', { name: 'Show me why' }))
  expect(card()).toHaveTextContent('What happens after 1. g4')
  await user.click(within(card()).getByRole('button', { name: /d5/ }))
  expect(card()).toHaveTextContent("Black's pawn moves to d5")
  await user.click(screen.getByRole('button', { name: /Back to the question/ }))

  // Another move that is as good isn't a mistake.
  await move(user, 'd2', 'd4')
  await says('d4 is a good move too, but this line goes another way.')
  expect(screen.queryByRole('button', { name: 'Show me why' })).toBeNull()

  const { lines } = await loadOpening('vienna-game')
  await playAll(user, lines[0]!.moves, 'w')
  await says('Look at 1. e4 again.')
  expect(screen.queryByText(/✓ Practiced/)).toBeNull()
}, 30_000)

it('gives a hint in two steps, without a tick', async () => {
  const user = openAt('/openings/dutch-defence/practice')
  await says('What')
  await user.click(screen.getByRole('button', { name: 'Hint' }))
  expect(card()).toHaveTextContent('Look at the pawn on f7.')
  await user.click(screen.getByRole('button', { name: 'Show the move' }))
  expect(card()).toHaveTextContent("Black's pawn moves to f5")
  const { lines } = await loadOpening('dutch-defence')
  await playAll(user, lines[0]!.moves, 'b', 2)
  await says('Look at 1... f5 again.')
  expect(localStorage.getItem('chess-explainer.practiced')).toBeNull()
}, 30_000)

it('practices a trap from the opening page, then a mix', async () => {
  const user = openAt('/openings/italian-game')
  const traps = (await screen.findByRole('heading', { name: 'Traps you can set' })).parentElement!
  const trap = within(traps).getAllByRole('button')[0]!
  await waitFor(() => expect(trap).toBeEnabled(), { timeout: 8000 })
  await user.click(trap)
  expect(screen.queryByRole('button', { name: 'Practice this line' })).toBeNull()
  await user.keyboard('{End}')
  await user.click(screen.getByRole('button', { name: 'Practice this line' }))
  await says('Black just made a mistake. How do you punish it?')

  for (let left = 3; left > 0 && !card().textContent!.includes('How it ends'); left--) {
    await user.click(screen.getByRole('button', { name: 'Hint' }))
    await user.click(screen.getByRole('button', { name: 'Show the move' }))
    await waitFor(() => expect(card()).toHaveTextContent(/What do you play|How it ends/), {
      timeout: 8000,
    })
  }
  await says(/How it ends.*White/)

  const mix = within(card()).getByRole('button', { name: 'Mix' })
  await waitFor(() => expect(mix).toBeEnabled(), { timeout: 8000 })
  await user.click(mix)
  expect(within(card()).getByRole('heading', { name: 'Mix' })).toBeVisible()
  await act(() => new Promise((resolve) => setTimeout(resolve, 50)))
  expect(card()).toHaveTextContent('1. e4 e5 2. Nf3 Nc6 3. Bc4')
}, 40_000)

it('lets you play another move for the other side, and returns to the line', async () => {
  const user = openAt('/openings/caro-kann-defence/practice')
  await says(/What do you play|first move/)
  const before = card().textContent
  await user.click(screen.getByRole('button', { name: /^What if White plays something else/ }))
  await says('Make a move for White.')
  await says('The line goes 1. e4.')

  // The move of the line itself doesn't count.
  await move(user, 'e2', 'e4')
  await says('1. e4 is the move of the line. Try another one.')
  await move(user, 'a2', 'a3')
  await says('White played 1. a3. What do you play?')
  expect(card()).toHaveTextContent('Instead of 1. e4.')
  expect(card()).not.toHaveTextContent('mistake')

  // Any move as good as the best one is right. The stand-in calls them all equal.
  for (let asked = 0; asked < 3 && !card().textContent!.includes('How it ends'); asked++) {
    await user.click(screen.getByRole('button', { name: 'Hint' }))
    await user.click(screen.getByRole('button', { name: 'Show the move' }))
    await waitFor(() => expect(card()).toHaveTextContent(/What do you play|How it ends/), {
      timeout: 8000,
    })
  }
  await says('Was 1. a3 a good move?')
  await says(/1\. a3 is .* so there was nothing to punish/)
  expect(card()).not.toHaveTextContent('Practiced')

  await user.click(screen.getByRole('button', { name: 'Back to the line' }))
  expect(card().textContent).toBe(before)
  expect(localStorage.getItem('chess-explainer.practiced')).toBeNull()
}, 40_000)

it('offers the same for a line on the opening page', async () => {
  const user = openAt('/openings/caro-kann-defence')
  const lines = (await screen.findByRole('heading', { name: 'Main lines' })).parentElement!
  const line = within(lines).getAllByRole('button')[0]!
  await waitFor(() => expect(line).toBeEnabled(), { timeout: 8000 })
  await user.click(line)
  await user.keyboard('{End}')
  await user.click(screen.getByRole('button', { name: /^What if White plays something else/ }))
  await says('Make a move for White.')
  await user.click(screen.getByRole('button', { name: /← Back/ }))
  expect(screen.getByRole('region', { name: line.childNodes[0]!.textContent! })).toBeVisible()
}, 20_000)

it('practices a move that leaves the main lines, at the level someone chose', async () => {
  const user = openAt('/openings/caro-kann-defence')
  const level = await screen.findByRole('combobox')
  expect(level).toHaveDisplayValue('1000 to 1400')
  await user.selectOptions(level, 'under 1000')

  const section = screen.getByRole('heading', { name: 'When they go off script' }).parentElement!
  const group = section.querySelector('details')!
  await user.click(group.querySelector('summary')!)
  // jsdom opens it, but leaves telling the page about that to us.
  await waitFor(() => expect(group.open).toBe(true))
  const line = within(group).getAllByRole('button')[0]!
  const title = line.childNodes[0]!.textContent!
  await waitFor(() => expect(line).toBeEnabled(), { timeout: 8000 })
  await user.click(line)
  await user.keyboard('{End}')
  await user.click(screen.getByRole('button', { name: 'Practice this line' }))
  await says(/White played .* What do you play\?/)
  expect(screen.getByRole('combobox')).toHaveDisplayValue('under 1000')

  // The answers come with the app, so only the first ones are Stockfish's own here.
  const { lines } = await loadOpening('caro-kann-defence')
  const data = [...describeLines(lines, 0)].find(([, text]) => text.title === title)![0]
  expect(data.kind).toBe('off')
  await user.click(screen.getByRole('button', { name: 'Hint' }))
  await user.click(screen.getByRole('button', { name: 'Show the move' }))
  await says(/What do you play|How it ends/)
}, 40_000)

it('offers the moves that people often play instead', async () => {
  const user = openAt('/openings/caro-kann-defence/practice')
  await says(/first move/)
  await move(user, 'c7', 'c6')
  await says('What do you play?')
  await user.click(screen.getByRole('button', { name: /^What if White plays something else/ }))
  await says('Often played here')
  const offered = within(card()).getAllByRole('button')
  expect(offered.length).toBeGreaterThan(1)
  expect(offered.map(({ textContent }) => textContent).join()).not.toContain('d4')
  await user.click(offered[0]!)
  await says(/White played 2\. .* What do you play\?/)
  expect(card()).toHaveTextContent('Instead of 2. d4.')
}, 20_000)
