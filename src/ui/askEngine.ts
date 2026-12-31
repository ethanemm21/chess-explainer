import { EngineError } from '../engine/engine'

/** Starts work for Stockfish, and returns how to stop it. For use in an effect. */
export function askEngine(
  work: (signal: AbortSignal) => Promise<void>,
  onProblem: (message: string) => void,
): () => void {
  const controller = new AbortController()
  work(controller.signal).catch((problem: unknown) => {
    if (controller.signal.aborted) return
    if (!(problem instanceof EngineError)) throw problem
    onProblem(problem.message)
  })
  return () => controller.abort()
}
