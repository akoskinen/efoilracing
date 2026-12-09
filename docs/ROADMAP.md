# Continuing development

Handoff written 9 December 2026, on branch `cursor/mast-sheet-cb0f`.
That branch is the tip of the stack and the one to check out if you pick this up on another account. [CLAUDE.md](../CLAUDE.md) is the short brief for the next session. This file is the detail behind it. Pull the branch, then serve the repo and reload. There is no build step.

```bash
git fetch origin cursor/mast-sheet-cb0f
git checkout cursor/mast-sheet-cb0f
git pull
python3 -m http.server 8081 --bind 127.0.0.1
```

Open http://127.0.0.1:8081/ for the simulator and http://127.0.0.1:8081/designer.html for the designer. Bind IPv4. `localhost` on this machine has been flaky over IPv6.

Tests are plain Node, no install:

```bash
node --test *.test.js
```

## Which branch has what

The work is stacked. Each pull request is based on the branch under it, not on `main`.

| Branch | Pull request | Base | What landed |
|---|---|---|---|
| `cursor/rail-turn-cb0f` | #79 | `main` | Rail turn (Shift or stick click), rail spray, rail wake, rail ripples |
| `cursor/globe-map-cb0f` | #80 | `cursor/rail-turn-cb0f` | 3D satellite globe, markers, flights into a course |
| `cursor/mast-sheet-cb0f` | #82 | `cursor/globe-map-cb0f` | Mast spray that leans with the mast, droplet rings, globe drag/zoom, this note |

`main` does not have the chase camera, the rail turn, or the globe. Do not start from `main` if you want the current sim.

Older notes: [MILESTONE-5.md](MILESTONE-5.md) (geo camera, streaming tiles, session ghosts) and [MILESTONE-6.md](MILESTONE-6.md) (the earlier flat world map and its 6 s flights). Milestone 6 is history. The map the rider sees now is the globe in `globe.js`, and several things in that note no longer match the screen.

## Where to look

| File | What it owns |
|---|---|
| `engine.js` | Physics, the Z camera cycle, the globe session (`atlas`), gamepad, wakes, when spray is drawn |
| `globe.js` | The unit-sphere earth, drag, coast, zoom-about-cursor, which satellite tiles to ask for |
| `chaseCam.js` | Chase camera distances and the first-person pose |
| `chaseBoard3d.js` | The Lift X mesh. The file header records the 2× scale |
| `chaseSpray.js` | Mast, rail, and wing-tip spray, and the rings droplets leave on the water |
| `railTurn.js` | The extra lean past 55°, the tighter radius, the rail spray amount |
| `trackSchema.js` | Track JSON, geo origin, saved tracks, session CSV and GPX import |
| `index.html` | The page, the world-map HUD, the dialogs |
| `lib/three/` | Vendored three.js. Do not add a bundler for it |

The sim is static files. Tracks are JSON in metres. A geo track adds a lat/lng origin and a rotation so the same layout sits on Esri World Imagery. Imagery is Esri the whole way, on the globe and on the water under the rider. Attribution stays on screen.

## Open: the world globe

The globe is in, and it is not behaving the way it should. These are the bugs to fix before treating the map as done. Test them in Safari on a trackpad. That is the machine they were found on. A headless Chrome check is not enough, because the trackpad sign and the "zoom does nothing until a click" bug did not show up there.

### Trackpad scroll is backwards

A two-finger swipe **up** currently zooms **in**. A swipe **down** zooms **out**. It should be the other way: swipe up zooms out, swipe down zooms in, the way Google Earth does.

Pinch is the part that already matches: pinch out zooms in, pinch in zooms out. Leave that alone unless a check shows it flipped too.

The handler is the `wheel` listener on the canvas in `engine.js` (search for `zoomAbout`). A plain wheel does this:

```js
atlas.view.zoom + dy * 0.0024
```

A pinch arrives as a wheel with `ctrlKey` and uses the opposite sign (`zoom - dy * 0.008`). The comment above those lines says a positive wheel, called a swipe down, zooms in. On the trackpad that was tested, swipe up is the gesture that zooms in, so the plain-wheel sign does not match the gesture. Flip that sign and check the result in Safari. Do not assume Chrome's `deltaY` is the same sign. `deltaMode` 1 is scaled by 16 and mode 2 by the canvas height, then `dy` is clamped to ±140. Zoom is applied with `zoomAbout` in `globe.js` so the point under the cursor stays put.

