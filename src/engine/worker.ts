import { Engine, type Transport } from './engine'
import { openBrowserStore } from './store'

/** Leaves a core free for the page. Phones get fewer, to spare battery and memory. */
export function copiesFor(cores: number, isTouch: boolean): number {
  return Math.max(1, Math.min(cores - 1, isTouch ? 2 : 4))
}

/** Stockfish in web workers. `npm run engine` puts the file in public/engine. */
export function startBrowserEngine(): Engine {
  const isTouch = window.matchMedia('(pointer: coarse)').matches
  const copies = copiesFor(navigator.hardwareConcurrency || 2, isTouch)
  return new Engine(Array.from({ length: copies }, startWorker), openBrowserStore())
}

function startWorker(): Transport {
  const worker = new Worker(`${import.meta.env.BASE_URL}engine/stockfish-19-lite-single.js`)
  return {
    send: (command) => worker.postMessage(command),
    onLine: (listener) => {
      worker.addEventListener('message', (event) => {
        for (const line of String(event.data).split('\n')) listener(line.trim())
      })
    },
    onError: (listener) => worker.addEventListener('error', listener),
    close: () => worker.terminate(),
  }
}
