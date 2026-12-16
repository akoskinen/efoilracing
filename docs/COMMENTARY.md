# Commentary

## Voices

Each folder under `commentary/` is one commentator: `ak` is Antti's own voice, `default` another. A voice is a copy of the same folder layout under a new name (`commentary/kai/`). The plan is a voice picker in the game settings that lists every voice folder.

Inside a voice, each folder is one moment in a race (`start_30_50`, `turn_perfect`, `buoy_hit`). The game plays a random clip from the folder when that moment happens, and does not play the same clip twice in a row.

## The moments

`studio/scenarios.js` is the list of every moment: its folder name, a short code (`T1`), what happens in the sim, how to say it, and example lines. 40 moments in six groups: start, finish line, buoy turns, buoy hits, racing the ghost, and in between. `first: true` marks the first recording batch (18 moments).

A buoy hit is the only incident in the sim. It adds 10 seconds and the lap can't go on the leaderboard, so those lines say the lap is gone, not that the rider fell.

## The studio, for the commentator

`studio/index.html` (on GitHub Pages: https://akoskinen.github.io/efoilracing/studio/) walks the commentator through every moment. Each one loops a small top-down scene of the situation, with the sim's HUD, and **NOW** flashes when it's time to speak. He sends the code as a WhatsApp message, then his takes as voice messages, then ticks the moment off. Progress stays in his browser; **Copy progress** puts a summary on the clipboard to paste into WhatsApp.

## Still to build in the game

- A list file per voice, made by a script, because GitHub Pages can't list a folder. `commentary.js` has the clips written into it today.
- Fallbacks for a voice without some folders (`turn_perfect` → `turn_good` → `turn_generic`, else silence).
- The voice picker in settings.
- Detecting the new moments: turn grades from line, apex timing, entry speed and exit; near-misses; ghost overtakes; personal best and leaderboard places at the finish; streaks.
- A director: priorities (a buoy hit cuts off anything else), at least about 2 seconds between lines, no repeats within a lap, and silence after an ordinary turn.
