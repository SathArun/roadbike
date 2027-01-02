import { useEffect, useRef } from 'react'
import { card } from '../cards'
import { FULL, PRESSES, PUSHES, SQUEEZES, STEPS, bubbling, isWinding, onSpot, stage, wind, wound, type Chain, type Job, type JobKind, type Puncture, type Stage, type Winding } from '../job'
import { PARTS, PART_IDS, type PartId } from '../parts'
import { actions } from '../scene/Scene'
import { useBike } from '../store'

interface Words { title: string; text: string; tool?: string }

/** What to say about taking off or refitting each part. */
function moveWords(job: JobKind, part: PartId, on: boolean): Words {
  const pads = job === 'pads'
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
      text: `${rear ? 'Sit the chain on the smallest gear, and guide' : 'Guide'} the disc in between the ${pads ? 'new ' : 'brake '}pads.`,
    }
    case 'axle on': return {
      title: 'Put the axle back', tool: 'The lever on the axle',
      text: `Slide it through and tighten it as the maker says.${pads ? '' : ' Then squeeze the brake a few times and spin the wheel to check it.'}`,
    }
    case 'pads off': return {
      title: 'Take the old pads out', tool: 'A small hex key or screwdriver',
      text: 'Undo the small pin that holds them, then slide both pads out. Keep the pin and its clip safe.',
    }
    case 'pads on': return {
      title: 'Put the new pads in', tool: 'A small hex key or screwdriver',
      text: 'Hold them by the edges, as grease ruins them. Slide both in with their spring, then refit the pin and clip.',
    }
    // Something else was taken off along the way.
    default: return { title: `${on ? 'Put' : 'Take'} the ${name} ${on ? 'back' : 'off'}`, text: on ? 'This has to go back on first.' : card(PARTS[part].card).off }
  }
}

const PADS: Partial<Record<Stage['kind'], Words>> = {
  choose: { title: 'Which brake needs pads?', text: 'Change them when less than about 1 mm is left, or if they scrape. The front is easier. The back has the chain and gears to work round. The bike starts in one piece.' },
  done: { title: 'Done! Now bed them in', text: 'New pads are weak at first. Somewhere safe, get up to speed and slow to walking pace about 20 times, without skidding or stopping. You’ll feel the brake get stronger.' },
}

const CHAIN: Partial<Record<Stage['kind'], Words>> = {
  done: { title: 'Done! Clean and quiet', text: 'Oil it again when it squeaks, or after a wet ride. Clean it when it looks black. If oil got on the brake disc, wipe the disc with brake cleaner.' },
}

