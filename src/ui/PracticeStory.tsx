import type { ReactNode } from 'react'
import { moveName } from '../chess/game'
import { describeLead, PIECE_NAMES, sideName } from '../chess/words'
import {
  firstQuestion,
  isPunishing,
  isSettled,
  otherSide,
  takesAnyGoodMove,
} from '../openings/practice'
import { movesOf } from './describeLine'
import { LineMoves } from './LineMoves'
import type { Practice } from './usePractice'

interface Props {
  practice: Practice
  title: string
  /** The title once the round is over, when it no longer gives anything away. */
  ending?: string
  /** A short note that stays in view during the round. */
  note?: string
  /** Moves the visitor played here in their own games. */
  playedBefore?: readonly string[]
  /** False when there is nothing to tick off. */
  ticks?: boolean
  /** What else to say at the end. */
  about?: ReactNode
  /** Buttons for what to do next. */
  children: ReactNode
}

/** Tells what is going on in a practice round: the question, why a move is wrong, or how it ended. */
export function PracticeStory(props: Props) {
  const { practice, title, note, ending = title, playedBefore = [], ticks = true } = props
  const { about, children } = props
  return (
    <section className="card story" aria-label="Practice">
      {practice.why ? (
        <Why practice={practice} />
      ) : practice.over ? (
        <Finished practice={practice} title={ending} note={note} ticks={ticks} about={about}>
          {children}
        </Finished>
      ) : (
        <Question practice={practice} title={title} note={note} playedBefore={playedBefore} />
      )}
    </section>
  )
}

interface QuestionProps {
  practice: Practice
  title: string
  note?: string
  playedBefore: readonly string[]
}

function Question({ practice, title, note, playedBefore }: QuestionProps) {
  const { tried, error, hinted, question, judging, accepted } = practice
  const { played } = practice.round!
  const mistake = tried?.feedback && tried.feedback.kind !== 'good'
  return (
    <>
      <h2>{title}</h2>
      {note && <p className="status">{note}</p>}
      <div className="telling" aria-live="polite">
        <p className="sentence">
          {judging || accepted
            ? `${tried!.shown ? 'The move is' : 'You played'} ${tried!.move.san}.`
            : prompt(practice)}
        </p>
        {judging && <p className="status">Asking Stockfish...</p>}
        {tried?.feedback && !tried.shown && (
          <p className={`verdict ${tried.feedback.kind}`}>
            {accepted ? 'A good move.' : tried.feedback.text}
          </p>
        )}
        {accepted && <p className="status">Stockfish is choosing the answer...</p>}
        {mistake && playedBefore.includes(tried.move.san) && (
          <p>You also played this in your game.</p>
        )}
        {hinted && question && (
          <p className="verdict good">
            Look at the {PIECE_NAMES[question.move.piece]} on {question.move.from}.
          </p>
        )}
        {/* What just happened: your move and the answer to it. */}
        {!judging &&
          !accepted &&
          played.slice(-2).map(({ move, text }) => <p key={move.after}>{text}</p>)}
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {mistake && !error && (
        <button
          type="button"
          className="show-better"
          disabled={!tried.why}
          onClick={practice.showWhy}
        >
          Show me why
        </button>
      )}
      {played.length > 0 && <p className="status">{movesOf(played.map(({ move }) => move))}</p>}
    </>
  )
}

function prompt({ round, turn }: Practice): string {
  const { drill, played } = round!
  const them = sideName(otherSide(drill))
  if (isSettled(round!)) {
    return `${takesAnyGoodMove(drill) ? 'Well done.' : 'That punishes it.'} Watch how it goes on.`
  }
  if (turn!.by === 'app') return `${them} to move...`
  // A mix doesn't tell that the other side did something unusual.
  if (round!.mix) return 'What do you play?'
  if (isPunishing(round!) && round!.at === drill.start + 1) {
    return `${them} just made a mistake. How do you punish it?`
  }
  if (takesAnyGoodMove(drill) && round!.at === firstQuestion(drill)) {
    return `${them} played ${moveName(played.at(-1)!.move)}. What do you play?`
  }
  if (played.length < 2) return `You play ${sideName(drill.side)}. What's your first move?`
  return 'What do you play?'
}

/** Stockfish's answer to a mistake. */
function Why({ practice }: { practice: Practice }) {
  const { why, watching, over } = practice
  const { steps, opening, outcome } = why!
  const { text, whiteLead } = steps[watching!]!
  return (
    <>
      <h2>{practice.watchingTitle}</h2>
      <div className="telling" aria-live="polite">
        <p className="sentence">{text}</p>
        <p className="material">{describeLead(whiteLead)}.</p>
      </div>
      <LineMoves
        steps={steps.slice(opening)}
        step={watching! - opening}
        onGo={(step) => practice.watch(step + opening)}
      />
      <p className="outcome-text">{outcome.text}</p>
      <button type="button" className="show-better" onClick={practice.leaveWhy}>
        {over ? '← Back' : '← Back to the question'}
      </button>
    </>
  )
}

interface FinishedProps {
  practice: Practice
  title: string
  note?: string
  ticks: boolean
  about: ReactNode
  /** What to do next. */
  children: ReactNode
}

function Finished({ practice, title, note, ticks, about, children }: FinishedProps) {
  const { round, looking } = practice
  const { drill, played, slips } = round!
  const { outcome } = drill.line
  const again = [...slips].map((index) => moveName(played[index]!.move))
  return (
    <>
      <h2>{title}</h2>
      {note && <p className="status">{note}</p>}
      <div aria-live="polite">
        {again.length === 0 ? (
          <p className="verdict good">
            ✓ {ticks && 'Practiced. '}You found{' '}
            {takesAnyGoodMove(drill) ? 'good moves' : 'every move'}.
          </p>
        ) : (
          <p className="verdict weaker">Look at {again.join(', ')} again.</p>
        )}
        <div className={`outcome-card ends-${outcome.kind}`}>
          <h3>{drill.kind === 'main' ? 'Where this leads' : 'How it ends'}</h3>
          <p className="outcome-text">{outcome.text}</p>
        </div>
        {about}
      </div>
      <div className="controls">
        <button type="button" onClick={practice.again}>
          Again
        </button>
        {children}
      </div>
      <LineMoves steps={played} step={looking} onGo={practice.look} />
      <p>{played[looking]!.text}</p>
    </>
  )
}
