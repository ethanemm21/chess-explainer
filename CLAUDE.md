# Chess Explainer

A web app that explains chess game reviews to beginners. It answers "but what if they just take it?" by playing the
natural reply on the board and showing how it gets punished.

React, TypeScript, Vite, chess.js, react-chessboard, and Stockfish.js (lite, single-threaded) in a web worker. No backend.

## Rules (do not break these)

1. **Every line and evaluation comes from Stockfish.** Never invent, guess or hard-code a move or a score.
   - Simple rules may choose *which legal reply to ask about* (taking the piece, defending the pawn). Stockfish must
     score that reply and supply every move after it.
   - Only the UCI parser may create an engine line. Every line is replayed through chess.js; an illegal one is dropped.
   - Say a reply is "punished" only when Stockfish confirms it. If the reply is fine, say that.
   - Checkmate and stalemate come from the rules of chess.
2. **No AI-written text yet.** Sentences are fixed templates filled with facts from the board. One plain-English sentence
   per move, no jargon, no guessed intentions.
3. **No backend.** The browser may call chess.com's public API directly. Nothing else leaves the user's device.
4. **The repo is public.** Remove usernames and game links from any PGN added as a test. Don't change its moves.

## Commands

```bash
npm install
npm run dev        # run locally
npm test           # all tests
npm run typecheck
npm run build      # static files in dist/
```

`npm run engine` copies Stockfish into `public/engine/` (not in git). `dev` and `build` run it for you.

## Layout

- `src/chess/`: PGN loading, and later material, exchanges and move facts
- `src/chesscom/`: chess.com API client and game list
- `src/engine/` (next): UCI parser, worker client, search queue, scores
- `src/review/` (next): thresholds, key moments, natural replies, lines, sentences
- `src/ui/`: React components
- `tests/fixtures/`: real PGNs. The chess.com response there is hand-written, not recorded.

Only `src/ui/` may import React, so everything else can be tested in Node.

## Version 1

- [x] 1. Project setup
- [x] 2. Paste a PGN and step through it
- [x] 3. Find games by chess.com username (live games request still to be confirmed from a home connection)
- [ ] 4. Engine worker, evaluation bar, whole-game analysis
- [ ] 5. Key moments
- [ ] 6. "What if they...?" lines with arrows, a material count and one sentence per move
- [ ] 7. Tune on the real games, polish the phone layout

### Key moments

Each one has an *idea move*, the strong move the beginner needs to understand.

| Key moment | Flagged when | Idea move |
|---|---|---|
| Big swing | Mover's winning chances drop 15+ points | Opponent's best reply |
| Good sacrifice | Gives up 2+ points of material, is within 5 points of Stockfish's choice, mover isn't losing after | The move played |
| Missed material | Stockfish's best line wins 2+ more points of material than the move played | The missed best move |

### "What if" lines

From the position after the idea move, take the natural replies: capture the piece, or defend/move what is attacked, or
answer the check. Score them with `go searchmoves`. If several moves defend, use the one Stockfish rates highest. Follow
Stockfish's line until the trades finish (no check, no capture just played or coming next), at most 12 half-moves.

### Engine settings

Fixed node counts and a reset between searches, so the same PGN always gives the same review.

## Later versions

Hosting (GitHub Pages or Cloudflare Pages) and automatic deployment, AI wording, screenshots, Lichess lookup.
