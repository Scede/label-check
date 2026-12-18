# Label check (phone app)

Offline phone web app that checks a micromirror piece is genuine by finding a
hidden key: a few percent of mirrors, scattered through the whole design, set
to secret angles. Works on any die-cut piece, at any size, cut anywhere from
the wallpaper and turned any way.

## Using it
1. Open the app once with signal (it then works offline; "Add to Home Screen" to install).
2. Lay the piece flat. Tap Start camera; the torch turns on.
3. Use the Box size slider so the box sits inside the piece. Hold about a hand-width away (closer for small pieces).
4. Tap Check label and tilt the phone in a slow circle until the disc is green (about 5 to 10 seconds).

## Files
- index.html: the app screen
- key.js: hidden key reader
- keys.enc.json: the keys the app recognises, encrypted with a passcode
- tools/: make a new key and encrypt keys (run privately)
- analyze.js: quick flash check (for pieces without a key)
- sw.js, manifest.webmanifest, icons: installable and offline
- tests/sim-key.js: simulated camera scans of genuine pieces and fakes (`node tests/sim-key.js`)
- tests/test-flash.js: quick flash check test

When any file changes, bump VERSION in sw.js so phones pick up the new copy.

## Hidden key spec (for the design software)
A key is a list of 8 mirror directions, each [tilt, direction] in degrees:
tilt from flat, and the compass direction of the tilt in the design's own
axes (0 = toward +x, 90 = toward +y).

**Real keys are confidential and never go in this public repo.** Make one
with `node tools/make-key.js`, keep it in a private file such as
`keys.private.json` (ignored by git), and publish only the encrypted copy:

    node tools/encrypt-keys.js keys.private.json PASSCODE > keys.enc.json

Each phone asks for the passcode once, then keeps the keys and works offline.
The app never shows the key angles or where the spots were found.

To add the key to a design:
1. Key mirrors: pick about 5% of mirrors at random, spread evenly over the
   whole design (no area bigger than about 1 mm without some). Give each one
   of the 8 key directions, in equal shares. Small clusters (for example 2x2
   mirrors) are fine and make the flash brighter.
2. Quiet zone: no other mirror in the design may point within 6 degrees of
   any key direction. Mirrors that would are nudged out to the 6 degree edge.
   This dark ring around each key angle is what makes the key stand out.
3. Everything else in the design stays as it is.

Keys must have tilts between about 6 and 14 degrees and be at least 7.5
degrees apart from each other. New keys can be made for different customers
or product lines.

## How the reader decides
For each camera pixel inside the box, the phone's tilt sensor and camera
field of view give the mirror direction that would flash back into the
camera. Over the scan it builds a map of brightness against mirror
direction. Genuine pieces show 8 bright spots with dark rings. The reader
tries every turn of the piece and a small overall shift (the torch sits beside
the camera), then passes the piece if at least 7 of 8 key directions land
within 1.5 degrees of a spot, the average miss is under 0.9 degrees, and there
are no more than 2 strong stray spots.

## Simulation results (tests/sim-key.js)
Genuine pieces pass at 12x18 mm (held close) up to 60x40 mm, turned any way,
cut anywhere, with 3% to 5% key mirrors and camera view errors of +-7 degrees.
Flat prints, holographic foil or glitter, and look-alike micromirror designs
without the key always fail. A piece with a different key does not pass.

## Known limits
- A piece physically moulded from a real one carries the key and passes.
  Planned second layer: signed printed serial + duplicate detection on sync.
- Not yet tested on real phones or real pieces. Things to tune with samples:
  tilt sensor sign (setting "Mirror the angle sign"), camera view angle
  (setting "Camera view"), flash strength, and how sharp the spots are.
