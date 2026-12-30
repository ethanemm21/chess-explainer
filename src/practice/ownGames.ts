import { Chess, type Color, type Move } from 'chess.js'
import { loadGame, moveName, PgnError, type Game } from '../chess/game'
import { sideName } from '../chess/words'
import type { PlayerGames } from '../chesscom/client'
import type { GameSummary } from '../chesscom/games'
import type { Engine } from '../engine/engine'
import { toUci } from '../engine/uci'
import { familyOf, followBook, type Book, type Family } from '../openings/book'
import type { Drill } from '../openings/practice'
import {
  chanceFor,
  describeEvaluation,
  evaluate,
  evaluateGame,
  letPageDraw,
} from '../review/analyze'
import { playOut, type Line, type SearchContext, type Step } from '../review/line'
import { findMoments } from '../review/moments'
import { BIG_DROP, GOOD_TRY, LINE_NODES, OWN_FLOOR } from '../review/thresholds'
import { attempt, goOn, judge } from '../review/tryMove'

/** The opening ends here: 12 moves by each side. */
const OPENING_PLIES = 24
/** Later slips in the same game often follow from the first ones. */
const MOST_PER_GAME = 2
/** The most moves asked in one exercise. */
const QUESTIONS = 3
/** The most better moves shown afterwards. */
const MOST_BETTER = 3
/** Don't walk through years of games when nothing fits. */
const MOST_MONTHS = 12

/** The opening of one of the player's games. */
export interface OwnGame {
  summary: GameSummary
  /** The first moves only. */
  game: Game
  family: Family
  variation: string | null
  /** The first move outside the book, by either side. Null when the book ended first. */
  left: Move | null
}

/** One place in one game where the player's own move gave a lot away. */
export interface Find {
  own: OwnGame
  /** From the start of the game up to the other side's move before it. */
  lead: readonly Move[]
  played: Move
}

/** A position to practice, with every game it came up in, newest first. */
export interface Spot {
  /** The position and nothing else, so it is the same in every game. */
  id: string
  side: Color
  finds: readonly [Find, ...Find[]]
}

/** A player's games, newest first, as far as they have been loaded. */
export interface Supply {
  player: PlayerGames
  /** Loaded, but not picked yet. */
  waiting: GameSummary[]
  games: GameSummary[]
  /** Bullet games that were left out. */
  bullet: number
}

export const startSupply = (player: PlayerGames): Supply => ({
  player,
  waiting: [],
  games: [],
  bullet: 0,
})

/**
 * Adds the next most recent games until there are `count`, one request at a
 * time. What was found stays when a request fails, so it can simply go on later.
 */
export async function fillSupply(supply: Supply, count: number, signal: AbortSignal) {
  const { player, waiting, games } = supply
  for (let months = 0; games.length < count;) {
    const game = waiting.shift()
    if (game) {
      if (game.timeClass === 'bullet') supply.bullet++
      else games.push(game)
      continue
    }
    if (!player.hasMore || months++ === MOST_MONTHS) break
    waiting.push(...(await player.nextMonth(signal)))
    signal.throwIfAborted()
  }
}

/** Whether there may be older games that haven't been picked yet. */
export const hasOlder = ({ player, waiting }: Supply) => player.hasMore || waiting.length > 0

/** Null for a game that can't be read, such as one that ended before the first move. */
export function readGame(summary: GameSummary, book: Book): OwnGame | null {
  let whole: Game
  try {
    whole = loadGame(summary.pgn)
  } catch (problem) {
    if (problem instanceof PgnError) return null
    throw problem
  }
  const game: Game = {
    ...whole,
    fens: whole.fens.slice(0, OPENING_PLIES + 1),
    moves: whole.moves.slice(0, OPENING_PLIES),
  }
  const story = followBook(book, game.moves)
  return {
    summary,
    game,
    family: familyOf(story),
    variation: story.variation,
    left: story.left,
  }
}

/** Looks through the opening of a game for moves of the player that gave a lot away. */
export async function searchGame(
  engine: Engine,
  own: OwnGame,
  signal: AbortSignal,
): Promise<Find[]> {
  await letPageDraw()
  const { game, summary } = own
  const quick = await evaluateGame(engine, game, () => {}, signal)
  const moments = await findMoments(engine, game, quick, () => {}, signal, summary.color)
  const finds: Find[] = []
  for (const { kind, index, move } of moments) {
    if (finds.length === MOST_PER_GAME) break
    // Before the first move there is nothing of the other side to answer.
    if (kind === 'sacrifice' || index === 0) continue
    if (!(await isWorthPracticing(engine, move, signal))) continue
    finds.push({ own, lead: game.moves.slice(0, index), played: move })
  }
  return finds
}