const WORDS: Record<Exclude<Stage['kind'], 'move'>, Words> = {
  push: { title: 'Push the pistons back', tool: 'A plastic tyre lever', text: 'As pads wear, the pistons creep out. Make room for the thicker new pads by twisting the lever between the old ones, which protect the pistons.' },
  compare: { title: 'Old pads and new', text: 'The orange part does the braking, and it has nearly gone. Resin pads are quiet. Metal ones last longer, but never use them on a disc marked “resin pads only”.' },
  squeeze: { title: 'Squeeze until it’s firm', text: 'Never skip this. The first squeezes may do nothing, because the pistons have to move out to meet the new pads. Check both brakes before you ride.' },
  measure: { title: 'Is it worn out?', tool: 'A chain checker', text: 'Chains get longer as their pins wear, and a worn one ruins the gears. So measure it before you clean it. Hook one end in and let the other drop.' },
  healthy: { title: 'It’s good to clean', text: 'The other end stays up, so this chain has life left. If it drops right in, fit a new chain instead.' },
  scrub: { title: 'Scrub off the dirt', tool: 'A brush and chain cleaner', text: 'Hold the wet brush on the chain and turn the pedals backwards. Once the copper link is back, you’ve done it all. Keep cleaner off the brake disc.' },
  wipe: { title: 'Wipe it dry', tool: 'An old cloth', text: 'Hold the cloth round the chain and pedal backwards again. Oil won’t stick to a wet chain, so let it dry fully.' },
  lube: { title: 'Pick an oil', text: 'Dry oil stays cleaner but washes off in rain. Wet oil lasts in bad weather but picks up more dirt. Don’t use car oil or WD-40’s basic spray.' },
  oil: { title: 'Oil every link', tool: 'Chain oil', text: 'One small drop on each roller, on the inside of the loop. Pedal backwards slowly as you go. Then give it a few minutes to soak in.' },
  buff: { title: 'Wipe off the extra', tool: 'A clean cloth', text: 'Only the oil inside the links helps. Oil left outside picks up grit, so wipe until the chain feels nearly dry.' },
  choose: { title: 'Which tyre is flat?', text: 'The front is easier. The back has the chain and gears to work round. The bike starts in one piece.' },
  find: { title: 'Find the hole', text: 'We’ve pumped some air in. Slide the wet sponge round the tube and stop where you see bubbles.' },
  thorn: { title: 'Find what did it', text: 'There’s a thorn in the tyre, in line with the hole. Leave it in and you’ll get another flat. Tap it to pull it out, then feel inside for more.' },
  fix: { title: 'Mend the tube', text: 'To patch it: roughen the spot, spread glue, wait until it’s dry to the touch, and press the patch on hard. A new tube is quicker at the roadside.' },
  pump: { title: 'Pump it up', text: 'The safe range is printed on the side of the tyre. About 5 bar (73 psi) suits many riders on tyres this wide.' },
  done: { title: 'Fixed! Ready to ride', text: 'For a ride, carry a spare tube, two tyre levers and a small pump. Patch the old tube when you get home.' },
}

