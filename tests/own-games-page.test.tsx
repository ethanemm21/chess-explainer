// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent, { type UserEvent } from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { loadGame } from '../src/chess/game'
import { App } from '../src/ui/App'
import { startScriptedEngine } from './scriptedEngine'

const API = 'https://api.chess.com/pub/player/someone/games'
const PGN = '1. e4 e5 2. Ke2 Nf6'
const { fens } = loadGame(PGN)
const answers = {
  [fens[2]!]: { cp: 30, move: 'g1f3' },
  [fens[3]!]: { cp: 700, move: 'g8f6' },
}

const game = (id: number, more = {}) => ({
  url: `https://www.chess.com/game/live/${id}`,
  pgn: PGN,
  time_control: '600',
  time_class: 'rapid',
  end_time: 1798481648 + id,
  rules: 'chess',
  white: { username: 'Someone', result: 'resigned' },
  black: { username: `Rival${id}`, result: 'win' },
  ...more,
})

/** Answers for chess.com. Returns the addresses asked for. */
function mockGames(games: unknown[]) {
  const calls: string[] = []
  vi.stubGlobal('fetch', async (url: string) => {
    calls.push(url)
    return Response.json(url.endsWith('archives') ? { archives: [`${API}/2026/12`] } : { games })
  })
  return calls
}

beforeEach(() => {
  localStorage.clear()
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function openAt(path: string) {
  window.history.replaceState(null, '', path)
  render(<App startEngine={() => startScriptedEngine({ answers }).engine} />)
  return userEvent.setup()
}

const card = () => screen.getByRole('region', { name: 'Practice' })
const list = () => screen.getByRole('region', { name: 'Positions to practice' })
const says = (text: string | RegExp, where = card) =>
  waitFor(() => expect(where()).toHaveTextContent(text), { timeout: 8000 })
const square = (name: string) =>
  within(screen.getByRole('article'))
    .getByRole('region', { name: 'Board' })
    .querySelector<HTMLElement>(`[data-square="${name}"]`)!

async function move(user: UserEvent, from: string, to: string) {
  await user.click(square(from))
  await user.click(square(to))
}

/** Lets the hints play the rest. */
async function finish(user: UserEvent) {
  await waitFor(
    async () => {
      if (card().textContent!.includes('How it ends')) return
      const button = screen.queryByRole('button', { name: /^(Hint|Show the move)$/ })
      if (button) await user.click(button)
      throw new Error('Not finished')
    },
    { timeout: 8000 },
  )
}

it('goes from the games to a finished exercise, and to the review and back', async () => {
  mockGames([game(1), game(2), game(3, { time_class: 'bullet' })])
  const user = openAt('/someone/games')
  await user.click(await screen.findByRole('button', { name: 'Practice from these games' }))
  expect(window.location.pathname).toBe('/someone/games/practice')
  expect(document.title).toBe("Practice from someone's games - Chess Explainer")
  await says('Found in 2 games', list)
  expect(list()).toHaveTextContent('Bullet games are left out.')
  expect(list()).toHaveTextContent('Other openings, you played White')

  // Nothing gives away what was played, or that something was wrong.
  await user.click(within(list()).getByRole('button', { name: /After 1\.\.\. e5 In 2 of your/ }))
  await says('Black played 1... e5. What do you play?')
  expect(card()).not.toHaveTextContent(/Ke2|Nf3|mistake/)

  await move(user, 'e1', 'e2')
  await says('Ke2 gives a lot away. Try again.')
  expect(card()).toHaveTextContent('You also played this in your game.')
  await user.click(screen.getByRole('button', { name: 'Start again' }))
  await says('What do you play?')

  // Not Stockfish's choice, but as good, so the game goes on from there.
  await move(user, 'f1', 'c4')
  await waitFor(() => expect(card()).not.toHaveTextContent('You played Bc4.'), { timeout: 8000 })
  expect(card()).toHaveTextContent('2. Bc4')
  await finish(user)
  await says(/You played 2\. Ke2\. This gives a lot away/)
  expect(card()).toHaveTextContent("Black's 1... e5 was not a mistake.")

  await user.click(within(card()).getByRole('link', { name: /Review the game vs Rival2/ }))
  expect(window.location.pathname).toBe('/someone/games/2026/12/2')
  expect(await screen.findByRole('button', { name: 'Pick a game' })).toBeVisible()
  window.history.back()
  await waitFor(() => expect(card()).toBeVisible())
  expect(card()).toHaveTextContent('How it ends')
}, 40_000)

it('ticks off a clean round, and remembers it without names or games', async () => {
  mockGames([game(1)])
  const user = openAt('/someone/games/practice')
  await user.click(await screen.findByRole('button', { name: /After 1\.\.\. e5/ }))
  // The other side's moves are the first legal ones here, so any of ours is "as good".
  await says('What do you play?')
  await move(user, 'g1', 'f3')
  for (let left = 2; left > 0 && !card().textContent!.includes('How it ends'); left--) {
    await waitFor(() => expect(card()).toHaveTextContent(/What do you play\?|How it ends/), {
      timeout: 8000,
    })
    if (card().textContent!.includes('How it ends')) break
    const pawn = left === 2 ? 'd' : 'c'
    await move(user, `${pawn}2`, `${pawn}3`)
    await waitFor(() => expect(card()).not.toHaveTextContent(`You played ${pawn}3.`), {
      timeout: 8000,
    })
  }
  await says('✓ Practiced. You found good moves.')
  expect(within(list()).getByRole('button', { name: /✓ Practiced/ })).toBeVisible()
  const saved = localStorage.getItem('chess-explainer.practiced-positions')!
  expect(JSON.parse(saved)).toEqual([fens[2]!.split(' ').slice(0, 4).join(' ')])
}, 40_000)

it('says so when chess.com does not answer, and can try again', async () => {
  vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')))
  const user = openAt('/someone/games/practice')
  expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't get games from chess.com")
  mockGames([game(1)])
  await user.click(screen.getByRole('button', { name: 'Try again' }))
  await says('Found in 1 game.', list)
  expect(screen.queryByRole('alert')).toBeNull()
})

it.each([
  ['No games found to look at.', []],
  ['Only bullet games found.', [game(1, { time_class: 'bullet' })]],
  ['No big mistakes in the first 12 moves of 1 game.', [game(1, { pgn: '1. e4 e5 2. Nf3' })]],
])('explains an empty list: %s', async (text, games) => {
  mockGames(games)
  openAt('/someone/games/practice')
  await says(text, list)
  expect(within(list()).queryByRole('button')).toBeNull()
})
