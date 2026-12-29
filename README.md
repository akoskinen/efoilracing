# eFoil Racing

The official eFoil racing simulator and track designer by Antti Koskinen.

Practice a course **at the real venue**: satellite imagery, meter-accurate motion, ghosts from onboard session logs, and a designer that places buoys on the water.

- Simulator: [`index.html`](index.html)
- Track designer: [`designer.html`](designer.html)
- Live (GitHub Pages): https://sim.efoil.racing/

Fully static — no backend, no accounts. Tracks are JSON in **meters**. Geo-anchored tracks add a lat/lng origin and rotation so the same layout sits on Esri World Imagery.

Picking this up on another account: start with [CLAUDE.md](CLAUDE.md), then [docs/ROADMAP.md](docs/ROADMAP.md). Work from `main`.

## Run locally

Python’s HTTP server is enough. Bind IPv4; `localhost` on this machine has been flaky on IPv6.

```bash
python3 serve.py
```

Then open http://127.0.0.1:8081/ and http://127.0.0.1:8081/designer.html

## Simulator

### World Map with a PS4 controller

Press **R** to replay: your last lap, your best and last lap together, or any laps picked on the leaderboard, all on the water at the same time. On the leaderboard **↑/↓** move, **Space** picks and **Return** starts after a 3, 2, 1. With a pad, **D-pad left** opens the menu, the **D-pad** moves, **□** picks, **✕** starts and **○** cancels. In a replay **Space** or **✕** pauses, and **↑/↓** or **D-pad left/right** change the rider you follow.

Tap **Triangle** to cycle cameras. Hold it for **1.5 seconds** to fly out to the World Map. Release it once the flight starts. During a timed lap, **✕** confirms leaving and **○** keeps you racing.

On the map, tap **Triangle** again to fly back to your board in chase view, just like pressing **T**. The highlighted track stays unselected.

Move the **right stick** to turn the globe like dragging it with a finger. Push up to move the ground up and look farther south. Hold **R1** to zoom in or **L1** to zoom out. A blue ring marks the target. **✕** selects the visible course nearest the screen centre, or accepts the course named in the race prompt. **○** dismisses the prompt and leaves you on the map.

### Ride controls

| Control | Action |
|---|---|
| Arrows / IJKL | Steer and throttle. Hold **Shift** during a turn for a rail turn. It can go down before the lean reaches 55° |
| Trackpad / mouse | In the ride and in a replay: swipe with two fingers, or drag with the mouse button held, to move the camera round the board and up or down. Pinch, or turn the mouse wheel, to zoom. Double click for the usual view, and again from there to go in close behind the board. On a touch screen it is one finger, a pinch and a double tap |
| DualShock | The left stick sets the lean angle, and clicking it is the rail turn, the same as Shift. The right stick orbits the chase camera. Pushing it up lowers the camera, and pulling it down raises it. Chase keeps that pose at any speed. Clicking the right stick returns to 20 m behind and 5 m above, and clicking it again from there goes in close behind the board. Either trigger, L2 or R2, is the throttle and has to be held: full pull accelerates at the board's rate, a partial pull holds that fraction of top speed, and letting go slows you at the shared rate. R1, held, zooms in and L1 zooms out. In chase that glides the camera along its line to the board, and in the other views it scales the view. Triangle cycles the camera stops like Z. Square opens board customization: d-pad up and down move between the settings, d-pad left and right change the value, L1 and R1 switch the board there, Cross saves, Circle cancels. While racing, d-pad up toggles the ghost name and d-pad down keeps or releases the current ghost. Press a button once so the browser starts reading the pad |
| **Z** | Cycle the camera: **chase view** (where rides start) → race zoom → **1 km** → **5 km** → chase view. **Shift+Z** cycles the other way. Pinch follows the same stops |
| **P** | Toggle racing line. Top-right **P Show Path** / **P Hide Path** stays put when the course has a line |
| G | Keep the current ghost, or restore the previous lap. Top-left **Customize ghost** |
| **T** | World globe (Esc or T again returns). Drag to spin it, and a flick keeps it turning. A two-finger swipe down or a pinch out zooms in. A swipe up zooms out. Top-right **T World Map**. **C** and **N** still work while the map is open |
| **F** | Fullscreen. Top-right **F Fullscreen** |
| **M** | Music and commentary: both on → music off → commentary off → both off. The water, wind and motor always play. The top-right link shows which it is |
| **N** | Show or hide the ghost's rider name. Top-right **N Ghost name**, in the same group as the other blue links |
| **B** | Leaderboard for the course you're on. It fills the screen. Filter on-water laps and simulator laps, the period (today, this week from Monday, this calendar year, all time), and the board brand. Each entry shows the brand and board, and the wings and propeller the lap was ridden on. **Try** puts that setup on your board. Esc closes it |
| **C** | **C Board setup**, including from the world map. The board fills the screen: drag to turn it, pinch or scroll to come closer. Choose the colour, front wing, back wing and propeller with a tap, or with ← → for the part and ↑ ↓ for the choice. "How it rides" shows what the setup does, with a white mark for the standard one. Colours only change how it looks. Wings can't be changed in the middle of a timed lap. **Ride it**, Esc or C goes back. The ride waits meanwhile, and a timed lap's clock with it |

