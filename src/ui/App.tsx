import { Component, useEffect, useRef, useState, type ReactNode } from 'react'
import { PARTS, REMOVABLE } from '../parts'
import { stripOrder, whyBlocked } from '../rules'
import { Scene, actions } from '../scene/Scene'
import { useBike } from '../store'

function hasWebGL() {
  try { return !!document.createElement('canvas').getContext('webgl2') } catch { return false }
}

/** If 3D fails, say so and keep the part descriptions usable. */
class Guard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    return this.state.failed ? <NoScene /> : this.props.children
  }
}
const NoScene = () => (
  <p className="no3d">This browser can’t show the 3D bike. You can still choose a part below to read about it.</p>
)

const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches

function Message() {
  const message = useBike((s) => s.message)
  useEffect(() => {
    if (!message) return
    const t = setTimeout(useBike.getState().hush, 3500)
    return () => clearTimeout(t)
  }, [message])
  return <p className="message" role="status">{message && <span key={message.key}>{message.text}</span>}</p>
}

function Panel() {
  const { fitted, selected, select, say } = useBike()
  const off = REMOVABLE.filter((id) => !fitted.has(id))
  const part = selected && PARTS[selected]
  const isOn = selected !== null && fitted.has(selected)

  // Choosing a part on the bike brings its button into view.
  const chips = useRef<HTMLDivElement>(null)
  useEffect(() => {
    chips.current?.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'center' })
  }, [selected])

  const act = () => {
    if (!selected) return
    const blocked = whyBlocked(selected, fitted)
    if (blocked) {
      say(blocked.text, blocked.blockers)
      actions.wiggle(selected)
    } else if (isOn) actions.remove(selected)
    else actions.fit(selected)
  }
  const rebuild = () => {
    for (const id of stripOrder().reverse()) if (!fitted.has(id)) actions.fit(id)
  }

  return (
    <section className="panel" aria-label="Parts">
      <div className="card">
        {part ? (
          <>
            <h2>{part.name}</h2>
            <p>{part.blurb}</p>
            {part.travelsWith && (
              <button id="act" className="main" onClick={act}>{isOn ? 'Take it off' : 'Put it back'}</button>
            )}
          </>
        ) : (
          <>
            <h2>Pull the bike apart</h2>
            <p>
              Drag a part to pull it off, then drag it back to refit it.{' '}
              {coarse ? 'Drag an empty spot to turn the bike, and pinch to zoom.' : 'Drag an empty spot to turn the bike, and scroll to zoom.'}{' '}
              Start with the red axle in the front wheel.
            </p>
          </>
        )}
      </div>
      <div className="chips" ref={chips}>
        {REMOVABLE.map((id) => (
          <button key={id} aria-pressed={selected === id} className={fitted.has(id) ? '' : 'off'} onClick={() => select(selected === id ? null : id)}>
            {PARTS[id].name}{!fitted.has(id) && <small> off</small>}
          </button>
        ))}
      </div>
      <div className="foot">
        <span>{off.length === 0 ? 'All parts on' : `${off.length} of ${REMOVABLE.length} parts off`}</span>
        <button id="rebuild" disabled={off.length === 0} onClick={rebuild}>Put it all back</button>
      </div>
    </section>
  )
}

export function App() {
  const [webgl] = useState(hasWebGL)
  return (
    <main>
      <div className="stage" role="img" aria-label="3D road bike on a stand. Use the part buttons to take it apart without dragging.">
        {webgl ? <Guard><Scene /></Guard> : <NoScene />}
      </div>
      <header>
        <h1>Road bike workshop</h1>
        <button id="view" onClick={actions.resetView}>Reset view</button>
      </header>
      <Message />
      <Panel />
    </main>
  )
}
