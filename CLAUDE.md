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
   - Exception: the known moves of an opening come from Lichess's public games. Every score, and every line that shows a
     mistake being punished, still comes from Stockfish.
2. **No AI-written text yet.** Sentences are fixed templates filled with facts from the board. One plain-English sentence
   per move, no jargon, no guessed intentions.
   - Exception: the opening descriptions in `src/openings/catalog.ts`. They are fixed text that the owner reads and
     approves. Never change one, or add one, without asking.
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
- `src/review/`: thresholds, key moments, natural replies, lines, your own moves, sentences
- `src/openings/`: the openings, their descriptions and lines, the book, finding the opening of a game, and practice
- `src/practice/`: the openings of someone's own games, and the positions to practice in them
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
- [x] 6. "What if they...?" lines with arrows, a material count and one sentence per move
- [x] 7. Tune on the real games, polish the phone layout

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

After the idea move, `replies.ts` lists natural replies: take (or take back) with each piece, defend or move what is
attacked, answer the check. Stockfish's own best reply is always marked, and added if none of those cover it. Each is
scored with `go searchmoves`; if several moves fit, Stockfish picks. `line.ts` then follows Stockfish, at most 16
half-moves, and stops at one of these:

- checkmate
- material has been won and nothing big can be taken back
- a calm position, when no material win follows

`outcome.ts` describes the ending. A line can be winning without winning material, so that has its own card. It lists what
changed on the board as facts, never as Stockfish's reasons, because Stockfish gives none.

Inside a line, other natural replies are offered one level deep ("What if they trade queens?").

A line plays by itself and ends with "Why this doesn't work for Black". Beginners didn't realise they had to press Next, so
never hide the explanation behind a button. Moving by hand pauses it, and it doesn't start by itself for people who ask
their device for less motion. When a line wins without winning material, the ending points to another natural reply that
does lose something, worked out by Stockfish in the background (`src/ui/useBranches.ts`).

### Trying your own move

Any legal move can be made on the board, for either side: in the game, at a key moment, or inside a line. `tryMove.ts` asks
Stockfish about the positions before and after it, gives a verdict, then follows Stockfish's best play with the same
`playOut`. The verdict shows first because the line takes longer. This line does not play by itself: the board has to hold
still so the next move can be made by hand too. Its moves and ending are always in view, so nothing hides behind Play.

"Best move" marks Stockfish's choice for whatever is on the board, with the same node count as lines so the two agree. It is
off at first, so it doesn't give away the answer.

### Openings

`catalog.ts` lists the openings. `data/` has one file per opening, loaded only when it is opened. **Never edit those files by
hand.** They are made by two scripts:

```bash
# Counts moves in the first megabytes of a month of Lichess games (CC0). Behind a proxy, set NODE_USE_ENV_PROXY=1.
node scripts/count-openings.mjs 2026-11 2000 counts.json
# Picks lines and traps with Stockfish. The folder is a clone of github.com/lichess-org/chess-openings (CC0, names).
node scripts/pick-openings.mjs counts.json chess-openings
```

- Main lines: what players rated 2000+ on Lichess play most, at most 8, each in at least 3% of games. A line
  in which your own side plays a move that costs 10+ chances is left out.
- Less common lines: other moves for the side that plays the opening, from players under 1400. Stockfish must agree with them.
- Off script (`off`): moves of the other side that leave a main line, played by at least 5% at some level. At most 18, folded
  under the line they leave. Most are fine, so never call one a mistake unless Stockfish does. Their searches are in
  `data/off/`, loaded only when someone opens or practices them.
- Traps: moves that at least 5% of players under 1400 play in that position, that lose 15+ chances, and where Stockfish then
  wins material or gives checkmate. A few well-known traps are listed in the script, and must pass the same Stockfish check.
  "Traps you can set" are the other side's mistakes, "Watch out" your own.

**Levels** (`levels.ts`): moves are counted for four levels, by the average Lichess rating of both players. The visitor chooses
one, and it is kept in localStorage. It decides the percentages, their order, and what the other side plays in a mix. It never
changes an answer, because that comes from Stockfish. Always say these are Lichess ratings. Never convert a chess.com rating.

Percentages count only games that reached that position, and are left out below 150 games. The files also hold Stockfish's own text for every search a page
needs, so pages open at once. It goes through the UCI parser, and is ignored if `ENGINE_VERSION` differs. **After changing
Stockfish, a node count or how lines are followed, run the second script again.**

`identify.ts` finds a game's opening by position, so move order doesn't matter. The review only offers a quiet link to it.
The review stays open, hidden, behind the opening pages so that Back returns to the same move.

`useExplorer.ts` and `BoardColumn.tsx` run the board for both reviews and openings.

### Practice mode

You play an opening from memory and the app plays the other side. `practice.ts` holds the rules of a round, without React.
`usePractice.ts` runs it, and `PracticePage.tsx` shows it in place of the opening page, which stays open but hidden.

- Practiced are the main lines, traps where the *other* side makes the mistake, and off-script moves (at most 3 moves are
  asked in the last two). Less common lines are left out, because after the first move they are Stockfish's choice and not
  known opening moves.
- A mix starts after the opening's own moves. `steer` then picks every move of the other side as often as the chosen level
  plays it. It never tells beforehand that something unusual came. Where main lines split on your move, each of them is
  right. On the way to a trap, moves that no main line teaches are played for you.
