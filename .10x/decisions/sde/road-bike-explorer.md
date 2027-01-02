# Milestone 1: touch prototype

**Built:** frame, fork, both wheels (tyre and rotor fixed on), both thru-axles,
seatpost, saddle. Drag off, drag back, tap to select, blocked messages, buttons
as an alternative to dragging.

**Differs from the spec**
- The bike sits 28 cm up on a stand, so wheels have room to drop out.
- Thin parts are found by testing around the fingertip, not with enlarged hit
  shapes, so the target stays finger sized at any zoom.
- When the camera swings to show an axle coming out, it returns afterwards.

**Not tested:** real iPhone Safari and Android Chrome. Tests use phone emulation
in Chromium, so frame rate and feel need a real phone.

**Left for later:** saving, undo, hints, automatic quality scaling.

# Milestone 2: whole bike and Explore

**Built:** all 39 pieces, 30 cards with tool pictures, Explore and Workshop modes,
spread slider (whole bike or one group), searchable parts list, list of loose
parts, take all apart / put all back. About 140,000 triangles.

**Choices worth knowing**
- Grabbing a tyre, disc or cassette on a fitted wheel pulls the whole wheel.
- A small part near the finger wins only if it blocks the part being touched.
- Explore always shows the complete bike and leaves the workshop's state alone.
- Floor spots are checked for overlaps by a test. Heights are worked out from the
  shapes.

**Differs from the spec**
- The seat clamp bolt and quick link don't have their own animation yet.
- The ordering rules planned for milestone 3 came along with the parts.

# Milestone 3: saving, undo, hints, guide

**Built**
- Progress is saved in the browser (`src/save.ts`), as the list of parts that are
  off, with a version number. A save the rules couldn't have produced is ignored.
- Undo, up to 100 steps. "Take all apart" counts as one. Ctrl/Cmd+Z works too. The
  undo history itself is not saved.
- Hints (`src/hints.ts`). With a blocked part chosen they lead to that part;
  otherwise they carry on in the direction the person was going.
- A four-step guide on the first visit, replayable with the ? button.

**Found by testing:** hints must follow blockers in assembly order. Otherwise
refitting the chain loops between the crank and the chainrings.

**Still to do:** seat clamp and quick-link animations.

# How it works demos

**Built:** Pedalling, Changing gear and Braking, opened from Explore or from a part's
card. See ADR-002.

- The freehub is real in the model: stop pedalling and the wheel rolls on.
- With reduced motion set on the device, nothing moves until asked.
- Tapping a part during a demo does nothing, so a demo can't be closed by accident.
- The biggest ring with the biggest cog is about 1 mm beyond what the arm can take up.
- Tyres gained a white label, which also makes turns of the wheel countable.

**Brake close-up, after feedback that it wasn't clear:** everything but the brake is
hidden, parts are named with labels, fluid is shown behind the pistons, and the gap is
drawn about eight times its real size.

# Milestone 4: polish

**Built**
- Seat clamp and quick link come undone before the part moves. From the button, the
  camera moves in to show it. When dragging, they undo as the part is taken hold of.
- Sound (`src/sound.ts`): generated in the browser, off by default, choice remembered.
- Automatic quality (`src/scene/quality.ts`): four levels of sharpness and shadows. It
  only steps down, and steps back if that didn't help, so a phone's 30 fps battery
  saver doesn't cost picture quality. Starts at its best on each visit.
- Keyboard: arrows turn, plus and minus zoom, Escape steps back. Moves are announced,
  and the focus goes to the heading when the button just pressed disappears.
- The picture is redrawn if the phone threw it away in the background.

**Accessibility check** (`npm run access`): axe on 9 screens at 3 sizes, a whole session
by keyboard, and sound. Found and fixed: demo text that couldn't be scrolled by keyboard.
One rule is replaced by a direct check, because axe counts buttons behind an open dialog.
Not done: trying it with a real screen reader such as VoiceOver or TalkBack.

# Maintenance job: fixing a puncture
- 12 steps, front or back wheel. Started from the workshop or a tyre's or tube's card.
- Hole position is random each time, kept away from the valve. Progress is saved.
- Simplified: the tyre comes right off (the text says one side is enough on a real bike),
  and the wheel lies on the floor for pumping.

# Review of the whole code base
Ten bugs fixed, each with a check in `e2e/regress.mjs` except the last two small ones
noted here: the "done" sound could repeat, and a saved repair replayed its animations on
opening. The seatpost now needs its clamp on first. `Stage` is memoised on purpose:
drawing the canvas component again resets the picture quality.

# Maintenance job: new brake pads
- 9 steps, front or back. `Job` is now one of two kinds; saves from before still load.
- Pistons are pushed back with the old pads still in, which protects them. The movement
  is drawn larger than life, as in the braking demo.
- During that step everything else is hidden, so dragging only turns the view.
- Simplified: the retaining pin and spring are described but not drawn.
- Taking the pads out and putting them in has its own view, from the brake's side: the
  frame hides the back brake from the gear side. Touching the caliper then grabs the pads.
- README pictures come from `npm run shots`.

# Maintenance job: clean the chain
- 6 steps, no parts come off: measure wear, scrub, wipe, pick an oil, oil, wipe again.
- The pedals are dragged backwards (or a button). `Motion.wind` turns the cranks, chain and
  cassette; the wheel stays still, as on a real bike.
- Each link's colour comes from how far the chain has run past the tool, so nothing extra is saved.
- One drag can't run on into the next step, so there is time to read it.
- Simplified: the gears are not shown dirty, and oil is drawn blue so that it can be seen.

# Section view
- Three cutaways in Explore: steering, cranks, back hub. Also reached from the cards of the
  parts concerned ("See inside"). They are demos like the others, so everything that ends
  a demo ends them.
- The real parts are drawn solid, so the cutaways are models of their own (`section.ts`),
  made when first opened. Each is a set of ring profiles swept round a line. A cut leaves part
  of the sweep undrawn and puts flat faces on the ends, so no clipping planes are needed.
- The cut stays facing you while parts turn, so stripes and one blue ball show the turning.
- The catches are seen from the end and run at 0.3 speed: a real hub clicks too fast to follow.
- Simplified: round balls in plain grooves for every bearing, no ball cages, no springs on
  the catches, and the threads, crank arms and brake disc mount are left out.
