/** Was the last thing pressed a key? Only then does it help to move the focus for someone. */
let keys = false
if (typeof window !== 'undefined') {
  window.addEventListener('keydown', () => { keys = true }, true)
  window.addEventListener('pointerdown', () => { keys = false }, true)
}

/** Start reading from the top of the panel. */
export function toHeading(always = false) {
  const at = document.activeElement
  const lost = !at || at === document.body || (at as HTMLButtonElement).disabled
  if (!keys || (!lost && !always)) return
  const h = document.querySelector<HTMLElement>('.panel h2')
  if (!h) return
  h.tabIndex = -1
  h.focus()
}
