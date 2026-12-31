/**
 * Makes src/openings/book.json: the positions that count as "in the book".
 *
 *   node scripts/make-book.mjs counts.json chess-openings
 *
 * counts.json comes from scripts/count-openings.mjs. The folder is a clone of
 * github.com/lichess-org/chess-openings (CC0), which has the names. A position
 * is in the book when it has a name there, or when enough strong players choose it.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Chess } from 'chess.js'
import { createServer } from 'vite'

/** Part of the strong players that must choose a move. */
const SHARE = 0.05
/** With fewer games of strong players, the book says nothing about the next move. */
const ENOUGH = 20
/** One or two games don't make a move usual, whatever the share. */
const FOLLOW = 3

const [countsFile, namesFolder] = process.argv.slice(2)
if (!namesFolder) throw new Error('Usage: make-book.mjs counts.json chess-openings')

const root = join(import.meta.dirname, '..')
const vite = await createServer({ root, server: { middlewareMode: true }, logLevel: 'error' })
const { hashOf } = await vite.ssrLoadModule('/src/openings/book.ts')

/** Every position, with the moves strong players choose there, whatever the move order. */
const positions = new Map()
const keyOf = (fen) => fen.split(' ').slice(0, 4).join(' ')
function positionAt(fen) {
  const key = keyOf(fen)
  if (!positions.has(key)) positions.set(key, { name: null, strong: 0, next: new Map() })
  return positions.get(key)
}
const chess = new Chess()
function walk(moves) {
  const position = positionAt(chess.fen())
  for (const [san, counts] of Object.entries(moves)) {
    // The groups that count-openings.mjs lists, beginners and strong players first, and then the next moves.
    const strong = counts[1]
    const next = counts.at(-1)
    position.strong += strong
    if (strong < FOLLOW) continue
    chess.move(san)
    const to = keyOf(chess.fen())
    position.next.set(to, (position.next.get(to) ?? 0) + strong)
    walk(next)
    chess.undo()
  }
}
walk(JSON.parse(readFileSync(countsFile, 'utf8')).moves)

for (const file of ['a', 'b', 'c', 'd', 'e']) {
  const rows = readFileSync(join(namesFolder, `${file}.tsv`), 'utf8')
  for (const row of rows.trim().split('\n').slice(1)) {
    const [, name, pgn] = row.split('\t')
    const game = new Chess()
    for (const san of pgn.replace(/\d+\.\s*/g, '').split(/\s+/)) game.move(san)
    positionAt(game.fen()).name = name.replaceAll('Defense', 'Defence')
  }
}

const goesOn = ({ strong }) => strong >= ENOUGH
/** Grows while it is read: only what follows from a position in the book can be in it too. */
const book = new Set([keyOf(new Chess().fen())])
for (const [key, { name }] of positions) if (name) book.add(key)
for (const key of book) {
  const position = positions.get(key)
  if (!position || !goesOn(position)) continue
  for (const [to, count] of position.next) if (count / position.strong >= SHARE) book.add(to)
}

const names = [...new Set([...book].map((key) => positions.get(key)?.name ?? ''))].sort()
const packed = {}
for (const key of [...book].sort()) {
  const position = positions.get(key)
  const hash = hashOf(key)
  if (hash in packed) throw new Error(`Two positions share ${hash}`)
  packed[hash] = names.indexOf(position?.name ?? '') * 2 + (position && goesOn(position) ? 1 : 0)
}
const file = join(root, 'src/openings/book.json')
writeFileSync(file, JSON.stringify({ names, positions: packed }) + '\n')
console.log(`${book.size} positions, ${names.length - 1} names`)
await vite.close()
