import { useState, type FormEvent } from 'react'
import { PgnError } from '../chess/game'

export function PasteForm({ onPaste }: { onPaste: (pgn: string) => void }) {
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)

  function submit(event: FormEvent) {
    event.preventDefault()
    try {
      onPaste(text)
      setError(null)
    } catch (problem) {
      if (!(problem instanceof PgnError)) throw problem
      setError(problem.message)
    }
  }

  return (
    <details className="paste">
      <summary>Have a PGN? Paste a game instead</summary>
      <form className="card" onSubmit={submit}>
        <label htmlFor="pgn">PGN (the text that lists every move)</label>
        <textarea
          id="pgn"
          rows={4}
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
    </details>
  )
}
