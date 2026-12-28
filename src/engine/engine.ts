import { parseInfo, type EngineLine } from './uci'

/** Anything that speaks UCI: a web worker in the browser, a module in the tests. */
export interface Transport {
  send(command: string): void
  onLine(listener: (line: string) => void): void
  onError(listener: () => void): void
  close(): void
}

export class EngineError extends Error {
  override name = 'EngineError'
}

export interface SearchOptions {
  /** How much work to do. A fixed amount (not time) gives the same answer on any device. */
  nodes: number
  /** Only consider these moves, written like "e8d7". */
  only?: readonly string[]
  /** Jump ahead of waiting background searches. */
  urgent?: boolean
  signal?: AbortSignal
}

interface Job {
  key: string
  fen: string
  options: SearchOptions
  resolve: (line: EngineLine) => void
  reject: (reason: unknown) => void
}

/** Runs one search at a time and remembers the answers. */
export class Engine {
  private readonly done = new Map<string, EngineLine>()
  private queue: Job[] = []
  private busy = false
  private failure: EngineError | null = null
  private listener: ((line: string) => void) | null = null
  private failWait: ((error: EngineError) => void) | null = null
  private started: Promise<unknown> | null = null

  constructor(private readonly transport: Transport) {
    transport.onLine((line) => this.listener?.(line))
    transport.onError(() =>
      this.fail(new EngineError("The chess engine couldn't start. Reload the page to try again.")),
    )
  }

  /** The position must have at least one legal move. */
  search(fen: string, options: SearchOptions): Promise<EngineLine> {
    const only = options.only && [...options.only].sort()
    const key = [fen, options.nodes, ...(only ?? [])].join('|')
    return new Promise((resolve, reject) => {
      if (this.failure) return reject(this.failure)
      const job: Job = { key, fen, options: { ...options, only }, resolve, reject }
      if (options.urgent) {
        const firstWaiting = this.queue.findIndex((other) => !other.options.urgent)
        this.queue.splice(firstWaiting === -1 ? this.queue.length : firstWaiting, 0, job)
      } else {
        this.queue.push(job)
      }
      void this.work()
    })
  }

  close() {
    this.fail(new EngineError('The chess engine was closed.'))
    this.transport.close()
  }

  private fail(error: EngineError) {
    this.failure ??= error
    this.failWait?.(this.failure)
    for (const job of this.queue.splice(0)) job.reject(this.failure)
  }

  private async work() {
    if (this.busy) return
    this.busy = true
    for (let job = this.queue.shift(); job; job = this.queue.shift()) {
      const { signal } = job.options
      try {
        signal?.throwIfAborted()
        const line = this.done.get(job.key) ?? (await this.run(job))
        this.done.set(job.key, line)
        job.resolve(line)
      } catch (error) {
        job.reject(error)
      }
    }
    this.busy = false
  }

  private async run({ fen, options: { nodes, only, signal } }: Job): Promise<EngineLine> {
    this.started ??= this.ask('uci', (line) => line === 'uciok')
    await this.started
    // Forget the last search, so an answer never depends on what came before it.
    this.transport.send('ucinewgame')
    await this.ask('isready', (line) => line === 'readyok')
    signal?.throwIfAborted()

    let latest: EngineLine | null = null
    const stop = () => this.transport.send('stop')
    signal?.addEventListener('abort', stop)
    try {
      this.transport.send(`position fen ${fen}`)
      await this.ask(`go nodes ${nodes}${only ? ` searchmoves ${only.join(' ')}` : ''}`, (line) => {
        if (line.startsWith('bestmove')) return true
        latest = parseInfo(line, fen) ?? latest
        return false
      })
    } finally {
      signal?.removeEventListener('abort', stop)
    }
    signal?.throwIfAborted() // A stopped search is unfinished, so don't use it.
    if (!latest) throw new EngineError('The chess engine gave no answer for this position.')
    return latest
  }

  /** Sends a command, then waits for the reply that satisfies `isLast`. */
  private ask(command: string, isLast: (line: string) => boolean): Promise<void> {
    return new Promise((resolve, reject) => {
      if (this.failure) return reject(this.failure)
      this.failWait = reject
      this.listener = (line) => {
        if (!isLast(line)) return
        this.listener = null
        this.failWait = null
        resolve()
      }
      this.transport.send(command)
    })
  }
}
