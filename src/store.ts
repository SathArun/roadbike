import { create } from 'zustand'
import { hintText, nextStep, stepTowards, type Aim, type Step } from './hints'
import { newJob, type Chain, type Job, type JobKind, type Pads, type Puncture, type Side } from './job'
import { PARTS, PART_IDS, type GroupId, type PartId } from './parts'
import { whyBlocked, type Fitted } from './rules'
import { load, save } from './save'
import { COG } from './scene/chain'
import { firstView, isCut, type Controls, type CutView, type Show } from './scene/motion'

export type Mode = 'explore' | 'workshop'
/** `parts` are circled on the bike: in red if they are in the way, in blue for a hint. */
interface Message { text: string; tone: 'stop' | 'hint' | 'good'; parts: PartId[]; key: number }

/** First-visit guide. Each step is finished by doing it. */
export type GuideStep = 'turn' | 'tap' | 'tapped' | 'pull' | 'refit' | 'end'
interface Guide { step: GuideStep; target: PartId | null }

/** Brake demo: which end of it to look at. */
export type Look = 'pads' | 'lever' | 'all'

interface State extends Controls {
  job: Job | null
  startJob: (kind: JobKind, side: Side | null) => void
  /** Get on with the repair. */
  repair: (change: Partial<Omit<Puncture, 'kind'>> | Partial<Omit<Pads, 'kind'>> | Partial<Omit<Chain, 'kind'>>) => void
  endJob: () => void
  sound: boolean
  setSound: (sound: boolean) => void
  /** What just changed, for screen readers. */
  spoken: string
  look: Look
  /** Cutaways: where to look from. */
  peek: CutView
  fitted: Fitted
  /** Earlier states, newest last. */
  history: Fitted[]
  selected: PartId | null
  message: Message | null
  mode: Mode
  /** Explore: how far the bike is spread apart, 0 to 1, and which part of it. */
  spread: number
  scope: GroupId | null
  aim: Aim
  /** The move last hinted at, and the blocked part it leads to. */
  hinted: Step | null
  goal: Step | null
  guide: Guide | null
  guided: boolean
  startShow: (show: Show, peek?: CutView) => void
  endShow: () => void
  /** Work the bike in a demo. */
  operate: (change: Partial<Controls & { look: Look; peek: CutView }>) => void
  setMode: (mode: Mode) => void
  setSpread: (spread: number) => void
  setScope: (scope: GroupId | null) => void
  select: (id: PartId | null) => void
  /** Record a move, or several made at once, as one thing to undo. */
  commit: (fitted: Fitted) => void
  setFitted: (id: PartId, on: boolean) => void
  /** Step back. Returns what the bike looked like before, or null. */
  undo: () => Fitted | null
  hint: () => void
  say: (text: string, blockers?: PartId[]) => void
  hush: () => void
  startGuide: () => void
  guideNext: () => void
  endGuide: () => void
  /** The view was turned by hand. */
  turned: () => void
}

let key = 0
const saved = load()

