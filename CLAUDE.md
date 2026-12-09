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

## Do this first: the globe is still wrong

Three problems, in this order. Fix and let Antti try the first two before starting the third. They are written up with the code locations in the roadmap.

1. **Trackpad scroll is backwards.** A two-finger swipe up zooms in. It should zoom out. A swipe down should zoom in. Pinch is already correct: pinch out zooms in, pinch in zooms out. The plain-wheel sign is in the canvas `wheel` listener in `engine.js` (`zoomAbout`). Safari's `deltaY` may not match Chrome. Check the gesture, not the comment above that line.

2. **Zoom does nothing until a marker dive is interrupted.** Clicking a yellow marker starts a flight, and only a trackpad wheel during that flight starts changing zoom. An idle globe should zoom immediately. Look at the `atlas.globe === false` early return and at the listener living only on the canvas. A wheel that does get through currently sets `atlas.anim = null`, which is why interrupting the dive is what "turns zoom on."

3. **The flight from the planet down to the chase view is a cut, and it misbehaves as you get close to a course.** This needs a real pass on a track, in Safari, not a screenshot of the world view. The end state is one camera from orbit all the way to chase, same water, same board. Today `diveToPreset` animates the globe, then `selectTrack` swaps to the ride renderer. **T** leaves chase by tilting up to a top-down picture and only then opening the globe.

   When the camera comes in to about a 5 km radius over a course, show a dialog asking whether to race the nearest track. That dialog is not built. A single-course marker still flies straight in today.

Do not rebuild the chase camera while fixing items 1 and 2.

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

- One milestone at a time. The globe scroll and the dead zoom are the next thing to ship.
- Antti's words for the goal matter more than a comment in the code when the two disagree. The scroll direction is the example: the comment says swipe down zooms in, and on his trackpad swipe up zooms in.
- HUD controls have to work with a finger, not only a mouse. New overlay controls need a large hit target and the same tap binding the existing chrome uses.
- Commit on `cursor/mast-sheet-cb0f` and push so he can pull. Say what to try, in Safari.
