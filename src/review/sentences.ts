import { Chess, type Move, type Square } from 'chess.js'
import { nextThreats, opposite, PIECE_VALUES, winningCaptures } from '../chess/material'
import { PIECE_NAMES, sideName } from '../chess/words'

export interface Description {
  /** One plain sentence. Every word of it is a fact about the board. */
  text: string
  /** The piece this move has just started to threaten. */
  threat: { from: Square; to: Square } | null
}

export function describeMove(move: Move, previous?: Move): Description {
  const chess = new Chess(move.after)
  if (chess.isCheckmate())
    return { text: `${action(move, previous)}. That's checkmate.`, threat: null }

  const check = chess.isCheck() ? ' with check' : ''
  const danger = winningCaptures(move.after).find((capture) => capture.move.to === move.to)
  const attack = newThreat(move)
  // Leaving a piece to be taken matters more than a smaller threat elsewhere.
  const threat = attack && attack.value > (danger?.value ?? 0) ? attack : null
  const detail = threat
    ? `, attacking the ${threat.name} on ${threat.to}`
    : safety(move, chess, danger?.move)
  return {
    text: `${action(move, previous)}${check}${detail}.`,
    threat: threat && { from: move.to, to: threat.to },
  }
}

function action(move: Move, previous?: Move): string {
  const side = sideName(move.color)
  const piece = PIECE_NAMES[move.piece]
  if (move.isKingsideCastle() || move.isQueensideCastle()) return `${side} castles`

  const becomes = move.promotion ? ` and becomes a ${PIECE_NAMES[move.promotion]}` : ''
  if (!move.captured) return `${side}'s ${piece} moves to ${move.to}${becomes}`
  if (move.isEnPassant()) return `${side}'s pawn takes the pawn beside it, landing on ${move.to}`
  if (previous?.captured && previous.to === move.to && !becomes) {
    return `${side}'s ${piece} takes back on ${move.to}`
  }
  return `${side}'s ${piece} takes the ${PIECE_NAMES[move.captured]} on ${move.to}${becomes}`
}

/** The best thing the moved piece now threatens to win, if it didn't before. */
function newThreat(move: Move): { name: string; to: Square; value: number } | null {
  const already = new Set(winningCaptures(move.before).map((threat) => threat.move.to))
  const found = nextThreats(move.after).find(
    (threat) => threat.move.from === move.to && !already.has(threat.move.to),
  )
  return found
    ? { name: PIECE_NAMES[found.move.captured!], to: found.move.to, value: found.value }
    : null
}

/** When the other side is eyeing the square: who protects the piece, or who can take it. */
function safety(move: Move, chess: Chess, danger?: Move): string {
  const them = opposite(move.color)
  if (move.piece === 'k' || chess.attackers(move.to, them).length === 0) return ''

  if (danger) return `, where ${sideName(them)}'s ${PIECE_NAMES[danger.piece]} can take it`

  const guard = chess
    .attackers(move.to, move.color)
    .map((square) => ({ square, type: chess.get(square)!.type }))
    .sort((a, b) => PIECE_VALUES[a.type] - PIECE_VALUES[b.type])[0]
  return guard ? `, protected by the ${PIECE_NAMES[guard.type]} on ${guard.square}` : ''
}
