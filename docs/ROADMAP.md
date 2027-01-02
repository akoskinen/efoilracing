# Continuing development

Handoff written 9 December 2026. On 10 December 2026 the whole stack was merged into `main` (`194dfe8`), so `main` is the branch to check out if you pick this up on another account. [CLAUDE.md](../CLAUDE.md) is the short brief for the next session. This file is the detail behind it. Pull the branch, then serve the repo and reload. There is no build step.

```bash
git checkout main
git pull
python3 serve.py
```

Open http://127.0.0.1:8081/ for the simulator and http://127.0.0.1:8081/designer.html for the designer. Bind IPv4. `localhost` on this machine has been flaky over IPv6.

Tests are plain Node, no install:

```bash
node --test *.test.js
```

## Which branch has what

Everything below is in `main` now. `main` is served by GitHub Pages at https://sim.efoil.racing/ (the `CNAME` file sets the address), so a push to `main` goes live. Cut new work from `main` and open pull requests against it.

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
| `chaseBoard3d.js` | The Lift5 Laird 5'2 mesh. The file header records the 2× scale |
| `chaseSpray.js` | Mast, rail, and wing-tip spray, and the rings droplets leave on the water |
| `chaseWaves.js` | The water the board pushes around: a GPU wave simulation that follows the board, and the shading `chaseGround.js` lights the water with |
| `surf.js`, `surf-spots.json` | Breaking waves with a tube: the shape, the drawing, the sets, and where they are |
| `swellPanel.js` | The Swell slider |
| `foam.js` | White water close up: billows and the net that thin foam opens into, as one tile |
| `reef.js` | The seafloor under a surf spot, seen bent through the water, with the nets of light on it |
| `chaseWater.js` | The water's look: colour, sky reflection, glitter, ripples, and the blend to the photo at the shore |
| `chaseHills.js`, `hillRing.js` | The far hills behind the shore: a ring of terrain heights from 700 m to 32 km |
| `waterMask.js` | Turns map tiles into a signed distance to the shore |
| `venueScape.js`, `data/venues/` | Loads a course's water map and hills, or builds them in the browser |
| `tools/bakeVenues.mjs` | Makes the files in `data/venues/` for every shared course |
| `railTurn.js` | The extra lean past 55°, the tighter radius, the rail spray amount |
| `trackSchema.js` | Track JSON, geo origin, saved tracks, session CSV and GPX import |
| `highscores.js` | The leaderboard overlay: filters, columns, sorting, the save dialog |
| `keyFocus.js` | Whether a key press is meant for a text field or for the game |
| `backdrop.js` | The last picture of the ride, small, for the board setup and the leaderboard to blur behind them |
| `ghostPose.js` | Lean, ride height and missing speed for GPX and CSV ghosts, from their line and the rider model |
| `underwater.js` | The picture with the eye under the surface: the surface from below, sun shafts, the wave from inside, and the split at the waterline |
| `propeller.js` | The propeller: revs, folding and blur |
| `foilSetup.js` | The wings and propellers to choose from, what each does to the ride, and the "How it rides" bars |
| `foilShapes.js` | The wings' and the fixed propeller's shapes, built from measured outlines |
| `bubbles.js` | The air the wing tips and the mast drag down, seen from under water |
| `waveRide.js` | The rider's board on a breaking wave: the wall and ceiling, the air, landings, wipeouts, and the pumped jump |
| `rideHeight.js` | Ride height on the foil: seeded wobble, throttle-change spring, rail floor, speed by height, breach and touchdown |
| `countries.js` | Country codes, flags and names for the Representing column |
| `firstRide.js` | First visit to the World Map. After sound setup the guide shows keyboard and PS4 controls. Once the globe has drawn its tiles, **Let's GO!** starts the 12-second flight to SFT Munich. The guide introduces Munich during the flight and fades at the board. Using the map dismisses the invitation. `startPlace` decides where the sim opens: a link's course, else the one ridden last, else the World Map. |
| `soundCheck.js` | Silent startup checks and the sound permission dialog. A saved mute skips the checks until unmute. |
| `chaseTrail.js` | The long V wake behind a flying board, ghost or replay |
| `motorSound.js` | The motor: revs from trigger, speed and load, and the hum made from them |
| `waterSound.js` | [Ride audio](../assets/audio/README.md) follows board lift, camera elevation and lap start speed. M steps through music and commentary on and off |
| `realLaps.js` | Real laps from the eFoil Racing app: finding the course, fetching, cleaning the GPS |
| `simBoard.js`, `signIn.js` | Signing in with the app, sending laps to its Simulator board, reading that board; the sign-in window |
| `cloud.js` | The leaderboard and the track board on Cloudflare (`cloudflare/worker.js`), including the shared track library |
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
- Down (`startDive`, marker or the 5 km question or **T** on the globe): the globe pans to the start position first, done 70% of the way to the seam, then goes straight down. At the seam `landFlight` loads the course if needed, closes the atlas, and `stepRideFlight` drives the ride camera. It tips forward and turns to the board's heading as it descends, and it ends exactly on the chase pose (`currentChasePose`). The board stays drawn. The course intro starts once the camera has landed. Gates and buoys appear first, then the racing line traces over 20 seconds on every course.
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

Safari drops a `lineTo` on an empty `Path2D` (Chrome treats it as a `moveTo`), so the first batch cut gaps into the wake in Safari only. Every run in a batch now starts with an explicit `moveTo`.

The ground (`chaseGround.js`) had the globe's old problem: every tile that arrived went to the GPU in the same frame, and its texture cache deleted every texture not drawn this frame once it had 24 spare, so tiles at the edge of a turn were uploaded again and again. Loaded tiles now reach the ground at most `GROUND_TILES_PER_FRAME` (4) per frame through `promoteFreshTiles` (the coarser tile shows until then), and the cache keeps up to 96 spare textures for about 240 frames, least recently drawn first, with a hard cap at three times that.

On the Mac, Safari runs the ride at 60 fps from `127.0.0.1` and from the LAN address alike (checked by Antti on 12 December 2026). The slow moments were single long frames while tiles arrived and in the heaviest rail-turn spray.

Courses outside Helsinki with land around them were far slower (`saved_pmv9k5h8e1rds`: about 4 fps in Safari on the Mac, 8 fps on the iPad with `lift 89.6 ms`). This was older than the globe work. Two things fed each other:

- The ground shader divided by the depth, so a tile reaching behind the eye could not be drawn. `groundQuads` split such tiles up to six levels deep on the CPU: 143 map tiles became about 810 quads, and the set changed every frame as the camera moved.
- `liftGroundQuads` (the shore bank where there is no city mesh) then cut every one of those pieces into a grid of up to 36 × 36, looked up the land height at every point, and the renderer uploaded each piece on its own: about 670 uploads and 190,000 vertices a frame.

Now the vertex shader writes the same projection without the divide (`gl_Position = (2f·vx/W, 2f·vu/H, vd − 2·NEAR, vd)`), so the GPU clips at the eye and `groundQuads` returns one quad per tile. Each land tile is lifted once (`createLiftCache`, keyed by image, corners and texture window; reset when the land field, the course or ppm changes), at most `LIFTS_PER_FRAME` (4) new tiles a frame, and keeps a static GPU buffer placed by `u_shift`. Every other tile goes up in one `bufferData` per frame. In Chrome on the Mac at the iPad's canvas size, ground plus lift went from 12.3 ms to about 0.2 ms, and draws from 673 to 141 a frame. The start frame is identical to the old one to within rounding.

After that the iPad's Helsinki ride spent 15 to 16 ms a frame on `city`: the Helsinki mesh was rendered in its own WebGL canvas and copied into the game canvas with `drawImage`, and Safari on iPad waits for the GPU to finish the whole city before it can copy. The city canvas is now a layer on screen (`#shoreCanvas`, inserted between `#groundCanvas` and `#gameCanvas`, opacity for the height fade, hidden by `hideChaseShoreLayer` on frames that do not draw it, including the globe). Nothing was drawn into the game canvas under the city except the wash used when the ground has no WebGL. `?perf&shore=copy` brings back the copy for comparison. The 3D buoys (`lines`) and boards still copy the same way; they sit between 2D drawing, so they need more care.

Antti confirmed 60 fps riding at 48 km/h on the iPhone and the iPad on 12 December 2026.

With `?perf`, an inline script in `index.html` shows script errors and WebGL context warnings in a red box at the top, for devices without a console.

To measure on a device, add `?perf` to the address. A small meter at the bottom left shows frames per second, the worst frame, and the main-thread milliseconds of each part of the frame (sim, tiles, lift, ground, city, lines, wake, boards, hud; tiles and lift show only when the ground is drawn). Switches that leave one suspect out: `batch=0` (one stroke per wake mark, as before the batching), `wake=0` (no wake), `shore=0` (no city mesh), `decode=0` (tiles used without `img.decode()` first). Example: `?track=saved_pmsrzct6yfwbs&perf&shore=0`.

- Tile requests step up with zoom: a z=2 shell of 16 tiles stays on, and two finer levels are added around the view, capped so a frame does not ask for a huge set. Esri World Imagery, `z/y/x`.

## Publishing the shared tracks (12 December 2026, waiting for Antti's check)

The courses everyone sees on the World Map are a track library on the track board, so Antti can change them without a push to Pages.

