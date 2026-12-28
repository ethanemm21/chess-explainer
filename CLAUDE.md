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

- `src/chess/`: PGN loading, material and exchanges
- `src/chesscom/`: chess.com API client and game list
- `src/engine/`: UCI parser, worker client, search queue, scores
- `src/review/`: thresholds, key moments, natural replies, lines, sentences
- `src/ui/`: React components
- `tests/fixtures/`: real PGNs. The chess.com response there is hand-written, not recorded.

Only `src/ui/` may import React, so everything else can be tested in Node. Tests that use the real Stockfish need one file
each, because this build starts only once per process.

## Version 1

- [x] 1. Project setup
- [x] 2. Paste a PGN and step through it
- [x] 3. Find games by chess.com username
- [x] 4. Engine worker, evaluation bar, whole-game analysis
- [x] 5. Key moments
- [ ] 6. "What if they...?" lines with arrows, a material count and one sentence per move
- [ ] 7. Tune on the real games, polish the phone layout

### Key moments

Each one has an *idea move*, the strong move the beginner needs to understand. All thresholds are in
`src/review/thresholds.ts`. "Chances" are winning chances from 0 to 100, not pawns.

| Kind | Flagged when | Shown first |
|---|---|---|
| Miss | The opponent just slipped by 15+, and the move gives back at least half of that without falling clearly behind | The better move, and why it works |
| Mistake | The mover's chances drop 15+ in any other case | How the opponent punishes it |
| Good sacrifice | Offers 2+ points of material (a knight for a pawn), within 5 of Stockfish's choice, mover isn't losing | The move played |

A miss is about chances, not material. The model case is 11. g3 in `example-game.pgn`: 11. dxc5 only wins a pawn that
Black can take back, but it leads to 11...Nxc5 12. Qb5+ Qxb5 13. Bxb5+ Ke7 14. Bd6+ and White wins a knight.

### "What if" lines

From the position after the idea move, take the natural replies: capture the piece, or defend/move what is attacked, or
answer the check. Score them with `go searchmoves`. If several moves defend, use the one Stockfish rates highest. Follow
Stockfish's line until the trades finish (no check, no capture just played or coming next), at most 12 half-moves.

### Engine settings

Fixed node counts and a reset between searches, so the same PGN always gives the same review.

## Later versions

Hosting (GitHub Pages or Cloudflare Pages) and automatic deployment, AI wording, screenshots, Lichess lookup.