The top-right group is **C Board setup** • **N Ghost name**, then **T World Map** • **F Fullscreen**, then **P Hide Path** when the course has a line. Top-left stays **Design a track**, with **Edit current track** under it. That opens the designer on the course you are riding.

HUD chrome (T / F / P / C / N, **Edit current track**, and **Customize ghost**) must work with a **finger** as well as a mouse. The race canvas captures touches for steer/throttle; new overlay controls need a ~44 px hit target and `bindChromeTap` (pointer/touch down, not `click` alone) so the canvas cannot steal the tap. Always verify on a touch device, not only with a cursor.

**Race zoom** uses an edge dead-zone follow camera (the rider stays in frame without wrapping the world). **Chase view** eases the camera down behind the rider and turns with heading, lagging a little so a quick lean does not spin the lake. The camera stays low and close behind the board with a wide lens, from a standstill to top speed, so the water always streams past. In chase the rider is a Lift X efoil (`assets/board/efoil.glb`, about 13,000 triangles), drawn at real size. The file was authored at twice life size and is scaled by half. Real sizes: a 1.60 m by 0.60 m deck, 85 cm from its underside to the wing, the motor pod about 10 cm above the wing, a 45 cm front wing, and the mast's trailing edge about 27 cm from the tail. Above 10 km/h the deck rises to 50 cm off the water with a soft shadow, easing in and out over 1.8 s. Below 10 km/h it settles back onto the water over 1.2 s. It rolls with the lean angle in a turn. Switching from a lean on one side to the other swings back through flat at no more than 110°/s, so a full 55° lean takes half a second to come up to flat. Letting go eases off no faster than that either. The wing is the pivot: the craft yaws about it, and a lean swings the deck to the inside of the turn. Up to about 43° the wing holds its 35 cm depth. Past that the rider brings the board higher on the mast, so the low rail stays 7 cm clear of the water while the wing and pod stay under. Only at the full 55° does the high wing tip break the surface, by about 1 cm, and it leaves a thin wake, half the mast's line, that fades out over 25 m. At 65° that tip line is one and a half times the mast's. Past that, Shift or the left stick's click is a rail turn. It can be pressed before the lean arrives, including on the way through upright from the other side. Holding it as the board reaches 55° eases the lean on toward 65° over a second. The rail meets the water at 60°, the wing rises about 8 cm so the rail is the pivot, and the path tightens smoothly to 20% tighter at 65°, still following speed. The rail does not change that mast sheet. Once the rail is on the water, at 60° and deeper, that edge throws its own sheet: one mast's worth as it kisses, and 1.75 times that at 65°, out to the low side. It also leaves a wake line twice as thick as the mast's until the rail lifts, and the same little crests the hull makes under 10 km/h, starting at the rail's contact and only on that side. Those crests linger about four times as long as the hull's. Speed falls once, about 8% as the rail kisses and about 16% fully down, over that same second, and it comes back only by accelerating after the rail lifts. Rail turn duration, on the board, is how long the lean may stay past 55° before it eases back to a normal full lean over a second. Letting go of Shift, the click, or the lean ends it early. A recorded lean past 55° is enough for a ghost to replay the move. The mast and wing below the water are clipped, and the main wake starts where the mast meets the water. Flying above about 14 km/h, the mast throws a sheet of spray off its trailing edge (`chaseSpray.js`). The sheet leans with the mast. At about 50 km/h it climbs halfway from the water to the board, and it is shorter at lower speed, so the upper mast stays clear. The droplets stay bright until they meet the water, and each one leaves a small ring there that fades in about a second. It's a few thousand droplets drawn as soft three.js points with faint motion streaks. A rail in the water adds its own sheet on top of that, up to 1.75 times the mast's. Off the foil the board pushes a displacement wake instead of the slim line: a wider wash behind it, plus a Kelvin pattern. Feathered crests ride out along two arms at 19.5° and spread sideways over time, with curved crests across between them one wavelength apart. It all fades out over about 20 m of travel, and with time, so a faster pass leaves the crests behind sooner. The same mesh is the board in every view. Once it is too small to pick out, a white ring fades in around it. Turn buoys stand up as inflatable SFT buoys, rendered with three.js (vendored in `lib/three/`, no build step); without WebGL they fall back to flat marks. A buoy penalty is a touch of that hull by the board or the mast, the same in every camera view; flat marker buoys use a 1.25 m disc against the board. Other buoys lie flat on the water and take the ground's perspective, and the turn numbers stay upright markers. At the 1 km and 5 km overviews the buoys and the racing-line arrows hold a few pixels so they do not vanish, and the white ring marks the board. The tilted view keeps the same satellite zoom and loads extra tiles around it, so the water does not end in an empty wedge. **1 km** and **5 km** are that same camera, straight down, with the rider centered. Every step of Z, and every pinch between those stops, moves the camera rather than cutting, and the board stays at real size. In chase view, **V Camera** opens sliders for the two speed thresholds and, at each, the eye height above the board, the distance behind the board's middle, and how far the camera looks down; the camera blends between them with speed until the right stick moves it. Editing these sliders hands chase back to that blend. **First person** puts the eye 1.5 m above the middle of the board at the high-speed threshold. Settings are saved in the browser. At the high-speed threshold the horizon also tilts by a quarter of the lean angle, following it smoothly about 0.25 s behind.

