import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { loadGame } from '../src/chess/game'
import { PlayerGames } from '../src/chesscom/client'
import type { GameSummary } from '../src/chesscom/games'
import { loadBook } from '../src/openings/book'
import {
  aboutBook,
  aboutTheirs,
  byBranch,
  byOpening,
  fillSupply,
  groupFinds,
  hasOlder,
  readGame,
  searchGame,
  startSupply,
  type Find,
  type OwnGame,
} from '../src/practice/ownGames'
import { startScriptedEngine } from './scriptedEngine'

const { signal } = new AbortController()
const book = await loadBook()
const summary = (id: string, more: Partial<GameSummary> = {}): GameSummary => ({
  id,
  month: '2026/12',
  pgn: '1. e4 e5 2. Ke2',
  color: 'w',
  outcome: 'loss',
  opponent: 'Rival',
  opponentRating: 400,
  timeClass: 'rapid',
  timeControl: '10 min',
  endedAt: new Date(Date.UTC(2026, 11, Number(id))),
  ...more,
})
const read = (pgn: string, id: string, more: Partial<GameSummary> = {}): OwnGame =>
  readGame(summary(id, { pgn, ...more }), book)!

/** A slip on the last move of a game. */
function find(pgn: string, id: string, more: Partial<GameSummary> = {}): Find {
  const { moves } = loadGame(pgn)
  const played = moves.at(-1)!
  return {
    own: read(pgn, id, { color: played.color, ...more }),
    lead: moves.slice(0, -1),
    played,
  }
}

describe('grouping positions', () => {
  it('counts a position once per game, in any move order and with any reply', () => {
    const spots = groupFinds([
      find('1. e4 e5 2. Nf3 Nc6 3. a3', '1'),
      find('1. Nf3 Nc6 2. e4 e5 3. h3', '3'),
      find('1. Nf3 Nc6 2. e4 e5 3. a4', '3'),
      find('1. d4 d5 2. f3', '9'),
    ])
    expect(spots.map(({ finds }) => finds.map(({ played }) => played.san))).toEqual([
      ['h3', 'a3'], // Newest first.
      ['f3'],
    ])
  })

  it('puts repeated positions first, then games that were not won, then new ones', () => {
    const spots = groupFinds([
      find('1. e4 e5 2. a3', '8', { outcome: 'win' }),
      find('1. d4 d5 2. a3', '2'),
      find('1. c4 c5 2. a3', '4', { outcome: 'draw' }),
      find('1. b3 b6 2. a3', '1', { outcome: 'win' }),
      find('1. b3 b6 2. a3', '3', { outcome: 'win' }),
    ])
    expect(spots.map(({ finds }) => finds[0].own.summary.id)).toEqual(['3', '4', '2', '8'])
  })
})

describe('grouping games', () => {
  it('has one group for an opening and a side, the biggest first', () => {
    const groups = byOpening([
      read('1. g4 d5', '1'),
      read('1. e4 c6 2. d4 d5 3. e5 Bf5', '2', { color: 'b' }),
      read('1. e4 c6 2. d4 d5 3. exd5 cxd5', '3', { color: 'b' }),
      read('1. e4 c6 2. d4 d5', '4'),
    ])
    expect(groups.map(({ family, side, games }) => [family.name, side, games.length])).toEqual([
      ['Caro-Kann Defence', 'b', 2],
      ['Grob Opening', 'w', 1],
      ['Caro-Kann Defence', 'w', 1],
    ])
  })

  it('splits an opening by who left the book, and with which move of the other side', () => {
    const black = { color: 'b' } as const
    const branches = byBranch([
      read('1. e4 c6 2. a4 d5', '1', black),
      read('1. e4 c6 2. d4 Qb6 3. a4', '2', black),
      read('1. e4 c6 2. Ke2 d5', '3', black),
      read('1. e4 c6 2. a4 e5', '4', black),
      read('1. e4 c6 2. d4 d5', '5', black),
    ])
    expect(branches.map(({ by, left, games }) => [by, left?.san, games.length])).toEqual([
      ['them', 'a4', 2],
      ['them', 'Ke2', 1],
      ['you', undefined, 1],
      ['nobody', undefined, 1],
    ])
  })
})

