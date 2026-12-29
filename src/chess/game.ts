import { Chess, validateFen, type Move } from 'chess.js'

export interface Game {
  headers: Record<string, string>
  /** Every position in the game. fens[0] is the start, fens[n] is after ply n. */
  fens: string[]
  /** moves[n] leads from fens[n] to fens[n + 1]. */
  moves: Move[]
}

/** A problem with the pasted text, worded so it can be shown to the user. */
export class PgnError extends Error {
  override name = 'PgnError'
}

export function loadGame(text: string): Game {
  const pgn = text.trim()
  if (pgn === '') throw new PgnError('Paste a game first.')

  if (validateFen(pgn).ok) {
    throw new PgnError(
      'This is a FEN, which describes a single position. Please paste the PGN, which lists all the moves.',
    )
  }
  if ((pgn.match(/^\s*\[Event\s/gm) ?? []).length > 1) {
    throw new PgnError('This looks like more than one game. Please paste one game at a time.')
  }

  const chess = new Chess()
  try {
    chess.loadPgn(pgn)
  } catch (error) {
    const badMove = error instanceof Error && /^Invalid move in PGN: (.+)$/.exec(error.message)
    throw new PgnError(
      badMove
        ? `The move "${badMove[1]}" isn't possible in this game. Check that the whole PGN was copied.`
        : "This doesn't look like a PGN. On chess.com, use Share, then PGN, and copy all of the text.",
    )
  }

  const moves = chess.history({ verbose: true })
  const first = moves[0]
  if (!first) throw new PgnError('This PGN has no moves in it.')

  return {
    headers: chess.getHeaders(),
    fens: [first.before, ...moves.map((move) => move.after)],
    moves,
  }
}

/** Move number as written in a game score, e.g. "15." for White or "15..." for Black. */
export function moveLabel(move: Move): string {
  const number = move.before.split(' ')[5]
  return move.color === 'w' ? `${number}.` : `${number}...`
}

/** "11. dxc5" or "11... Nxc5" */
export const moveName = (move: Move) => `${moveLabel(move)} ${move.san}`

export function playerName(game: Game, color: 'w' | 'b'): string {
  const name = game.headers[color === 'w' ? 'White' : 'Black']
  return name && name !== '?' ? name : color === 'w' ? 'White' : 'Black'
}
