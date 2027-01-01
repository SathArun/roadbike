import { useEffect, useRef } from 'react'
import { card } from '../cards'
import { FULL, STEPS, bubbling, onSpot, stage, type Job, type Stage } from '../job'
import { PARTS, PART_IDS, type PartId } from '../parts'
import { actions } from '../scene/Scene'
import { useBike } from '../store'

interface Words { title: string; text: string; tool?: string }

/** What to say about taking off or refitting each part of the wheel. */
function moveWords(part: PartId, on: boolean): Words {
  const rear = part.startsWith('rear')
  const name = PARTS[part].name.toLowerCase()
  switch (`${part.split('-')[1]} ${on ? 'on' : 'off'}`) {
    case 'axle off': return {
      title: 'Undo the axle', tool: 'The lever on the axle',
      text: `${rear ? 'Change to the smallest gear first, so the chain is out of the way. ' : ''}Turn the red lever anticlockwise, then pull the axle out.`,
    }
    case 'wheel off': return {
      title: 'Take the wheel out', tool: 'Your hands',
      text: `${rear ? 'Pull the derailleur back, and let the wheel drop past the chain.' : 'Let it drop out of the fork.'} Don’t squeeze the brake while the wheel is out, or the pads can close up.`,
    }
    case 'tyre off': return {
      title: 'Take the tyre off', tool: 'Two plastic tyre levers',
      text: 'Let the last of the air out. Hook the levers under the tyre’s edge and work round. On a real bike you only need to free one side.',
    }
    case 'tube off': return { title: 'Pull the tube out', tool: 'Your hands', text: 'Push the valve up through the rim, then lift out the rest.' }
    case 'tube on': return { title: 'Put the tube back', tool: 'Your hands', text: 'Put in a little air so it holds its shape. Valve first, then tuck the rest in all the way round.' }
    case 'tyre on': return {
      title: 'Put the tyre back', tool: 'Your thumbs',
      text: 'Push its edge over the rim and finish at the valve. Check the tube isn’t pinched underneath.',
    }
    case 'wheel on': return {
      title: 'Put the wheel back', tool: 'Your hands',
      text: `${rear ? 'Sit the chain on the smallest gear, and guide' : 'Guide'} the disc in between the brake pads.`,
    }
    case 'axle on': return {
      title: 'Put the axle back', tool: 'The lever on the axle',
      text: 'Slide it through and tighten it as the maker says. Then squeeze the brake a few times and spin the wheel to check it.',
    }
    // Something else was taken off along the way.
    default: return { title: `${on ? 'Put' : 'Take'} the ${name} ${on ? 'back' : 'off'}`, text: on ? 'This has to go back on first.' : card(PARTS[part].card).off }
  }
}

const WORDS: Record<Exclude<Stage['kind'], 'move'>, Words> = {
  choose: { title: 'Which tyre is flat?', text: 'The front is easier. The back has the chain and gears to work round. The bike starts in one piece.' },
  find: { title: 'Find the hole', text: 'We’ve pumped some air in. Slide the wet sponge round the tube and stop where you see bubbles.' },
  thorn: { title: 'Find what did it', text: 'There’s a thorn in the tyre, in line with the hole. Leave it in and you’ll get another flat. Tap it to pull it out, then feel inside for more.' },
  fix: { title: 'Mend the tube', text: 'To patch it: roughen the spot, spread glue, wait until it’s dry to the touch, and press the patch on hard. A new tube is quicker at the roadside.' },
  pump: { title: 'Pump it up', text: 'The safe range is printed on the side of the tyre. About 5 bar (73 psi) suits many riders on tyres this wide.' },
  done: { title: 'Fixed! Ready to ride', text: 'For a ride, carry a spare tube, two tyre levers and a small pump. Patch the old tube when you get home.' },
}

