# Continuing development

Handoff written 9 December 2026. On 10 December 2026 the whole stack was merged into `main` (`194dfe8`), so `main` is the branch to check out if you pick this up on another account. [CLAUDE.md](../CLAUDE.md) is the short brief for the next session. This file is the detail behind it. Pull the branch, then serve the repo and reload. There is no build step.

```bash
git checkout main
git pull
python3 -m http.server 8081 --bind 127.0.0.1
```

Open http://127.0.0.1:8081/ for the simulator and http://127.0.0.1:8081/designer.html for the designer. Bind IPv4. `localhost` on this machine has been flaky over IPv6.

Tests are plain Node, no install:

```bash
node --test *.test.js
```

## Which branch has what

Everything below is in `main` now. `main` is served by GitHub Pages at https://akoskinen.github.io/efoilracing/, so a push to `main` goes live. Cut new work from `main` and open pull requests against it.

The stack that was merged, for history:

| Branch | Pull request | Base | What landed |
|---|---|---|---|
| `cursor/rail-turn-cb0f` | #79 | `main` | Rail turn (Shift or stick click), rail spray, rail wake, rail ripples |
| `cursor/globe-map-cb0f` | #80 | `cursor/rail-turn-cb0f` | 3D satellite globe, markers, flights into a course |
| `cursor/mast-sheet-cb0f` | #82 | `cursor/globe-map-cb0f` | Mast spray that leans with the mast, droplet rings, globe drag/zoom, planet-to-chase flight, real-size board, gamepad camera, this note |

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

## Globe zoom, as of `2f2e223`

Antti landed this with Claude on 9 December 2026. Leave the sign and the floor alone unless a Safari check shows they are still wrong.

A two-finger swipe **up** zooms **out**. A swipe **down** zooms **in**. Pinch out still zooms in and pinch in zooms out.

The plain-wheel line in the canvas `wheel` listener is `atlas.view.zoom - dy * 0.0024`. On a Mac trackpad with natural scrolling, swipe up is a positive `deltaY`. A pinch is a wheel with `ctrlKey` and uses `zoom - dy * 0.008`. `deltaMode` 1 is scaled by 16 and mode 2 by the canvas height, then `dy` is clamped to ±140. `zoomAbout` in `globe.js` keeps the point under the cursor put, and it clamps through `clampViewZoom`.

The idle globe looked dead for a different reason than a swallowed wheel. `ATLAS_WORLD` sits at zoom 2.35, and the camera already stops pulling back near zoom 3.6 to 4.7 (it depends on canvas height, see `farthestZoom`). Every tick spent below that drew the same picture. A marker dive climbed past the floor, which is why zooming seemed to start only after a click. `drawAtlas` now lifts an idle view up to `clampViewZoom` once the globe has drawn, so the first scroll moves the earth.

Wheel events in the first 450 ms of a flight (`ATLAS_WHEEL_GRACE_MS`) are treated as trackpad momentum and do not set `atlas.anim = null`. A later wheel still cancels the flight and takes over.

Still worth a Safari pass: the listener returns unless the atlas is open and `atlas.globe !== false`, and it is bound on the canvas only.

### Planet to chase is one flight

Landed with Claude on 9 December 2026. Antti checked it in Safari on 10 December: the hand-over feels right.

The globe and the ride camera share one number: ground metres per screen pixel at the middle of the screen. A flight eases the logarithm of that number on a single sine curve (`flightAt` in `engine.js`, about 600 ms per e-fold, 2.6 to 8 s in all). Above the seam the globe draws it. Below the seam the ride camera does.

- The seam is a straight-down view `SEAM_VIEW_M` (5 km) across. The earth is flat to well under a metre over 5 km and both renderers use Esri Web Mercator, so the globe and the ride draw the same picture there. `drawAtlas` brings in the ride's 0.32 wash as the globe comes down, so the brightness does not step.
- Down (`startDive`, marker or the 5 km question or **T** on the globe): the globe pans to the start position first, done 70% of the way to the seam, then goes straight down. At the seam `landFlight` loads the course if needed, closes the atlas, and `stepRideFlight` drives the ride camera. It tips forward and turns to the board's heading as it descends, and it ends exactly on the chase pose (`currentChasePose`). The board stays drawn. The course intro (gates, buoys, racing line) starts once the camera has landed.
- Up (**T** in a ride, `startLift`): the reverse. The camera flattens and turns north by 85% of the way to the seam, centred on the rider, while the course and HUD fade. `liftToGlobe` opens the globe at the same picture and the same curve continues out to the planet. The hand-over waits until the globe has its tiles (`globeTilesReady`), up to four times the seam height, so the screen does not go dark.
- While a flight is in the ride part, **Z**, pinch stops, and **T** are ignored. On the globe a click does nothing during a flight. A drag or a wheel (after `ATLAS_WHEEL_GRACE_MS`) still takes over.
- The Helsinki city mesh fades out between 1.2 and 3 km of eye height (`SHORE_FADE_FROM_M`, `SHORE_FADE_TO_M`). From higher up it was only coarse tiles cutting the water, and the globe it climbs into has no mesh. This also applies on the 5 km Z stop.
- The pale grey sea with dark shapes on some Helsinki bays is Esri's winter photo (sea ice) at z12 to z15, on the globe and in the ride alike. It is not a rendering bug.

