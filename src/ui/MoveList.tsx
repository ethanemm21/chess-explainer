import { useEffect, useRef } from 'react'
import { moveLabel, type Game } from '../chess/game'

interface Props {
  game: Game
  ply: number
  onSelect: (ply: number) => void
}

export function MoveList({ game, ply, onSelect }: Props) {
  const list = useRef<HTMLDivElement>(null)

  // Scroll only the list itself, never the page.
  useEffect(() => {
    const box = list.current
    const current = box?.querySelector<HTMLElement>('[aria-current]')
    if (!box) return
    if (!current) box.scrollTop = 0
    else box.scrollTop = current.offsetTop - box.clientHeight / 2 + current.offsetHeight / 2
  }, [ply])

  return (
    <section className="moves-column">
      <h2>Moves</h2>
      <div className="moves" ref={list}>
        {game.moves.map((move, index) => (
          <span key={index} className={move.color === 'w' || index === 0 ? 'move first' : 'move'}>
            {(move.color === 'w' || index === 0) && (
              <span className="move-number">{moveLabel(move)}</span>
            )}
            <button
              type="button"
              aria-current={ply === index + 1 ? 'step' : undefined}
              onClick={() => onSelect(index + 1)}
            >
              {move.san}
            </button>
          </span>
        ))}
      </div>
    </section>
  )
}
