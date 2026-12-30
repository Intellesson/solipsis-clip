# Build plan

What is built and what isn't. Updated 2026-12-29. The caveats on individual features are in `Extension Proposals.md`.

## Tools Library

| Tool | Key | State |
|---|---|---|
| Selection | V | Built, tested |
| Rotation | W | Built, tested |
| Anchor Point | Y | Built, tested |
| Razor | C | Built, tested |
| Ripple Trim, Slip | T | Built, tested |
| Text | Ctrl+T | Built, tested |
| Rectangle, Ellipse, Polygon, Star, Line | Q | Built; Rectangle tested |
| Pen (masks) | G | Built, tested with straight sides |
| Hand, Zoom | H, Z | Built, not tested by pointer |

## Extensions Library

| Extension | State |
|---|---|
| Chroma Key | Built, tested on one made-up, unevenly lit, compressed clip |
| Key Cleaner | Built, tested on the same clip. A thin dark line is left at the edges of the subject |
| Transitions (9, with cross dissolve and fades) | Built, each one run |
| Colour Correction, with Lift Gamma Gain, Levels, Hue/Saturation, Black & White, Tint, Invert | Built, each one run |
| Transform with keyframes | Built, tested |
| Audio Mixer | Built; meters seen working, not judged by ear |
| Autosave | Built, tested: recovery after a crash, ten copies kept, the project file never written |
| Pre-comps | Built, tested by pointer: a slim dope sheet on the clip, collapsed to lines, Edit in Place, Show Nests, snapping both ways, Alt+drag to stretch, opened by a double-click. A copy is independent of the original |
| Clip Speed | Built, tested |
| Speed Ramps, with reverse and freeze | Built, tested |
| Graph Editor, Parenting (nulls), Track Mattes, Motion Blur | Built, tested |
| Particles, 30 presets | Built, tested, each one looked at |
| Light, motion and shape transitions; light and retro looks | Built, each one looked at |
| Handwriting, Text Animation | Built, tested, each style looked at |
| Tracking, Corner Pin, Steady, Object Blur | Built, tested; tried on six pieces of footage. Steady not watched moving |
| Face Blur | Built, tested; Windows only. Faces turned away may be missed: use Object Blur and Tracking |
| Cut Out (rotoscoping) | Built, tested; tried on three pieces of footage. What shows up from behind something moving may need a stroke. No fine hair |
| Titles, 25 designs, and the user's own | Built, tested, each one looked at |
| Captions from speech, six styles, or from a script (its words, timed by listening) | Built, tested. English only; needs its model (148 MB, downloaded when asked for) |
| Curves, Looks (16), LUTs | Built, tested, each look looked at |
| Wiggle, Sound Shapes | Built, tested, looked at |
| Lightning | Built, tested. Strikes, arcs, lasers and swords of light, drawn by dragging |
| Beat Markers, Cut Silence, Line Up by Sound, Cut to Who Speaks, Sound to Keyframes, Reframe | Built, tested on made-up and real recordings |
| Drawings (SVG layers), Skeleton, Puppet | Built, tested. SVG text, clipping, masks and filters are left out |
| Export Queue | Built, tested. FFmpeg goes in the installer |
| Loudness Match | Built, tested against ffmpeg's own measure: within 0.4 LUFS |
| Auto-Duck | Built, tested on made-up sounds, not judged by ear. Lowers under any other sound, not only speech |
| Audio Effects (EQ, passes, compressor, limiter, gate, delay, reverb) | Built, each one run, not judged by ear |
| Blur & Sharpen, Stylise, Crop & Distort | Built, each one run |
| Markers, Guides, Scopes, Subtitles | Built, tested |
| NarrativeFlow | Built, tested. A chapter from Narrative Studio (Compile > Make NarrativeFlow), its words timed by listening to the voice, with karaoke, word colour or a box on the word being said, and over other artwork with no background. Sent again, it is brought up to date |
| MP4, PNG frame, PNG sequence, WAV | Built, tested; the MP4 matches the preview |

## Themes Library

Default, Bismuth, Cosmos, Summer, Disco Elysium and Cutting Room (the dark editing theme). All built and looked at.

## The app

| Part | State |
|---|---|
| Timeline, preview, project, properties | Built, tested |
| Playback | 25 fps held at 1280 × 720, with a key and cleaner on. Larger sizes not measured |
| Saving, opening, undo, safe mode, reload keeping work | Built, tested |
| Agent Backdoor | The app's tools for agents tested. A conversation with a signed-in agent not tried |
| Fix Captions | Built, tested, in a packaged copy too. English only |
| ElevenLabs: Change Voice, Generate Sound Effect, Credit Cap | Built, tested against a pretend ElevenLabs. Not tried with a real account |
| Versions and Changes | Marks seen working. Going back a version not tried |
| Installer, app icon | Not built |

## Waiting on a decision

The app's name, Mediabunny (more kinds of file), the licence.
