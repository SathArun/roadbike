import { Component, memo, useEffect, useRef, useState, type ReactNode } from 'react'
import { card } from '../cards'
import { GROUPS, PARTS, REMOVABLE, type PartId } from '../parts'
import { whyBlocked } from '../rules'
import { cutOf, insideOf, isCut, showFor, type Show } from '../scene/motion'
import { Scene, actions } from '../scene/Scene'
import { useBike, type Mode } from '../store'
import { Guide } from './Guide'
import { Finder } from './Finder'
import { SHOWS, ShowPanel } from './ShowPanel'
import { toHeading } from './focus'
import { JobPanel } from './JobPanel'
import { Labels } from './Labels'
import { jobFor } from '../job'
import { ToolIcon } from './ToolIcon'

function hasWebGL() {
  try { return !!document.createElement('canvas').getContext('webgl2') } catch { return false }
}

/** If 3D fails, say so and keep the part cards usable. */
class Guard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    return this.state.failed ? <NoScene /> : this.props.children
  }
}
const NoScene = () => (
  <p className="no3d">This browser can’t show the 3D bike. You can still use “Find a part” to read about each one.</p>
)

/** Drawn once: drawing it again would undo any change in picture quality. */
const Stage = memo(() => <Guard><Scene /></Guard>)

const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
const TURN_ZOOM = coarse ? 'Drag to turn the bike, and pinch to zoom.' : 'Drag to turn the bike, and scroll to zoom.'

function Message() {
  const message = useBike((s) => s.message)
  useEffect(() => {
    if (!message) return
    const t = setTimeout(useBike.getState().hush, message.tone === 'hint' ? 7000 : 3500)
    return () => clearTimeout(t)
  }, [message])
  return <p className="message" role="status">{message && <span key={message.key} className={message.tone}>{message.text}</span>}</p>
}

function Modes() {
  const { mode, setMode } = useBike()
  const names: Record<Mode, string> = { explore: 'Explore', workshop: 'Workshop' }
  return (
    <div className="modes" role="group" aria-label="Mode">
      {(Object.keys(names) as Mode[]).map((m) => (
        <button key={m} id={m} aria-pressed={mode === m} onClick={() => setMode(m)}>{names[m]}</button>
      ))}
    </div>
  )
}

function Spread() {
  const { spread, scope, selected, setSpread, setScope } = useBike()
  const group = selected && PARTS[selected].group !== 'frame' ? PARTS[selected].group : null
  // The narrower choice follows the chosen part.
  useEffect(() => { if (scope && scope !== group) setScope(group) }, [scope, group, setScope])
  return (
    <div className="spread">
      <label htmlFor="spread">Spread apart</label>
      <input id="spread" type="range" min="0" max="100" value={Math.round(spread * 100)} onChange={(e) => setSpread(Number(e.target.value) / 100)} />
      <button id="scope" disabled={!group} aria-pressed={scope !== null} onClick={() => setScope(scope ? null : group)}>
        {scope ? `Only: ${GROUPS[scope]}` : 'Whole bike'}
      </button>
    </div>
  )
}

