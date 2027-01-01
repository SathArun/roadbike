import type { ReactNode } from 'react'
import type { Tool } from '../cards'

/** Small line drawings of each tool, on a 48 x 48 grid. */
const ICONS: Record<Tool, ReactNode> = {
  none: <><circle cx="24" cy="24" r="15" /><path d="M13.5 34.5 34.5 13.5" /></>,
  hands: <path d="M15 27V14a3 3 0 0 1 6 0v9-13a3 3 0 0 1 6 0v13-11a3 3 0 0 1 6 0v14-7a3 3 0 0 1 6 0v11c0 8-5 12-12 12-6 0-9-3-12-8l-5-8a3 3 0 0 1 5-4z" />,
  hex: <path d="M12 8v25a5 5 0 0 0 5 5h21M12 8h5v23a2 2 0 0 0 2 2h19v5" />,
  torx: <><path d="M8 24h20M8 20v8h20v-8z" /><path d="m36 15 2.5 4.700 5.300-.2-2.800 4.500 2.800 4.500-5.300-.2L36 33l-2.500-4.700-5.300.2L31 24l-2.800-4.500 5.300.2z" /></>,
  levers: <><path d="M14 41V15c0-5 3-8 7-8 2 0 2 3 0 3-2 0-2 2-2 5v26z" /><path d="M29 41V15c0-5 3-8 7-8 2 0 2 3 0 3-2 0-2 2-2 5v26z" /></>,
  pliers: <path d="M24 20 14 42M24 20l10 22M24 20c-6-2-9-7-7-13l5 7M24 20c6-2 9-7 7-13l-5 7M24 20h0" />,
  lockring: <><circle cx="24" cy="24" r="15" /><circle cx="24" cy="24" r="7" /><path d="M24 9v4M24 35v4M9 24h4M35 24h4M13.500 13.500l3 3M31.500 31.500l3 3M34.500 13.500l-3 3M16.500 31.500l-3 3" /></>,
  whip: <><path d="M8 40 30 18l4 4-22 22z" /><path d="M32 18c2-8 10-7 9 1-1 6-4 8-3 13" strokeDasharray="3.500 3" /></>,
  spanner: <path d="M8 36 29 15c-2-5 2-10 8-9l-4 6 4 4 6-4c1 6-4 10-9 8L13 41a3.500 3.500 0 0 1-5-5z" />,
  cup: <><circle cx="17" cy="24" r="12" /><circle cx="17" cy="24" r="7" strokeDasharray="2.500 2" /><path d="M28 20h16v8H28" /></>,
}

export const ToolIcon = ({ tool }: { tool: Tool }) => (
  <svg viewBox="0 0 48 48" width="48" height="48" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round">
    {ICONS[tool]}
  </svg>
)
