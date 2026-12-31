import { Chess, type Color, type Move } from 'chess.js'
import { useEffect, useState } from 'react'
import { moveName } from '../chess/game'
import { opposite } from '../chess/material'
import { sideName } from '../chess/words'
import type { Engine } from '../engine/engine'
import { drillAgainst, judgeTheirs, thinkAhead, type Crossroads } from '../openings/deviation'
import { betterMoves, type BetterMove } from '../openings/exercise'
import { commonReplies, LEVELS, type Replies } from '../openings/levels'
import type { Drill } from '../openings/practice'
import type { Step } from '../review/line'
import { attempt } from '../review/tryMove'
import { askEngine } from './askEngine'
import { Board } from './Board'
import { ARROWS } from './BoardColumn'
import { GoodMoves } from './GoodMoves'
import { PracticeBoard } from './PracticeBoard'
import { PracticeStory } from './PracticeStory'
import { usePractice, type Practice } from './usePractice'

interface Props {
  /** The name of the opening. */
  name: string
  /** The side the visitor plays in this opening. */
  side: Color
  crossroads: Crossroads
  /** What people play in this opening, and the level to look at. */
  replies: Replies
  level: number
  engine: Engine
  onLeave: () => void
}

/** Goes back one move of the other side, lets the visitor make another one, and asks for the answer. */
export function WhatIf(props: Props) {
  const { name, side, crossroads, replies, level, engine, onLeave } = props
  const [steps, setSteps] = useState<readonly Step[] | null>(null)

  // This takes the place of the line, so come back to where that was.
  useEffect(() => {
    const { scrollY } = window
    window.scrollTo(0, 0)
    return () => window.scrollTo(0, scrollY)
  }, [])

  return (
    <article className="opening-page practice-page">
      <nav className="crumbs" aria-label="Back">
        <button type="button" onClick={onLeave}>
          ← Back<span className="wide-only"> to the line</span>
        </button>
        <h2 className="page-title">{name}</h2>
      </nav>
      <div className="review watching">
        {steps ? (
          <Answer
            key={steps.at(-1)!.move.san}
            steps={steps}
            usual={crossroads.usual}
            side={side}
            engine={engine}
            onAnother={() => setSteps(null)}
            onLeave={onLeave}
          />
        ) : (
          <Choice
            side={side}
            crossroads={crossroads}
            common={commonReplies(replies, crossroads.before, level)}
            level={level}
            onChoose={setSteps}
          />
        )}
      </div>
    </article>
  )
}

interface ChoiceProps {
  side: Color
  crossroads: Crossroads
  common: readonly { san: string; share: number }[]
  level: number
  onChoose: (steps: readonly Step[]) => void
}

/** The visitor makes the other side's move. */
function Choice({ side, crossroads, common, level, onChoose }: ChoiceProps) {
  const { before, usual } = crossroads
  const [same, setSame] = useState(false)
  const them = sideName(opposite(side))

  const others = common.flatMap(({ san, share }) => {
    const move = new Chess(usual.before).move(san)
    return move.after === usual.after ? [] : { move, share }
  })

  function choose(move: Move) {
    if (move.after === usual.after) return setSame(true)
    onChoose(attempt(move, before, 'yours').steps)
  }

  return (
    <>
      <section className="board-column" aria-label="Board">
        <Board
          fen={usual.before}
          flipped={side === 'b'}
          last={before.at(-1)?.move}
          arrows={[{ startSquare: usual.from, endSquare: usual.to, color: ARROWS.move }]}
          exploring={false}
          onPick={() => {}}
          onMove={choose}
        />
      </section>
      <div className="side-column">
        <section className="card story" aria-label="Practice">
          <h2>What if {them} plays something else?</h2>
          <div className="telling" aria-live="polite">
            <p className="sentence">Make a move for {them}.</p>
            {same ? (
              <p className="verdict weaker">
                {moveName(usual)} is the move of the line. Try another one.
              </p>
            ) : (
              <p>
                The line goes {moveName(usual)}. Play any other move, and then find a good answer to
                it.
              </p>
            )}
          </div>
          {others.length > 0 && (
            <>
              <h3>Often played here</h3>
              <ul className="replies">
                {others.map(({ move, share }) => (
                  <li key={move.san}>
                    <button type="button" className="what-if" onClick={() => choose(move)}>
                      {moveName(move)} <small>{Math.round(share * 100)}%</small>
                    </button>
                  </li>
                ))}
              </ul>
              <p className="status">By players rated {LEVELS[level]} on Lichess.</p>
            </>
          )}
        </section>
      </div>
    </>
  )
}

