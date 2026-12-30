/** Every number that decides what the app flags. Chances are 0 to 100. */

/** Work per position when first going through the game. */
export const QUICK_NODES = 100_000
/** Used to confirm a key moment. */
export const CONFIRM_NODES = 300_000
/** Used for the lines people step through. */
export const LINE_NODES = 500_000

/** Losing this much chance in one move is a miss or a mistake. */
export const BIG_DROP = 15
/** The quick pass is rougher, so it looks into anything close to that. */
export const POSSIBLE_DROP = 10
/** A miss gives back at least this share of what the opponent had just handed over... */
export const MISS_SHARE = 0.5
/** ...and still leaves the mover at least this much chance. Any lower is a mistake. */
export const MISS_FLOOR = 40

/** A sacrifice gives up at least this many points of material... */
export const SACRIFICE_POINTS = 2
/** ...costs at most this much chance compared with Stockfish's choice... */
export const SACRIFICE_TOLERANCE = 5
/** ...and leaves the mover at least this much chance. */
export const SACRIFICE_FLOOR = 45

/** Your own move is as good as Stockfish's when it costs at most this much chance. */
export const GOOD_TRY = 5

/** The better line must win this many more points to count as missed material. */
export const MISSED_POINTS = 2

/** A line shows at least a reply and the answer to it, and never more half-moves than this. */
export const MIN_LINE = 2
export const MAX_LINE = 16
/** The most half-moves to show when neither side comes out clearly better. */
export const MAX_LEVEL_LINE = 6
/** The far end of an engine line is unreliable, so search again after this many half-moves. */
export const TRUSTED_MOVES = 6

/** Being this many points up counts as having won material. */
export const WON_POINTS = 2
/** Chance at which the app says "winning" and "clearly better" (about +3.0 and +1.7). */
export const WINNING = 75
export const CLEARLY_BETTER = 65
/** Within this much of 50 the game is called level (about one pawn either way). */
export const LEVEL = 10
/** A reply this much worse than the best one is a poor choice even if the game goes on. */
export const POOR_REPLY = 10

/** A position from someone's own games needs a move that leaves at least this chance. */
export const OWN_FLOOR = 40
