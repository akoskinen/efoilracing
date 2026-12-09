# Brief for taking over eFoil Racing

You are continuing Antti Koskinen's eFoil racing simulator. The previous session stopped after writing the handoff, not after fixing the map. Read [docs/ROADMAP.md](docs/ROADMAP.md) before you change code. It has the file map, the current control mapping, and the decisions that are already closed. This note is the assignment. The roadmap is the detail.

## Start here

```bash
git fetch origin cursor/mast-sheet-cb0f
git checkout cursor/mast-sheet-cb0f
git pull
python3 -m http.server 8081 --bind 127.0.0.1
```

Open http://127.0.0.1:8081/. There is no build step. Tests are `node --test *.test.js`.

Stay on `cursor/mast-sheet-cb0f`. That is pull request #82, based on `cursor/globe-map-cb0f` (#80), which is based on `cursor/rail-turn-cb0f` (#79). `main` does not have the chase camera, the rail turn, or the globe. Do not branch from `main`, and do not retarget these pull requests onto `main`.

Antti tests by pulling that branch and reloading in Safari, with a trackpad. Tell him the branch name when something is ready to try. A headless Chrome check missed both globe bugs below. Verify the map in Safari.

## What is already in good shape

Leave this alone unless a bug in it is reported again.

- Rail turn: Shift or a stick click, including a press held through upright. Rail spray, a thicker wake, and ripples. See `railTurn.js`.
- Mast spray leans with the mast and climbs halfway from the water to the underside of the board at full speed. Droplets stay visible until they hit the water, then leave a ring that fades in about a second. They do not bounce off the board. See `chaseSpray.js`.
- The pink ghost uses the same spray, tinted. A replay of your own lap stays white.
- The globe can be dragged and thrown, pinch-out zooms in, and closer zooms ask for sharper Esri tiles. Imagery stays Esri. One course on a marker flies straight in and the mesh loads when the flight lands. Several layouts on one spot open a list.

[docs/MILESTONE-6.md](docs/MILESTONE-6.md) describes an older flat map. The screen is the globe in `globe.js` now. Do not "restore" that note.

## Do this next: the dive into a course

Scroll direction and the dead first zoom landed in `2f2e223` (Antti, with Claude). Do not flip the wheel sign again, and do not remove the zoom floor.

- A plain wheel uses `atlas.view.zoom - dy * 0.0024`. On a Mac trackpad with natural scrolling, swipe up is a positive `deltaY` and zooms out. Swipe down zooms in. Pinch is unchanged (`ctrlKey`, `zoom - dy * 0.008`).
- The world view rests at zoom 2.35, but the camera already stops pulling back around zoom 3.6 to 4.7, depending on canvas height. Zoom spent below that drew the same picture, so the first scrolls looked dead until a marker dive climbed past it. `clampViewZoom` / `farthestZoom` in `globe.js` hold the view at that floor. `drawAtlas` lifts an idle view up to the floor once the globe has drawn.
- Wheel events in the first 450 ms of a flight (`ATLAS_WHEEL_GRACE_MS`) are treated as trackpad momentum and do not cancel the flight. A later wheel still sets `atlas.anim = null` and takes over.

Antti should confirm those two in Safari. The open globe work is the flight itself.

**The flight from the planet down to the chase view is a cut, and it misbehaves as you get close to a course.** This needs a real pass on a track, in Safari, not a screenshot of the world view. The end state is one camera from orbit all the way to chase, same water, same board. Today `diveToPreset` animates the globe, then `selectTrack` swaps to the ride renderer. **T** leaves chase by tilting up to a top-down picture and only then opening the globe.

When the camera comes in to about a 5 km radius over a course, show a dialog asking whether to race the nearest track. That dialog is not built. A single-course marker still flies straight in today.

Do not rebuild the chase camera while you are only tracing the close-in weirdness. The one-camera milestone below is how the seamless flight should be built.

## Then: one camera, board at real size

The top-down views draw a different board at a different size. Remove that. Chase, race zoom, the middle overview, and the 5 km overview should be the same view. Move the camera. Do not swap renderers or board scale.

- `CRAFT_DRAW_SCALE` is `2`. The Lift X mesh in `chaseBoard3d.js` is authored at that 2× scale (1 unit is 1 metre at 2×). Make the board 1:1, and change every stance, spray, and wake length that multiplies by that constant in the same change. A 1:1 board with 2× spray will sit off the mast.
- `cameraIsFlat()` draws a flat marker through `withWorldMarker`. `boardViewBlend()` eases between that marker and the 2× mesh. Both go away. The mesh is the board in every view.
- The **Z** cycle in code is chase → race zoom → **1 km** → 5 km → chase. Antti described the middle stop as **2 km**. Ask him which altitude that stop should be before you change `ZOOM_STOPS`. Do not rename 1 km to 2 km on your own.
- The planet-to-chase move above is this same camera pulled out, not a second system.

## Then: gamepad camera

Current mapping is in `racingPad` and `pollPadButtons` in `engine.js`. Either stick steers. Either stick click is the rail turn. L1 and R1 switch boards only while the customizer is open. Triangle cycles **Z**.

Build this:

- Left stick steers. The right stick leaves the lean path.
- Right stick orbits the camera and sets its altitude. That pose stays as the chase view.
- Right-stick click (button 11) returns to a default chase **20 m behind and 5 m above**. That is not today's fast pose in `CHASE_DEFAULTS` (15 m behind, 8.4 m above). Left-stick click (button 10) stays the rail turn.
- L1 zooms in, R1 zooms out. L1 and R1 are the customizer's board switch today. Keep that shortcut while the customizer is open, unless Antti says to drop it.

## How to work

- One milestone at a time. The seamless planet-to-chase flight is the next thing to ship. The scroll direction and the zoom floor are already in. Leave them.
- Antti's words for the goal matter more than a comment in the code when the two disagree.
- HUD controls have to work with a finger, not only a mouse. New overlay controls need a large hit target and the same tap binding the existing chrome uses.
- Commit on `cursor/mast-sheet-cb0f` and push so he can pull. Say what to try, in Safari.
