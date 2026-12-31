# Chess Explainer

**Try it: https://chess-explainer.ethanemm.workers.dev**

Explains chess game reviews to beginners. It answers the question you actually have: *"but what if they just take it?"*

1. Find a game by chess.com username, or paste a PGN.
2. Stockfish checks every move, in your browser, and picks out the key moments: misses, mistakes and good sacrifices.
3. Open one and ask "What if they...?" to see the natural reply play out on the board, one plain sentence per move.

It also explains 24 openings: the goal, the main lines, the moves people play when they go off script, and the common traps. In
practice mode you play one from memory, and the app shows you why when a move goes wrong. The other side plays what players at
the level you choose really play, and at any point you can ask "What if they play something else?" and make that move yourself.

It can also group your recent chess.com games by opening, show where each one left the usual moves, and let you practice the
positions where you went wrong.

Every score, and every line that shows a mistake being punished, comes from Stockfish. The known moves of the openings come
from real games. No account and no server needed.

## Run it on your computer

You need [Node.js](https://nodejs.org) 22.12 or newer.

```bash
npm install
```

```bash
npm run dev
```

Then open the address it prints, usually http://localhost:5173.

The first install is large because the Stockfish package includes every version of the engine. The app uses only the small one.

## Credits

Lines and evaluations come from [Stockfish.js](https://github.com/nmrugg/stockfish.js), which is licensed under GPL-3.0.

Opening names and statistics come from the [Lichess open database](https://database.lichess.org), which is free to reuse (CC0).
