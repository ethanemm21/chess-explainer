import { NOTHING_SAVED, type SearchStore } from './store'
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

export type Priority = 'now' | 'soon' | 'background'
const URGENCY: Record<Priority, number> = { now: 2, soon: 1, background: 0 }

export interface SearchOptions {
  /** How much work to do. A fixed amount (not time) gives the same answer on any device. */
  nodes: number
  /** Only consider these moves, written like "e8d7". */
  only?: readonly string[]
  /** "now" is for what someone is waiting for, "soon" for what they may ask for next. */
  priority?: Priority
  signal?: AbortSignal
}

/** Two searches with the same key have the same answer. */
export const searchKey = (fen: string, { nodes, only }: SearchOptions) =>
  [fen, nodes, ...(only ? [...only].sort() : [])].join('|')

interface Job {
  key: string
  fen: string
  options: SearchOptions
  resolve: (line: EngineLine) => void
  reject: (reason: unknown) => void
}

/**
 * Answers searches with one or more copies of Stockfish, each doing one at a
 * time, and remembers the answers. Every search starts fresh, so it doesn't
 * matter which copy does it.
 */
export class Engine {
  private readonly done = new Map<string, EngineLine>()
  private readonly given = new Map<string, string>()
  private readonly running = new Set<string>()
  private readonly idle: Copy[]
  private working = 0
  private queue: Job[] = []
  private failure: EngineError | null = null

  constructor(
    transports: readonly Transport[],
    private readonly saved: SearchStore = NOTHING_SAVED,
  ) {
    this.idle = transports.map((transport) => new Copy(transport, () => this.onCrash()))
  }

  /** Takes in what the same Stockfish said earlier, by `searchKey`. It is checked like any answer. */
  learn(answers: Readonly<Record<string, string>>) {
    for (const [key, text] of Object.entries(answers)) this.given.set(key, text)
  }

  /** The position must have at least one legal move. */
  search(fen: string, options: SearchOptions): Promise<EngineLine> {
    const only = options.only && [...options.only].sort()
    const key = searchKey(fen, options)
    return new Promise((resolve, reject) => {
      if (this.failure) return reject(this.failure)
      const job: Job = { key, fen, options: { ...options, only }, resolve, reject }
      const place = this.queue.findIndex((other) => urgency(other) < urgency(job))
      this.queue.splice(place === -1 ? this.queue.length : place, 0, job)
      this.work()
    })
  }

  close() {
    this.fail(new EngineError('The chess engine was closed.'))
    for (const copy of this.idle.splice(0)) copy.close()
  }

  private onCrash() {
    const left = this.idle.filter((copy) => !copy.crashed)
    this.idle.splice(0, this.idle.length, ...left)
    // Copies that are busy notice by themselves, in `run`.
    if (left.length + this.working === 0) this.failToStart()
  }

  private failToStart() {
    this.fail(new EngineError("The chess engine couldn't start. Reload the page to try again."))
  }

  private fail(error: EngineError) {
    this.failure ??= error
    for (const job of this.queue.splice(0)) job.reject(this.failure)
  }

  /** Hands out waiting searches, most urgent first, until every copy is busy. */
  private work() {
    for (let index = 0; index < this.queue.length;) {
      const job = this.queue[index]!
      const { signal } = job.options
      const known = this.done.get(job.key)
      if (signal?.aborted || known) {
        this.queue.splice(index, 1)
        if (signal?.aborted) job.reject(signal.reason)
        else job.resolve(known!)
      } else if (this.running.has(job.key)) {
        index++ // Its answer is already on the way.
      } else {
        const copy = this.idle.shift()
        if (!copy) return
        this.queue.splice(index, 1)
        void this.run(copy, job)
      }
    }
  }

  private async run(copy: Copy, job: Job) {
    const { key, fen, options } = job
    this.running.add(key)
    this.working++
    try {
      const saved = this.given.get(key) ?? (await this.saved.get(key))
      let line = saved === null ? null : parseInfo(saved, fen)
      if (!line) {
        const answer = await copy.search(fen, options)
        line = answer.line
        this.saved.put(key, answer.text)
      }
      this.done.set(key, line)
      job.resolve(line)
    } catch (error) {
      // Another copy can still do it. If there is none, `fail` below rejects it.
      if (error instanceof CrashError && !this.failure) this.queue.unshift(job)
      else job.reject(this.failure ?? error)
    }
    this.running.delete(key)
    this.working--
    if (this.failure) return copy.close()
    if (!copy.crashed) this.idle.push(copy)
    if (this.idle.length + this.working === 0) this.failToStart()
    else this.work()
  }
}

const urgency = ({ options }: Job) => URGENCY[options.priority ?? 'background']

class CrashError extends Error {}

/** One running Stockfish. */
class Copy {
  crashed = false
  private listener: ((line: string) => void) | null = null
  private onCrash: (() => void) | null = null
  private started: Promise<void> | null = null

  constructor(
    private readonly transport: Transport,
    reportCrash: () => void,
  ) {
    transport.onLine((line) => this.listener?.(line))
    transport.onError(() => {
      if (this.crashed) return
      this.crashed = true
      transport.close()
      this.onCrash?.()
      reportCrash()
    })
  }

  close() {
    this.transport.close()
  }

  async search(
    fen: string,
    { nodes, only, signal }: SearchOptions,
  ): Promise<{ line: EngineLine; text: string }> {
    this.started ??= this.ask('uci', (line) => line === 'uciok')
    await this.started
    // Forget the last search, so an answer never depends on what came before it.
    this.transport.send('ucinewgame')
    await this.ask('isready', (line) => line === 'readyok')
    signal?.throwIfAborted()

    const heard: string[] = []
    const stop = () => this.transport.send('stop')
    signal?.addEventListener('abort', stop)
    try {
      this.transport.send(`position fen ${fen}`)
      await this.ask(`go nodes ${nodes}${only ? ` searchmoves ${only.join(' ')}` : ''}`, (line) => {
        if (line.startsWith('bestmove')) return true
        heard.push(line)
        return false
      })
    } finally {
      signal?.removeEventListener('abort', stop)
    }
    signal?.throwIfAborted() // A stopped search is unfinished, so don't use it.
    // Only the last finished result counts. Reading them all would slow the page down.
    for (const text of heard.reverse()) {
      const line = parseInfo(text, fen)
      if (line) return { line, text }
    }
    throw new EngineError('The chess engine gave no answer for this position.')
  }

  /** Sends a command, then waits for the reply that satisfies `isLast`. */
  private ask(command: string, isLast: (line: string) => boolean): Promise<void> {
    return new Promise((resolve, reject) => {
      if (this.crashed) return reject(new CrashError())
      this.onCrash = () => reject(new CrashError())
      this.listener = (line) => {
        if (!isLast(line)) return
        this.listener = null
        this.onCrash = null
        resolve()
      }
      this.transport.send(command)
    })
  }
}
