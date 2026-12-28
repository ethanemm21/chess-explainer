import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const read = (name: string) => readFileSync(join(import.meta.dirname, name), 'utf8')

/** A real one-minute chess.com game. Usernames and links are removed. */
export const exampleGame = read('example-game.pgn')
/** Morphy's "Opera Game", Paris 1858. */
export const operaGame = read('opera-game.pgn')
/** The "Berlin Draw", a quiet draw that many grandmasters have played move for move. */
export const berlinDraw = read('berlin-draw.pgn')

const API = 'https://api.chess.com/pub/player/whiteplayer/games'

/**
 * NOT a recording. Written by hand to match chess.com's published format,
 * because the real endpoint could not be reached when this was made.
 */
export const sampleArchives = { archives: [`${API}/2026/10`, `${API}/2026/11`, `${API}/2026/12`] }

const base = {
  url: 'https://www.chess.com/game/live/1',
  pgn: exampleGame,
  time_control: '60',
  end_time: 1798481648,
  rated: true,
  time_class: 'bullet',
  rules: 'chess',
  white: { username: 'WhitePlayer', rating: 209, result: 'win' },
  black: { username: 'BlackPlayer', rating: 180, result: 'timeout' },
}

export const sampleMonths: Record<string, unknown> = {
  [`${API}/2026/12`]: {
    games: [
      {
        ...base,
        url: 'https://www.chess.com/game/live/2',
        pgn: operaGame,
        end_time: base.end_time - 5000,
        time_control: '180+2',
        white: { username: 'Rival', rating: 400, result: 'win' },
        black: { username: 'WhitePlayer', rating: 201, result: 'checkmated' },
      },
      base,
      { ...base, url: 'https://www.chess.com/game/live/3', rules: 'chess960' },
    ],
  },
  // Only a variant, so the app should carry on to October by itself.
  [`${API}/2026/11`]: {
    games: [{ ...base, url: 'https://www.chess.com/game/live/4', rules: 'bughouse' }],
  },
  [`${API}/2026/10`]: {
    games: [
      {
        ...base,
        url: 'https://www.chess.com/game/daily/5',
        end_time: base.end_time - 6_000_000,
        time_control: '1/259200',
        white: { username: 'WhitePlayer', rating: 190, result: 'stalemate' },
        black: { username: 'OldFriend', rating: 188, result: 'stalemate' },
      },
    ],
  },
}
