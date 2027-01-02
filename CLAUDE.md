# Brief for taking over eFoil Racing

You are continuing Antti Koskinen's eFoil racing simulator. The previous session stopped after writing the handoff, not after fixing the map. Read [docs/ROADMAP.md](docs/ROADMAP.md) before you change code. It has the file map, the current control mapping, and the decisions that are already closed. This note is the assignment. The roadmap is the detail.

## Start here

```bash
git checkout main
git pull
python3 serve.py
```

Open http://127.0.0.1:8081/. There is no build step. The pages start through `boot.js`, which loads every module as `name.js?v=<ETag>` through an import map, so a browser never mixes cached old modules with new ones after a push to GitHub Pages (Pages lets browsers keep files for ten minutes). A new module must be added to `MODULES` in `boot.js`; `boot.test.js` fails until it is. `boot.js` also asks for all the game's modules at once (`modulepreload`), and no `<audio>` in `index.html` loads by itself: 15 MB of sound used to come before the code (branch `cursor/code-first`, 29 December 2026). `serve.py` is `http.server` with caching off: plain `http.server` let Safari, above all on the iPhone, keep running old JavaScript after a pull. For a phone on the same Wi-Fi, Antti runs `python3 serve.py 8081 0.0.0.0` himself. Tests are `node --test *.test.js`.

`main` is the base now. On 10 December 2026 Antti merged the whole stack (rail turn #79, globe #80, mast spray, chase camera, real-size board and gamepad camera #82) into `main` as `194dfe8`. The old `cursor/*-cb0f` branches are history. Do not commit to them.

On 16 December 2026 Antti published the next stack to `main`: shared tracks, one leaderboard per layout, the minimal ride HUD, the wake changes, the wave simulation, leaderboard columns, the rail-to-rail turn, pad saves, and the commentary studio. He checked them in Safari and called them great. The branches they came on (`cursor/wake-start`, `cursor/wave-sim`, `cursor/leaderboard-columns`, `cursor/commentary-studio` and the ones under them) are history now.

On 24 December 2026 Antti published the stack from `cursor/real-water` up to `cursor/nazare`: real water, the phone layout, Menton, the foil's V wake and motor, swell, breaking waves at Peniche, jumps and wipeouts, one true scale, the sound of the sea, and Nazaré. Those branches are history now. The same day he published `cursor/start-place`: the World Map on a first visit, the last place after that, and the start behind the break. Then `cursor/swell-sets` (the Swell slider, sets, the wave's live height) and `cursor/speed-lens` (a lens that opened with speed, fixed wide since 26 December). The sections below still say what he has not checked on the iPhone or with a pad.

On 25 December 2026 Antti published `cursor/real-laps`, `cursor/throttle-slider` and `cursor/one-thumb` together: the app's real laps as ghosts, and the one-thumb control for touch screens, which Antti tried and is "super happy with". Those branches are history now.

On 27 December 2026 Antti published `cursor/underwater`, `cursor/board-setup` and `cursor/replay-race` together: the view from under water, the Laird with its board setup, and the group replay. Those branches are history now. He has not checked them on the iPhone yet. Later that day he published `cursor/nazare-cliff` too, and says the iPhone "runs great", then `cursor/sim-address`, `cursor/lap-check`, `cursor/replay-camera` and `cursor/reflection-speed`, and on 28 December `cursor/delete-laps`, `cursor/leaderboard-touch`, `cursor/ipad-keys`, `cursor/touch-speed`, `cursor/more-wings`, `cursor/belgium-tracks` (Belgium has only the Technical track until Antti rebuilds the others), `cursor/track-designer`, `cursor/replay-freeze` and `cursor/epic-50`, and on 29 December `cursor/share-replay`, `cursor/share-path`, `cursor/slow-links`, `cursor/app-sign-in`, `cursor/mouse-camera`, `cursor/menton-film`, `cursor/course-links`, `cursor/code-first`, `cursor/course-list`, `cursor/piet-points` and `cursor/path-tour`, and on 30 December `cursor/copyright-notice`, `cursor/app-close`, `cursor/quiet-start`, `cursor/piet-video` and `cursor/web-app-rotate`, and on 31 December `cursor/own-real-laps`, `cursor/clean-music` (with `cursor/empty-list`) and `cursor/app-country`, and on 1 January 2027 `cursor/fair-leaderboard` (with `cursor/ipad-top`), `cursor/underwater-pause`, `cursor/water-check`, `cursor/bubble-speed`, `cursor/wet-lens`, `cursor/wing-breach`, `cursor/lens-emerge` and `cursor/wake-haze`, and on 2 January `cursor/best-lap` and `cursor/pad-menu`. Those branches are history now.

`main` is published on GitHub Pages at https://sim.efoil.racing/ (the `CNAME` file sets the address, never delete it; old akoskinen.github.io/efoilracing links are sent on), so a push to `main` goes live. Do new work on a branch cut from `main`, open a pull request against `main`, and merge only when Antti says so.

Antti tests by pulling the branch and reloading in Safari, with a trackpad. Tell him the branch name when something is ready to try. A headless Chrome check missed both globe bugs below. Verify the map in Safari.

## What is already in good shape

Leave this alone unless a bug in it is reported again.

