import type { Color, Move } from 'chess.js'
import { opposite } from '../chess/material'
import type { Line, Step } from '../review/line'
import type { Judgement } from '../review/tryMove'
import type { Opening } from './catalog'
import type { LineData } from './data'
import { replay } from './lines'

/** After a mistake or an unusual move, this many moves are asked. The rest of Stockfish's line plays by itself. */
const QUESTIONS = 3

/**
 * A line to play from memory: a main line, or the punishment of a mistake by the other side.
 * Or a position from the visitor's own games, or after an unusual move, where any good move is right.
 */
export interface Drill {
  /** The exact moves, so a line that changes counts as a new one. */
  id: string
  kind: 'main' | 'trap' | 'own' | 'what-if'
  line: Line
  /** The line has only one possible answer so far. What follows is worked out after the visitor's move. */
  unfinished?: boolean
  /** The side the visitor plays. */
  side: Color
  /** Where it starts when practiced by itself: the first move, or the mistake. */
  start: number
  /** Where it starts in a mix: after the moves that make up the opening. */
  opening: number
  /** The moves the visitor always has to find. */
  asks: ReadonlySet<number>
}

/** A step of a drill. */
interface Place {
  drill: Drill
  at: number
}

/** Every line that can come up when the other side plays like people at some level. */
export interface Mix {
  drills: readonly Drill[]
  /** How likely the other side is to play a move after these. */
  chance: (played: readonly Step[], san: string) => number
}

export interface Round extends Place {
  /** Null when one line is practiced by itself. */
  mix: Mix | null
  played: readonly Step[]
  /** Moves that went wrong or needed a hint, as places in `played`. */
  slips: ReadonlySet<number>
}

export type Turn =
  /** Any of these moves is right. The first one belongs to the line being played. */
  { by: 'you'; answers: readonly Place[] } | { by: 'app'; step: Step } | { by: 'nobody' }

/** Main lines first, then the mistakes of the other side, then its other moves. */
export function linesToPractice(opening: Opening, lines: readonly LineData[]): LineData[] {
  const theirMistake = ({ moves }: LineData) =>
    (moves.split(' ').length % 2 === 1 ? 'w' : 'b') !== opening.side
  return [
    ...lines.filter(({ kind }) => kind === 'main'),
    ...lines.filter((data) => data.kind === 'trap' && theirMistake(data)),
    ...lines.filter(({ kind }) => kind === 'off'),
  ]
}

export function makeDrill({ side, moves }: Opening, data: LineData, line: Line): Drill {
  const known = replay(data.moves).length
  const isMain = data.kind === 'main'
  const start = isMain ? 0 : known - 1
  const mine = line.steps.flatMap(({ move }, at) => (move.color === side && at >= start ? at : []))
  return {
    id: data.moves,
    kind: isMain ? 'main' : data.kind === 'trap' ? 'trap' : 'what-if',
    line,
    side,
    start,
    opening: moves.split(' ').length,
    asks: new Set(isMain ? mine : mine.slice(0, QUESTIONS)),
  }
}

export function startRound(drill: Drill, mix: Mix | null = null): Round {
  const at = mix ? drill.opening : drill.start
  return { drill, mix, at, played: drill.line.steps.slice(0, at), slips: new Set() }
}

export function turnOf(round: Round): Turn {
  const { drill, mix, at } = round
  const step = drill.line.steps[at]
  if (!step) return { by: 'nobody' }
  if (step.move.color !== drill.side) return { by: 'app', step }
  const others = hasLeft(round)
    ? []
    : placesLike(step, mix).filter(
        (place) => place.drill.kind === 'main' && place.drill.id !== drill.id,
      )
  // On the way to a trap, only ask for moves that a main line teaches.
  if (!drill.asks.has(at) && others.length === 0) return { by: 'app', step }
  return { by: 'you', answers: [{ drill, at }, ...others] }
}

/** The other side has just played, or already did, what this line is about. The main lines are behind it. */
const hasLeft = ({ drill, at }: Round) => drill.kind !== 'main' && at > drill.start

/** Where the lines of a mix have the same position, as long as they still follow the known moves. */
const placesLike = (step: Step, mix: Mix | null): Place[] =>
  (mix?.drills ?? []).flatMap((drill) => {
    const at = drill.line.steps.findIndex(({ move }) => samePosition(move, step.move))
    return at === -1 || (drill.kind !== 'main' && at > drill.start) ? [] : { drill, at }
  })

