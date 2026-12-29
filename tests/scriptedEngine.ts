import { Chess } from 'chess.js'
import { Engine, type Transport } from '../src/engine/engine'
import type { SearchStore } from '../src/engine/store'
import { toUci } from '../src/engine/uci'

interface Script {
  /** The score and move for a position. */
  answers?: Record<string, { cp: number; move: string }>
  copies?: number
  store?: SearchStore
}

/**
 * A fast stand-in for Stockfish. It answers with the first legal move and a
 * score of +0.2, and records what it was asked. For tests of the app around
 * the engine, never of chess.
 */
export function startScriptedEngine({ answers = {}, copies = 1, store }: Script = {}) {
  const sent: string[] = []
  const crashes: (() => void)[] = []

  function start(_: unknown, copy: number): Transport {
    let fen = ''
    let line: (text: string) => void = () => {}
    return {
      send(command) {
        sent.push(command)
        queueMicrotask(() => {
          if (command === 'uci') line('uciok')
          if (command === 'isready') line('readyok')
          if (command.startsWith('position fen ')) fen = command.slice('position fen '.length)
          if (command.startsWith('go')) {
            const only = /searchmoves (\S+)/.exec(command)?.[1]
            const answer = answers[fen]
            const move = only ?? answer?.move ?? toUci(new Chess(fen).moves({ verbose: true })[0]!)
            line(`info depth 9 score cp ${answer?.cp ?? 20} nodes 500 pv ${move}`)
            line(`bestmove ${move}`)
          }
        })
      },
      onLine: (next) => void (line = next),
      onError: (next) => void (crashes[copy] = next),
      close: () => void (line = () => {}),
    }
  }

  const engine = new Engine(Array.from({ length: copies }, start), store)
  return { sent, engine, crash: (copy = 0) => crashes[copy]!() }
}
