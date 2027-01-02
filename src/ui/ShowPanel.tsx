import { COGS, RINGS, WHEEL_R } from '../geometry'
import { BITE, VIEWS, isCut, metresPerTurn, type Cut, type CutView, type Show } from '../scene/motion'
import { useBike, type Look } from '../store'

export const SHOWS: Record<Show, { short: string; title: string }> = {
  drive: { short: 'Pedalling', title: 'How pedalling works' },
  gears: { short: 'Changing gear', title: 'How gears work' },
  brake: { short: 'Braking', title: 'How braking works' },
  headset: { short: 'Steering', title: 'Inside the steering' },
  bracket: { short: 'Crank bearings', title: 'Inside the cranks' },
  hub: { short: 'Back hub', title: 'Inside the back hub' },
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

const SPIN: Record<Cut, [string, string]> = { headset: ['Steer', 'Stop'], bracket: ['Pedal', 'Stop'], hub: ['Pedal', 'Stop pedalling'] }

/** What to say about each view of a cutaway: the main point, then the rest. */
function insideWords(view: CutView, pedalling: boolean): string[] {
  switch (view) {
    case 'headset-top': return [
      'Steel balls let the fork turn inside the frame.',
      'They roll between two grooved rings, so nothing rubs and steering feels light. Follow the blue ball: it goes round about half as far as the fork.',
      'The top cap’s bolt pulls up on a plug wedged in the fork’s tube. That squeezes the bearings just enough to stop them knocking.',
    ]
    case 'headset-bottom': return [
      'The bottom bearing takes the hardest knocks.',
      'Every bump comes up through the fork into these balls, and braking pushes them back. The wheel sprays water up here too, so this one usually wears out first.',
    ]
    case 'headset-both': return [
      'Two bearings hold the fork straight.',
      'The fork’s tube runs right through the frame, with a bearing at each end. Keeping them far apart stops the fork rocking back and forth.',
    ]
    case 'bracket-both': return [
      'The cranks’ axle rolls on two bearings.',
      'There is one at each side of the frame, as wide apart as they will go, because your feet push down outside them. The frame itself never touches the axle.',
      'On this bike the bearings sit just outside the frame. On others they are pressed inside it.',
    ]
    case 'bracket-close': return [
      'The balls roll in a groove.',
      'The inner ring turns with the axle. The outer ring stays still in a cup screwed into the frame. Follow the blue ball: it goes round about half as fast as the axle.',
      'The thin red seal keeps out water and grit. Once they get in, the bearing feels rough and you replace it.',
    ]
    case 'hub-both': return [
      pedalling ? 'The gears drive the wheel round a still axle.' : 'The wheel can roll on while the gears stop.',
      'The red axle is bolted to the frame and never turns. The wheel has its own pair of bearings. So does the drum that carries the gears (the freehub), which is why the two can turn at different speeds.',
      'The catches that join them are between the two. Choose “Catches” to see them.',
    ]
    case 'hub-catches': return pedalling ? [
      'Pedalling: the catches push the wheel.',
      'Small springs hold the blue catches out. Each one presses on the steep side of a tooth, so the drum and the wheel turn as one.',
      'This is in slow motion. Now stop pedalling.',
    ] : [
      'Coasting: the teeth slide over the catches.',
      'The wheel runs on, and the sloping side of each tooth pushes the catches in. They spring back with a click. That’s the sound you hear when you coast, here in slow motion.',
    ]
  }
}

function Inside({ cut }: { cut: Cut }) {
  const { open, peek, pedalling, operate } = useBike()
  const [go, stop] = SPIN[cut]
  const [big, ...rest] = insideWords(peek, pedalling)
  return (
    <>
      <div className="controls">
        {/* The catches are seen from the end, with nothing left to cut. */}
        {peek !== 'hub-catches' && (
          <div className="squeeze">
            <label htmlFor="open">Cut it open</label>
            <input id="open" type="range" min="0" max="100" value={Math.round(open * 100)} onChange={(e) => operate({ open: Number(e.target.value) / 100 })} />
          </div>
        )}
        <button id="pedal" className="main" onClick={() => operate({ pedalling: !pedalling })}>{pedalling ? stop : go}</button>
        <div role="group" aria-label="Look at">
          {Object.entries(VIEWS[cut]).map(([view, name]) => (
            <button key={view} id={`look-${view}`} aria-pressed={peek === view} onClick={() => operate({ peek: view as CutView })}>{name}</button>
          ))}
        </div>
      </div>
      <div className="read" role="status" tabIndex={0}>
        <p className="big">{big}</p>
        {rest.map((text) => <p key={text}>{text}</p>)}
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
      {isCut(show) ? <Inside cut={show} /> : show === 'drive' ? <Drive /> : show === 'gears' ? <Gears /> : <Brake />}
    </div>
  )
}
