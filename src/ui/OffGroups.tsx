import type { ReactNode } from 'react'
import { count } from '../chess/words'
import type { LineData } from '../openings/data'
import type { describeLine } from './describeLine'

/** The moves that leave one main line, and that line. */
export type OffGroup = readonly [main: LineData, off: LineData[]]

/** In the order of the main lines. Within one, moves at the same point go from common to rare. */
export function byMainLine(lines: readonly LineData[], level: number): OffGroup[] {
  const depth = ({ moves }: LineData) => moves.split(' ').length
  const often = ({ shares }: LineData) => shares?.[level] ?? 0
  return lines
    .filter(({ kind }) => kind === 'main')
    .map((main): OffGroup => {
      const off = lines.filter(({ kind, from }) => kind === 'off' && from === main.moves)
      return [main, off.sort((a, b) => depth(a) - depth(b) || often(b) - often(a))]
    })
    .filter(([, off]) => off.length > 0)
}

interface Props {
  groups: readonly OffGroup[]
  texts: ReadonlyMap<LineData, ReturnType<typeof describeLine>>
  /** A note beside the number of moves. */
  note?: (off: readonly LineData[]) => ReactNode
  onOpen?: () => void
  children: (off: LineData[]) => ReactNode
}

/** Folded, because there are many. */
export function OffGroups({ groups, texts, note, onOpen, children }: Props) {
  return groups.map(([main, off]) => (
    <details
      key={main.moves}
      className="off-group"
      onToggle={(event) => event.currentTarget.open && onOpen?.()}
    >
      <summary>
        {texts.get(main)!.title} <small>{count(off.length, 'other move')}</small> {note?.(off)}
      </summary>
      {children(off)}
    </details>
  ))
}
