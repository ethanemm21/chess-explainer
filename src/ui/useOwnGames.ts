import { useEffect, useMemo, useRef, useState } from 'react'
import { LookupError, PlayerGames } from '../chesscom/client'
import { EngineError, type Engine } from '../engine/engine'
import {
  fillSupply,
  groupFinds,
  hasOlder,
  searchGame,
  startSupply,
  type Find,
  type Supply,
} from '../practice/ownGames'

/** Games looked at first, and again for each "Look at older games". */
const BATCH = 30
/** Games searched side by side, so every copy of Stockfish has work and results keep coming. */
const AT_ONCE = 2

/** Looks for positions to practice in someone's recent games. Pauses while `active` is off. */
export function useOwnGames(username: string, engine: Engine | null, active: boolean) {
  const [wanted, setWanted] = useState(BATCH)
  const [finds, setFinds] = useState<ReadonlyMap<string, readonly Find[]>>(new Map())
  const [games, setGames] = useState(0)
  const [bullet, setBullet] = useState(0)
  const [older, setOlder] = useState(false)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [tries, setTries] = useState(0)
  const supply = useRef<Supply | null>(null)
  const checked = useRef(new Set<string>())

  useEffect(() => {
    if (!active || !engine) return
    const controller = new AbortController()
    const { signal } = controller

    async function run(engine: Engine) {
      setBusy(true)
      setError(null)
      if (!supply.current) {
        const player = await PlayerGames.find(username, signal)
        signal.throwIfAborted()
        supply.current = startSupply(player)
      }
      const found = supply.current
      try {
        await fillSupply(found, wanted, signal)
      } finally {
        if (!signal.aborted) {
          setGames(found.games.length)
          setBullet(found.bullet)
          setOlder(hasOlder(found))
        }
      }
      const todo = found.games.filter(({ id }) => !checked.current.has(id))
      const work = async () => {
        for (let game = todo.shift(); game; game = todo.shift()) {
          const { id } = game
          const inGame = await searchGame(engine, game, signal)
          signal.throwIfAborted()
          checked.current.add(id)
          setFinds((now) => new Map(now).set(id, inGame))
        }
      }
      await Promise.all(Array.from({ length: AT_ONCE }, work))
      setBusy(false)
    }

    run(engine).catch((problem: unknown) => {
      if (signal.aborted) return
      controller.abort()
      if (!(problem instanceof LookupError || problem instanceof EngineError)) throw problem
      setBusy(false)
      setError(problem.message)
    })
    return () => controller.abort()
  }, [username, engine, active, wanted, tries])

  const spots = useMemo(() => groupFinds([...finds.values()].flat()), [finds])
  return {
    spots,
    /** How many games have been looked at, and how many there are to look at. */
    checked: finds.size,
    games,
    bullet,
    busy,
    error,
    older,
    lookFurther: () => setWanted(Math.max(games, wanted) + BATCH),
    tryAgain: () => setTries(tries + 1),
  }
}
