// Picks each opening's lines and traps from the counted games, with Stockfish checking every one.
// Usage: node scripts/pick-openings.mjs <counts file> <folder with Lichess's names list> [slug ...]
// Names list (CC0): https://github.com/lichess-org/chess-openings
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Chess } from 'chess.js'
import { createServer } from 'vite'

const [countsFile, namesFolder, ...only] = process.argv.slice(2)
const root = fileURLToPath(new URL('..', import.meta.url))
const COPIES = 4

/** A quick look at every move beginners play. What looks bad is then checked properly. */
const LOOK_NODES = 50_000
const SUSPICIOUS_DROP = 10
/** Beginners must reach a position this often before we say how often a move is played there. */
const ENOUGH_GAMES = 150
/** A mistake counts as a trap when at least this share of beginners play it. */
const TRAP_SHARE = 0.05
/** The side that slipped must really be worse, not just less far ahead. */
const TRAP_CEILING = 40
const MOST_TRAPS = 4
const MOST_MAIN = 8
const MOST_OTHER = 4
/** Moves of the other side that leave the main lines, when this share of players at some level plays them. */
const OFF_SHARE = 0.05
const MOST_OFF = 18
/** The levels someone can choose, as counted. */
const LEVELS = ['under1000', 'to1400', 'to1800', 'from1800']
const MAX_PLIES = 16
/** So that one position doesn't fill the whole list. */
const TRAPS_PER_POSITION = 2

