# Extension proposals

Extensions proposed for the video editor, with their caveats. Nothing here is built or tested. Things marked **(user)** are what the user asked for; the rest is suggested.

**(user)** The app should have the After Effects layout and the same kind of toolkits.

## Design

**(user)** The app should look almost identical to Solipsis, the way Adobe's apps look like one another. The panels are arranged as in After Effects; the look is Solipsis's.

- Start from Solipsis's `app/styles.css` and the page frame in `app/index.html`. `HANDOVER.md` doesn't list either among the files to copy.
- Keep the same colour names (`--bg`, `--line`, `--field`, `--accent` and the rest), so Solipsis's themes can carry over.
- Keep the same menus, toolbar, dock, dialogs, tooltips, libraries and interface font settings.
- New parts (timeline, preview, keyframes) use the same colours, sizes and controls.

### Caveats

- `styles.css` is about 1,200 lines and includes styles for drawing features, which need taking out.
- Themes also style particular parts of Solipsis, so each will need additions for the timeline and preview.
- With two copies of the styles, the apps will drift apart unless changes to one are carried to the other.

## 1. Chroma Key

**(user)** Removes a green or blue screen, as in After Effects.

**Settings:** screen colour (with a picker), tolerance, edge softness, spill removal.

**How:** a shader on the graphics card, so it previews live.

### Caveats

- One screen colour doesn't suit an unevenly lit screen. Raising the tolerance to cover it starts to remove parts of the person.
- Spill removal shifts colours. Skin, blond hair and anything really green can turn grey or magenta.
- Green clothes and props are keyed out with the screen. Those need a mask, which is a separate feature.
- Glass, smoke, motion blur and fine hair are partly see-through, so a hard key spoils them.
- The preview and the export must use the same shader at full quality, or the edges will differ.

## 2. Key Cleaner

**(user)** Based on After Effects' Key Cleaner, specifically for low-quality green screen setups.

A separate extension from Chroma Key, so it can clean up any key.

**How, in stages:**

1. Smooth the blocky colour, using the sharper brightness detail as a guide.
2. Take the key (from Chroma Key or another keyer).
3. Rebuild edges and hair from the original picture.
4. Steady the edges across neighbouring frames, to stop flicker.

### Caveats

- **This is the difficult one.** Adobe's code can't be copied. Ours would be our own method, and may not match its results.
- Most cameras and phones store colour at a lower resolution than brightness. Blocky edges are in the file itself; they can be disguised, but the lost detail can't be recovered.
- Stage 1 has to happen *before* the key, while the rest happens after it. A cleaner that receives only the finished key can't do stage 1, so it needs access to the original picture.
- Stage 4 is the riskiest. It can smear or leave ghosts around fast movement, so it needs its own strength setting and an off switch.
- Stage 4 needs several frames at once. That costs memory (a decoded 4K frame is about 33 MB) and slows preview and seeking.
- Strong cleaning eats fine hair and rounds off fingers.
- Live 4K preview with every stage on may not be possible on every computer. A reduced preview would have to be labelled as one, because the export would look different.
- Very poor footage will still look poor. Even lighting and distance from the screen do more than any cleaner.

## What these need from the app

- **An effect must be able to ask for neighbouring frames.** `HANDOVER.md` doesn't mention this. It should be in `effects.add` from the start, as adding it later would change how every frame is collected.
- An effect must be able to read the original picture as well as the result of the effect before it.
- Transparency must be carried through every effect, layer and transition.
- The order of effects matters, and must be visible and changeable.

## To test with

A copy of real, badly lit green screen footage, never the original. It should include hair, fast hand movement, uneven lighting and heavy compression.