describe('getting games', () => {
  const API = 'https://api.chess.com/pub/player/someone/games'
  const game = (id: number, time_class: string, rules = 'chess') => ({
    url: `https://www.chess.com/game/live/${id}`,
    pgn: '1. e4 e5 2. Ke2',
    time_control: '600',
    time_class,
    end_time: 1798481648 + id,
    rules,
    white: { username: 'Someone', result: 'win' },
    black: { username: 'Rival', result: 'resigned' },
  })
  let broken = false
  beforeEach(() => {
    broken = false
    const months: Record<string, unknown> = {
      [`${API}/archives`]: { archives: [`${API}/2026/11`, `${API}/2026/12`] },
      [`${API}/2026/12`]: {
        games: [game(9, 'rapid'), game(8, 'bullet'), game(7, 'blitz', 'chess960')],
      },
      [`${API}/2026/11`]: { games: [game(3, 'daily'), game(2, 'blitz'), game(1, 'rapid')] },
    }
    vi.stubGlobal('fetch', async (url: string) =>
      broken && url.endsWith('11') ? new Response('', { status: 429 }) : Response.json(months[url]),
    )
  })
  afterEach(() => vi.unstubAllGlobals())

  it('leaves out bullet and variants, and goes on where it stopped', async () => {
    const supply = startSupply(await PlayerGames.find('someone'))
    await fillSupply(supply, 2, signal)
    expect(supply.games.map(({ id }) => id)).toEqual(['9', '3'])
    expect([supply.bullet, hasOlder(supply)]).toEqual([1, true])
    await fillSupply(supply, 30, signal)
    expect(supply.games.map(({ id }) => id)).toEqual(['9', '3', '2', '1'])
    expect(hasOlder(supply)).toBe(false)
  })

  it('keeps what it has when chess.com stops answering', async () => {
    broken = true
    const supply = startSupply(await PlayerGames.find('someone'))
    await expect(fillSupply(supply, 30, signal)).rejects.toMatchObject({ problem: 'rate-limited' })
    expect(supply.games.map(({ id }) => id)).toEqual(['9'])
    broken = false
    await fillSupply(supply, 30, signal)
    expect(supply.games).toHaveLength(4)
  })
})

describe('searching a game', () => {
  const { fens } = loadGame('1. e4 e5 2. Ke2')
  const search = (more: Partial<GameSummary>, before = 30) => {
    const answers = {
      [fens[2]!]: { cp: before, move: 'g1f3' },
      [fens[3]!]: { cp: 700, move: 'g8f6' },
    }
    return searchGame(
      startScriptedEngine({ answers }).engine,
      read('1. e4 e5 2. Ke2', '1', more),
      signal,
    )
  }

  it('finds the slip of the player, in a game shorter than 12 moves', async () => {
    const [found, ...others] = await search({})
    expect(found!.played.san).toBe('Ke2')
    expect(found!.lead.map(({ san }) => san)).toEqual(['e4', 'e5'])
    expect(others).toEqual([])
  })

  it('leaves out slips of the other side and positions that were already lost', async () => {
    expect(await search({ color: 'b' })).toEqual([])
    expect(await search({}, -300)).toEqual([])
  })

  it.each(['', '1. e4 e9', '[Event "?"]\n\n*'])('skips a game it cannot read: %j', (pgn) => {
    expect(readGame(summary('1', { pgn }), book)).toBeNull()
  })
})

describe('what it says', () => {
  const after = (pgn: string) => aboutBook(groupFinds([find(pgn, '1')])[0]!)

  it('tells where the book ended, but not when that is the move to find', () => {
    expect(after('1. e4 c6 2. Ke2 d5')).toBe('White left the book with 2. Ke2.')
    expect(after('1. e4 c6 2. d4 Qb6 3. a4 a5')).toBe('You left the book with 2... Qb6.')
    expect(after('1. e4 c6 2. d4 Qb6')).toBe("You're both still in the book here.")
  })

  it('only calls a move a mistake when Stockfish does', () => {
    const move = loadGame('1. e4 e5').moves[1]!
    expect(aboutTheirs(move, 40, true)).toBe("Black's 1... e5 was a mistake, and you used it.")
    expect(aboutTheirs(move, 40, false)).toBe("Black's 1... e5 was a mistake.")
    expect(aboutTheirs(move, 10, true)).toContain('not a big mistake')
    expect(aboutTheirs(move, 1, true)).toContain('was not a mistake')
  })
})
