// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent, { type UserEvent } from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { loadGame } from '../src/chess/game'
import { App } from '../src/ui/App'
import { startScriptedEngine } from './scriptedEngine'

const API = 'https://api.chess.com/pub/player/someone/games'
const PGN = '1. e4 e5 2. Ba6 Nxa6'
const { fens } = loadGame(PGN)
const answers = {
  [fens[2]!]: { cp: 30, move: 'g1f3' },
  [fens[3]!]: { cp: 700, move: 'b7a6' },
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
/** The page in front. Others stay behind it, hidden. */
const page = () => screen.getByRole('article')
const says = (text: string | RegExp, where = card) =>
  waitFor(() => expect(where()).toHaveTextContent(text), { timeout: 8000 })
const square = (name: string) =>
  within(page())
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

const link = (name: string | RegExp) => within(page()).getByRole('link', { name })
const at = (path: string) => expect(window.location.pathname).toBe(path)
const OPENING = '/someone/openings/kings-pawn-game'
const POSITION = /Practice after 1\.\.\. e5/

it('goes from the games to an opening, an exercise, a review, and all the way back', async () => {
  mockGames([game(1), game(2), game(3, { time_class: 'bullet' }), game(4, { pgn: '1. d4 d5' })])
  const user = openAt('/someone/games')
  await user.click(await screen.findByRole('button', { name: 'Practice your openings' }))
  at('/someone/openings')
  expect(document.title).toBe("someone's openings - Chess Explainer")
  await says(/King's Pawn Game 2 games\. .*1 position to practice/, page)
  expect(page()).toHaveTextContent(/Queen's Pawn Game 1 game\. Nobody left.*No big mistakes found/)
  expect(page()).toHaveTextContent('When you played White')
  expect(page()).not.toHaveTextContent('When you played Black')

  await user.click(link(/King's Pawn Game/))
  at(OPENING)
  expect(page()).toHaveTextContent('2 games as White')
  // Nothing says before the answer what was played, or that something was wrong.
  await user.click(screen.getByRole('button', { name: /after 1\.\.\. e5 In 2 of your games/ }))
  at(`${OPENING}/practice`)
  await says('Black played 1... e5. What do you play?')
  expect(card()).toHaveTextContent("You're both still in the book here.")
  expect(card()).not.toHaveTextContent(/Ba6|Nf3|mistake/)

  await move(user, 'f1', 'a6')
  await says('Ba6 gives a lot away. Try again.')
  expect(card()).toHaveTextContent('You also played this in your game.')
  await user.click(screen.getByRole('button', { name: 'Start again' }))
  await says('What do you play?')

  // Not Stockfish's choice, but as good, so the game goes on from there.
  await move(user, 'f1', 'c4')
  await waitFor(() => expect(card()).not.toHaveTextContent('You played Bc4.'), { timeout: 8000 })
  expect(card()).toHaveTextContent('2. Bc4')
  await finish(user)
  await says(/You played 2\. Ba6\. This gives a lot away/)
  expect(card()).toHaveTextContent("Black's 1... e5 was not a mistake.")

  // The better moves can be watched, and lead back to the end of the round.
  await user.click(await screen.findByRole('button', { name: /2\. Nf3 Stockfish scores it/ }))
  await says('What happens after 2. Nf3')
  await user.click(within(card()).getByRole('button', { name: '← Back' }))
  await says('How it ends')

  await user.click(within(card()).getByRole('link', { name: /Review the game vs Rival2/ }))
  at('/someone/games/2026/12/2')
  await user.click(await screen.findByRole('link', { name: "← Back to King's Pawn Game practice" }))
  at(`${OPENING}/practice`)
  expect(card()).toHaveTextContent('How it ends')
  await user.click(link(/← Back/))
  at(OPENING)
  await user.click(link(/← Your openings/))
  at('/someone/openings')
  await user.click(link(/← All openings/))
  at('/openings')
}, 40_000)

it('goes back with the browser too', async () => {
  mockGames([game(1)])
  const user = openAt('/someone/openings')
  await says(/1 position to practice/, page)
  await user.click(link(/King's Pawn Game/))
  await user.click(screen.getByRole('button', { name: POSITION }))
  await says('What do you play?')
  window.history.back()
  await waitFor(() => at(OPENING))
  expect(await screen.findByRole('button', { name: POSITION })).toBeVisible()
  window.history.back()
  await waitFor(() => expect(page()).toHaveTextContent('Your openings'))
  window.history.go(2)
  await waitFor(() => expect(card()).toBeVisible())
}, 20_000)

it('ticks off a clean round, and remembers it without names or games', async () => {
  mockGames([game(1)])
  // Opened directly, it starts with the first position.
  const user = openAt(`${OPENING}/practice`)
  await waitFor(() => expect(card()).toBeVisible(), { timeout: 8000 })
  await says('What do you play?')
  await move(user, 'g1', 'f3')
  // The scripted engine calls every move "as good", so any of ours is right.
  for (const pawn of ['d', 'c']) {
    await waitFor(() => expect(card()).toHaveTextContent(/What do you play\?|How it ends/), {
      timeout: 8000,
    })
    if (card().textContent!.includes('How it ends')) break
    await move(user, `${pawn}2`, `${pawn}3`)
    await waitFor(() => expect(card()).not.toHaveTextContent(`You played ${pawn}3.`), {
      timeout: 8000,
    })
  }
  await says('✓ Practiced. You found good moves.')
  const saved = localStorage.getItem('chess-explainer.practiced-positions')!
  expect(JSON.parse(saved)).toEqual([fens[2]!.split(' ').slice(0, 4).join(' ')])
  await user.click(link(/← Back/))
  expect(screen.getByRole('button', { name: /✓ Practiced/ })).toBeVisible()
  await user.click(link(/← Your openings/))
  expect(page()).toHaveTextContent('✓ 1 practiced')
}, 40_000)

it('looks at more games when asked', async () => {
  const pgn = '1. d4 d5'
  mockGames(Array.from({ length: 60 }, (_, index) => game(index + 1, { pgn })))
  const user = openAt('/someone/openings')
  await says("Queen's Pawn Game 30 games.", page)
  await user.selectOptions(screen.getByLabelText('From the last'), '50')
  await says("Queen's Pawn Game 50 games.", page)
  await user.selectOptions(screen.getByLabelText('From the last'), '30')
  await says("Queen's Pawn Game 30 games.", page)
}, 20_000)

it('says so when chess.com does not answer, and can try again', async () => {
  vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')))
  const user = openAt('/someone/openings')
  expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't get games from chess.com")
  mockGames([game(1)])
  await user.click(screen.getByRole('button', { name: 'Try again' }))
  await says('1 position to practice', page)
  expect(screen.queryByRole('alert')).toBeNull()
})

it.each([
  ['No games found to look at.', []],
  ['Only bullet games found.', [game(1, { time_class: 'bullet' })]],
  ['No big mistakes found', [game(1, { pgn: '1. e4 e5 2. Nf3' })]],
])('explains when there is nothing to practice: %s', async (text, games) => {
  mockGames(games)
  openAt('/someone/openings')
  await says(text, page)
})

it('explains an opening that was not played', async () => {
  mockGames([game(1)])
  openAt('/someone/openings/caro-kann-defence')
  await says('None of the last 30 games had this opening.', page)
})

it('leads there from the openings, and from the page of one opening', async () => {
  mockGames([game(1)])
  const user = openAt('/openings')
  await user.type(screen.getByRole('textbox', { name: 'Chess.com username' }), 'someone')
  await user.click(screen.getByRole('button', { name: 'Show openings' }))
  at('/someone/openings')
  await says('1 position to practice', page)
  await user.click(link(/← All openings/))
  await user.click(screen.getByRole('link', { name: /^Italian Game/ }))
  await user.click(await screen.findByRole('link', { name: 'Your games with it' }))
  at('/someone/openings/italian-game')
})

it('shows a move on a small board, by pointing at it or with its button', async () => {
  mockGames([game(1, { pgn: '1. e4 c6 2. d4 Qb6 3. Nf3' })])
  const user = openAt('/someone/openings')
  await user.click(await screen.findByRole('link', { name: /1 game/ }))
  const title = await screen.findByRole('heading', { name: /^Black left the book with/ })
  const floating = () => document.querySelector('.peek-floating')

  await user.hover(title)
  await waitFor(() => expect(floating()).toHaveTextContent("Black's first move outside the book."))
  expect(floating()).toHaveTextContent(/Black's queen moves to b6/)
  await user.unhover(title)
  expect(floating()).toBeNull()

  const button = screen.getAllByRole('button', { name: /^Show .* on a board$/ })[0]!
  await user.click(button)
  expect(button).toHaveAttribute('aria-expanded', 'true')
  expect(screen.getByText("Black's first move outside the book.")).toBeVisible()
  // Opened under the line, so not beside the pointer as well.
  expect(floating()).toBeNull()
  await user.click(button)
  expect(screen.queryByText("Black's first move outside the book.")).toBeNull()
})