**T** opens a satellite globe of the 2026 courses in `efoil-tracks-2026.json`, plus any tracks saved in this browser. Drag spins the earth, and letting go with a flick keeps it turning until it eases to a stop. A two-finger swipe down zooms in, and so does a pinch out. A swipe up zooms out, and a pinch in zooms out. The first scroll moves the earth. Choosing a course is one flight from the planet to the chase camera: the globe draws down to a straight-down view 5 km across, then the ride camera continues on the same picture and tips into chase. **T** from a ride rises the same way. Coming within about 5 km of a course asks whether to race it. The handoff is in [docs/ROADMAP.md](docs/ROADMAP.md). Sharper satellite tiles load as you come closer. Markers sit on the real coordinates. Ones that overlap share a single yellow dot, and they split onto their own spots as you come closer. A dot with one course flies straight into that course. A dot that still covers several layouts of the same spot opens the list, and the flight starts only after you pick one. The course mesh stays unloaded until the flight reaches that 5 km handoff. Tracks without coordinates stay under **Layouts**. Mid-lap T pauses the race and music until you keep racing or leave.

On geo tracks, satellite tiles **stream around the camera** and prefetch along heading/speed so panning and zoom-out should not flash empty water. Lower-zoom parents fill in while higher-zoom tiles load.