export const useBike = create<State>((set, get) => {
  const change = (fitted: Fitted, history: Fitted[]) => {
    const s = get()
    const more = fitted.size > s.fitted.size
    // Following a hint may mean a step the other way. That doesn't change the plan.
    const asHinted = s.hinted !== null && fitted.has(s.hinted.id) === s.hinted.on
    const goalMet = s.goal !== null && fitted.has(s.goal.id) === s.goal.on
    const done = fitted.size === PART_IDS.length
    const moved = PART_IDS.filter((id) => fitted.has(id) !== s.fitted.has(id))
    const what = moved.length === 1 ? PARTS[moved[0]].name : `${moved.length} parts`
    // Worth a word after a real rebuild, not after one part came off and went back.
    let most = s.fitted.size
    for (let i = history.length - 1; i >= 0 && history[i].size < PART_IDS.length; i--) most = Math.min(most, history[i].size)
    let guide = s.guide
    if (guide?.step === 'pull' && !more) {
      guide = { step: 'refit', target: PART_IDS.find((id) => s.fitted.has(id) && !fitted.has(id)) ?? null }
    } else if (guide?.step === 'refit' && more) guide = { step: 'end', target: null }
    // Opening the tyre lets the air out.
    const open = s.job?.kind === 'puncture' && s.job.side && s.job.bar > 0 && !(fitted.has(`${s.job.side}-tyre`) && fitted.has(`${s.job.side}-tube`))
    set({
      ...(open && { job: { ...(s.job as Puncture), bar: 0 } }),
      fitted, history, guide, hinted: null, spoken: `${what} ${more ? 'back on' : 'off'}.`,
      goal: goalMet ? null : s.goal,
      aim: done ? 'apart' : fitted.size === 1 ? 'together' : asHinted ? s.aim : more ? 'together' : 'apart',
      message: done && more && !guide && !s.job && most < PART_IDS.length - 1
        ? { text: 'All 39 pieces are back on.', tone: 'good', parts: [], key: ++key } : null,
    })
  }

  const startPull = (): Partial<State> => {
    const { fitted } = get()
    const step = whyBlocked('right-pedal', fitted) === null && fitted.has('right-pedal')
      ? { id: 'right-pedal' as const, on: false } : nextStep('apart', fitted) ?? nextStep('together', fitted)!
    return {
      mode: 'workshop', selected: step.id, message: null,
      guide: { step: step.on ? 'refit' : 'pull', target: step.id },
    }
  }

  return {
    fitted: saved?.fitted ?? new Set(PART_IDS),
    history: [],
    selected: null,
    message: null,
    mode: saved?.mode ?? 'explore',
    spread: 0,
    scope: null,
    aim: saved?.fitted.size === 1 ? 'together' : 'apart',
    hinted: null,
    goal: null,
    guide: saved?.guided ? null : { step: 'turn', target: null },
    guided: saved?.guided ?? false,
    job: saved?.job ?? null,
    startJob: (kind, side) => {
      if (get().guide) get().endGuide()
      get().endShow()
      set({ job: newJob(kind, side), mode: 'workshop', selected: null, message: null, goal: null, hinted: null })
    },
    repair: (change) => set((s) => ({ job: s.job && ({ ...s.job, ...change } as Job) })),
    endJob: () => set({ job: null, selected: null }),
    sound: saved?.sound ?? false,
    setSound: (sound) => set({ sound }),
    spoken: '',
    show: null,
    pedalling: false,
    ring: 1,
    cog: COG,
    squeeze: 0,
    spins: 0,
    open: 0,
    look: 'pads',
    peek: 'headset-top',

    startShow: (show, peek) => {
      // With reduced motion on, nothing moves until they ask for it.
      const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
      if (get().guide) get().endGuide()
      set((s) => ({
        show, mode: 'explore', spread: 0, scope: null, message: null, ring: 1, cog: COG, squeeze: 0, look: 'pads',
        open: isCut(show) ? 1 : 0, peek: peek ?? (isCut(show) ? firstView(show) : s.peek),
        pedalling: show !== 'brake' && !calm, spins: show === 'brake' && !calm ? s.spins + 1 : s.spins,
      }))
    },
    endShow: () => set({ show: null, pedalling: false }),
    operate: (change) => set(change),

    setMode: (mode) => {
      const { guide } = get()
      if (mode === get().mode) return
      get().endShow()
      // Going to the workshop early just moves the guide along. Leaving it ends it.
      if (guide && mode === 'workshop') return set(startPull())
      set({ mode, message: null, goal: null, hinted: null })
      if (guide && guide.step !== 'turn') get().endGuide()
    },
    setSpread: (spread) => set({ spread }),
    setScope: (scope) => set({ scope }),
    select: (selected) => {
      const s = get()
      set({
        selected, show: null, pedalling: false,
        ...(selected !== s.selected && { goal: null, hinted: null }),
        ...(selected && s.guide && (s.guide.step === 'tap' || s.guide.step === 'turn') && s.mode === 'explore' && { guide: { step: 'tapped' as const, target: null } }),
      })
    },
    commit: (fitted) => {
      const s = get()
      if (fitted.size === s.fitted.size && [...fitted].every((id) => s.fitted.has(id))) return
      change(fitted, [...s.history.slice(-99), s.fitted])
    },
    setFitted: (id, on) => {
      const fitted = new Set(get().fitted)
      if (on) fitted.add(id)
      else fitted.delete(id)
      get().commit(fitted)
    },
    undo: () => {
      const { history } = get()
      const before = history.at(-1)
      if (!before) return null
      change(before, history.slice(0, -1))
      return before
    },
    hint: () => {
      const s = get()
      const stuck = s.selected && s.selected !== 'frame' && whyBlocked(s.selected, s.fitted) !== null
      const goal = s.goal ?? (stuck ? { id: s.selected!, on: !s.fitted.has(s.selected!) } : null)
      const step = goal ? stepTowards(goal, s.fitted) : nextStep(s.aim, s.fitted)
      if (!step) return
      set({
        goal, hinted: step, selected: step.id,
        message: { text: hintText(step, goal), tone: 'hint', parts: [step.id], key: ++key },
      })
    },
    say: (text, parts = []) => set({ message: { text, tone: 'stop', parts, key: ++key } }),
    hush: () => set({ message: null }),

    startGuide: () => {
      get().endShow()
      set({ guide: { step: 'turn', target: null }, mode: 'explore', selected: null, message: null, goal: null, hinted: null, spread: 0 })
    },
    guideNext: () => {
      const step = get().guide?.step
      if (step === 'turn') set({ guide: { step: 'tap', target: null } })
      else if (step === 'tap' || step === 'tapped') set(startPull())
      else get().endGuide()
    },
    endGuide: () => set({ guide: null, guided: true }),
    turned: () => { if (get().guide?.step === 'turn') get().guideNext() },
  }
})

useBike.subscribe((s, was) => {
  if (s.fitted !== was.fitted || s.mode !== was.mode || s.guided !== was.guided || s.sound !== was.sound || s.job !== was.job) save(s)
})