interface AnswerProps {
  /** Up to and including the other side's new move. */
  steps: readonly Step[]
  /** What it was played instead of. */
  usual: Move
  side: Color
  engine: Engine
  onAnother: () => void
  onLeave: () => void
}

/** The visitor answers that move, and then hears what Stockfish thinks of it. */
function Answer({ steps, usual, side, engine, onAnother, onLeave }: AnswerProps) {
  const [drill, setDrill] = useState<Drill>()
  const [ended, setEnded] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const practice = usePractice({ engine, first: drill, onPracticed: () => {} })
  const { round, over } = practice
  const { move } = steps.at(-1)!
  const them = sideName(move.color)
  const title = `What if ${them} plays ${moveName(move)}?`

  useEffect(
    () =>
      askEngine(async (signal) => {
        const drill = await drillAgainst(steps, { engine, signal, priority: 'now' })
        signal.throwIfAborted()
        if (!drill) return setEnded(true)
        setDrill(drill)
        await thinkAhead(drill, { engine, signal })
      }, setError),
    [engine, steps],
  )

  const another = (
    <button type="button" onClick={onAnother}>
      Try another move for {them}
    </button>
  )

  return (
    <>
      <PracticeBoard practice={practice} side={side} before={move.after} last={move} />
      <div className="side-column">
        {!round && !error && (
          <section className="card story" aria-label="Practice">
            <h2>{title}</h2>
            <div className="telling" aria-live="polite">
              {ended ? (
                <p className="sentence">The game is over after {moveName(move)}.</p>
              ) : (
                <>
                  <p className="sentence">
                    {them} played {moveName(move)}.
                  </p>
                  <p className="status">Asking Stockfish...</p>
                </>
              )}
            </div>
          </section>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {round && (
          <PracticeStory
            practice={practice}
            title={title}
            note={`Instead of ${moveName(usual)}.`}
            ticks={false}
            about={over && <Opinion steps={steps} practice={practice} engine={engine} />}
          >
            {another}
            <button type="button" onClick={onLeave}>
              Back to the line
            </button>
          </PracticeStory>
        )}
        {!over && <p className="controls">{another}</p>}
      </div>
    </>
  )
}

/** Leads to the page above, from a line on the board. */
export function AskWhatIf({ usual, onAsk }: { usual: Move; onAsk: () => void }) {
  return (
    <button type="button" className="what-if ask-what-if" onClick={onAsk}>
      What if {sideName(usual.color)} plays something else?
      <small>instead of {moveName(usual)}</small>
    </button>
  )
}

interface OpinionProps {
  /** Up to and including the move of the other side that this is about. */
  steps: readonly Step[]
  practice: Practice
  engine: Engine
}

/** Afterwards: whether the other side's move was any good, and the good answers to it. */
export function Opinion({ steps, practice, engine }: OpinionProps) {
  const [opinion, setOpinion] = useState<string | null>(null)
  const [better, setBetter] = useState<readonly BetterMove[]>([])
  const [error, setError] = useState<string | null>(null)
  const { move } = steps.at(-1)!

  useEffect(
    () =>
      askEngine(async (signal) => {
        const context = { engine, signal, priority: 'now' as const }
        setBetter([])
        const found = await judgeTheirs(steps, context)
        signal.throwIfAborted()
        setOpinion(found)
        await betterMoves(steps, context, (move) => setBetter((now) => [...now, move]))
      }, setError),
    // The same moves mean the same questions, even when the steps were made again.
    [engine, steps.map(({ move }) => move.san).join(' ')],
  )

  return (
    <>
      <div className="own-game">
        <h3>Was {moveName(move)} a good move?</h3>
        {opinion && <p>{opinion}</p>}
        {!opinion && !error && <p className="status">Asking Stockfish...</p>}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </div>
      <GoodMoves practice={practice} moves={better} />
    </>
  )
}
