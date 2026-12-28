import { PasteForm } from './PasteForm'
import { UsernameSearch } from './UsernameSearch'

export type OpenGame = (pgn: string, side?: 'w' | 'b') => void

export function GamePicker({ onOpen }: { onOpen: OpenGame }) {
  return (
    <div className="picker">
      <p className="intro">See why the big moments in your game mattered.</p>
      <UsernameSearch onOpen={onOpen} />
      <PasteForm onOpen={onOpen} />
    </div>
  )
}
