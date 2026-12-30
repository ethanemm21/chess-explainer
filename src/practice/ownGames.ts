import type { Color, Move } from 'chess.js'
import { loadGame, moveName, PgnError, type Game } from '../chess/game'
import { sideName } from '../chess/words'
import type { PlayerGames } from '../chesscom/client'
import type { GameSummary } from '../chesscom/games'
import type { Engine } from '../engine/engine'
import type { Opening } from '../openings/catalog'
import type { LineData } from '../openings/data'
import { openingOf } from '../openings/identify'
import { replay } from '../openings/lines'
import type { Drill } from '../openings/practice'
import { chanceFor, evaluate, evaluateGame, letPageDraw } from '../review/analyze'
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
/** Don't walk through years of games when nothing fits. */
const MOST_MONTHS = 6

/** One place in one game where the player's own move gave a lot away. */
export interface Find {
  summary: GameSummary
  opening: Opening | null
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

/** Looks through the opening of a game for moves of the player that gave a lot away. */
export async function searchGame(
  engine: Engine,
  summary: GameSummary,
  signal: AbortSignal,
): Promise<Find[]> {
  await letPageDraw()
  let whole: Game
  try {
    whole = loadGame(summary.pgn)
  } catch (problem) {
    if (problem instanceof PgnError) return [] // Such as a game that ended before the first move.
    throw problem
  }
  const game: Game = {
    ...whole,
    fens: whole.fens.slice(0, OPENING_PLIES + 1),
    moves: whole.moves.slice(0, OPENING_PLIES),
  }
  const quick = await evaluateGame(engine, game, () => {}, signal)
  const moments = await findMoments(engine, game, quick, () => {}, signal, summary.color)
  const opening = openingOf(game)
  const finds: Find[] = []
  for (const { kind, index, move } of moments) {
    if (finds.length === MOST_PER_GAME) break
    // Before the first move there is nothing of the other side to answer.
    if (kind === 'sacrifice' || index === 0) continue
    if (!(await isWorthPracticing(engine, move, signal))) continue
    finds.push({ summary, opening, lead: game.moves.slice(0, index), played: move })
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
    const id = find.played.before.split(' ').slice(0, 4).join(' ')
    const same = spots.get(id)
    // Going back to a position in one game doesn't make it two games.
    if (!same) spots.set(id, [find])
    else if (same.every(({ summary }) => summary.id !== find.summary.id)) same.push(find)
  }
  const wasWon = ({ finds }: Spot) => finds.every(({ summary }) => summary.outcome === 'win')
  return [...spots]
    .map(([id, finds]): Spot => ({ id, side: finds[0].played.color, finds }))
    .sort(
      (a, b) =>
        b.finds.length - a.finds.length ||
        Number(wasWon(a)) - Number(wasWon(b)) ||
        endOf(b.finds[0]) - endOf(a.finds[0]),
    )
}

const endOf = ({ summary }: Find) => summary.endedAt.getTime()

/** Spots of the same opening and side together. The groups follow their first spot. */
export function byOpening(spots: readonly Spot[]): { title: string; spots: Spot[] }[] {
  const groups = new Map<string, Spot[]>()
  for (const spot of spots) {
    const title = `${nameOf(spot)}, you played ${sideName(spot.side)}`
    groups.set(title, [...(groups.get(title) ?? []), spot])
  }
  return [...groups].map(([title, spots]) => ({ title, spots }))
}

export const nameOf = ({ finds }: Spot) => finds[0].opening?.name ?? 'Other openings'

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

/** `lines` are the ones on the opening's page, if there is one. `clean` is a round without a slip. */
export async function lookBack(
  spot: Spot,
  steps: readonly Step[],
  lines: readonly LineData[],
  clean: boolean,
  context: SearchContext,
): Promise<Lookback> {
  const { played, opening, lead } = spot.finds[0]
  const their = theirMove(spot)
  const options = { nodes: LINE_NODES, signal: context.signal, priority: context.priority }
  const tried = attempt(played, steps, 'game')
  const [had, has, judgement] = await Promise.all([
    evaluate(context.engine, their.before, options),
    evaluate(context.engine, their.after, options),
    judge(tried, context),
  ])
  const gift = chanceFor(has, spot.side) - chanceFor(had, spot.side)
  const left = opening && leftWith(lead, opening, lines)
  const sentences = [aboutTheirs(their, gift, clean)]
  if (left) {
    const move = left === their ? 'that move' : moveName(left)
    sentences.push(`${sideName(their.color)} left our lines for the ${opening.name} with ${move}.`)
  }
  return {
    theirs: sentences.join(' '),
    verdict: judgement.verdict.text,
    line: await goOn(tried, judgement, context),
  }
}

/** Only calls it a mistake when Stockfish does. `gift` is how many chances it handed over. */
export function aboutTheirs(their: Move, gift: number, clean: boolean): string {
  const name = `${sideName(their.color)}'s ${moveName(their)}`
  if (gift >= BIG_DROP) return `${name} was a mistake${clean ? ', and you used it' : ''}.`
  if (gift > GOOD_TRY) return `${name} was not the best move, but not a big mistake either.`
  return `${name} was not a mistake. This was about finding a good move of your own.`
}

/** The first move with which the other side left the lines on the opening's page. */
export function leftWith(
  lead: readonly Move[],
  opening: Opening,
  lines: readonly LineData[],
): Move | null {
  const them = lead.at(-1)!.color
  const known = new Set(
    lines.flatMap(({ moves }) => replay(moves).map((move) => keyOf(move.after))),
  )
  const reached = replay(opening.moves).at(-1)!
  const from = lead.findIndex((move) => keyOf(move.after) === keyOf(reached.after))
  if (from === -1) return null
  const off = lead.slice(from + 1).find((move) => !known.has(keyOf(move.after)))
  return off?.color === them ? off : null
}

const keyOf = (fen: string) => fen.split(' ').slice(0, 4).join(' ')
