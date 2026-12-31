// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { loadGame } from '../src/chess/game'
import { App } from '../src/ui/App'
import { exampleGame, operaGame } from './fixtures'
import { mockChessCom } from './mockChessCom'
import { startScriptedEngine } from './scriptedEngine'

beforeEach(() => {
  mockChessCom()
  localStorage.clear()
  sessionStorage.clear()
  window.history.replaceState(null, '', '/')
})
afterEach(() => vi.unstubAllGlobals())

const position = () => screen.getByRole('status', { name: 'Current move' })

async function paste(text: string) {
  const user = userEvent.setup()
  render(<App startEngine={() => startScriptedEngine().engine} />)
  await user.click(screen.getByText(/^Have a PGN/))
  await user.click(screen.getByLabelText(/^PGN/))
  await user.paste(text)
  await user.click(screen.getByRole('button', { name: 'Review this game' }))
  return user
}

it('steps through a pasted game with buttons, keys and the move list', async () => {
  const user = await paste(exampleGame)
  expect(position()).toHaveTextContent('Starting position')
  expect(screen.getByRole('button', { name: 'Back' })).toBeDisabled()

  await user.click(screen.getByRole('button', { name: 'Next' }))
  expect(position()).toHaveTextContent('1. d4')
  await user.keyboard('{ArrowRight}')
  expect(position()).toHaveTextContent('1... c6')
  await user.click(screen.getByRole('button', { name: 'Rxd7' }))
  expect(position()).toHaveTextContent('15. Rxd7')
  await user.keyboard('{End}')
  expect(position()).toHaveTextContent('35. Ke7')
  expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled()
})

it('says what is wrong with a bad paste and stays on the page', async () => {
  await paste('1. e4 e5 2. Ke3')
  expect(screen.getByRole('alert')).toHaveTextContent('"Ke3" isn\'t possible')
  expect(screen.getByLabelText(/^PGN/)).toBeVisible()
})

it('finds games by username, opens one from that side, and comes back to the list', async () => {
  const user = userEvent.setup()
  render(<App startEngine={() => startScriptedEngine().engine} />)
  await user.type(screen.getByLabelText('Chess.com username'), 'WhitePlayer{Enter}')
  const lost = await screen.findByRole('button', { name: /Lost.*Rival \(400\).*Black/ })

  await user.click(screen.getByRole('button', { name: 'Load older games' }))
  await screen.findByRole('button', { name: /Draw.*OldFriend/ })
  expect(screen.queryByRole('button', { name: 'Load older games' })).toBeNull()

  expect(window.location.pathname).toBe('/WhitePlayer/games')
  await user.click(lost)
  expect(window.location.pathname).toBe('/WhitePlayer/games/2026/12/2')
  // The player had Black, so the opponent is shown at the top.
  const names = screen.getByRole('region', { name: 'Board' }).querySelectorAll('.player')
  expect(names[0]).toHaveTextContent('Paul Morphy')

  await user.click(screen.getByRole('button', { name: 'Pick a game' }))
  expect(screen.getByRole('button', { name: /Lost.*Rival/ })).toBeVisible()
  expect(screen.getByRole('button', { name: /Draw.*OldFriend/ })).toBeVisible()
  expect(localStorage.getItem('chess-explainer.username')).toBe('WhitePlayer')
})

it('explains when the username does not exist', async () => {
  const user = userEvent.setup()
  render(<App startEngine={() => startScriptedEngine().engine} />)
  await user.type(screen.getByLabelText('Chess.com username'), 'nobody{Enter}')
  expect(await screen.findByRole('alert')).toHaveTextContent('Check the spelling')
})

it('fills in the evaluation while you step through', async () => {
  const user = await paste(exampleGame)
  // The stand-in always scores +0.2 for the side to move.
  expect(await screen.findByRole('img', { name: 'Evaluation +0.2' })).toBeVisible()
  await user.keyboard('{ArrowRight}')
  expect(await screen.findByRole('img', { name: 'Evaluation -0.2' })).toBeVisible()
  await waitFor(() => expect(screen.queryByRole('progressbar')).toBeNull())
})

