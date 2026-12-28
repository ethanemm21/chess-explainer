import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { describeLead, listPieces } from '../src/chess/words'
import { describeWin } from '../src/review/outcome'
import { naturalReplies } from '../src/review/replies'
import { describeMove } from '../src/review/sentences'

const play = (fen: string, san: string) => new Chess(fen).move(san)

describe('sentences', () => {
  it.each([
    ['castling', 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', 'O-O-O', 'White castles.'],
    [
      'promotion with check',
      '4k3/P7/8/8/8/8/8/4K3 w - - 0 1',
      'a8=Q+',
      "White's pawn moves to a8 and becomes a queen with check.",
    ],
    [
      'en passant',
      '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2',
      'exd6',
      "White's pawn takes the pawn beside it, landing on d6.",
    ],
    [
      'a piece left to be taken',
      '4k3/8/3p4/8/8/8/8/2N1K3 b - - 0 1',
      'd5',
      "Black's pawn moves to d5.",
    ],
    [
      'an attack',
      '4k3/7r/8/8/8/8/6B1/4K3 w - - 0 1',
      'Be4',
      "White's bishop moves to e4, attacking the rook on h7.",
    ],
  ])('describes %s', (_name, fen, san, text) => {
    expect(describeMove(play(fen, san)).text).toBe(text)
  })
})

describe('naturalReplies', () => {
  const labels = (fen: string, san: string) =>
    naturalReplies(play(fen, san)).map(({ label }) => label)

  it('offers to defend or move an attacked piece', () => {
    expect(labels('4k3/4p1p1/8/5n2/8/8/6B1/4K3 w - - 0 1', 'Be4')).toEqual([
      'defend the knight on f5',
      'move the knight on f5 away',
    ])
    // Protecting a rook from a bishop still loses material, so that isn't offered.
    expect(labels('4k3/3p3r/8/8/8/8/6B1/4K3 w - - 0 1', 'Be4')).toEqual([
      'move the rook on h7 away',
    ])
  })

  it('offers ways out of check', () => {
    expect(labels('4k3/3n4/8/8/8/8/8/R3K3 w - - 0 1', 'Ra8+')).toEqual([
      'move the king',
      'block the check',
    ])
  })

  it('has nothing to ask when nothing is attacked', () => {
    expect(labels(new Chess().fen(), 'a3')).toEqual([])
  })
})

describe('counting', () => {
  it('lists pieces', () => {
    expect(listPieces({ p: 2, r: 1, n: 1 })).toBe('a rook, a knight and two pawns')
  })

  it('describes the lead', () => {
    expect([0, 1, -3].map(describeLead)).toEqual([
      'Material is even',
      'White is 1 point ahead',
      'Black is 3 points ahead',
    ])
  })

  it('cancels out even trades', () => {
    const start = '4k3/pp6/2n5/8/8/2N5/PP6/R3K3 w - - 0 1'
    expect(describeWin(start, '4k3/pp6/8/8/8/2N5/PP6/R3K3 w - - 0 1', 'w')).toBe('a knight')
    expect(describeWin(start, '4k3/1p6/8/8/8/8/PP6/R3K3 w - - 0 1', 'w')).toBe('a pawn')
    expect(describeWin(start, '4k3/pp6/2n5/8/8/8/PP6/4K3 w - - 0 1', 'b')).toBe(
      'a rook and a knight',
    )
  })
})
