import type { GameSummary } from '../chesscom/games'
import { PasteForm } from './PasteForm'
import { UsernameSearch } from './UsernameSearch'

interface Props {
  /** Whose games to list, or null for nobody's. */
  username: string | null
  onSearch: (username: string) => void
  onOpen: (username: string, game: GameSummary) => void
  onPaste: (pgn: string) => void
}

export function GamePicker({ username, onSearch, onOpen, onPaste }: Props) {
  return (
    <div className="picker">
      <p className="intro">See why the big moments in your game mattered.</p>
      <UsernameSearch username={username} onSearch={onSearch} onOpen={onOpen} />
      <PasteForm onPaste={onPaste} />
    </div>
  )
}
