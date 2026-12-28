import { describe, expect, it } from 'vitest'
import { loadGame, moveLabel, PgnError, playerName } from '../src/chess/game'
import { exampleGame, operaGame } from './fixtures'

describe('loadGame', () => {
  it("ends the example game where chess.com's CurrentPosition tag says it ends", () => {
    const game = loadGame(exampleGame)
    expect(game.moves).toHaveLength(69)
    expect(game.fens).toHaveLength(70)
    expect(game.fens.at(-1)).toBe(game.headers.CurrentPosition)
  })

  it('finds the move the example game is famous for', () => {
    const move = loadGame(exampleGame).moves[28]!
    expect(moveLabel(move)).toBe('15.')
    expect(move.san).toBe('Rxd7')
    expect(move.captured).toBe('n')
  })

  it('reads the Opera Game through to checkmate', () => {
    const game = loadGame(operaGame)
    expect(game.moves.at(-1)!.san).toBe('Rd8#')
    expect(playerName(game, 'w')).toBe('Paul Morphy')
  })

  it('ignores clock times, comments and side lines', () => {
    const game = loadGame('1. e4 {[%clk 0:00:59.9]} 1... e5 $4 2. Nf3 (2. f4 exf4) 2... Nc6 *')
    expect(game.moves.map((move) => move.san)).toEqual(['e4', 'e5', 'Nf3', 'Nc6'])
    expect(playerName(game, 'b')).toBe('Black')
  })

  it('starts from the FEN tag when there is one', () => {
    const fen = '4k3/8/8/8/8/8/4P3/4K3 b - - 0 30'
    const game = loadGame(`[FEN "${fen}"]\n\n30... Kd7 31. e4 *`)
    expect(game.fens[0]).toBe(fen)
    expect(moveLabel(game.moves[0]!)).toBe('30...')
  })

  it.each([
    ['nothing', '  ', /paste a game/i],
    ['a bare FEN', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', /single position/],
    ['two games', `${operaGame}\n${exampleGame}`, /one game at a time/],
    ['an impossible move', '1. e4 e5 2. Ke3', /"Ke3" isn't possible/],
    ['tags but no moves', '[Event "x"]\n\n*', /no moves/],
    ['a web link', 'https://www.chess.com/game/live/1', /PGN/],
  ])('explains the problem with %s', (_name, text, message) => {
    expect(() => loadGame(text)).toThrow(PgnError)
    expect(() => loadGame(text)).toThrow(message)
  })
})
