import { createRequire } from 'node:module'
import { Engine } from '../src/engine/engine'

const load = createRequire(import.meta.url)('stockfish') as (
  build: string,
  onLine: (line: string) => void,
) => { processCommand(command: string): void; terminate?(): void }

/** The same Stockfish build the browser uses, running inside Node. */
export function startNodeEngine(): Engine {
  let listener: (line: string) => void = () => {}
  const stockfish = load('lite-single', (text) => {
    for (const line of String(text).split('\n')) listener(line.trim())
  })
  return new Engine([
    {
      // Sent on the next tick because this build answers before `send` returns.
      send: (command) => void setImmediate(() => stockfish.processCommand(command)),
      onLine: (next) => void (listener = next),
      onError: () => {},
      close: () => {},
    },
  ])
}
