import { stage } from './job'
import { useBike } from './store'

/** Workshop sounds, made on the spot so there is nothing to download. Off until asked for. */
type Name = 'off' | 'floor' | 'on' | 'blocked' | 'done' | 'tick' | 'shift' | 'pump'

let ctx: AudioContext | null = null
let noise: AudioBuffer | null = null
let rubbing: GainNode | null = null
const last = new Map<Name, number>()

/** Browsers only allow sound after a tap or key press, and phones pause it in the background. */
function ready() {
  if (!useBike.getState().sound) return
  try {
    if (!ctx) {
      ctx = new AudioContext()
      noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
      const data = noise.getChannelData(0)
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    }
    if (ctx.state !== 'running') void ctx.resume().catch(() => {})
  } catch { ctx = null }
}

/** A struck note that drops in pitch and dies away. */
function knock(from: number, to: number, secs: number, loud: number, type: OscillatorType = 'sine', wait = 0) {
  const t = ctx!.currentTime + wait
  const o = ctx!.createOscillator(), g = ctx!.createGain()
  o.type = type
  o.frequency.setValueAtTime(from, t)
  o.frequency.exponentialRampToValueAtTime(to, t + secs)
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(loud, t + 0.004)
  g.gain.exponentialRampToValueAtTime(0.0001, t + secs)
  o.connect(g).connect(ctx!.destination)
  o.start(t)
  o.stop(t + secs + 0.02)
}
/** A short scrape or click. */
function hiss(pitch: number, secs: number, loud: number) {
  const t = ctx!.currentTime
  const s = ctx!.createBufferSource(), f = ctx!.createBiquadFilter(), g = ctx!.createGain()
  s.buffer = noise
  f.type = 'bandpass'
  f.frequency.value = pitch
  f.Q.value = 1.2
  g.gain.setValueAtTime(loud, t)
  g.gain.exponentialRampToValueAtTime(0.0001, t + secs)
  s.connect(f).connect(g).connect(ctx!.destination)
  s.start(t, Math.random() * 0.5, secs + 0.02)
}

const SOUNDS: Record<Name, () => void> = {
  off: () => { hiss(2600, 0.07, 0.25); knock(520, 380, 0.07, 0.08, 'triangle') },
  floor: () => { knock(190, 90, 0.13, 0.3); hiss(900, 0.05, 0.12) },
  on: () => { knock(330, 210, 0.09, 0.25, 'triangle'); hiss(3200, 0.035, 0.3) },
  blocked: () => { knock(150, 120, 0.09, 0.3, 'triangle'); knock(140, 110, 0.1, 0.3, 'triangle', 0.11) },
  done: () => [523, 659, 784].forEach((f, i) => knock(f, f * 0.995, 0.4, 0.14, 'triangle', i * 0.11)),
  tick: () => hiss(4200, 0.014, 0.2),
  pump: () => { hiss(700, 0.32, 0.3); knock(120, 90, 0.1, 0.12) },
  shift: () => { hiss(3000, 0.05, 0.3); knock(700, 420, 0.05, 0.07, 'square') },
}

export function play(name: Name) {
  if (!useBike.getState().sound || ctx?.state !== 'running') return
  const now = ctx.currentTime
  if (now - (last.get(name) ?? -1) < 0.03) return
  last.set(name, now)
  SOUNDS[name]()
}

/** Pads on a turning disc, from 0 to 1. Call often: it is a steady sound. */
export function rub(level: number) {
  const on = useBike.getState().sound && ctx?.state === 'running'
  if (!on || (!rubbing && level === 0)) {
    if (rubbing && ctx) rubbing.gain.setTargetAtTime(0, ctx.currentTime, 0.03)
    return
  }
  if (!rubbing) {
    const s = ctx!.createBufferSource(), f = ctx!.createBiquadFilter()
    rubbing = ctx!.createGain()
    rubbing.gain.value = 0
    s.buffer = noise
    s.loop = true
    f.type = 'bandpass'
    f.frequency.value = 1900
    f.Q.value = 2.5
    s.connect(f).connect(rubbing).connect(ctx!.destination)
    s.start()
  }
  rubbing.gain.setTargetAtTime(level * 0.22, ctx!.currentTime, 0.03)
}

export function listen() {
  for (const e of ['pointerup', 'keydown', 'click']) window.addEventListener(e, ready)
  // No pictures are drawn in the background, so nothing else would stop a steady sound.
  document.addEventListener('visibilitychange', () => { if (document.hidden) rub(0) })
  useBike.subscribe((s, was) => {
    if (s.sound && !was.sound) { ready(); setTimeout(() => play('on'), 60) }
    if (!s.sound && was.sound) rub(0)
    if (s.message && s.message !== was.message && s.message.tone !== 'hint') play(s.message.tone === 'stop' ? 'blocked' : 'done')
    if (s.job && was.job) {
      if (s.job.kind === 'puncture' && was.job.kind === 'puncture') {
        if (s.job.bar > was.job.bar) play('pump')
        if (s.job.thornOut && !was.job.thornOut) play('off')
        if ((s.job.found && !was.job.found) || (s.job.fixed && !was.job.fixed)) play('on')
      } else if (s.job.kind === 'pads' && was.job.kind === 'pads') {
        if (s.job.pushed > was.job.pushed) play('floor')
        if ((s.job.chosen && !was.job.chosen) || s.job.firm > was.job.firm) play('on')
      } else if (s.job.kind === 'chain' && was.job.kind === 'chain') {
        if ((s.job.checked && !was.job.checked) || (s.job.oil && !was.job.oil)) play('on')
      }
      if (stage(s.job, s.fitted).kind === 'done' && stage(was.job, was.fitted).kind !== 'done') setTimeout(() => play('done'), 700)
    }
    if (s.show === 'gears' && (s.cog !== was.cog || s.ring !== was.ring) && was.show) play('shift')
  })
}
