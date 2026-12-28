import { Chess } from 'chess.js'
import { Engine, type Transport } from '../src/engine/engine'
import { toUci } from '../src/engine/uci'

/**
 * A fast stand-in for Stockfish. It answers with the first legal move and a
 * score of +0.2, and records what it was asked. For tests of the app around
 * the engine, never of chess. `answers` sets the score and move for a position.
 */
export function startScriptedEngine(answers: Record<string, { cp: number; move: string }> = {}) {
  const sent: string[] = []
  let fen = ''
  let line: (text: string) => void = () => {}
  let error: () => void = () => {}
  const transport: Transport = {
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
    onError: (next) => void (error = next),
    close() {},
  }
  return { sent, engine: new Engine(transport), crash: () => error() }
}
