import type { Color, Move } from 'chess.js'
import { opposite } from '../chess/material'
import { moveLabel } from '../chess/game'
import type { Moment } from './moments'
import { naturalReplies, type Reply } from './replies'

/** A strong move to understand: why it works, whatever the other side tries. */
export interface Idea {
  id: 'better' | 'punish' | 'sacrifice'
  title: string
  /** The side the idea is good for. */
  side: Color
  /** The position it starts from, just before the key moment. */
  start: string
  /** The moves up to and including the idea move. */
  lead: { move: Move; source: 'game' | 'stockfish' }[]
  /** What a beginner might try against it. */
  replies: Reply[]
}

/** The ideas behind a key moment, the one to look at first at the front. */
export function ideasFor({ move, kind, before, after }: Moment): Idea[] {
  const played = { move, source: 'game' } as const
  if (kind === 'sacrifice') {
    return [
      {
        id: 'sacrifice',
        title: `Why ${name(move)} works`,
        side: move.color,
        start: move.before,
        lead: [played],
        replies: naturalReplies(move),
      },
    ]
  }

  const ideas: Idea[] = []
  if (before.over === null) {
    const best = before.line.moves[0]
    ideas.push({
      id: 'better',
      title: `What was better: ${name(best)}`,
      side: move.color,
      start: move.before,
      lead: [{ move: best, source: 'stockfish' }],
      replies: naturalReplies(best),
    })
  }
  if (after.over === null) {
    const answer = after.line.moves[0]
    ideas.push({
      id: 'punish',
      // After a miss the game is often just level, so there may be nothing "wrong" to show.
      title: kind === 'miss' ? `After ${name(move)}` : `What's wrong with ${name(move)}`,
      side: opposite(move.color),
      start: move.before,
      lead: [played, { move: answer, source: 'stockfish' }],
      replies: naturalReplies(answer),
    })
  }
  return kind === 'miss' ? ideas : ideas.reverse()
}

const name = (move: Move) => `${moveLabel(move)} ${move.san}`
