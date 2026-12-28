import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import {
  exchangeValue,
  materialLead,
  materialWonBy,
  threatsAgainstMover,
  winningCaptures,
} from '../src/chess/material'
import { loadGame } from '../src/chess/game'
import { pointsOffered } from '../src/review/moments'
import { berlinDraw, exampleGame, operaGame } from './fixtures'

const play = (fen: string, san: string) => new Chess(fen).move(san)

describe('material', () => {
  it('counts from either side', () => {
    const fen = '4k3/8/8/8/8/8/4P3/R3K3 w - - 0 1'
    expect(materialLead(fen, 'w')).toBe(6)
    expect(materialLead(fen, 'b')).toBe(-6)
  })

  it('counts a promotion as the upgrade, and en passant as a pawn', () => {
    expect(materialWonBy(play('3r4/P3k3/8/8/8/8/8/4K3 w - - 0 1', 'a8=Q'))).toBe(8)
    expect(materialWonBy(play('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2', 'exd6'))).toBe(1)
  })

  it('works out exchanges', () => {
    // A rook takes a pawn that another pawn protects: wins 1, loses 5.
    expect(exchangeValue(play('4k3/2p5/3p4/8/8/8/8/3RK3 w - - 0 1', 'Rxd6'))).toBe(-4)
    // The protecting pawn is pinned to its king, so the capture is free.
    expect(exchangeValue(play('2k5/2p5/3p4/8/8/8/8/2RRK3 w - - 0 1', 'Rxd6'))).toBe(1)
    // Rook for knight, then the bishop collects the pawn that took back.
    expect(exchangeValue(play('k7/1p6/2n5/8/8/8/6B1/2R1K3 w - - 0 1', 'Rxc6'))).toBe(-1)
  })

  it('lists what can be won, best first', () => {
    const fen = '4k3/8/8/3q1r2/4P3/8/8/4K3 w - - 0 1'
    expect(winningCaptures(fen).map(({ move, value }) => [move.san, value])).toEqual([
      ['exd5', 8], // The rook takes back.
      ['exf5', 4], // The queen takes back.
    ])
    expect(threatsAgainstMover(fen.replace(' w ', ' b ')).map(({ value }) => value)).toEqual([8, 4])
  })
})

describe('pointsOffered', () => {
  function offeredBy(pgn: string, san: string) {
    const game = loadGame(pgn)
    const index = game.moves.findIndex((move) => move.san === san)
    return pointsOffered(game.moves[index]!, game.fens[index - 2])
  }

  it.each([
    ['a rook for a knight', exampleGame, 'Rxd7', 2],
    ['a knight for a pawn', operaGame, 'Nxb5', 2],
    ['a queen for nothing', operaGame, 'Qb8+', 9],
    ['an ordinary developing move', operaGame, 'Bc4', 0],
    // The bishop was already hanging and the king only stepped out of check.
    ['giving back a piece just won', berlinDraw, 'Nbd4', 0],
    ['a king escaping check', exampleGame, 'Kb1', 0],
  ])('sees %s', (_name, pgn, san, points) => {
    expect(offeredBy(pgn, san)).toBe(points)
  })
})
