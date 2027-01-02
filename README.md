# Road bike workshop

A 3D road bike for the browser, in 39 pieces. **[Try it](https://satharun.github.io/roadbike/)** on a
phone or a computer.

![The whole bike spread apart, with every part floating next to its place](docs/spread.png)

- **Explore:** tap a part to read what it does, how it works, signs of wear, how it
  comes off and with which tool. A slider spreads the bike apart. Three demos let you
  pedal, change gear and brake to see how it works, and three cutaways show the
  bearings inside the steering, the cranks and the back hub.
- **Workshop:** pull parts off by touch, in a realistic order, and put them back. With
  hints and undo, and progress is saved in the browser.
- **Repairs:** fix a puncture, change the brake pads or clean the chain, step by step, on the same bike.

| See how it works | Look inside | Take it apart | Fix a puncture | Change brake pads | Clean the chain |
|---|---|---|---|---|---|
| ![Close-up of the brake pads closing on the disc, with labels](docs/braking.png) | ![The catches and teeth inside the back hub, with labels](docs/inside.png) | ![Every part laid out on the floor around the frame](docs/workshop.png) | ![Bubbles from an inner tube showing where the hole is](docs/puncture.png) | ![A tyre lever pushing the brake pistons back, with labels](docs/pads.png) | ![A brush turning a black chain clean as the pedals go backwards](docs/chain.png) |

Changes to `main` are tested and put on <https://satharun.github.io/roadbike/> by
`.github/workflows/pages.yml`.

[Design spec](.10x/specs/2026-12-31-road-bike-explorer-design.md) ·
[Status](.10x/status.md)

```sh
npm install
npm run dev      # also prints an address to open on a phone on the same Wi-Fi
npm test         # part order, shapes and floor layout
npm run e2e      # real touch events on emulated phones (needs Playwright)
npm run access   # accessibility audit, keyboard-only session, sound
npm run regress  # bugs found before, which must not come back
npm run shots    # takes the pictures above again, after a build
npm run build    # one self-contained file: dist/index.html
```

| Where | What |
|---|---|
| `src/parts.ts` | Every part: what it travels with, order, position, slide path, floor spot |
| `src/cards.ts` | The text on the part cards |
| `src/rules.ts` | What can move, and why not |
| `src/hints.ts` | What to do next |
| `src/job.ts` | The repairs: what to do next, worked out from the bike |
| `src/scene/repair.ts` | What repairs add to the bike, such as bubbles, a pump and worn pads |
| `src/save.ts` | Saved progress |
| `src/sound.ts` | Sounds, made in the browser |
| `src/scene/quality.ts` | Lowers picture quality on slow devices |
| `src/scene/gestures.ts` | All touch and mouse handling |
| `src/scene/rig.ts` | Where each part is, and its animation |
| `src/scene/motion.ts` | How moving parts drive each other in the demos |
| `src/scene/section.ts` | The cutaways |
| `src/scene/models.ts` | Part shapes |
