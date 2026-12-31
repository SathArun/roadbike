# Road Bike Explorer: design

**Status:** awaiting approval. No code written yet.

## Goal
A browser app with a 3D road bike. People can learn what each part does, take
the bike apart by touch, and put it back together. For curious riders and
beginners; no mechanical knowledge assumed.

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
moving cables or hoses.

## Modes
**Explore.** Tap a part: it highlights, the rest dims, and a card opens. An
explode slider spreads the bike apart. A searchable parts list does the same job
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
31 pieces: the frame, which stays put, and 30 removable parts. They share 25
cards, since left/right and front/rear pairs mostly need only one.

- **Mounted on:** what the part travels with.
- **Must be off:** has to be removed before this part can be removed or fitted.
- **Must be on:** has to be fitted before this part can be fitted. It also can't
  be removed while this part is on.

<!-- parts:start -->
| Part | Mounted on | Must be off | Must be on | Slides |
|---|---|---|---|---|
| headset | frame | fork | - | up |
| fork | frame | front-wheel | headset | down |
| stem | fork | - | fork | up |
| handlebar | stem | - | - | forward |
| left-lever | handlebar | bar-tape | - | forward |
| right-lever | handlebar | bar-tape | - | forward |
| bar-tape | handlebar | - | left-lever, right-lever | outward |
| front-axle | fork | - | - | sideways |
| front-wheel | fork | front-axle | fork | down |
| front-tyre | front-wheel | front-wheel | - | sideways |
| front-rotor | front-wheel | front-wheel | - | sideways |
| front-caliper | fork | - | - | back |
| rear-axle | frame | - | - | sideways |
| rear-wheel | frame | rear-axle | - | down |
| rear-tyre | rear-wheel | rear-wheel | - | sideways |
| rear-rotor | rear-wheel | rear-wheel | - | sideways |
| cassette | rear-wheel | rear-wheel | - | sideways |
| rear-caliper | frame | - | - | up |
| chain | frame | - | crankset, chainrings, front-derailleur, rear-derailleur | sideways |
| rear-derailleur | frame | - | - | back |
| front-derailleur | frame | - | - | sideways |
| bottom-bracket | frame | crankset | - | sideways |
| crankset | frame | left-crank | bottom-bracket | sideways |
| chainrings | crankset | crankset | - | sideways |
| left-crank | crankset | - | crankset | sideways |
| left-pedal | left-crank | - | - | sideways |
| right-pedal | crankset | - | - | sideways |
| seatpost | frame | - | - | up |
| seat-clamp | frame | seatpost | - | up |
| saddle | seatpost | - | - | up |
<!-- parts:end -->

Every removal can be reversed immediately, so no sequence of moves can leave the
bike stuck. Fitting things in the wrong order is possible (a rear wheel without
its cassette) and gets explained rather than prevented.

**Simplifications**
- The chain has two shapes: taut, and slack when the rear wheel is out.
- A brake hose shows only while its lever and caliper are both on the bike.
- The seat clamp is loosened to free the seatpost; the seatpost card says so.
- The crankset only comes off once the chain is off. A mechanic can also just
  lift the chain aside.

## Part cards
Name, one-line summary, what it does, how it works, signs of wear, how it comes
off, and the tool used. Two or three short sentences per section, plain English,
jargon explained. Example:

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
| `parts` | Data: relations, directions, card text | nothing |
| `rules` | Pure functions: can it move, if not why, what next | parts |
| `store` | What is fitted, mode, selection, undo, saving | rules |
| `models` | The shape of each part | nothing |
| `scene` | Camera, lights, positions, animation | store, models |
| `gestures` | Turns touches into select, slide, drop, rotate | store, scene |
| `ui` | Cards, tray, parts list, controls | store |

**Failure handling:** no WebGL shows a message with the part cards still
readable; damaged saved progress resets to a built bike; an interrupted touch
(such as an incoming call) springs the part back.

**Performance targets:** 60 fps on a mid-range phone and never under 30, under
150k triangles, under 1 MB of compressed download. Rendering pauses when idle.

## Testing
- **Rules:** full strip and rebuild, plus random move sequences.
- **Touch:** automated tests at phone and laptop sizes.
- **Look and feel:** screenshots reviewed at each milestone, plus your own phone.

## Milestones
1. **Touch prototype:** frame, fork, wheels with axles, seatpost, saddle. Ends
   with you trying it on your phone. If dragging feels wrong, fix it here.
2. **Whole bike and Explore:** all 31 pieces, cards, explode slider, parts list.
3. **Workshop:** every rule, tray, ghosts, hints, undo, saving.
4. **Polish:** animation, sound (off by default), accessibility, performance.