### Zoom does nothing until a marker dive is interrupted

Zooming the earth only starts working after a click on a yellow marker, and then only once the trackpad interrupts the zoom that click started.

What the code does today:

- The wheel listener returns immediately unless the atlas is open, it is not concealing, and `atlas.globe !== false`. `atlas.globe` is not set up front. `drawAtlas` sets it from the globe render each frame. A frame where the globe did not draw stores `false`, and every later wheel is ignored until a frame draws again.
- The listener is on the canvas only. Safari often does not deliver wheel events to a canvas until that canvas has been clicked.
- A click on a single-course marker calls `diveToPreset`, which starts `startAtlasFocusAnim`. The first wheel that gets through sets `atlas.anim = null` and `atlas.spin = null`, which aborts that flight and then changes the zoom. That matches the report: the zoom "starts" by interrupting the dive.

The fix has to make a wheel change the zoom on an idle globe, with no marker click first, and it has to leave a deliberate flight alone unless the rider is actually taking over. Check both the `atlas.globe === false` gate and whether the canvas has focus.

### The dive into a course is not one camera

Coming closer to a course does odd things. This needs a thorough pass on a real track, not a screenshot of the world view. The end state is one smooth move from the planet all the way down to the chase camera, with the same water and the same board the whole way.

Today it is two renderers and a cut:

