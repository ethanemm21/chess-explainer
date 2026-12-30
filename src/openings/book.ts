import type { Move } from 'chess.js'
import { OPENINGS, type Opening } from './catalog'

/**
 * Positions that count as "in the book": they have a name in Lichess's list of
 * openings, or at least 5% of strong players choose them. Made by
 * scripts/make-book.mjs. It says what is usual, never what is good.
 */
export interface Book {
  /** The first one is empty, for positions without a name. */
  names: string[]
  /** By `hashOf`. Twice the place of the name, plus 1 if the book says how strong players go on. */
  positions: Record<string, number>
}

/** How far a game followed the book. */
export interface BookStory {
  /** Such as "Caro-Kann Defence". Null for a game that never had a name. */
  opening: string | null
  /** Such as "Advance Variation". */
  variation: string | null
  /** The first move outside the book. Null when the book ended first, or the game did. */
  left: Move | null
}

/** A short stand-in for a position, without its move counters. The script checks that no two are the same. */
export function hashOf(fen: string): string {
  let hash = 0x811c9dc5
  for (const letter of fen.split(' ').slice(0, 4).join(' ')) {
    hash = Math.imul(hash ^ letter.charCodeAt(0), 0x01000193)
  }
  // Mixes the bits, because positions differ by only a few letters.
  hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b)
  hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35)
  return ((hash ^ (hash >>> 16)) >>> 0).toString(36)
}

/** Goes by position, so a game that comes back to the book in another move order never left it. */
export function followBook({ names, positions }: Book, moves: readonly Move[]): BookStory {
  let name = ''
  /** The place of the first move after the last position in the book. */
  let next = 0
  let goesOn = true
  for (const [index, move] of moves.entries()) {
    const found = positions[hashOf(move.after)]
    if (found === undefined) continue
    name = names[found >> 1] || name
    goesOn = found % 2 === 1
    next = index + 1
  }
  // "Vienna Gambit, with Max Lange Defence" is a Vienna Gambit.
  const [, opening, rest] = /^([^:,]*)(?:[:,] (.*))?$/.exec(name)!
  return {
    opening: opening || null,
    variation: rest ?? null,
    left: goesOn ? (moves[next] ?? null) : null,
  }
}

/** The group a game belongs to: one of the openings the app explains, or any other by its name. */
export interface Family {
  slug: string
  name: string
  /** When the app has a page about it. */
  page: Opening | null
}

export function familyOf({ opening, variation }: BookStory): Family {
  const slug = opening ? slugOf(opening) : 'unnamed'
  const page =
    OPENINGS.find((known) => known.slug === slug) ??
    // Lichess has this one under several openings, such as "Queen's Pawn Game".
    (variation?.endsWith('London System')
      ? OPENINGS.find((known) => known.slug === 'london-system')
      : undefined) ??
    null
  return page
    ? { slug: page.slug, name: page.name, page }
    : { slug, name: opening ?? 'Without a name', page: null }
}

/** As in an address: "Van't Kruijs Opening" is vant-kruijs-opening. */
const slugOf = (name: string) =>
  name
    .normalize('NFD')
    .replace(/[\u0300-\u036f']/g, '')
    .toLowerCase()
    .replace(/[^a-z]+/g, '-')
    .replace(/^-|-$/g, '')

export const loadBook = async (): Promise<Book> => (await import('./book.json')).default
