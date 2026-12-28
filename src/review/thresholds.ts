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

/** The better line must win this many more points to count as missed material. */
export const MISSED_POINTS = 2
