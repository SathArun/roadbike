import { COGS, RINGS, WHEEL_R } from '../geometry'
import { BITE, metresPerTurn, type Show } from '../scene/motion'
import { useBike, type Look } from '../store'

export const SHOWS: Record<Show, { short: string; title: string }> = {
  drive: { short: 'Pedalling', title: 'How pedalling works' },
  gears: { short: 'Changing gear', title: 'How gears work' },
  brake: { short: 'Braking', title: 'How braking works' },
}

function PedalButton({ stop }: { stop: string }) {
  const { pedalling, operate } = useBike()
  return <button id="pedal" className="main" onClick={() => operate({ pedalling: !pedalling })}>{pedalling ? stop : 'Pedal'}</button>
}

function Drive() {
  const pedalling = useBike((s) => s.pedalling)
  const { big } = RINGS
  return (
    <>
      <div className="controls"><PedalButton stop="Stop pedalling" /></div>
      <div className="read" role="status" tabIndex={0}>
        {pedalling ? (
          <>
            <p className="big">Pedals pull the chain, and the chain turns the wheel.</p>
            <p>The big ring at the front has {big.teeth} teeth and the gear at the back has {COGS[5]}. So each turn of the pedals turns the wheel about 3 times. Count them with the white label on the tyre.</p>
            <p>Now stop pedalling, and watch the wheel.</p>
          </>
        ) : (
          <>
            <p className="big">The pedals stop, but a moving wheel rolls on.</p>
            <p>That’s the freehub. It grips when the chain pushes the wheel, and lets go when the wheel is going faster. On many bikes you can hear it clicking.</p>
          </>
        )}
      </div>
    </>
  )
}

const FAR = metresPerTurn(1, 0, WHEEL_R)

function Gears() {
  const { ring, cog, operate } = useBike()
  const metres = metresPerTurn(ring, cog, WHEEL_R)
  // The chain only climbs onto another gear while it is moving.
  const shift = (to: { ring?: 0 | 1; cog?: number }) => operate({ ...to, pedalling: true })
  const crossed = ring ? cog > 9 : cog < 2
  return (
    <>
      <div className="controls">
        <div role="group" aria-label="Back gear">
          <b>Back</b>
          <button id="easier" disabled={cog === COGS.length - 1} onClick={() => shift({ cog: cog + 1 })}>Easier</button>
          <button id="harder" disabled={cog === 0} onClick={() => shift({ cog: cog - 1 })}>Harder</button>
        </div>
        <div role="group" aria-label="Front ring">
          <b>Front</b>
          <button id="small" aria-pressed={ring === 0} onClick={() => shift({ ring: 0 })}>Small</button>
          <button id="big" aria-pressed={ring === 1} onClick={() => shift({ ring: 1 })}>Big</button>
        </div>
        <PedalButton stop="Stop" />
      </div>
      <div className="read" role="group" aria-label="About this gear" tabIndex={0}>
        <p className="big" role="status">One turn of the pedals moves you {metres.toFixed(1)} m.</p>
        <div className="reach" aria-hidden="true"><i style={{ width: `${(metres / FAR) * 100}%` }} /></div>
        <p>{ring ? RINGS.big.teeth : RINGS.small.teeth} teeth at the front, {COGS[cog]} at the back. {metres < 3.5 ? 'Easy to push, for steep hills.' : metres < 6.6 ? 'A middle gear, for everyday riding.' : 'Hard to push, for going fast.'}</p>
        {crossed && <p><b>The chain now runs at a steep angle.</b> It works, but wears faster, so riders avoid this pair.</p>}
        <p>The derailleurs push the chain sideways onto the next gear. The arm at the back swings to keep the chain tight.</p>
      </div>
    </>
  )
}

const LOOKS: Record<Look, string> = { pads: 'Pads', lever: 'Lever', all: 'Both' }

function Brake() {
  const { squeeze, look, spins, operate } = useBike()
  return (
    <>
      <div className="controls">
        <div className="squeeze">
          <label htmlFor="squeeze">Squeeze the lever</label>
          <input id="squeeze" type="range" min="0" max="100" value={Math.round(squeeze * 100)} onChange={(e) => operate({ squeeze: Number(e.target.value) / 100 })} />
        </div>
        <button id="spin" className="main" onClick={() => operate({ squeeze: 0, spins: spins + 1 })}>Spin wheel</button>
        <div role="group" aria-label="Look at">
          {(Object.keys(LOOKS) as Look[]).map((l) => (
            <button key={l} id={`look-${l}`} aria-pressed={look === l} onClick={() => operate({ look: l })}>{LOOKS[l]}</button>
          ))}
        </div>
      </div>
      <div className="read" role="status" tabIndex={0}>
        {squeeze === 0 ? (
          <>
            <p className="big">The pads sit just clear of the disc.</p>
            <p>The wheel turns freely between them. The gap is drawn much wider than it really is, so you can see it.</p>
          </>
        ) : squeeze < BITE ? (
          <>
            <p className="big">The lever pushes fluid down the hose.</p>
            <p>The hose glows blue to show it. The fluid fills the space behind two pistons, and they push the pads in.</p>
          </>
        ) : (
          <>
            <p className="big">The pads grip the disc and slow the wheel.</p>
            <p>The harder you squeeze, the faster it stops. The rubbing turns your speed into heat, which is why discs get hot on long descents.</p>
          </>
        )}
        <p>Here the left lever works the front brake. In some countries it’s the right one.</p>
      </div>
    </>
  )
}

/** Demos to play with, in place of a part's card. */
export function ShowPanel({ show }: { show: Show }) {
  const endShow = useBike((s) => s.endShow)
  return (
    <div className="show">
      <div className="title">
        <h2>{SHOWS[show].title}</h2>
        <button id="end-show" onClick={endShow}>Done</button>
      </div>
      {show === 'drive' ? <Drive /> : show === 'gears' ? <Gears /> : <Brake />}
    </div>
  )
}