- After an off-script move, any move as good as Stockfish's best is right, and Stockfish goes on from there.
- Any other move goes to Stockfish. As good as its best (`GOOD_TRY`) is not a mistake. Never show or name the right move,
  an evaluation or "Best move" during a round, except when a hint is asked for.
- A round without a mistake or a hint earns a tick. `progress.ts` keeps ticks in localStorage by the line's exact moves, so a
  line that changes loses its tick.

**"What if they play something else?"** (`WhatIf.tsx`, `deviation.ts`, `exercise.ts`) goes back one move of the other side, in
practice or in a line on an opening page. The visitor makes that move, any legal one, and then has to answer it. The question
comes after one search, and the rest is worked out while they think. Afterwards Stockfish's opinion of the move and up to 3
good answers are shown. It never costs or earns a tick, and always returns to the same place.

Spell it "practice" everywhere, also as a verb.

### Openings of your own games

`/{username}/openings` groups someone's last 30, 50 or 100 games by opening and side. An opening's page shows where each game
left the book, and the positions to practice. `src/practice/ownGames.ts` holds the logic, `useOwnGames.ts` runs the search.
`OwnGames.tsx` keeps all three pages on one search and stays open, hidden, behind a review so that Back returns to the same
exercise. The search pauses then, and turns first to the opening on screen.

- Looked at are the first 12 moves, without bullet. Kept are the player's own misses and mistakes, found with the same rules
  as key moments, at most 2 per game. There must be a move that keeps the player in the game (`OWN_FLOOR`).
- The same position is one exercise, whatever was played there. Repeated ones come first, then games that weren't won.
- The other side's move is shown first. Never say or hint before the answer that it was a mistake: the owner asked for that.
- Any move as good as Stockfish's best is right, and Stockfish goes on from there. At most 3 moves are asked. Afterwards up to
  3 good moves are listed, each one judged the same way.
- `MovePeek.tsx` shows the move of a line on a small board: beside the pointer with a mouse, under the line with its button on
  touch screens. It has the same facts as the question, and never the answer.
- Never say that a mistake lost the game, or how well someone scores in an opening. A few games don't show that.
- Ticks are kept in localStorage by position only, without names or games.

**The book** (`src/openings/book.json`, loaded only for these pages, never edited by hand) says what is usual, not what is good.
Leaving it is not a mistake. A position is in it when it has a name in Lichess's list, or when at least 5% of players rated 2000+
choose it in a position that is in the book itself. With fewer than 20 of their games the book has ended, and nobody left it.
`book.ts` goes by position, so move order doesn't matter. Make it again from the same counts as the opening files:

```bash
node scripts/make-book.mjs counts.json chess-openings
```

### Engine settings

Fixed node counts and a reset between searches, so the same PGN always gives the same review. 100k nodes for the first
pass, 300k to confirm moments, 500k for lines. Lines were compared at 300k, 500k and 800k: 300k gave weaker endings.

Several copies of Stockfish share one queue (`src/engine/engine.ts`): one fewer than the device has cores, at most 4, or 2
on touch devices. It doesn't matter which copy answers, because each search starts fresh. Ask for independent searches all
at once so every copy has work.

`src/engine/store.ts` keeps Stockfish's own text for each search in IndexedDB, on the device only. It always goes back
through the UCI parser. Moments and sentences are not saved, so changes to them reach games that were already reviewed.
`ENGINE_VERSION` must match the installed Stockfish; a test checks this.

Material counting and sentences run on the page itself. Avoid listing every legal move with chess.js there, because that is
slow enough to freeze the page.

Changing a node count or threshold can change the lines. Reread them for `example-game.pgn` and don't only fix the tests.

## The first page

It leads to the main features: key moments of your own games, what to do when opponents leave the usual moves, and the openings.
Pasting a PGN stays small, because few people use it. All of this makes way for the list once a username is searched.

## Addresses

`src/ui/routes.ts` maps each page to an address, without a routing library:

- `/`: the first page
- `/{username}/games`: that player's games
- `/{username}/games/{year}/{month}/{chess.com game id}`: one game. Not "5th most recent", because that changes with every
  new game. The month is there so a link needs only one request.
- `/{username}/openings`, `/{username}/openings/{name}` and `/{username}/openings/{name}/practice`: the openings of that player's
  games, one of them, and practicing it
- `/openings`, `/openings/{name}` and `/openings/{name}/practice`: the list, one opening, and playing it from memory.
  `/openings/games` and `/openings/openings` are still a player called "openings".
- `/pasted-game`: a pasted game, kept in that tab only. Never put the PGN in the address.

Opening a link shows its address to the host, so the username and game id reach Cloudflare. Nothing else may go in there.

## Hosting

Cloudflare builds and publishes every push to `main`, so run all tests before pushing there. It is set up in the owner's
Cloudflare dashboard as a Worker that only serves static files: build command `npm run build`, deploy command
`npx wrangler deploy`. `wrangler.jsonc` holds the settings. Without it, Cloudflare guesses them on every build.

Publishing removes the old files, so a page that was already open can ask for one that is gone. A small script in
`index.html` then reloads the page, at most once a minute and only when the site answers.

## Later versions

The levels in the openings of someone's own games, AI wording, screenshots, Lichess lookup, practicing how to avoid your own
common mistakes in an opening.
