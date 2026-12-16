////////////////////////////////////////////////////////////
// studio/scenarios.js — every moment the commentator can speak to.
//
// One entry per commentary folder. `folder` is the folder name under
// commentary/<voice>/ the clips go into. `code` is the short label the
// commentator sends before the voice notes, so each clip finds its folder.
// `first` marks the first recording batch. `scene` drives the animation in
// studio/index.html.
////////////////////////////////////////////////////////////

export const GROUPS = [
  { id: 'race', title: 'Start' },
  { id: 'finish', title: 'Finish line' },
  { id: 'turn', title: 'Buoy turns' },
  { id: 'hit', title: 'Buoy hits' },
  { id: 'ghost', title: 'Racing the ghost' },
  { id: 'flavour', title: 'In between' }
];

export const SCENARIOS = [
  // --- Start ---------------------------------------------------------------
  {
    code: 'R1', folder: 'pre_start', group: 'race', takes: 3,
    title: 'Lining up for the start',
    situation: 'The rider is cruising toward the start gate. The lap has not started yet.',
    energy: 2, length: '2–4 s', tone: 'Calm build-up, setting the scene.',
    lines: ['Here we go, lining up for a flying lap…', 'Eyes on the start gate. Let’s see what we’ve got.'],
    scene: { type: 'prestart' }
  },
  {
    code: 'R2', folder: 'start_under30', group: 'race', takes: 3, first: true,
    title: 'Slow start (under 30 km/h)',
    situation: 'The rider crosses the start gate slowly. Time is already being lost.',
    energy: 2, length: '1–3 s', tone: 'A little teasing, unimpressed.',
    lines: ['Bit of a cautious start, that.', 'Not exactly charging off the line…'],
    scene: { type: 'start', speed: 22 }
  },
  {
    code: 'R3', folder: 'start_30_50', group: 'race', takes: 3, first: true,
    title: 'Good start (30–50 km/h)',
    situation: 'A solid start. Crossing the gate at a good racing speed.',
    energy: 3, length: '1–3 s', tone: 'Positive, the lap is on.',
    lines: ['Good start, and we’re away!', 'Nice pace through the gate.'],
    scene: { type: 'start', speed: 41 }
  },
  {
    code: 'R4', folder: 'start_over50', group: 'race', takes: 3, first: true,
    title: 'Flying start (over 50 km/h)',
    situation: 'Full speed through the start gate. A perfect launch.',
    energy: 5, length: '1–3 s', tone: 'Big energy, this could be a fast one.',
    lines: ['Oh, what a launch!', 'Flat out through the gate, here we go!'],
    scene: { type: 'start', speed: 56 }
  },

  // --- Finish --------------------------------------------------------------
  {
    code: 'F1', folder: 'lap_finish', group: 'finish', takes: 4, first: true,
    title: 'Lap finished',
    situation: 'An ordinary, clean lap crosses the finish line.',
    energy: 3, length: '2–4 s', tone: 'Wrapping up the lap, friendly.',
    lines: ['And that’s the lap done.', 'Across the line, a tidy one.'],
    scene: { type: 'finish', lap: '1:07.84', badge: 'Lap complete', tone: 'neutral' }
  },
  {
    code: 'F2', folder: 'lap_finish_pb', group: 'finish', takes: 3, first: true,
    title: 'Personal best',
    situation: 'The rider’s fastest lap ever on this course.',
    energy: 4, length: '2–4 s', tone: 'Delighted, celebrating the improvement.',
    lines: ['That’s a personal best!', 'Faster than ever before, superb!'],
    scene: { type: 'finish', lap: '1:04.31', badge: 'Personal best', tone: 'good' }
  },
  {
    code: 'F3', folder: 'lap_finish_top3', group: 'finish', takes: 3,
    title: 'Onto the podium',
    situation: 'The lap goes into the top three of the leaderboard.',
    energy: 4, length: '2–4 s', tone: 'Big moment, a podium lap.',
    lines: ['That puts you on the podium!', 'Top three on the board, brilliant riding.'],
    scene: { type: 'finish', lap: '1:02.77', badge: '#2 on the leaderboard', tone: 'good' }
  },
  {
    code: 'F4', folder: 'lap_finish_record', group: 'finish', takes: 3,
    title: 'New track record',
    situation: 'The fastest lap anyone has ever ridden on this course.',
    energy: 5, length: '2–5 s', tone: 'Maximum hype, history made.',
    lines: ['A new track record! Unbelievable!', 'Nobody has ever gone faster round here!'],
    scene: { type: 'finish', lap: '0:59.40', badge: 'New track record', tone: 'record' }
  },
  {
    code: 'F5', folder: 'lap_finish_slow', group: 'finish', takes: 3,
    title: 'Slow lap',
    situation: 'A clean lap, but well off the pace.',
    energy: 2, length: '1–3 s', tone: 'Gentle, encouraging.',
    lines: ['Plenty of time left out there.', 'One to build on, that.'],
    scene: { type: 'finish', lap: '1:19.02', badge: '+12.4 s off your best', tone: 'bad' }
  },
  {
    code: 'F6', folder: 'lap_finish_penalty', group: 'finish', takes: 3, first: true,
    title: 'Finish after a buoy hit',
    situation: 'The rider hit a buoy earlier in the lap: 10 seconds added, and the lap will not count on the leaderboard.',
    energy: 2, length: '2–4 s', tone: 'Sympathetic, next one will be better.',
    lines: ['That one’s off the board. Go again!', 'The penalty kills that lap, but the pace was there.'],
    scene: { type: 'finish', lap: '1:16.12', badge: '+10 s penalty · not on the leaderboard', tone: 'bad', penalty: true }
  },

  // --- Turns ---------------------------------------------------------------
  {
    code: 'T1', folder: 'turn_perfect', group: 'turn', takes: 6, first: true,
    title: 'Perfect turn',
    situation: 'Tight to the buoy, right speed, back on the throttle early. Textbook.',
    energy: 5, length: '1–2 s', tone: 'Thrilled. These play often, so vary them a lot.',
    lines: ['Oh, beautiful!', 'Textbook!', 'That’s how you do it!'],
    scene: { type: 'turn', r: 2.4, shift: 'late', k: 2, vIn: 34, vApex: 30, vOut: 44, throttle: 'good', badge: 'Perfect', tone: 'good' }
  },
  {
    code: 'T2', folder: 'turn_good', group: 'turn', takes: 6, first: true,
    title: 'Good turn',
    situation: 'A clean, quick turn. Not perfect, but very good.',
    energy: 4, length: '1–2 s', tone: 'Approving.',
    lines: ['Nice turn.', 'Good line, good speed.'],
    scene: { type: 'turn', r: 4, shift: 'late', k: 2, vIn: 33, vApex: 28, vOut: 40, throttle: 'good', badge: 'Good', tone: 'good' }
  },
  {
    code: 'T3', folder: 'turn_ok', group: 'turn', takes: 4, first: true,
    title: 'OK turn',
    situation: 'Round the buoy, nothing special. Some time left on the table.',
    energy: 2, length: '1–2 s', tone: 'Neutral, low-key.',
    lines: ['Round it goes.', 'Okay, that’ll do.'],
    scene: { type: 'turn', r: 7, shift: 'none', k: 0, vIn: 30, vApex: 25, vOut: 34, throttle: 'good', badge: 'OK', tone: 'neutral' }
  },
  {
    code: 'T4', folder: 'turn_scrappy', group: 'turn', takes: 4, first: true,
    title: 'Scrappy turn',
    situation: 'Messy: wide, slow, and late on the power. Lots of time lost.',
    energy: 3, length: '1–2 s', tone: 'Wincing, a little humour.',
    lines: ['Ooh, that was messy.', 'Not the prettiest, that one.'],
    scene: { type: 'turn', r: 9, shift: 'early', k: 5, vIn: 30, vApex: 19, vOut: 24, throttle: 'late', badge: 'Scrappy', tone: 'bad' }
  },
  {
    code: 'T5', folder: 'turn_tight', group: 'turn', takes: 4, first: true,
    title: 'Tight line',
    situation: 'The rider hugs the buoy, really close.',
    energy: 4, length: '1–2 s', tone: 'Impressed by the precision.',
    lines: ['Tight to the buoy!', 'Shaving the paint off that one!'],
    scene: { type: 'turn', r: 1.6, shift: 'late', k: 1.5, vIn: 32, vApex: 28, vOut: 40, throttle: 'good', badge: 'Tight', tone: 'good', note: '1.6 m from the buoy' }
  },
  {
    code: 'T6', folder: 'turn_wide', group: 'turn', takes: 4, first: true,
    title: 'Wide line',
    situation: 'The rider swings far away from the buoy. Extra distance, lost time.',
    energy: 2, length: '1–2 s', tone: 'Mildly critical.',
    lines: ['Way too wide there.', 'Took the scenic route round that one.'],
    scene: { type: 'turn', r: 11, shift: 'none', k: 0, vIn: 32, vApex: 30, vOut: 36, throttle: 'good', badge: 'Wide', tone: 'bad', note: '11 m from the buoy' }
  },
  {
    code: 'T7', folder: 'turn_brave_nearmiss', group: 'turn', takes: 3,
    title: 'Near miss',
    situation: 'Inches from the buoy without touching it. Brave, or lucky.',
    energy: 5, length: '1–2 s', tone: 'Gasp, then relief.',
    lines: ['Whoa, that was close!', 'Inches! Brave stuff!'],
    scene: { type: 'turn', r: 0.8, shift: 'late', k: 1.5, vIn: 33, vApex: 29, vOut: 41, throttle: 'good', badge: 'Near miss', tone: 'warn', note: '0.8 m!' }
  },
  {
    code: 'T8', folder: 'turn_early_apex', group: 'turn', takes: 3, first: true,
    title: 'Early apex',
    situation: 'The rider cuts in too soon and has to run wide on the way out.',
    energy: 3, length: '1–3 s', tone: 'Explaining, like a pundit.',
    lines: ['Turned in too early there.', 'Early apex, and that pushes the exit wide.'],
    scene: { type: 'turn', r: 3, shift: 'early', k: 7, vIn: 32, vApex: 27, vOut: 32, throttle: 'good', badge: 'Early apex', tone: 'warn', ideal: true }
  },
  {
    code: 'T9', folder: 'turn_late_apex', group: 'turn', takes: 3,
    title: 'Late apex',
    situation: 'The rider turns in late. Slower in, but a strong, straight exit.',
    energy: 3, length: '1–3 s', tone: 'Approving, a bit technical.',
    lines: ['Patient. Late apex, strong exit.', 'Waited for it, and look at that exit.'],
    scene: { type: 'turn', r: 3, shift: 'late', k: 7, vIn: 30, vApex: 25, vOut: 42, throttle: 'good', badge: 'Late apex', tone: 'good', ideal: true }
  },
  {
    code: 'T10', folder: 'turn_too_hot', group: 'turn', takes: 3, first: true,
    title: 'Too hot into the turn',
    situation: 'Way too fast into the buoy. The board can’t hold the line and drifts wide.',
    energy: 4, length: '1–2 s', tone: 'Alarmed, a little excited.',
    lines: ['Too hot! Way too hot!', 'Carried too much speed in there.'],
    scene: { type: 'turn', r: 6, shift: 'early', k: 8, vIn: 48, vApex: 44, vOut: 36, throttle: 'late', badge: 'Too fast', tone: 'warn', note: '44 km/h, ideal 30' }
  },
  {
    code: 'T11', folder: 'turn_too_slow', group: 'turn', takes: 3,
    title: 'Too slow through the turn',
    situation: 'Braked far too much. Crawling round the buoy.',
    energy: 2, length: '1–2 s', tone: 'Teasing.',
    lines: ['Bit too careful there.', 'Could’ve carried a lot more speed.'],
    scene: { type: 'turn', r: 4, shift: 'none', k: 0, vIn: 26, vApex: 14, vOut: 24, throttle: 'good', badge: 'Too slow', tone: 'warn', note: '14 km/h, ideal 30' }
  },
  {
    code: 'T12', folder: 'turn_good_exit', group: 'turn', takes: 3,
    title: 'Great exit',
    situation: 'Hard on the throttle right after the buoy, accelerating away.',
    energy: 4, length: '1–2 s', tone: 'Energetic, "and away we go".',
    lines: ['And look at that drive out!', 'Straight back on the power, lovely.'],
    scene: { type: 'turn', r: 3, shift: 'late', k: 2, vIn: 32, vApex: 28, vOut: 50, throttle: 'good', badge: 'Great exit', tone: 'good', moment: 'exit' }
  },
  {
    code: 'T13', folder: 'turn_slow_exit', group: 'turn', takes: 3, first: true,
    title: 'Slow exit',
    situation: 'Late back on the throttle after the buoy. The speed drags.',
    energy: 2, length: '1–2 s', tone: 'Critical.',
    lines: ['Slow on the throttle there.', 'That exit is costing time.'],
    scene: { type: 'turn', r: 3, shift: 'none', k: 0, vIn: 32, vApex: 27, vOut: 25, throttle: 'late', badge: 'Slow exit', tone: 'warn', moment: 'exit' }
  },
  {
    code: 'T14', folder: 'turn_rail', group: 'turn', takes: 3,
    title: 'Rail turn',
    situation: 'The rider leans the board right over onto its rail. Spray everywhere, very tight turn.',
    energy: 5, length: '1–2 s', tone: 'Wow, show-off move.',
    lines: ['Onto the rail! Look at that!', 'Full rail turn, gorgeous!'],
    scene: { type: 'turn', r: 2.2, shift: 'late', k: 1.5, vIn: 36, vApex: 30, vOut: 42, throttle: 'good', badge: 'Rail turn', tone: 'good', rail: true }
  },
  {
    code: 'T15', folder: 'turn_streak_3', group: 'turn', takes: 3,
    title: 'Three great turns in a row',
    situation: 'The third good-or-better turn in a row. The rider is in a rhythm.',
    energy: 4, length: '2–3 s', tone: 'Building excitement, "on a roll".',
    lines: ['That’s three in a row, real rhythm now!', 'On a roll, every buoy nailed!'],
    scene: { type: 'turn', r: 2.6, shift: 'late', k: 2, vIn: 34, vApex: 30, vOut: 44, throttle: 'good', badge: 'Third great turn in a row', tone: 'good', streak: 3 }
  },
  {
    code: 'T16', folder: 'final_buoy', group: 'turn', takes: 3,
    title: 'Heading into the last buoy',
    situation: 'The final buoy of the lap, with the finish line just after it.',
    energy: 4, length: '2–3 s', tone: 'Tension, "this is where it’s decided".',
    lines: ['Last buoy, this is where it’s won or lost!', 'Final turn, bring it home!'],
    scene: { type: 'turn', r: 3, shift: 'late', k: 2, vIn: 36, vApex: 30, vOut: 46, throttle: 'good', badge: 'Last buoy', tone: 'neutral', moment: 'approach', finishAfter: true }
  },

  // --- Buoy hits -----------------------------------------------------------
  {
    code: 'B1', folder: 'buoy_hit', group: 'hit', takes: 4, first: true,
    title: 'Buoy hit',
    situation: 'The board clips the buoy: 10 seconds added, and this lap can’t go on the leaderboard.',
    energy: 4, length: '1–3 s', tone: 'Shock, then "that’s the lap gone".',
    lines: ['Oh no, clipped it! Ten seconds, and that lap won’t count.', 'Contact! That’s the lap gone.'],
    scene: { type: 'hit' }
  },
  {
    code: 'B2', folder: 'buoy_hit_on_pace', group: 'hit', takes: 3,
    title: 'Buoy hit on a fast lap',
    situation: 'The rider was ahead of the ghost, on for a great time, and then hits a buoy.',
    energy: 4, length: '2–3 s', tone: 'Heartbreak.',
    lines: ['And that was a flier, too!', 'Noooo, that was a quick one!'],
    scene: { type: 'hit', onPace: true }
  },
  {
    code: 'B3', folder: 'buoy_hit_final_buoy', group: 'hit', takes: 3,
    title: 'Buoy hit at the last buoy',
    situation: 'A hit on the very last buoy, with the finish in sight.',
    energy: 4, length: '2–3 s', tone: 'Agony, so close.',
    lines: ['At the very last buoy! So close!', 'Oh, the final turn, of all places!'],
    scene: { type: 'hit', finishAfter: true }
  },
  {
    code: 'B4', folder: 'buoy_hit_second', group: 'hit', takes: 2,
    title: 'Second hit in the same lap',
    situation: 'Another buoy hit in a lap that was already penalised.',
    energy: 3, length: '1–2 s', tone: 'Dry humour.',
    lines: ['Another one! Not this lap’s day.', 'Collecting buoys now, are we?'],
    scene: { type: 'hit', second: true }
  },
  {
    code: 'B5', folder: 'redemption', group: 'hit', takes: 3,
    title: 'Clean lap after a hit',
    situation: 'The first clean lap after a lap with a buoy hit. Back on track.',
    energy: 4, length: '2–3 s', tone: 'Warm, "that’s the comeback".',
    lines: ['Now that’s the answer!', 'Shakes it off and puts in a clean one.'],
    scene: { type: 'finish', lap: '1:05.12', badge: 'Clean lap after the penalty', tone: 'good' }
  },

  // --- Racing the ghost ----------------------------------------------------
  {
    code: 'G1', folder: 'ghost_gaining', group: 'ghost', takes: 3,
    title: 'Catching the ghost',
    situation: 'The rider is behind the pink ghost but closing the gap.',
    energy: 3, length: '1–3 s', tone: 'Building, the chase is on.',
    lines: ['Closing in on the ghost!', 'The gap is coming down.'],
    scene: { type: 'ghost', mode: 'gaining' }
  },
  {
    code: 'G2', folder: 'ghost_losing', group: 'ghost', takes: 3,
    title: 'Falling behind the ghost',
    situation: 'The ghost is pulling away.',
    energy: 2, length: '1–3 s', tone: 'Concerned.',
    lines: ['The ghost is getting away.', 'Losing time here.'],
    scene: { type: 'ghost', mode: 'losing' }
  },
  {
    code: 'G3', folder: 'ghost_overtake', group: 'ghost', takes: 4, first: true,
    title: 'Overtaking the ghost',
    situation: 'The rider passes the pink ghost and takes the lead.',
    energy: 5, length: '1–2 s', tone: 'Big moment, "and through!"',
    lines: ['And through! Into the lead!', 'Past the ghost!'],
    scene: { type: 'ghost', mode: 'overtake' }
  },
  {
    code: 'G4', folder: 'ghost_overtaken', group: 'ghost', takes: 4, first: true,
    title: 'Ghost overtakes',
    situation: 'The pink ghost passes the rider.',
    energy: 3, length: '1–2 s', tone: 'Disappointed, "lost the lead".',
    lines: ['And the ghost goes by.', 'Lost the lead there.'],
    scene: { type: 'ghost', mode: 'overtaken' }
  },
  {
    code: 'G5', folder: 'ghost_neck_and_neck', group: 'ghost', takes: 3,
    title: 'Neck and neck',
    situation: 'The rider and the ghost are side by side, nothing between them.',
    energy: 4, length: '1–3 s', tone: 'Tension.',
    lines: ['Nothing in it!', 'Side by side, what a battle!'],
    scene: { type: 'ghost', mode: 'neck' }
  },
  {
    code: 'G6', folder: 'finish_photo_win', group: 'ghost', takes: 3,
    title: 'Beats the ghost by a whisker',
    situation: 'Rider and ghost cross the finish almost together. The rider wins by a few hundredths.',
    energy: 5, length: '2–3 s', tone: 'Explosive.',
    lines: ['By a whisker! Got it!', 'Photo finish, and you take it!'],
    scene: { type: 'photo', win: true }
  },
  {
    code: 'G7', folder: 'finish_photo_loss', group: 'ghost', takes: 3,
    title: 'Loses to the ghost by a whisker',
    situation: 'A photo finish, and the ghost is just ahead.',
    energy: 3, length: '2–3 s', tone: 'So close, gutted.',
    lines: ['Just missed it!', 'Hundredths! So close!'],
    scene: { type: 'photo', win: false }
  },

  // --- In between ----------------------------------------------------------
  {
    code: 'X1', folder: 'top_speed_new', group: 'flavour', takes: 3,
    title: 'New top speed',
    situation: 'Flat out on a straight, faster than ever this session.',
    energy: 4, length: '1–2 s', tone: 'Thrill of speed.',
    lines: ['Look at the speed on that!', 'Absolutely flying now!'],
    scene: { type: 'straight', top: true }
  },
  {
    code: 'X2', folder: 'long_straight_filler', group: 'flavour', takes: 4,
    title: 'Long straight',
    situation: 'A quiet moment on a long straight between buoys. Fill the air with something.',
    energy: 2, length: '2–5 s', tone: 'Relaxed chat, like a broadcaster between action.',
    lines: ['Conditions look perfect out there today.', 'Smooth riding, just setting up the next turn.'],
    scene: { type: 'straight', top: false }
  }
];

export function scenarioByCode(code) {
  return SCENARIOS.find(s => s.code === code) || null;
}
