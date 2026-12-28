import { useEffect, useState } from 'react'
import type { Engine } from '../engine/engine'
import { playOut, type Line } from '../review/line'
import { branchesOf, branchKey } from './LineStory'
import type { OpenLine } from './MomentPanel'

const NONE: ReadonlyMap<string, Line> = new Map()

/** Works out the other ideas in a line while it plays, to say where they lead. */
export function useBranches(engine: Engine, open: OpenLine | null): ReadonlyMap<string, Line> {
  const [found, setFound] = useState<{ line: Line; lines: ReadonlyMap<string, Line> } | null>(null)
  const line = open?.line
  const idea = open?.idea

  useEffect(() => {
    if (!line || !idea) return
    const controller = new AbortController()
    const { signal } = controller
    async function prepare(line: Line, idea: OpenLine['idea']) {
      const lines = new Map<string, Line>()
      for (const branch of branchesOf(line)) {
        const shown = line.steps.slice(0, branch.at + 1)
        const context = { engine, signal, urgent: true }
        lines.set(branchKey(branch), await playOut(idea, context, branch.reply, shown))
        signal.throwIfAborted()
        setFound({ line, lines: new Map(lines) })
      }
    }
    // A failure here only means a missing hint. Opening the branch reports it properly.
    prepare(line, idea).catch(() => {})
    return () => controller.abort()
  }, [engine, line, idea])

  return found && found.line === line ? found.lines : NONE
}