- **How:** design and test courses locally, export them from the designer (Export → all saved tracks). Then, on the World Map, press Cmd-C then Cmd-E (Ctrl on other machines), the same chord as the leaderboard edit. A file picker opens (Safari may refuse it from a key press; the panel's **Choose file** button opens it too).
- **Check before publishing:** the panel says how many courses the file has, how many shared courses it replaces, how many of those will be gone, and which courses are skipped as invalid or without an id. Nothing is sent until **Publish**.
- **Token:** publishing needs the board's `WRITE_TOKEN`. The first publish asks for it and keeps it in `localStorage` `efoil_cloud_token`, the same key the leaderboard edit uses. A rejected token is forgotten, so the next try asks again.
- **Deleting laps** on the leaderboard (Cmd-C, Cmd-E, select, Delete) asks for the same token when the browser has none or the board refuses it (27 December 2026). The browser keeps it per address, so it stayed behind on the old one when the sim moved to sim.efoil.racing, and laps deleted there stayed on the shared board with only a small grey line to say so. The shared board goes first now; if it refuses, the lap stays here too. The app's real laps can't be selected.
- **On the board:** each course is its own row under its id (`PUT /tracks/:id`), because the worker takes at most 500 KB a request and the whole library is about 1.5 MB. The row `_library` holds the list of ids and is written last, so a half-finished upload never changes what riders load, and a course left out of the new file drops off the map. The worker did not change.
- **Loading:** `loadGlobalTrackLibrary` in `trackSchema.js` asks the board for `_library` and its courses (at most 5 s), and uses the bundled `efoil-tracks-2026.json` when the board has no library or cannot be reached. Until the first publish, every page gets a 404 for `_library` in the console; that is expected. Saved tracks on a device still sit on top of the shared ones, as before.
- Cmd and Ctrl key presses no longer reach the game keys, so Cmd-C does not open the board setup and Cmd-F does not go full screen.

## One leaderboard per layout (13 December 2026, waiting for Antti's check)

A lap time compares across every course with the same layout, wherever it was ridden. Antti's call: the dimensions of a course matter, its place does not.

- **Layout:** `layoutKey(track)` in `trackSchema.js`. The buoys in the order they are rounded, the side of each rounding, and the start and finish gates, measured in whole metres from the start gate. Place, map rotation, name, rider start and racing lines do not count. The default rounding equals the same rounding written out. In the bundled library: Race Days Heathrow, Martinchel and Template share one layout, and all four Official Speedtracks share another (since 27 December 2026; before, three of them had a wrong order).
- **Leaderboard:** `highscores.js` gathers this device's laps and the cloud laps of every registered course with the layout (one `/laps?track=` request per course, so the worker did not change). A lap is still saved under the course it was ridden on.
- **Place:** when a layout has more than one course, the board says "Same layout at …" under the title, and each lap shows its place before the date: the part of the course name after the last " - " (`coursePlaceLabel`).
- **Ghosts:** a lap from another copy moves onto the course being ridden by the difference of their start gates (`layoutOrigin`). Copies are not rotated against each other in metres; the map rotation is separate.
- **Real laps:** laps from Piet's eFoil racing app should come in the same way, matched to a layout by its dimensions. How the GPS track is lined up with the layout is still open: Antti is asking Piet whether he sends the gate and buoy GPS positions of each session, or the track already in metres from the start gate.

## Leaderboard columns (14 December 2026, waiting for Antti's check in Safari)

Antti asked for column headers and columns for the name, brand, the country a rider represents, the line distance round the course, average speed and top speed, with the rows scrolling sideways on a phone.

- **Columns:** # and Rider (with the place and date under the name), Brand (board under it), Representing (flag and country name), Line (metres), Avg (km/h), Top (km/h), Time (with On water or Simulator under it), Race. Every header except # sorts on tap; a second tap reverses it. Avg and Top sort fastest first on the first tap, the rest smallest or A to Z first. A lap with no value sorts last either way. The # is always the lap's place by time.
- **Layout:** `.lb-table` is a grid sized to its columns inside `.lb-scroll`, which scrolls both ways. The header row sticks to the top and the rank and rider cell (`.lb-lead`) sticks to the left, so a phone scrolls the numbers under the name. The source colour is the left edge of `.lb-lead`.
- **Line** is the lap's stored `distance`: the length of the recorded ghost in track metres (`calculateDistance`). **Avg** is that distance over the lap time, so it can differ a little from the in-ride average, which is a mean of frame speeds.
- **Top** is a new `topKmh` field: the fastest ghost frame when the lap is saved (`ghostTopKmh` in `cloud.js`). A lap saved before this, with a ghost on this device, gets it from the ghost.
- **Representing** is a new `country` field, an ISO alpha-2 code (`countries.js`). The save dialog has a picker under the name. The choice is kept in localStorage `efoil_country`; the first guess is the browser's region.
- **Worker:** `cloudflare/worker.js` stores and returns `top_kmh` and `country`. The live D1 table needs `cloudflare/migrate-2026-12-14-lap-stats.sql` first (two columns, and a backfill of top speed from stored ghosts), then `npx wrangler deploy`. Deploying the worker before the migration breaks saving and reading laps. Until both are done, cloud laps show Line and Avg but — for Top and Representing; laps from this device show theirs.

### Finger scrolling and the board setup's look (28 December 2026, waiting for Antti's check in Safari and on the iPad)

- The page cancels every finger drag outside a list of panels (the `touchmove` listener in `engine.js`), and the leaderboard was not on it, so only a wheel or trackpad scrolled it. `.lb-scroll` is on the list now. A new panel that scrolls has to be added there too.
- The leaderboard has the board setup's look: the ride or the globe where it stood, blurred, thin lines between the laps and no boxes, blue underlines for the filters. The board opens with the next frame, whose picture it takes (`wantsPicture`, `cover`), and the game pauses after that. If no frame comes within 0.4 s it opens on plain dark blue.
- The header and the rider column stay put with nothing behind them, so the same picture is drawn twice more (`.lb-strip`) between them and the cells that slide under. The header's own cells are cut at the rider by `cutHeader`.
- The picture now has the city or town in it too, which the board setup's lacked (`pictureLayers` in `engine.js`).
- On a phone on its side the headings over the filters go, to leave room for the laps.

## Keys on the iPad (28 December 2026, waiting for Antti's check with the Magic Keyboard)

On the iPad only **B** worked. The first rail turn by thumb flips a hidden switch for the buzz (`haptics.js`), Safari left the focus on it, and `engine.js` took any INPUT with the focus for typing. The leaderboard's own listener didn't look, so B went on working. Now the buzz gives the focus back, and `keyIsForField` in `keyFocus.js` counts only fields that take text. A slider keeps the arrows, Home, End and the page keys and leaves the letters to the game. Any new key listener should ask `keyIsForField`, never the tag name.

## Minimal ride HUD (13 December 2026, waiting for Antti's check in Safari)

Antti's words: the race should be the focus, and the UI as minimal as possible. He chose this from mockups after two busier designs (big "Racing against" headline, coloured pills, a big red R) were too large and too colourful. Keep it small and mostly white and blue.

- **Riding mode:** while the board moves (over 4 km/h) and the mouse has been still for 2.5 s, `body.hud-riding` fades out the top-left group, the top-right links and the scrubber. Only the meter, the Pegasus, the board's name tag and the canvas stay. The Pegasus shrinks to 65% toward the top of the screen, its top edge fixed (`transform-origin: 50% 0`), and grows back when the menu returns. Moving the mouse, a scroll, a click off the course, an open menu or panel, a pause, the globe, a replay or slowing down brings everything back (`updateHudRiding`, `hudIsBusy`, `wakeHud`). Touches on the course steer, so on a phone stopping is what brings the menu back.
- **Beside the lap time:** your best lap ever on the left, and on the right the ghost's name with its lap time, or during a lap how far behind (yellow, +) or ahead (green, −) you are (`updateMeterSides`).
- **Top right:** every link, in the same blue monospace: C, N, T, F, then P Show Path · V Camera · Z next stop, then Design a track · Edit track. **Z** is a link now (`#zoomBtn`, `updateZoomButton`); the faint "Z · race zoom" text under the Pegasus is gone. The name of the stop you reach still flashes there for a moment after a press.
- **Top left:** "vs Handle 58.91 · #1 Martinchel", then **G Next lap: Handle ▾**. G or a tap opens the choice: a pinned ghost (leaderboard lap or loaded file), each racing line with a ghost, My latest lap, My best lap, then Load file… · Export. `ghostFollow` is `latest`, `best` or `pinned`; `keepCurrentGhost` is still the flag the rest of the code reads and is true exactly when a ghost is pinned. My best lap is the fastest ever, see "My best lap". The leaderboard's Race passes `sourceNote` ("#1 · Martinchel") for the line under the name. Pad d-pad down steps through the same choices.
- **Replay:** **R** opens a small menu, see "Milestone: the group replay". The race ghost is held aside (`replayHeldGhost`) and comes back when the replay ends.
- **Scrubber:** a thin line with a play glyph under the Pegasus, only while a ghost is loaded and the menu shows.
- **Your laps:** a DOM list under the ghost group (`renderLapList`), lap number and time only, older laps fading, scrollable. A tap opens one lap's distance, top, min and average speed. It keeps the last 30 laps of the course (`MAX_LAPS_KEPT`), numbered from the first. The canvas lap telemetry is gone.

### Smooth playback (26 December 2026)

Antti saw the replay jerk, and the camera with it. A saved lap is about 200 points. Played straight from them, the board changed speed by up to 0.5 m/s at the points, and by 14 m/s at the hole that `sampleGhostFrames` left before the finish.

- `lapPath.js` prepares a lap once, when it is first played: it fills holes, evens out the time of each point by the distance and the lap's own speed (within about a second, the start and the finish stay), and lays a cubic spline through all of it. Lean, height and pitch run between the points without going past them.
- On a recorded test lap the biggest change of speed between two frames is now 0.05 m/s. The board is at most about 0.5 m from the raw points, right after a hang, since the hang is spread out.
- Saved laps are spread evenly up to the finish now, one point each 0.3 s at least, up to 400.
- After a frame of more than 0.1 s the replay's clock waits, as the camera does, and `updateFollowCamera` takes a slow frame in the usual small steps. A 0.2 s hang used to shift the board 87 cm in front of the camera, now 1.5 cm.
- Under water every board has its own trail, also when the board itself is behind the eye or too far off to see. With 20 riders the boards take about twice as long to draw as before (6.5 ms on Antti's Mac, still 60 fps); not measured on the iPhone.

## Milestone: wave simulation (14 December 2026, waiting for Antti's check in Safari)

Antti asked for water that looks like water: the stroked wave fans and the bead line behind the hull were "not the most beautiful effects", and the whitewash should come from the middle of the tail. Three.js `Water`/`Water2` were ruled out: they replace the satellite water with their own surface, render the scene twice for the mirror, and their ripples do not react to the board. Branch `cursor/wave-sim`, stacked on `cursor/wake-start`.

- **The simulation** (`chaseWaves.js`): a 512 × 512 grid of 15 cm cells (77 m a side) follows the board on the GPU, in the ground renderer's own WebGL context. Each cell holds a height, a vertical speed and foam, in half-float textures, stepped 60 times a second (at most 3 steps a frame). The wave equation at 1.5 m/s plus a spring back to level (`WAVE_OMEGA`) makes the V wake, the crests trailing it and the bow wave appear by themselves; the V narrows as speed rises. The square scrolls by whole cells as the board moves, and its last 24 cells soak waves up instead of bouncing them back.
- **What pushes the water** (`waveInput`, `pushWaveSources` in `engine.js`): the hull while it is on the water and moving, the mast once flying, and the low rail when it is in. The ghost does the same, and a replay uses the replayed lap. Pressures and foam rates are `HULL_WAVE_PRESS`, `MAST_WAVE_PRESS`, `RAIL_WAVE_PRESS` and the `*_FOAM_PER_S` constants.
- **Foam** is laid across the back half of the hull, from the middle of the tail, and where a wave gets steep. It spreads a little, halves every 2.5 s, and breaks into lace as it thins.
- **Shading** (`WAVE_GLSL`, called from the ground fragment shader after the dark wash): sky reflected off each wave face minus what flat water would reflect, a sun glint, a little light on faces toward the sun, then foam. Slopes are drawn 2.2 times steeper than simulated (`WAVE_SLOPE_GAIN`) so waves a few centimetres high still read from the chase camera. Only water (height 0) is shaded, and the effect fades out over the square's outer 12%.
- **Retired while the sim runs:** the stroked hull wake fan (`drawHullWake`), the rail ripple strokes (`drawRailRipple`) and the broad bead-line wash on the water. The 15% mast, tip and rail hairlines and the droplet rings stay. A GPU that cannot render to half or full floats gets no sim, and the old strokes come back (`wavesSimulated()`).
- **Not done yet:** droplets landing do not ripple the sim (they still draw rings). Waves near the shore can run onto flat land that has no height. Check the frame rate on the iPhone with `?perf`: the sim is one 512² pass a frame, and every water pixel near the board reads the grid five times.

## Milestone: real water (23 December 2026, waiting for Antti's check in Safari)

- **Where the water is** (`waterMask.js`): one byte a cell, 128 at the shore, more on water, less on land and piers. Near map 1024 cells of 2 m, far map 512 cells of 24 m. The outlines are OpenStreetMap's, through OpenFreeMap vector tiles (Overpass refused most requests). The Helsinki city mesh and the shore bank use the same maps to drop what floats on the water; the separate coastline download in `chaseShore.js` is gone.
- **The shading** (`chaseWater.js`): three drifting layers of one ripple texture. Its blue channel keeps the steepness that mipmaps blur away, so far water gets rougher instead of flat and does not shimmer. Rough Fresnel (Bruneton) and sun glitter (Cox and Munk). A face leaning away from the eye mirrors the horizon, not the zenith; the zenith made the hull wake royal blue.
- **Per place**: `tint` (water colour) and `shoalM` (how far out the photo shows through, 24 m if unset) in `data/venues/index.json`.
- **Hills** (`chaseHills.js`): terrain from the AWS terrarium tiles, 192 directions by 30 distances, with the earth's curve. Drawn after the sky and before the ground. The rings are fixed round the course, so the hills stay flat near the rider (`hillClearM`: 600 m, more the farther out they ride). Without that, a ride past 700 m went under the mesh and its green covered the sky (Antti saw it east of Herttoniemenranta, 23 December 2026).
- **Wash and haze**: the dark wash is 6 to 12% near the water instead of 32 to 42%, and the haze starts at 250 m.
- **Missing imagery**: Esri sends a grey picture where it has no sharp photo (all of Bodrum was grey up close). Tiles are asked for with `blankTile=false`, which answers 404, and the next coarser tile is used.
- **Cost**: uncapped in headless Chrome on Antti's Mac, 3.8 to 3.9 ms a frame against 3.5 to 3.9 on `main`. Not measured on the iPhone yet.

## Milestone: Menton town

Antti, 23 December 2026: "Build the town". A venue with `town: true` in `data/venues/index.json` has `<id>-town.bin`, `<id>-town-near.jpg` and `<id>-town-far.jpg`.

- **Data.** `tools/bakeTown.mjs` reads IGN's Géoplateforme (no key): LiDAR HD ground at 2 m and surface at 1 m, BD TOPO outlines, BD ORTHO photos. Open licence (Licence Ouverte 2.0): name the source and a date. The layout is in `townFile.js`: a 12 m height grid over 4 km, a 3 m grid over the old town and the course, whose edge takes its heights from the coarse one so there is no crack, then the buildings.
- **Heights.** Roof edge and ridge are percentiles of the scan inside each outline, not BD TOPO's own figures. Woods lift the ground to their tree tops. Land patches under 700 m² are sunk, because the scan caught boats. A bell tower is the part of a church roof that stands well above the rest.
- **Drawing.** `chaseTown.js` builds two meshes once, in metres round the venue (503k triangles, two draw calls); a zoom or a turned course only changes their matrix. The ground stops at the waterline in the shader. Roofs use the ground's photo. Walls get a palette colour per house and shuttered windows, which average out with distance instead of shimmering.
- **Canvas.** `setup()` in `chaseShore.js` makes the city canvas with antialiasing for a town and without it elsewhere, so it is made anew when the ride changes between them.
- **Fallback.** If the files fail, the OSM extract and its boxes come back.
- **Limits.** BD TOPO stops at the Italian border. Fronts are invented. No boats or rocks yet. Trees and the filmed old town came on 29 December 2026, see "Milestone: Menton from the film".

## Milestone: no gaps, a clean crest, still wind

23 December 2026, branch `cursor/ocean-sound`, from three things Antti saw at Peniche with the camera high.

- **White wedges.** Tiles reach about 520 m from the board, and the far hills' mesh began at a 700 m circle round the venue. From out at sea neither covered the space between, and the sky showed. The mesh now has a flat disc in the middle. In a low ride it skips everything within 380 m of the eye (`u_skip`), where the tiles always reach, to save the pixels; from higher up it is drawn whole. Where it is flattened round the eye it asks the water map what is sea, so fewer coarse hills lie over the water. Seen from 400 m a green wedge can still show where the coarse hills meet the sea (Cascais).
- **Dark line on the crest.** Two causes. The lip's rows, folded up on the crest before it throws, let no light through (`glow` fixes it). And the crest was drawn as thin water with the sky behind it even when looked down on, which showed dark water; that now fades out as the view tips down, until the wave throws.
- **Jumping white patches.** They are the wind: ruffled water catches the light, smooth water does not. Their offset was borrowed from a ripple layer that wraps every 61 m, scaled down, so they jumped at each wrap and slid a little with every camera move. `gustOffset` gives them their own. Measured with the clock stopped, the picture now changes evenly from step to step, moving and zooming.
- **Flickering spray at the beach.** Each drop's place in its life is the running time divided by its life, and the life went by the wave's height, which dies down over the last metres. Dividing a large time by a shrinking number ran through hundreds of lives in seconds. It goes by the wave's full height now (`u_surfFull`), as do the lip's foam strings, and the spray thins out as the wave lies down. Measured frame by frame on a 30 m wave, the change in the spray used to rise from 4 to 9 there and now stays about level.

## Milestone: real laps from the app (24 December 2026, waiting for Antti's check)

Piet's eFoil Racing app has a server the sim may read: `https://api.efoilracing.nl/api/sim/v1`. `GET /layouts` gives the official courses, `GET /layouts/{code}/laps` their approved real laps, `GET /laps/{ref}` one lap as a ghost. No login or key.

- **Piet's rules.** Never store what is read and never copy it to our board; ask again each time, uncached, so a withdrawn lap is gone. Show the name exactly as given. Never show a real lap as a sim lap or the other way round. At most 240 requests a minute from one address (opening the board makes up to 12).
- **Finding the course.** A layout has its own metres from buoy 1. `matchLayout` turns and shifts it onto our course by the buoys (within 1 m) and checks that our start line lies on the official one. Which side each buoy is passed is not compared. The four Official Speedtrack courses fit within 3 cm.
- **Cleaning the GPS.** In 7 of the first 8 laps the receiver's clock steps back 0.04 to 0.08 s now and then while the positions run on, and one lap (26.475) has a second track woven in, about 2.7 m off. `ghostFromFrames` evens the clock by the distance and the measured speed, drops the strays, and averages over 0.1 s. The first and last frame and the official time stay exact. The ghost's speed then agrees with the measured one within about 7% (18% for one moment in one lap).
- Lean and ride height come from `ghostPose.js`, as for any GPS ghost.
- The list has no distance or top speed, so the rides of the ten fastest laps are looked up for those columns and dropped when the board closes.

**The address.** The sim is at sim.efoil.racing. In Squarespace, where efoil.racing's DNS is, `sim` is a CNAME to `akoskinen.github.io`; the `CNAME` file in this repo does the rest. Take neither away without the other. Old akoskinen.github.io/efoilracing links are sent on with their path and `?track=` or `?data=`. A browser keeps saved tracks, name, setup and swell per address, so those start afresh on the new one. The track publishing token has to be entered again too.

The board's settings go up to 80 km/h. Challenges need one fixed board to be fair.

## The wave badge: laps from the water

Branch `cursor/water-check`, 1 January 2027. Antti replayed a real lap against a simulator lap and couldn't tell from the name tags which was which. The green check stays the mark of a signed-in rider, for both kinds of lap. A lap ridden on the water also has a blue badge with waves (Antti's pick from three).

`lapMarks.js` has both shapes and says who gets which. The leaderboard shows them as SVG, `drawNameTag` draws them on the name tags in a replay, on the race ghost and in the shared picture. Where the rider's column is narrow the words give way to the icons, so the name isn't cut. The time's column still says "On water".

## A paused replay stops the water

Branch `cursor/underwater-pause`, 1 January 2027. Antti paused a replay under water, and the trails behind the wing tips and the propeller went on ageing until they fell apart. The spray had stopped with the replay, but all of the water went by the computer's clock.

The water has its own clock now, `waterClock.js`. `gameLoop` moves it on once a frame, and not while a replay is paused, scrubbed or over (`timeStandsStill`). The swell, the ground and underwater shaders, the reflections, the buoys and the bubbles all read it. With the eye under water, a moment picked while paused gets the 13 s of trail that led up to it, laid from the lap's own path. Crossing the surface while paused makes no splash, since it would hang before the eye.

Measured on a paused replay: under water 17% of the picture changed in 6 s before, nothing now.

## Milestone: a fair leaderboard

Branch `cursor/fair-leaderboard`, 1 January 2027. In the simulator a rider can do a hundred laps a day, and each of them had a row.

| Period | Signed in | Guest |
|---|---|---|
| 24 hours | every lap | the fastest |
| 7 days | the 5 fastest | the fastest |
| Season (calendar year) | the fastest | the fastest |
| All time | the fastest | the fastest |

- **Rows.** `leaderRows` in `lapRules.js`, used by `listed` in `highscores.js`. A real lap and a simulator lap of the same rider don't push each other out. Days count back from now. The app gives only the day of a lap, so that whole day counts (`dayOnly`). The editor (Cmd-C, Cmd-E) still lists every lap.
- **Riders: All, Signed in** filters out the guests. Laps from the water count as signed in.
- **Names.** `POST /names` says which name a guest would get, and the save dialog shows it under the name. Saving the lap takes it. Names are compared without capitals and extra spaces (`nameKey`, one copy in `lapRules.js` and one in the worker). A signed-in rider's name is theirs even if a guest had it first. A cleared browser loses its names, and signing in is the cure.
- **What the board keeps.** A guest's faster lap replaces the slower ones before it. A slower one after it stays a week, so it can show under 24 hours and 7 days, then goes unless it is the season's fastest. The clearing runs when that guest saves a lap on that course. Laps in a shared replay are marked when the link is made (`POST /laps/keep`) and stay. Laps of signed-in riders all stay for now: who they are can't be checked until the app's server gives an anonymous rider ID.
- **Older laps** have no `rider_id`, so nothing clears them away. They count as guest laps, grouped by name.
- **Room.** `GET /laps?most=6` sends at most six laps of each rider, except for 24 hours and in the editor.
- **Columns.** A long place name used to stretch the rider's column and push the time out of sight. It wraps now (`contain: inline-size` on `.lb-who`), and an upright phone shows rider, time and Race side by side.
- **Tablets** have a **B Leaderboard** link, since without a keyboard there was no way to it but Replay. Held upright, the links keep clear of the Pegasus.

## Milestone: signing in, and the app's Simulator board (29 December 2026, waiting for a test with Piet)

Piet's "first working loop": sign in with the app, ride, see the lap on the Simulator board. `simBoard.js` talks to the server, `signIn.js` is the window, `simBoard.test.js` tests both sides of the talk with a stand-in.

- **Sign in** (top-right links, first in the phone's menu) asks for a code at once. A computer shows it as a QR code, a phone as a button to the app, a tablet both. The rider says yes in the app; the sim asks every 2.5 s, and at once when the page comes back to the front. Signed in, the link is the rider's name, and the window shows their best on each board and **Sign out**.
- The secret behind a code is kept in memory only. The key the server gives lasts 30 days and is kept in this browser (`efoil_app_key`). It goes to the app's server and nowhere else. A 401 on any call means it is over: it is forgotten.
- **Every clean lap on an official course is sent** the moment it is finished, whether or not it is saved in the dialog, as Piet asked. The dialog says what came of it: the place, that an older best still stands, or why the server refused it. Laps with a hit or a missed buoy, and laps ridden signed out, are not sent. A lap that met an ended key waits for signing in again from the dialog.
- `lapFrames` sends 20 frames a second in the layout's metres, run out to exactly 0 and the lap time. The layout's version comes from `GET /layouts` each time.
- **The board** is "eFoil Racing board" under Source on the leaderboard, only on the app's courses and only while Piet has it switched on (`sim_board`). It is everyone's one fastest simulator lap, so it is not mixed with our own laps. Its laps can be raced and replayed, on their own wings when our names for them are recognised (`setupFromText`). Never stored, never copied to our board, never deleted from here.
- The server takes a key only from sim.efoil.racing, the old github.io address and this computer (localhost, 127.0.0.1). A phone on the home network can't sign in to Antti's own copy.
- The app version that can say yes to a code isn't in the stores yet. Until then the link opens a page that says to update.
- **Piet's first test inside the app, 29 December 2026** (iPhone 15 and iPhone Duo): signing in, saving laps and the board work. Changed after it on `cursor/piet-points`: the save dialog offers the signed-in name, and the name typed before comes back after signing out; on a phone the window only says "Say yes in the eFoil Racing app."; one silent second try before "Couldn't reach eFoil Racing."; the designer fills a phone held sideways, with its buttons, figures and windows clear of the island and the home bar.
- **The app's Close button, 30 December 2026** (branch `cursor/app-close`). Sideways it lies on the top edge of our picture. Piet's rule: it is never hidden, but the page may say where it sits, `{ v: 1, type: 'close', x: 0..1, small: true }` between the safe edges, and without `x` it goes back to its usual place (96 px left of the middle). `appClose.js` measures what the open panel shows on the top edge and picks the nearest free place, as the word or, in a narrow gap, as the small cross. It looks five times a second, sends only changes, and stays put while its place is free. In an ordinary browser it does nothing. A new full-screen panel in the simulator goes into `openPanel` at the end of `engine.js`.
- In the app our own Close on the leaderboard, sign-in and share windows says **Back**, since the app's Close beside it leaves the simulator. In the designer the row of buttons ends before the cross at the right (`body.in-app`). Checked in headless Chrome with a stand-in for the app at three sizes; the iPhone app that listens waits for its next App Store release, Android later.
- Marti's Track is our Race Days course. Our side names the side the rider passes on, the app's names where the buoy is, so `right` here is `left` there.

- **The rider's own real laps** (branch `cursor/own-real-laps`, 31 December 2026). Signed in, the leaderboard also lists the rider's own approved laps from the water (`GET /me`, `fetchOwnLaps` in `simBoard.js`), to race and replay. A lap comes to everyone only when its rider turns on "Share my laps with the simulator" in the app (Settings, Privacy, Simulator; iPhone 1.11.0). One that isn't shared says "only you", is asked for with the rider's key (`/me/laps/{ref}`) and never goes into a share link. `withOwnLaps` puts the two lists together by the lap's id. They are asked for each time and kept nowhere, like the shared ones. Under On water, a rider who is signed out is told to sign in to see their own. Not marked in the list: a shared lap that is one's own.
- The shade behind the rider's column kept the width of the list before (All, then On water on a phone) and hid the start of the times. It follows the column now.

- **The country** (branch `cursor/app-country`, 31 December 2026). Antti, signed in, was offered "United States": the dialog only knew the last country picked in that browser, or guessed from its language, and a Mac in American English says US anywhere. Piet added the profile's country to `GET /me` the same day. It is kept with the key and gone after signing out, and "" means the profile has none, so the dialog says "Not set". A country picked in the dialog goes before the app's until signing out or until it is changed in the app (`picked`). It only matters for our own board: the app's Simulator board always takes the profile's. Without a sign-in, American English no longer counts as the United States unless the clock is on American time (`guessCountry`).

**Next, in Piet's order:** the Share button for a challenge link and opening with `?challenge=`, ghosts on the gear of the real ride, running challenges.

## Milestone: speed on touch screens (28 December 2026, waiting for Antti's check on the iPhone and iPad)

Antti: on the iPhone and the iPad the ride seems really slow. Four reasons, all measured in the game:

- **The lens.** Nothing sees more than 106° along the screen's longer side, and a phone reached that at 82% of the usual lens upright and 91% sideways, where a desktop gets 72%. `CHASE_LENS_TOUCH` goes to 62% and 112°.
- **The height.** The iPad had the desktop's camera, almost 6 m up. `CHASE_TABLET` rides at about 3 m, and `CHASE_PHONE` a little lower than before.
- **A swipe.** It holds the camera where it is at every speed. On a phone at rest that was 8 m up, and the ride after it looked half as fast. The slow pose is now nearly the fast one.
- **The glide back from the tour**, on every device. After the flight along the racing line the camera follows with a slow 0.9 s until it is within 1.5 m of its place, and with the board riding it never got there: it stayed 21 m behind at 48 km/h instead of 14 on a desktop. Now that ends after 2.5 s (`INTRO_BACK_S`).

How fast the water crosses the lower part of the picture at 48 km/h, as screen heights a second times a constant: iPad 1.03 to 1.99, iPhone upright 1.51 to 2.07 (0.76 to 1.79 after a swipe at rest), sideways 1.48 to 2.03. At 10 km/h it is a little more than twice as fast on all of them. The desktop's camera and lens are as they were.

A camera saved in the V panel but never moved off the old start follows the new one (`ownChase`). The flight along the path has its own height (`tourPose` in `pathTour.js`). Touch screens skip `CHASE_SURF`: they are low already.

## Milestone: the speed lens (24 December 2026, waiting for Antti's check)

**Since 26 December 2026 the lens is wide all the time.** Antti liked it as it was at top speed and wanted the feeling of speed from the start.

- `CHASE_LENS`: 0.72 of the usual lens in chase, at every speed. `wantLens` in `engine.js` closes it only for race zoom, the overviews and the way up to the globe.
- The start on a desktop was seen from 80 m up and 90 m behind, closing in until 45 km/h, which was the other half of the slow start. `CHASE_DEFAULTS` starts at 10 m and 19 m now, and stands closer still with the wide lens (about 6 and 12). A V camera saved with the old far view follows (`CHASE_FAR`). The phone and the surf spots had their own low start already.
- At 25 km/h the water crosses the lower part of the picture more than five times as fast as before.
- The flight along the path before a ride is higher (`tourPose` in `pathTour.js`), or the course would rush by.

What follows is how it was for the two days before.

The sense of speed was muted at high speed. Two reasons: the lens was fixed, and the follow lag lets the camera fall back with speed, from 15 m behind the board to 24 m at 60 km/h, which slows the water in the picture again.

- **The lens.** `speedLens(kmh)` goes from 0 at 35 km/h to 1 at 60, easing in and out, and follows about 0.6 s behind (`LENS_TAU`). `lensAt` turns it into a focal length: 0.78 of the usual one when fully open, 58° to 71° from top to bottom on a desktop. The longer side of the screen never sees more than 106°, past which things stretch at the edges, so a phone held sideways opens less.
- **The camera moves in** as it opens (`dolly`, `wide` in `chaseFraming`), along its line to the board, so the board keeps its size and its place. The closer the camera already is, the less it moves; a first-person eye stays put.
- **Measured** (how fast the still water moves across the lower part of the picture, against the fixed lens): 12% faster at 45 km/h, 29% at 52 and 43% at 60 on a desktop, 28% at 60 on a phone upright, 11% sideways. The board is the same size to a few percent.
- **Fitted to today's speeds** (26 December 2026). Antti found the ride slow again. The numbers above were for the pro boards, 52 to 59.5 km/h; the standard setup tops out at 48, where the lens was 52% open. Now it goes from 28 to 48 km/h, to 0.72 of the usual one (75° top to bottom on a desktop), and the camera moves in a little more (`dolly` 1.5). At 48 km/h with the pad's camera, 20 m behind and 5 up, the water crosses the lower part of the picture 54% faster than the day before, as fast as it did at 59.5. The board looks about 10% bigger.
- It follows the speed over the ground, so it opens on a wave too, and a replay uses the replay's speed. A flight up to the globe closes it on the way.
- `?lens=0` keeps the fixed lens and `?lens=2` opens it twice as far.

## Milestone: the Swell slider and sets (24 December 2026, waiting for Antti's check)

Antti asked for a slider from 1 to 30 m at every place, waves that come in sets with the first the smallest and the third and fourth the largest, and the wave's height as a number under the Pegasus.

- **How real sets go.** Measured in simulated ocean swell (random waves with a JONSWAP spectrum, 12 to 16 s, thousands of sets). In the sets that go the way Antti described, the waves average 57, 75, 90, 90 and 71% of the biggest. A set is mostly 4 or 5 waves and one comes about every 16 to 20 waves, with waves of about 40% in between. In real sets the biggest wave can be any of them.
- **In the game.** `SET` in `surf.js`: 57, 75, 92, 100, 71%, then one low wave of 40% as the lull, much shorter than a real one so nobody waits minutes. The third and fourth swap at random and every wave but the biggest varies by 5% (`surfShare`). The place's `heightM` is the biggest wave; `w.full` is this wave's own. All waves of a swell run at the same speed, as waves of one period do, so they never catch each other up.
- **The slider.** `swellPanel.js`, on the S key and in the phone's menu. A choice is kept per place (`swellPicks`) and wins over `?swell=` once the slider has moved (`askedSwell`). `stepSea` lets the water settle for 0.6 s, swaps the swell, and at a surf spot puts the rider back at the lineup, since the break has moved. A lake says that no swell gets in.
- **Near the shore.** `shoreShare` in `swell.js` limits how high the swell can stand by the distance to the shore. The old rule flattened a high swell over ten times its height, so sliding up made a course near land calmer.
- **The number.** `stepWaveNow`: "This wave" is `surfHeight`, the highest place along the crest now, so it falls as the wave runs out. "Incoming" is the same for the next wave (`surfNext`), so it climbs as the wave builds: at Nazaré from about 4 m to 13 m over 20 s. It showed the final height at first; Antti wanted to judge that from the wave, as in real life.
- **Leaving a wave.** Going over the top, the board lost up to 0.7 m/s in one frame as it left the water: its speed away from the face was dropped. The level part is kept now (`leave` in `waveRide.js`), and jumps go as high as before.

## Milestone: Nazaré

Praia do Norte with its big peak, the cliff with the fort and the red lighthouse, Sítio and Nazaré, and the wind turbines on the hills (24 December 2026).

**The wave.** `SHAPES` in `surf.js` holds the two kinds of wave. `tube` is Peniche, unchanged to the last number. `peak` has a face about twice as long, steep only near the top. The crest falls on the face `reach` out and `drop` down and runs to the bottom as an avalanche (`spill`): foam that spreads with the time since it broke and tumbles on the way. There is no tube (`cover` is 0, `surfCeiling` is null) and no reef under it. Each wave's peak stands up to `shiftM` to one side (`surfShift`), so `w.off` belongs in anything that places a wave. `sideM` is how far the wave reaches along the crest before and after breaking. `inM` is how far its own height moves the break.

**The land in the waves' picture.** The town used to be a canvas over the water, and it was switched off at surf spots because it showed through the waves. `chaseLand.js` draws it in the ground's WebGL context: tiles, then land with depth, then the lifted sea (tested against the land), then the waves, which keep that depth. It uses the same near plane as the waves; change both or neither. It fades out from 1200 to 3000 m like the rest. `venue.land` turns it on. That context has no antialiasing.

**The data.** `tools/bakeTown.mjs` takes its data from `tools/townSources.mjs`: IGN in France, and in Portugal the DGT laser scan (2 m, ETRS89/TM06), OpenStreetMap outlines and the DGT aerial photo of 2018. The heights need an account at cdd.dgterritorio.gov.pt, so they are fetched by hand into the cache folder:

```bash
node tools/bakeTown.mjs 39.606_-9.089 <folder with the MDT-2m and MDS-2m files>
```

Per venue in `index.json`: `near` moves the fine 3 m grid (over the headland here), `style` 1 is whitewash, `skip` drops a building by name, `marks` adds blocks, towers and lighthouses, `rocks` adds rocks the scan left out, `filmed` is the filmed cliff (next milestone), `turbines` is [east, north, foot, hub, rotor] in metres. The lighthouse goes from 43 to 52 m, so its red lantern stands on the filmed fort's roof.

**Painted.** Where the ground is steep, `cliffRock` replaces the photo with the filmed rock's texture (`CRAG_GLSL` in `chaseRock.js`), in paler and rustier layers, wet at the waterline. The photo's hard shadows on slopes become rock too, and its sea on ground that is dry in the scan becomes sand.

- **Start.** `surfLineup` puts the rider behind the break at both spots, scaled by the wave's height, and `lineupWait` keeps the board there until the first power. On a desktop the camera waits 7 m up (`CHASE_SURF`), so the wave is in the picture.
- **Height.** 15 m unless the player or the address asks for another. `heightM: 15` is also the size the spot's other numbers are written for: change that and every size changes shape. To change only the usual height, set `usualM`, as Peniche does. Ridden by autopilot at 30 m: 35 s on the shoulder, up to 102 km/h. Right under the peak the white water throws the rider.

## Milestone: the filmed cliff

Branch `cursor/nazare-cliff`, 27 December 2026. Nazaré's lighthouse rock, the fort, the sea stacks and the south wall as far as the overhanging tip are models built from the drone film Antti shared. Waiting for Antti's check in Safari and on the iPhone.

- **How it is made.** Apple's photogrammetry turns 150 and 130 stills into two models, which are fitted to the 50 cm laser scan (0.6 and 0.8 m off it in the middle case) and baked. Steps, commands and settings are in `tools/rock/README.md`. The models themselves, 195 MB, are in `~/Sites/efoilracing-backups/nazare-rock/`, not in the project.
- **Drawing.** `chaseRock.js` holds the file format and the shader, `chaseLand.js` draws it before the ground, about 115,000 triangles. The film was shot under cloud, so its picture has no shadows. How much sky and sun each corner gets is worked out in the baking, with `SUN_DIR`. If that ever changes, bake again.
- **Where the film shows sea, mist or foam** instead of rock, the baking marks it (`film` 0) and the shader puts plain rock there, a seamless square from the same film. The same square covers every other cliff at Nazaré.
- **The old ground** is left out where the rock stands (`runs` in the file, `cellsUnder`). If the rock doesn't load, the measured ground stands there as before, without the fort.
- **The sea at its foot.** `filmed.sea` in `index.json` is the area where `bakeShore.mjs` brings the sea up to the rock, or the low shelves are painted as sand.
- **A strip of sea across the cliffs.** At a surf spot the swell's surface had its near plane at one pixel and the land at half, so water up to twice as far off as a cliff was drawn over it. They share one now (`u_fanNear` in `chaseGround.js`).
- It adds 4.6 MB, loaded only at Nazaré.
- Antti confirmed that the film's images may be public on the live site (27 December 2026).

## Milestone: the sound of the sea

Branch `cursor/ocean-sound`. `createOcean` in `waterSound.js` plays it and `oceanSound`, `surfSoundLevel` and `lipBooms` in `engine.js` feed it. Waiting for Antti's check in Safari and on the iPhone.

- **Beach and swell.** Two loops, set by `oceanMix`. The beach fades with the eye's distance from the shore (`shoreDistance` in `venueScape.js`). Swell makes its noise where it breaks, so that loop is nearly silent out from the shore however high the sea is. Both fade from 60 m to 400 m of eye height. They load the first time the sea can be heard, so a lake never downloads them.
- **The first crash.** `surfLandings` in `surf.js` says when and where each lip hits the water. The sound leaves then and is heard when it has covered the distance to the eye at 343 m/s, measured afresh every frame, so riding away from it makes it later. The hit sits 0.25 s into the recording, after the rush of the falling lip, so it starts that much early. `lipBoom`: close by it plays as recorded, with the hit standing out; from 400 m further off it plays at 0.8x, duller and heavier but still loud. A bigger wave is louder and deeper.
- **By wave height.** Antti found the crash too powerful on small waves and named the steps: 1 m short and gentle, 2 m slightly louder, 5 m louder, 10 m and up loudest. `CRASH_DB` in `waterSound.js` holds the loudness at those heights and blends between them. The bass and the length of the rumble grow with it, so 1 m is a slap and 5 m already booms. A wave asked for at 10 m comes in at 8 to 10, so 8 m (`FULL_M`) is the whole recording.
- **The crashes after it.** `lipSections` picks random moments while the wave breaks along the crest, and plays each crash at the widest piece of lip landing about then, so it matches the picture. Antti heard the first version as a steady beat, because the crest's lumps come at even distances. The number and loudness go by the wave's height: about one on a 1 m wave, two or three at 2 m, four at 3 m, five or six from 10 m. Up to about 4 m each one is softer than the last; a big wave goes on pounding.
- **Uneven waves.** `surfStart(p, i)` is when wave `i` throws: up to 15% of the time between two early or late, less for giants so they never overlap. Nothing may assume `i * p.everyS`. The uneven gaps showed up an old one-frame stutter as a board left the back of a wave: one step could carry it past the end of the section's shape, where it was held back. `ride` in `waveRide.js` now goes the whole step.
- **The barrage.** `surfHeard`: nothing until the lip lands, then a roar from both ends of the white water that surges with each section, over quieter rolling foam, and dies away as the wave lies down. It is the swell recording slowed down, slower for a big wave. The old hull recording is the fallback.
- **Calm water.** `wallBetween` draws the line from the eye to the sound. A crest across it blocks up to 85% of the roar and the highs, and leaves only a thud of a crash. Measured 160 m out behind the 3 m break: 8 to 10 dB quieter between crashes than without it. From well above the wave the eye hears over it.
- One soft ceiling (`SEA_TOP`) holds crash and roar together, so a 30 m wave doesn't clip. All of it stops with M, on the globe and in a pause.

## Milestone: one true scale (23 December 2026)

Antti: fix the size so everything flows through scale, and audit what else it touches.

**What was wrong.** The course was laid out at the short side of the window over 160 px a metre: 6.25 in a window 1000 px high, 2.5 on an iPhone upright. Everything else (board, buoys, waves, hills, camera, fog, sound distances) used 4, because the check that should have joined the two came out as NaN and fell back to it. So a 1.6 m board was 1.02 m long against the course on a big Mac window and 2.55 m on the iPhone.

**The fix.** The course is laid out at 4 px a metre everywhere (`courseTransform`), which is what every size was tuned at and what the map photos are picked for. Race zoom gets its 160 m from the camera, like 1 km and 5 km. `movePxPerMeter` and `_geoPxPerMeter` are gone. `courseScale.test.js` measures every shared course.

**What the audit found, all measured before and after**

| | Before | Now |
|---|---|---|
| Board against the course, 1600 by 1000 / iPhone upright | 1.02 m / 2.55 m | 1.60 m |
| "1 km" and "5 km", 1600 by 1000 | 640 m, 3.2 km | 1,000 m, 5 km |
| Globe flight at the hand-over, 1600 by 1000 | the picture jumped 1.6 times | no step, up or down |
| Hills, houses and trees against their ground plan | 0.64 times on the Mac, 1.6 on the phone | true |
| Swell and waves against the coast | the same error | true |
| Side-on pass that still hits a buoy, Tuorinniemi | 0.82 m on the Mac | 1.3 m on the Mac, 1.2 on the phone |
| Turn commentary, 27 km/h at Tuorinniemi | never fired | fires at both buoys |

- The turn commentary needed the board to leave the buoy by 0.75 px a frame, so it depended on the window, the frame rate and the speed. It counts half a metre past the closest point now (`APEX_STEP_M`).
- The world's zero is the start, not the middle of the window. A resize or a turned phone leaves the wake where it is and rebuilds nothing.
- Lines in world pixels keep their screen width at race zoom (`worldMarkerScale`), and the flat buoy discs are the size of the buoy.
- Lap times did not change: the same autopilot covered 196.37 m in 26.2 s before and after. Only the buoy penalty is judged differently.
- **The sky fades out through a wave** (Antti, 23 December 2026: a hard line between green and blue on a 30 m wave). `SURF_FRAG` stopped letting the sky through at a set thickness of water; now it fades over the last metres (`sky_`), and thick walls glow less.
- **Spray belongs to the wave** (Antti, same day: the mast's spray went sideways). The drops were thrown over level, still water while the wave carried the board up and along. On a face `sprayOnWave` in `engine.js` now gives `chaseSpray.js` the water's lean, bend and own speed, and near a wave the drops keep their own height as the board climbs. The plume lies along the face behind the board and is shorter there, because the face curves up into it.
- **A breaking wave ends level at both ends** (Antti, 23 December 2026: a sudden drop halfway between 30 m waves). The section was cut off 9 heights behind the crest and 8 ahead of it, while it was still 0.23 m above and 0.59 m below the sea on a 30 m wave. Now it is level there (`NEAR_U` in `surf.js`), and a board gets on and off a wave on that level water (`SURF_ON`, `SURF_OFF`).
- **The sea runs to the horizon** (Antti, 23 December 2026: the water far out looked green). The tiles end about a kilometre out, and past them the far hills' mesh showed, which painted open sea as woods. Where the land is no higher than the water and the water map says water, `chaseHills.js` now draws the ground's own `waterFace`. Past the map's 6 km its edge carries on outwards.
- The chase camera keeps its metres. On a big Mac window the course now looks smaller and passes about a third slower, on the phone about 1.6 times faster. If it feels slow on the Mac, bring the camera closer rather than touching the scale.

## Milestone: riding the wall, jumps and wipeouts (23 December 2026)

`cursor/wave-physics`, on top of `cursor/breaking-waves`. Waiting for Antti's check in Safari, with the pad and on the iPhone.

Antti: the board got into odd positions on a vertical face and "sticks to the water surface like glue". The water was one height for each spot with its slope capped, so a wall past vertical had no right answer, and nothing let the board leave the water.

- **On the wave** (`face`). The board's place is a distance along the wave's section (`road`: flat water, wall, ceiling, edge of the lip), and steering works as if that curve were rolled out flat. The surface's own direction (`waveSurface`) gives the board its axes, so it can stand on the wall or hang from the ceiling. Water runs up the face and carries the board (`waterFlow`).
- **What holds it on.** The lift needed is speed squared times the bend of the path, plus gravity across the surface. Where that turns negative past `holdMs2` the wing slides out, and at 0.32 m the board is free. A bend tighter than the foil can turn costs speed. The lip's two sides meet at its tip and must not be averaged across it: that once threw the board up through the roof.
- **In the air.** Gravity, a little drag, and part of the spin it left with. The rider brings the board level and steering turns it. The height gauge shows the real height, in metres above 1 m.
- **Landing.** A wipeout above 9.5 m/s into the water, 55 degrees of tilt or 65 degrees crooked (`WAVE_TUNING`). The tube shutting on the rider is one too. The board tumbles, floats, rights itself after about 3.2 s in the water and is ready from a standstill.
- **The pumped jump** (`createPump`). Three squeezes 0.28 to 1.3 s apart, then a fourth past 96%, gives 3.4 to 4.6 m/s upward: about 1.1 m and a second in the air. Only on the foil, above 18 km/h, under 25 degrees of lean.
- **Timed laps** see none of it.
- **Drawing.** `craftPose` eases the axes and `ownCraft` hands them to `chaseBoard3d.js` (`axes`, `wingAt`, `water`), which can cut the board at any water plane, not just a level one.
- **The camera.** Under the lip the eye stays 0.55 m below it (`surfCeiling`) and out in the open middle of the tube (`wantEyePush`), because behind a board high on the wall there is solid water. `stepGaze` turns the look, not the place, when the board would leave the frame.
- **No jump at the edges** (Antti, 23 December 2026: a sudden push where the wave ends, with the trigger held). In a 1600 by 1000 window the board went from 34 to 52 km/h over the water there. Three causes. The wave and the air used 4 px a metre while the plain sea used the map's own scale (there is one scale now, see "Milestone: one true scale"). Boarding a wave skipped a frame of its travel (`lateM` in `board`). And the board took on the water's change of speed over a crest at once, as if it weighed nothing: now it keeps its way over the ground and its speed through the water changes (`drift`). The motor eases in within 5.4 km/h of what the trigger asks (`surfThrust`), not all or nothing.
- Known: nothing stops the board at the beach, and white water can wash it up on the sand.
- **A board leaning at a standstill** floated up to 70 cm over the water, outside a timed lap (Antti, 23 December 2026). `ownCraft` shifted the wing sideways along the leaned board instead of along the water, which only shows off the foil. `craftWing` in `waveRide.js` places it now. In the air and in a crash the rider's lean no longer moves it at all.

## Milestone: breaking waves and the tube (step 2 of the swell, 23 December 2026)

`cursor/breaking-waves`, on top of `cursor/swell`. Waiting for Antti's check in Safari and on the iPhone.

- **Where.** Supertubos, Peniche. `surf-spots.json` holds the places to surf. They are merged into the shared courses by `trackSchema.js` whatever library the live board has, so they are never published to it. No buoys, no gate and no laps there (`handleLapTiming` returns), so the leaderboard never sees a surf ride. `SURF_SPOTS` in `surf.js` says where the peak is, where the waves come from, how high and how often.
- **The wave** is one cross-section that depends only on `T`, the seconds since the lip threw at that point of the crest: it steepens, throws, holds a tube from about 0.8 to 2.5 s, shuts and rolls on as white water. The break runs both ways from the peak, so every place along the crest is at a different `T`, and that is the peel. Lengths are in wave heights and times go with the square root of the height, so 8 m is the same wave, slower and faster at once. The table is made once (`surfTable`) and used by the drawing (as a texture) and by the ride (`surfAt`), so the board is always on the water that is drawn.
- **Drawing.** `createSurfGpu`, after the swell fan in `chaseGround.js`, with its own depth. Lip spray and the splash where it lands are points. The city layer is off at a surf spot, because it is a canvas above the water and would show through a wave.
- **One sea.** The wave has no look of its own. `waterFace` in `chaseWater.js` shades level and leaning water alike (`waterShade` is the level case), and the wave rides on the swell, so its edge fades into the sea with nothing to see. Do not give the wave a colour, a ripple or a glint that the sea round it does not have. What `surf.js` adds is light through the lip, fine lines up the face, and foam. The section is rounded off along its own length (`soften`), and its normals are stored in 16 bits: 8 bits showed as rings in the tube.
- **The crest is never a line** (23 December 2026, Antti: it looked cut with a ruler). `crestRough` lifts and lowers it and `crestJitter` lets it throw a little early or late from place to place. The same sums are in the shader (`SURF_POINT`) and in `surfAt`, so the board stays on the water you see; `surf.test.js` checks they match. Before it throws, the crest feathers white.
- **The wing does not feel the lumps** (23 December 2026, Antti). `surfAt(..., deep)` is the wave without `crestRough` and `crestJitter`. `stepWingSea` in `engine.js` averages it over the wing's own size and follows it without jolts, and the rider's board is drawn at that level (`wingOffWater`) while the lumps pass under it, 45 cm at the most. The push, pitch and roll come from the same smooth wave. On the hull, off the foil, the board sits on the water as drawn. Along the crest the water jolts at about 8.6 m/s² and the board at 0.2.
- **White water** (`foam.js`). A tile made at start-up: billows on billows, with their slopes so the sun shades them, and the net of bubbles that thin foam opens into. The shader moves it as the water moves, with milky water under and round it: "lies" is still water, left behind the wave and drawn up the wall; "falls" is born at the crest and goes down with the lip, its place in the pattern being the moment it was thrown; "rolls" is two layers taking turns, so the front boils. Never pin foam to the wave: it then stands still on a falling lip (Antti, 23 December 2026). Do not go back to `waveNoise` for foam: its square cells, on lumps finer than the mesh, were the "white bricks". `lumps` must stay longer than the spacing of the columns.
- **Spray** (`DROP_VERT`). 6,000 drops and mist puffs a wave, half on touch, each worked out from its own number, with no state. The offshore wind tears them off the crest and carries them back over the wave (`WIND`). Where the lip lands (`FALL_S`) they burst up and ahead in jets, hardest in the first moment, and the rolling white water keeps throwing a few. White water has no hard outline: seen edge-on it frays (`sheer`).
- **The reef** (`reef.js`). Deep water shoals to 2.3 m along the same line the wave breaks on (`reefDepthAt`). `waterFace` bends the sight line at the surface and `reefSee` looks up what is on the bottom, so it swims with the ripples and stretches up the foot of a wave. The bottom is one tile of sand, coral and light nets made at start-up, used at several sizes. The real Supertubos breaks on sand; the reef is Antti's idea, for the look.
- **The ride** (`stepSurfRide`, `update`). Speed is the slope of the water along the heading minus the drag of the board or foil, and the motor only adds what its trigger asks for. That is why a wave carries the board with the motor off, about 28 to 46 km/h on the 3 m wave and over 50 on 8 m. Walls, white water and falls are in `waveRide.js` now, see "Riding the wall, jumps and wipeouts".
- **The camera** comes in to 5 m behind and 1.35 m up and looks down the line (`SURF_CAM`), and also when a wave stands between it and the board. A camera set with the pad is left alone. A board behind the lip shows faintly.
- **The clock** counts the seconds in the tube and keeps the last ride's time until the next tube.
- **Sound.** The hull recording slowed to about half speed (`SURF_ROAR`), by distance to the nearest white water.
- **Size.** `?swell=30` (or `?surf=30`) sets the wave height, 1 to 30 m. A bigger wave breaks further out in deeper water (`surfOut`, and the start moves out with it), runs in faster, comes less often, and its crest is longer (`wide`). The open sea outside grows with it (`surfSea`). A 30 m wave travels at 77 km/h, one comes every 27 s, and it carries the board to about 97 km/h with the motor off. The reef scales too, so it is too deep to see under a giant wave. On a tall wall the held camera keeps out in front of the crest (`alongWave`) and comes in closer when it cannot look over it (`surfRide.near`).

**The held camera.** `stepSurfHold` starts the hold when the board rides along the wave, and ends it 1.2 s after the board has left the wave (`SURF_LET_GO_S`), stopped, or the view has changed. The held direction is a compass direction, so turns no longer swing the view. Straight behind the board is often behind the crest, so it first eases to 85% of the way along the crest (`alongWave`); a direction set with the stick is kept as it is. A click on the right stick goes back to the view along the wave. What the stick did on the wave is dropped when the ride ends. `stepSurfOver` raises the camera, by up to 3 m or more from further back and never steeper than 45 degrees down, while the crest is between it and the board.

With a gamepad the hold covers the area round the break, not just a wave: it starts within 250 m of the stretch where waves break (`surfBreakM`, the peak and `runM` in from it) and ends 280 m out (`SURF_AREA_M`). Each new wave turns it along the crest again unless the stick has turned it. Without a gamepad it covers only the wave, because the rider could not turn the camera and would end up steering toward it. The close surf camera still comes in only on a wave, or when one gets between the eye and the board.

**Sky through the wave.** The vertex shader works out the metres of water a level look would cross (`v_row.z`): little near the crest and in the lip, much at the foot. The fragment shader bends the ray, takes the sky there from `skyAt` and tints it by that depth. Seen from above the crest there is sea behind the wave, not sky, and it stays dark.

**The foil under water.** `sunkGroup` in `chaseBoard3d.js` draws the board a third time, cut to what is below the water. For each point the vertex shader finds the spot on the surface where its light leaves for the eye (four Newton steps, within 0.01 degrees of the exact answer), and lifts the point straight up onto that sight line. From above, the wing appears at three quarters of its depth, from low down much shallower. Plain ripples make it swim, a net of light plays over it, red fades first with depth, and more of it is lost the flatter the look. It is drawn first and at the back of the depth range, so the reflection lies over it. Looked down on, that reflection fades, because clear water mirrors little.

## Milestone: the whole menu by controller (2 January 2027, waiting for Antti's check with the pad)

Branch `cursor/pad-menu`, on top of `cursor/best-lap`. Antti: without hints it is impossible to know what to press, and the menu had no button.

- **The menu** (`padMenu.js`) is one list on the right, opened with Options or the Menu link, which a connected controller brings out on every screen. Its lines are made anew each frame from `mainPage` in `engine.js`, so they say what is true now. Lines open pages: the ghost for the next lap, what to replay, the riders in a replay, the camera's sliders, the swell, and all the controller's buttons. Left and right move a slider. Finger and mouse work in it too.
- In a timed lap the ride, its clock and its music wait while it is open. Otherwise the ride goes on, so a new camera or swell shows at once. The sticks still ride and look around.
- On the World Map it has what makes sense there.
- **The icons** (`padIcons.js`) are masks in the colour of the words, drawn by CSS only under `body.pad-connected`. A key's letter goes only where a button does the same (`padLabel`); M, P, V, S, F and B keep theirs.
- **Windows:** the D-pad goes to the nearest button that way (`nextBox` in `padFocus.js`), sideways only on its own line. A list written anew keeps the place. Used by the leaderboard, sharing and signing in.
- On a first visit cross presses Let's GO!. In the sound question circle continues muted; cross tries to turn sound on, but a browser may want a real click or key for that, and for full screen, where it says so.
- Loading and exporting a ghost file are left out, since a file window can't be used by controller. The track designer has no controller support: a line leads there, but it takes a mouse or a finger to work in it and come back.

## My best lap (2 January 2027, waiting for Antti's check)

Branch `cursor/best-lap`. Antti raced "My best lap" at 44.41 while the leaderboard had him at 43.49: since 13 December it had meant the best since the page was opened.

- `bestLap` in `highscores.js` asks our board (every course of the layout), this device, and signed in also the app for the rider's own real laps and its Simulator board. What doesn't answer is left out. The fastest with a ride to show wins; the same lap on our board and the app's is ours, which knows the lean and the colour.
- Whose laps: under the signed-in name, and under the last guest name of this browser. A friend who saves a lap on a signed-in rider's device as a guest therefore counts until the name is changed.
- `findBestEver` in `engine.js` asks on arriving at a course, when signing in or out, and after deleting laps. The answer waits for the end of a lap or a replay (`takeBestEver`). A faster lap in this session goes first at once, saved or not.
- A real lap says so under the name, "on water · 30 Dec". It stays in memory for the course being ridden and is asked for again next time.

## Milestone: the wash melts away, and a steady dive (1 January 2027, waiting for Antti's check)

Branch `cursor/wake-haze`. Antti at Menton: the turbulence under water stays a concentrated line much too far behind the board, where in reality it spreads, turns into a shade of white and dissipates. And the iPad drops frames as the camera goes from above the water to below it, less once it has been under for a while, and again as it moves around down there.

**The wash**

- `washWide` in `bubbles.js`: half the width of the propeller's wash, 4.5 cm at the propeller, about 27 cm after half a second and 38 cm after one. Turbulent water spreads fast at first and slower later. The bubbles and the milky band both go by it, and the band gets fainter as it widens. This shows from under water too, where the trails still live as long as before.
- `leftAbove` in `chaseDeep.js`: how much is left to see from over the water. White for about half a second (7 m at 50 km/h), then a haze that is nearly gone after 2 s. The strings off the wing tips go sooner. Nothing older than 4.5 s is worked out.
- The haze is broken up in billows about a metre long with a ragged edge, and large bubbles are soft, or they look like discs.

**The dive**

- **A new canvas a frame.** With water on the lens and the town in the picture, a canvas the size of the screen was made in every frame, only to cut the town along the waterline. `paintPicture` cuts it straight into the lens's small copy, once for both sides.
- **Canvases that changed size.** The buoys' picture grew on the way to a buoy, to 4096 by 4096 when one filled an iPad's screen, and the board's went from small to full and back at each dive. Measured on the Mac, one such change took 200 to 650 ms with the frame rate uncapped. Both keep one size now.
- **The first dive** built its GPU pipelines on the spot. They are drawn once ahead, into one pixel.
- **Half in**, the town, the sea and the water from below are each drawn only where they show (`boxRound`), and the trails from above, which the mirror hides there, not at all. They used to be worked out twice.
- **The buoys seen from under water** were painted anew and sent off at nearly every move of the camera. Now at most one a frame, unless one has turned a lot.

Measured on an M4 Max at an iPad's size (1032 by 1376) at 60 fps, twice each: the script takes 3.9 ms a frame half in the water instead of 4.8, and 12 s of going up and down had one frame over 25 ms instead of two or three. Uncapped, the stalls of 200 to 570 ms over the water and under it are gone. A few half in the water are left, where the browser waits for its own graphics queue. With the same Mac slowed down about four times on battery, frames over 33 ms went from 44 to 25 over two runs each, and each dive still began with one of about 60 ms that has no single cause. Not measured on an iPad or in Safari.

## Milestone: the lens gets wet from the top (1 January 2027, waiting for Antti's check)

Branch `cursor/lens-emerge`. Antti saw on the iPad that no water ran off the lens until the waterline had come down to the middle of the picture. The top of a lens is out first, so it gets its water first.

**By place, not at one moment.** `createWetLens` in `wetLens.js` no longer starts at the moment the eye passes the surface. It is told each frame where the waterline lies in the picture and which way down is (`lensLineNow` in `engine.js`), and keeps 40 rows along that line, each with how long it has been out or under. A sheet hangs between the waterline and its own upper edge (`front`), which falls after the line. Drops are left where that edge goes by, and the sea takes back what it rises over. It hangs square to the waterline, so with a leaning camera it runs the right way down. A slow rise shows a low sheet that follows the line, a fast one covers the lens.

**Going in** works the same way: foam and bubbles start at the bottom, from the first centimetre, and more of them the faster it goes.

**What does not wet.** Each row has its own quarter second: a part that only dips in takes no new water. Moving the camera while a replay is paused brings none either, since it would hang there until the play goes on.

**One waterline.** The running water bent the picture across the waterline, so that line was seen a second time above itself. It never looks past the line now (`through` in `SHEET_FRAG`).

**Two leftovers from the day before.** In swell, with the eye just under the surface, water nearer than the lens hung over the line as a grey slab: the fan leaves it out now (`v_ahead` in `chaseGround.js`). And the long V wake was cut off 25 cm from the eye, which left a faint straight edge just over the line (`chaseTrail.js`).

Measured on an M4 Max at 2360 by 1640 with six riders and the camera going up and down through the surface all the time: 6.3 ms a frame with water on the lens, 6.0 before. Not measured on an iPad or in Safari.

## Milestone: the wing through the surface, and a living waterline (1 January 2027, waiting for Antti's check)

Branch `cursor/wing-breach`. Antti saw on the iPad that the spray of a wing that comes out of a turn started beside the wing, that the edge between air and water on the lens was dead straight, and that such a wing should drag a lot of air down with it, far more than it draws flying under water.

**Where the wing is cut.** The spray started straight under the tip and ignored that the wing lies ahead of the mast. At 69 cm and 55 degrees that is 15 cm too far out along the wing and some 16 cm too far back. `wingCut` in `foilShapes.js` finds where the real wing, with its droop, the lean, the pitch and its own span, meets the surface, and how far the tip stands out. The spray (`tipCut` in `engine.js`) leaves there, along the whole chord, for the rider, ghosts and replays.

**The air it draws down.** A source of its own in `bubbles.js` (`breach`, `fillBreach`): from the cut and up to 30 cm down the wing, a dense burst right behind it, then a white sheet that sinks a little, breaks up and comes up over 6.5 s, with a milky band of its own. How much goes by the speed and by how far the tip is out (`breachForce`). It shows from above too, through `chaseDeep.js`.

**The waterline.** `createLensLine` in `underwater.js` lays four low waves along it, 6 to 83 cm long and at most some 7 mm high in calm water, a little more at speed and in swell. They go by `waterTime()`, so a pause freezes them, and pass faster when the camera does, but never so fast that they flicker. The shader (`dryLens`) and the canvas (`lensOutline`) work out the same curve, so change both. `drawLensRim` is the water that clings to the glass: a soft dark edge with a thin light on top.

**The pale strip** between the water and that line, in swell, was there before: water nearer than 25 cm was not drawn and the line lies at 20. The ground's near plane is half a pixel now, as the land's.

Measured on an M4 Max at 2360 by 1640 with six riders who all breach all the time: the same as before over the water and half in, 3.6 ms instead of 2.7 under it. Not measured on an iPad or in Safari.

## Milestone: water on the lens, and the foil seen from above (1 January 2027, waiting for Antti's check)

Branch `cursor/wet-lens`. Antti asked for water falling off the lens as the camera comes up, and for the wings, the prop wash and the trails to show a little from over the water, by how clear the water is at each place.

**Half in the water.** The boards used to be drawn whole as seen from above or from below, so the wet half showed a reflection where wing and trails belong. `eachLensSide` in `engine.js` draws everything once a side, cut along `lensOutline`. The city is a layer of its own and is cut with a CSS `clip-path` (`frame.clip` in `chaseShore.js`), and in the copy `pictureLayers` gives out. With the eye under the surface a board has no reflection (`pose.mirror`).

**The lens.** `createWetLens` in `wetLens.js` is the rule, tested: when it gets wet, how the drops run, when it is dry. It goes by `waterTime()`, so a pause freezes it. A lens that was under (or over) for less than a quarter second takes no new water, so bobbing at the surface does not start it again. A move too far for the time is a cut. `createWetLensGpu` draws it on a small canvas of its own, from a copy of the picture at most 720 px wide. Dry, nothing runs. The wide bends of the sheet are sines: from the lump picture they came in steps that showed as dots.

**From above.** `chaseDeep.js` draws the air of `bubbles.js` in the ground's picture, right on the water and under the wakes, rings and breaking waves, for the six nearest boards. Each point is drawn where its light leaves the water (the same sum as `SUNK_PROJECT` in `chaseBoard3d.js`). The sunken mast, motor and wing, once only at Peniche, now show everywhere within about 40 m. `clarity.js` turns a place's `seeM` into how fast all of it fades and to what colour. Helsinki 3 m, lakes 2.5 to 5, Nazaré 6, Cascais 7, Miami 11, Menton 12, Bodrum 13, Peniche 14, where the wing looks as it did.

The soft noise the trails and the lens share is in `lumps.js`.

Measured on an M4 Max at 2360 by 1640 with six riders, a whole frame: 5.7 ms before and after over the water, 6.6 ms with a wet lens, 6.5 ms half in (4.0 before). Not measured on an iPad or in Safari. A sandy bottom one can see, as off Florida, is a job of its own.

## Steady speed close to the trails (1 January 2027, waiting for Antti's check on the iPad)

Branch `cursor/bubble-speed`. Antti saw the frame rate drop under water as the camera passed the trails and the propeller's wash.

- **One picture for all boards.** Under water a board's picture is the whole screen, for its trail may be anywhere. Each board had its own, drawn and copied, so another rider's trail coming into view cost a whole screen more. `shareLayers` paints them over each other into one. A board that is fading keeps its own. Compared at four moments with three boards, no colour differs by more than 6 of 255.
- **The milky bands.** With the eye in a trail they cover the screen up to four times over, much of it too close to be seen. What can't be seen is given up at once now, and the noise comes from a small picture: a full screen of it costs 0.036 ms instead of 0.065 on an M4 Max.
- **The bubbles.** Those more than 3.5 m behind the eye are not worked out (`fill`'s `from`), and ones too faint to see are not painted.
- **The buoys' picture** changed size 15 times in under four seconds as buoys went by, which is slow on its own. Now twice.

Measured on the Mac with six times the pixels, for all boards together: 1.15 ms instead of 1.38 from the usual view, 1.56 instead of 1.80 in the propeller's wash, 1.95 instead of 2.59 in old wash. That Mac never dropped a frame for it, so how much an iPad gains is not known yet.

## Milestone: under water (25 December 2026, waiting for Antti's check)

Antti's brief: white water hit the board like something hard, a tiny ripple jolted it, and the camera fought to stay above the water in the tube. He sent photos of foils from below as the target.

**Soft water** (`cushion` in `waveRide.js`)

- The board sits on a damped spring over the exact wave. How much of the exact wave it feels goes by the wave's height: none at 0.5 m, all at 2.4 m (`firmM`). How far the spring gives is `roomM`. Before, a wave under a metre threw a board at 35 km/h into the air and crashed it.
- Broken white water counts as 85% soft at any height. It takes hold of the board over `carryS`, and of a board on its foil only by what is higher than the deck. A hull in it rolls and pitches (`rockRad`). It throws no board into the air, and landing in it is softer.
- Off in a timed lap, like the rest of `waveRide.js`.

**The camera** (`stepDive`, `eyeWater` in `engine.js`, `surfDepth` in `surf.js`)

- `surfDepth` says how far any point is inside a wave's section, the tube counting as air. Left alone on a wave the eye keeps 0.35 m to one side of the surface, changes sides only when the place it wants to be is well past it, and then stays at least 0.9 s, so it cannot flicker.
- It may go in on a breaking wave, or when the player takes the chase camera down past its lowest height (`padChase.sinkM`, to 3 m over a reef and 5 m elsewhere). Steered down there it is free: no push off the surface, and the same pace all the way through it (`climbTo` in `chaseCam.js`). Before, the height went by e-folds, so it crawled toward the water and then stuck (Antti, 25 December 2026). While a wave only passes a waiting rider the eye is still lifted over it.
- Under water the eye may look over the horizon, up at the board. `makeCamera` takes the eye's own place (`eye`) for that.

**The picture** (`underwater.js`)

- One pass over the screen: the surface from below, bent by Snell's law into a round window with the sky in it, a mirror outside it, the reef, and beams of sun. Then the breaking wave, the same mesh as from above with another look (`underSurfFrag`). Then specks in the water.
- While the lens is within 0.34 m of the surface both pictures are drawn and each pixel takes its own side, so there is a waterline.
- The board is drawn three ways: what is in the water, its mirror image, and what is in the air bent through the surface. Only points over the surface are bent: the foil's were too at first, and the back wing cut its shape out of the hull (Antti, 27 December 2026). At most 1.1 million pixels, for the phone.
- The mirror image is only a short smudge where the mast comes through. A full one is right by the physics, but it looked like a second foil (Antti, 25 December 2026). The part in the air is half clear, so its depth is drawn first, or the deck shows through the hull.
- The light between the eye and anything comes from `lightIn`, for the water and the wave alike. Each had its own before, and where the wave ended the two met in a hard line.
- The beams all run along the bent sun (`SUN_UNDER`), looked up on three rounds about the eye along that way (`beamsIn`), so each is one straight line down from the surface that spreads from where the sun stands. They come from sines, not a texture or a dither: both showed as a weave on the iPhone. A fast eye would make them flash by, so their pattern passes at 1.4 m/s at most (`beamStep`).
- Seen from above, the board's reflection ripples with the speed (`stepHullRipples` in `chaseBoard3d.js`, 27 December 2026): the long ripple makes about 0.3 waves a second at 10 km/h, 1.2 at 25 and 2 at 48. Before, it was 0.6 from walking pace up. Rough and smoother patches pass at the true speed, and the short ripple fades as it blurs.
- From inside, the wave's foam and slopes run into each other over a few rows (`SURF_UNDER_VERT` in `surf.js`), so its folds have no sharp edges. The view from above uses `SURF_VERT` as it was.
- Specks hang in two boxes round the eye, 9 m and 30 m, each at its own place in the world, so near ones pass quickly and far ones slowly. Under white water a cloud of bubbles is driven down and rises behind the wave (`RISE_VERT`), a third as many on touch.
- What stands in the air over the board's waterline shivers less than the waves would have it, so one can make out the board (Antti).
- The shaders are built a moment after a place opens (`warmUnder`), not on the first dive.
- The place's water colour carries over (`tintLift`).

**Bubbles** (`bubbles.js`) keep only the way each source went. A bubble's place is worked out from its number, so a trail is already there when the camera dives. More speed, more lean and a tip near the surface draw more air.

**Trails that dissolve, and the churn under the lip** (25 December 2026, Antti: the trails "end too soon and abruptly")

- They were cut by the far plane of the board's picture. It is 160 m under water now (`TRAIL_SEEN_M`).
- A trail lasts 13 s (`TRAIL_S`). `stray` is how far three sizes of eddy have carried a place, from tables, growing with age; neighbours go nearly the same way, so the string bends and does not fall apart. `torn` opens holes in it. `veils` are soft ribbons along the same path, so the bends show from afar. About 1.9 ms a frame, half of that on touch (`createBubbles(0.55)`).
- `PLUME_VERT` is the air the lip drives down: puffs and fine bubbles in a box round the eye, 9000 of them, a third on touch. Everything comes from how long ago the lip landed there, so nothing is stored. It goes down in jets, swirls wider with time, and the puffs fade before the fine bubbles. Sizes go by the wave's full height.

## Milestone: the shorebreak (25 December 2026, waiting for Antti's check)

- `SWASH_GLSL` in `shoreBreak.js` is one function for three grounds: the water (`waterFace`), a beach that is only a photo (`beachPhoto`) and the scanned land (`chaseTown.js`, `CLIFF`). All three go by the water map's distance from the shore, so a sheet has no seam. It keeps four sheets at a time (`SHORE_WAVES`).
- A sheet's front is a throw up a slope: in at the wave's pace, stop, back (`frontAt`). How far goes by the wave (`runUp`). The foam moves with the water, up with the front and back with the drain, less further out, which draws it into strings.
- `leftFoam` is the foam behind a passed wave: thick close behind, then lace, gone after some 16 s. The wave's own mesh gives its foam over to it behind the crest.
- A map's shoreline can be far from the beach. At Nazaré a strip of photo with another day's surf showed between the two. `reshore` in `waterMask.js` moves the shore of the baked maps to the scan's.
- The short raised bank of the photo (`liftGroundQuads`) is off where the scanned land is drawn in the ground's own picture.

**The foil and its propeller** (25 December 2026)

- The board is Antti's own, the Lift5 Laird 5'2 (25 December 2026): 1.575 m long, 59 cm wide, the mast 40 cm from the tail. `tools/lairdShape.mjs` has its outline, thickness, hull panels and pad, measured in Antti's straight-on product picture, and `tools/lairdArt.mjs` makes its skin from the same picture with the painted light taken out. Only the foil is left of the scanned Lift X. The game draws the model's +X to starboard, which mirrors a glTF, so the scan's logos read backwards until `fixFoil.mjs` turned it over. Keep new parts in that sense: +X is starboard.
- New laps are saved as ridden on a "Lift5 Laird 5'2" (`SIM_BOARD`). Older laps keep "Lift X".
- `tools/fixFoil.mjs` makes `assets/board/efoil.glb` from the scan (the file in commit `774b00b`; the top of the script has the commands). The scan's own wings were too small and are cut off since 26 December 2026 (see "the board setup"). The scan's rough propeller and motor end go, and new ones are built, as the parts `hub`, `bladeA` and `bladeB`.
- The shape comes from two product pictures Antti sent (open and folded, 25 December 2026), compared from the same camera angle: wide oval blades, 12 cm across, in a fork behind a bullet-shaped hub, folding back against each other. The twist in the pictures says it turns counterclockwise seen from behind. The measures are in `propeller.js` (`PROP`, `CHORD`, `bladeSet`), and both the script and the blur use them.
- The revs come from the motor model of the hum, 5000 a minute flat out: 17 cm of way per turn at 50 km/h, with blades set for 17.5. Without power the blades fold and stop. A ghost's power is guessed from its speed.
- All copies of the board share the parts' matrices (`setProp` in `chaseBoard3d.js`). Past about 340 rpm the blades give way to a disc: how much of a 1/120 s shutter time a blade covers each spot (`bladeCover`).
- In `bubbles.js` each blade tip leaves a string that winds like a screw thread and breaks up into the rough water behind it, from about a quarter of full revs. 4,250 bubbles in all, 1 ms a frame on the Mac.
- The wing tips' trails start at the tips themselves now, not beside the mast.

**Sound**: everything of the ride goes through one low-pass filter that closes to 420 Hz under water (`underHz`).

Checked in headless Chrome: 60 fps on the Mac at Peniche, Menton and Munich, above and below. Not checked: Safari, the iPhone's frame rate, a real pad, the sound by ear.

## Milestone: open-sea swell (step 1, 23 December 2026)

Branch `cursor/swell`. Antti asked for swell where the coast opens to the sea, none behind Menton's breakwaters, easier downhill and harder uphill, and later breaking waves to ride with the motor off. This is the rolling swell. Breaking waves are step 2 and wait for his 60 fps check on the iPhone.

- `swell.js` holds everything. The sea finds its own way in: straight sight lines are swept over the venue's water maps from 11 headings round the swell's (`buildSwell`, about 0.15 s, in slices), so a breakwater, a pier or a bay shelters what is behind it. A lake gets none. It lies down over the last 38 m to the shore, more for a high swell.
- The heading is the middle of the widest open range of sea (at least 5.5 km of water, over 30° wide). Height 1.2 m, period 5.6 s (`SWELL_DEFAULT`), less through a narrow opening. Main waves are about 50 m long and run at about 31 km/h.
- Menton, Cascais, Miami and Bodrum are calm at the course and have swell outside. Shenzhen's course itself is partly open.
- The water is really lifted: a fan of triangles round the eye out to 650 m, drawn far to near over the flat tiles (`FAN_VERT` in `chaseGround.js`). The flat tiles skip their water shading under it. Land that is lifted hides it through a depth pass. From 90 to 160 m of eye height the lift fades out and only the shading is left.
- `swellAt` in JavaScript and `SWELL_GLSL` are the same sum. Change both together.
- Everything else asks the camera: `cam.sea(x, y)` is the height of the water there, so lines, buoys, numbers, wakes and spray sit on the swell. The 3D boards and buoys are drawn with `cameraAt`. The camera follows the board over the waves 0.45 s behind and stays 0.8 m above the water under it.
- The push is the slope times gravity (`slopePush`). With the trigger held it moves the speed that trigger holds (`SWELL_HOLD_S`). **It is off while a lap is timed**, so lap times do not depend on the waves; the waves still show.
- `?swell=0` turns it off, `?swell=2` makes it 2 m, `&swellfrom=180` sets where it comes from. Up to 30 m, and the period grows with the root of the height (`swellPeriod`) up to 12 m; higher swell is no longer (`SWELL_LONGEST_M`). At a surf spot the number is the breaking waves' height, up to 30 m.
- In a deep trough the eye is below still sea level. The flat tiles and the flat part of the hills are lowered to stay under it, or they hang over it like a grey or green ceiling. The lifted fan is lowered for the same reason under the trough of a breaking wave (`u_fanSink`).
- Not modelled: waves do not bend towards the beach, bounce off walls or get steeper in the shallows. There are no depth maps.

## Milestone: foil wake and motor

Antti, 23 December 2026: riding fast, the wake "looks like a contrail". A real foil leaves "that little looong V shape wake which can stay behind for quite a while" and hardly any white water.

- **Cause.** About 2,600 mast droplets a second each left a white ring for 1.25 s. Now 0.4% leave a ring (`MAST_RING_ODDS`). The mast adds no foam to the wave sim unless the prop breaches (`BREACH_FOAM_PER_S`). Rail and tip drops leave a ring 12% of the time.
- **The V.** `chaseTrail.js` keeps the ridden line for `TRAIL_LIFE_S` (26 s), one point about every 0.7 to 1.2 m. The GPU moves two crests out from it at `TRAIL_SPREAD_MS` (0.5 m/s, narrower than the sim's 1.5 m/s waves) and shades them by slope with the sky and the sun, minus what flat water shows, so there is no colour of its own. A crest thinner than the screen can show is drawn wider and fainter. On the water the hull starts it wider and higher. The rail lays a second V while it touches.
- The mast's 2D hairline is only drawn when the wave sim is not running.
- **Buoys.** Each turn buoy draws a second, mirrored copy in the same render, bent by `plainRipples` and fading out 1.7 m down; stronger from a low camera (`REFLECT_LOW`, `REFLECT_HIGH`).
- **Motor, grain** (26 December 2026). Antti found the pure tone a little too whiny and asked for a slight, subtle mechanical roughness. The octave above went from 0.45 to 0.26, the one below from 0.14 to 0.24, slow noise makes the tone uneven by about 5% (`grain`), and a low rumble follows it and swells a little with each turn of the shaft (`whirr`), at the same loudness as before. The first try had the whirr above the tone, around 1,400 Hz, and sounded like paper to him. It lies under the tone now, near 330 Hz flat out, about 25 dB quieter than it, and nearly nothing is left above. Antti chose this one, the faintest of three (26 December 2026).
- **Motor.** `createMotor` is torque against propeller load: a pinned trigger from rest reaches about 70% revs in the first second or so, and the rest comes only with boat speed. Revs jump in a breach (`wet` 0.12). `motorVoice` gives 130 to 820 Hz and a loudness that follows how hard the motor works, ducked by the wind. It is a close-up sound: full within 4 m of the camera, barely there at 12 m, gone at 40 m (`distanceM`). The tone is pure sines: the note, a little an octave down, and an octave up (`whistle`) that comes in with the revs. The first version, lower and with stacked overtones and a detuned twin, sounded like a drill to Antti; the real one is smoother, nearly a whistle. A replay has no trigger, so `replayMotor` in `engine.js` works one out from its speed. Weighted for the ear against the real recordings: a little over the water at take-off, below the wind at 55 km/h.
- **Rail splash.** While the low rail is in the water (`railSprayGain`), `createSplash` (`RAIL_SPLASH`) in `waterSound.js` plays the hull recording from two random places at once, near its own rate up to 20 km/h and faster and brighter up to 45 (`splashPace`), louder with speed and lean, with a harder first touch. About as loud as the water at take-off. It is a recording because every synthesised splash was rejected.
- **Mast plume.** Cutting the droplets with the rings left the spray too light. Antti sent a photo of Kai at full speed: thousands of very fine drops, narrow at the water, a haze by the mast, hanging for metres behind. `mastDrops` gives up to 8,000 a second (half on touch devices, `setSprayDensity`), few below 25 km/h, 10% of them haze (`HAZE`). It lives in the air only. Drops are born spread over the frame's ride (`backdate`), and the wakes step after the board moves, so the plume starts at the mast and does not break into puffs. Only the drops in the air are sent to the GPU.
- **Spray round the camera.** `sprayAround` says how deep the eye is in the flying water (rider's or ghost's), silent from 6 m. `SPRAY_SPLASH` plays the hull recording faster and thinner by that much.
- **No hard stops.** The height used to be clamped at the limit that keeps the low rail clear, with its fall set to zero in one frame (45 to 64 m/s² in a simulated switch), and the roll stopped dead at 55°. The limit is a soft spring now, firmer with speed, the water under it another, and past 55° `pin` holds the board to the rail height, so the height is one continuous motion through a rail turn (`leanFloorM`, `railPivot`). `followLean` smooths the roll; keys and rail turn work on `leanAimDeg`. Laps with many switches may differ a little from before.
- **The slap.** Rolling fast at low speed loses lift (`rollSinkMs2`), so a hard switch at 16 to 20 km/h dips the rail 2.5 to 5 cm in. `railDipM` works from the recorded height and lean, so ghosts slap too. `pushSplashWave` is one 0.3 s push at the spot, `emitSplash` the sheet.
- **The nose floats.** The dip only knew the low rail at the mast, so a nose-down dive buried the nose (12 cm at 17 km/h) and the board stayed nose down until it was out. `createPitch` now takes where the hull is and adds a rocking on top of the flight pitch: buoyancy, planing lift and entry drag on seven slices, against the foil and rider bringing it back at 0.75 Hz. At 17 to 18 km/h the nose goes about 5 cm in and is up again in about 0.15 s; from about 25 km/h it stays dry and nothing changes. `climbMs2` feeds the lift back into the ride height. The slap starts where the hull first touches, usually the nose. Off in a rail turn past 55°.
- **From high up.** The white ring is gone. `drawFarWake` draws the last 26 px of the ridden line once the board is under 3.5 px.
- **One clock a frame.** Replays jumped back and forth: the camera and the board each asked `performance.now()` for the playback time, milliseconds apart and by a different amount each frame, and laps were recorded on that same uneven clock. `rideNowMs()` is the frame's own timestamp. Lap times, recording, the ghost and the replay all read it; do not use `performance.now()` for any of them. Saved ghost times keep three decimals (10 ms is 13 cm at 48 km/h).
- **Buoy reflections** sway less and slower than the board's (`REFLECT_SWAY`, `REFLECT_PACE` in `chaseBuoys3d.js`).
- **Wind.** `windInEars` goes by speed alone: light off the water, most of it by 30 km/h, still growing to 62. The recording is quiet, so it plays at `WIND_LEVEL` (1.9). About 6 dB louder than before from 30 km/h up.

## Milestone: the track designer (28 December 2026, waiting for Antti's check)

Antti asked for an audit until the designer is "bug free and robust enough to call it a solid milestone", an admin who can change the shared tracks, and a way for others to send theirs in.

What was wrong, each now with a test:

- **The duplicate buoy.** A turn buoy is on the water (`buoys`) and in the course order (`visits`). Delete took it out of the order only. A buoy in no turn is now pointed out ("?" on the map and a warning), for old tracks that have one.
- A number typed for one buoy landed on the next one clicked, or was lost. A pressed key acted behind an open window, Cmd-S switched tools, and no key worked after ticking a box.
- A click without moving was an undo step, and undo past opening another track left Save pointing at the wrong one. There is redo now (Shift-Cmd-Z, Ctrl-Y).
- A pinch that began on a buoy moved it. A finger has a larger reach and has to move 8 px before it drags.
- Edits to a track opened from a share link were lost on reload, and the link replaced the draft without asking. The draft is put aside now and offered back (`setDraftAside`).
- A full browser storage broke the page without a word. It says "Not kept" beside the name.
- Importing the same backup twice doubled every track. The poster wrote its example text into the track. A track named "Test A" was filed under Argentina, because the country was looked up by name.
- Files from strangers have limits (`trackFaults`), so one bad number can't freeze the page.

**Admin.** Tracks → Admin sign-in… keeps the board's write token in this browser (`efoil_cloud_token`). `checkWriteToken` tries it by asking to delete no laps at all. `putCatalogueTrack` writes one course and, when new, the list; `removeCatalogueTrack` writes only the list, so the laps stay on the board. A board with no list of its own gets every course with the first change; Antti made that one on 28 December 2026. If the layout changed, the designer warns that the old laps were ridden on another course and suggests adding it as a new track. The file picker on the World Map (Cmd-C, Cmd-E) still replaces the whole list.

**Approval.** Send for approval… makes `<name>.for-approval.json` (`trackSubmission`), shared from a phone or downloaded. The window shows antti@efoil.racing, the address Antti chose (28 December 2026), with a Copy button. Nothing is sent by the page itself. Import opens it with who sent it and what they wrote.

**Own laps.** Only a catalogue course, ridden as it is there, posts laps and shows other people's. The others are kept under `highscores_own_<layout>`. Before this every draft on every machine shared one public list; 16 such laps under `draft` and 5 under `official` are on the live board and were left alone.

`serve.py` queues 128 connections now. The usual 5 dropped some of the sim's 70 files when they were asked for at once, and the page then stood half loaded.

## Laps have to round every buoy (27 December 2026, waiting for Antti's check)

Until now the sim only asked for the start line, the finish line and no buoy hit, so a lap that cut a buoy could be saved. The app's own laps ("On water") were always checked by the app's server.

- `lapCheck.js` decides, `completeLap` asks it. A lap counts when it passes every buoy in the course's order, each on its side and within 30 m (`missedInOrder`), or when it can be pulled onto one of the course's racing lines without lifting it over a buoy (`wayRound`). The second is for courses with two lanes, such as Munich: the order lists the buoys of both lanes, and each lane has its own line.
- A lap that misses a buoy says so under the time ("Missed buoy 3. Lap doesn't count.") until the next lap starts. It is red in the lap list, is never offered for saving, and is no ghost, replay or best lap. A lap recorded as a racing line is not checked.
- **A new course with lanes needs a racing line for each lane**, starting and ending on the start line. Without one the order alone decides, and no lap there can count.
- Miami is not checked: its order runs through its own start line and it has no racing lines yet (`lapRule` gives null). Its lanes have to be settled first.
- Corrected in `efoil-tracks-2026.json`: the order and sides of the Speedtracks at Valkenburgse meer, Tuorinniemi and Empuria Brava, now the same as Martinchel's and the sim's own template, and Nice Draft A, now the same as Draft B with the same buoys. So all four Speedtracks share one leaderboard.
- The server does not check anything. A lap posted past the page would still be accepted.
- The live board on 27 December 2026 had 86 laps. Four were not valid, all on the Speedtrack at Valkenburgse meer (17.93, 25.34, 26.32 and 31.07 s), and were removed with Antti's OK. Of the other 82, 48 are valid, four at Miami are not checked, and five can't be judged: four on Belgium Technical and one at Tuorinniemi have a hole of 3 to 5 s in their recording just where the last buoy is. The last 25 are on drafts and private courses, whose buoys the check doesn't know.

## Milestone: the group replay (26 December 2026, waiting for Antti's check)

Antti's idea: people submit laps for the day, and all of them are replayed as if they had been on the water together.

- `replayCast.js` holds the rules (tested), `engine.js` the drawing. `startReplay(ghosts, { count })` takes any laps. `cast` is the list of mates, `currentGhost` the one with the camera. Each mate has its own spray cloud, trail, propeller and splash.
- All start at the line at the same moment. With `count` the clock starts at -3 s and `ghostWorldAt` runs each board in, straight, at the speed it crosses the line with. Past the finish a board glides on, settles and fades (`pastFinish`), and the camera goes to one still riding (`castWatched`).
- Far boards throw no spray, and only the nearest six show a name. 20 boards ran at 60 fps in Chrome on the Mac.
- Picking is in `highscores.js` (`pickKey`, `watchPadForPicking`). With nothing picked, Return replays the line it is on. Real laps are asked for afresh each time, never stored.
- A button still held as a dialog closes does not count as a press in the ride (`padHeldOver`).
- Starting a replay ends the tour along the racing line, which would keep the camera.

**Buoys from under water.** The hull below the waterline is a real mesh with the water's own fog. The surface looks up what stands above it: `buoyViews` in `chaseBuoys3d.js` draws the four nearest from the side, again only when they turn against the eye, and `buoyAt` in `UNDER_FRAG` meets each bent ray with a face that leans in to the tip. The mirror outside Snell's window shows the hull the same way. With the lens half in, the canvas is clipped along the waterline (`clipLens`), and both halves are drawn. Seen within 45 m.

## Milestone: the replay's cameras (27 December 2026, waiting for Antti's check)

Antti's idea: watch a race the way it would be filmed. `replayShots.js` has the rules in metres and seconds, `engine.js` the camera (`shot`, `cycleShot`, `stepPadlock`, `stepBuoyShot`).

- The order is `shotList`: chase and padlock for each rider, fastest first, then the buoys, watched with the fastest. A lap alone has no padlock. The replay starts in chase on the second fastest, as before.
- **Padlock.** The eye is behind the rider on the line to the rival, so both are in the picture, the rider in front. Next to each other that line would spin, so it leans on the rider's heading by 5 m. Height goes from 3.5 to 50 m and back with the time of the lap, by the same share a second. Every part of the pose is a critically damped spring (`glide`), so a change of rider flies over.
- **Buoys.** `buoyStops` finds when a lap passes each buoy, from the course's order. On courses where the order only lists the buoys (Munich), it takes every buoy the lap comes within 15 m of. The look is averaged over the half second round now, past and coming, so a board going by at arm's length is never late in the picture.
- Only the way from buoy to buoy is a cut. To another rider the camera swings over (`createBuoyCamera`), and when that rider needs another buoy it flies there in a low arc, up to 7 m over the boards. It goes straight to the buoy they need when it arrives (`buoyStopNow`), or a cut would follow at once.
- `lensOpen` below 0 is a long lens (`lensAt`), only used here.
- Race zoom and the overviews are above all of these. Tab there comes back to a view.
- `updateFollowCamera` with a very long step is a cut: that is how the buoy view goes back to the board.

**A pause is a freeze** (28 December 2026, branch `cursor/replay-freeze`)

- With no time passing, `stepCloud` leaves the whole spray alone: drops, streaks and the board's speed the streaks are drawn against. Only `frozen` is set, so nothing hears it.
- A sheet once thrown stays while paused, however far the camera goes. A board the camera first comes to while paused, or a moment picked on the timeline, gets the spray of the 0.9 s before it (`fillPausedSpray`, the lap run through `stepCloud`).
- The chase camera trails the board by about 2 m at 48 km/h, and in a turn its direction trails too. On a pause it used to catch up, from 5.3 to 3.5 m behind the board, which pushed the spray out of the picture. Now it holds both (`holdPausedCamera`), and the stick or a swipe still turns it.

## Milestone: sharing a replay (29 December 2026, branch `cursor/share-replay`)

Antti's idea: press H in a replay and send a link that starts the same replay, with a branded picture whose QR code is that link.

- **The link** (`replayLink.js`): `?track=<course>&replay=<lap>.<lap>&on=<n>&cam=<view>&eye=<behind>,<height>,<degrees>&path=1`. A lap id is packed to 23 characters so the code stays coarse enough to scan. `cam` is left out for chase, `eye` is only there when the chase camera was moved by hand, and `path` only when the racing line was shown. Without it the replay hides the line (`showLinkPath`), and leaving the replay brings the viewer's own setting back.
- **Opening one**: `openStartPlace` opens the course without the tour, `loadLinked` in `highscores.js` gets the laps, and `playLinkedReplay` starts them once the sound dialog is answered. Laps that are gone, a course that is gone and no connection each say so. On a slow connection it waits up to 40 s for the course list (`LINK_HOLD_MS`) and asks three times for the laps. Without the board's own list it never says a course is gone, since the file on the site may be older than the course. Leaving the replay takes it out of the address.
- **Music and commentary** (`replayTalk.js`): `lapLines` works out a lap's start line and turn lines from its path, `createReplayTalk` says them as the replay passes them. A jump on the timeline skips what it passed over. Changing rider changes to that rider's lines. A line never cuts off the one before it, as in the live ride. The live ride judges its turns with the same functions.
- **The picture** (`shareReplay.js`, `replayPhoto` in `engine.js`): 1600 by 1000, or 1080 by 1350 from an upright phone. The canvases take that size for about 2.5 s while the replay runs up to the first buoy behind the window, so the spray and wake are real. The racing line is in it if it shows in the replay. If map tiles are still on their way it freezes the replay for up to 4 s and waits for them (`mapInView`). Then the clock, the camera and the canvases go back.
- **Sound without the wait**: a first visit used to stay behind the sound dialog until every file was in, some 4 s on a good connection, because of the epic track's 6.5 MB. With a shared replay the dialog closes on the tap (`early` in `installSoundCheck`). The tap has allowed every player by then, which is what Safari asks for. Music that arrives late starts from its beginning.
- The first buoy is the first one the lap passes after 2 s: the Speedtrack has one on the start line.
- **The code** (`qr.js`) is our own, no library. 32 codes from 5 to 1,200 characters were read back with Apple's reader, and the finished cards at 35% size too. `qr.test.js` keeps three of them.
- The site is static, so a chat app can't show this picture as the link's own preview. Send the picture. A preview per link would need a small server (the Cloudflare worker could do it).

## Milestone: the board setup (steps 1 to 3, 25 and 26 December 2026)

Antti wants the setup to be real equipment instead of sliders: a board, a front wing, a back wing and a propeller, each with its own effect on the ride, shown on the leaderboard so others can try it.

Done: the three colours, and the full-screen view they are chosen in.

- `tools/lairdArt.mjs picture.bmp art.bmp blue|white|hex` makes a skin from Lift's straight-on product picture. All three pictures have the same layout. Blue Java is inside `efoil.glb`, the others are `assets/board/laird-white.jpg` and `laird-hex.jpg`, loaded when first chosen. Hex Black's weave is drawn, 2.6 cm wide.
- `setBoardSkin` in `chaseBoard3d.js` changes the rider's board, its reflection and the parts seen under water. The ghost keeps its own material.
- The skin is matt (roughness 0.78). Shiny, a low sun ahead turned the black pad pale grey.
- `drawBoardPortrait` uses the ride's own renderer. It places the board with `place()`, because the model is left-handed: turn it any other way and the logos read backwards.
- The picture behind is the last frame, taken once and blurred. While it stands there the game under it is not drawn (`boardSetup.covers`).
- Lift's logo is `img/lift-logo.svg`, from their own vector PDF.

**Step 2: wings, propellers and "How it rides"** (26 December 2026)

- `foilShapes.js` builds each wing from its outline, measured in Lift's product pictures, scaled to the real span. The winglets of the 31 Flow and 33 Carve point up (Antti, 26 December 2026). The droop at the tips is by eye. `chaseBoard3d.js` puts them on the board, its reflection, the parts under water and the ghost (`wearWings`).
- The scan's fuselage was 1.2 cm wide against 2.8 and its wing 45 cm against 69, so only the mast and motor are left of it.
- `setupRide` gives the tune, the speed it lifts at, how it glides without power and the ride height's springs. The estimates come from each wing's drag at 48 km/h, its lift at take-off, and for pitch the back wing's area times its distance.
- Full throttle from rest in Munich, headless Chrome: standard lifts at 15.3 km/h and reaches 48.9; 72 LCX with 25 Glide 19.4 and 51.8; 100 Surf V2 with 38 Surf V2 and the folding propeller 14.3 and 46.5. (Top speed on the bar is before the bonus for riding high.)
- Imported GPX ghosts get their lean from the standard setup, whatever the rider has chosen.
- Keys in the view: ← → the part, ↑ ↓ the choice. Pad: L1 and R1 the part, the D-pad the choice.

**Glide without power** (Antti, 26 December 2026: from 30 km/h some 50 m with the folding propeller, some 14 m with the fixed one, which matters for slowing down on the track. He tried 7 m for the fixed one the same day, 16 km/h a second from top speed, and went back: too hard)

- `glideDecel` in `foilSetup.js`: the wing's drag, 0.298 + 0.0054 v² m/s² times the front wing's `drag`, plus 1.33 m/s² for a fixed propeller (`brake`). Off the foil the hull's drag takes over. Measured in the game: 14.0 m and 50.1 m until the board touches the water at 15 km/h, 19 and 61 m to a stop. Before, it was a flat 7.4 km/h a second, about 13 and 18 m.
- It counts whenever the trigger asks for less than the speed, not only when it is let go, or easing off would brake harder than letting go. On the keyboard ↓ is power off. With no key the board holds its speed, as before.
- At 48 km/h the fixed propeller slows the board by 9.3 km/h a second (it was 7.4), the folding one by 4.5.
- On a breaking wave nothing changed: its drag was set by feel with the motor off, and still uses `coast`.

**Step 3: setups with laps** (26 December 2026)

- A lap carries its setup as one word, `havoc105/carve33/fixed` (`setupCode`, `setupFrom` in `foilSetup.js`). `setupFrom` gives null for anything missing or unknown, so a lap never shows a setup nobody chose. Colours are not in it.
- `highscores.js` has the Setup column, sortable, with **Try** (44 px). `trySetup` in `engine.js` puts the parts on and opens the Board setup at "How it rides". In a timed lap it says "Finish the lap to change wings." instead. The save dialog shows the setup under the time.
- Ghosts and replays wear `currentGhost.setup`: wings, propeller, the tips' spray and air. Exported ghosts carry it along. Real laps from the app don't say, so they wear the standard one.
- The live board: done on 27 December 2026, `migrate-2026-12-26-lap-setup.sql` first and then `npx wrangler deploy` (the other order breaks saving and listing laps). Laps sent before that have no setup there. `mergeLap` fills it in from the device's own copy. `worker.test.js` runs the worker on SQLite, on a new board and on the old one after the change.
- The mast's leading edge: `fixFoil.mjs` takes the mast's front at height 0.30 and carries it down over the dent where the scan's motor nose runs into it.

Antti's decisions for the next steps (25 December 2026):

- Standard setup: Blue Java, 105 Havoc, 33 Carve back wing (or the 36 Glide), fixed propeller. It is the race setup he rides.
- Front wings: 105 Havoc, 100 Surf V2, 72 LCX, 90 Vario. Back wings: 25 Glide, 31 Flow, 33 Carve, 36 Glide, 38 Surf V2. Propellers: fixed and folding.
- A smaller back wing is twitchier in pitch, a bigger one steadier with more drag. The 33 Carve's winglets hold the board from slipping sideways. He gives the numbers later.
- The leaderboard shows each lap's setup and lets others take it over. All old simulator laps may go when that goes live. Real laps from the app stay. Back up and ask him once more before deleting.
- Later: tips by Antti, Piet, Carmine and Manel, in their own words only.

### Two more wings (28 December 2026)

- **120 High Aspect** (`high120`). Lift prints 775 cm² and an aspect ratio of 10.2 on it, so it is 89 cm across; the outline in Lift's picture gives 9.9. Against the 105 Havoc: 1.2 km/h less top speed (more skin in the water), flies from 13.5 km/h, turns 12 m wider and leans slower (20 cm more span), and glides farthest: 16 m from 30 km/h with the fixed propeller, 68 m with the folding one. At low speed its span saves more drag than its area costs.
- **Florence 21 X** (`flo21x`, "21 X" in the lists). 135 cm², 32.6 cm across by its outline, on a 21 cm stem. Lift and its dealers describe much glide, tight turns and less stability. Against the 33 Carve: 0.8 km/h faster, turns 4 m tighter, the least steady of all. Its area times its distance from the mast is 0.74 of the Carve's.
- The glide bar ends at 80 m now, not 70. The back wing's view steps back for a wide front wing (`nearOf` in `boardSetup.js`).
- The live board stores any setup word of the right form, so nothing had to change there. A page that is still the old version shows "—" for these laps.

## Milestone: the phone (23 December 2026, waiting for Antti's check on the iPhone)

Antti's iPhone ran at 12 to 34 fps close to the board and near 50 zoomed out, with the old photo water as well as the new. He also found the ride slow-looking, the board big, and the readout in the way.

**Speed.** In headless Chrome with the CPU slowed four times, a carve took the wake from 1 to 10 ms a frame as the droplet rings piled up (up to 6,000 canvas arcs). Zoomed out they are too small to draw, which is why that was fast. The ground also asked for about 55 shader locations a frame and read the wave sim back once, and Safari waits on each. Now:
- `chaseRings.js` draws the rings as GPU points over the tiles. `?rings=2d` is the old way.
- `glLocations.js` looks each shader variable up once.
- Touch devices do not read the waves back (`READ_WAVES`, `?readback=1` to compare); `setReflectionRipple` bends the reflection with three plain ripples.
- `viewCamera()` keeps the camera until something moves it. It used to build one for every projected point.
- After: 60 fps in the same test, wake 0.7 ms, ground about 1 ms. Not yet measured on the iPhone. The `?perf` meter wraps now, so all its numbers show upright.

**Lens and camera.** The view was always 58° top to bottom, so upright it saw 35° across. `focalLength` now never sees less than 53° across; wide screens are unchanged. `CHASE_PHONE` is the phone's own chase start: 3.6 m up and 11.5 m back from 32 km/h, 11 m up and 21 m back when slow. The V panel still edits it, and Reset goes back to it.

**Layout.** `body.phone` (coarse pointer, short side under 600 px): time and gap top left, speed and height gauge top right, everything else hidden while riding, 1.5 s after the last touch of a link. The links are behind Menu, without their key letters, and the leaderboard is there too (it only had the B key). Tablets keep the big layout.

**Controls.** One thumb since 25 December 2026, from Antti's own mockup; the two-thumb stick and trigger are in the history of `cursor/throttle-slider`.

- `touchDrive.js`: the control has a fixed place, so each spot always means the same. Up is power (132 px from none to full, and anything higher is still full, because a thumb swings in an arc). Sideways is lean: 8 px to each side are straight ahead, 90 px (the big arrows) are 55°, and past 118 px, between the big and the small arrows, is the rail turn, until the thumb is back inside 106 px. Lifting the thumb drops both.
- `driveLayout`: upright in the middle at the bottom, sideways in the middle of the right half. A tablet has it at the bottom right within a thumb's reach, in both directions. A thumb has to land on the control to take it. All other fingers are the camera's, and a camera finger that wanders onto the control stays the camera's.
- `touchView.js` and `stepTouchCamera`: one finger swipes round the board and up or down, two swipe and pinch at once, and a double tap glides back to the camera that goes by speed. They move the same pose as the gamepad's right stick (`moveChase`), eased over 0.07 s. The picture follows the finger, as on the globe. Zooming out past 120 m goes on to race zoom, 1 km, 5 km and the World Map, one stop a pinch.
- The numbers show only under a thumb. In a rail turn the circle and the small arrow turn blue, and `haptics.js` buzzes once on Android. An iPhone has no call for that; the hidden-switch workaround it tries reportedly died with iOS 26.5, so expect silence there. A native app round the page could do it.
- All of it is hidden on a desktop, once a gamepad is connected (then every finger is the camera's), and in a replay.

## Trackpad and mouse camera, and the close view (29 December 2026, waiting for Antti's check in Safari)

Branch `cursor/mouse-camera`. Antti wanted the touch screen's camera on the Mac as well, and a second view closer to the board, because the usual one is far behind it on an iPhone.

- `mouseView.js` turns a trackpad or a mouse into the same swipes and zooms as fingers (`touchView.push`), so all of it runs through `stepTouchCamera`: eased, the same limits, on past 120 m to the overviews and the World Map, one stop a gesture. It works in the ride and in a replay.
- Two fingers on a trackpad swipe round the board and up or down, down through the surface too. A pinch zooms. A mouse drags with its button held, and its wheel zooms, toward you is out, as on the globe. A Magic Mouse swipes like a trackpad and zooms with Option or Command held.
- A wheel event doesn't say what made it. `isNotch` tells a mouse wheel by its steps, once at the start of each gesture. Only tried with made-up events, not with a real wheel mouse.
- Safari tells a pinch in its own gesture events, and may tell it as a wheel too. It counts once. Fingers on the glass send those events as well and are left out.
- None of it brings the menu back while riding (`rideTakesPointer`). Moving the mouse without the button still does.
- `viewPreset.js`: a double tap, a double click or a click of the right stick goes to the usual view, and one more from there to `CHASE_CLOSE`, 2 m behind and 1.15 m up, with the whole board in the picture at rest and at speed. The next goes back. Moving the camera by hand starts over at the usual view (`padChase.preset`). The close view stays at every speed and ends the tour along the racing line, which looks away from the board.
- The glide between the two views is eased once. The camera follows it closely (`glideAim`), or it comes near before it looks down and the board drops out of the picture for a second.
- Sideways on a phone the right half is the thumb's, so the double tap is on the left half.

## Boards behind buoys, and M in Safari (29 December 2026, waiting for Antti's check in Safari)

Same branch, `cursor/mouse-camera`. Both reported by Antti.

- A board that passed behind a buoy was seen through it: the boards are a picture laid over the buoys. The buoys now stand in each board's own picture too, unseen (`makeBuoyMask`, `buoysBefore`), so they cut away exactly what is behind them, reflection and spray included. The board's shadow is cut along the buoy's outline (`clipBehindBuoys`), and the wake lines are drawn before the buoys. A board before a buoy is as it was. Not done under water.
- **M** changed its label but silenced nothing in Safari, in the ride or in a replay. Safari sends a muted `<audio>` through the Web Audio mixer at full level, where Chrome doesn't. `setStreamMuted` in `waterSound.js` turns the mixer's own level to 0 instead. Never set `.muted` on a player that goes through the mixer. A check in Chrome does not show this. It was measured in Safari's engine: a small Swift program with a `WKWebView` and an analyser in place of the speakers.

## The course list without a queue (29 December 2026, branch `cursor/course-list`)

On a poor line a course link on the live site took 39 s: 5 s for the board's list, then 17 s for the backup file, then 12 s for `surf-spots.json`, one after the other. The board's list had come 8 s before the backup, but was no longer looked at.

- `surf-spots.json` is asked for together with the course list.
- `pickLibrary` in `trackSchema.js` (tested in `courseList.test.js`): the backup file is asked for after 3 s, or at once when the board fails, and used from 5 s on if it is there. Until then the board's list wins, also when it is late.
- Seconds until the linked course is on, before and after, against a local stand-in for the board: 3.8 and 2.4 at 10 Mbit/s, 6.2 and 5.0 at 4, 10.0 and 8.3 at 4 with a board that takes 3.5 s per answer.
- Tried and left out: holding the sounds back until the course is in. The course came no sooner, and the "Enable sound" prompt stayed 3 s longer, since the sounds then share the line with the scenery.
- Past 5 s the backup can still win, and it holds five courses that were taken off the board.

## The code before the sounds (29 December 2026, branch `cursor/code-first`)

A first visit on a slow line took about 20 s. The music and the wind (15 MB) began to load before the code, and the code came in steps: `engine.js`, then what it imports, then three.js.

- No `<audio>` in `index.html` loads by itself any more. The sound check asks for the sounds as soon as the code runs, and `AudioManager.preload` does once the courses are in. With the sound off nothing is fetched.
- `boot.js` asks for every module the game needs at once, after the import map. A new file from `lib/` goes into `GAME_LIBS`, one that only the designer uses into `DESIGNER_ONLY`; `boot.test.js` checks both.
- Seconds until the linked course is on, before and after, in Chrome with an empty cache against a local server that works like GitHub Pages (HTTP/2, gzip), without map tiles: 2.7 and 0.9 at 50 Mbit/s, 10.4 and 3.2 at 10, 25 and 7.6 at 4. On a first visit at 10 Mbit/s the sound prompt comes after 1.4 s instead of 5, and all sounds are ready after 10.5 s instead of 12.4.
- Starts in Safari on the iPhone simulator, with the sound prompt.

## Course links wait, and say what is wrong (29 December 2026, branch `cursor/course-links`)

- A link to a course (`?track=<id>`) showed the World Map after 1.5 s if the course list was slow, then jumped to the course. It waits for the list now, like a shared replay (`LINK_HOLD_MS`), with "Loading the course…". Without a link the map still shows after 1.5 s.
- A link to a course that was taken off the list opened the map, or the course ridden last, without a word. It says so now. So does one that couldn't be loaded.
- Tests: use a course that is on the live list. `pmuohdfmbdmiw` (SFT - Menton Correct) was taken off it and only opens when the board takes over 5 s, from the old copy in `efoil-tracks-2026.json`. The shared ones at Menton are `pmtvei6fnk1gv` and `pmssr3st48s6d`.

## Nothing to press before it works (30 December 2026, branch `cursor/quiet-start`, waiting for Antti's check)

Piet saw the desktop's links ("G Next lap", "R Replay", "C Board setup") on the phone for a moment while the page loaded. They are in `index.html`, so they showed before `engine.js` had made them work or taken the keys off for a phone.

- `body.starting` is in the page from the start and hides the meter and both groups of links. `showControls` takes it off with the first frame of the ride or the map, and they fade in over 0.8 s (`body.arriving`).
- The Pegasus stays on alone until then, also under "Loading the course…". A small script at the top of the body puts the phone's layout on at once, or the Pegasus would jump. It has the same rule as `ON_PHONE`: change both.

## The board no longer jumps at the start and finish line (29 December 2026, waiting for Antti's check in Safari)

On `cursor/menton-film`. Antti saw the board jump at the line and guessed the swell.

- **Finish.** Leaving the water is off in a timed lap, and `waveRide` did not look at the sea at all then. The first frame after the lap compared the water's height with the one from the start of the lap and took the difference for a very steep wave. Measured at Menton: up to 28 cm off the water with 3 m swell, once a real take-off. `follow` keeps track of the sea during the lap, and lets a board that was a little off the water at the start come down smoothly. The same went for the board parked in a replay.
- **Start.** The board was drawn one way in a lap and another way outside it, so it snapped by up to 1° at the line. It is drawn one way now (`own` in `layCraft`), and its trail under water too.
- After: nothing over the usual movement in 16 crossings, with 1.2 m and 3 m swell. Speeds and lap times are untouched.

## Milestone: Menton from the film (29 December 2026, waiting for Antti's check in Safari and on the iPhone)

Branch `cursor/menton-film`, on top of `cursor/mouse-camera`. Antti asked for better scenery at Menton from free pictures or drone film.

- **The old town and the seafront are filmed.** `townFront.js` draws two 3D models made from a drone film on Wikimedia Commons ("Aerial footage of Menton", the Dronalist, CC BY 3.0) with Apple's photogrammetry and fitted to IGN's laser scan: the arches, the coloured fronts, the basilica and its tower, and the school, villas and terraces to the north. About 82,000 triangles. Off the scan by 0.7 and 0.95 m in the middle case. `tools/rock/README.md` says how to make them again.
- `frontCover` says where the film stands. The painted houses, the grown trees and the ground under it are left out there, or they stand through it. A tower is left out sooner than a house.
- What lies below the sea's level is thrown away in the shader, because the town is a layer over the water and would show on top of it.
- From 60 to 140 m up the filmed roofs fade to the aerial photo: the film saw them at a slant.
- Touch screens load the 2048 px pictures (2.3 MB for both), others the 4096 px ones (6.1 MB). `-front.bin` is 1.3 MB.
- **Trees.** `tools/bakeTrees.mjs` finds 6,139 trees in the laser scan, with their height and width, and tells palms, cypresses and others apart by shape. `townTrees.js` draws them. The kind is a guess from the shape.
- **The licence.** CC BY 3.0 asks for the credit in `updateGeoAttribution`; keep it. Commons marks the file "License review needed"; Antti checked the licence himself on 29 December 2026 and says it is good.
- **Speed.** Measured on the Mac at an iPhone's size: 0.1 to 0.3 ms more a frame. Not yet measured on an iPhone.
- **Limits.** The filmed trees are lumps. The houses at the Garavan end and west of the basilica are still painted. No boats or beach life yet: ask Antti first.

## Milestone: one camera, board at real size

Landed with Claude on 10 December 2026. Not yet checked in Safari.

### What changed

- One renderer. The frame always goes through `drawChaseGround` and projected drawing, straight down included. Pitch 0 with bearing `FLAT_BEARING` gives the same picture the flat 2D transform used to, so the stops did not move. `cameraIsFlat()`, `withWorldMarker`, `displayHeading`, `traceBoard`, `drawGeoTiles` and its tile helpers are gone. `wantsChaseTiles` widens the tile range only while the camera is tilted.
- Board at 1:1. `CRAFT_DRAW_SCALE` is gone. `chaseBoard3d.js` scales the glTF by `MODEL_M = 0.5` (it was authored at 2×). `foilStance`, `MAST_CHORD_M` (0.12), `MAST_THICK_M` (0.02), `DECK_AHEAD_OF_MAST_M` (0.444), `RAIL_SPRAY_SPAN_M`, `BOARD_LENGTH_M` / `BOARD_BEAM_M`, the reflection fade (1.6 m), and the chase framing's lift are real metres.
- Spray at 1:1. `chaseSpray.js` no longer takes a `scale`. Gravity, climb and throw are real. Droplet size, sheet thickness, trailing offset and tip span are half what they were, so the sheet keeps its proportion to the board.
- The mesh draws in every view. The flat outline in `drawBoardOnWater` is only the stand-in while the model loads, at real size.
- Readability far out. Buoy discs hold at least `BUOY_FLOOR_PX` (3 px) radius, and racing-line arrows hold their old screen size, through `groundFloorPx`. The white ring round the board went on 23 December 2026: `drawFarWake` draws the last stretch of the wake instead, and `drawGhostLocator` keeps the ghost's pink ring.

What was there before is below, for reference.

The top-down views were a different drawing of the board, at a different size. Chase view, race zoom, the middle overview, and the 5 km overview should be the same view engine. The only change between them is where the camera sits.

### What the code did before

`ZOOM_STOPS` in `engine.js` cycles:

**chase view → race zoom → 1 km → 5 km → chase view.**

**Z** goes that way, **Shift+Z** the other way, and a pinch on the ride follows the same stops. The Z link in the top-right corner names the *next* stop, so "Z Race zoom" means the current view is chase. At the 5 km stop, pinching out further opens the globe.

The middle stop is **1 km** (`id: 'km1'`, `meters: 1000`), and it stays 1 km. Antti confirmed that on 10 December 2026; an earlier description said 2 km by mistake.

`CRAFT_DRAW_SCALE` is `2`. The chase mesh is drawn at twice life size. `chaseBoard3d.js` says the glTF is authored that way: 1 unit is 1 metre at the 2× chase scale, for a 1.60 × 0.60 m deck, 85 cm of mast, and a 45 cm front wing. Stance lengths in `engine.js` (`MAST_M`, `BOARD_LENGTH_M`, and the rest) are already multiplied by that 2.

When the camera is flat (`cameraIsFlat()`), `drawCraft` does not draw the mesh. It draws the old flat board marker through `withWorldMarker`. `boardViewBlend()` eases the length and beam between that marker and the 2× mesh as the pitch changes, so the board grows or shrinks instead of popping. That blend is the "different scale" to remove.

Race zoom is an edge dead-zone follow camera. Chase eases behind the rider and turns with heading. Under about 10 km/h the wide tilt stays. From there to 45 km/h the camera closes in and tips forward. The numbers for that blend live in `CHASE_DEFAULTS` in `chaseCam.js`: at the slow end, 80 m up and 90 m behind; at 45 km/h, 8.4 m up and 15 m behind. **V Camera** edits those and saves them in the browser.

### What was asked

- Draw the board at 1:1. The glTF comment and every stance length that multiplies by `CRAFT_DRAW_SCALE` have to change together, including spray and wake offsets that use the same scale. A 1:1 board that still emits spray at 2× will look detached from the mast.
- Delete the flat marker path and `boardViewBlend`'s size mix. The mesh is the board in every view.
- Keep one camera. Chase, race zoom, the middle overview, and 5 km are positions and tilts of that camera, eased, not a swap of renderer or of board scale. The globe should be the same camera pulled out, so the planet-to-chase move in the section above is this milestone's other half, not a separate system.

## Milestone: gamepad camera

Landed with Claude on 10 December 2026. Tested with a simulated pad in Chrome; not yet checked with a real pad in Safari.

### What changed

| Control | Index | Now |
|---|---|---|
| Left stick X | axis 0 | Lean |
| Left stick click | button 10 | Rail turn, same as Shift |
| Right stick X | axis 2 | Orbits the chase camera round the board, `PAD_ORBIT_RATE` 2.4 rad/s at full stick. Pushing right swings the view right |
| Right stick Y | axis 3 | Pushing up lowers the camera, pulling down raises it, like a third-person game. `PAD_CLIMB_RATE` 1.3 e-folds/s, within `CHASE_LIMITS.heightM` |
| Right stick click | button 11 | Back to `PAD_CHASE_DEFAULT` (20 m behind, 5 m above, straight behind) and the chase stop |
| L1, R1 | buttons 4, 5 | Held, a smooth zoom: R1 in, L1 out. In chase they glide the camera along its line to the board (`PAD_ZOOM_RATE` 0.9 e-folds/s, 1.5 m to 250 m). In race zoom and the overviews they scale that stop's view (`padViewZoom`, up to 6× either way, reset when the stop changes). In the customizer they still switch boards |
| Triangle | button 3 | Tap to cycle zoom stops. Hold 1.5 seconds to open the World Map, then release. A fresh press on the map calls `closeAtlas()` just like **T**, returning to the board in chase view |
| Cross, Circle | buttons 0, 1 | On the map, Cross selects the highlighted course or accepts the current race offer. Circle dismisses the offer. At the leave-lap prompt Cross leaves and Circle resumes the lap |

- Every move eases toward its stick or button over `PAD_EASE_S` (0.25 s), so starting and stopping a move is smooth on video. Antti asked for granular, smooth control for filmed camera runs.
- `padChase` is null until the pad moves the camera or the right stick clicks. The first move starts from the pose the speed blend has at that moment, so nothing jumps. From then chase uses that pose at every speed (`padChaseSettings`), with the look tilt set so the board sits `PAD_BOARD_BELOW_DEG` (4°) below the middle of the screen. Editing **V Camera** sets it back to null.
- The orbit is added to the heading the chase camera turns to, and to the flight's landing bearing. The follow lag scales with the cosine of the orbit, so from the side or the front the board stays centred instead of drifting off the screen. The horizon tilt with the lean scales the same way: full from behind, gone from the side and the front. Antti wants both lag and tilt from behind.
- On the World Map the right stick moves the surface in the direction of the stick. R1 zooms in at the centre, L1 zooms out. Camera input pauses during flights and board setup.
- `mapPad.js` handles Triangle timing and eased globe movement. `engine.js` reads the standard layout in `pollPadButtons` and `stepPadCamera`. Keep `requestAtlas` as the entry point so leaving a timed lap asks first. While the lap is paused the camera must still update during lift-off.
- `nearestVisiblePlace` in `globe.js` filters offscreen points and points behind the horizon, then ranks individual courses by projected distance to the viewport centre. A blue ring marks the target's cluster. The current race offer takes priority so Cross selects exactly the course named on screen.

What was there before is below.

### What the buttons did before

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
| L1, R1 | buttons 4, 5 | In the board setup, change the part. While racing, they do nothing |
| D-pad up / down | buttons 12, 13 | While racing: ghost name, and keep or release the ghost. In the board setup: the next choice |

The stick dead zone was 0.15 (`PAD_STICK_DEAD`). The earlier implementation ignored face buttons while the globe was open.

### What was asked

- Left stick keeps steering. Take the right stick out of `racingPad`'s lean.
- Right stick orbits the camera and changes its altitude. The chase view stays at the pose that stick last set, instead of springing back to the speed blend on every frame.
- A click of that right stick returns the camera to the default chase view: **20 m behind the rider and 5 m above**. That is a new default. It is not the fast pose in `CHASE_DEFAULTS` (15 m behind, 8.4 m above). The left stick's click should stay the rail turn, since that is the Shift equivalent and the right stick is the one that just moved the camera.
- L1 zooms the camera in. R1 zooms it out. Decide whether L1 and R1 still switch boards while the customizer is open. Today that is the only thing they do, and the customizer would lose its pad shortcut if the new mapping replaces it everywhere.

The stick-click change is easy to get wrong: both clicks are the rail turn today. Moving only button 11 to the camera reset keeps the rail turn on the left stick.

## Already decided, leave it

These came up and were settled. Do not reopen them as part of the milestones above.

- Every slim wake line (the mast line, the wing tip, the rail, and the ghost's) is a 15% white hairline (`WAKE_LINE_ALPHA`). The droplets and their rings do most of the work, and the line gives some structure. The mast line starts at the mast again. Antti tried a line that started where the mast drops land, and then no line at all, before settling on this (13 December 2026). Down on the hull the same trail is the broad wash at its old 40% (`HULL_WASH_ALPHA`).
- Landing rings last 1.25 s, and about a third of the rail and wing-tip drops leave rings too, not only mast drops. Check the frame rate with `?perf` on the iPhone: there are up to about 4,600 rings a frame instead of 2,600.
- Mast spray climbs halfway from the water to the underside of the board at full speed, not halfway along the 85 cm strut, and not up to the board. It leans with the mast and leaves from the trailing edge. Droplets stay visible until they hit the water, then a small ring fades in about a second. Droplets that would hit the board in a steep lean do **not** bounce. Rail spray and the wing tip are unchanged.
- One marker that is a single course flies straight in, and the mesh loads when the flight lands. Several layouts on one spot that still share a marker open the list. Imagery stays Esri satellite.
- A rail turn can be committed before the lean crosses upright. Shift or a stick click held through the middle still counts.

## Milestone: the short flight along the path (29 December 2026, waiting for Antti's check)

Branch `cursor/path-tour`. The flight took 20 s whatever the course, hid the thumb control all that time (about 22 s in all on an iPhone), played on every start, and on a small course like the Speedtrack the camera stayed at the board, where the line is too flat to read.

- **The plan** (`planTour` in `pathTour.js`): 8 s up to 400 m of line, 10 s from 1200 m, easing in and out. The height goes by the pace, 34 to 110 m asked for, looking down 40°. The way it looks is the line's direction averaged until it turns no faster than 60°/s; on a course that goes round and round it turns only part of the way.
- **In the ride** (`engine.js`): `startRideReveal` decides whether there is one (`tourWanted`), `beginTour` starts it once the buoys have faded in, `getRideIntro` moves it on, `endRideTour` ends it. The line is traced over the rest of itself drawn at 30%, so the whole course shows at once. It waits while the board setup or the sign-in is open.
- **What ends it**: thumb, trigger, stick, arrow keys, a swipe or drag, the right stick, Skip, Escape, P, a replay. The camera is back at the board in about 2 s.
- **Remembered on the device**: `efoil_seen_courses` and `efoil_hidden_paths`, by course and layout (`courseMark`). A flight broken off by going to the World Map is not counted as seen.
- **A borrowed path** (`pathLines`): same `layoutKey`, moved by `layoutOrigin`. Points only, never the lap behind it, so it is no ghost and no lane for the lap check.
- Checked in headless Chrome at iPhone (both ways), iPad and desktop sizes. The ground can still be white for the first seconds after a course link in an empty browser, while the satellite pictures load. That is older than this.

## Milestone: Piet's film (30 December 2026, waiting for Antti's check in Safari and on the iPhone)

Branch `cursor/piet-video`. Piet asked for a white Back button in the designer and sent a screen recording from his phone in the app, to be searched for oddities. Found and fixed:

- **No way back from the designer.** Back is the first button in the top row and stays put while the row slides on a phone. It opens the simulator at the last place ridden. The draft is saved on the device as always; it only asks when the browser had no room for it.
- **A test ride of a sketch was a black void.** Without a place on the map there were no tiles, no sky and no water. `openWater.js` gives such a course the same water as the others, open to a level horizon: a map of one byte that says "far from shore", flat hills, and one plain tile to paint the water on. The wake, the reflections and the view from under water work there too. There is no swell, since there is no coast to work it out from. `?water=0` still shows the old look.
- **The map as a patch in the sky from 5 km back to chase.** The tiles were chosen for the ride's zoom, 520 m round the board, while the eye was still kilometres up. Above 150 m of eye height `highChaseTiles` asks for what the camera really sees. Above 1200 m a plain dark tile lies under them all, so one still on its way is no hole to the sky.
- **Camera did nothing.** In a phone's menu its panel opened under the list, out of sight. It scrolls into view now, as Swell did.
- **No times on the leaderboard.** On a phone they were off to the right. Up to 1360 px Time and Race come right after the rider. The order in the page is unchanged, only the drawing (`order` in CSS).
- **Leaderboard underlined when the menu opened**, from the finger's hover. Hover styles are only for a pointer that can hover.
- **The thumb control's arrow stuck out beside the menu.** The control is hidden while the menu is open.
- **Ghost name gave no answer.** The link says Hide or Show ghost name.
- **Edit track and Back to Designer** were both there in a test ride and went to the same place. Only the second is left.
- **The camera's name over a white beach** has a dark shadow.
- **The designer's example texts were cut off.** The fields grow with their text, and are taller on touch, since Safari doesn't count the example.

Looked at and left: Close covers the name field for about half a second while the designer loads, and trees and houses come in a moment after the map.

## The sim on the home screen (30 December 2026, waiting for Antti's check on the iPhone)

Branch `cursor/web-app-rotate`. Antti saved the sim on the iPhone's home screen. After a turn to sideways and back, the page sat 62 px too high: the lap time and the speed under the blurred bar, a grey strip at the bottom.

- **What iOS does.** By default a saved page starts below the clock, and iOS keeps count of that room itself. It loses count: on iOS 27 a start sideways leaves a 62 px strip on top. Antti's own shift did not show itself in the simulator (iOS 26.1, 27.0 and 27.2), but it is the same 62 px.
- **The page now has the whole display** (`apple-mobile-web-app-status-bar-style` is `black-translucent`), so there is no such room to lose count of.
- **iOS then lays the page out 62 px short**, on every page opened inside the app, until something in it is `100lvh` tall. `safeTop.js` sets `full-page` on the root for that, which `--page` follows. It must never do so on a page iOS keeps below the clock: that one would be pushed up under it.
- **`--clock` and `--safe-top`.** `--clock` is what iOS says it takes, or what `safeTop.js` puts there when iOS gives the whole display and says 0. `--safe-top` adds `--blur` in the web app, because iOS 27 blurs more than its clock's own room: 18 px more on an iPhone, 36 px more on an iPad (`blurBelow`, measured with a ruler of lines on iOS 27.2).
- **The iPad** (Antti, 1 January 2027, branch `cursor/ipad-top`). It has its clock sideways too, and the first fix only looked at upright: the top row was blurred and a dark strip lay along the bottom. The Pegasus, with what hangs under it (`--mark`), and the links top right now keep clear as well. Checked in the simulator on an iPad Pro 13-inch, sideways and upright, the ride and the board setup.
- **Icons keep their settings from the day they were added.** One added before this still starts below the clock. It works, but has to be removed and added again to get the new way, the Pegasus (`img/home-icon.png`) and the name eFoil Racing.
- **Checked** in the simulator on iOS 27.2: started upright and sideways, turned both ways, the menu, the leaderboard, the board setup, the designer and back; an old icon turned; and iOS 26.1, where the page stays below the clock. Not checked on a real phone.
- **When measuring this, mind the read-out.** Any element `100lvh` tall in the page makes iOS give the full height, so a test that measures with one hides the fault.

## Turning the phone in the app (2 January 2027, waiting for Antti's check in the eFoil Racing app)

Branch `cursor/app-stretch`. In the app the picture was stretched sideways after turning the phone, while the lap time and the speed were not. In Safari and from the home screen it was right.

- **Why.** The app takes its top bar away when the phone lies sideways, so the page changes its size in steps. The `resize` events came while the page (`--page`, 100dvh) was still as tall as upright: 874 × 758 on an iPhone 18 Pro. Some 50 ms later it was 874 × 402, without another event. The canvas kept the old height and was drawn squeezed into the new one. It is a race, so some turns came out right.
- **Now** a `ResizeObserver` watches the canvas's own box, and the size is set at the start of the next frame (`pictureBoxChanged` in `engine.js`). The designer and the board setup already went by their box.
- **Nothing to change in the app.**
- **Checked** in a small stand-in for the app's page (same bar, same safe edges, a web view in SwiftUI) on iOS 27.0 and 26.1: turned both ways on the map and in a ride, and opened sideways. Not checked in the app itself.

## Every lap's music starts clean (31 December 2026, waiting for Antti's check in Safari and on the iPhone)

Antti: played again after the finish, a replay's old music went on for a moment from where it had stopped, and then the new music began. There were three causes.

- Safari's player reads up to half a second ahead into the mixer. Stopped and wound back, it keeps that piece and plays it first at the next start, at full level, however long ago it was. In WebKit on the Mac this came in 3 of 10 starts, in the iPhone simulator in nearly all of them. Chrome doesn't do it. Only loading the track again throws the piece away, so `startClean` in `cleanPlayer.js` does that before every start but a track's first. Safari often downloads the whole track again when it loads (8 MB), so a copy is fetched once, at the first start, and loaded from memory after that. A pause in the middle of a lap goes on as before.
- Leaving a replay while its music was still fading began the two-second fade again from full level. `fadeOutMusic` now lets a fade that has begun go on.
- The sound check at the start left a piece behind in the same way. It loads each player again once it has played.

Measured in the iPhone simulator, in the game: 0.4 to 0.5 s of old music at each restart before, none after. The music is first heard about half a second after the line there, as Safari needs that long to start a player.
