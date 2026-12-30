import { Chess } from 'chess.js'
import { expect, it } from 'vitest'
import { loadGame, moveName } from '../src/chess/game'
import { familyOf, followBook, hashOf, loadBook } from '../src/openings/book'
import { OPENINGS } from '../src/openings/catalog'
import { parseRoute, pathOf, type Route } from '../src/ui/routes'

const book = await loadBook()
function follow(pgn: string) {
  const story = followBook(book, loadGame(pgn).moves)
  return { ...story, left: story.left && moveName(story.left), family: familyOf(story).name }
}

it.each([
  ['1. e4 c6 2. d4 d5 3. e5 Bf5', 'Caro-Kann Defence', 'Advance Variation'],
  ['1. Nf3 c5 2. e4', 'Sicilian Defence', null],
  ['1. g4', 'Grob Opening', null],
  ['1. a3 a6 2. a4 h5', "Anderssen's Opening", null],
])('knows the opening of %s', (pgn, opening, variation) => {
  expect(follow(pgn)).toMatchObject({ family: opening, variation })
})

it.each([
  // The move that left it, whoever played it.
  ['1. e4 c6 2. d4 d5 3. e5 Bf5 4. Ke2 e6', '4. Ke2'],
  ['1. e4 c6 2. d4 Qb6 3. Nf3', '2... Qb6'],
  // Few strong players choose these, but they have a name.
  ['1. e4 g6', null],
  ['1. e4 e5 2. Nf3 f6', null],
  // Another move order that comes back to it.
  ['1. d4 c6 2. e4 d5', null],
])('finds the first move outside the book in %s', (pgn, left) => {
  expect(follow(pgn).left).toBe(left)
})

it('calls nobody out when the book itself has ended', () => {
  const { moves } = loadGame('1. e4 e5 2. Nf3 f5 3. Nxe5 Nc6 4. Nxc6 dxc6 5. a3 a6')
  const { left } = followBook(book, moves)
  const last = moves.findLastIndex(({ after }) => book.positions[hashOf(after)] !== undefined)
  expect(book.positions[hashOf(moves[last]!.after)]! % 2).toBe(0)
  expect(left).toBeNull()
})

it('puts every opening the app explains in its own group', () => {
  for (const { moves, name, slug } of OPENINGS) {
    const family = familyOf(followBook(book, loadGame(moves).moves))
    expect([family.name, family.slug, family.page?.slug]).toEqual([name, slug, slug])
  }
})

it('gives every name an address that leads back to it', () => {
  const slugs = new Map<string, string>()
  for (const name of book.names) {
    if (!name) continue
    const [, opening, variation] = /^([^:,]*)(?:[:,] (.*))?$/.exec(name)!
    const family = familyOf({ opening: opening!, variation: variation ?? null, left: null })
    const route: Route = { page: 'own-opening', username: 'someone', slug: family.slug }
    expect(parseRoute(pathOf(route))).toEqual(route)
    // Two openings never share a page.
    expect(slugs.get(family.slug) ?? family.name).toBe(family.name)
    slugs.set(family.slug, family.name)
  }
  expect(slugs.size).toBeGreaterThan(130)
})

it('only uses the position, not the move counters', () => {
  const chess = new Chess()
  const start = chess.fen()
  for (const move of ['Nf3', 'Nf6', 'Ng1', 'Ng8']) chess.move(move)
  expect(hashOf(chess.fen())).toBe(hashOf(start))
})