The 5 km question: once the globe's view is within `ATLAS_RACE_RADIUS_M` (5 km from the middle to the nearest edge) of a listed course, a dialog asks "Race <name>?" with **Race** and **Not now**. **Race** flies in from where the globe is. **Not now** is remembered for that course until the view zooms back out past twice the radius. One marker that is a single course still flies straight in, as decided.

The ride part is the follow camera driven along a path. Since the milestone below, that is the one camera every view uses, and the board is the real-size mesh the whole way down.

### Other globe limits worth knowing

- The globe camera now comes down to about 13 m (`NEAREST` in `globe.js`), not 1.02 earth radii (127 km). Every tile sits on the unit sphere and is drawn coarse to fine with no depth test (`renderOrder` is the zoom) and back faces culled, so a finer tile always covers the coarser one and the far side never paints over. Each tile's vertices are stored relative to its own centre to keep float precision at a few km. The ocean sphere at radius 0.94 is drawn first. `unprojectLatLng` uses the stable near root and `projectLatLng` only rejects points behind the eye; both used to give up below a few km.
- Mercator imagery stops near ±85°. Each polar tile closes the pole with streaks of its own edge colour, and one cap per pole (`polarCap`) fades in over them from 85.05° to 86.6° in the average colour of the z=2 tiles' edge row. The pole is one even surface, not a photo, and no longer a pinwheel of wedges. The view itself stops at ±85° latitude.
- The view's `zoom` is a Web Mercator zoom, which means a lower camera at higher latitudes. Anything that moves the view's latitude keeps the camera's height instead (`zoomAtLat`), and the zoom floor is the farthest camera height (`farthestZoom`), not `GLOBE_ZOOM_MIN`. Before this, turning the earth toward a pole zoomed in.

### Globe gestures (12 December 2026, waiting for Antti's check on iPad and iPhone)

- Pointer events alone drive the globe. On iPad and iPhone the touch-event handler (`touchControls.handleAtlasTouch`) also ran and rewrote `atlas.pointers` with touch ids, so panning and pinching stalled whenever it won the race. It now only runs in a browser without pointer events.
- Gestures hold the ground, like Google Earth. One finger keeps the earth point it went down on under it (`placeAt` in `globe.js`). Two fingers keep the point between them under their midpoint while the spread sets the zoom, so a pinch pans and zooms at once. A finger landing or lifting restarts the gesture from where things are (`atlasGrabStart`), so lifting one finger of a pinch keeps panning. When the point cannot follow (off the earth, or round the limb), the earth turns by the finger's movement and picks up a new anchor.
- The racing-thumb check (`contactsAreViewPinch`, both fingers in the middle half of the screen) no longer applies to the globe. It still separates a pinch from two thumbs in the ride.
- A finger whose lift was never seen is dropped when the next gesture's first finger lands (`isPrimary`), and a lift is always forgotten even with the globe closed.
- A flick keeps the earth turning (`throwVelocity` / `coastView`, decay time constant 0.55 s). A new drag, pinch, wheel, or flight clears that spin.
- At most 4 new tile textures go to the GPU per frame (`UPLOADS_PER_FRAME` in `globe.js`), coarse first, and tile images are decoded (`img.decode()`) before they count as loaded. A pinch across a zoom level used to receive dozens of tiles in one frame and Safari decoded and uploaded them all at once, which froze the gesture.

### Ride frame cost on phones (12 December 2026)

The ride dropped frames on an iPhone while a Mac was fine. The CPU time of a frame was small (about 3 ms on a Mac), but a frame made about 5,000 to 7,000 canvas `stroke()` calls and 1,500 `arc()` calls, nearly all in `drawWake`: one per wake segment, hull crest, tip and rail line segment, and droplet ring. iOS pays a fixed cost per stroke. The board shadow also used `ctx.filter = 'blur(3px)'`, which Safari runs as an extra pass every frame for every lifted board.

- `drawWake` opens a batch (`beginWakeBatch`) and closes it (`flushWakeBatch`). `strokeSlimWake` and `strokeWakeRing` add to a `Path2D` per colour, alpha (40 steps, `WAKE_INK_STEPS`) and width, and touching segments join into one polyline. Callers set the colour with `setWakeInk(rgb, alpha)`, not `ctx.strokeStyle`. Outside a batch, each call still draws on its own.
- `strokePolylineUntil` (racing lines) groups segments whose perspective width is within 8% into one path (`addWorldLineSegment`, `strokeWorldLineBuckets`).
- `drawBoardShadow` has no blur. Its radial gradient already fades to nothing.

A ride frame is now about 65 strokes, at most about 90 in turns. To measure again, count `CanvasRenderingContext2D.prototype.stroke` calls per frame in the page.
