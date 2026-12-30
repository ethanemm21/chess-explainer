import { Chess } from 'chess.js'
import { expect, it } from 'vitest'
import { feedbackOn } from '../src/openings/practice'
import { attempt, goOn, judge } from '../src/review/tryMove'
import { startNodeEngine } from './nodeEngine'

const context = { engine: startNodeEngine(), signal: new AbortController().signal }

async function tryAfter(moves: string, san: string) {
  const chess = new Chess()
  for (const move of moves.split(' ')) chess.move(move)
  const tried = attempt(chess.move(san), [], 'yours')
  const judgement = await judge(tried, context)
  const feedback = feedbackOn(tried.steps[0]!.move, judgement)
  return { feedback, line: await goOn(tried, judgement, context), better: judgement.verdict.better }
}

it('does not call another good move a mistake', async () => {
  // The Slav lines go 3. Nc3 or 3. cxd5, but 3. Nf3 is fine too.
  const { feedback } = await tryAfter('d4 d5 c4 c6', 'Nf3')
  expect(feedback).toEqual({
    kind: 'good',
    text: 'Nf3 is a good move too, but this line goes another way. Try again.',
  })
}, 60_000)

it('says when a move gives a lot away, shows why, and keeps the answer secret', async () => {
  // 4... e6 is the known mistake here: the bishop on f5 gets trapped.
  const { feedback, line, better } = await tryAfter('e4 c6 d4 d5 e5 Bf5 h4', 'e6')
  expect(feedback).toEqual({ kind: 'bad', text: 'e6 gives a lot away. Try again.' })
  expect(feedback.text).not.toContain(better!.san)
  expect(line.outcome.text).toMatch(/^White/)
}, 60_000)
