# Ride ambience

Two stereo loops play together in `waterSound.js`. They line up again after 24 minutes and 17 seconds of playback. The hull grows louder as the board pushes a wave. The water fades into wind with the displayed foil lift, and the wake rolls in briefly after touchdown.

All source recordings are [CC0](https://creativecommons.org/publicdomain/zero/1.0/). The edits use the high-quality MP3 versions from Freesound.

| Asset | Field recording | Edit |
| --- | --- | --- |
| `lake-drift.mp3` | [Small waves at lake](https://freesound.org/people/Garuda1982/sounds/421166/) by Garuda1982, Kulkwitzer See, Germany | 47 seconds from around 4m 05s, slowed slightly, with prominent gurgles softened and a faint stereo breeze made from filtered noise |
| `hull-laps.mp3` | [Venise_Gondola_Lapping_water](https://freesound.org/people/nicotep/sounds/843242/) by nicotep, Venice, Italy | 31 seconds from 3m 12s, slowed slightly, with low engine rumble filtered down and sharp slaps softened |

The water loops are 48 kHz stereo MP3s at 160 kbps. Each loop has a two-second equal-power crossfade baked in. Before encoding, the last 200 ms were copied to the front and the first 200 ms to the end. Use the loop points in the player to skip those margins and avoid MP3 padding. Update both the margins and the player timings when replacing the samples.

## The open sea

The lip crash is Antti's own recording. The two loops are **not in the repository**: it is public, and Apple lets you use its sound effects in your own work but not pass them on as separate files. They sit in `assets/audio/ocean/` on Antti's Mac, and git ignores them. Without them the sim falls back to the hull recording for white water, with no beach or swell. Settle the rights, or swap in CC0 recordings under the same names, before those two go live.

| Asset | Source | Edit |
| --- | --- | --- |
| `ocean/ocean-beach.m4a` | `Water Ocean 3` from Final Cut Pro Sound Effects | 55 s from 6 s, 1.3x louder, the same crossfade and margins as the lake |
| `ocean/ocean-swell.m4a` | `Water Ocean 4` from Final Cut Pro Sound Effects | 54 s from 3 s, 1.2x louder, the same crossfade and margins |
| `ocean/lip-boom.m4a` | `lip crash 1.m4a`, recorded by Antti | from 0.25 s before the hit, 5.4 s, the end faded out |

`oceanMix` sets the beach by how far the eye is from the shore and the swell by its height and how much of it gets in. `lipBoom` plays the crash as recorded close by, with the hit standing out and the highs lifted. Further off it slows to 0.8x and gets heavier and duller. A bigger wave is louder and deeper. The boom leaves when the lip lands and is heard once it has travelled to the eye at 343 m/s (`lipBooms` in `engine.js`).

## Calls above the lake

`calls.mp3` holds short, filtered phrases at 48 kHz and 128 kbps. The player picks a different phrase each time, waits briefly for the camera to settle into the altitude band and fades out calls when it leaves.

| Start times | Recording | Camera height |
| --- | --- | --- |
| 0 s, 3 s | Songbirds before the hawk in [Red Shouldered Hawk cry](https://freesound.org/people/kvgarlic/sounds/683743/) by kvgarlic | Above 60 m and below 80 m |
| 6 s | Birds in [Canoe along the river](https://freesound.org/people/L.Finck/sounds/815113/) by L.Finck | Above 60 m and below 80 m |
| 9 s, 11 s, 13 s | [Red-tailed hawk](https://freesound.org/people/1888software/sounds/575524/) by 1888software | 80 m and higher |

The eye height is measured above the water. Both lap tracks fade linearly to zero at 100 m and keep their place through a climb. Gate speeds above 53 km/h select `game_music_epic.mp3`. All other starts use `game_music.mp3`.


## Startup playback check

`soundCheck.js` checks the six reusable players for wind, both lap tracks, commentary, buoy impacts and the finish. Each player tries its own media at zero output gain, then pauses and rewinds. Commentary uses a representative clip on the same player used for every call. The lake, hull and shared bird recordings are decoded in the ride audio context. A checkmark requires a running context and a successful playback or decode.

Only blocked playback opens the dialog. A click, tap or key press retries blocked players together. Continue muted remembers the choice, and M turns sound back on. The audio check does not change device volume or verify speaker output.
