# Road bike workshop

A 3D road bike for the browser. Pull it apart by touch, see what each part does,
and put it back together.

**Now:** touch prototype, with the frame and 7 removable parts.
**Plan:** [design spec](.10x/specs/2026-12-31-road-bike-explorer-design.md)

```sh
npm install
npm run dev      # also prints an address to open on a phone on the same Wi-Fi
npm test         # part-order rules
npm run e2e      # real touch events on emulated phones (needs Playwright)
npm run build    # one self-contained file: dist/index.html
```

| Where | What |
|---|---|
| `src/parts.ts` | Every part: what it travels with, order, position, slide path, text |
| `src/rules.ts` | What can move, and why not |
| `src/scene/gestures.ts` | All touch and mouse handling |
| `src/scene/rig.ts` | Where each part is, and its animation |
| `src/scene/models.tsx` | Part shapes |