/**
 * Checks with the same searches the exercise uses, so its text agrees. There
 * must be a move that keeps the player in the game: finding the best way to
 * lose teaches little.
 */
async function isWorthPracticing(engine: Engine, move: Move, signal: AbortSignal) {
  const [before, after] = await Promise.all(
    [move.before, move.after].map((fen) => evaluate(engine, fen, { nodes: LINE_NODES, signal })),
  )
  const chance = chanceFor(before!, move.color)
  return chance >= OWN_FLOOR && chance - chanceFor(after!, move.color) >= BIG_DROP
}

/** The same position is one exercise. Repeated ones come first, then games that weren't won, then new ones. */
export function groupFinds(finds: readonly Find[]): Spot[] {
  const spots = new Map<string, [Find, ...Find[]]>()
  const newestFirst = [...finds].sort((a, b) => endOf(b) - endOf(a))
  for (const find of newestFirst) {
    const id = positionOf(find.played.before)
    const same = spots.get(id)
    // Going back to a position in one game doesn't make it two games.
    if (!same) spots.set(id, [find])
    else if (same.every(({ own }) => own.summary.id !== find.own.summary.id)) same.push(find)
  }
  const wasWon = ({ finds }: Spot) => finds.every(({ own }) => own.summary.outcome === 'win')
  return [...spots]
    .map(([id, finds]): Spot => ({ id, side: finds[0].played.color, finds }))
    .sort(
      (a, b) =>
        b.finds.length - a.finds.length ||
        Number(wasWon(a)) - Number(wasWon(b)) ||
        endOf(b.finds[0]) - endOf(a.finds[0]),
    )
}

const endOf = ({ own }: Find) => own.summary.endedAt.getTime()

/** The games of one opening, played with one side. */
export interface Group {
  family: Family
  side: Color
  /** Newest first. */
  games: OwnGame[]
}

/** The openings of these games, the one played most first. */
export function byOpening(games: readonly OwnGame[]): Group[] {
  const groups = new Map<string, Group>()
  for (const own of games) {
    const { family, summary } = own
    const key = `${family.slug} ${summary.color}`
    const group = groups.get(key) ?? { family, side: summary.color, games: [] }
    group.games.push(own)
    groups.set(key, group)
  }
  return [...groups.values()].sort((a, b) => b.games.length - a.games.length)
}

/** Games that went the same way: the other side left the book with one move, the player did, or nobody. */
export interface Branch {
  by: 'them' | 'you' | 'nobody'
  /** The move of the other side. */
  left: Move | null
  games: OwnGame[]
}

/** The most common way first. The other side's moves come before the player's own. */
export function byBranch(games: readonly OwnGame[]): Branch[] {
  const branches = new Map<string, Branch>()
  for (const own of games) {
    const by = whoLeft(own)
    const left = by === 'them' ? own.left : null
    const key = left ? positionOf(left.after) : by
    const branch = branches.get(key) ?? { by, left, games: [] }
    branch.games.push(own)
    branches.set(key, branch)
  }
  const order = { them: 0, you: 1, nobody: 2 }
  return [...branches.values()].sort(
    (a, b) => order[a.by] - order[b.by] || b.games.length - a.games.length,
  )
}

export function whoLeft({ left, summary }: OwnGame): Branch['by'] {
  if (!left) return 'nobody'
  return left.color === summary.color ? 'you' : 'them'
}

/**
 * Where the book ended, as far as it had when the question comes up. The move
 * to find may be the very one that left the book, and that would give it away.
 */
export function aboutBook({ finds }: Spot): string {
  const { own, lead } = finds[0]
  const { left } = own
  if (!left) return 'Nobody left the book before it ended.'
  if (lead.every(({ after }) => after !== left.after)) return "You're both still in the book here."
  const who = whoLeft(own) === 'you' ? 'You' : sideName(left.color)
  return `${who} left the book with ${moveName(left)}.`
}