function Find({ job }: { job: Job }) {
  const repair = useBike((s) => s.repair)
  const spot = onSpot(job)
  // Stay on the spot for a moment, so sweeping past it doesn't count.
  useEffect(() => {
    if (!spot) return
    const t = setTimeout(() => repair({ found: true }), 700)
    return () => clearTimeout(t)
  }, [spot, repair])
  const strength = bubbling(job)
  const word = spot ? 'Lots of bubbles. Hold it there.' : strength > 0 ? 'A few bubbles. You’re close.' : 'No bubbles here.'
  return (
    <div className="search">
      <label htmlFor="search-tube">Move the sponge</label>
      <input id="search-tube" type="range" min="0" max="359" value={Math.round(job.search)} aria-valuetext={word} onChange={(e) => repair({ search: Number(e.target.value) })} />
      <b role="status">{word}</b>
    </div>
  )
}

function Pump({ job }: { job: Job }) {
  const repair = useBike((s) => s.repair)
  return (
    <>
      <div className="gauge">
        <div className="reach" aria-hidden="true"><i style={{ width: `${(job.bar / FULL) * 100}%` }} /></div>
        <b role="status">{job.bar} bar</b>
      </div>
      <button id="pump" className="main" onClick={() => repair({ bar: job.bar + 1 })}>Pump</button>
    </>
  )
}

/** Takes the place of the workshop panel while a repair is under way. */
export function JobPanel({ job }: { job: Job }) {
  const { fitted, history, repair, endJob } = useBike()
  const at = stage(job, fitted)
  const words = at.kind === 'move' ? moveWords(at.part, at.on) : WORDS[at.kind]
  const scroller = useRef<HTMLDivElement>(null)
  useEffect(() => { scroller.current?.scrollTo(0, 0) }, [words.title])
  const whole = fitted.size === PART_IDS.length
  return (
    <div className="job">
      <div className="top">
        <b>{at.kind === 'choose' ? 'Fix a puncture' : at.kind === 'done' ? 'All done' : `Step ${at.n} of ${STEPS}`}</b>
        <button id="undo" disabled={history.length === 0 || at.kind === 'choose'} onClick={actions.undo}>Undo</button>
        <button id="stop-job" onClick={endJob}>{at.kind === 'done' ? 'Close' : 'Stop'}</button>
      </div>
      <div className="reach" role="progressbar" aria-label="Progress" aria-valuemin={0} aria-valuemax={STEPS} aria-valuenow={at.n}><i style={{ width: `${(at.kind === 'done' ? 1 : Math.max(0, at.n - 1) / STEPS) * 100}%` }} /></div>
      <span className="unseen" role="status">{words.title}</span>
      <div className="read" ref={scroller} tabIndex={0} role="group" aria-label="What to do">
        <h2>{words.title}</h2>
        <p>{words.text}</p>
        {words.tool && <p><b>You need:</b> {words.tool.charAt(0).toLowerCase() + words.tool.slice(1)}.</p>}
      </div>
      <div className="do">
        {at.kind === 'choose' && (
          <>
            <button id="job-front" className="main" onClick={() => actions.startJob('front')}>Front</button>
            <button id="job-rear" className="main" onClick={() => actions.startJob('rear')}>Back</button>
          </>
        )}
        {at.kind === 'move' && (
          <>
            <button id="act" className="main" onClick={() => (at.on ? actions.fit(at.part) : actions.remove(at.part))}>{at.on ? 'Put it back' : 'Take it off'}</button>
            <span>or drag it</span>
          </>
        )}
        {at.kind === 'find' && <Find job={job} />}
        {at.kind === 'thorn' && <button id="thorn" className="main" onClick={() => repair({ thornOut: true })}>Pull it out</button>}
        {at.kind === 'fix' && (
          <>
            <button id="patch" className="main" onClick={() => repair({ fixed: 'patch' })}>Patch it</button>
            <button id="new-tube" className="main" onClick={() => repair({ fixed: 'new' })}>Use a new tube</button>
          </>
        )}
        {at.kind === 'pump' && <Pump job={job} />}
        {at.kind === 'done' && !whole && <button className="main" onClick={actions.rebuild}>Put the other parts back</button>}
      </div>
    </div>
  )
}
