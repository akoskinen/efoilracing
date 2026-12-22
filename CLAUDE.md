# Brief for taking over eFoil Racing

Continue from `main`. Read [docs/ROADMAP.md](docs/ROADMAP.md) for the file map, current controls and earlier design decisions. The [README](README.md) describes the player experience.

## Latest release · 17 December 2026

[PR #87](https://github.com/akoskinen/efoilracing/pull/87) (`a4f2514`) shipped ride audio and the playback check. [PR #88](https://github.com/akoskinen/efoilracing/pull/88) (`a37b760`) shipped the current [first ride](#first-visit-and-ride-audio). Both are merged and live. **The player starts the Munich flight with Let's GO!** The original idle timer was removed. The release branches `cursor/water-ambience` and `codex/munich-world-intro` are historical.

## Start here

```bash
git checkout main
git pull
python3 serve.py
```

Open http://127.0.0.1:8081/. There is no build step. The pages start through `boot.js`, which loads every module as `name.js?v=<ETag>` through an import map, so a browser never mixes cached old modules with new ones after a push to GitHub Pages (Pages lets browsers keep files for ten minutes). A new module must be added to `MODULES` in `boot.js`; `boot.test.js` fails until it is. `serve.py` is `http.server` with caching off: plain `http.server` let Safari, above all on the iPhone, keep running old JavaScript after a pull. For a phone on the same Wi-Fi, Antti runs `python3 serve.py 8081 0.0.0.0` himself. Tests are `node --test *.test.js`.

`main` is the base now. On 10 December 2026 Antti merged the whole stack (rail turn #79, globe #80, mast spray, chase camera, real-size board and gamepad camera #82) into `main` as `194dfe8`. The old `cursor/*-cb0f` branches are history. Do not commit to them.

On 16 December 2026 Antti published the next stack to `main`: shared tracks, one leaderboard per layout, the minimal ride HUD, the wake changes, the wave simulation, leaderboard columns, the rail-to-rail turn, pad saves, and the commentary studio. He checked them in Safari and called them great. The branches they came on (`cursor/wake-start`, `cursor/wave-sim`, `cursor/leaderboard-columns`, `cursor/commentary-studio` and the ones under them) are history now.

`main` is published on GitHub Pages at https://akoskinen.github.io/efoilracing/, so a push to `main` goes live. Do new work on a branch cut from `main`, open a pull request against `main`, and merge only when Antti says so.

Antti tests by pulling the branch and reloading in Safari, with a trackpad. Tell him the branch name when something is ready to try. A headless Chrome check missed both globe bugs below. Verify the map in Safari.

## What is already in good shape

Leave this alone unless a bug in it is reported again.

- Rail turn: Shift or a stick click, including a press held through upright. Rail spray, a thicker wake, and ripples. See `railTurn.js`.
- Mast spray leans with the mast and climbs halfway from the water to the underside of the board at full speed. Droplets stay visible until they hit the water, then leave a ring that fades in 1.25 s (`SPLASH_LIFE_S`). Rail and wing-tip drops leave rings too, about a third of them (`SIDE_RING_ODDS`). They do not bounce off the board. See `chaseSpray.js`. Every slim wake line (mast, wing tip, rail, and the ghost's) is a faint 15% hairline (`WAKE_LINE_ALPHA` in `engine.js`), so the droplets and rings do most of the work. The wing-tip and rail lines fade after 25 m or 3 s, whichever comes first (`TIP_WAKE_LIFE_S`), so they don't stay on the water when the rider stops. The mast line starts at the mast. Antti tried starting it where the drops land, and then no line at all, and settled on this on 13 December 2026.
- The pink ghost uses the same spray, tinted. A replay of your own lap stays white.
- The globe can be dragged and thrown, pinch-out zooms in, and closer zooms ask for sharper Esri tiles. Imagery stays Esri. One course on a marker flies straight in and the mesh loads when the flight lands. Several layouts on one spot open a list.

[docs/MILESTONE-6.md](docs/MILESTONE-6.md) describes an older flat map. The screen is the globe in `globe.js` now. Do not "restore" that note.

## Just landed: the globe zoom and the dive into a course

Scroll direction and the dead first zoom landed in `2f2e223` (Antti, with Claude). Do not flip the wheel sign again, and do not remove the zoom floor.

- A plain wheel uses `atlas.view.zoom - dy * 0.0024`. On a Mac trackpad with natural scrolling, swipe up is a positive `deltaY` and zooms out. Swipe down zooms in. Pinch is unchanged (`ctrlKey`, `zoom - dy * 0.008`).
- The world view rests at zoom 2.35, but the camera already stops pulling back around zoom 3.6 to 4.7, depending on canvas height. Zoom spent below that drew the same picture, so the first scrolls looked dead until a marker dive climbed past it. `clampViewZoom` / `farthestZoom` in `globe.js` hold the view at that floor. `drawAtlas` lifts an idle view up to the floor once the globe has drawn.
- Wheel events in the first 450 ms of a regular flight (`ATLAS_WHEEL_GRACE_MS`) are treated as trackpad momentum and do not cancel the flight. A later wheel still sets `atlas.anim = null` and takes over. The Munich introduction allows immediate interruption while the globe is visible.

Antti confirmed both in Safari.

**The planet-to-chase flight is in. Antti checked it in Safari on 10 December 2026 and the hand-over feels right.** One eased curve runs from orbit to the chase pose and back. The globe draws it down to a straight-down view 5 km across, then the ride camera takes over with the same picture and tips into chase. **T** in a ride rises the same way. The 5 km "Race <name>?" dialog is built. Details and the constants are in the roadmap under "Planet to chase is one flight". If Antti reports a jump, look at the seam first: the wash, the tile readiness check, and the city mesh fade.

## Just landed: one camera, board at real size (waiting for Antti's Safari check)

Chase, race zoom, 1 km and 5 km are now poses of one camera. Every view draws through the tilted renderer (`drawChaseGround`, projected markers), including straight down. Details are in the roadmap under "Milestone: one camera, board at real size".

- The board is the scanned mesh at real size in every view. `CRAFT_DRAW_SCALE`, `cameraIsFlat()`, `withWorldMarker`, `boardViewBlend()` and the flat tile painter are gone. `MODEL_M = 0.5` in `chaseBoard3d.js` scales the glTF, which was authored at 2×.
- Stance, mast, spray and wake lengths are real metres. Gravity on the spray is real.
- Buoy discs and racing-line arrows are real size and only grow to a few pixels once they would vanish (`groundFloorPx`). A white ring (`drawBoardLocator`) fades in round the board once it is under about 14 px long. It is a locator, not a second board. Ask Antti before removing it.
- The **Z** cycle stays chase → race zoom → **1 km** → 5 km → chase. Keep `ZOOM_STOPS` as it is.
- Known, older than this change: going from 5 km back to chase, the map shows as a floating patch against the sky for a moment while the camera tilts. The tilted tile range does not reach the horizon from that height.

## Just landed: gamepad camera (waiting for Antti's Safari check with a pad)

Tap Triangle to cycle cameras or hold it for 1.5 seconds to fly out to the World Map. Releasing Triangle leaves the map open. Tap Triangle again to fly back to the board in chase view, just like **T**. The right stick drags the globe, R1 zooms in and L1 zooms out. Cross picks the nearest visible course or confirms the race offer. Circle dismisses the offer. During a timed lap, Cross confirms leaving and Circle resumes the lap. See `mapPad.js` and `mapPad.test.js`.

In `racingPad`, `pollPadButtons` and `stepPadCamera` in `engine.js`. Details are in the roadmap under "Milestone: gamepad camera".

- Left stick steers, and its click (button 10) is the rail turn. The right stick no longer leans.
- Right stick sideways orbits the chase camera round the board. Pushing up lowers the camera and pulling down raises it, like a third-person game (Antti's choice). Once moved, chase keeps that pose at every speed (`padChase`) instead of the speed blend. Editing **V Camera** hands chase back to the panel's settings.
- Every pad camera move eases in and out (`PAD_EASE_S`). Antti wants smooth camera runs he can film for Instagram, so keep the moves granular and eased.
- The follow lag and the horizon tilt stay when chasing from behind (Antti likes both). Both fade as the camera orbits to the side or the front.
- Right-stick click (button 11) resets to **20 m behind, 5 m above**, straight behind (`PAD_CHASE_DEFAULT`), and returns to the chase stop.
- R1 and L1, held, are a smooth zoom (R1 in, L1 out, Antti's choice): in chase they glide the camera in and out along its line to the board; in race zoom and the overviews they zoom the view (`padViewZoom`, reset when the stop changes). Triangle is the stop cycle. In the customizer, L1 and R1 still switch boards.

## Just landed: globe gestures (waiting for Antti's check on iPad and iPhone)

Details are in the roadmap under "Globe gestures".

- Turning the earth toward a pole no longer zooms in. The camera keeps its height (`zoomAtLat`), and the zoom floor is the farthest camera height.
- Panning and pinching stalled on touch because a second, touch-event handler rewrote the same finger list. Pointer events alone drive the globe now.
- One finger holds the ground under it, two fingers hold the point between them and zoom, and lifting one finger of a pinch keeps panning.
- New tiles reach the GPU four per frame and are decoded first, so a pinch across a zoom level does not freeze.
- The pole is one soft cap in the imagery's edge colour instead of a pinwheel.
- The ride dropped frames on the iPhone. A frame made about 5,000 to 7,000 canvas `stroke()` calls, one per wake segment, crest and droplet ring, and blurred the board shadow with `ctx.filter`. `drawWake` now batches marks by colour, alpha and width (`setWakeInk`, `flushWakeBatch`), racing lines batch by width (`addWorldLineSegment`), and the shadow has no blur. A frame is now about 65 strokes. Keep new wake or line drawing on these batches: set the colour with `setWakeInk`, never `ctx.strokeStyle`, inside `drawWake`.
- Courses with land round them (no city mesh) ran at 4 to 8 fps on Apple devices. The ground shader now lets the GPU clip tiles that reach behind the eye, so `groundQuads` draws one quad per tile instead of splitting them on the CPU, and the shore bank (`liftGroundQuads`) lifts each tile once into a cached, static GPU buffer. Do not reintroduce per-frame tile splitting or height lookups. The `?perf` meter shows `tiles` and `lift` for this.
- The city (Helsinki mesh and the OSM shore) is its own canvas layer between the ground and the game canvas, not copied into the game canvas: the copy cost 15 ms a frame on iPad. Do not draw anything into the game canvas that has to sit under the city. `?perf&shore=copy` is the old copy, for comparison. With `?perf`, script errors show in a red box at the top of the screen.
- Antti confirmed 60 fps riding at 48 km/h on the iPhone and the iPad on 12 December 2026, after clearing Safari's website data once (Safari had kept old module files from plain `http.server`, which mixed versions: `createLiftCache` not found).

## Just landed: publishing the shared tracks (waiting for Antti's check in Safari)

On the World Map, Cmd-C then Cmd-E (Ctrl on other machines) opens a picker for a track library exported from the designer. After a check it replaces the courses everyone sees, on the track board in `cloud.js`, with the leaderboard's write token. Pages load that library and fall back to `efoil-tracks-2026.json`. Details are in the roadmap under "Publishing the shared tracks".

## Just landed: one leaderboard per layout (waiting for Antti's check in Safari)

The leaderboard shows laps from every course with the same layout (same buoys, rounding and gate in metres), wherever it is on the map, and each lap shows its place. Ghosts from another copy move onto the course being ridden. Details are in the roadmap under "One leaderboard per layout". Real laps from Piet's eFoil racing app will be matched by layout too; how to line up their GPS tracks is still open.

## Just landed: one movement from rail to rail, lift-off at 15 km/h (waiting for Antti's check)

Switching sides used to pause at upright: below 30° the turn radius was interpolated from 5000 m, so the board went nearly straight until about 28° of lean, and the roll slowed from the unlean rate to the rider's lean rate at 0°. Now the curvature grows in step with the lean below 30° (`getTurnRadius`; 30° and up unchanged), and a swing keeps its roll rate through upright, easing to the rider's rate over `LEAN_CARRY_S`. Laps with quick switches may be a little faster than before. The board lifts onto the foil at 15 km/h (`BOARD_LIFT_KMH`).

## Just landed: pad saves laps, later HUD fade, waves to lift-off (waiting for Antti's check)

- In the "Save this lap" dialog, ✕ on the pad saves under the name in the box and ○ cancels. The box starts with the last name saved (localStorage `efoil_nickname`). The game loop is paused under the dialog, so `watchPadForForm` in `highscores.js` reads the pad itself.
- The riding HUD and the Pegasus wait 4.5 s (`HUD_IDLE_MS`) before fading. The lap list has room under the last lap so it can scroll clear of the fade.
- Wave sources push harder with speed past the waves' own 1.5 m/s (`WAVE_SOURCE_C_MS`), so the hull keeps making waves up to lift-off. Flying, the mast's source is a long, faint streak (`MAST_WAVE_PRESS`, `MAST_WAVE_HALF_LEN_M`). The rail is unchanged.

## Live: leaderboard columns

The leaderboard is a table now: Rider, Brand, Representing, Line, Avg, Top and Time, each sortable from its header, with the header pinned on top and the rider pinned on the left so the rows scroll sideways on a phone. The save dialog asks which country the rider represents. Top speed and country are new lap fields, so the live D1 board needs `cloudflare/migrate-2026-12-14-lap-stats.sql` before the new worker is deployed; ask Antti before touching the live board. Details are in the roadmap under "Leaderboard columns".

## Live: minimal ride HUD

Antti wants the race to be the focus and the UI as small as possible: mostly white and the blue link colour, no big headlines or coloured pills. While riding, everything but the meter fades out until the mouse moves or the board stops, and the Pegasus shrinks to 65% with its top edge fixed. All links sit in the top-right corner (Z is one of them now). The top left has "vs <ghost>", **G Next lap** (latest lap, best lap, a pinned leaderboard or file ghost, racing lines), and a small lap list that opens on tap. **R** always replays your own latest lap. Details are in the roadmap under "Minimal ride HUD". The dashed touch split shows only on a phone or tablet (`ridingByTouch`: touch points and a coarse main pointer) with no gamepad connected; `ontouchstart` alone also matched Antti's Mac.

## Live: wave simulation (Antti is still testing it)

The water round the board is simulated on the GPU now (`chaseWaves.js`): the hull pushes a bow wave and a V wake with crests behind it, the mast and the rail leave their own small wakes, and foam comes off the middle of the tail and breaks into lace as it fades. The ground shader lights the waves from their slopes over the satellite water. The old stroked wave fans and the bead-line wash are off while the sim runs. Details and the tuning constants are in the roadmap under "Milestone: wave simulation". Check 60 fps on the iPhone with `?perf` before building on it.

## First visit and ride audio

### Startup and camera sequence

1. [firstRide.js](firstRide.js) checks `efoil_sim_visited`, `efoil_last_ride_id`, locally saved courses and the `track` and `data` query parameters. Only a fresh visit without a course choice gets the invitation. The visit is recorded on entry, even if the player explores the globe. Without usable persistent storage the guide is skipped.
2. [soundCheck.js](soundCheck.js) silently checks playback. A browser block opens `#soundCheck`. Allow audio with a click, tap or key press, or choose **Continue muted**. A saved mute skips checks until unmute. The controls guide is separate from the permission dialog and can appear even when autoplay works.
3. [engine.js](engine.js) uses `watchFirstRide` and `stepFirstRide` to enable `#rideStart` inside `#rideGuide` in [index.html](index.html). The map needs its final resting zoom, completed tile requests and the last batch of GPU uploads. [globe.js](globe.js) reports `pendingUploads`. Failed tiles can fall back. The target is `SFT - Munich 2026` (`pmssg1m0q7ti4`), with a Munich or München name fallback for a republished course.
4. Pointer movement, Tab and idle time leave the controls visible. Using the map dismisses the invitation. The native **Let's GO!** button calls `diveToPreset` with `intro: true`. The destination message replaces the controls immediately. The 12-second `FIRST_RIDE_FLIGHT_MS` clock advances by at most 100 ms per visible frame. It continues from `atlas.anim.flight` to `camFlight` at the 5 km handoff. Keep the message until the camera reaches the board.
5. The guide fades at landing. The normal course reveal shows gates and buoys, then traces the racing line and follows it when needed. `INTRO_LINE_MS` is 20,000 on all courses with a path. Regular course selections keep their own flight timing.

### Sound rules

[waterSound.js](waterSound.js) blends quiet lake ambience, hull wash and wind using speed and displayed foil lift. Hull wash builds up to `BOARD_LIFT_KMH` (15 km/h) and the wake follows a stop. Songbirds play above 60 m and below 80 m. The hawk starts at 80 m. Lap music reaches zero at 100 m and resumes at its current position on descent. A start above 53 km/h selects `game_music_epic.mp3` for the whole lap. Exactly 53 km/h uses `game_music.mp3`. **M** toggles all audio and saves `efoil_sound`. See [recording credits and playback checks](assets/audio/README.md).

### Recheck after changes

- Run `node --test *.test.js`. The #88 release passed 59 tests. For focused checks run `node --test firstRide.test.js globe.test.js soundCheck.test.js waterSound.test.js`.
- Open the root URL in a fresh private session. A clean local port also works, for example `python3 serve.py 8091` and [http://127.0.0.1:8091/](http://127.0.0.1:8091/). Reloading after landing keeps the track URL and skips the invitation. Leave saved rides intact.
- Test blocked audio, allowed autoplay and **Continue muted**. Wait several seconds and move the pointer over the guide. The camera should stay put. Activate the button by click, touch or focused Enter. Check the message through the descent, its fade on landing and the path at roughly halfway after 10 seconds of tracing.
- In separate fresh sessions, drag or zoom the map to dismiss the guide, then try a [direct Munich link](https://akoskinen.github.io/efoilracing/?track=saved_pmssg1m0q7ti4). Check that neither route starts a guided flight.
- Chrome and native macOS WebKit covered the first-ride flow. Chrome touch emulation covered portrait and landscape. Safari remote automation was disabled. Physical iOS and PS4 checks remain useful for input changes.

## Just landed: imported ghosts lean and settle (waiting for Antti's check in Safari)

GPX and CSV logs have no lean or ride height, so their ghosts rode flat and snapped on and off the foil. `ghostPose.js` fills in what a ghost lacks the first time it plays (`ensureGhostPose` in `getGhostPosition`): the yaw rate measured from its positions, solved backwards through the sim's own turn rate (`turnRateAt`, the same sum `update()` turns the board by) for the lean, smoothed and limited to the rider's roll rate, centred in time; and the ride height eased with the board's own takeoff and touchdown times below 15 km/h, so the hull wake comes and goes. A log that moves but reads 0 km/h (RaceChrono's CSV keeps m/s in a `speed` column the importer doesn't read) gets its speed from its positions. Laps recorded in the sim keep their own lean and height. On a real sim lap the inferred lean matched the recorded one with correlation 0.995 and about 7° RMS. Branch `cursor/ghost-lean`.

## Just landed: the board's reflection is a solid that ripples (waiting for Antti's check in Safari)

The mirrored board used to drop every sky-facing triangle and draw both sides, so it always showed the hull, even leaned toward a low camera, where the water really mirrors the deck. Now `mirrorGroup` in `chaseBoard3d.js` draws the whole board, both sides (the scan's triangles do not all wind the same way, so one side left holes), after a depth-only pass bent the same way and pushed back a hair (`polygonOffset`), so only the face a camera under the water would see shows. It also bends with the wave sim: `chaseWaves.js` reads back a 48-cell slope window round the board once a frame (`probe`, right after `step`, before the ground draws, so the read waits only on the sim), and the reflection's vertex shader moves each mirrored point 2·depth·slope (`setReflectionWaves`). Only in chase and race zoom. `?perf` shows `refl` as the share of frames that rippled.

## Just landed: ride height on the foil (waiting for Antti's check in Safari)

From Antti's brief (dynamic ride height, throttle bias, foil wake). Steps 1 to 5 are in; the wake turbulence (6 and 7) comes after he has felt the height. `rideHeight.js` is the model, `stepRideHeight` in `engine.js` runs it, and `rideHeightM` is the deck height the stance (`foilStance(liftM, roll, rideM)`) flies at. `shownBoardLiftM` still means only on or off the foil.

- A seeded wobble of about ±5 cm, half that in a full carve.
- Adding throttle lifts the board (a full squeeze about 20 cm), easing off dips it (about 21 cm), and it settles back like a damped spring. The foil answers late and soft (Antti found it too direct): the trigger is felt after 0.12 s (`throttleDelayS`) and builds over 0.3 s (`throttleLagS`), so the height starts moving after about a quarter second and peaks after about 0.9 s. The pad trigger and the ↑ key both count. Pumping in time builds higher.
- Riding steady flies higher (Antti, 21 Dec 2026): while the lean stays within 5° and the rider has not switched sides more than twice in 1.25 s, the board creeps up 1 cm/s, to at most 15 cm over the nominal. A deeper turn or quicker weaving gives it back at 2 cm/s (`steady*` in `RIDE_TUNING`). Off the foil it drops away.
- The low rail stays clear: the height is pushed up to `railFloorM` at the lean (about 68 cm at 55°), so a low wobble never catches the rail early.
- Top speed moves with how much mast is in the water: −3.3% at 15 cm, +2.5% at 72 cm (`speedScaleAt`, through `mastEquivalentM` so a carve held up by the floor is not counted as riding high).
- Over 74 cm the prop breaches: no thrust for 0.6 s and the board sinks. Under 6 cm the hull touches down: about 9 km/h scrubbed and a sheet of spray. Neither applies past 55° (the rail turn).
- Laps record `rideM` in every frame and the ghost replays it. Older laps fly at the nominal 50 cm.
- The board pitches about the wing with its flight path (`boardPitchDeg`, `createPitch`): the climb over the speed, plus the angle of attack the foil needs (level at 50 km/h, up to about 4.5° nose up just off the water) and a little more while a climb speeds up. On the water the bow rises about 4° at 10 km/h. Takeoff noses up about 8°; settling off the foil stays near flat. The climb-and-dip part calms with speed (half by 55 km/h, `calmFromKmh`/`calmSpanKmh`), since fast a small pitch is already a hard climb, and the board eases into a new pitch over 0.28 s (`tauS`) after its climb is smoothed over 0.15 s (Antti found 0.12 s twitchy). A full throttle squeeze swings the pitch about 7° at 20 km/h, 4° at 30, under 2° at 45. Ghosts and replays get the same from their recorded height (`ghostPitchRad`). `pose.pitch` in `chaseBoard3d.js` turns the model.
- The mast gauge right of the speed shows the height, the breach and touchdown zones and the 50 cm mark, and a pink tick for the ghost within 40 m.

## Next: commentary

Antti's friend Kai, a professional commentator, records the clips with the studio at https://akoskinen.github.io/efoilracing/studio/ (`studio/`): 40 race moments, each with a code, a looping scene and a NOW cue; he sends the takes as WhatsApp voice messages. `docs/COMMENTARY.md` has the voice folders, the moments and what the game still needs before it can play them (a list file per voice, fallbacks, a voice picker, detecting the new moments, a director).

## How to work

- One milestone at a time. The planet-to-chase flight is in and checked. One camera with the board at real size is in. The gamepad camera is in, waiting for Antti's check with a pad. The scroll direction and the zoom floor are already in. Leave them.
- Antti's words for the goal matter more than a comment in the code when the two disagree.
- Check HUD controls with a finger and a mouse. Aim for a 44 px hit target. The regular HUD uses `bindChromeTap` in `engine.js`. Keep the native click on `#rideStart` so keyboard activation works and the sound gesture cannot start the flight.
- Commit on a branch cut from `main` and push so he can pull. Tell him the branch name and what to try, in Safari. Do not push to `main` without his go-ahead, because `main` is the live site.
