# Road Bike Explorer: design

**Status:** revision 2, updated after external review. Awaiting approval. No code
written yet.

## Goal
A browser app with a 3D road bike. People can learn what each part does, take
the bike apart by touch, and put it back together. For curious riders and
beginners; no mechanical knowledge assumed. v1 teaches how a road bike is built
and works. Teaching maintenance jobs comes later, on the same foundation.

**It works if** someone new to it, on a phone, can remove the front wheel within
30 seconds without instructions, and can strip and rebuild the whole bike
without getting stuck.

## Decided
- 3D in the browser, for phone, tablet and laptop.
- Guided puzzle: realistic order, no tool operation. Cards name the tool.
- Bike parts are modelled in code: clean and stylised, not photorealistic.
- One bike: carbon frame, hydraulic disc brakes, thru-axles, 2x12 gears,
  wireless electronic shifting (so there are no gear cables to simulate).

**Not in v1:** accounts, other bikes, AR, torque specs, operating tools,
moving cables or hoses, physics simulation. See *After v1* for what comes next.

## Modes
**Explore.** Tap a part: it highlights, the rest dims, and a card opens. An
explode slider spreads the bike apart, or just the selected assembly (headset,
bottom bracket, rear hub, brake). A searchable parts list does the same job
as tapping, and helps with small or hidden parts.

**Workshop.** Dismantling and rebuilding share one mode, so you can switch
direction at any point.
- Pull a part off and it settles in its own spot on the floor beside the bike.
  A tray along the bottom lists loose parts; tapping one flies the camera to it.
- Attached parts travel together: the rear wheel comes off with its tyre, rotor
  and cassette, which can then be pulled off the wheel.
- To refit, drag a part from the floor or tray. A ghost shows where it goes and
  it snaps in when close.
- A blocked part wiggles, says why, and highlights what is in the way.
- First visit: four short, skippable prompts (rotate, tap, pull off, refit), each
  completed by doing it. Replayable from the help button.
- Progress is saved on the device, so closing the browser loses nothing.
- Hint, undo, reset, and "take it all apart" (to start from a rebuild).

## Touch
| Gesture | Result |
|---|---|
| One finger on empty space | Rotate |
| One finger drag on a part (Workshop) | Move the part |
| One finger drag on a part (Explore) | Rotate |
| Tap a part | Open its card |
| Two fingers | Zoom and pan, always |

- A drag starts after 8 px of movement; anything less is a tap.
- A part first slides along its real removal direction, then moves freely.
  Letting go early springs it back.
- Axles, cranks and pedals slide straight towards the viewer in side view, where
  that movement is invisible. So drag distance drives the slide whatever the
  finger's direction, and the camera eases to a three-quarter angle.
- Touch targets are at least 44 px, using enlarged invisible hit areas.
- Mouse works the same way. From the keyboard, the parts list has
  Remove / Refit buttons. Reduced-motion settings are respected.

## Parts and order
39 pieces: the frame, which stays put, and 38 removable parts. They share 30
cards, since left/right, front/rear and upper/lower pairs mostly need only one.

- **Travels with:** what the part is attached to and moves with.
- **Take off first:** these must be off before this part can come off or go on.
- **Put on first:** only matters when *fitting*. These must be on the bike before
  this part can go on. They do not need to come off before it. In fact, this part
  has to come off before they can.

For example, the chain can come off at any time. Its last column says you can't
fit a chain until there is a crankset and derailleurs to run it through.

<!-- parts:start -->
| Part | Travels with | Take off first | Put on first | Slides |
|---|---|---|---|---|
| top-cap (with compression plug) | fork | - | stem | up |
| stem (with spacers) | fork | - | fork | up |
| fork | frame | front-wheel | upper-bearing, lower-bearing | down |
| upper-bearing | frame | fork | - | up |
| lower-bearing | frame | fork | - | down |
| handlebar | stem | - | - | forward |
| left-lever | handlebar | bar-tape | - | forward |
| right-lever | handlebar | bar-tape | - | forward |
| bar-tape | handlebar | - | left-lever, right-lever | outward |
| front-axle | fork | - | - | sideways |
| front-wheel | fork | front-axle | fork | down |
| front-tyre | front-wheel | front-wheel | front-tube | sideways |
| front-tube (with valve) | front-wheel | front-wheel | - | sideways |
| front-rotor | front-wheel | front-wheel | - | sideways |
| front-caliper | fork | front-wheel | - | back |
| front-pads | front-caliper | front-wheel | - | outward |
| rear-axle | frame | - | - | sideways |
| rear-wheel | frame | rear-axle | - | down |
| rear-tyre | rear-wheel | rear-wheel | rear-tube | sideways |
| rear-tube (with valve) | rear-wheel | rear-wheel | - | sideways |
| rear-rotor | rear-wheel | rear-wheel | - | sideways |
| lockring | rear-wheel | rear-wheel | cassette | sideways |
| cassette | rear-wheel | rear-wheel | freehub | sideways |
| freehub | rear-wheel | rear-wheel | - | sideways |
| rear-caliper | frame | rear-wheel | - | up |
| rear-pads | rear-caliper | rear-wheel | - | outward |
| chain | frame | - | right-crank, chainrings, front-derailleur, rear-derailleur | sideways |
| rear-derailleur | frame | - | - | back |
| front-derailleur | frame | - | - | sideways |
| bottom-bracket | frame | right-crank | - | sideways |
| right-crank (with axle) | frame | left-crank | bottom-bracket | sideways |
| chainrings | right-crank | right-crank | - | sideways |
| left-crank | right-crank | - | right-crank | sideways |
| left-pedal | left-crank | - | - | sideways |
| right-pedal | right-crank | - | - | sideways |
| seatpost | frame | - | - | up |
| seat-clamp | frame | seatpost | - | up |
| saddle | seatpost | - | - | up |
<!-- parts:end -->

