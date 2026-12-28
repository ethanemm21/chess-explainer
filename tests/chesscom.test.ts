import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PlayerGames } from '../src/chesscom/client'
import { describeTimeControl } from '../src/chesscom/games'
import { mockChessCom } from './mockChessCom'

let calls: string[]
beforeEach(() => {
  calls = mockChessCom()
})
afterEach(() => vi.unstubAllGlobals())

describe('PlayerGames', () => {
  it('lists the newest month first, from the searched player’s point of view', async () => {
    const player = await PlayerGames.find('  WhitePlayer ')
    const games = await player.nextMonth()
    expect(
      games.map(({ opponent, color, outcome, timeControl }) => [
        opponent,
        color,
        outcome,
        timeControl,
      ]),
    ).toEqual([
      ['BlackPlayer', 'w', 'win', '1 min'],
      ['Rival', 'b', 'loss', '3 min + 2 sec'],
    ])
    expect(calls).toHaveLength(2)
  })

  it('skips months with nothing but variants, then runs out', async () => {
    const player = await PlayerGames.find('whiteplayer')
    await player.nextMonth()
    const older = await player.nextMonth()
    expect(older.map((game) => [game.opponent, game.outcome, game.timeControl])).toEqual([
      ['OldFriend', 'draw', '3 days per move'],
    ])
    expect(player.hasMore).toBe(false)
    expect(await player.nextMonth()).toEqual([])
  })

  it('can retry a month that failed', async () => {
    const player = await PlayerGames.find('whiteplayer')
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')))
    await expect(player.nextMonth()).rejects.toMatchObject({ problem: 'unreachable' })
    mockChessCom()
    expect(await player.nextMonth()).toHaveLength(2)
  })

  it.each([
    [404, 'not-found'],
    [429, 'rate-limited'],
    [403, 'unreachable'],
    [500, 'unexpected'],
    [200, 'unexpected'],
  ])('turns a %i reply without games into "%s"', async (status, problem) => {
    vi.stubGlobal('fetch', async () => new Response('{}', { status }))
    await expect(PlayerGames.find('someone')).rejects.toMatchObject({ problem })
  })
})

it.each([
  ['600', '10 min'],
  ['90', '1.5 min'],
  ['30', '30 sec'],
  ['1/86400', '1 day per move'],
  ['odd', 'odd'],
])('describes time control %s as %s', (raw, text) => {
  expect(describeTimeControl(raw)).toBe(text)
})
