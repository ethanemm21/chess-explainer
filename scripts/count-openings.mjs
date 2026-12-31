// Counts which opening moves people play, from part of one month of Lichess games.
// Usage: node scripts/count-openings.mjs <month> <megabytes> <output file>
// The games are free to use (CC0): https://database.lichess.org
// Only moves and counts are kept, never names, ratings or links.
import { writeFileSync } from 'node:fs'
import { isMainThread, parentPort, Worker } from 'node:worker_threads'
import { zstdDecompressSync } from 'node:zlib'

const [month, megabytes, output] = process.argv.slice(2)
const url = `https://database.lichess.org/standard/lichess_db_standard_rated_${month}.pgn.zst`

const MAX_PLIES = 20
/** Lichess ratings run higher than chess.com's. */
const GROUPS = {
  // Both players must be in these two.
  beginners: (white, black) => white < 1400 && black < 1400,
  strong: (white, black) => white >= 2000 && black >= 2000,
  // Every game is in one of these, by the average of both players.
  under1000: (white, black) => white + black < 2000,
  to1400: (white, black) => white + black >= 2000 && white + black < 2800,
  to1800: (white, black) => white + black >= 2800 && white + black < 3600,
  from1800: (white, black) => white + black >= 3600,
}
const NAMES = Object.keys(GROUPS)
/** Copies of this script that unpack and read the games. */
const READERS = 3
/** A position is only followed further once it was reached this often. */
const WORTH_FOLLOWING = 4
/** Rarer moves are left out of the result. */
const KEEP = 20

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

/** One line for each game that counts: its groups as a number, then its first moves. */
function readGames(text) {
  const found = []
  let games = 0
  let slow = false
  let white = 0
  let black = 0
  for (const line of text.split('\n')) {
    if (line.startsWith('[Event ')) slow = /Blitz|Rapid|Classical/.test(line)
    else if (line.startsWith('[WhiteElo ')) white = parseInt(line.slice(11))
    else if (line.startsWith('[BlackElo ')) black = parseInt(line.slice(11))
    else if (line.startsWith('1. ')) {
      games++
      if (!slow || !white || !black) continue
      const groups = NAMES.reduce((all, name, bit) => all + (GROUPS[name](white, black) << bit), 0)
      found.push([groups, ...firstMoves(line)].join(' '))
    }
  }
  return { games, found: found.join('\n') }
}

const GAME = '\n[Event '
if (!isMainThread) {
  parentPort.on('message', (block) => {
    const text = zstdDecompressSync(block).toString('latin1')
    // Games at the edges go on in the next block, so those are put together again below.
    const first = text.indexOf(GAME)
    const last = text.lastIndexOf(GAME)
    const whole = first < last
    parentPort.postMessage({
      head: whole ? text.slice(0, first) : text,
      ...(whole ? readGames(text.slice(first, last)) : { games: 0, found: '' }),
      tail: whole ? text.slice(last) : null,
    })
  })
} else {
  await count()
  process.exit(0)
}

async function count() {
  const node = () => ({ counts: new Array(NAMES.length).fill(0), total: 0, next: null })
  const root = node()
  const games = Object.fromEntries(['read', ...NAMES].map((name) => [name, 0]))

  function add(line) {
    const [groups, ...moves] = line.split(' ')
    const bits = NAMES.flatMap((_, bit) => ((groups >> bit) & 1 ? bit : []))
    const enter = (at) => {
      for (const bit of bits) at.counts[bit]++
      at.total++
    }
    for (const bit of bits) games[NAMES[bit]]++
    let at = root
    enter(at)
    for (const san of moves) {
      let next = at.next?.get(san)
      if (!next) {
        if (at.total < WORTH_FOLLOWING) return
        at.next ??= new Map()
        at.next.set(san, (next = node()))
      }
      enter(next)
      at = next
    }
  }
  function takeIn({ games: read, found }) {
    games.read += read
    if (found) for (const line of found.split('\n')) add(line)
  }

  /** { san: [...one count for each group, next] } */
  const tidy = (at) =>
    Object.fromEntries(
      [...(at.next ?? [])]
        .filter(([, { total }]) => total >= KEEP)
        .map(([san, next]) => [san, [...next.counts, tidy(next)]]),
    )
  function save() {
    writeFileSync(output, JSON.stringify({ month, games, groups: NAMES, moves: tidy(root) }))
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
  async function nextBlock() {
    const note = await take(12)
    if (!note) return null
    if (note.readUInt32LE(0) !== 0x184d2a50) throw new Error('The file is not in the expected form')
    return take(note.readUInt32LE(8))
  }

  const readers = Array.from({ length: READERS }, () => {
    const reader = new Worker(new URL(import.meta.url))
    reader.on('error', (problem) => {
      throw problem
    })
    return reader
  })
  const ask = (reader, block) =>
    new Promise((resolve) => {
      reader.once('message', resolve)
      reader.postMessage(Uint8Array.from(block))
    })

  let edge = ''
  let savedAt = 0
  /** Blocks are read at the same time, but counted in order, so the result is always the same. */
  for (let more = true; more;) {
    const answers = []
    for (const reader of readers) {
      const block = await nextBlock()
      if (!block) {
        more = false
        break
      }
      answers.push(ask(reader, block))
    }
    for (const { head, tail, ...middle } of await Promise.all(answers)) {
      edge += head
      if (tail === null) continue
      takeIn(readGames(edge))
      takeIn(middle)
      edge = tail
    }
    if (received - savedAt < 500_000_000) continue
    savedAt = received
    save()
  }
  if (games.read === 0) throw new Error('No games found')
  save()
}
