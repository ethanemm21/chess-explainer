import { expect, it } from 'vitest'
import { parseRoute, pathOf, type Route } from '../src/ui/routes'

it.each<[string, Route]>([
  ['/', { page: 'home' }],
  ['/pasted-game', { page: 'pasted' }],
  ['/openings', { page: 'openings' }],
  ['/openings/slav-defence', { page: 'opening', slug: 'slav-defence' }],
  ['/openings/slav-defence/practice', { page: 'practice', slug: 'slav-defence' }],
  // Someone could be called "openings".
  ['/openings/games', { page: 'games', username: 'openings' }],
  ['/some_one-1/games', { page: 'games', username: 'some_one-1' }],
  ['/some_one-1/openings', { page: 'own-openings', username: 'some_one-1' }],
  [
    '/some_one-1/openings/grob-opening',
    { page: 'own-opening', username: 'some_one-1', slug: 'grob-opening' },
  ],
  [
    '/some_one-1/openings/grob-opening/practice',
    { page: 'own-practice', username: 'some_one-1', slug: 'grob-opening' },
  ],
  ['/openings/openings', { page: 'own-openings', username: 'openings' }],
  ['/a%2Fb/games', { page: 'games', username: 'a/b' }],
  [
    '/someone/games/2026/12/123',
    { page: 'game', username: 'someone', month: '2026/12', id: '123' },
  ],
])('%s is one page, both ways', (path, route) => {
  expect(parseRoute(path)).toEqual(route)
  expect(pathOf(route)).toBe(path)
})

it.each([
  ['/someone', '/someone/games'],
  ['/someone/games/', '/someone/games'],
  ['/someone/games/5', '/'],
  ['/someone/else', '/'],
  ['/%', '/'],
])('tidies %s to %s', (typed, tidy) => {
  expect(pathOf(parseRoute(typed))).toBe(tidy)
})