1. The globe is its own three.js scene (`globe.js`), blitted into the 2D canvas.
2. Choosing a course runs `diveToPreset`. That animates the globe view to `atlasEffectiveZoomForTrack` (the ride camera's effective zoom, around the 160 m race view, not a fixed z12).
3. When that animation finishes, `onDone` calls `selectTrack` and closes the atlas. The course mesh is loaded only then. The frame after that is the ride renderer, which starts in chase view, not on the picture the globe just showed.
4. Leaving a ride with **T** does the reverse in pieces. `openAtlas` eases a pitched chase camera up until `cameraIsFlat()`, then `launchAtlasFlight` zooms that top-down picture out to the globe.

A proposed step on the way down, not built: when the camera comes in to about a 5 km radius over a course, ask with a dialog whether to race the nearest track. Today there is no such question. A marker that covers one course flies straight in. A marker that still covers several layouts of the same spot opens the list, and the flight starts only after a choice. Tracks with no coordinates stay under **Layouts**.

### Other globe limits worth knowing

- Coarse tiles are faceted. The ocean sphere sits at radius 0.94 so those facets do not show the ocean through the land. Finer tiles are drawn slightly proud of coarser ones so they win the depth test. If diamond holes come back, that radius and the per-zoom tile radius in `globe.js` are the place to look.
- Mercator imagery stops near ±85°. Each polar tile adds a flat fan to the pole using one rim texel, so the Arctic and Antarctic are a solid colour wedge, not a photo. That is acceptable until the camera is actually over the pole.
- Drag follows the pointer, and a flick keeps the earth turning (`throwVelocity` / `coastView` in `globe.js`, decay time constant 0.55 s). A new drag, pinch, wheel, or flight clears that spin.
- Tile requests step up with zoom: a z=2 shell of 16 tiles stays on, and two finer levels are added around the view, capped so a frame does not ask for a huge set. Esri World Imagery, `z/y/x`.

## Milestone: one camera, board at real size

The top-down views are a different drawing of the board, at a different size. They should go. Chase view, race zoom, the middle overview, and the 5 km overview should be the same view engine. The only change between them is where the camera sits.

### What the code does now

`ZOOM_STOPS` in `engine.js` cycles:

**chase view → race zoom → 1 km → 5 km → chase view.**

**Z** goes that way, **Shift+Z** the other way, and a pinch on the ride follows the same stops. The HUD label is the *next* stop, so "Z · race zoom" means the current view is chase. At the 5 km stop, pinching out further opens the globe.

The middle stop in code is **1 km** (`id: 'km1'`, `meters: 1000`). The milestone as described says **2 km** and 5 km. When this is built, decide whether that middle stop moves from 1 km to 2 km. Do not rename it silently.

`CRAFT_DRAW_SCALE` is `2`. The chase mesh is drawn at twice life size. `chaseBoard3d.js` says the glTF is authored that way: 1 unit is 1 metre at the 2× chase scale, for a 1.60 × 0.60 m deck, 85 cm of mast, and a 45 cm front wing. Stance lengths in `engine.js` (`MAST_M`, `BOARD_LENGTH_M`, and the rest) are already multiplied by that 2.

When the camera is flat (`cameraIsFlat()`), `drawCraft` does not draw the mesh. It draws the old flat board marker through `withWorldMarker`. `boardViewBlend()` eases the length and beam between that marker and the 2× mesh as the pitch changes, so the board grows or shrinks instead of popping. That blend is the "different scale" to remove.

Race zoom is an edge dead-zone follow camera. Chase eases behind the rider and turns with heading. Under about 10 km/h the wide tilt stays. From there to 45 km/h the camera closes in and tips forward. The numbers for that blend live in `CHASE_DEFAULTS` in `chaseCam.js`: at the slow end, 80 m up and 90 m behind; at 45 km/h, 8.4 m up and 15 m behind. **V Camera** edits those and saves them in the browser.

### What to build

- Draw the board at 1:1. The glTF comment and every stance length that multiplies by `CRAFT_DRAW_SCALE` have to change together, including spray and wake offsets that use the same scale. A 1:1 board that still emits spray at 2× will look detached from the mast.
- Delete the flat marker path and `boardViewBlend`'s size mix. The mesh is the board in every view.
- Keep one camera. Chase, race zoom, the middle overview, and 5 km are positions and tilts of that camera, eased, not a swap of renderer or of board scale. The globe should be the same camera pulled out, so the planet-to-chase move in the section above is this milestone's other half, not a separate system.

## Milestone: gamepad camera

The pad already steers and throttles. The camera is still the **Z** cycle, plus Triangle, which calls `cycleZoomStop`. The right stick does not orbit.

### What the buttons do now

Standard mapping, in `racingPad` and `pollPadButtons` in `engine.js`.

| Control | Index | Now |
|---|---|---|
| Left stick X | axis 0 | Lean. The larger of the two stick X values wins |
| Left stick Y | axis 1 | Unused |
| Right stick X | axis 2 | Also lean. Same path as the left stick |
| Right stick Y | axis 3 | Unused |
| L2, R2 | buttons 6, 7 | Throttle. Either one, and it has to be held |
| Left stick click | button 10 | Rail turn, same as Shift |
| Right stick click | button 11 | Rail turn, same as Shift |
| Triangle | button 3 | Cycles the camera like Z |
| Square | button 2 | Opens board customization |
| L1, R1 | buttons 4, 5 | While customizing a board, switch the board. While racing, they do nothing |
| D-pad up / down | buttons 12, 13 | While racing: ghost name, and keep or release the ghost. While customizing: move between settings |

Dead zone on a stick is 0.15 (`PAD_STICK_DEAD`). The face buttons are ignored while the globe is open (`pollPadButtons` returns immediately when `atlas.open`).

### What to build

- Left stick keeps steering. Take the right stick out of `racingPad`'s lean.
- Right stick orbits the camera and changes its altitude. The chase view stays at the pose that stick last set, instead of springing back to the speed blend on every frame.
- A click of that right stick returns the camera to the default chase view: **20 m behind the rider and 5 m above**. That is a new default. It is not the fast pose in `CHASE_DEFAULTS` (15 m behind, 8.4 m above). The left stick's click should stay the rail turn, since that is the Shift equivalent and the right stick is the one that just moved the camera.
- L1 zooms the camera in. R1 zooms it out. Decide whether L1 and R1 still switch boards while the customizer is open. Today that is the only thing they do, and the customizer would lose its pad shortcut if the new mapping replaces it everywhere.

The stick-click change is easy to get wrong: both clicks are the rail turn today. Moving only button 11 to the camera reset keeps the rail turn on the left stick.

## Already decided, leave it

These came up and were settled. Do not reopen them as part of the milestones above.

- Mast spray climbs halfway from the water to the underside of the board at full speed, not halfway along the 85 cm strut, and not up to the board. It leans with the mast and leaves from the trailing edge. Droplets stay visible until they hit the water, then a small ring fades in about a second. Droplets that would hit the board in a steep lean do **not** bounce. Rail spray and the wing tip are unchanged.
- One marker that is a single course flies straight in, and the mesh loads when the flight lands. Several layouts on one spot that still share a marker open the list. Imagery stays Esri satellite.
- A rail turn can be committed before the lean crosses upright. Shift or a stick click held through the middle still counts.
