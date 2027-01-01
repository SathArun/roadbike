import { PARTS } from '../parts'
import { useBike, type GuideStep } from '../store'

const COUNT: Record<GuideStep, string> = { turn: '1 of 4', tap: '2 of 4', tapped: '2 of 4', pull: '3 of 4', refit: '4 of 4', end: 'Done' }

/** Four short prompts on a first visit. Doing each one moves on to the next. */
export function Guide() {
  const { guide, guideNext, endGuide } = useBike()
  if (!guide) return null
  const { step, target } = guide
  const name = target ? PARTS[target].name.toLowerCase() : 'part'
  const text: Record<GuideStep, string> = {
    turn: 'Drag anywhere to turn the bike.',
    tap: 'Tap any part to see what it does.',
    tapped: 'That’s its card. Ready to take something off?',
    pull: `Drag the circled ${name} off the bike.`,
    refit: `Now drag the ${name} back. Let go when the outline turns green.`,
    end: 'That’s all you need. If you get stuck, press Hint.',
  }
  return (
    <div className="guide" role="region" aria-label="Guide">
      <p role="status">{text[step]}</p>
      <span>{COUNT[step]}</span>
      {step !== 'end' && <button onClick={endGuide}>Skip</button>}
      {(step === 'turn' || step === 'tap') && <button onClick={guideNext}>Next</button>}
      {step === 'tapped' && <button className="next" onClick={guideNext}>Next</button>}
      {step === 'end' && <button className="next" onClick={guideNext}>Finish</button>}
    </div>
  )
}
