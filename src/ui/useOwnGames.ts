import { useEffect, useMemo, useRef, useState } from 'react'
import { LookupError, PlayerGames } from '../chesscom/client'
import { EngineError, type Engine } from '../engine/engine'
import { loadBook } from '../openings/book'
import {
  byOpening,
  fillSupply,
  hasOlder,
  readGame,
  searchGame,
  startSupply,
  type Find,
  type OwnGame,
  type Supply,
} from '../practice/ownGames'
import { letPageDraw } from '../review/analyze'
import { rememberUsername } from './username'

export const AMOUNTS = [30, 50, 100] as const
/** Games searched side by side, so every copy of Stockfish has work and results keep coming. */
const AT_ONCE = 2

interface Options {
  username: string
  engine: Engine | null
  /** Pauses while this is off. */
  active: boolean
  /** The opening on screen. Its games go first. */
  slug: string | null
}

export type OwnGames = ReturnType<typeof useOwnGames>

/** Names the openings of someone's recent games, then looks in them for positions to practice. */
export function useOwnGames({ username, engine, active, slug }: Options) {
  const [wanted, setWanted] = useState<number>(AMOUNTS[0])
  /** Null for a game that can't be read. */
  const [read, setRead] = useState<ReadonlyMap<string, OwnGame | null>>(new Map())
  /** What was found in each game that has been checked. */
  const [found, setFound] = useState<ReadonlyMap<string, readonly Find[]>>(new Map())
  const [supply, setSupply] = useState<Supply | null>(null)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [tries, setTries] = useState(0)
  const kept = useRef({ supply: null as Supply | null, read, checked: new Set<string>() }).current

  useEffect(() => {
    if (!active || !engine) return
    const controller = new AbortController()
    const { signal } = controller

    async function run(engine: Engine) {
      setBusy(true)
      setError(null)
      if (!kept.supply) {
        const player = await PlayerGames.find(username, signal)
        signal.throwIfAborted()
        rememberUsername(username)
        kept.supply = startSupply(player)
      }
      let problem: unknown = null
      try {
        await fillSupply(kept.supply, wanted, signal)
      } catch (caught) {
        problem = caught // Go on with the games that did arrive.
      }
      signal.throwIfAborted()
      const games = kept.supply.games.slice(0, wanted)

      const book = await loadBook()
      const names = new Map(kept.read)
      for (const game of games) {
        if (names.has(game.id)) continue
        await letPageDraw()
        names.set(game.id, readGame(game, book))
      }
      signal.throwIfAborted()
      kept.read = names
      setRead(names)
      setSupply({ ...kept.supply })
      if (problem) throw problem

      const todo = games.flatMap(({ id }) => {
        const own = names.get(id)
        return own && !kept.checked.has(id) ? own : []
      })
      const take = () => {
        const place = todo.findIndex(({ family }) => family.slug === slug)
        return todo.splice(Math.max(place, 0), 1)[0]
      }
      const work = async () => {
        for (let own = take(); own; own = take()) {
          const { id } = own.summary
          const finds = await searchGame(engine, own, signal)
          signal.throwIfAborted()
          kept.checked.add(id)
          setFound((now) => new Map(now).set(id, finds))
        }
      }
      await Promise.all(Array.from({ length: AT_ONCE }, work))
      setBusy(false)
    }

    run(engine).catch((problem: unknown) => {
      if (signal.aborted) return
      controller.abort()
      setBusy(false)
      if (problem instanceof LookupError || problem instanceof EngineError) {
        setError(problem.message)
      } else {
        // Such as the book, when the site was just updated.
        setError("Something couldn't be loaded. Check your internet connection and try again.")
      }
    })
    return () => controller.abort()
    // Another opening on screen starts this again, so Stockfish turns to it at once. Its
    // finished answers are remembered.
  }, [username, engine, active, wanted, tries, slug, kept])

  const games = useMemo(
    () => (supply?.games ?? []).slice(0, wanted).flatMap(({ id }) => read.get(id) ?? []),
    [supply, wanted, read],
  )
  const groups = useMemo(() => byOpening(games), [games])
  return {
    username,
    games,
    groups,
    /** By game. Missing for one that Stockfish hasn't finished. */
    found,
    checked: games.filter(({ summary }) => found.has(summary.id)).length,
    bullet: supply?.bullet ?? 0,
    /** There may be more games, further back than one search goes. */
    older: supply !== null && supply.games.length < wanted && hasOlder(supply),
    /** Still getting the games. */
    loading: busy && supply === null,
    busy,
    error,
    wanted,
    setWanted,
    tryAgain: () => setTries(tries + 1),
  }
}
