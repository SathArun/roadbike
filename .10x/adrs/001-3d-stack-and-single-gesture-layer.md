# ADR-001: 3D stack, and one gesture layer for camera and parts

**Status:** Accepted
**Date:** 2027-01-01
**Feature:** road-bike-explorer

## Context
One finger must rotate the bike on empty space and drag a part when it starts on
one. Two fingers must always zoom. This has to work in iPhone Safari and Android
Chrome, where conflicts between handlers are the usual cause of bad touch feel.

## Decision
- React, TypeScript, Vite, Three.js via React Three Fiber, Zustand.
- One handler on the canvas owns every pointer and decides what it means. The
  camera is moved by that handler too; no OrbitControls.
- Part positions are computed outside React, once per drawn frame.
- All part relations and positions live in `src/parts.ts`.

## Alternatives considered
| Alternative | Why not |
|---|---|
| OrbitControls plus drag handlers on each part | Two owners of the same touch; a second finger mid-drag is hard to get right |
| Downloaded bike model | Parts are usually fused together, and licences vary |
| 2D illustration | Side view only |

## Consequences
- Full control of touch, and it can be tested as a whole.
- We maintain the rotate, pan and zoom code ourselves.