- Rail turn: Shift or a stick click, including a press held through upright. Rail spray, a thicker wake, and ripples. See `railTurn.js`.
- (The mast's spray and line are much slighter since 23 December 2026, see "the foil's V wake" below; where this differs, that section wins.) Mast spray leans with the mast and climbs halfway from the water to the underside of the board at full speed. Droplets stay visible until they hit the water, then leave a ring that fades in 1.25 s (`SPLASH_LIFE_S`). Rail and wing-tip drops leave rings too, about a third of them (`SIDE_RING_ODDS`). They do not bounce off the board. See `chaseSpray.js`. Every slim wake line (mast, wing tip, rail, and the ghost's) is a faint 15% hairline (`WAKE_LINE_ALPHA` in `engine.js`), so the droplets and rings do most of the work. The wing-tip and rail lines fade after 25 m or 3 s, whichever comes first (`TIP_WAKE_LIFE_S`), so they don't stay on the water when the rider stops. The mast line starts at the mast. Antti tried starting it where the drops land, and then no line at all, and settled on this on 13 December 2026.
- The pink ghost uses the same spray, tinted. A replay of your own lap stays white.
- The globe can be dragged and thrown, pinch-out zooms in, and closer zooms ask for sharper Esri tiles. Imagery stays Esri. One course on a marker flies straight in and the mesh loads when the flight lands. Several layouts on one spot open a list.

[docs/MILESTONE-6.md](docs/MILESTONE-6.md) describes an older flat map. The screen is the globe in `globe.js` now. Do not "restore" that note.

## Just landed: the globe zoom and the dive into a course

Scroll direction and the dead first zoom landed in `2f2e223` (Antti, with Claude). Do not flip the wheel sign again, and do not remove the zoom floor.

- A plain wheel uses `atlas.view.zoom - dy * 0.0024`. On a Mac trackpad with natural scrolling, swipe up is a positive `deltaY` and zooms out. Swipe down zooms in. Pinch is unchanged (`ctrlKey`, `zoom - dy * 0.008`).
- The world view rests at zoom 2.35, but the camera already stops pulling back around zoom 3.6 to 4.7, depending on canvas height. Zoom spent below that drew the same picture, so the first scrolls looked dead until a marker dive climbed past it. `clampViewZoom` / `farthestZoom` in `globe.js` hold the view at that floor. `drawAtlas` lifts an idle view up to the floor once the globe has drawn.
- Wheel events in the first 450 ms of a flight (`ATLAS_WHEEL_GRACE_MS`) are treated as trackpad momentum and do not cancel the flight. A later wheel still sets `atlas.anim = null` and takes over.

Antti confirmed both in Safari.

**The planet-to-chase flight is in. Antti checked it in Safari on 10 December 2026 and the hand-over feels right.** One eased curve runs from orbit to the chase pose and back. The globe draws it down to a straight-down view 5 km across, then the ride camera takes over with the same picture and tips into chase. **T** in a ride rises the same way. The 5 km "Race <name>?" dialog is built. Details and the constants are in the roadmap under "Planet to chase is one flight". If Antti reports a jump, look at the seam first: the wash, the tile readiness check, and the city mesh fade.

## Just landed: one camera, board at real size (waiting for Antti's Safari check)

Chase, race zoom, 1 km and 5 km are now poses of one camera. Every view draws through the tilted renderer (`drawChaseGround`, projected markers), including straight down. Details are in the roadmap under "Milestone: one camera, board at real size".

- The board is the scanned mesh at real size in every view. `CRAFT_DRAW_SCALE`, `cameraIsFlat()`, `withWorldMarker`, `boardViewBlend()` and the flat tile painter are gone. `MODEL_M = 0.5` in `chaseBoard3d.js` scales the glTF, which was authored at 2×.
- Stance, mast, spray and wake lengths are real metres. Gravity on the spray is real.
- Buoy discs and racing-line arrows are real size and only grow to a few pixels once they would vanish (`groundFloorPx`). No ring round the board from high up (Antti, 23 December 2026): the wake shows where the rider is, and once that is under a pixel `drawFarWake` draws its last stretch as a fine white line. The pink ghost keeps its ring.
- The **Z** cycle stays chase → race zoom → **1 km** → 5 km → chase. Keep `ZOOM_STOPS` as it is.
- While the eye is still high on the way from 5 km back to chase, the tiles are those of what the camera sees (`highChaseTiles`), with plain ground under any that are missing. Before, the map hung in the sky as a patch.

## Just landed: gamepad camera (waiting for Antti's Safari check with a pad)

Tap Triangle to cycle cameras or hold it for 1.5 seconds to fly out to the World Map. Releasing Triangle leaves the map open. Tap Triangle again to fly back to the board in chase view, just like **T**. The right stick drags the globe, R1 zooms in and L1 zooms out. Cross picks the nearest visible course or confirms the race offer. Circle dismisses the offer. During a timed lap, Cross confirms leaving and Circle resumes the lap. See `mapPad.js` and `mapPad.test.js`.

In `racingPad`, `pollPadButtons` and `stepPadCamera` in `engine.js`. Details are in the roadmap under "Milestone: gamepad camera".

- Left stick steers, and its click (button 10) is the rail turn. The right stick no longer leans.
- Right stick sideways orbits the chase camera round the board. Pushing up lowers the camera and pulling down raises it, like a third-person game (Antti's choice). Once moved, chase keeps that pose at every speed (`padChase`) instead of the speed blend. Editing **V Camera** hands chase back to the panel's settings.
- Every pad camera move eases in and out (`PAD_EASE_S`). Antti wants smooth camera runs he can film for Instagram, so keep the moves granular and eased.
- The follow lag and the horizon tilt stay when chasing from behind (Antti likes both). Both fade as the camera orbits to the side or the front.
- Right-stick click (button 11) resets to **20 m behind, 5 m above**, straight behind (`PAD_CHASE_DEFAULT`), and returns to the chase stop. Clicked again from there it goes in close, see "the camera by trackpad and mouse".
- R1 and L1, held, are a smooth zoom (R1 in, L1 out, Antti's choice): in chase they glide the camera in and out along its line to the board; in race zoom and the overviews they zoom the view (`padViewZoom`, reset when the stop changes). Triangle is the stop cycle. In the board setup, L1 and R1 change the part and the D-pad the choice.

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

Deleting laps there (Cmd-C, Cmd-E) needs the board's write token, which each browser keeps per address. It asks when it has none (`deleteLapsAsking` in `cloud.js`). Never put the token in the code or in a chat.

The leaderboard shows laps from every course with the same layout (same buoys, rounding and gate in metres), wherever it is on the map, and each lap shows its place. Ghosts from another copy move onto the course being ridden. Details are in the roadmap under "One leaderboard per layout". Real laps from Piet's eFoil racing app will be matched by layout too; how to line up their GPS tracks is still open.

## Just landed: one movement from rail to rail, lift-off at 15 km/h (waiting for Antti's check)

Switching sides used to pause at upright: below 30° the turn radius was interpolated from 5000 m, so the board went nearly straight until about 28° of lean, and the roll slowed from the unlean rate to the rider's lean rate at 0°. Now the curvature grows in step with the lean below 30° (`getTurnRadius`; 30° and up unchanged), and a swing keeps its roll rate through upright, easing to the rider's rate over `LEAN_CARRY_S`. Laps with quick switches may be a little faster than before. The board lifts onto the foil at 15 km/h (`BOARD_LIFT_KMH`).

## Just landed: pad saves laps, later HUD fade, waves to lift-off (waiting for Antti's check)

- In the "Save this lap" dialog, ✕ on the pad saves under the name in the box and ○ cancels. The box starts with the last name saved (localStorage `efoil_nickname`). The game loop is paused under the dialog, so `watchPadForForm` in `highscores.js` reads the pad itself.
- The riding HUD and the Pegasus wait 4.5 s (`HUD_IDLE_MS`) before fading. The lap list has room under the last lap so it can scroll clear of the fade.
- Wave sources push harder with speed past the waves' own 1.5 m/s (`WAVE_SOURCE_C_MS`), so the hull keeps making waves up to lift-off. Flying, the mast's source is a long, faint streak (`MAST_WAVE_PRESS`, `MAST_WAVE_HALF_LEN_M`). The rail is unchanged.

## Live: leaderboard columns

The leaderboard is a table now: Rider, Brand, Representing, Line, Avg, Top and Time, each sortable from its header, with the header pinned on top and the rider pinned on the left so the rows scroll sideways on a phone. The save dialog asks which country the rider represents. Top speed and country are new lap fields, so the live D1 board needs `cloudflare/migrate-2026-12-14-lap-stats.sql` before the new worker is deployed; ask Antti before touching the live board. Details are in the roadmap under "Leaderboard columns".

## Just landed: the leaderboard scrolls by finger and looks like the board setup (waiting for Antti's check in Safari and on the iPad)

Branch `cursor/leaderboard-touch`, 28 December 2026. Details are in the roadmap under "Finger scrolling and the board setup's look".

- The page cancels finger drags everywhere but in a list of panels (`touchmove` in `engine.js`). A new panel that scrolls must be added to it, or it won't move on a touch screen.
- Behind the leaderboard is the ride, blurred, as in the board setup (Antti likes that look). `backdrop.js` takes the picture for both. Keep it: thin lines, no boxes.

## Just landed: the keys on the iPad (waiting for Antti's check with the Magic Keyboard)

Branch `cursor/ipad-keys`, 28 December 2026. After a rail turn by thumb the hidden switch for the buzz kept the focus, and every key but B was taken for typing. Ask `keyIsForField` in `keyFocus.js` whether a key is for a field, never the tag name, and never leave the focus on something unseen. Details are in the roadmap under "Keys on the iPad".

## Live: minimal ride HUD

Antti wants the race to be the focus and the UI as small as possible: mostly white and the blue link colour, no big headlines or coloured pills. While riding, everything but the meter fades out until the mouse moves or the board stops, and the Pegasus shrinks to 65% with its top edge fixed. All links sit in the top-right corner (Z is one of them now). The top left has "vs <ghost>", **G Next lap** (latest lap, best lap, a pinned leaderboard or file ghost, racing lines), and a small lap list that opens on tap. **R** always replays your own latest lap. Details are in the roadmap under "Minimal ride HUD". The touch controls show only on a phone or tablet (`ridingByTouch`: touch points and a coarse main pointer) with no gamepad connected; `ontouchstart` alone also matched Antti's Mac.

## Live: wave simulation (Antti is still testing it)

The water round the board is simulated on the GPU now (`chaseWaves.js`): the hull pushes a bow wave and a V wake with crests behind it, the mast and the rail leave their own small wakes, and foam comes off the middle of the tail and breaks into lace as it fades. The ground shader lights the waves from their slopes over the satellite water. The old stroked wave fans and the bead-line wash are off while the sim runs. Details and the tuning constants are in the roadmap under "Milestone: wave simulation". Check 60 fps on the iPhone with `?perf` before building on it.

## First visit and ride audio

The sim opens on the World Map until the player has ridden somewhere, then at the course or surf spot ridden last (Antti, 24 December 2026). A course link wins over both. `startPlace` in `firstRide.js` is the one rule, `openStartPlace` in `engine.js` runs it, and the last place is `efoil_last_ride_id` in localStorage. Shared courses load a moment after the start, so nothing is drawn until then (`startHold`), for at most 1.5 s before the map shows. A course link waits up to 40 s, with "Loading the course…", and says so when the course is not shared any more or couldn't be loaded (branch `cursor/course-links`, 29 December 2026). The board's list wins over the backup file unless it is later than 5 s and the file is there (`pickLibrary` in `trackSchema.js`, branch `cursor/course-list`). The player's own saved tracks never open by themselves.

While the page loads, only the Pegasus shows. The links, the menu and the meter fade in with the first picture, when they work (`body.starting`, `showControls` in `engine.js`; branch `cursor/quiet-start`, 30 December 2026).

On a first visit the map also shows the controls guide. Its **Let's GO!** button flies to SFT Munich; using the map dismisses it. The browser remembers the visit in `efoil_sim_visited`.

`soundCheck.js` silently checks the players at startup. The sound dialog appears when playback needs a gesture. A saved mute skips the checks until unmute.

`waterSound.js` blends [lake, hull and bird recordings](assets/audio/README.md) with a faint breeze baked into the lake sample. Water is quiet at rest, builds up to 15 km/h and fades into wind with the actual board lift. The wake follows a stop. Above 60 m the camera hears songbirds, then a hawk from 80 m. The lap soundtrack fades to silence at 100 m and returns on descent. A start at 50 km/h or faster plays `game_music_epic.mp3` for that lap. **M** (or its link) steps through music and commentary on, music off, commentary off, both off (Antti, 26 December 2026; `SOUND_CHOICES`, remembered as `efoil_music`). The water, wind and motor always play. Only the sound dialog's skip mutes everything (`efoil_sound`), and M brings it back. **Only the start of a timed lap, or of a replay's lap, may start the music**: after a pause it goes on only if it was playing (`musicHeld`). After the finish it fades out once, under any dialog, and is never held: cut by the save dialog and let back in, the old lap's music came back just before the next lap (Antti, 26 December 2026). Branch `cursor/water-ambience`.

## Just landed: imported ghosts lean and settle (waiting for Antti's check in Safari)

GPX and CSV logs have no lean or ride height, so their ghosts rode flat and snapped on and off the foil. `ghostPose.js` fills in what a ghost lacks the first time it plays (`ensureGhostPose` in `getGhostPosition`): the yaw rate measured from its positions, solved backwards through the sim's own turn rate (`turnRateAt`, the same sum `update()` turns the board by) for the lean, smoothed and limited to the rider's roll rate, centred in time; and the ride height eased with the board's own takeoff and touchdown times below 15 km/h, so the hull wake comes and goes. A log that moves but reads 0 km/h (RaceChrono's CSV keeps m/s in a `speed` column the importer doesn't read) gets its speed from its positions. Laps recorded in the sim keep their own lean and height. On a real sim lap the inferred lean matched the recorded one with correlation 0.995 and about 7° RMS. Branch `cursor/ghost-lean`.

## Just landed: the board's reflection is a solid that ripples (waiting for Antti's check in Safari)

The mirrored board used to drop every sky-facing triangle and draw both sides, so it always showed the hull, even leaned toward a low camera, where the water really mirrors the deck. Now `mirrorGroup` in `chaseBoard3d.js` draws the whole board, both sides (the scan's triangles do not all wind the same way, so one side left holes), after a depth-only pass bent the same way and pushed back a hair (`polygonOffset`), so only the face a camera under the water would see shows. It also bends with the wave sim: `chaseWaves.js` reads back a 48-cell slope window round the board once a frame (`probe`, right after `step`, before the ground draws, so the read waits only on the sim), and the reflection's vertex shader moves each mirrored point 2·depth·slope (`setReflectionWaves`). Only in chase and race zoom. `?perf` shows `refl` as the share of frames that rippled.

The sim may shift no point of the reflection more than 5.5 cm (`REFLECT_SWAY_M`), and by the water's true slope, without the lighting's gain. The board's own wake slopes away on both sides under the tail, and unlimited it pulled the reflection into a wide delta (Antti, 25 December 2026: a "space shuttle"). With only that it was stiff, so `HULL_RIPPLES` in `chaseBoard3d.js` bends it as well (Antti: some deforming, but true to the board's shape). They run nearly along the hull, which bends it from side to side and keeps its width; ripples that run across it make it fat and thin by turns. They pass faster the faster the board goes (`ripplePace`; Antti, 27 December 2026: one pace for every speed hid the speed), but slower than they really would, or it shivers. The phone has only these.

## Just landed: ride height on the foil (waiting for Antti's check in Safari)

From Antti's brief (dynamic ride height, throttle bias, foil wake). Steps 1 to 5 are in; the wake turbulence (6 and 7) comes after he has felt the height. `rideHeight.js` is the model, `stepRideHeight` in `engine.js` runs it, and `rideHeightM` is the deck height the stance (`foilStance(liftM, roll, rideM)`) flies at. `shownBoardLiftM` still means only on or off the foil.

- A seeded wobble of about ±5 cm, half that in a full carve.
- Adding throttle lifts the board (a full squeeze about 20 cm), easing off dips it (about 21 cm), and it settles back like a damped spring. The foil answers late and soft (Antti found it too direct): the trigger is felt after 0.12 s (`throttleDelayS`) and builds over 0.3 s (`throttleLagS`), so the height starts moving after about a quarter second and peaks after about 0.9 s. The pad trigger and the ↑ key both count. Pumping in time builds higher.
- Riding steady flies higher (Antti, 21 Dec 2026): while the lean stays within 5° and the rider has not switched sides more than twice in 1.25 s, the board creeps up 1 cm/s, to at most 15 cm over the nominal. A deeper turn or quicker weaving gives it back at 2 cm/s (`steady*` in `RIDE_TUNING`). Off the foil it drops away.
- The low rail is held clear by springs, never by a hard limit (Antti felt the old clamp as a hard stop): `carve*`, `water*` and `rollSinkMs2` in `RIDE_TUNING`. A steady 55° carve flies at about 66 cm. A hard switch below about 23 km/h loses lift and dips the rail 2 to 5 cm into the water: `createSplash` then throws a sheet sideways, pushes one wave at that spot and plays the splash, for the rider, ghosts and replays.
- The hull floats (Antti, 23 December 2026): in a dive the nose goes in first, 1.2 m ahead of the mast, and the water turns the board nose-up while the tail goes on sinking, then the steeper wing flies it out. `hullPush` in `rideHeight.js` works out the push from the depth, sinking and speed of each slice of the hull (`HULL_TUNING`); `hullDip` says where it is wet, for the splash and the speed it scrubs. Laps record `pitchDeg`; older ones get their pitch from `ghostPitchRad`.
- Top speed moves with how much mast is in the water: −3.3% at 15 cm, +2.5% at 72 cm (`speedScaleAt`, through `mastEquivalentM` so a carve held up by the floor is not counted as riding high).
- Over 74 cm the prop breaches: no thrust for 0.6 s and the board sinks. A dip into the water scrubs a little speed, more the deeper it goes. No breach in the first second after a rail turn, which carries the board high.
- Laps record `rideM` in every frame and the ghost replays it. Older laps fly at the nominal 50 cm.
- The board pitches about the wing with its flight path (`boardPitchDeg`, `createPitch`): the climb over the speed, plus the angle of attack the foil needs (level at 50 km/h, up to about 4.5° nose up just off the water) and a little more while a climb speeds up. On the water the bow rises about 4° at 10 km/h. Takeoff noses up about 8°; settling off the foil stays near flat. The climb-and-dip part calms with speed (half by 55 km/h, `calmFromKmh`/`calmSpanKmh`), since fast a small pitch is already a hard climb, and the board eases into a new pitch over 0.28 s (`tauS`) after its climb is smoothed over 0.15 s (Antti found 0.12 s twitchy). A full throttle squeeze swings the pitch about 7° at 20 km/h, 4° at 30, under 2° at 45. Ghosts and replays get the same from their recorded height (`ghostPitchRad`). `pose.pitch` in `chaseBoard3d.js` turns the model.
- The mast gauge right of the speed shows the height, the breach and touchdown zones and the 50 cm mark, and a pink tick for the ghost within 40 m.

## Just landed: real water, sun, sky and far hills (waiting for Antti's check in Safari and on the iPhone)

First step of the realism plan Antti picked on 22 December 2026 (water on every course, then Munich as a detailed venue, then Menton, then race-day life; ask before starting the next). Branch `cursor/real-water`. Details are in the roadmap under "Milestone: real water".

- The satellite photo is only used for land and the shallows. Water is shaded in `chaseWater.js`: its own colour, sky reflection, sun glitter, wind ripples and gusts, with the wave sim's slopes and foam on top. `?water=0` is the old photo, for comparison.
- Every light uses one sun, `SUN_DIR` in `chaseAir.js` (south, 40° up). Do not give a new layer its own.
- `data/venues/` holds a water map and the far hills for every shared course. **After adding a course at a new place, run `node tools/bakeVenues.mjs`** (about 20 s); `venueWater.test.js` fails until it is there. Set the water's colour by hand as `tint` in `data/venues/index.json`; the script keeps it. A course without files builds the same maps in the browser.
- From 1200 m to 3000 m of eye height it all fades back to the plain washed photo, so the 5 km view and the globe hand-over are unchanged.

## Just landed: the phone (waiting for Antti's check on the iPhone)

Same branch, `cursor/real-water`. Details are in the roadmap under "Milestone: the phone".

- Speed: the droplet rings are GPU points in the ground renderer (`chaseRings.js`), not canvas arcs. Shader variables are looked up once (`glLocations.js`); do not call `gl.getUniformLocation` in a frame. Touch devices do not read the wave sim back; the board's reflection has only its own ripples there (`setReflectionRipple`). `viewCamera()` returns one shared camera a frame, so never write to it.
- Lens (wider since 28 December 2026, see "speed on the iPhone and iPad"): `focalLength(viewH, viewW)` never sees less than 53° across, so a phone held upright is no telephoto. A phone (`ON_PHONE`, `body.phone`) starts with a low, close chase camera (`CHASE_PHONE`).
- Layout on a phone: lap time and ghost gap top left, speed and height gauge top right, one Menu button for the links (with the leaderboard), nothing over the board. The CSS is the `body.phone` block at the end of the styles in `index.html`.
- Controls on every touch screen are one thumb (Antti, 25 December 2026): up is power, sideways is lean, past the big arrows is the rail turn, and lifting it lets go of both (`touchDrive.js`). The control never moves: bottom middle upright, the middle of the right half sideways. Every other finger is the camera's: swipe, pinch, double tap to reset (`touchView.js`). The thumb feeds `racingPad()` as a gamepad would. A buzz where the browser can (`haptics.js`, not on current iPhones). Hidden on a desktop and with a gamepad connected.

## Just landed: Menton as a real town (waiting for Antti's check in Safari and on the iPhone)

Branch `cursor/menton-town`, on top of `cursor/real-water`. Details are in the roadmap under "Milestone: Menton town".

- `chaseTown.js` draws the measured hillside, 5,893 real buildings and the basilica's bell tower, from three files (2.3 MB) in `data/venues/`. The grey OSM boxes are only the fallback when those files fail to load.
- Baked by `node tools/bakeTown.mjs <venue id>` from IGN's open data, so it works for places in France. The credit with source and date in `updateGeoAttribution` is a licence condition; keep it.
- The roofs carry the aerial photo. The walls are painted in the shader, because no open data shows the fronts.
- Not done, for later steps: trees and palms, rock detail on the breakwaters, boats and beach life.

## Just landed: the foil's V wake, buoy reflections and the motor (waiting for Antti's check in Safari and on the iPhone)

Branch `cursor/foil-wake`, on top of `cursor/menton-town`. Details are in the roadmap under "Milestone: foil wake and motor".

- Flying, the board leaves only a long, thin V (`chaseTrail.js`): two low crests, shaded by their slope, 26 s long, for the rider, the ghost and a replay. No white line. White water is for take-off, a breach, a touchdown and the rail while it touches. Do not bring back a ring per mast droplet: that was the "contrail".
- The turn buoys reflect in the water (`chaseBuoys3d.js`), with the board's plain ripples.
- The mast throws a dense plume of fine drops at speed, like Antti's photo of Kai (up to 8,000 a second, half on touch). It is in the air only: almost no rings. The camera hears it from inside 6 m (`sprayAround`), from the hull recording.
- The wind goes by speed (`windInEars`): it blows from about 30 km/h, as Antti asked.
- The motor hum is made in code (`motorSound.js`). The trigger asks for revs and the motor winds up to them against the water. It sits just under the wind at speed. Keep it a smooth tone with a subtle mechanical grain (Antti, 26 December 2026: without it, it is whiny). The grain is irregular noise under the tone (`grain`, `whirr` in `MOTOR_TUNING`); above it, it rustles like paper (Antti): overtones, a detuned twin or a regular buzz make it a drill (Antti). It fades with the camera's distance and is barely audible at 12 m, as he asked.
- The lean follows the keys or stick like a weight on a damped spring, about 0.1 s behind (`followLean`), so no roll starts or stops with a corner.
- The rail splashes while it touches (`createSplash` in `waterSound.js`), from the hull recording: as recorded up to 20 km/h, quicker and brighter up to 45 (`splashPace`).

## Just landed: swell from the open sea (waiting for Antti's check in Safari and on the iPhone)

Branch `cursor/swell`, on top of `cursor/foil-wake`. Details are in the roadmap under "Milestone: open-sea swell".

- `swell.js` works out from the water maps where swell gets in: full outside Menton's breakwaters, none on the course inside them, none on lakes. The water is really lifted near the eye, and boards, buoys, lines, wakes and the camera ride on it through `cam.sea` (`chaseCam.js`). Anything new drawn on the water must go through the camera's own projection, or use `SWELL_GLSL` in a ground shader.
- Down a face the board speeds up, up the back it slows. That push is off while a lap is timed, so the leaderboard stays fair.
- `?swell=0` turns it off, `?swell=2` makes it 2 m. The **S Swell** slider does the same, 1 to 30 m (see "the Swell slider and sets").

## Just landed: breaking waves with a tube at Peniche (waiting for Antti's check in Safari and on the iPhone)

Branch `cursor/breaking-waves`, on top of `cursor/swell`. Details are in the roadmap under "Milestone: breaking waves and the tube".

- Supertubos is on the globe as "Peniche - Supertubos (surf)", from `surf-spots.json`, not from the live track board. No buoys, no laps.
- `surf.js` makes the wave once as a table. The drawing and the ride both read it, so change the shape there and nowhere else.
- The wave is shaded by the sea's own `waterFace` (`chaseWater.js`), so it has no edge. A change to the water's look goes there and reaches both. Under the break lies a reef (`reef.js`), seen bent through the water.
- The crest is uneven, the offshore wind blows spray off it, and the lip lands in a burst. The crest's lumps are written twice, in the shader and in `surfAt`: change both.
- The foil flies smoothly over those lumps: the board follows the wave without them (`stepWingSea`, `surfAt(..., deep)`). White water is a foam texture (`foam.js`), not noise. It moves with the water: down with the lip, up the wall, tumbling at the front. Never pin it to the wave.
- The wave carries the board with the motor off. The clock counts seconds in the tube. `?swell=1` to `?swell=30` (or `?surf=`) sets the height in metres; it is 4 m without. A giant one breaks further out, faster and less often.
- On a wave, and with a gamepad anywhere within 250 m of the break (`SURF_AREA_M`), the camera holds its direction while the rider carves (`surfHold` in `engine.js`, Antti, 23 December 2026). Without a gamepad only on a wave, since nothing else can turn the camera. On a catch it settles along the crest, or keeps the stick's own direction if the stick has turned it. The stick still turns it, it rises when the crest hides the board, and it swings back behind the board on leaving the area (280 m out), or without a gamepad about a second after the ride.
- The sky shows through the top of the wave and the lip (`seenThrough`), from the same `skyAt` as the backdrop (`SKY_GLSL` in `chaseAir.js`). How much depends on the metres of water in the way.
- Over the reef the mast, motor and wing show under water, drawn where Snell's law makes them appear (`SUNK_PROJECT` in `chaseBoard3d.js`). Only at surf spots (`clear` in `drawCraft`). The board, its reflection and this part are all cut at one water plane, tilted with the wave (`waterTilt`).
- `node --check` passes some broken module files. Check a copy named `.mjs`.

## Just landed: the board leaves the water (waiting for Antti's check in Safari and with the pad)

Branch `cursor/wave-physics`, on top of `cursor/breaking-waves`. Details are in the roadmap under "Milestone: riding the wall, jumps and wipeouts".

- `waveRide.js` holds the ride on a wave. The board follows the wave's real section, up the wall, past vertical and along the ceiling, held on by its speed. It is no longer placed on one height per spot, so do not go back to `surfAt` for the rider's height or tilt on a wave.
- When the wing can't pull hard enough to stay in, the board flies: head-on over the crest, off the end of the ceiling, or over the falls. Landing too hard, crooked or tilted is a wipeout, and so is the tube shutting on the rider. The board tumbles, floats, rights itself after about 3 s and starts from a standstill.
- A pumped jump works on any water: three squeezes of the trigger in rhythm, then a fourth pulled to the end, above 18 km/h and nearly upright (`createPump`).
- **All of it is off while a lap is timed.** This replaces Antti's earlier rule that hitting a buoy is the only crash. The board still has to follow the water then (`follow` in `waveRide.js`): it used to stop, and the first frame after the finish took a whole lap's change in the swell for one steep wave and threw the board up (Antti, 29 December 2026).
- Speed runs on smoothly through a wave, a jump and a landing (Antti, 23 December 2026). The meter shows the speed over the ground (`rideKmh`).
- Spray on a wave is thrown from the leaning, moving water (`sprayOnWave` in `engine.js`, `wave` in `chaseSpray.js`), never over a level plane, or it flies off sideways.
- The camera turns its eye to keep the board in the picture (`stepGaze` in `engine.js`). It is no longer pushed out of the wall: it may go into the water, see "soft white water and the view from under water".

## Just landed: one true scale (waiting for Antti's check in Safari and on the iPhone)

Branch `cursor/true-scale`, on top of `cursor/wave-physics`. Details and the audit are in the roadmap under "Milestone: one true scale".

- The world is 4 px to a real metre on every course and in every window (`WORLD_PX_PER_M` and `courseTransform` in `trackSchema.js`), with the course's start at (0, 0). Before, the course grew with the window while the board, waves, hills and camera did not.
- The window only changes what the camera shows (`followTargetScale`). Never let it into the world's scale again, and give new things their size in metres times `pixelsPerMeter()`.
- Past the last map tile (about 1 km) the far hills' mesh draws the sea with the same `waterFace` (`chaseHills.js`), so a new uniform for the water must be set in `surface` in `chaseGround.js`, which all three water passes share.
- Riding speed and lap times are unchanged. What changed: how big the course looks against the board, the buoys' hit area (now the drawn hull on every screen), 1 km and 5 km, and the turn commentary, which on some screens never fired.

## Just landed: the sound of the sea (waiting for Antti's check in Safari and on the iPhone)

Branch `cursor/ocean-sound`, on top of `cursor/true-scale`. Details are in the roadmap under "Milestone: the sound of the sea".

- Small breakers near a beach, swell where it breaks, a roar for white water and crashes as a lip lands, delayed by the speed of sound to the camera (Antti, 23 December 2026). None of it on lakes. Everything goes by the camera, never the board.
- The crash is Antti's own recording. Close by it is loud and sharp, at full speed; far off it slows to 0.8x and stays loud enough to be felt (`lipBoom`). It grows with the wave, as Antti set it: a short, gentle slap at 1 m, slightly louder at 2 m, louder at 5 m, and from 10 m the full crash (`CRASH_DB`). The two sea loops are CC0 (`assets/audio/README.md`).
- **It is calm between waves and behind one.** A wave blocks its own noise when its crest cuts the line from the camera to the white water (`wallBetween` in `surf.js`). Do not make the open sea noisy again.
- After the first crash the lip keeps crashing where a wide piece of the crest lands at once (`lipSections`, from the same `crestJitter` as the picture), over a roar that surges with them and fizzles out at the beach (`surfHeard`). The moments are random, never a beat: about one softer repeat on a 1 m wave, each quieter than the last on small ones, five or six from 10 m up (Antti, 23 December 2026). The waves come unevenly too, so a wave's time is `surfStart(p, i)`, never `i * p.everyS`.

## Just landed: no gaps, a clean crest, and wind that stays put (waiting for Antti's check in Safari)

Also on `cursor/ocean-sound`, 23 December 2026. Details are in the roadmap under "Milestone: no gaps, a clean crest, still wind".

- The far hills' mesh has no hole in the middle any more (`chaseHills.js`): it fills in under and past the last tiles, where the bare sky used to show as white wedges.
- Any pattern on the water must be placed by the world, not by the camera. An offset may only wrap by whole tiles of its own size (`gustOffset` in `chaseWater.js`). Never scale another layer's wrapped offset: that made the wind patches jump 50 m.
- The rows of the lip lie on the crest until the wave throws, so they need the crest's own light (`glow` in `surf.js`), or a dark line runs along it.
- The spray and the lip's foam run on the clock, so they are sized by the wave's full height (`u_surfFull`), never by `u_surfWave.y`, which shrinks at the beach. Clock times a changing size makes a pattern race.

## Just landed: Nazaré, Praia do Norte (waiting for Antti's check in Safari and on the iPhone)

Branch `cursor/nazare`, on top of `cursor/ocean-sound`, 24 December 2026. Details are in the roadmap under "Milestone: Nazaré".

- A second surf spot, "Nazaré - Praia do Norte (surf)", 15 m high by default (Antti, 24 December 2026: 30 m, tried for a few hours, was "completely insane"), `?swell=1` to `?swell=30`. Its wave is another shape (`SHAPES.peak` in `surf.js`): a shifting peak that crumbles down a long face, no tube. A new spot picks its shape and numbers in `SURF_SPOTS`. Peniche's tube must stay exactly as it is.
- The clock there is "Ride time": seconds on the face.
- At a surf spot the town is drawn inside the ground's own picture (`chaseLand.js`), with a depth shared with the waves, so a wave hides the cliff. On the race courses the town is still the layer over the water (`chaseShore.js`). Both use the meshes and shaders of `chaseTown.js`.
- Land heights: Portugal's laser scan (DGT, CC BY 4.0). Keep its credit in `updateGeoAttribution`. The files need a free account, so ask Antti before a rebake; `tools/townSources.mjs` says which ones.
- The headland, fort and south wall are filmed (next section). Other cliffs wear the same film's rock (`cliffRock`), since a photo from above smears down them. The lighthouse, church towers and wind turbines are in `data/venues/index.json` (`marks`, `turbines`).

## Just landed: Nazaré's cliff from the drone film (Antti has it running well on the iPhone)

Branch `cursor/nazare-cliff`, 27 December 2026. Details are in the roadmap under "Milestone: the filmed cliff".

- The lighthouse rock, the fort, the sea stacks and the south wall are 3D models made from Antti's drone film (the Jana folder) and fitted to the laser scan. `chaseRock.js` draws them, `tools/rock/README.md` says how to make them again. Never edit `-rock.bin` by hand.
- The sun and its shadows on the rock are baked, from the same `SUN_DIR` as everything else. Move the sun and the rock must be baked again.
- Anything drawn with the land's depth needs the same near plane as `chaseLand.js`, or the sea shows through the cliff.

## Just landed: starting behind the break (waiting for Antti's check in Safari and with the pad)

Branch `cursor/start-place`, 24 December 2026. Antti kept starting with a wave breaking on his head.

- At a surf spot the ride starts at `surfLineup` (`surf.js`): 4 wave heights out to sea and 8 to the side of the peak, so it moves with `?swell=`. It looks at the peak and in to the beach (`waitSide`, `waitLookDeg` per spot). The `startPosition` in `surf-spots.json` is only the same place at the default height, for the map's dive.
- On a desktop the camera waits low there (`CHASE_SURF`, `surfChase` in `chaseCam.js`), or a 30 m wave is above the picture. A player's own slow camera from **V** stays, and so does the phone's.
- Until the first power the board bobs there (`lineupWait` in `engine.js`). Otherwise each passing wave carries it some 35 m in, and a rider who only looks on ends up under the break.

## Just landed: the Swell slider and sets (waiting for Antti's check in Safari, on the iPhone and with the pad)

Branch `cursor/swell-sets`, 24 December 2026. Details are in the roadmap under "Milestone: the Swell slider and sets".

- **S Swell** in the menu is a slider from 1 to 30 m (`swellPanel.js`). Each place remembers its own height (`efoil_swell` in localStorage). Usual heights: Peniche 4 m, Nazaré 15 m, courses about 1 m. In a spot's `SURF_SPOTS` entry `usualM` is that height; `heightM` is the size its other numbers are written for, so never change `heightM` to make waves bigger.
- At a surf spot the number is the biggest wave of a set. The six waves of `SET` in `surf.js` go 57, 75, 92, 100, 71 and 40%, the third and fourth swapping places at random.
- Under the Pegasus: "This wave" is the live height of the wave under the board, "Incoming" the live height of the next one as it builds, never how big it is going to get: the rider reads that from the wave (Antti, 24 December 2026). `stepWaveNow` in `engine.js`. Surf spots only.
- A new height settles the water first, then swaps it, and puts the rider back behind the break.
- More swell must never mean lower water anywhere: `shoreShare` in `swell.js`.

## Just landed: the wide chase lens (waiting for Antti's check in Safari, on the iPhone and with the pad)

Branch `cursor/speed-lens`, 24 December 2026. Antti found the sense of speed muted. Details are in the roadmap under "Milestone: the speed lens".

- Chase has one wide lens at every speed since 26 December 2026 (`CHASE_LENS` in `chaseCam.js`), and the camera is close to the board from a standstill (`CHASE_DEFAULTS`). Antti: the feeling of speed has to be there always. Do not bring back a lens that goes by speed, or the old start from 80 m up. Race zoom and the overviews keep the usual lens.
- In `engine.js` always ask `lensPx()` for the focal length, never `focalLength()`, or that thing will slide against the picture at speed.
- `?lens=0` is the old fixed lens, `?lens=2` opens it twice as far.

## Just landed: speed on the iPhone and iPad (waiting for Antti's check on both)

Branch `cursor/touch-speed`, 28 December 2026. Antti found the ride slow on both. Details are in the roadmap under "Milestone: speed on touch screens".

- Touch screens have their own lens, wider than the desktop's (`CHASE_LENS_TOUCH`), and their own low cameras (`CHASE_PHONE`, `CHASE_TABLET`). Keep the slow and the fast pose nearly alike: a swipe holds the camera where it is, and from the old 11 m the whole ride looked half as fast.
- After the tour along the racing line the camera's slow glide back ends by the clock (`introCamBack`). It used to wait until it had caught up, which it never did with the board riding, so it stayed 21 m behind, on the Mac too.

## Just landed: real laps from the app (waiting for Antti's check in Safari, on the iPhone and with the pad)

Branch `cursor/real-laps`, 24 December 2026. First step of joining the sim with the eFoil Racing app, whose server Piet runs. Details, Piet's rules and the next steps are in the roadmap under "Milestone: real laps from the app".

- On the Official Speedtrack courses the leaderboard lists the app's real laps as "On water", and **Race** puts one on the water as the pink ghost. `realLaps.js` fetches them.
- **Never store these laps or copy them to our own board** (`cloud.js`). They are asked for again each time the board opens or one is raced. Show the rider's name exactly as given.
- The GPS is cleaned as a lap loads (`ghostFromFrames`): a clock that slips back, and strays from a second track.
- The sim's own address is **sim.efoil.racing** (Antti, 24 December 2026). Sign-in is built, see below; challenges come next.

## Just landed: soft white water and the view from under water (waiting for Antti's check in Safari, on the iPhone and with the pad)

Branch `cursor/underwater`, 25 December 2026. Details are in the roadmap under "Milestone: under water".

- A wave lower than about half a metre no longer moves the board much, and one over 2.4 m carries it as before. White water gives way: on the foil it passes under the board while it is lower than the deck, and a hull in it sinks in, rolls and wallows (`cushion` in `waveRide.js`, numbers in `WAVE_TUNING`).
- On a breaking wave the camera goes into the water when that is where it is. Do not bring back a push that keeps it out (Antti: "instead of fighting it, I think we should embrace it"). Anywhere else, the right stick up or a swipe up takes it down through the surface (`stepDive` in `engine.js`). Steered there, nothing may hold it at the surface or slow it on the way (Antti): `climbTo` in `chaseCam.js` is one pace all the way down, and it may rest half in.
- `underwater.js` draws it: Snell's window, the mirror outside it, beams of light, the wave from inside, specks, bubbles rising under white water, and both pictures at once while the lens is half in. The water and the wave must take their light from the same function (`lightIn`), or the wave ends in a hard line. Keep the beams few, broad and slow (Antti: "way too busy and flickery"). `bubbles.js` lays the air from the wing tips and the mast. The board from below is in `chaseBoard3d.js` (`pose.under`).
- Close to a trail the picture slowed down (Antti, 1 January 2027; branch `cursor/bubble-speed`). Under water all boards are painted into one full-screen picture (`shareLayers` in `chaseBoard3d.js`), never one each. Leave out what can't be seen before working anything out for it, and take noise from `lump` (a small picture), not from `sin`.
- The folding propeller opens, spins and blurs with the motor, 5000 rpm flat out (`propeller.js`), and leaves a spiral of bubbles. Its shape is from Antti's product pictures and it turns counterclockwise seen from behind. Its parts come from `tools/fixFoil.mjs`, which makes `efoil.glb` from the scan. The front wing's leading edge is the foremost edge: no fuselage tip ahead of it (Antti).
- Anything new drawn on the game canvas must be skipped while `underWater()`, or it floats over the picture.
- The trails live 13 s. The older they are the more the eddies bend them, tear them open and spread them, until the sea has taken them back (Antti; `stray`, `torn`, `veils` in `bubbles.js`). They must never end in a cut: the board's picture sees 160 m under water (`TRAIL_SEEN_M` in `chaseBoard3d.js`).
- Where the lip lands, clouds of bubbles shoot down, swirl and thin out (`PLUME_VERT` in `underwater.js`). Above, the foam a wave leaves behind it opens into lace (`leftFoam` in `shoreBreak.js`).

## Just landed: the shorebreak (waiting for Antti's check in Safari, on the iPhone and with the pad)

Same branch, `cursor/underwater`, 25 December 2026. Details are in the roadmap under "Milestone: the shorebreak".

- `shoreBreak.js` runs sheets of water up the beach and back: a foam edge in tongues, lace that is drawn out as it drains, wet dark sand and a thin line where it stopped. At a surf spot each wave brings its own sheet, elsewhere the swell does, only where swell gets in. Never on lakes.
- The beach there is painted dry first, because the photo has the surf of another day on it (`drySand`). A spot's sand colour is `sand` in `SURF_SPOTS`.
- Nazaré's shoreline is the laser scan's, not the map's, which lies some 60 m further out. `node tools/bakeShore.mjs <venue id>` moves it (`shoreFromLand` in `data/venues/index.json`, which `bakeVenues.mjs` keeps to).

## Just landed: the Lift5 Laird 5'2 (waiting for Antti's check in Safari and on the iPhone)

Same branch, `cursor/underwater`, 25 December 2026. The board is Antti's own, a Lift5 Laird 5'2, built from product pictures by `tools/fixFoil.mjs` (shape in `lairdShape.mjs`, skin from `lairdArt.mjs`). Never edit `efoil.glb` by hand. In the model +X is starboard, so a scan or a normal glTF must be turned over first, or its logos read backwards. Its length and place over the mast are also in `engine.js` (`BOARD_LENGTH_M`, `DECK_AHEAD_OF_MAST_M`) and in `HULL_SLICES` in `rideHeight.js`: change them together.

## Just landed: the board setup, steps 1 to 3 (waiting for Antti's check in Safari, on the iPhone and with the pad)

Branch `cursor/board-setup`, on top of `cursor/underwater`, 25 December 2026. Details and Antti's decisions for the next steps are in the roadmap under "Milestone: the board setup".

- **C Board setup** fills the screen with the real 3D board (`boardSetup.js`, drawn by `drawBoardPortrait` in `chaseBoard3d.js`). Drag to turn it, pinch or scroll to come closer. The ride waits while it is open, and a timed lap's clock with it.
- Three colours of the Laird 5'2 in `boards.js`: Blue Java (the standard), Off-White and Hex Black. **Colours never change how it rides** (Antti). The skins come from `tools/lairdArt.mjs`, never drawn by hand.
- The pro boards (KOSKINEN, MAKA, VARKEVISSER, ARPA) and the sliders are gone. `STANDARD_TUNE` in `riders.js` (48 km/h) is the ride of the standard setup.
- `body.setup-open` and `boardSetup.open` replace the old `pro-open`.
- The mast's small white label is on the trailing edge on both sides (Antti). `tools/mastArt.mjs` moves it in the scan's picture, and `fixFoil.mjs` takes that picture as its last argument.
- Five front wings, six back wings and two propellers (`foilSetup.js`), built in 3D from Lift's pictures and sizes (`foilShapes.js`), not in the glb. The standard is Antti's race setup: 105 Havoc, 33 Carve, fixed propeller. But for that glide it must ride exactly as before; `foilSetup.test.js` holds it to that.
- **What each part does to the ride is my estimate until Antti corrects it.** Change the numbers in `foilSetup.js` and nowhere else.
- Glide without power is Antti's own number (26 December 2026): from 30 km/h about 14 m with the fixed propeller (he tried 7 m: too hard a slowdown) and 50 m with the folding one, read as the way until the board touches the water (`glideDecel` in `foilSetup.js`). A released trigger, a trigger eased below the speed, and ↓ all slow the board by it.
- "How it rides" is Antti's favourite part: a bar per value and a white mark for the standard setup. It must show what the ride really uses (`rideBars` reads `setupRide`), never numbers of its own.
- Wings and propeller are locked while a lap is timed, colours are not.
- Each lap stores its wings and propeller, never the colour (`setupCode` in `foilSetup.js`, as in `havoc105/carve33/fixed`). The leaderboard shows them, and **Try** puts them on your board. A ghost or replay wears what its lap was ridden on, or the standard setup if it doesn't say. A lap without a known setup shows "—": never guess one.
- The live board stores each lap's setup and colour since 27 December 2026 (migration and worker done, with Antti's OK). Its 76 older laps have none and show "—". A backup from just before is in `~/Sites/efoilracing-backups/`. The old simulator laps may go one day: back them up again and ask him once more. Real laps from the app are not on that board and stay.
- The mast's leading edge has a clean piece over a dent in the scan (Antti, 26 December 2026), made in `fixFoil.mjs`.

## Just landed: the 21 X and the 120 High Aspect (waiting for Antti's check in Safari, on the iPhone and iPad)

Branch `cursor/more-wings`, on top of `cursor/touch-speed`, 28 December 2026. Manel asked for the 21 X back wing, Antti for the 120 because it is popular for downwind. Shapes are from Lift's pictures, how they ride is my estimate like the others. Details are in the roadmap under "Two more wings".

- A sixth part in a list has to fit between the logo and the tabs on a phone held sideways, and above the bars on one held upright. Look at both before adding a seventh.

## Just landed: replaying several laps, and the buoys from under water (waiting for Antti's check in Safari, on the iPhone and with the pad)

Branch `cursor/replay-race`, on top of `cursor/board-setup`, 26 December 2026. Details are in the roadmap under "Milestone: the group replay".

- **R** (or D-pad left) asks what to replay: the last lap, the best and last lap together, laps picked from the leaderboard, or the ghost you race. **R** or ○ goes back to riding, Space or ✕ is pause and play, ↑/↓ or D-pad left/right move the camera to another rider.
- Picking on the leaderboard: ↑/↓, Space, Return, or D-pad, □, ✕, ○. A race replay starts with 3, 2, 1 while the boards run in to the line (`COUNT_S`).
- Up to 20 laps on one clock (`replayCast.js`). In a replay every board is solid, in the colour and setup its lap was ridden on, never the pink ghost.
- A lap's stored `heading` is the way it pointed on the screen where it was ridden. The same layout elsewhere on the map lies another way, so take a board's direction from its path (`pathHeading` in `ghostPose.js`), never from that number: finished boards shot off sideways (Antti, 26 December 2026).
- Every ghost and replay plays through `lapPath.js`: one smooth curve through the lap, whose speed and direction never jump. Never place a board straight from the stored points again: they are 0.15 to 0.3 s apart, laps saved before 26 December 2026 have a hole of up to 3 s just before the finish, and a moment the computer hung is in them as a stop. The board jerked and the camera with it (Antti). `lapPath.test.js` holds it to that.
- Every board has its own bubbles under water (`mate.bubbles`, `ghostBubbles`, `createBubbles`). The others in a group replay share about two and a half boards' worth.
- The three numbers round the rider (speed, power, lean) are gone. Do not bring them back (Antti: not helpful).
- A lap also stores its colour, on the live board too since 27 December 2026.
- The buoys show from under water: the sunken hull straight (`drawBuoysFromBelow`), and what stands over the surface bent and broken up by the ripples (`buoyAt` in `underwater.js`, from pictures made in `buoyViews`).

## Just landed: laps have to round every buoy (waiting for Antti's check in Safari, on the iPhone and with the pad)

Branch `cursor/lap-check`, 27 December 2026. Details are in the roadmap under "Laps have to round every buoy".

- `lapCheck.js` checks each finished lap. One that misses a buoy, or passes it on the wrong side, says which one, and is never saved, replayed or raced as a ghost. The app's real laps are checked by the app's server.
- A course with two lanes needs a racing line for each lane, or no lap there counts. Miami is not checked until its lanes are settled.
- The four invalid laps on the shared courses are gone from the live board, with Antti's OK. A backup from just before is `board-2026-12-27-before-lap-check.sql` in `~/Sites/efoilracing-backups/`.

## Just landed: the replay's cameras (waiting for Antti's check in Safari, on the iPhone and with the pad)

Branch `cursor/replay-camera`, 27 December 2026. Details are in the roadmap under "Milestone: the replay's cameras".

- In a replay **Tab** (Shift+Tab back, D-pad down and up, or the camera button) goes through the views: chase and padlock for each rider, then the buoys. Arrow keys and the rider list change the rider and keep the view.
- Padlock follows a rider and keeps the next faster one in sight (for the fastest, the second). It is close at the start and the finish, and 50 m up looking down halfway round. Moving it by hand makes it the free chase camera from there.
- Buoy sits on the buoy the rider comes to next, and cuts hard to the following one halfway along the water. Changing the rider there is a smooth swing or flight, never a cut (Antti, 27 December 2026; `createBuoyCamera`). Its lens is long far off and wide close by. The buoy it sits on is not drawn.
- The rules are in `replayShots.js`, tested; the camera is `stepPadlock` and `stepBuoyShot` in `engine.js`.
- A pause stops the water too (branch `cursor/underwater-pause`, 1 January 2027): waves, ripples, light, bubbles and clouds go by `waterTime()` in `waterClock.js`, which stands still then. Anything new that moves in the water reads that clock, never `performance.now()`. A moment first come to while paused gets its bubble trails as well (`fillPausedBubbles`).
- A pause is a freeze (branch `cursor/replay-freeze`, 28 December 2026): the spray hangs in the air, streaks and all, and the camera keeps the distance and angle it had. A board or a moment first come to while paused gets the spray that led up to it.
- Steering the camera, under water too, ends the flight along the path and goes to the board.

## Just landed: sharing a replay (waiting for Antti's check in Safari, on the iPhone and with a real phone scanning the code)

Branch `cursor/share-replay`, 29 December 2026. Details are in the roadmap under "Milestone: sharing a replay".

- In a replay **H** (or the Share button) makes a link and a branded picture with a QR code. The link carries the course, the laps by their id on the leaderboard, the rider in focus and the camera. Whoever opens it gets that replay, with the countdown.
- Only laps on the leaderboard can be shared. The link holds no lap data, so a deleted lap drops out and the viewer is told. Never put lap data in the link, above all not the app's real laps.
- The picture is taken at the first buoy the rider in focus comes to, with the camera being used. The replay really runs up to it behind the window (`replayPhoto` in `engine.js`), and everything is put back after.
- A replay has music and commentary now: the epic track from a 50 km/h start, and lines about the rider in focus. **M** works as always, and a viewer who has music off keeps it off. `replayTalk.js` has the rules for the turn lines, shared with the live ride: change them there.
- The path (the racing line on the water) follows the sharer: shown in the replay and in the picture only if it was shown when the link was made (`path=1`; branch `cursor/share-path`). Afterwards the viewer's own setting is back, unless they pressed **P**.
- A shared replay starts right after the tap that allows sound. The sounds go on loading while it plays and join when they are there (`early` in `soundCheck.js`). An ordinary visit still waits for all of them.
- On a slow connection it waits up to 40 s for the course list and asks three times for the laps before it gives up (branch `cursor/slow-links`).
- On Antti's own computer the link points at that computer. From 127.0.0.1 a phone can't open it.

## Just landed: the track designer, made solid (waiting for Antti's check in Safari and on the iPad)

Branch `cursor/track-designer`, 28 December 2026. Details are in the roadmap under "Milestone: the track designer".

- Deleting a buoy left a copy: Delete took only its turn out of the course order, and the buoy stayed on the water. All such changes go through `trackEdit.js` now, tested. A buoy picked on the map goes with all its turns, a row in the list is one turn, and a buoy goes with its last turn.
- Undo compares whole states after every `commit()`. Never announce a step beforehand.
- **Tracks** has "My tracks" (this device) and "Shared tracks" (everyone). Signed in as admin, Antti can update, add and remove shared ones there. The password is the board's write token, the same as for deleting laps. The board checks it on every change; the page only hides the buttons.
- **Since 28 December 2026 the shared list on the board is what everyone gets.** `efoil-tracks-2026.json` is only the fallback for when the board can't be reached, so editing it changes nothing for riders. An update keeps the track's id, since its laps are stored under it.
- Anyone else can **Send for approval…**: a file that Antti opens with Import and adds.
- Laps on a rider's own tracks, drafts and share links stay on the device (`isSharedCourse` in `trackSchema.js`), kept by layout.

## Just landed: signing in with the app (waiting for a test with Piet)

Branch `cursor/app-sign-in`, 29 December 2026. Details are in the roadmap under "Milestone: signing in, and the app's Simulator board".

- **Sign in** is a link top right. Signed in, every clean lap on the Speedtrack and Marti's Track goes to the app's Simulator board, and the save dialog says how it went. `simBoard.js` and `signIn.js`.
- The rider's key stays in the browser and goes only to the app's server. Never log it, and never send it anywhere else.
- "eFoil Racing board" on the leaderboard is the app's own board. Never store it, and never copy it to ours.
- Tests never post to the real server: they use a stand-in.
- The app shows the sim as a page inside itself (branch `cursor/piet-points`, 29 December 2026). Signed in, the save dialog offers the signed-in name (`offeredName` in `highscores.js`). On a phone the sign-in window doesn't ask to compare codes, since the app covers it. Asking for a code is tried twice before it says it can't reach the server.
- The app's Close button lies on the top edge with the phone sideways. `appClose.js` finds it a free place while a panel is open (branch `cursor/app-close`, 30 December 2026). Add any new full-screen panel to `openPanel` at the end of `engine.js`. In the app our own Close says Back.
- Every page needs `viewport-fit=cover` and has to keep its buttons clear of the camera island and the home bar (`--safe-*` in `designer.html`), or it gets black strips on a phone held sideways.

## Just landed: your own real laps when signed in (waiting for Antti's check, signed in on the live site)

Branch `cursor/own-real-laps`, 31 December 2026. Details are in the roadmap under "Milestone: signing in, and the app's Simulator board".

- Signed in, the leaderboard lists the rider's own approved laps from the water, shared or not. Everyone else sees them only when the rider turns on "Share my laps with the simulator" in the app.
- A lap marked "only you" (`onlyYou`) is asked for with the rider's own key, and never goes into a share link. Never store these laps, and never show them to anyone else.

## Just landed: the camera by trackpad and mouse, and a close view (waiting for Antti's check in Safari, on the iPhone and with the pad)

Branch `cursor/mouse-camera`, 29 December 2026. Details are in the roadmap under "Trackpad and mouse camera, and the close view".

- On a computer two fingers on the trackpad swipe round the board and a pinch zooms, as on a touch screen. A mouse drags, and its wheel zooms. `mouseView.js` feeds the same camera as the fingers (`touchView.js`), so change how it moves there, not twice.
- A double tap, a double click or a right-stick click goes to the usual view, and the next one in close behind the board, all of it still in the picture (`viewPreset.js`). Moving the camera by hand starts over at the usual view.
- A buoy hides the board behind it. The boards are painted after the buoys, so the buoys stand unseen in each board's picture as well (`buoysBefore` in `chaseBoard3d.js`). Anything new that lies on the water is drawn before the buoys.
- **M** silences music and commentary in Safari too. Safari plays a muted player at full level through the mixer, so use `setStreamMuted` in `waterSound.js`, never `.muted`.

## Just landed: Menton's old town from a drone film, and real trees (waiting for Antti's check in Safari and on the iPhone)

Branch `cursor/menton-film`, on top of `cursor/mouse-camera`, 29 December 2026. Details are in the roadmap under "Milestone: Menton from the film".

- The seafront with the arches, the basilica and the terraces to the north are 3D models from a free film on Wikimedia Commons, fitted to the laser scan (`townFront.js`, `tools/rock/README.md`). Never edit `-front.bin` by hand. Keep the film's credit in `updateGeoAttribution`: the licence asks for it.
- Antti checked the film's licence on 29 December 2026: it is good.
- The painted houses and trees are left out where the film stands (`frontCover`).
- 6,139 trees stand where the laser scan sees them (`townTrees.js`, `node tools/bakeTrees.mjs <venue id> <cache folder>`).

## Just landed: the short flight along a new course (waiting for Antti's check in Safari, on the iPhone and with the pad)

Branch `cursor/path-tour`, 29 December 2026. Piet found no throttle or lean control for some 20 seconds, until the blue line had gone round. Details are in the roadmap under "Milestone: the short flight along the path".

- A course not ridden before on this device is shown in a flight of 8 to 10 seconds that always follows the path, higher the longer the course is. `pathTour.js` plans it, tested. A course whose buoys move counts as new.
- The controls are there from the start. Riding, moving the camera, **Skip** or Escape ends the flight. Never hide the controls during it again.
- **Show me the course** in the menu plays it again. It is off during a timed lap.
- The path stays on the water until **Hide path**, and each course remembers that on the device. A shared replay shows it as it was sent and doesn't change the rider's own choice.
- A course without a path borrows that of the same layout elsewhere (`pathLines`), so Valkenburgse meer and Empuria Brava show the Speedtrack's. It is only for showing: `lapCheck.js` never reads a borrowed line. Cascais and Miami still have none, so no flight.

## Just landed: what Piet's film showed (waiting for Antti's check in Safari and on the iPhone)

Branch `cursor/piet-video`, 30 December 2026. Details are in the roadmap under "Milestone: Piet's film".

- The designer has a white **Back** button, first in the top row. The draft is kept, so it asks nothing unless the browser had no room for it.
- A course with no place on the map lies on open sea (`openWater.js`). Ask `seaShown()` whether there is water, and `geoCanvasTransform` only for what needs a real place.
- Up to 1360 px wide, the leaderboard shows Time and Race right after the rider (`order` in `highscores.js`). Wider, the columns are as Antti set them.
- `:hover` styles on links go in `@media (hover: hover)`: a finger leaves its hover behind.

## Just landed: the home-screen web app fills the display (waiting for Antti's check on the iPhone)

Branch `cursor/web-app-rotate`, 30 December 2026. Details are in the roadmap under "The sim on the home screen".

- Saved on the home screen, the page runs under the clock and fills the whole display. `safeTop.js` keeps it right when the phone turns. The icon is the Pegasus and the name eFoil Racing.
- Ask for the room at the top with `--safe-top`, never `env(safe-area-inset-top)`, and for the page's height with `--page`, never `100dvh`.
- An iPad is blurred further down and sideways too (`blurBelow` in `safeTop.js`, branch `cursor/ipad-top`, 1 January 2027). What hangs under the Pegasus is placed from `--mark`.
- iOS keeps an icon's settings from the day it was added. After a change to the tags in the head, the icon has to be removed and added again.

## Just landed: the country comes from the app (waiting for Antti's check, signed in on the live site)

Branch `cursor/app-country`, 31 December 2026. Details are in the roadmap under "Milestone: signing in, and the app's Simulator board".

- Signed in, the save dialog offers the country in the rider's app profile (`country` in `GET /me`, `riderCountry` in `simBoard.js`), as it does the name. None there means "Not set": never guess for a signed-in rider. A country picked in the dialog holds until they sign out or change it in the app, and goes only to our own board: the app's board always takes the profile's.
- Signed out it is the last one picked, else a guess from the browser. American English is only the United States with a clock on American time (`guessCountry` in `countries.js`): Antti got "United States" from it.

## Just landed: every lap's music starts clean (waiting for Antti's check in Safari and on the iPhone)

Branch `cursor/clean-music`, 31 December 2026. Details are in the roadmap under "Every lap's music starts clean".

- Safari keeps up to half a second of a stopped track and plays it first at the next start, at full level. `pause()` and `currentTime = 0` don't clear it, only loading does. Start a track from its beginning through `startClean` (`cleanPlayer.js`), which loads it from a copy in memory.
- A fade that has begun is never begun again (`fadeOutMusic`).

## Just landed: a fair leaderboard (waiting for Antti's check in Safari, on the iPad and the iPhone)

Branch `cursor/fair-leaderboard`, on top of `cursor/ipad-top`, 1 January 2027. Details are in the roadmap under "Milestone: a fair leaderboard".

- `lapRules.js` says who gets how many rows, tested. Signed in: every lap of 24 hours, the 5 fastest of 7 days, the fastest of the season and of all time. A guest: their fastest in each. The season is the calendar year. Real and simulator laps get their own rows. **More** opens a rider's other laps.
- Call riders who are not signed in **guests**. A guest's name belongs to the browser that used it first, and the next one gets "Superman 2". The number a browser is known by (`efoil_guest`) is kept on the board only as a hash and never sent out.
- The green "verified" badge is for laps saved signed in, under the rider's own name from the app. The page says so and our board doesn't check it. Antti is fine with that (1 January 2027): it need not be cheat-proof.
- Two badges, drawn from one file (`lapMarks.js`; branch `cursor/water-check`, 1 January 2027): the green check for a signed-in rider's lap, from the water or the simulator, and a blue one with waves for a lap ridden on the water. On the leaderboard and on the name tags over the boards, in a replay and on the race ghost. Antti picked the wave badge from three.
- The board clears away only a guest's own slower simulator laps (`tidyGuest` in `worker.js`). Never a signed-in rider's, never one from before this, never one in a shared replay. **Nothing here may ever delete anything from the app's server.**
- The live board was changed on 1 January 2027, with Antti's OK: the new columns (`migrate-2027-01-01-riders.sql`) and the worker. Its 105 laps are as they were. A backup from just before is `board-2027-01-01-before-riders.sql` in `~/Sites/efoilracing-backups/`. The old page works with it too.

## Just landed: water on the lens, and the foil seen from above (waiting for Antti's check in Safari, on the iPad and the iPhone)

Branch `cursor/wet-lens`, 1 January 2027. Details are in the roadmap under "Milestone: water on the lens, and the foil seen from above".

- With the lens half in the water, each side of the waterline is its own picture (`eachLensSide` in `engine.js`). `underWater()` answers for the side being drawn. Draw new things inside it, and nothing twice that moves on by itself.
- Coming up, water runs off the lens; going down, bubbles rush past (`wetLens.js`). Only when the camera really passes the surface, never on a cut. In a timed lap the middle stays clear.
- The wing, the propeller and the trails show through the surface everywhere (`chaseBoard3d.js`, `chaseDeep.js`). How clearly is each place's `seeM` in `data/venues/index.json`, about how many metres one sees there. **The numbers are my estimate until Antti corrects them.** A new venue needs one. Keep the trails faint (Antti: "a little bit, not too clear").

## Just landed: the wing through the surface, and a living waterline (waiting for Antti's check in Safari, on the iPad and the iPhone)

Branch `cursor/wing-breach`, 1 January 2027. Details are in the roadmap under "Milestone: the wing through the surface, and a living waterline".

- A wing that comes out of the water in a turn sprays from where it cuts the surface (`wingCut` in `foilShapes.js`), never from under its tip, and drags down far more air there than the tips draw under water (Antti; `breach` in `bubbles.js`).
- The waterline on the lens is never straight (`createLensLine` in `underwater.js`). Its shape is worked out twice, in `dryLens` and in `lensOutline`: change both. Keep it low and slow.
- Nothing of the water may be cut off further than 20 cm from the lens (`LENS_AHEAD_M`), or a strip of sky shows along that line.

## Just landed: the lens gets wet from the top (waiting for Antti's check in Safari, on the iPad and the iPhone)

Branch `cursor/lens-emerge`, 1 January 2027. Details are in the roadmap under "Milestone: the lens gets wet from the top".

- Each part of the lens gets its water as it leaves the sea, the top first, and its bubbles as it goes in, the bottom first (Antti). `wetLens.js` goes by where the waterline lies in the picture (`line`), never by the moment the eye passes the surface.
- Water on the lens never shows what lies past the waterline, or that line is seen twice.

## Just landed: the wash melts away, and a steady dive (waiting for Antti's check in Safari, on the iPad and the iPhone)

Branch `cursor/wake-haze`, 1 January 2027. Details are in the roadmap under "Milestone: the wash melts away, and a steady dive".

- Seen from above, the propeller's wash is white only right behind the board. Then it is a wide, ragged, pale haze, gone after about 2 s (Antti: it looked like a computer graphics line). `leftAbove` in `chaseDeep.js` and `washWide` in `bubbles.js`. Never let it be a narrow bright band again.
- Never make a canvas, or change the size of one, while riding. Each new size stood the ride still for 0.2 s or more. The buoys' picture has one size for a view (`pictureRoom`), the board's is never smaller than a dive needs (`wetRoom`), and the water on the lens paints into its own small copy (`paintPicture`).
- What a dive needs is drawn once ahead of it, into one pixel (`rehearse` in `chaseGround.js`, `rehearseWet`, `warmBuoysUnder`, `warm` in `wetLens.js`). Anything new for under water belongs there too.

## Just landed: "My best lap" is the best ever (waiting for Antti's check on the iPad, signed in)

Branch `cursor/best-lap`, 2 January 2027. Details are in the roadmap under "My best lap".

- It was only the best since the page was opened. Now it is the rider's fastest lap ever on the course, from the water or the simulator (Antti), as is "Best" beside the lap time.
- Theirs are laps under the signed-in name, and under the name this browser saves guest laps with: most of Antti's own are "Antti Koskinen" from before signing in. `ownLaps` in `lapRules.js`, `bestLap` in `highscores.js`.
- It is looked up again for each course and never stored, since it can be a real lap.

## Just landed: the menu and button icons for the controller (waiting for Antti's check with the pad, in Safari and on the iPad)

Branch `cursor/pad-menu`, on top of `cursor/best-lap`, 2 January 2027. Details are in the roadmap under "Milestone: the whole menu by controller".

- Options (three lines, button 9) opens the whole menu as one list: D-pad moves, cross picks, circle goes back. In a timed lap the ride and its clock wait. Anything new in the menu goes into `mainPage` in `engine.js` as well.
- With a controller connected, each button's icon stands before what it does, in place of the key's letter. `PAD_HINTS` in `padIcons.js` is the list: change a button in `pollPadButtons` and change it there and in `buttonsPage` too.
- In any window the D-pad goes from button to button (`padFocus.js`). A new window needs its root in `pollPadButtons`, no list of its own.
- On the leaderboard: cross presses, square picks laps to replay, L1 and R1 change the period. In a replay, Share (button 8) shares it.

## Just landed: turning the phone in the app (waiting for Antti's check in the eFoil Racing app)

Branch `cursor/app-stretch`, 2 January 2027. Details are in the roadmap under "Turning the phone in the app".

- In the app's web view the page gets its new height after the last `resize` event, so the picture was stretched. Take a canvas's size from its own box with a `ResizeObserver`, never only on `resize`.

## Next: commentary

Antti's friend Kai, a professional commentator, records the clips with the studio at https://sim.efoil.racing/studio/ (`studio/`): 40 race moments, each with a code, a looping scene and a NOW cue; he sends the takes as WhatsApp voice messages. `docs/COMMENTARY.md` has the voice folders, the moments and what the game still needs before it can play them (a list file per voice, fallbacks, a voice picker, detecting the new moments, a director).

## How to work

- One milestone at a time. The planet-to-chase flight is in and checked. One camera with the board at real size is in. The gamepad camera is in, waiting for Antti's check with a pad. The scroll direction and the zoom floor are already in. Leave them.
- Antti's words for the goal matter more than a comment in the code when the two disagree.
- HUD controls have to work with a finger, not only a mouse. New overlay controls need a large hit target and the same tap binding the existing chrome uses.
- Commit on a branch cut from `main` and push so he can pull. Tell him the branch name and what to try, in Safari. Do not push to `main` without his go-ahead, because `main` is the live site.
