import { useState, type FormEvent } from 'react'
import { PgnError } from '../chess/game'
import type { OpenGame } from './GamePicker'

export function PasteForm({ onOpen }: { onOpen: OpenGame }) {
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)

  function submit(event: FormEvent) {
    event.preventDefault()
    try {
      onOpen(text)
      setError(null)
    } catch (problem) {
      if (!(problem instanceof PgnError)) throw problem
      setError(problem.message)
    }
  }

  return (
    <form className="card" onSubmit={submit}>
      <h2>Or paste a game</h2>
      <label htmlFor="pgn">PGN (the text that lists every move)</label>
      <textarea
        id="pgn"
        rows={6}
        spellCheck={false}
        placeholder="1. e4 e5 2. Nf3 Nc6 ..."
        value={text}
        onChange={(event) => setText(event.target.value)}
        aria-describedby={error ? 'pgn-error' : undefined}
      />
      {error && (
        <p className="error" id="pgn-error" role="alert">
          {error}
        </p>
      )}
      <button type="submit">Review this game</button>
    </form>
  )
}