function Find({ job }: { job: Puncture }) {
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

/** A button to press a few times, and how far it has got. */
function Press({ id, label, value, most, says, press }: { id: string; label: string; value: number; most: number; says: string; press: () => void }) {
  return (
    <>
      <div className="gauge">
        <div className="reach" aria-hidden="true"><i style={{ width: `${(value / most) * 100}%` }} /></div>
        <b role="status">{says}</b>
      </div>
      <button id={id} className="main" onClick={press}>{label}</button>
    </>
  )
}

/** Steps done by pedalling backwards, by hand on the bike or with a button. */
function Wind({ job, kind }: { job: Chain; kind: Winding }) {
  const repair = useBike((s) => s.repair)
  const value = wound(job, kind)
  return <Press id="pedal" label="Pedal back" value={value} most={1} says={value === 0 ? 'or drag the pedals' : `${Math.round(value * 100)}% done`} press={() => repair(wind(job, kind, 1 / PRESSES))} />
}

const TITLES: Record<JobKind, string> = { puncture: 'Fix a puncture', pads: 'New brake pads', chain: 'Clean the chain' }

/** Takes the place of the workshop panel while a repair is under way. */
export function JobPanel({ job }: { job: Job }) {
  const { fitted, history, repair, endJob } = useBike()
  const at = stage(job, fitted)
  const steps = STEPS[job.kind]
  const words = at.kind === 'move' ? moveWords(job.kind, at.part, at.on) : (job.kind === 'pads' && PADS[at.kind]) || (job.kind === 'chain' && CHAIN[at.kind]) || WORDS[at.kind]
  const scroller = useRef<HTMLDivElement>(null)
  useEffect(() => { scroller.current?.scrollTo(0, 0) }, [words.title])
  const whole = fitted.size === PART_IDS.length
  return (
    <div className="job">
      <div className="top">
        <b>{at.kind === 'choose' ? TITLES[job.kind] : at.kind === 'done' ? 'All done' : `Step ${at.n} of ${steps}`}</b>
        {/* Nothing comes off to clean the chain, so there is nothing to undo. */}
        {(job.kind !== 'chain' || at.kind === 'move') && <button id="undo" disabled={history.length === 0 || at.kind === 'choose'} onClick={actions.undo}>Undo</button>}
        <button id="stop-job" onClick={endJob}>{at.kind === 'done' ? 'Close' : 'Stop'}</button>
      </div>
      <div className="reach" role="progressbar" aria-label="Progress" aria-valuemin={0} aria-valuemax={steps} aria-valuenow={at.n}><i style={{ width: `${(at.kind === 'done' ? 1 : Math.max(0, at.n - 1) / steps) * 100}%` }} /></div>
      <span className="unseen" role="status">{words.title}</span>
      <div className="read" ref={scroller} tabIndex={0} role="group" aria-label="What to do">
        <h2>{words.title}</h2>
        <p>{words.text}</p>
        {words.tool && <p><b>You need:</b> {words.tool.charAt(0).toLowerCase() + words.tool.slice(1)}.</p>}
      </div>
      <div className="do">
        {at.kind === 'choose' && (
          <>
            <button id="job-front" className="main" onClick={() => actions.startJob(job.kind, 'front')}>Front</button>
            <button id="job-rear" className="main" onClick={() => actions.startJob(job.kind, 'rear')}>Back</button>
          </>
        )}
        {at.kind === 'move' && (
          <>
            <button id="act" className="main" onClick={() => (at.on ? actions.fit(at.part) : actions.remove(at.part))}>{at.on ? 'Put it back' : 'Take it off'}</button>
            <span>or drag it</span>
          </>
        )}
        {at.kind === 'find' && job.kind === 'puncture' && <Find job={job} />}
        {at.kind === 'thorn' && <button id="thorn" className="main" onClick={() => repair({ thornOut: true })}>Pull it out</button>}
        {at.kind === 'fix' && (
          <>
            <button id="patch" className="main" onClick={() => repair({ fixed: 'patch' })}>Patch it</button>
            <button id="new-tube" className="main" onClick={() => repair({ fixed: 'new' })}>Use a new tube</button>
          </>
        )}
        {at.kind === 'pump' && job.kind === 'puncture' && <Press id="pump" label="Pump" value={job.bar} most={FULL} says={`${job.bar} bar`} press={() => repair({ bar: job.bar + 1 })} />}
        {at.kind === 'push' && job.kind === 'pads' && <Press id="push" label="Twist" value={job.pushed} most={PUSHES} says={['Tight', 'Opening', 'Nearly there'][job.pushed]} press={() => repair({ pushed: job.pushed + 1 })} />}
        {at.kind === 'compare' && (
          <>
            <button id="resin" className="main" onClick={() => repair({ chosen: 'resin' })}>Use resin</button>
            <button id="metal" className="main" onClick={() => repair({ chosen: 'metal' })}>Use metal</button>
          </>
        )}
        {at.kind === 'squeeze' && job.kind === 'pads' && <Press id="squeeze-lever" label="Squeeze" value={job.firm} most={SQUEEZES} says={['Loose', 'Still loose', 'Getting firmer', 'Nearly firm'][job.firm]} press={() => repair({ firm: job.firm + 1 })} />}
        {at.kind === 'measure' && <button id="check" className="main" onClick={() => repair({ checked: true })}>Check it</button>}
        {at.kind === 'healthy' && <button id="begin" className="main" onClick={() => repair({ begun: true })}>Start cleaning</button>}
        {at.kind === 'lube' && (
          <>
            <button id="dry" className="main" onClick={() => repair({ oil: 'dry' })}>Use dry oil</button>
            <button id="wet" className="main" onClick={() => repair({ oil: 'wet' })}>Use wet oil</button>
          </>
        )}
        {job.kind === 'chain' && isWinding(at.kind) && <Wind job={job} kind={at.kind} />}
        {at.kind === 'done' && !whole && <button className="main" onClick={actions.rebuild}>Put the other parts back</button>}
      </div>
    </div>
  )
}
