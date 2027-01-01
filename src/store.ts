import { create } from 'zustand'
import { PART_IDS, type GroupId, type PartId } from './parts'
import type { Fitted } from './rules'

export type Mode = 'explore' | 'workshop'
interface Message { text: string; blockers: PartId[]; key: number }

interface State {
  fitted: Fitted
  selected: PartId | null
  message: Message | null
  mode: Mode
  /** Explore: how far the bike is spread apart, 0 to 1, and which part of it. */
  spread: number
  scope: GroupId | null
  setMode: (mode: Mode) => void
  setSpread: (spread: number) => void
  setScope: (scope: GroupId | null) => void
  select: (id: PartId | null) => void
  setFitted: (id: PartId, on: boolean) => void
  say: (text: string, blockers?: PartId[]) => void
  hush: () => void
}

let key = 0

export const useBike = create<State>((set) => ({
  fitted: new Set(PART_IDS),
  selected: null,
  message: null,
  mode: 'explore',
  spread: 0,
  scope: null,
  setMode: (mode) => set({ mode, message: null }),
  setSpread: (spread) => set({ spread }),
  setScope: (scope) => set({ scope }),
  select: (selected) => set({ selected }),
  setFitted: (id, on) =>
    set((s) => {
      const fitted = new Set(s.fitted)
      if (on) fitted.add(id)
      else fitted.delete(id)
      return { fitted, message: null }
    }),
  say: (text, blockers = []) => set({ message: { text, blockers, key: ++key } }),
  hush: () => set({ message: null }),
}))