/**
 * In a mix, picks what the other side plays now, as often as people do. That
 * can lead to another line, because lines often share their first moves.
 */
export function steer(round: Round, random = Math.random): Round {
  const { mix, drill, at, played } = round
  const step = drill.line.steps[at]
  if (!mix || !step || step.move.color === drill.side || hasLeft(round)) return round
  const places = placesLike(step, mix)
  const nextOf = ({ drill, at }: Place) => drill.line.steps[at]!.move.san
  const options = [...new Set(places.map(nextOf))].map((san) => ({
    san,
    chance: mix.chance(played, san),
  }))
  let left = random() * options.reduce((sum, { chance }) => sum + chance, 0)
  const chosen = options.find(({ chance }) => (left -= chance) < 0) ?? options[0]
  const place = pick(
    places.filter((place) => nextOf(place) === chosen?.san),
    random,
  )
  return place ? { ...round, ...place } : round
}

/** Where the lines split on the visitor's own move, the round goes on in a line with that move. */
export function answer(round: Round, move: Move, random = Math.random): Round | null {
  const turn = turnOf(round)
  if (turn.by !== 'you') return null
  const right = turn.answers.filter(({ drill, at }) => drill.line.steps[at]!.move.san === move.san)
  const place = right.find(({ drill }) => drill === round.drill) ?? pick(right, random)
  return place ? advance({ ...round, ...place }) : null
}

/** Plays the next move of the line. */
export function advance(round: Round): Round {
  const step = round.drill.line.steps[round.at]
  return step ? { ...round, at: round.at + 1, played: [...round.played, step] } : round
}

/** The visitor found another good move, and the drill now goes on from there. */
export const goAlong = (round: Round, drill: Drill): Round => advance({ ...round, drill })

/** Remembers that the move to find now went wrong, or needed a hint. */
export const slip = (round: Round): Round => ({
  ...round,
  slips: new Set(round.slips).add(round.played.length),
})

/** The other side has just made the mistake that the line is about. */
export const isPunishing = ({ drill, at }: Round) => drill.kind === 'trap' && at > drill.start

/** Every question has been answered, and the rest of the line only shows how it ends. */
export const isSettled = (round: Round) =>
  round.drill.kind !== 'main' && round.at > Math.max(...round.drill.asks)

/** A random line, but not the same one twice in a row. */
export function draw<T extends { id: string }>(
  drills: readonly T[],
  previous: string | null,
  random = Math.random,
): T | undefined {
  const fresh = drills.filter(({ id }) => id !== previous)
  return pick(fresh.length > 0 ? fresh : drills, random)
}

/** The next one still to do after this one, or simply the next one. */
export function following<T>(
  lines: readonly T[],
  current: T | undefined,
  done: (line: T) => boolean,
): T | undefined {
  const from = lines.findIndex((line) => line === current) + 1
  const ahead = [...lines.slice(from), ...lines.slice(0, from)]
  return ahead.find((line) => line !== current && !done(line)) ?? ahead[0]
}

export interface Feedback {
  kind: 'good' | 'weaker' | 'bad'
  text: string
}

/** What to say about a move that isn't in the line. It never gives the right one away. */
export function feedbackOn(move: Move, { verdict, after }: Judgement): Feedback {
  if (after.over === 'checkmate') {
    return {
      kind: 'good',
      text: `${move.san} is checkmate too, but this line goes another way. Try again.`,
    }
  }
  if (verdict.kind === 'bad') {
    return { kind: 'bad', text: `${move.san} gives a lot away. Try again.` }
  }
  if (verdict.kind === 'weaker') {
    return {
      kind: 'weaker',
      text: `${move.san} is playable, but there's something better. Try again.`,
    }
  }
  return {
    kind: 'good',
    text: `${move.san} is a good move too, but this line goes another way. Try again.`,
  }
}

/** Any move as good as Stockfish's best is right, not only the one in the line. */
export const takesAnyGoodMove = ({ kind }: Drill) => kind === 'own' || kind === 'what-if'

/** The first move the visitor has to find. */
export const firstQuestion = ({ asks }: Drill) => Math.min(...asks)

export const otherSide = ({ side }: Drill) => opposite(side)

/** The same pieces, side to move and rights, whatever the order of the moves was. */
const samePosition = (a: Move, b: Move) => keyOf(a.before) === keyOf(b.before)
const keyOf = (fen: string) => fen.split(' ').slice(0, 4).join(' ')

const pick = <T>(items: readonly T[], random: () => number): T | undefined =>
  items[Math.floor(random() * items.length)]
