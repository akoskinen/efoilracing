# eFoil Racing

The official eFoil racing simulator and track designer by Antti Koskinen.

Practice a course **at the real venue**: satellite imagery, meter-accurate motion, ghosts from onboard session logs, and a designer that places buoys on the water.

- Simulator: [`index.html`](index.html)
- Track designer: [`designer.html`](designer.html)
- Live (GitHub Pages): https://akoskinen.github.io/efoilracing/

The simulator and designer run as static pages. A [Cloudflare Worker](#cloud-board) serves the shared courses and leaderboard. You can ride without an account. Tracks are JSON in **meters**. Geo-anchored tracks add a lat/lng origin and rotation so the same layout sits on Esri World Imagery.

## First ride

1. Open the [simulator](https://akoskinen.github.io/efoilracing/). A first visit starts on the World Map. If the browser blocks audio, click, tap or press a key to enable it. Checkmarks show which sounds are ready. You can also choose **Continue muted**.
2. Read the keyboard and PS4 controls at your own pace. **Let's GO!** becomes available when the map and course library are ready. The globe stays still until you choose. Drag or zoom the map to explore on your own instead.
3. Press **Let's GO!** for a 12-second flight to **SFT - Munich 2026** at the Olympic Regatta rowing stadium. The message fades as the camera reaches the board. Gates and buoys appear, then the racing line draws over 20 seconds on courses with a path.

Returning riders can resume their last course. Shared track links and designer drafts open directly. To try the first ride again without losing saved tracks, open the simulator's root URL in a fresh private session.

## Ride audio

Water laps quietly at rest. Hull wash builds as the board pushes a wave. As the board lifts onto the foil, wind rises with speed. The wake catches up when you slow down.

- **Camera height** controls the soundscape. Songbirds call above 60 m and below 80 m. Hawks take over at 80 m. Lap music fades to silence at 100 m and comes back as you descend.
- **Speed at the start gate** selects the music for the whole lap. Above 53 km/h you get the epic track. At 53 km/h or below you get the default track.
- **M** or **M Sound** toggles all audio. The browser remembers your choice. See the [audio notes](assets/audio/README.md) for recording credits, loop points and playback checks.

## Run locally

Start from `main`. See [CLAUDE.md](CLAUDE.md) for the developer handoff and [docs/ROADMAP.md](docs/ROADMAP.md) for implementation details. Run `node --test *.test.js` for the test suite.

Use the included server to avoid stale cached scripts during Safari testing. No build step is needed.

```bash
python3 serve.py
```

Then open http://127.0.0.1:8081/ and http://127.0.0.1:8081/designer.html

## Simulator

### World Map with a PS4 controller

Tap **Triangle** to cycle cameras. Hold it for **1.5 seconds** to fly out to the World Map. Release it once the flight starts. During a timed lap, **✕** confirms leaving and **○** keeps you racing.

On the map, tap **Triangle** again to fly back to your board in chase view, just like pressing **T**. The highlighted track stays unselected.

Move the **right stick** to turn the globe like dragging it with a finger. Push up to move the ground up and look farther south. Hold **R1** to zoom in or **L1** to zoom out. A blue ring marks the target. **✕** selects the visible course nearest the screen centre, or accepts the course named in the race prompt. **○** dismisses the prompt and leaves you on the map.

### Ride controls

| Control | Action |
|---|---|
| **←** / **J**, **→** / **L** | Steer left or right. Hold **Shift** during a turn for a rail turn |
| **↑** / **I**, **↓** / **K** | Speed up or slow down |
| **M** | Mute or unmute all sound |
| PS4 DualShock | Press a button so the browser detects the controller. Steer with the left stick and click it for a rail turn. Hold **L2** or **R2** to set speed. A partial pull holds a fraction of top speed. Release to slow down |
| PS4 camera | Orbit with the right stick. Push up to lower the camera, pull down to raise it. Click to reset to 20 m behind and 5 m above. Hold **R1** to zoom in or **L1** to zoom out. Triangle cycles camera stops |
| PS4 menus | Square opens board setup. Use the D-pad to select and adjust settings, **L1** and **R1** to switch boards, Cross to save and Circle to cancel. While racing, D-pad up toggles the ghost name and down cycles ghost choices |
| **Z** | Cycle the camera: **chase view** (where rides start) → race zoom → **1 km** → **5 km** → chase view. **Shift+Z** cycles the other way. Pinch follows the same stops |
| **P** | Toggle racing line. Top-right **P Show Path** / **P Hide Path** stays put when the course has a line |
| **G** | Choose a ghost for the next lap, load a file or export a ghost |
| **R** | Replay your latest lap or, if you have no lap yet, the current ghost. Press again to ride |
| **T** | World globe (Esc or T again returns). Drag to spin it, and a flick keeps it turning. A two-finger swipe down or a pinch out zooms in. A swipe up zooms out. Top-right **T World Map**. **C** and **N** still work while the map is open |
| **F** | Fullscreen. Top-right **F Fullscreen** |
| **N** | Show or hide the ghost's rider name. Top-right **N Ghost name**, in the same group as the other blue links |
| **B** | Leaderboard for the course you're on. It fills the screen. Filter on-water laps and simulator laps, the period (today, this week from Monday, this calendar year, all time), and the board brand. Each entry shows the brand and board. Esc closes it |
| **C** | **C Custom boards**, including from the world map. The board fills the view: Standard, KOSKINEN, MAKA, VARKEVISSER, and ARPA. Swipe it or use the blue arrows beside the board. On a desktop the sliders sit beside the board, and Shift+Left / Shift+Right move between boards. On a phone, tap the board to flip to the sliders. Up and Down move between the settings, Left and Right change the value, Enter saves, Esc eases the sliders back to the last save and closes. **Reset** restores that board's stock setup |

The top-right menu includes **T World Map**, **F Fullscreen** and **M Sound**. Use **Design a track** to open the designer or **Edit track** to work on the current course. On the water, the menus fade after 4.5 seconds of inactivity above 4 km/h. Move the pointer or slow down to bring them back.

**Race zoom** keeps the rider in frame by moving the camera as the board approaches the edge. **Chase view** eases the camera down behind the rider and turns with heading, lagging a little so a quick lean does not spin the lake. Under about 10 km/h that wide tilt stays put. From there to 45 km/h the camera closes in to about 15 m behind the board and tips further forward, into a third-person view. In chase the rider is a Lift X efoil (`assets/board/efoil.glb`, about 13,000 triangles), drawn at real size. The file was authored at twice life size and is scaled by half. Real sizes: a 1.60 m by 0.60 m deck, 85 cm from its underside to the wing, the motor pod about 10 cm above the wing, a 45 cm front wing, and the mast's trailing edge about 27 cm from the tail. Above 10 km/h the deck rises to 50 cm off the water with a soft shadow, easing in and out over 1.8 s. Below 10 km/h it settles back onto the water over 1.2 s. It rolls with the lean angle in a turn. Switching from a lean on one side to the other swings back through flat at no more than 110°/s, so a full 55° lean takes half a second to come up to flat. Letting go eases off no faster than that either. The wing is the pivot: the craft yaws about it, and a lean swings the deck to the inside of the turn. Up to about 43° the wing holds its 35 cm depth. Past that the rider brings the board higher on the mast, so the low rail stays 7 cm clear of the water while the wing and pod stay under. Only at the full 55° does the high wing tip break the surface, by about 1 cm, and it leaves a thin wake, half the mast's line, that fades out over 25 m. At 65° that tip line is one and a half times the mast's. Past that, Shift or the left stick's click is a rail turn. It can be pressed before the lean arrives, including on the way through upright from the other side. Holding it as the board reaches 55° eases the lean on toward 65° over a second. The rail meets the water at 60°, the wing rises about 8 cm so the rail is the pivot, and the path tightens smoothly to 20% tighter at 65°, still following speed. The rail does not change that mast sheet. Once the rail is on the water, at 60° and deeper, that edge throws its own sheet: one mast's worth as it kisses, and 1.75 times that at 65°, out to the low side. It also leaves a wake line twice as thick as the mast's until the rail lifts, and the same little crests the hull makes under 10 km/h, starting at the rail's contact and only on that side. Those crests linger about four times as long as the hull's. Speed falls once, about 8% as the rail kisses and about 16% fully down, over that same second, and it comes back only by accelerating after the rail lifts. Rail turn duration, on the board, is how long the lean may stay past 55° before it eases back to a normal full lean over a second. Letting go of Shift, the click, or the lean ends it early. A recorded lean past 55° is enough for a ghost to replay the move. The mast and wing below the water are clipped, and the main wake starts where the mast meets the water. Flying above about 14 km/h, the mast throws a sheet of spray off its trailing edge (`chaseSpray.js`). The sheet leans with the mast. At about 50 km/h it climbs halfway from the water to the board, and it is shorter at lower speed, so the upper mast stays clear. The droplets stay bright until they meet the water, and each one leaves a small ring there that fades in about a second. It's a few thousand droplets drawn as soft three.js points with faint motion streaks. A rail in the water adds its own sheet on top of that, up to 1.75 times the mast's. Off the foil the board pushes a displacement wake instead of the slim line: a wider wash behind it, plus a Kelvin pattern. Feathered crests ride out along two arms at 19.5° and spread sideways over time, with curved crests across between them one wavelength apart. It all fades out over about 20 m of travel, and with time, so a faster pass leaves the crests behind sooner. The same mesh is the board in every view. Once it is too small to pick out, a white ring fades in around it. Turn buoys stand up as inflatable SFT buoys, rendered with three.js (vendored in `lib/three/`, no build step); without WebGL they fall back to flat marks. A buoy penalty is a touch of that hull by the board or the mast, the same in every camera view; flat marker buoys use a 1.25 m disc against the board. Other buoys lie flat on the water and take the ground's perspective, and the turn numbers stay upright markers. At the 1 km and 5 km overviews the buoys and the racing-line arrows hold a few pixels so they do not vanish, and the white ring marks the board. The tilted view keeps the same satellite zoom and loads extra tiles around it, so the water does not end in an empty wedge. **1 km** and **5 km** are that same camera, straight down, with the rider centered. Every step of Z, and every pinch between those stops, moves the camera rather than cutting, and the board stays at real size. In chase view, **V Camera** opens sliders for the two speed thresholds and, at each, the eye height above the board, the distance behind the board's middle, and how far the camera looks down; the camera blends between them with speed until the right stick moves it. Editing these sliders hands chase back to that blend. **First person** puts the eye 1.5 m above the middle of the board at the high-speed threshold. Settings are saved in the browser. At the high-speed threshold the horizon also tilts by a quarter of the lean angle, following it smoothly about 0.25 s behind.

**T** opens a satellite globe of shared courses and tracks saved in this browser. The simulator falls back to `efoil-tracks-2026.json` if the shared library is unavailable or empty. Drag spins the earth, and letting go with a flick keeps it turning until it eases to a stop. A two-finger swipe down zooms in, and so does a pinch out. A swipe up zooms out, and a pinch in zooms out. The first scroll moves the earth. Choosing a course is one flight from the planet to the chase camera: the globe draws down to a straight-down view 5 km across, then the ride camera continues on the same picture and tips into chase. **T** from a ride rises the same way. Coming within about 5 km of a course asks whether to race it. The handoff is in [docs/ROADMAP.md](docs/ROADMAP.md). Sharper satellite tiles load as you come closer. Markers sit on the real coordinates. Ones that overlap share a single yellow dot, and they split onto their own spots as you come closer. A dot with one course flies straight into that course. A dot that still covers several layouts of the same spot opens the list, and the flight starts only after you pick one. The course mesh stays unloaded until the flight reaches that 5 km handoff. Tracks without coordinates stay under **Layouts**. Mid-lap T pauses the race and music until you keep racing or leave.

On geo tracks, satellite tiles **stream around the camera** and prefetch along heading/speed so panning and zoom-out should not flash empty water. Lower-zoom parents fill in while higher-zoom tiles load.

Use **G Next lap** in the top-left corner to select a ghost. Your recorded laps appear below it. When a ghost is loaded, the timeline appears under the logo. Drag the timeline to scrub an imported session (skip the pre-lap wait); Play/Pause freezes the pink rider. A lap recorded in the simulator keeps the lean angle and ride height on every frame, so the pink rider rolls, takes off and settles the way that lap did, and its wake leaves the mast; at a full lean its wing tip throws the same short wake. It also throws the mast, wing-tip, and rail spray, tinted the same magenta as the board. A replay of your own lap keeps the white sheet. Imported session logs have no lean, so those ghosts ride flat. Crossing the gate starts your lap from that scrubbed point. Open **G Next lap** and choose **Load file…** to import a ghost JSON, session CSV or app GPX. Both the app CSV (`lat_deg`, `lon_deg`, …) and the admin CSV (`time_utc`, `lat`, `lon`, `spd_kmh`, `hdg`, `hacc`, …) are accepted, whether the file is comma- or semicolon-delimited. The ghost is the whole ride in the file, including the path before the timed lap and any later laps, timed on the wall clock. Admin fixes with horizontal accuracy worse than 50 m are skipped. A GPX from the app (`trkpt` plus `speed` in m/s and compass `heading`) is imported the same way. If a geo track is already selected, GPS is projected through that track’s origin. Otherwise a temporary session map is created. iPhone-rate (~1 Hz) CSVs are spline-smoothed to ~20 Hz for replay (extra samples in tight turns); ~20 Hz Dragy logs stay as captured.

## Designer

- Draw buoys, gates, and start heading on water or a blank grid.
- **Satellite map**: search a venue, move/rotate/flip the layout, export GPX/KML/CSV.
- **Test Ride** opens the simulator with the draft; **← Back to Designer** sits at the top of the track list.
- **Export JSON** — current track, all tracks in one country, or a full library backup. Import merges backups into Saved tracks (existing ids skipped).
- **Tracks** menu:
  - **Tracks** — the shipped 2026 courses, then any course saved in this browser. Each one includes its world location and is grouped by country with flag emojis. Opening one jumps the map to that venue. A shipped course is not editable in place; Save current track keeps a personal copy.
  - **Presets** — layout templates (Official Speedtrack 70 / 55 / 105 m). Applying a preset keeps the current map location.
- Record a racing line from the simulator; share a compressed layout-only URL + QR (ghosts stay local); export a race-briefing poster.

## Architecture (short)

| File | Role |
|---|---|
| `trackSchema.js` | Shared track JSON, geo math, Official Speedtrack, session CSV → ghost, saved-track library |
| `engine.js` | Physics, camera flights, course reveal, streamed tiles, ghosts, lap timing and audio mixing |
| `firstRide.js` / `globe.js` | First-visit rules, Munich selection, guide stages and globe rendering |
| `soundCheck.js` / `waterSound.js` | Playback permissions, lake ambience, camera-dependent audio and soundtrack selection |
| `highscores.js` | Full-screen leaderboard. On-water and simulator laps, period and brand |
| `cloud.js` | Cloudflare board client. Laps and tracks. Empty URL keeps laps on this device |
| `cloudflare/` | Worker and D1 schema for the laps and the tracks |
| `designer.js` / `designer.html` | Visual editor on Leaflet + Esri tiles |
| `trackConfigs.js` | Built-in arcade tracks |

Motion is integrated in **track meters** (`km/h / 3.6`), then projected to pixels. That keeps HUD speed honest when a large geo course is fit-scaled onto the canvas.

## Cloud board

The leaderboard and the courses live on Cloudflare. The worker in `cloudflare/` stores both in one D1 database. The sim ships with that worker's address (`CLOUD_URL` in `cloud.js`), so every visitor loads the same laps. Saving a lap is public. Uploading a course still needs `Authorization: Bearer <WRITE_TOKEN>`.

The database id is already in `wrangler.toml`. After a change to the worker, publish it again:

```bash
cd cloudflare
npx wrangler d1 execute efoil-racing --remote --file=schema.sql
npx wrangler deploy
```

A lap recorded in the sim is posted as a simulator lap on a Lift Foils Lift X. On-water laps are the same record with `kind: "real"` and the board that was ridden. Week starts on Monday, and Season is the calendar year, both in the rider's local time. If the cloud cannot be reached, the board shows the laps saved on this device.

A browser can point at a different worker with `localStorage.setItem('efoil_cloud_url', 'https://...')`. The write token stays out of the site. A browser that should be allowed to upload a course sets `localStorage.setItem('efoil_cloud_token', '<the WRITE_TOKEN>')`.

`putTrack(key, track)` and `fetchTrack(key)` in `cloud.js` are the course side of the same worker. The designer still keeps courses locally until a save is wired through.

## Milestones

**1 — Data-driven tracks + designer MVP** — declarative schema, Test Ride, share URLs.

**2 — Map overlay** — Leaflet + Esri imagery, geo origin/rotation, GPS exports, simulator satellite background. Scale uses a shared mercator transform so designer and sim agree on the water.

**3 — Drive-the-line** — record a lap as a racing line + chase ghost, multiple colored variants per venue.

**4 — Briefing polish** — printable course-map poster from the designer.

**5 — Geo racing camera & venue library** — see [docs/MILESTONE-5.md](docs/MILESTONE-5.md).

**6 — World atlas & smooth tile flights** — the earlier flat **T** map, look-at-locked 6 s dives, LOD crossfades, sequenced landing. See [docs/MILESTONE-6.md](docs/MILESTONE-6.md). The map on screen now is the 3D globe, and that note no longer matches it.

**7 — Chase camera, rail turn, mast spray, globe** *(merged into `main` 10 December 2026)* — pitched chase view with the Lift X at real size, rail turns, mast spray, and the satellite globe. Open bugs and the next milestones are in [docs/ROADMAP.md](docs/ROADMAP.md).

**First ride and audio** *(17 December 2026)* — [#87](https://github.com/akoskinen/efoilracing/pull/87) added the ride soundscape and playback check. [#88](https://github.com/akoskinen/efoilracing/pull/88) added the controls guide, button to start the Munich flight and slower path reveal.

### Camera and controller checks

1. **Globe.** Scroll direction, the first-zoom floor, the planet-to-chase flight, and the 5 km "Race?" dialog are in (`2f2e223`, `c600678`). Antti checked the flight in Safari on 10 December 2026 and the hand-over feels right. If a later jump shows up, look at the seam.
2. **One camera, board at 1:1.** In, waiting for a Safari check. Chase, race zoom, the 1 km overview, and 5 km are the same camera moved to a new position, and the scanned board is drawn at real size in all of them. The middle stop stays **1 km**.
3. **Gamepad camera.** In, waiting for a check with a pad. Left stick steers. Right stick orbits. Pushing it up lowers the camera, and pulling it down raises it. That pose stays as the chase view. A right-stick click returns to 20 m behind and 5 m above. R1, held, zooms in and L1 zooms out. Triangle cycles the zoom stops. In the customizer L1 and R1 still switch boards.

## License

All rights reserved. Contact Antti Koskinen (anttikoskinen@mac.com) for inquiries.