it('says so when the engine cannot start', async () => {
  const user = userEvent.setup()
  const { engine, crash } = startScriptedEngine()
  render(<App startEngine={() => engine} />)
  await user.click(screen.getByText(/^Have a PGN/))
  await user.click(screen.getByLabelText(/^PGN/))
  await user.paste(exampleGame)
  crash()
  await user.click(screen.getByRole('button', { name: 'Review this game' }))
  expect(await screen.findByRole('alert')).toHaveTextContent("engine couldn't start")
  await user.click(screen.getByRole('button', { name: 'Next' }))
  expect(position()).toHaveTextContent('1. d4')
})

it('opens a key moment, plays a "what if" line, and returns to the game', async () => {
  const user = userEvent.setup()
  const beforeG3 = loadGame(exampleGame).fens[20]!
  const { engine } = startScriptedEngine({ answers: { [beforeG3]: { cp: 400, move: 'd4c5' } } })
  render(<App startEngine={() => engine} />)
  await user.click(screen.getByText(/^Have a PGN/))
  await user.click(screen.getByLabelText(/^PGN/))
  await user.paste(exampleGame)
  await user.click(screen.getByRole('button', { name: 'Review this game' }))

  await user.click(await screen.findByRole('button', { name: /11\. g3.*Miss/ }))
  expect(screen.getByText(/Black's last move gave White a big chance/)).toBeVisible()
  expect(screen.getByRole('heading', { name: 'What was better: 11. dxc5' })).toBeVisible()
  expect(screen.getByText(/Better: dxc5/)).toBeVisible()

  const question = await screen.findByRole('button', {
    name: 'What if they take back with the knight?',
  })
  await user.click(question)
  await waitFor(() => expect(position()).toHaveTextContent('11. dxc5'))
  expect(question).toHaveAttribute('aria-pressed', 'true')
  expect(
    screen.getByText("White's pawn takes the pawn on c5, attacking the queen on b6."),
  ).toBeVisible()
  expect(screen.getByText('White is 1 point ahead.')).toBeVisible()

  await user.keyboard('{ArrowRight}')
  expect(position()).toHaveTextContent('11... Nxc5')
  expect(screen.getByText('Material is even.')).toBeVisible()
  // Moving by hand stops it playing by itself.
  expect(screen.getByRole('button', { name: 'Play' })).toBeVisible()
  await user.keyboard('{End}')
  expect(screen.getByText(/Stockfish (scores|gives)/)).toBeVisible()

  await user.click(screen.getByRole('button', { name: /Back to the game/ }))
  expect(position()).toHaveTextContent('11. g3')
  expect(screen.getByRole('heading', { name: 'Key moments' })).toBeVisible()
}, 20_000)

it('plays a line by itself through to the explanation, and can be watched again', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  try {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const beforeG3 = loadGame(exampleGame).fens[20]!
    const { engine } = startScriptedEngine({ answers: { [beforeG3]: { cp: 400, move: 'd4c5' } } })
    render(<App startEngine={() => engine} />)
    await user.click(screen.getByText(/^Have a PGN/))
    await user.click(screen.getByLabelText(/^PGN/))
    await user.paste(exampleGame)
    await user.click(screen.getByRole('button', { name: 'Review this game' }))
    await user.click(await screen.findByRole('button', { name: /11\. g3.*Miss/ }))
    await user.click(
      await screen.findByRole('button', { name: 'What if they take back with the knight?' }),
    )
    const pause = await screen.findByRole('button', { name: 'Pause' })
    expect(position()).toHaveTextContent('11. dxc5')
    // Let the page start its timer before the clock jumps ahead.
    await act(async () => {})

    const nextMove = () => act(() => vi.advanceTimersByTime(8000))
    nextMove()
    expect(position()).toHaveTextContent('11... Nxc5')
    await user.click(pause)
    nextMove()
    expect(position()).toHaveTextContent('11... Nxc5')

    await user.click(screen.getByRole('button', { name: 'Play' }))
    for (let i = 0; i < 16; i++) nextMove()
    expect(screen.getByText(/Stockfish (scores|gives)/)).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Watch again' }))
    expect(position()).toHaveTextContent('11. dxc5')
  } finally {
    vi.useRealTimers()
  }
}, 20_000)

const square = (name: string) => document.querySelector(`[data-square="${name}"]`)!

it('lets you try your own moves, shows what follows, and brings you back', async () => {
  const user = await paste(exampleGame)
  await user.click(square('e2'))
  await user.click(square('e5')) // Not a legal move, so nothing happens.
  expect(position()).toHaveTextContent('Starting position')

  await user.click(square('e2'))
  await user.click(square('e4'))
  expect(screen.getByRole('heading', { name: 'You tried 1. e4' })).toBeVisible()
  expect(position()).toHaveTextContent('1. e4')
  await screen.findByText(/^(About as|Playable|This gives)/)

  // The next move is Black's, and can be made by hand too.
  await user.click(square('e7'))
  await user.click(square('e5'))
  expect(screen.getByRole('heading', { name: 'You tried 1... e5' })).toBeVisible()
  await screen.findByRole('heading', { name: 'If both sides play their best moves' })
  await user.keyboard('{ArrowRight}')
  expect(position()).toHaveTextContent(/^2\. /)

  await user.click(screen.getByRole('button', { name: /^Show 1\.\.\. .* instead$/ }))
  expect(await screen.findByText("This is Stockfish's best move.")).toBeVisible()
  await user.keyboard('{ArrowLeft}{ArrowLeft}')
  expect(position()).toHaveTextContent('Starting position')
  expect(screen.queryByRole('region', { name: 'Your move' })).toBeNull()
})

it('asks which piece a pawn becomes', async () => {
  const user = await paste('[SetUp "1"]\n[FEN "7k/P7/8/8/8/8/8/K7 w - - 0 1"]\n\n1. Kb2 Kg7')
  await user.click(square('a7'))
  await user.click(square('a8'))
  await user.click(screen.getByRole('button', { name: 'knight' }))
  expect(position()).toHaveTextContent('1. a8=N')
})

it('shows the best move for whatever is on the board', async () => {
  const user = await paste(exampleGame)
  await user.click(screen.getByRole('button', { name: 'Best move' }))
  expect(await screen.findByText(/^Best move: 1\. /)).toBeVisible()
  await user.keyboard('{ArrowRight}')
  expect(await screen.findByText(/^Best move: 1\.\.\. /)).toBeVisible()
})

const openAt = (path: string) => {
  window.history.replaceState(null, '', path)
  return render(<App startEngine={() => startScriptedEngine().engine} />)
}

it("opens a game from its link, from that player's side", async () => {
  openAt('/WhitePlayer/games/2026/12/2')
  const board = await screen.findByRole('region', { name: 'Board' })
  expect(board.querySelectorAll('.player')[0]).toHaveTextContent('Paul Morphy')
  await waitFor(() => expect(document.title).toMatch(/^Paul Morphy vs .* - Chess Explainer$/))

  await userEvent.click(screen.getByRole('button', { name: 'Pick a game' }))
  expect(await screen.findByRole('button', { name: /Lost.*Rival/ })).toBeVisible()
})

it('says so when a link leads to no game', async () => {
  openAt('/WhitePlayer/games/2026/12/999')
  expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't find that game")
})

it('follows the Back and Forward buttons of the browser', async () => {
  const user = userEvent.setup()
  openAt('/')
  await user.type(screen.getByLabelText('Chess.com username'), 'WhitePlayer{Enter}')
  await user.click(await screen.findByRole('button', { name: /Lost.*Rival/ }))
  expect(screen.getByRole('region', { name: 'Board' })).toBeVisible()

  window.history.back()
  await waitFor(() => expect(screen.queryByRole('region', { name: 'Board' })).toBeNull())
  expect(screen.getByRole('button', { name: /Lost.*Rival/ })).toBeVisible()
  window.history.back()
  await waitFor(() => expect(screen.queryByRole('list', { name: 'Games' })).toBeNull())
  window.history.go(2)
  expect(await screen.findByRole('region', { name: 'Board' })).toBeVisible()
})

it('starts over from the title', async () => {
  const user = await paste(exampleGame)
  expect(window.location.pathname).toBe('/pasted-game')
  await user.click(screen.getByRole('link', { name: 'Chess Explainer' }))
  expect(window.location.pathname).toBe('/')
  expect(screen.getByLabelText(/^PGN/)).toHaveValue('')
  expect(screen.queryByRole('region', { name: 'Board' })).toBeNull()
})

it('keeps a pasted game through a refresh, but only in that tab', async () => {
  await paste(exampleGame)
  cleanup()
  const { unmount } = openAt('/pasted-game')
  expect(await screen.findByRole('region', { name: 'Board' })).toBeVisible()
  unmount()
  sessionStorage.clear()
  openAt('/pasted-game')
  expect(await screen.findByRole('alert')).toHaveTextContent('Paste the PGN again')
})

it('explains an opening, plays a trap, and lets you try your own move', async () => {
  const user = userEvent.setup()
  openAt('/')
  await user.click(screen.getByRole('link', { name: 'See the openings' }))
  expect(window.location.pathname).toBe('/openings')
  await user.click(screen.getByRole('link', { name: /^Italian Game/ }))
  expect(window.location.pathname).toBe('/openings/italian-game')
  expect(document.title).toBe('Italian Game - Chess Explainer')
  expect(position()).toHaveTextContent('3. Bc4')
  expect(screen.getByRole('heading', { name: 'Your plan' })).toBeVisible()

  const traps = (await screen.findByRole('heading', { name: 'Traps you can set' })).parentElement!
  const trap = within(traps).getAllByRole('button')[0]!
  // The lines get ready one after another.
  await waitFor(() => expect(trap).toBeEnabled(), { timeout: 8000 })
  expect(trap).toHaveTextContent(/^After .*play this here.*White (wins|can force)/)
  await user.click(trap)
  await user.keyboard('{End}')
  expect(screen.getByRole('heading', { name: "Why this doesn't work for Black" })).toBeVisible()

  await user.keyboard('{Home}')
  await user.click(square('d7'))
  await user.click(square('d5'))
  expect(screen.getByRole('heading', { name: 'You tried 1... d5' })).toBeVisible()
  await user.click(screen.getByRole('link', { name: /All openings/ }))
  expect(screen.getByRole('link', { name: /^Slav Defence/ })).toBeVisible()
}, 20_000)

it('offers the opening of a game, and Back returns to the same place in it', async () => {
  const user = await paste(operaGame)
  await user.keyboard('{ArrowRight}{ArrowRight}{ArrowRight}')
  expect(position()).toHaveTextContent('2. Nf3')
  await user.click(screen.getByRole('link', { name: 'Read about it' }))
  expect(window.location.pathname).toBe('/openings/philidor-defence')
  // The keys now belong to the opening, not to the game behind it.
  await user.keyboard('{ArrowLeft}')
  await user.click(screen.getByRole('link', { name: /Back to your game/ }))
  expect(window.location.pathname).toBe('/pasted-game')
  expect(position()).toHaveTextContent('2. Nf3')
}, 20_000)

it('shows on the first page what the site does, with pasting out of the way', async () => {
  const user = userEvent.setup()
  openAt('/')
  expect(screen.getByRole('heading', { name: 'Explain the key moments' })).toBeVisible()
  expect(screen.getByRole('heading', { name: 'When opponents go off script' })).toBeVisible()
  expect(screen.getByRole('heading', { name: 'Learn an opening' })).toBeVisible()
  expect(screen.getByLabelText(/^PGN/)).not.toBeVisible()
  await user.click(screen.getByText(/^Have a PGN/))
  expect(screen.getByLabelText(/^PGN/)).toBeVisible()

  // Without a name there is nothing to look up.
  await user.click(screen.getByRole('button', { name: 'Practice my openings' }))
  await user.click(screen.getByRole('button', { name: 'Review my games' }))
  expect(window.location.pathname).toBe('/')

  await user.type(screen.getByLabelText('Chess.com username'), 'WhitePlayer')
  await user.click(screen.getByRole('button', { name: 'Practice my openings' }))
  expect(window.location.pathname).toBe('/WhitePlayer/openings')
  await user.click(screen.getByRole('link', { name: 'Chess Explainer' }))
  await user.type(screen.getByLabelText('Chess.com username'), '{Control>}a{/Control}WhitePlayer')
  await user.click(screen.getByRole('button', { name: 'Review my games' }))
  expect(window.location.pathname).toBe('/WhitePlayer/games')
  // The list of games has the page to itself.
  expect(await screen.findByRole('list', { name: 'Games' })).toBeVisible()
  expect(screen.queryByRole('heading', { name: 'Learn an opening' })).toBeNull()
})
