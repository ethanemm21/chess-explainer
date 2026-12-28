import { useState } from 'react'
import { loadGame, type Game } from '../chess/game'
import type { Engine } from '../engine/engine'
import { startBrowserEngine } from '../engine/worker'
import { GamePicker } from './GamePicker'
import { Review } from './Review'

interface Props {
  /** Tests pass a stand-in here. */
  startEngine?: () => Engine
}

export function App({ startEngine = startBrowserEngine }: Props) {
  const [review, setReview] = useState<{ game: Game; side: 'w' | 'b' } | null>(null)
  // Started with the first game, then kept, so its answers are remembered.
  const [engine, setEngine] = useState<Engine | null>(null)

  /** Throws PgnError when the text isn't a usable game. */
  function open(pgn: string, side: 'w' | 'b' = 'w') {
    setReview({ game: loadGame(pgn), side })
    if (!engine) setEngine(startEngine())
  }

  return (
    <>
      <header className="site-header">
        <h1>
          <span aria-hidden="true">♞</span> Chess Explainer
        </h1>
        {review && (
          <button type="button" onClick={() => setReview(null)}>
            Pick a game
          </button>
        )}
      </header>
      <main>
        {/* Kept mounted so the game list is still there when you come back. */}
        <div hidden={review !== null}>
          <GamePicker onOpen={open} />
        </div>
        {review && engine && <Review game={review.game} side={review.side} engine={engine} />}
      </main>
      <footer className="site-footer">
        Uses <a href="https://github.com/nmrugg/stockfish.js">Stockfish.js</a>, licensed under{' '}
        <a href="./engine/STOCKFISH-LICENSE.txt">GPL-3.0</a>. Not affiliated with chess.com.
      </footer>
    </>
  )
}
