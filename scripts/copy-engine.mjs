// Copies the one Stockfish build we use (and its licence) out of node_modules
// so the browser can load it. The .js file expects the .wasm file next to it.
import { copyFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const from = join(root, 'node_modules', 'stockfish')
const to = join(root, 'public', 'engine')

mkdirSync(to, { recursive: true })
copyFileSync(join(from, 'bin/stockfish-19-lite-single.js'), join(to, 'stockfish-19-lite-single.js'))
copyFileSync(join(from, 'bin/stockfish-19-lite-single.wasm'), join(to, 'stockfish-19-lite-single.wasm'))
copyFileSync(join(from, 'Copying.txt'), join(to, 'STOCKFISH-LICENSE.txt'))
