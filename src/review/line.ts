import { Chess, type Move } from 'chess.js'
import { materialLead, nextThreats, opposite, winningCaptures } from '../chess/material'
import { sideName } from '../chess/words'
import type { Engine, Priority } from '../engine/engine'
import { winChance } from '../engine/score'
import { toUci, type EngineLine } from '../engine/uci'
import { chanceFor, evaluate, letPageDraw, type Evaluation } from './analyze'
import type { Idea } from './ideas'
import { describeOutcome, type Outcome } from './outcome'
import { naturalReplies, type Reply } from './replies'
import { describeMove, type Description } from './sentences'
import {
  CLEARLY_BETTER,
  LINE_NODES,
  MAX_LEVEL_LINE,
  MAX_LINE,
  MIN_LINE,
  TRUSTED_MOVES,
  WON_POINTS,
} from './thresholds'

export interface Step extends Description {
  move: Move
  /** Who chose it: played in the game, an opening's known move, a reply we asked about, the visitor, or Stockfish. */
  source: 'game' | 'book' | 'reply' | 'yours' | 'stockfish'
  /** Points White is ahead by after this move. */
  whiteLead: number
  /** Set when things look better for the other side than they are. */
  note: string | null
  /** Other replies a beginner might think of at this point in the line. */
  branches: Reply[]
}

export interface Line {
  /** The position before the first step. */
  start: string
  steps: Step[]
  /** Index of the step that shows the idea move. Stepping starts here. */
  opening: number
  end: Evaluation
  outcome: Outcome
}

export interface SearchContext {
  engine: Engine
  signal: AbortSignal
  priority?: Priority
}

/**
 * The replies to offer against an idea, with Stockfish's choice marked. It is
 * added at the end if no natural reply covers it.
 */
export async function repliesTo(idea: Idea, context: SearchContext): Promise<Reply[]> {
  const best = await bestFrom(idea.lead.at(-1)!.move.after, context)
  if (best.over !== null) return []
  const choice = best.line.moves[0]
  const marked = idea.replies.map((reply) => ({ ...reply, isBest: includes(reply, choice) }))
  if (marked.some(({ isBest }) => isBest)) return marked
  return [...marked, { label: `play ${choice.san}`, moves: [choice], isBest: true }]
}

const includes = ({ moves }: Reply, move: Move) =>
  moves.some((option) => toUci(option) === toUci(move))

const bestFrom = (fen: string, { engine, signal, priority }: SearchContext) =>
  evaluate(engine, fen, { nodes: LINE_NODES, signal, priority })

/**
 * Plays out an idea against one reply. The other side's first move is limited
 * to that reply, then Stockfish chooses for both sides. Without a reply, the
 * idea has already ended the game.
 */
export async function playOut(
  idea: Idea,
  context: SearchContext,
  reply?: Reply,
  /** Steps already shown, when branching off another line or trying a move of your own. */
  prefix: readonly Step[] = [],
): Promise<Line> {
  const lead: { move: Move; source: Step['source'] }[] =
    prefix.length > 0 ? [...prefix] : [...idea.lead]
  const from = lead.at(-1)!.move.after

  const best = await bestFrom(from, context)
  // Stockfish's own choice needs no limit, and then its line stays the same everywhere.
  const isBest = reply && best.over === null && includes(reply, best.line.moves[0])
  const { moves, end } = await follow(idea, from, context, isBest ? undefined : reply)
  const all = [
    ...lead,
    ...moves.map((move, index) => ({
      move,
      source: reply && index === 0 ? ('reply' as const) : ('stockfish' as const),
    })),
  ]
  const outcome = describeOutcome({
    start: idea.start,
    moves: all.map(({ move }) => move),
    end,
    side: idea.side,
    // Without a reply to judge, nobody can have picked a poor one.
    bestChance: reply ? chanceFor(best, idea.side) : 100,
  })

  // Where the reply's trade is over and a beginner would count the pieces.
  let settled = moves[0]?.captured ? lead.length : -1
  while (
    settled >= 0 &&
    all[settled + 1]?.move.captured &&
    all[settled + 1]!.move.to === moves[0]!.to
  ) {
    settled++
  }

  const steps: Step[] = []
  for (const [index, { move, source }] of all.entries()) {
    await letPageDraw()
    const next = all[index + 1]?.move
    steps.push({
      move,
      source,
      ...describeMove(move, all[index - 1]?.move),
      whiteLead: materialLead(move.after, 'w'),
      note: index === settled && index < all.length - 1 ? surfaceView(move, idea, outcome) : null,
      // One level deep: a branch doesn't branch again.
      branches:
        prefix.length === 0 && index >= lead.length && move.color === idea.side && next
          ? otherReplies(move, next)
          : [],
    })
  }
  return { start: all[0]!.move.before, opening: lead.length - 1, end, outcome, steps }
}

