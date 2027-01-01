import { LABELS, elements } from '../scene/labels'
import { useBike } from '../store'

/** Names over the picture in the brake demo. The scene moves them into place. */
export function Labels() {
  const look = useBike((s) => (s.show === 'brake' ? s.look : null))
  if (!look) return null
  const slot = (text: string) => {
    const key = `${look} ${text}`
    if (!elements.has(key)) elements.set(key, { name: null, line: null, dot: null })
    return elements.get(key)!
  }
  return (
    <div className="labels" key={look} aria-hidden="true">
      <svg>
        {LABELS[look].map(({ text }) => (
          <g key={text}>
            <line ref={(o) => { slot(text).line = o }} />
            <circle r="4" ref={(o) => { slot(text).dot = o }} />
          </g>
        ))}
      </svg>
      {LABELS[look].map(({ text }) => <span key={text} ref={(o) => { slot(text).name = o }}>{text}</span>)}
    </div>
  )
}
