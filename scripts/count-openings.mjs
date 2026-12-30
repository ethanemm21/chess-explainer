// Counts which opening moves people play, from part of one month of Lichess games.
// Usage: node scripts/count-openings.mjs <month> <megabytes> <output file>
// The games are free to use (CC0): https://database.lichess.org
// Only moves and counts are kept, never names, ratings or links.
import { writeFileSync } from 'node:fs'
import { zstdDecompressSync } from 'node:zlib'

const [month, megabytes, output] = process.argv.slice(2)
const url = `https://database.lichess.org/standard/lichess_db_standard_rated_${month}.pgn.zst`

const MAX_PLIES = 20
/** Both players must be in the group. Lichess ratings run higher than chess.com's. */
const BEGINNER_BELOW = 1400
const STRONG_FROM = 2000
/** A position is only followed further once it was reached this often. */
const WORTH_FOLLOWING = 4
/** Rarer moves are left out of the result. */
const KEEP = 20

const node = () => ({ beginners: 0, strong: 0, next: new Map() })
const root = node()
const games = { read: 0, beginners: 0, strong: 0 }

function add(moves, group) {
  games[group]++
  let at = root
  at[group]++
  for (const san of moves) {
    let next = at.next.get(san)
    if (!next) {
      if (at.beginners + at.strong < WORTH_FOLLOWING) return
      at.next.set(san, (next = node()))
    }
    next[group]++
    at = next
  }
}

function firstMoves(line) {
  const text = line.slice(0, 1600).replace(/\{[^}]*(\}|$)/g, '')
  const moves = []
  for (const word of text.split(' ')) {
    if (!/^[a-hKQRBNO]/.test(word)) continue
    moves.push(word.replace(/[?!+#]+$/, ''))
    if (moves.length === MAX_PLIES) break
  }
  return moves
}

let slow = false
let white = 0
let black = 0
function read(line) {
  if (line.startsWith('[Event ')) slow = /Blitz|Rapid|Classical/.test(line)
  else if (line.startsWith('[WhiteElo ')) white = parseInt(line.slice(11))
  else if (line.startsWith('[BlackElo ')) black = parseInt(line.slice(11))
  else if (line.startsWith('1. ')) {
    games.read++
    if (!slow) return
    if (white < BEGINNER_BELOW && black < BEGINNER_BELOW) add(firstMoves(line), 'beginners')
    else if (white >= STRONG_FROM && black >= STRONG_FROM) add(firstMoves(line), 'strong')
  }
}

/** { san: [beginners, strong, next] } */
const tidy = (at) =>
  Object.fromEntries(
    [...at.next]
      .filter(([, { beginners, strong }]) => beginners + strong >= KEEP)
      .map(([san, next]) => [san, [next.beginners, next.strong, tidy(next)]]),
  )
function save() {
  writeFileSync(output, JSON.stringify({ month, games, moves: tidy(root) }))
  console.log(`${Math.round(received / 1e6)} MB`, games)
}

const wanted = Number(megabytes) * 1_000_000
let received = 0
/** Downloads the first part of the file. When the connection drops, it carries on from there. */
async function* download() {
  for (let failures = 0; received < wanted;) {
    try {
      const response = await fetch(url, {
        headers: { range: `bytes=${received}-${wanted - 1}` },
      })
      if (response.status !== 206) throw new Error(`Lichess answered ${response.status}`)
      for await (const chunk of response.body) {
        received += chunk.length
        failures = 0
        yield chunk
      }
    } catch (problem) {
      if (++failures > 5) throw problem
      console.log(`Connection lost after ${Math.round(received / 1e6)} MB, trying again`)
      await new Promise((resolve) => setTimeout(resolve, 5000 * failures))
    }
  }
}
const stream = download()
let left = Buffer.alloc(0)
/** The next `count` bytes, or null when the download ends before that. */
async function take(count) {
  const parts = [left]
  let size = left.length
  while (size < count) {
    const { value, done } = await stream.next()
    if (done) return null
    parts.push(value)
    size += value.length
  }
  const bytes = Buffer.concat(parts)
  left = bytes.subarray(count)
  return bytes.subarray(0, count)
}

// The file is a chain of blocks. A 12-byte note in front of each one ends with its size.
let rest = ''
let savedAt = 0
for (;;) {
  const note = await take(12)
  if (!note) break
  if (note.readUInt32LE(0) !== 0x184d2a50) throw new Error('The file is not in the expected form')
  const block = await take(note.readUInt32LE(8))
  if (!block) break
  const lines = (rest + zstdDecompressSync(block).toString('latin1')).split('\n')
  rest = lines.pop()
  for (const line of lines) read(line)
  if (received - savedAt < 250_000_000) continue
  savedAt = received
  save()
}
if (games.read === 0) throw new Error('No games found')
save()