Every removal can be reversed immediately, so no sequence of moves can leave the
bike stuck. Fitting things in the wrong order is possible (a rear wheel without
its cassette) and gets explained rather than prevented. An automated test fails
the build if the table ever contains a circular dependency or an unknown part.

**Simplifications**
- The chain has two shapes: taut, and slack when the rear wheel is out.
- A brake hose shows only while its lever and caliper are both on the bike.
- Pulling the seatpost first plays a short animation of the clamp bolt loosening.
  The clamp itself stays on the frame until the post is out, as on a real bike.
- Pulling the chain first plays a short animation of its quick link opening.
- Calipers come off after the wheel. A mechanic can also do it with the wheel in.
- Cassette spacers are described on the card, not modelled.
- The crankset only comes off once the chain is off. A mechanic can also just
  lift the chain aside.

## Part cards
Name, one-line summary, what it does, how it works, signs of wear, how it comes
off, and the tool used, with a small picture of it. Two or three short sentences per section, plain English,
jargon explained. Example below.

Cards carry a **Take care** line where it matters:
- Carbon parts: don't clamp or over-tighten them.
- Rotors and pads: keep oil and fingers off.
- Brakes: never pull or twist a hose, and never disconnect one just to remove a
  wheel. Don't squeeze the lever while the wheel is out.
- Left pedal: its thread is reversed, so it undoes clockwise.
- Anything bolted: a real bike needs the maker's torque figure.


> **Cassette:** *the stack of gears on the rear wheel.*
> **Does:** gives you easy gears for hills and hard gears for speed.
> **Works:** the chain sits on one of 12 sprockets. Bigger is easier, smaller is
> faster.
> **Wear:** the chain skips when you pedal hard.
> **Comes off:** wheel out first, then undo the lockring.
> **Tool:** lockring tool and chain whip.

## Build
React, TypeScript, Vite, Three.js through React Three Fiber, Zustand for state.
A static site with no backend.

| Unit | Job | Depends on |
|---|---|---|
| `parts` | The only source of truth: relations, attachment point, pivot, slide direction, floor spot, card text | nothing |
| `rules` | Pure functions: can it move, if not why, what next | parts |
| `store` | What is fitted, mode, selection, undo, saving | rules |
| `models` | The shape of each part, drawn around its own pivot | nothing |
| `scene` | Camera, lights, positions, animation | store, models |
| `gestures` | Turns touches into select, slide, drop, rotate | store, scene |
| `ui` | Cards, tray, parts list, controls | store |

`scene` and `rules` both read from `parts` and never define a relationship of
their own, so the picture and the rules can't disagree.

**Coordinates:** metres. Origin on the ground below the bottom bracket; +X towards
the front wheel, +Y up, +Z towards the drive side (the rider's right). A part's
attachment point is given relative to what it travels with.

**Movement:** each part follows its set slide path, then moves freely. There is no
physics engine or collision detection; the rules already stop impossible moves.

**Saving:** browser local storage, holding a format version and the list of
fitted parts. On load it is checked against the rules.

**Failure handling:** no WebGL shows a message with the part cards still
readable; saved progress that is damaged, outdated or
breaks the rules resets to a built bike; an interrupted touch
(such as an incoming call) springs the part back.

**Performance targets:** 60 fps on a mid-range phone and never under 30, under
150k triangles, under 1 MB of compressed download. Rendering pauses when idle.
If the frame rate drops, resolution and shadows are reduced automatically.

## Testing
- **Rules:** circular dependencies, full strip and rebuild, plus random move sequences.
- **Touch:** automated tests at phone and laptop sizes.
- **Look and feel:** screenshots reviewed at each milestone, plus your own phone.
- **Real devices:** iPhone Safari and Android Chrome, checked by hand at milestones
  1 and 4.
- **Accessibility:** keyboard and screen-reader labels are built with each feature,
  not left to the end.

## Milestones
1. **Touch prototype:** frame, fork, wheels with axles, seatpost, saddle. Ends
   with you trying it on your phone. If dragging feels wrong, fix it here.
2. **Whole bike and Explore:** all 39 pieces, cards, explode slider, parts list.
3. **Workshop:** every rule, tray, ghosts, hints, undo, saving, first-visit prompts.
4. **Polish:** animation, sound (off by default), accessibility audit, performance.

## After v1, in this order
1. **How it works:** animations of the chain driving the wheel, gears changing and
   pads gripping the rotor.
2. **Maintenance jobs:** fix a puncture, replace pads, clean the chain.
3. **Section view:** cut through the headset, bottom bracket and hubs.
