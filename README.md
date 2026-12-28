# Chess Explainer

Explains chess game reviews to beginners. No account and no server needed.

**Status:** in progress. You can find a chess.com game or paste a PGN, then step through it. Evaluations, key moments and
"what if they...?" lines come next.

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

Evaluations will come from [Stockfish.js](https://github.com/nmrugg/stockfish.js), which is licensed under GPL-3.0.
