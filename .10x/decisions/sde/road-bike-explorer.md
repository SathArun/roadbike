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
