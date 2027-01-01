# ADR-002: The "see it working" demos are calculated, not recorded

**Status:** Accepted
**Date:** 2027-01-01
**Feature:** road-bike-explorer

## Context
The demos have to show pedals driving the wheel, gears changing and brakes gripping,
and people should be able to work them by hand.

## Decision
A small model (`src/scene/motion.ts`) works out each moving part from the one that
drives it, every frame. It sits beside the workshop state and never changes it.
The chain keeps its 108 links, and the derailleur's arm swings to fit them.

## Alternatives considered
| Alternative | Why not |
|---|---|
| Recorded animation clips | Can't respond to a gear change or a light squeeze |
| A physics engine | Heavy on phones, and chains are hard to keep stable |

## Consequences
- Any mix of gears, pedalling and braking works, and each rule can be tested.
- Parts that move on their own are separate meshes, which costs a few more draw calls.
- Shown differently from life: the pad gap is widened so it can be seen, and a shifting
  chain slides between gears rather than climbing the teeth.