/** Well-known traps, up to the mistake. Only used when Stockfish agrees, by the same rules as the others. */
const KNOWN_TRAPS = {
  'ruy-lopez': [["Noah's Ark Trap", 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 d6 d4 b5 Bb3 Nxd4 Nxd4 exd4 Qxd4']],
  'kings-gambit': [[null, 'e4 e5 f4 Bc5 fxe5']],
  'queens-gambit': [
    ['Elephant Trap', 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Nbd7 cxd5 exd5 Nxd5'],
    ['Lasker Trap', 'd4 d5 c4 e5 dxe5 d4 e3 Bb4 Bd2 dxe3 Bxb4'],
  ],
  'sicilian-defence': [
    ['Siberian Trap', 'e4 c5 d4 cxd4 c3 dxc3 Nxc3 Nc6 Nf3 e6 Bc4 Qc7 O-O Nf6 Qe2 Ng4 h3'],
  ],
  'french-defence': [[null, 'e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Qb6 Bd3 cxd4 cxd4 Nxd4']],
  'caro-kann-defence': [
    [null, 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nd7 Qe2 Ngf6'],
    ['Tal Variation', 'e4 c6 d4 d5 e5 Bf5 h4 e6'],
  ],
  'philidor-defence': [['Légal Trap', 'e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6 Nxe5 Bxd1']],
  'queens-gambit-declined': [['Elephant Trap', 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Nbd7 cxd5 exd5 Nxd5']],
  'dutch-defence': [[null, 'd4 f5 Bg5 h6 Bh4 g5 Bg3 f4 e3 fxg3']],
}

const vite = await createServer({ root, server: { middlewareMode: true }, logLevel: 'error' })
const load = (path) => vite.ssrLoadModule(path)
const { OPENINGS } = await load('/src/openings/catalog.ts')
const { Engine, searchKey } = await load('/src/engine/engine.ts')
const { ENGINE_VERSION } = await load('/src/engine/store.ts')
const { evaluate, chanceFor } = await load('/src/review/analyze.ts')
const { BIG_DROP, GOOD_TRY, LINE_NODES, POSSIBLE_DROP, QUICK_NODES } = await load(
  '/src/review/thresholds.ts',
)
const { openLine } = await load('/src/openings/lines.ts')

// --- Stockfish -------------------------------------------------------------

const program = createRequire(import.meta.url).resolve('stockfish/bin/stockfish-19-lite-single.js')
function startCopy() {
  const child = spawn(process.execPath, [program], { stdio: ['pipe', 'pipe', 'ignore'] })
  let rest = ''
  return {
    send: (command) => child.stdin.write(`${command}\n`),
    onLine: (listener) =>
      child.stdout.on('data', (chunk) => {
        const lines = (rest + chunk).split('\n')
        rest = lines.pop()
        for (const line of lines) listener(line.trim())
      }),
    onError: (listener) => child.on('exit', listener),
    close: () => child.kill(),
  }
}
/** Everything Stockfish said. Kept between runs, because the same search always gives the same answer. */
const cacheFile = join(root, 'node_modules/.cache', `openings-${ENGINE_VERSION}.json`)
const heard = new Map(
  existsSync(cacheFile) ? Object.entries(JSON.parse(readFileSync(cacheFile, 'utf8'))) : [],
)
function saveHeard() {
  mkdirSync(join(root, 'node_modules/.cache'), { recursive: true })
  writeFileSync(cacheFile, JSON.stringify(Object.fromEntries(heard)))
}
const recorder = {
  get: async (key) => heard.get(key) ?? null,
  put: (key, text) => void heard.set(key, text),
}
const engine = new Engine(Array.from({ length: COPIES }, startCopy), recorder)
const { signal } = new AbortController()

/** What the page asks Stockfish for one opening, so it can come with the app. */
async function searchesFor(opening, lines) {
  const keys = new Set()
  const watched = {
    search(fen, options) {
      keys.add(searchKey(fen, options))
      return engine.search(fen, options)
    },
  }
  await score(play(opening.moves.split(' ')), QUICK_NODES, watched)
  for (const data of lines) {
    const line = await openLine(opening, data, { engine: watched, signal })
    // The proof that it is a mistake, or that it isn't.
    if (data.kind === 'trap' || data.kind === 'off') {
      await score(play(data.moves.split(' ').slice(0, -1)), LINE_NODES, watched)
    }
    // The evaluation bar scores every step while the line plays.
    const shown = line.steps.slice(line.opening, -1)
    await Promise.all(shown.map(({ move }) => score(move.after, QUICK_NODES, watched)))
  }
  return Object.fromEntries([...keys].sort().map((key) => [key, heard.get(key)]))
}

// --- Games as positions, so every move order counts ------------------------

const keyOf = (fen) => fen.split(' ').slice(0, 4).join(' ')
const START = new Chess().fen()
const positions = new Map()
const counts = JSON.parse(readFileSync(countsFile, 'utf8'))
const nobody = () => Object.fromEntries(counts.groups.map((group) => [group, 0]))
function positionAt(fen) {
  const key = keyOf(fen)
  if (!positions.has(key)) positions.set(key, { fen, ...nobody(), moves: new Map() })
  return positions.get(key)
}
function walk(fen, moves) {
  const position = positionAt(fen)
  for (const [san, found] of Object.entries(moves)) {
    const { after } = new Chess(fen).move(san)
    const move = position.moves.get(san) ?? { san, ...nobody(), to: keyOf(after) }
    counts.groups.forEach((group, index) => {
      move[group] += found[index]
      position[group] += found[index]
    })
    position.moves.set(san, move)
    positionAt(after)
    walk(after, found.at(-1))
  }
}
walk(START, counts.moves)

const names = new Map()
for (const file of ['a', 'b', 'c', 'd', 'e']) {
  const rows = readFileSync(join(namesFolder, `${file}.tsv`), 'utf8')
    .trim()
    .split('\n')
    .slice(1)
  for (const row of rows) {
    const [, name, pgn] = row.split('\t')
    const chess = new Chess()
    chess.loadPgn(pgn)
    names.set(keyOf(chess.fen()), name.replaceAll('Defense', 'Defence'))
  }
}

const play = (moves) => {
  const chess = new Chess()
  for (const san of moves) chess.move(san)
  return chess.fen()
}
/** How often each level plays the last move of a line, for the lines that end with a choice. */
const sharesAtEnd = ({ kind, moves }) => {
  if (kind === 'main') return undefined
  const path = moves.split(' ')
  return sharesOf(positions.get(keyOf(play(path.slice(0, -1)))), path.at(-1))
}
const share = (move, position, group) => (position[group] ? move[group] / position[group] : 0)

/** Every position the opening leads to, how likely it is, and the usual way there. */
function reachable(opening, group, atLeast) {
  const start = opening.moves.split(' ')
  const found = new Map([[keyOf(play(start)), { path: start, chance: 1 }]])
  let layer = [...found.keys()]
  while (layer.length > 0) {
    const next = new Map()
    for (const key of layer) {
      const { path, chance } = found.get(key)
      const position = positions.get(key)
      if (!position || path.length >= 20) continue
      for (const move of position.moves.values()) {
        if (move[group] < atLeast || found.has(move.to)) continue
        const reach = chance * share(move, position, group)
        const known = next.get(move.to)
        next.set(move.to, {
          path: known && known.best >= reach ? known.path : [...path, move.san],
          best: Math.max(known?.best ?? 0, reach),
          chance: (known?.chance ?? 0) + reach,
        })
      }
    }
    for (const [key, value] of next) found.set(key, value)
    layer = [...next.keys()]
  }
  return found
}

/** The parts of the deepest named position on the way, without the name of the opening itself. */
function nameOf(moves, from, opening) {
  let name = null
  const chess = new Chess()
  moves.forEach((san, index) => {
    chess.move(san)
    if (index + 1 >= from) name = names.get(keyOf(chess.fen())) ?? name
  })
  if (!name) return []
  const [family, rest = ''] = name.split(': ')
  const [own] = (names.get(keyOf(play(opening.moves.split(' ')))) ?? '').split(': ')
  const parts = rest.split(', ').filter((part) => part && part !== 'Main Line')
  if (family === own || family === opening.name) return parts
  // Another opening's name says little without its variation.
  return [[family, ...parts.slice(0, 1)].join(', '), ...parts.slice(1)]
}
/** Lichess's names can be very long, so only as much of one as tells the lines apart. */
function shortName(parts, used) {
  for (let count = 1; count <= parts.length; count++) {
    const name = parts.slice(0, count).join(', ')
    if (used.has(name)) continue
    used.add(name)
    return name
  }
  return null
}

const score = (fen, nodes, by = engine) => evaluate(by, fen, { nodes, signal })
async function dropOf(fen, san, nodes) {
  const move = new Chess(fen).move(san)
  const [before, after] = await Promise.all([score(fen, nodes), score(move.after, nodes)])
  return {
    before: chanceFor(before, move.color),
    after: chanceFor(after, move.color),
    drop: chanceFor(before, move.color) - chanceFor(after, move.color),
  }
}

// --- Main lines: what strong players play most -----------------------------

function mainLines(opening) {
  const start = opening.moves.split(' ')
  const extend = (path) => {
    const moves = [...path]
    // Don't stop in the middle of a trade.
    while (moves.length < MAX_PLIES || (moves.length < 20 && moves.at(-1).includes('x'))) {
      const position = positions.get(keyOf(play(moves)))
      const best = [...(position?.moves.values() ?? [])].sort((a, b) => b.strong - a.strong)[0]
      if (!best || best.strong < 20) break
      moves.push(best.san)
    }
    return moves
  }
  const lines = [{ moves: extend(start) }]
  const passes = (moves) => moves.map((_, index) => keyOf(play(moves.slice(0, index + 1))))
  const shown = new Set(passes(lines[0].moves))
  const options = []
  for (const [key, { path, chance }] of reachable(opening, 'strong', 20)) {
    if (path.length > start.length + 5) continue
    const position = positions.get(key)
    for (const move of position.moves.values()) {
      const part = share(move, position, 'strong')
      options.push({ path: [...path, move.san], reach: chance * part })
    }
  }
  options.sort((a, b) => b.reach - a.reach)
  for (const { path, reach } of options) {
    if (lines.length === MOST_MAIN || reach < 0.03) break
    const text = path.join(' ')
    const isKnown = ({ moves }) =>
      `${moves.join(' ')} `.startsWith(`${text} `) || text.startsWith(moves.join(' '))
    if (lines.some(isKnown)) continue
    const moves = extend(path)
    // Another move order that soon arrives in the same place isn't another line.
    const passed = passes(moves)
    if (passed.slice(path.length - 1).some((key) => shown.has(key))) continue
    // Too few strong players go on from here to show how.
    if (moves.length < path.length + 2) continue
    for (const key of passed) shown.add(key)
    lines.push({ moves })
  }
  const used = new Set()
  const passed = new Set()
  return lines.map(({ moves }, index) => {
    // The first move that no line above has shown.
    const keys = passes(moves)
    const at = index === 0 ? start.length : keys.findIndex((key) => !passed.has(key)) + 1
    for (const key of keys) passed.add(key)
    return {
      kind: 'main',
      name: shortName(nameOf(moves, at, opening), used),
      moves: moves.join(' '),
      at: index === 0 ? undefined : at,
    }
  })
}

/** Strong players also play gambits that Stockfish doesn't like. Those are not for learning an opening. */
async function isSound(opening, { moves }) {
  const path = moves.split(' ')
  const own = path.flatMap((_, index) =>
    index >= opening.moves.split(' ').length && index % 2 === turnOf(opening.side) ? [index] : [],
  )
  const drops = await Promise.all(
    own.map((index) => dropOf(play(path.slice(0, index)), path[index], LINE_NODES)),
  )
  return drops.every(({ drop }) => drop < POSSIBLE_DROP)
}

// --- Less common lines: what else you can play yourself ----------------------

async function otherLines(opening, main) {
  const start = opening.moves.split(' ')
  const options = []
  for (const [key, { path, chance }] of reachable(opening, 'beginners', 40)) {
    if (path.length > start.length + 3) continue
    const position = positions.get(key)
    if (position.beginners < ENOUGH_GAMES || path.length % 2 !== turnOf(opening.side)) continue
    for (const move of position.moves.values()) {
      const part = share(move, position, 'beginners')
      if (part < 0.04) continue
      const text = [...path, move.san].join(' ')
      if (main.some(({ moves }) => `${moves} `.startsWith(`${text} `))) continue
      options.push({ text, part, reach: chance * part, san: move.san })
    }
  }
  options.sort((a, b) => b.reach - a.reach)
  const lines = []
  const used = new Set()
  for (const { text, part, san } of options) {
    if (lines.length === MOST_OTHER) break
    if (lines.some(({ moves }) => text.startsWith(`${moves} `))) continue
    const { drop } = await dropOf(play(text.split(' ').slice(0, -1)), san, LOOK_NODES)
    // Never suggest a poor move of your own.
    if (drop > GOOD_TRY) continue
    const moves = text.split(' ')
    lines.push({
      kind: 'other',
      name: shortName(nameOf(moves, moves.length, opening), used),
      moves: text,
    })
  }
  return lines
}

// --- Off script: what else the other side plays along the main lines --------

const turnOf = (side) => (side === 'w' ? 0 : 1)

/** How often each level plays a move here. Null when too few games got here to say. */
const sharesOf = (position, san) =>
  LEVELS.map((level) =>
    position && position[level] >= ENOUGH_GAMES
      ? round((position.moves.get(san)?.[level] ?? 0) / position[level])
      : null,
  )

function offScript(opening, main, found) {
  const start = opening.moves.split(' ').length
  const inLines = new Map()
  for (const { moves } of main) {
    const path = moves.split(' ')
    path.forEach((_, index) => inLines.set(keyOf(play(path.slice(0, index + 1))), true))
  }
  // A mistake that is listed as a trap isn't listed twice.
  for (const { kind, moves } of found)
    if (kind === 'trap') inLines.set(keyOf(play(moves.split(' '))), true)
  const options = []
  const seen = new Set()
  main.forEach(({ moves }, line) => {
    const path = moves.split(' ')
    const reach = LEVELS.map(() => 1)
    path.forEach((san, index) => {
      const before = path.slice(0, index)
      const position = positions.get(keyOf(play(before)))
      if (index < start || !position) return
      if (index % 2 !== turnOf(opening.side) && !seen.has(keyOf(position.fen))) {
        seen.add(keyOf(position.fen))
        for (const move of position.moves.values()) {
          const shares = sharesOf(position, move.san)
          if (inLines.has(move.to) || !shares.some((part) => part >= OFF_SHARE)) continue
          // How many of all games with this opening get to see it, at the level where that is most.
          const seenBy = Math.max(...shares.map((part, level) => (part ?? 0) * reach[level]))
          options.push({ text: [...before, move.san].join(' '), line, index, seenBy })
        }
      }
      LEVELS.forEach((level, at) => {
        if (index % 2 !== turnOf(opening.side))
          reach[at] *= share(position.moves.get(san) ?? nobody(), position, level)
      })
    })
  })
  const used = new Set()
  return options
    .sort((a, b) => b.seenBy - a.seenBy)
    .slice(0, MOST_OFF)
    .sort((a, b) => a.line - b.line || a.index - b.index || b.seenBy - a.seenBy)
    .map(({ text, line }) => {
      const moves = text.split(' ')
      return {
        kind: 'off',
        name: shortName(nameOf(moves, moves.length, opening), used),
        moves: text,
        from: main[line].moves,
      }
    })
}

/** What each level plays at every turn of the other side, along the lines someone can practice. */
function repliesIn(opening, lines) {
  const start = opening.moves.split(' ').length
  const replies = {}
  const known = new Map()
  const turns = lines.flatMap(({ moves }) => {
    const path = moves.split(' ')
    return path.flatMap((san, index) =>
      index >= start && index % 2 !== turnOf(opening.side) ? [[path.slice(0, index), san]] : [],
    )
  })
  for (const [before, san] of turns) {
    const key = before.join(' ')
    known.set(key, (known.get(key) ?? new Set()).add(san))
  }
  for (const [key, sans] of known) {
    const position = positions.get(keyOf(play(key.split(' '))))
    if (!position || LEVELS.every((level) => position[level] < ENOUGH_GAMES)) continue
    const often = [...position.moves.values()].filter(({ san }) =>
      sharesOf(position, san).some((part) => part >= OFF_SHARE),
    )
    replies[key] = Object.fromEntries(
      [...new Set([...sans, ...often.map(({ san }) => san)])].map((san) => [
        san,
        sharesOf(position, san),
      ]),
    )
  }
  return replies
}

// --- Traps: mistakes beginners really make, that lose something -------------

async function traps(opening) {
  const found = reachable(opening, 'beginners', 20)
  const candidates = []
  for (const [key, { path, chance }] of found) {
    const position = positions.get(key)
    if (position.beginners < ENOUGH_GAMES) continue
    for (const move of position.moves.values()) {
      const part = share(move, position, 'beginners')
      if (part >= TRAP_SHARE) {
        candidates.push({ path, san: move.san, part, reach: chance * part })
      }
    }
  }
  const looked = await Promise.all(
    candidates.map(async (one) => ({
      ...one,
      ...(await dropOf(play(one.path), one.san, LOOK_NODES)),
    })),
  )
  const slips = new Set(
    looked.filter(({ drop }) => drop >= BIG_DROP).map(({ path, san }) => [...path, san].join(' ')),
  )
  const isSound = (path) => !path.some((_, index) => slips.has(path.slice(0, index + 1).join(' ')))
  const worst = looked
    .filter(({ drop, after, path }) => drop >= SUSPICIOUS_DROP && after <= 45 && isSound(path))
    .sort((a, b) => b.reach * b.drop - a.reach * a.drop)

  const kept = []
  const per = { w: 0, b: 0 }
  const seen = new Set()
  const known = (KNOWN_TRAPS[opening.slug] ?? []).map(([name, moves]) => ({
    name,
    path: moves.split(' ').slice(0, -1),
    san: moves.split(' ').at(-1),
    part: null,
  }))
  let checked = 0
  for (const { path, san, part, name = null } of [...known, ...worst]) {
    const mover = path.length % 2 === 0 ? 'w' : 'b'
    if (per[mover] === MOST_TRAPS || checked === 60) continue
    checked++
    const from = keyOf(play(path))
    if (kept.filter((other) => other.from === from).length === TRAPS_PER_POSITION) continue
    const { drop, after } = await dropOf(play(path), san, LINE_NODES)
    const data = {
      kind: 'trap',
      name,
      moves: [...path, san].join(' '),
      known: part === null || undefined,
    }
    const isMistake = drop >= BIG_DROP && after <= TRAP_CEILING
    const line = isMistake && (await openLine(opening, data, { engine, signal }))
    if (!line || !['checkmate', 'material'].includes(line.outcome.kind)) {
      if (!part) console.log(`   not a trap for Stockfish: ${data.moves}`)
      continue
    }
    // The same slip a move earlier or later teaches nothing new.
    const same = `${mover} ${san} ${line.steps[path.length + 1]?.move.san}`
    if (seen.has(same)) continue
    seen.add(same)
    per[mover]++
    kept.push({ data, from })
  }
  return kept.map(({ data }) => data)
}

const round = (part) => Math.round(part * 1000) / 1000

// --- All of it --------------------------------------------------------------

mkdirSync(join(root, 'src/openings/data/off'), { recursive: true })
async function pick(opening) {
  const all = mainLines(opening)
  const sound = await Promise.all(all.map((line) => isSound(opening, line)))
  const main = all.filter((_, index) => sound[index])
  for (const { moves } of all.filter((_, index) => !sound[index])) {
    console.log(`   left out, too weak: ${moves}`)
  }
  const found = [...(await otherLines(opening, main)), ...(await traps(opening))]
  const off = offScript(opening, main, found).map((data) => ({
    ...data,
    shares: sharesAtEnd(data),
  }))
  const lines = [...main, ...found].map((data) => ({ ...data, shares: sharesAtEnd(data) }))
  const replies = repliesIn(opening, [...lines, ...off])
  const searches = await searchesFor(opening, lines)
  const later = await searchesFor(opening, off)
  for (const key of Object.keys(searches)) delete later[key]
  const write = (path, data) =>
    writeFileSync(
      join(root, `src/openings/data/${path}.json`),
      `${JSON.stringify({ engine: ENGINE_VERSION, ...data }, null, 1)}\n`,
    )
  write(opening.slug, { lines: [...lines, ...off], replies, searches })
  // Only loaded when someone practices, or opens one of these lines.
  write(`off/${opening.slug}`, { searches: later })
  saveHeard()
  const { beginners, strong } = positions.get(keyOf(play(opening.moves.split(' '))))
  console.log(`${opening.name}: ${beginners} beginners, ${strong} strong`)
  for (const { kind, name, moves, shares } of [...lines, ...off])
    console.log('  ', kind, shares?.join(' '), name, '|', moves)
}
// A few openings at a time, because one alone often leaves copies of Stockfish waiting.
const queue = OPENINGS.filter(({ slug }) => only.length === 0 || only.includes(slug))
const worker = async () => {
  for (let opening = queue.shift(); opening; opening = queue.shift()) await pick(opening)
}
await Promise.all([worker(), worker(), worker()])
engine.close()
await vite.close()
process.exit(0)
