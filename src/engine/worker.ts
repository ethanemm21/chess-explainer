import { Engine, type Transport } from './engine'

/** Stockfish in a web worker. `npm run engine` puts the file in public/engine. */
export function startBrowserEngine(): Engine {
  const worker = new Worker(`${import.meta.env.BASE_URL}engine/stockfish-19-lite-single.js`)
  const transport: Transport = {
    send: (command) => worker.postMessage(command),
    onLine: (listener) => {
      worker.addEventListener('message', (event) => {
        for (const line of String(event.data).split('\n')) listener(line.trim())
      })
    },
    onError: (listener) => worker.addEventListener('error', listener),
    close: () => worker.terminate(),
  }
  return new Engine(transport)
}
