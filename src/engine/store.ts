/**
 * Keeps what Stockfish said between visits, on this device only. It holds
 * Stockfish's own text, which must go back through `parseInfo` to be used.
 * Never throws: without storage, everything is simply searched again.
 */
export interface SearchStore {
  get(key: string): Promise<string | null>
  put(key: string, text: string): void
}

export const NOTHING_SAVED: SearchStore = { get: async () => null, put() {} }

/** Part of every key, so a new Stockfish never reuses an old one's answers. */
export const ENGINE_VERSION = '19.0.2-lite-single'

/** Roughly a hundred games. */
const MOST_KEPT = 30_000
/** Don't keep anyone waiting for storage that doesn't answer. */
const PATIENCE = 1000

const SEARCHES = 'searches'
const BY_AGE = 'savedAt'

interface Saved {
  key: string
  text: string
  savedAt: number
}

export function openBrowserStore(): SearchStore {
  const opening = open().catch(() => null)
  void opening.then((db) => db && removeOldest(db))
  const fullKey = (key: string) => `${ENGINE_VERSION}|${key}`
  return {
    async get(key) {
      const db = await opening
      if (!db) return null
      try {
        const request = db.transaction(SEARCHES).objectStore(SEARCHES).get(fullKey(key))
        const found = (await finished(request)) as Saved | undefined
        return typeof found?.text === 'string' ? found.text : null
      } catch {
        return null
      }
    },
    put(key, text) {
      void opening.then((db) => {
        try {
          const saved: Saved = { key: fullKey(key), text, savedAt: Date.now() }
          db?.transaction(SEARCHES, 'readwrite').objectStore(SEARCHES).put(saved)
        } catch {
          // Storage was cleared or closed while the page was open.
        }
      })
    },
  }
}

async function open(): Promise<IDBDatabase> {
  const request = indexedDB.open('chess-explainer', 1)
  request.onupgradeneeded = () => {
    const searches = request.result.createObjectStore(SEARCHES, { keyPath: 'key' })
    searches.createIndex(BY_AGE, BY_AGE)
  }
  return finished(request)
}

function removeOldest(db: IDBDatabase) {
  try {
    const searches = db.transaction(SEARCHES, 'readwrite').objectStore(SEARCHES)
    const count = searches.count()
    count.onsuccess = () => {
      let extra = count.result - MOST_KEPT
      if (extra <= 0) return
      const oldest = searches.index(BY_AGE).openCursor()
      oldest.onsuccess = () => {
        if (!oldest.result || extra-- <= 0) return
        oldest.result.delete()
        oldest.result.continue()
      }
    }
  } catch {
    // It will be tidied next time.
  }
}

function finished<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Storage is not answering.')), PATIENCE)
    const settle = (action: () => void) => () => {
      clearTimeout(timer)
      action()
    }
    request.onsuccess = settle(() => resolve(request.result))
    request.onerror = settle(() => reject(request.error))
  })
}