function ExplorePanel() {
  const { selected, show, select, setMode, startShow } = useBike()
  const scroller = useRef<HTMLDivElement>(null)
  useEffect(() => { scroller.current?.scrollTo(0, 0) }, [selected])
  if (show) return <ShowPanel show={show} />
  if (!selected) {
    return (
      <>
        <Spread />
        <div className="read">
          <h2>Tap any part to see what it does</h2>
          <p>{TURN_ZOOM} Slide “Spread apart” to see how everything fits together.</p>
          <h3>See it working</h3>
          <div className="shows">
            {(Object.keys(SHOWS) as Show[]).filter((s) => !isCut(s)).map((s) => <button key={s} id={`show-${s}`} onClick={() => startShow(s)}>{SHOWS[s].short}</button>)}
          </div>
          <h3>See inside</h3>
          <div className="shows">
            {(Object.keys(SHOWS) as Show[]).filter(isCut).map((s) => <button key={s} id={`show-${s}`} onClick={() => startShow(s)}>{SHOWS[s].short}</button>)}
          </div>
          <p>When you’re ready to take it to pieces, switch to Workshop.</p>
        </div>
      </>
    )
  }
  const part = PARTS[selected]
  const c = card(part.card)
  const working = showFor(selected), inside = insideOf(selected)
  const repair = jobFor(selected)
  return (
    <>
      <Spread />
      <div className="read" ref={scroller} tabIndex={0} aria-label={`About the ${part.name.toLowerCase()}`}>
        <div className="title">
          <h2>{part.name}</h2>
          <button id="zoom" onClick={() => actions.find(selected)}>Zoom in</button>
          <button id="done" onClick={() => select(null)}>Done</button>
        </div>
        <p className="what">{c.what}</p>
        {working && <button id="see" className="main" onClick={() => startShow(working)}>See it working</button>}
        {inside && <button id="inside" className="main" onClick={() => startShow(cutOf(inside), inside)}>See inside</button>}
        <h3>What it does</h3><p>{c.does}</p>
        <h3>How it works</h3><p>{c.works}</p>
        <h3>Signs of wear</h3><p>{c.wear}</p>
        <h3>How it comes off</h3><p>{c.off}</p>
        <div className="tool"><ToolIcon tool={c.tool.icon} /><p>{c.tool.name}</p></div>
        {c.care && <div className="care"><h3>Take care</h3><p>{c.care}</p></div>}
        {repair && <p><button id="card-job" className="main" onClick={() => actions.startJob(repair.kind, repair.side)}>{{ pads: 'Learn to change the pads', puncture: 'Learn to fix a puncture', chain: 'Learn to clean it' }[repair.kind]}</button></p>}
        {part.travelsWith && <button className="main" onClick={() => setMode('workshop')}>Try it in the workshop</button>}
      </div>
    </>
  )
}

function WorkshopPanel() {
  const { fitted, history, selected, select, say, setMode, job } = useBike()
  const off = REMOVABLE.filter((id) => !fitted.has(id))
  const part = selected && PARTS[selected]
  const isOn = selected !== null && fitted.has(selected)

  // Choosing a loose part on the floor brings its button into view.
  const chips = useRef<HTMLDivElement>(null)
  useEffect(() => {
    chips.current?.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'center' })
  }, [selected, off.length])

  const act = () => {
    if (!selected) return
    const blocked = whyBlocked(selected, fitted)
    if (blocked) {
      say(blocked.text, blocked.blockers)
      actions.wiggle(selected)
    } else if (isOn) actions.remove(selected)
    else actions.fit(selected)
  }

  if (job) return <JobPanel job={job} />
  return (
    <>
      <div className="card">
        {part ? (
          <>
            <h2>{part.name}</h2>
            <p>{card(part.card).what} {isOn && card(part.card).off}</p>
            <div className="do">
              {part.travelsWith && <button id="act" className="main" onClick={act}>{isOn ? 'Take it off' : 'Put it back'}</button>}
              <button id="more" onClick={() => setMode('explore')}>Read more</button>
            </div>
          </>
        ) : (
          <>
            <h2>Pull the bike apart</h2>
            <p>Drag a part off, then drag it back. Some are blocked until others come off. Or learn a real job:</p>
            <div className="do"><button id="job" className="main" onClick={() => actions.startJob('puncture', null)}>Puncture</button><button id="job-pads" className="main" onClick={() => actions.startJob('pads', null)}>Brake pads</button><button id="job-chain" className="main" onClick={() => actions.startJob('chain', 'rear')}>Clean chain</button></div>
          </>
        )}
      </div>
      <div className="chips" ref={chips} role="group" aria-label="Parts that are off">
        {off.length === 0 && <p>Parts you take off are listed here.</p>}
        {off.map((id) => (
          <button key={id} aria-pressed={selected === id} onClick={() => { select(id); actions.find(id) }}>{PARTS[id].name}</button>
        ))}
      </div>
      <div className="foot">
        <button id="undo" className="pill" disabled={history.length === 0} onClick={actions.undo}>Undo</button>
        <button id="hint" className="pill" onClick={actions.hint}>Hint</button>
        <span />
        <button id="strip" disabled={off.length === REMOVABLE.length} onClick={actions.strip}>Take all apart</button>
        <button id="rebuild" disabled={off.length === 0} onClick={actions.rebuild}>{off.length === 0 ? 'Put all back' : `Put ${off.length} back`}</button>
      </div>
    </>
  )
}

