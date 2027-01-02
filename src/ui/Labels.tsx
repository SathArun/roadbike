import { stage } from '../job'
import { LABELS, elements, type LabelSet } from '../scene/labels'
import { isCut } from '../scene/motion'
import { useBike } from '../store'

/** Which names belong on the picture now, if any. */
export function labelSet(s: ReturnType<typeof useBike.getState>): LabelSet | null {
  if (s.show === 'brake') return s.look
  if (isCut(s.show)) return s.peek
  if (s.mode !== 'workshop' || !s.job?.side) return null
  const { kind } = stage(s.job, s.fitted)
  return kind === 'push' || kind === 'compare' ? `${kind}-${s.job.side}` : null
}

/** Names over the picture in close-ups. The scene moves them into place. */
export function Labels() {
  const look = useBike(labelSet)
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
