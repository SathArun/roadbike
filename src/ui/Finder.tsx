import { useEffect, useRef, useState } from 'react'
import { card } from '../cards'
import { GROUPS, PARTS, PART_IDS, type GroupId, type PartId } from '../parts'
import { useBike } from '../store'

/** Words people may search for that aren't in a part's name. */
const ALSO: Partial<Record<PartId, string>> = {
  'front-tyre': 'tire', 'rear-tyre': 'tire', 'front-rotor': 'rotor', 'rear-rotor': 'rotor',
  'left-lever': 'shifter hood', 'right-lever': 'shifter hood', saddle: 'seat', cassette: 'gears sprockets cogs',
  'rear-derailleur': 'mech gears', 'front-derailleur': 'mech gears', stem: 'spacers', 'top-cap': 'compression plug',
  'front-tube': 'valve puncture', 'rear-tube': 'valve puncture', 'front-axle': 'skewer', 'rear-axle': 'skewer',
  freehub: 'hub', 'front-wheel': 'rim spokes hub', 'rear-wheel': 'rim spokes hub', 'bottom-bracket': 'bb bearings',
}

/** Searchable list of every part. Also the way in for keyboard and screen reader. */
export function Finder({ close, pick }: { close: () => void; pick: (id: PartId) => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [query, setQuery] = useState('')
  const { mode, fitted } = useBike()
  useEffect(() => { dialog.current?.showModal() }, [])

  const q = query.trim().toLowerCase()
  const match = (id: PartId) => `${PARTS[id].name} ${GROUPS[PARTS[id].group]} ${card(PARTS[id].card).what} ${ALSO[id] ?? ''}`.toLowerCase().includes(q)
  const found = PART_IDS.filter(match)
  return (
    <dialog ref={dialog} className="finder" onClose={close} aria-label="Find a part">
      <div className="top">
        <input id="search" type="search" placeholder="Search parts" aria-label="Search parts" value={query} onChange={(e) => setQuery(e.target.value)} autoComplete="off" />
        <button id="close" onClick={() => dialog.current?.close()}>Close</button>
      </div>
      <div className="results">
        {found.length === 0 && <p>No part matches “{query}”.</p>}
        {(Object.keys(GROUPS) as GroupId[]).map((g) => {
          const ids = found.filter((id) => PARTS[id].group === g)
          return ids.length > 0 && (
            <section key={g}>
              <h3>{GROUPS[g]}</h3>
              <ul>
                {ids.map((id) => (
                  <li key={id}>
                    <button onClick={() => { dialog.current?.close(); pick(id) }}>
                      {PARTS[id].name}{mode === 'workshop' && !fitted.has(id) && <small>off</small>}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )
        })}
      </div>
    </dialog>
  )
}