/** Natural replies, without the one the line already shows. */
function otherReplies(move: Move, shown: Move): Reply[] {
  return naturalReplies(move).filter((reply) => !includes(reply, shown))
}

/** Points out when a reply looks fine at first but isn't. */
function surfaceView(move: Move, idea: Idea, outcome: Outcome): string | null {
  if (outcome.kind === 'fine' || outcome.kind === 'worse') return null
  const lead = materialLead(move.after, idea.side)
  if (lead > 0) return null
  const them = sideName(opposite(idea.side))
  return `This looks ${lead === 0 ? 'fine' : 'good'} for ${them}, but watch what happens next.`
}

/** Follows Stockfish from `fen` until the point of the line is on the board. */
async function follow(
  idea: Idea,
  fen: string,
  { engine, signal, priority }: SearchContext,
  reply?: Reply,
) {
  const startLead = materialLead(idea.start, idea.side)
  const played: Move[] = []
  let ahead: Move[] = []
  let latest: EngineLine | null = null
  /** The first calm place to stop, in case no material is won later. */
  let calm: number | null = null

  while (played.length < MAX_LINE) {
    const now: string = played.at(-1)?.after ?? fen
    const chess = new Chess(now)
    if (chess.isGameOver()) break

    if (ahead.length === 0) {
      latest = await engine.search(now, {
        nodes: LINE_NODES,
        only: played.length === 0 ? reply?.moves.map(toUci) : undefined,
        signal,
        priority,
      })
      const toMate = latest.score.type === 'mate'
      ahead = latest.moves.slice(0, toMate ? undefined : TRUSTED_MOVES)
    }

    const mateIsNear = latest!.score.type === 'mate' && played.length + ahead.length <= MAX_LINE
    if (played.length >= MIN_LINE && !mateIsNear) {
      const last = played.at(-1)!
      const won = materialLead(now, idea.side) - startLead >= WON_POINTS
      if (won && nothingToTake(now)) break
      if (calm === null && isCalm(now, last, ahead[0]!)) calm = played.length
      // Only worth going on when Stockfish says there is something to find.
      if (winChance(latest!.score, idea.side) < CLEARLY_BETTER) {
        if (calm !== null) break
        if (played.length >= MAX_LEVEL_LINE && nothingToTake(now)) break
      }
    }
    played.push(ahead.shift()!)
  }

  let moves = played
  const finish = () => moves.at(-1)?.after ?? fen
  const wonMaterial = materialLead(finish(), idea.side) - startLead >= WON_POINTS
  const over = new Chess(finish()).isGameOver()
  if (calm !== null && !over && !(wonMaterial && nothingToTake(finish()))) {
    moves = played.slice(0, calm)
  }
  return { moves, end: await evaluate(engine, finish(), { nodes: LINE_NODES, signal, priority }) }
}

const nothingToTake = (fen: string) =>
  !new Chess(fen).isCheck() && (winningCaptures(fen)[0]?.value ?? 0) < WON_POINTS

/** No check, no capture just made or about to be, and nothing big under attack. */
function isCalm(fen: string, last: Move, next: Move): boolean {
  return (
    nothingToTake(fen) &&
    !last.captured &&
    !next.captured &&
    !next.promotion &&
    !new Chess(next.after).isCheck() &&
    (nextThreats(fen)[0]?.value ?? 0) < WON_POINTS
  )
}
