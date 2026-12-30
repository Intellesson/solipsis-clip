# Shipped transition brushes

Each file here is a BRUSH HEAD, not a picture of a transition. VideoFlow stamps
it over and over - flung across the frame, hatched along a pencil path, run down
in drips - and builds the incoming shot up mark by mark (see `gltransition.js`,
`planStamps` and `matteTimeMap`). So what matters in one of these files is the
shape of a single mark; the motion comes from the pattern, not from the file.

Every file here is **free to redistribute**: public domain (CC0) from
freesvg.org, or written for this project. The freesvg.org files were uploaded by
the OpenClipart account, whose whole library is CC0; the site states for each
one: "You can copy, modify, distribute and perform the work, even for commercial
purposes, all without asking permission." Fetched 2026-09-02.

| file                | source                                        |
|---------------------|-----------------------------------------------|
| `ink-splat.svg`     | https://freesvg.org/splat-3                   |
| `fine-splatter.svg` | https://freesvg.org/fine-splatter-1575455444  |
| `brush-stroke.svg`  | https://freesvg.org/brush-stroke17881         |
| `paint-drip.svg`    | https://freesvg.org/paint-drip-splat          |
| `paint-smear.svg`   | https://freesvg.org/paintsmear2               |
| `pencil-mark.svg`   | drawn for this project, no third-party source |

Adding one: drop a CC0 or self-made SVG/PNG here - one mark, dark on a
transparent background, since the alpha is what gets stamped - add it to
`SHIPPED_MATTES` in `gltransition.js` with the pattern it suits, and add its row
above. Anything with a stricter licence - "free" stock sites that forbid
redistribution, subscription packs - must NOT be shipped; a user can still drop
such a file into their own chapter as an asset and pick it as a custom brush,
which is their licence to sort out, not the app's.
