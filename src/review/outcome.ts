import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js'
import { materialLead, opposite, PIECE_VALUES } from '../chess/material'
import { describeLead, listPieces, sideName } from '../chess/words'
import { chanceFor, describeEvaluation, type Evaluation } from './analyze'
import { CLEARLY_BETTER, LEVEL, POOR_REPLY, WINNING, WON_POINTS } from './thresholds'

export interface Outcome {
  kind: 'checkmate' | 'material' | 'position' | 'worse' | 'fine'
  text: string
  /** What the idea's side gets, in a few words, when it is something you can see on the board. */
  prize: string | null
  /** Things that changed on the board. Facts, not Stockfish's reasons: it doesn't give any. */
  changes: string[]
}

interface Ending {
  /** The position the comparison starts from. */
  start: string
  moves: readonly Move[]
  end: Evaluation
  /** The side whose good idea the line shows. */
  side: Color
  /** That side's chance if the other side answers as well as possible. */
  bestChance: number
}

export function describeOutcome({ start, moves, end, side, bestChance }: Ending): Outcome {
  const finish = moves.at(-1)!.after
  const us = sideName(side)
  const them = sideName(opposite(side))
  const chance = chanceFor(end, side)
  const gain = materialLead(finish, side) - materialLead(start, side)
  const score = describeEvaluation(end)
  const changes = boardChanges(start, moves, side)

  if (end.over === 'checkmate' && end.winner === side) {
    const prize = `${us} wins by checkmate`
    return { kind: 'checkmate', text: `${prize}.`, prize, changes: [] }
  }
  if (end.over === null && end.line.score.type === 'mate' && chance === 100) {
    const count = Math.abs(end.line.score.value)
    const prize = `${us} can force checkmate in ${count} ${count === 1 ? 'move' : 'moves'}`
    return { kind: 'checkmate', text: `${prize}.`, prize, changes: [] }
  }
  if (end.over === 'draw') {
    return { kind: 'fine', prize: null, text: 'The game is a draw here.', changes: [] }
  }
  if (gain >= WON_POINTS && chance >= CLEARLY_BETTER) {
    const prize = `${us} wins ${describeWin(start, finish, side)}`
    return { kind: 'material', text: `${prize}. Stockfish scores it ${score}.`, prize, changes }
  }
  if (chance >= CLEARLY_BETTER) {
    const lead = materialLead(finish, side)
    const verdict = chance >= WINNING ? 'a winning position' : 'a clear advantage'
    return {
      kind: 'position',
      prize: null,
      text: `${describeLead(materialLead(finish, 'w'))}, ${lead > 0 ? 'and' : 'but'} Stockfish gives ${us} ${verdict} (${score}).`,
      changes,
    }
  }
  if (chance >= bestChance + POOR_REPLY) {
    return {
      kind: 'worse',
      prize: null,
      text: `${them} had a better reply. Stockfish scores this ${score}.`,
      changes,
    }
  }
  return {
    kind: 'fine',
    prize: null,
    text: `${balance(chance, us, them)} Stockfish scores it ${score}.`,
    changes: [],
  }
}

function balance(chance: number, us: string, them: string): string {
  if (chance <= 100 - CLEARLY_BETTER) return `This works out well for ${them}.`
  if (Math.abs(chance - 50) <= LEVEL) return 'The game is roughly level here.'
  return `${chance > 50 ? us : them} is a little better here.`
}

type Counts = Record<PieceSymbol, number>

function countPieces(fen: string, side: Color): Counts {
  const counts: Counts = { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 }
  for (const char of fen.split(' ')[0]!) {
    const type = char.toLowerCase() as PieceSymbol
    if (type in counts && (char === type) === (side === 'b')) counts[type]++
  }
  return counts
}

/** "a knight", or "a rook for a bishop" when something was given in return. */
export function describeWin(start: string, finish: string, side: Color): string {
  const them = opposite(side)
  const [usBefore, usAfter] = [countPieces(start, side), countPieces(finish, side)]
  const [themBefore, themAfter] = [countPieces(start, them), countPieces(finish, them)]
  const won: Partial<Counts> = {}
  const paid: Partial<Counts> = {}
  for (const type of Object.keys(usBefore) as PieceSymbol[]) {
    // Like cancels out like: a pawn each is an even trade.
    const net = themBefore[type] - themAfter[type] - (usBefore[type] - usAfter[type])
    if (net > 0) won[type] = net
    if (net < 0) paid[type] = -net
  }
  const cost = listPieces(paid)
  return listPieces(won) + (cost && ` for ${cost}`)
}

function boardChanges(start: string, moves: readonly Move[], side: Color): string[] {
  const finish = moves.at(-1)!.after
  const [before, after] = [new Chess(start), new Chess(finish)]
  const us = sideName(side)
  const them = opposite(side)
  const changes: string[] = []

  const queens = (fen: string) => countPieces(fen, 'w').q + countPieces(fen, 'b').q
  if (countPieces(start, 'w').q && countPieces(start, 'b').q && queens(finish) === 0) {
    changes.push('The queens have been traded.')
  }

  const opened = after
    .findPiece({ type: 'r', color: side })
    .find((square) => isOpen(after, square) && !isOpen(before, square))
  if (opened)
    changes.push(`${us}'s rook on ${opened} is on an open file, with no pawns in its way.`)

  const [ours, theirs] = [activePieces(after, side), activePieces(after, them)]
  if (ours > theirs && ours > activePieces(before, side)) {
    const active =
      ours === 1 ? '1 piece off its starting square' : `${ours} pieces off their starting squares`
    changes.push(`${us} has ${active}, against ${theirs}.`)
  }

  const couldCastle = (chess: Chess) => Object.values(chess.getCastlingRights(them)).some(Boolean)
  const castled = moves.some(
    (move) => move.color === them && (move.isKingsideCastle() || move.isQueensideCastle()),
  )
  if (couldCastle(before) && !couldCastle(after) && !castled) {
    changes.push(`${sideName(them)}'s king can no longer castle.`)
  }
  return changes
}

const isOpen = (chess: Chess, square: Square) =>
  !chess
    .board()
    .flat()
    .some((piece) => piece?.type === 'p' && piece.square[0] === square[0])

const HOME: Record<string, string> = {
  a: 'r',
  b: 'n',
  c: 'b',
  d: 'q',
  f: 'b',
  g: 'n',
  h: 'r',
}

/** Knights, bishops, rooks and queens that aren't where they started. */
function activePieces(chess: Chess, side: Color): number {
  const rank = side === 'w' ? '1' : '8'
  return chess
    .board()
    .flat()
    .filter(
      (piece) =>
        piece?.color === side &&
        PIECE_VALUES[piece.type] >= 3 &&
        !(piece.square[1] === rank && HOME[piece.square[0]!] === piece.type),
    ).length
}
