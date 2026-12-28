import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js'
import {
  exchangeValue,
  materialWonBy,
  nextThreats,
  PIECE_VALUES,
  winningCaptures,
} from '../chess/material'
import { PIECE_NAMES } from '../chess/words'

/**
 * A reply a beginner would think of. This only chooses which legal moves to ask
 * Stockfish about. If there are several (many ways to defend a pawn, say),
 * Stockfish picks the best, so the line shows how even that turns out.
 */
export interface Reply {
  /** Completes "What if they ...?" */
  label: string
  moves: Move[]
  /** Stockfish's own choice is among these moves. */
  isBest?: boolean
}

const MAX_REPLIES = 4

export function naturalReplies(last: Move): Reply[] {
  const chess = new Chess(last.after)
  const legal = chess.moves({ verbose: true })
  const replies = chess.isCheck() ? answersToCheck(last, chess, legal) : ordinary(last, legal)
  return replies.filter(({ moves }) => moves.length > 0).slice(0, MAX_REPLIES)
}

function answersToCheck(last: Move, chess: Chess, legal: Move[]): Reply[] {
  const king = chess.findPiece({ type: 'k', color: chess.turn() })[0]!
  const checkers = chess.attackers(king, last.color)
  const takes = legal.filter((move) => checkers.includes(move.to))
  const rest = legal.filter((move) => !checkers.includes(move.to))
  return [
    ...(checkers.includes(last.to)
      ? takingReplies(last, takes)
      : [{ label: 'take the piece giving check', moves: takes }]),
    { label: 'move the king', moves: rest.filter((move) => move.piece === 'k') },
    { label: 'block the check', moves: rest.filter((move) => move.piece !== 'k') },
  ]
}

function ordinary(last: Move, legal: Move[]): Reply[] {
  const replies = takingReplies(
    last,
    legal.filter((move) => move.to === last.to),
  )

  const elsewhere = winningCaptures(last.after).find(({ move }) => move.to !== last.to)?.move
  if (elsewhere) {
    replies.push({
      label: `take the ${PIECE_NAMES[elsewhere.captured!]} on ${elsewhere.to}`,
      moves: legal.filter((move) => move.to === elsewhere.to && move.piece === elsewhere.piece),
    })
  }

  // Something the move has just started to threaten.
  const already = new Set(winningCaptures(last.before).map(({ move }) => move.to))
  // If the piece itself can be taken, a loose pawn elsewhere isn't what people look at.
  const worthwhile = replies.some(({ moves }) => moves.length > 0) ? 2 : 1
  const target = nextThreats(last.after).find(
    ({ move, value }) => !already.has(move.to) && value >= worthwhile,
  )?.move
  if (target) {
    const name = `${PIECE_NAMES[target.captured!]} on ${target.to}`
    const quiet = legal.filter((move) => !move.captured)
    const safe = (move: Move, square: Square) =>
      !winningCaptures(move.after).some((threat) => threat.move.to === square)
    replies.push(
      {
        label: `defend the ${name}`,
        moves: quiet.filter((move) => move.from !== target.to && safe(move, target.to)),
      },
      {
        label: `move the ${name} away`,
        moves:
          target.captured === 'p'
            ? []
            : quiet.filter((move) => move.from === target.to && safe(move, move.to)),
      },
    )
  }
  return replies
}

/** One reply for each kind of piece that can take what just moved. */
function takingReplies(last: Move, takes: Move[]): Reply[] {
  const byPiece = new Map<PieceSymbol, Move[]>()
  for (const move of takes) byPiece.set(move.piece, [...(byPiece.get(move.piece) ?? []), move])

  const target = last.promotion ?? last.piece
  const tookSomethingAsGood =
    last.captured !== undefined && PIECE_VALUES[target] <= materialWonBy(last)

  return [...byPiece]
    .sort(([a], [b]) => PIECE_VALUES[a] - PIECE_VALUES[b])
    .filter(([, moves], index) => index === 0 || exchangeValue(moves[0]!) >= -1)
    .map(([piece, moves], _index, all) => {
      const isTrade =
        piece === target &&
        piece !== 'p' &&
        new Chess(moves[0]!.after).moves({ verbose: true }).some((move) => move.to === last.to)
      const withPiece = `with the ${PIECE_NAMES[piece]}`
      const label = isTrade
        ? `trade ${PIECE_NAMES[piece]}s`
        : tookSomethingAsGood
          ? `take back ${withPiece}`
          : `take the ${PIECE_NAMES[target]}${all.length > 1 ? ` ${withPiece}` : ''}`
      return { label, moves }
    })
}