The top-left stack is **Design a track** and **Edit current track**. **Edit current track** hands the course you are riding to the designer, including a saved course so Save updates that same one. A test ride from the designer changes the first link to **Back to Designer**. Under those links is the **ghost** block (previous lap by default, with a green ahead / yellow behind delta while you race), then a **ghost timeline** when a ghost is loaded, then **Customize ghost**, then your recorded laps. Drag the timeline to scrub an imported session (skip the pre-lap wait); Play/Pause freezes the pink rider. A lap recorded in the simulator keeps the lean angle and ride height on every frame, so the pink rider rolls, takes off and settles the way that lap did, and its wake leaves the mast; at a full lean its wing tip throws the same short wake. It also throws the mast, wing-tip, and rail spray, tinted the same magenta as the board. A replay of your own lap keeps the white sheet. Imported session logs have no lean, so those ghosts ride flat. Crossing the gate starts your lap from that scrubbed point. **Customize ghost** hides **G Keep current ghost** (toggles to **G Use previous lap**), Export, and Choose file. Tap outside the panel to dismiss it. Import a **ghost JSON**, a **session CSV**, or an app **GPX** there (Choose file / drop). Both the app CSV (`lat_deg`, `lon_deg`, …) and the admin CSV (`time_utc`, `lat`, `lon`, `spd_kmh`, `hdg`, `hacc`, …) are accepted, whether the file is comma- or semicolon-delimited. The ghost is the whole ride in the file, including the path before the timed lap and any later laps, timed on the wall clock. Admin fixes with horizontal accuracy worse than 50 m are skipped. A GPX from the app (`trkpt` plus `speed` in m/s and compass `heading`) is imported the same way. If a geo track is already selected, GPS is projected through that track’s origin. Otherwise a temporary session map is created. iPhone-rate (~1 Hz) CSVs are spline-smoothed to ~20 Hz for replay (extra samples in tight turns); ~20 Hz Dragy logs stay as captured.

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
| `engine.js` | Physics, follow camera, streamed tiles, world atlas, ghosts, lap timing |
| `backdrop.js` | The ride, blurred, behind the board setup and the leaderboard |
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

A lap recorded in the sim is posted as a simulator lap on a Lift Foils Lift5 Laird 5'2. On-water laps are the same record with `kind: "real"` and the board that was ridden. Week starts on Monday, and Season is the calendar year, both in the rider's local time. If the cloud cannot be reached, the board shows the laps saved on this device.

A browser can point at a different worker with `localStorage.setItem('efoil_cloud_url', 'https://...')`. The write token stays out of the site. A browser that should be allowed to upload a course sets `localStorage.setItem('efoil_cloud_token', '<the WRITE_TOKEN>')`.

`putTrack(key, track)` and `fetchTrack(key)` in `cloud.js` are the course side of the same worker. The designer keeps a rider's own courses on the device; an admin changes the shared ones from its **Tracks** menu.

## Milestones

**1 — Data-driven tracks + designer MVP** — declarative schema, Test Ride, share URLs.

**2 — Map overlay** — Leaflet + Esri imagery, geo origin/rotation, GPS exports, simulator satellite background. Scale uses a shared mercator transform so designer and sim agree on the water.

**3 — Drive-the-line** — record a lap as a racing line + chase ghost, multiple colored variants per venue.

**4 — Briefing polish** — printable course-map poster from the designer.

**5 — Geo racing camera & venue library** — see [docs/MILESTONE-5.md](docs/MILESTONE-5.md).

**6 — World atlas & smooth tile flights** — the earlier flat **T** map, look-at-locked 6 s dives, LOD crossfades, sequenced landing. See [docs/MILESTONE-6.md](docs/MILESTONE-6.md). The map on screen now is the 3D globe, and that note no longer matches it.

**7 — Chase camera, rail turn, mast spray, globe** *(merged into `main` 10 December 2026)* — pitched chase view with the Lift X at real size, rail turns, mast spray, and the satellite globe. Open bugs and the next milestones are in [docs/ROADMAP.md](docs/ROADMAP.md).

### Next

1. **Globe.** Scroll direction, the first-zoom floor, the planet-to-chase flight, and the 5 km "Race?" dialog are in (`2f2e223`, `c600678`). Antti checked the flight in Safari on 10 December 2026 and the hand-over feels right. If a later jump shows up, look at the seam.
2. **One camera, board at 1:1.** In, waiting for a Safari check. Chase, race zoom, the 1 km overview, and 5 km are the same camera moved to a new position, and the scanned board is drawn at real size in all of them. The middle stop stays **1 km**.
3. **Gamepad camera.** In, waiting for a check with a pad. Left stick steers. Right stick orbits. Pushing it up lowers the camera, and pulling it down raises it. That pose stays as the chase view. A right-stick click returns to 20 m behind and 5 m above. R1, held, zooms in and L1 zooms out. Triangle cycles the zoom stops. In the customizer L1 and R1 still switch boards.

## License

All rights reserved. Contact Antti Koskinen (anttikoskinen@mac.com) for inquiries.

## Copyright

Copyright © 2025-2026 Antti Koskinen. All rights reserved. The code is here to read, not to reuse: ask before you copy it or build on it. Riding, designing tracks and sharing your replays are free for everyone. See [LICENSE](LICENSE), which also lists the work by others.
