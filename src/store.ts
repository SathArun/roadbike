import { create } from 'zustand'
import { PART_IDS, type PartId } from './parts'
import type { Fitted } from './rules'

interface Message { text: string; blockers: PartId[]; key: number }

interface State {
  fitted: Fitted
  selected: PartId | null
  message: Message | null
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
