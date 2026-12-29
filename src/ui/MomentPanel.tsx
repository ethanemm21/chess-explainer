import { useEffect, useMemo, useState } from 'react'
import { moveLabel } from '../chess/game'
import { sideName } from '../chess/words'
import { opposite } from '../chess/material'
import { EngineError, type Engine } from '../engine/engine'
import { describeEvaluation } from '../review/analyze'
import { ideasFor, type Idea } from '../review/ideas'
import { playOut, repliesTo, type Line } from '../review/line'
import type { Moment } from '../review/moments'
import type { Reply } from '../review/replies'
import { KIND_LABELS } from './MomentList'

export interface OpenLine {
  idea: Idea
  /** "What if they take back with the knight?" */
  question: string
  line: Line
}

interface Props {
  moment: Moment
  engine: Engine
  /** The question whose line is on the board. */
  current: string | null
  onShow: (open: OpenLine) => void
  onClose: () => void
}

export function MomentPanel({ moment, engine, current, onShow, onClose }: Props) {
  const ideas = useMemo(() => ideasFor(moment), [moment])
  const { move, kind, missedMaterial } = moment

  return (
    <section className="moment-panel" aria-labelledby="moment-title">
      <button type="button" className="back" onClick={onClose}>
        ← Back to the game
      </button>
      <h2 id="moment-title">
        {moveLabel(move)} {move.san} <span className={`kind ${kind}`}>{KIND_LABELS[kind]}</span>
      </h2>
      <p>{summary(moment)}</p>
      {missedMaterial && <p>The better move also wins more material.</p>}
      {ideas.map((idea) => (
        <IdeaCard key={idea.id} idea={idea} engine={engine} current={current} onShow={onShow} />
      ))}
    </section>
  )
}

function summary({ move, kind, before, after }: Moment): string {
  const [us, them] = [sideName(move.color), sideName(opposite(move.color))]
  const scores = `The score went from ${describeEvaluation(before)} to ${describeEvaluation(after)}.`
  switch (kind) {
    case 'miss':
      return `${them}'s last move gave ${us} a big chance, and this move let it go. ${scores}`
    case 'mistake':
      return `This move made things much better for ${them}. ${scores}`
    case 'sacrifice':
      return `${us} offers material here, and Stockfish agrees with it. It scores the position ${describeEvaluation(after)}.`
  }
}

interface IdeaCardProps {
  idea: Idea
  engine: Engine
  current: string | null
  onShow: (open: OpenLine) => void
}

export const askWhatIf = (reply: Reply) => `What if they ${reply.label}?`

function IdeaCard({ idea, engine, current, onShow }: IdeaCardProps) {
  const [replies, setReplies] = useState<Reply[] | null>(null)
  const [loading, setLoading] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    async function prepare() {
      const found = await repliesTo(idea, { engine, signal, priority: 'now' })
      signal.throwIfAborted()
      setReplies(found)
      // Work the lines out ahead of time, so they open quickly.
      const context = { engine, signal, priority: 'soon' as const }
      await Promise.all(found.map((reply) => playOut(idea, context, reply)))
    }
    prepare().catch((problem: unknown) => {
      if (signal.aborted) return
      if (!(problem instanceof EngineError)) throw problem
      setError(problem.message)
    })
    return () => controller.abort()
  }, [idea, engine])

  async function show(question: string, reply?: Reply) {
    setLoading(question)
    try {
      const { signal } = new AbortController()
      const line = await playOut(idea, { engine, signal, priority: 'now' }, reply)
      onShow({ idea, question, line })
    } catch (problem) {
      if (!(problem instanceof EngineError)) throw problem
      setError(problem.message)
    } finally {
      setLoading(null)
    }
  }

  return (
    <section className="card idea">
      <h3>{idea.title}</h3>
      {replies === null && !error && <p className="status">Asking Stockfish...</p>}
      {replies?.length === 0 && (
        <button type="button" onClick={() => void show(idea.title)}>
          Show the move
        </button>
      )}
      {replies && replies.length > 0 && (
        <ul>
          {replies.map((reply) => {
            const question = askWhatIf(reply)
            return (
              <li key={reply.label}>
                <button
                  type="button"
                  className="what-if"
                  aria-pressed={current === `${idea.id}:${question}`}
                  disabled={loading !== null}
                  onClick={() => void show(question, reply)}
                >
                  {question}
                  {reply.isBest && <small>Stockfish's choice</small>}
                  {loading === question && <small>Working it out...</small>}
                </button>
              </li>
            )
          })}
        </ul>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  )
}