/** The move the other side played just before the question. */
export const theirMove = ({ finds }: Spot) => finds[0].lead.at(-1)!

/** Builds the exercise. Stockfish supplies the line; any other move as good as its choice is right too. */
export async function drillFor(spot: Spot, context: SearchContext): Promise<Drill> {
  let steps: readonly Step[] = []
  for (const move of spot.finds[0].lead) {
    await letPageDraw()
    steps = attempt(move, steps, 'game').steps
  }
  const start = steps.length - 1
  return {
    id: spot.id,
    kind: 'own',
    line: await bestPlay(spot.side, steps[start]!.move.before, steps, context),
    side: spot.side,
    start,
    opening: start,
    asks: new Set(Array.from({ length: QUESTIONS }, (_, index) => start + 1 + index * 2)),
  }
}

/** After another good move, the exercise goes on from there. */
export async function drillAfter(
  drill: Drill,
  steps: readonly Step[],
  context: SearchContext,
): Promise<Drill> {
  const start = drill.line.steps[drill.start]!.move.before
  return { ...drill, line: await bestPlay(drill.side, start, steps, context) }
}

const bestPlay = (side: Color, start: string, steps: readonly Step[], context: SearchContext) =>
  playOut({ id: 'try', title: '', side, start, lead: [], replies: [] }, context, undefined, steps)

/** What to say once the exercise is over. */
export interface Lookback {
  /** About the other side's move before the question. */
  theirs: string
  /** What Stockfish says about the move played in the game. */
  verdict: string
  /** How the game would go on after that, with best play. */
  line: Line
}

/** `clean` is a round without a slip. */
export async function lookBack(
  spot: Spot,
  steps: readonly Step[],
  clean: boolean,
  context: SearchContext,
): Promise<Lookback> {
  const their = theirMove(spot)
  const options = { nodes: LINE_NODES, signal: context.signal, priority: context.priority }
  const tried = attempt(spot.finds[0].played, steps, 'game')
  const [had, has, judgement] = await Promise.all([
    evaluate(context.engine, their.before, options),
    evaluate(context.engine, their.after, options),
    judge(tried, context),
  ])
  const gift = chanceFor(has, spot.side) - chanceFor(had, spot.side)
  return {
    theirs: aboutTheirs(their, gift, clean),
    verdict: judgement.verdict.text,
    line: await goOn(tried, judgement, context),
  }
}

/** A move that would have been right, and how the game goes on after it. */
export interface BetterMove {
  move: Move
  score: string
  line: Line
}

/**
 * The best moves instead of the one played, Stockfish's own choice first. For
 * the next one, Stockfish may choose among the moves that are left. Stops at
 * the first one that the exercise wouldn't call right.
 */
export async function betterMoves(
  steps: readonly Step[],
  context: SearchContext,
  onFound: (found: BetterMove) => void,
) {
  const { after: fen } = steps.at(-1)!.move
  const { engine, signal, priority } = context
  let left = new Chess(fen).moves({ verbose: true }).map(toUci)
  for (let count = 0; count < MOST_BETTER && left.length > 0; count++) {
    const only = count === 0 ? undefined : left
    const choice = await engine.search(fen, { nodes: LINE_NODES, only, signal, priority })
    const move = choice.moves[0]
    const tried = attempt(move, steps, 'stockfish')
    const judgement = await judge(tried, context)
    if (judgement.verdict.kind !== 'best' && judgement.verdict.kind !== 'good') return
    const line = await goOn(tried, judgement, context)
    signal.throwIfAborted()
    // The score from before the move, as in the text about the move played in the game.
    onFound({ move, score: describeEvaluation({ over: null, line: choice }), line })
    left = left.filter((other) => other !== toUci(move))
  }
}

/** Only calls it a mistake when Stockfish does. `gift` is how many chances it handed over. */
export function aboutTheirs(their: Move, gift: number, clean: boolean): string {
  const name = `${sideName(their.color)}'s ${moveName(their)}`
  if (gift >= BIG_DROP) return `${name} was a mistake${clean ? ', and you used it' : ''}.`
  if (gift > GOOD_TRY) return `${name} was not the best move, but not a big mistake either.`
  return `${name} was not a mistake. This was about finding a good move of your own.`
}

/** The position itself, without the move counters. */
const positionOf = (fen: string) => fen.split(' ').slice(0, 4).join(' ')
