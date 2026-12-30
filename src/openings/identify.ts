import { Chess } from 'chess.js'
import type { Game } from '../chess/game'
import { OPENINGS, type Opening } from './catalog'

/** The position itself, without the move counters. */
const positionOf = (fen: string) => fen.split(' ').slice(0, 4).join(' ')

let known: Map<string, Opening> | null = null
function knownPositions(): Map<string, Opening> {
  if (known) return known
  known = new Map()
  for (const opening of OPENINGS) {
    for (const moves of [opening.moves, ...(opening.also ?? [])]) {
      const chess = new Chess()
      for (const san of moves.split(' ')) chess.move(san)
      known.set(positionOf(chess.fen()), opening)
    }
  }
  return known
}

/** No opening here takes longer than this to appear, even in an unusual move order. */
const LATEST = 16

/** The most specific opening a game went through, whatever order the moves were played in. */
export function openingOf(game: Game): Opening | null {
  const positions = knownPositions()
  for (const fen of game.fens.slice(0, LATEST + 1).reverse()) {
    const opening = positions.get(positionOf(fen))
    if (opening) return opening
  }
  return null
}
