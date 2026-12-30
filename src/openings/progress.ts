/**
 * Which lines were played without a mistake or a hint. Kept on this device
 * only. Without storage, every visit simply starts fresh.
 */
const KEY = 'chess-explainer.practiced'

interface Saved {
  done: string[]
  /** How many lines there were to practice, so the list of openings needn't load them. */
  of: number
}

export function progressOf(slug: string): { done: number; of: number } | null {
  const saved = read()[slug]
  return saved && saved.done.length > 0 ? { done: saved.done.length, of: saved.of } : null
}

/** The practiced lines among these. Lines that no longer exist are forgotten. */
export function practicedAmong(slug: string, lines: readonly string[]): ReadonlySet<string> {
  const saved = read()[slug]
  if (!saved) return new Set()
  const done = saved.done.filter((line) => lines.includes(line))
  if (done.length !== saved.done.length || saved.of !== lines.length) write(slug, done, lines)
  return new Set(done)
}

export function markPracticed(slug: string, line: string, lines: readonly string[]) {
  write(slug, [...new Set(practicedAmong(slug, lines)).add(line)], lines)
}

function write(slug: string, done: string[], lines: readonly string[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...read(), [slug]: { done, of: lines.length } }))
  } catch {
    // Storage can be switched off or full. Practicing works without it.
  }
}

function read(): Record<string, Saved> {
  try {
    const found: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    return Object.fromEntries(Object.entries(found ?? {}).filter(([, saved]) => isSaved(saved)))
  } catch {
    return {}
  }
}

const OWN = 'chess-explainer.practiced-positions'
/** The oldest ticks go first. */
const MOST_KEPT = 1000

/** Practiced positions from the visitor's own games. No names or games, only positions. */
export function practicedPositions(): ReadonlySet<string> {
  try {
    const found: unknown = JSON.parse(localStorage.getItem(OWN) ?? '[]')
    return new Set(Array.isArray(found) ? found.filter((id) => typeof id === 'string') : [])
  } catch {
    return new Set()
  }
}

export function markPosition(id: string) {
  try {
    const ids = [...new Set(practicedPositions()).add(id)].slice(-MOST_KEPT)
    localStorage.setItem(OWN, JSON.stringify(ids))
  } catch {
    // Practicing works without it.
  }
}

const isSaved = (value: unknown): value is Saved => {
  const { done, of } = (value ?? {}) as Partial<Saved>
  return (
    Array.isArray(done) && done.every((line) => typeof line === 'string') && Number.isInteger(of)
  )
}
