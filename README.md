# Label check (phone app)

Offline phone web app that checks a micromirror label is genuine.

## Files
- index.html: the app screen
- analyze.js: the maths (quick flash check + hidden mirror code reader)
- codes.js: the hidden codes the app recognises
- sw.js, manifest.webmanifest, icons: make it installable and offline
- tests/: `node tests/test-code-sim.js` and `node tests/test-flash.js`

When any file changes, bump VERSION in sw.js so phones pick up the new copy.

## Hidden mirror code (spec for the design software)
- A square patch of 6 x 6 cells, suggested 6 to 9 mm across (1 to 1.5 mm cells).
- Cell numbering: left to right, top to bottom, 0 to 35, with the patch's "up" edge at the top.
- The 4 corner cells (0, 5, 30, 35) are flat (tilt 0): reference marks.
- The other 32 cells, in order, carry the code: 32 numbers from 0 to 7.
  Every mirror in a cell tilts the same way: 15 degrees from flat, in direction
  number x 45 degrees (0 = toward +x / right, 2 = toward +y, and so on).
- The app accepts the patch at any quarter turn, up to 12 degrees off square,
  and with either sign convention, and reads it with the label lying flat.

## Pass rule
Genuine when at least 70% of code cells match a known code and at most 25%
read as a different direction. A random or eye-copied pattern matches about 1
cell in 8, so 70% by chance is far below 1 in a billion.

## Known limits
- A physical moulded copy of a real label carries the same code and passes.
  Planned second layer: signed printed serial + duplicate detection on sync.
- Untested on real phones and real samples: tilt sensor sign, peak width,
  torch strength and the 15 degree tilt all need checking with real labels.