/** Arrow keys and plus or minus, for anyone not using touch or a mouse. */
const KEYS: Record<string, () => void> = {
  ArrowLeft: () => actions.turn(-40, 0), ArrowRight: () => actions.turn(40, 0),
  ArrowUp: () => actions.turn(0, -40), ArrowDown: () => actions.turn(0, 40),
  '+': () => actions.zoom(1.2), '=': () => actions.zoom(1.2), '-': () => actions.zoom(1 / 1.2),
}

function SoundButton() {
  const { sound, setSound } = useBike()
  return (
    <button id="sound" aria-label="Sound" aria-pressed={sound} title={sound ? 'Turn sound off' : 'Turn sound on'} onClick={() => setSound(!sound)}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor" />
        {sound ? <path d="M15.5 9a4.2 4.2 0 0 1 0 6M18.3 6.3a8 8 0 0 1 0 11.4" /> : <path d="M16 9.5l5 5M21 9.5l-5 5" />}
      </svg>
    </button>
  )
}

export function App() {
  const [webgl] = useState(hasWebGL)
  const [finding, setFinding] = useState(false)
  const mode = useBike((s) => s.mode)
  const select = useBike((s) => s.select)
  const guide = useBike((s) => s.guide)
  const closeUp = useBike((s) => (s.show === 'brake' && s.look === 'pads') || isCut(s.show))
  const talking = useBike((s) => s.message !== null)
  useEffect(() => {
    const undo = (e: KeyboardEvent) => {
      // Escape steps back out of whatever is open. The parts list closes itself.
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) {
        const s = useBike.getState()
        if (s.guide) s.endGuide()
        else if (s.show) s.endShow()
        else s.select(null)
      }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && useBike.getState().mode === 'workshop' && !(e.target instanceof HTMLInputElement)) {
        e.preventDefault()
        actions.undo()
      }
    }
    window.addEventListener('keydown', undo)
    return () => window.removeEventListener('keydown', undo)
  }, [])
  // Afterwards, because closing a demo moves the view as well.
  const pick = (id: PartId) => { select(id); setTimeout(() => { actions.find(id); toHeading(true) }) }
  // When the button someone pressed goes away, carry on from the new heading.
  const { selected, show, fitted, spoken, job } = useBike()
  useEffect(() => { toHeading() }, [mode, selected, show, fitted, guide, job])
  return (
    <main className={closeUp ? `${mode} close-up` : mode}>
      <div
        className="stage" role="application" tabIndex={0}
        aria-label="3D road bike on a stand. Arrow keys turn it, plus and minus zoom. Use Find a part to reach every part."
        onKeyDown={(e) => { if (!e.ctrlKey && !e.metaKey && KEYS[e.key]) { e.preventDefault(); KEYS[e.key]() } }}
      >
        {webgl ? <Stage /> : <NoScene />}
        <Labels />
      </div>
      <p className="unseen" role="status">{spoken}</p>
      <header>
        <h1>Road bike workshop</h1>
        <Modes />
      </header>
      <div className="low">
        <Message />
        {/* A message takes the place of these for a moment, so it never hides the bike. */}
        {talking ? null : guide ? <Guide /> : (
          <div className="view">
            <button id="find" aria-label="Find a part" onClick={() => setFinding(true)}>Find<i> a part</i></button>
            {/* The guide uses the workshop, so it would get in the way of a repair. */}
            {!job && <button id="guide" aria-label="Show the guide" title="Show the guide" onClick={useBike.getState().startGuide}>?</button>}
            <SoundButton />
            <span />
            <button id="view" onClick={actions.resetView}>Reset view</button>
          </div>
        )}
      </div>
      <section className="panel" aria-label={mode === 'explore' ? 'About this part' : 'Workshop'}>
        {mode === 'explore' ? <ExplorePanel /> : <WorkshopPanel />}
      </section>
      {finding && <Finder close={() => setFinding(false)} pick={pick} />}
    </main>
  )
}
