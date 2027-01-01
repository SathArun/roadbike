# ADR-003: Repair steps are worked out from the bike, not counted

**Status:** Accepted
**Date:** 2027-01-01
**Feature:** road-bike-explorer

## Context
A repair is a list of steps, but people can undo, drag off other parts, or close the
page half way through.

## Decision
`stage(job, fitted)` works out the next step from which parts are fitted and a few facts
about the repair (hole found, thorn out, tube mended, pressure). Nothing stores a step
number. Taking off and refitting use the workshop's own rules and gestures.

## Alternatives considered
| Alternative | Why not |
|---|---|
| A step counter | Goes wrong as soon as someone undoes or does things out of order |
| A separate locked-down repair mode | Would need its own gestures, and teaches less |

## Consequences
- Any order of actions still leads to the end; tested with random wandering.
- Undo covers parts only. Finding the hole or mending the tube is not undone.
- A new repair needs its own facts and `stage`.
