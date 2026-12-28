// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { App } from '../src/ui/App'
import { exampleGame } from './fixtures'
import { mockChessCom } from './mockChessCom'
import { startScriptedEngine } from './scriptedEngine'

beforeEach(() => {
  mockChessCom()
  localStorage.clear()
})
afterEach(() => vi.unstubAllGlobals())

const position = () => screen.getByRole('status', { name: 'Current move' })

async function paste(text: string) {
  const user = userEvent.setup()
  render(<App startEngine={() => startScriptedEngine().engine} />)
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

  await user.click(lost)
  // The player had Black, so the opponent is shown at the top.
  const names = screen.getByRole('region', { name: 'Board' }).querySelectorAll('.player')
  expect(names[0]).toHaveTextContent('Paul Morphy')

  await user.click(screen.getByRole('button', { name: 'Pick a game' }))
  expect(screen.getByRole('button', { name: /Lost.*Rival/ })).toBeVisible()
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
  await user.click(screen.getByLabelText(/^PGN/))
  await user.paste(exampleGame)
  crash()
  await user.click(screen.getByRole('button', { name: 'Review this game' }))
  expect(await screen.findByRole('alert')).toHaveTextContent("engine couldn't start")
  await user.click(screen.getByRole('button', { name: 'Next' }))
  expect(position()).toHaveTextContent('1. d4')
})
