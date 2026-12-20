# TakeOne Live Architecture

The contracts below are the law (KIMI.md section 4). When code and this
document disagree, fix the code.

## Signal path

```
microphone / line-in
  -> getUserMedia (echoCancellation/noiseSuppression/autoGain OFF)
  -> MediaStreamSource -> gate -> AnalyserNode (2048 samples)
  -> bytesToFloat -> RMS noise gate -> MPM detectPitch
  -> freqToNote -> Game.handlePitch
```

Browser DSP (echo cancellation, noise suppression, AGC) is deliberately
disabled: it reshapes the signal the detector sees. Our own gate and
clarity threshold do that job with user-visible controls.

## Pitch detection (MPM)

`src/js/pitch.js` implements the McLeod Pitch Method from scratch:

- NSDF: `nsdf[tau] = 2*sum(x[i]*x[i+tau]) / sum(x[i]^2 + x[i+tau]^2)`
- Peak pick: first local maximum above the clarity threshold (0.6) in the
  tau range for 60-1200 Hz (guitar fundamentals).
- Refinement: parabolic interpolation around the peak, sub-sample.
- Output: `{ freq, clarity }` or null (silence/noise/below threshold).

Frame size 2048 at 48 kHz gives ~42 ms frames, under the 50 ms latency
target. The 100 ms stability hold in the game engine (two consecutive
in-tune frames at least 100 ms apart) is what rejects pick scrapes: a
scrape may produce one garbage detection, but it cannot hold pitch.

## Shape acceptance (the core loop)

A target is a **shape**: one or more (string, fret) positions. The
fretboard draws one dot per position with the fret number inside the
dot. No note names are shown, by design: an absolute beginner frets what
they see.

- Tolerance: ±30 cents per position (string/fret geometry from standard
  tuning, `src/js/notes.js`).
- Each position turns green individually when its pitch holds for
  100 ms; wavering off the pitch restarts the hold. A hold resets only
  on a NEAR miss (within 200 cents, same string played sloppily): a far
  pitch is another string of the shape ringing and must not cancel the
  hold, or strummed double-stops deadlock (regression found by the owner
  in Simulate, fixed 2026-12-19, covered by the interleaved-strum case
  in the engine smoke test).
- A shape completes when every position is green. The engine then holds
  a celebration beat (HIT_CELEBRATION_MS, default 400 ms, injectable
  for tests) before advancing: the dots swell and detonate, sparks fly,
  and the stage flashes, so the hit moment is always visible. Input is
  ignored during the celebration. Picking strings one at a time is the
  expected way to play, which means double-stops and even full chords
  work with a monophonic detector: each string is heard on its own.
- What does NOT work yet: strumming all strings of a shape at once. A
  monophonic detector hears only the dominant pitch, so one dot greens
  and the rest stay waiting. Polyphonic (chroma/multi-f0) detection is
  backlog for the strum-everything play style.
- Wrong pitches flash all dots red, throttled to 400 ms.

## Game modes

- **Wait Mode:** no clock. The engine advances only on a confirmed hit.
  There are no misses. This is the differentiator; do not add
  auto-advance.
- **Tempo Mode:** beats scheduled from `songStart` at
  `bpm * tempo/100`. A shape's hit window is ±0.75 beat around its
  scheduled beat (widened from 0.5 after the owner caught multi-string
  shapes being missed at 100% speed); timing error feeds the score
  multiplier (±40 ms = 1.5x, ±100 ms = 1.2x). A 50 ms watchdog
  (`game.tick`) registers a miss when the window closes.

## Scoring

`points = 100 * shapeSize * streakMult * tempoMult * timingMult`

(shapeSize = number of positions in the shape, so a double-stop pays
double a single note)

- streakMult = 1 + min(streak, 20) * 0.1 (up to 3x)
- tempoMult = tempo / 100
- timingMult: 1.5 / 1.2 / 1.0 by timing error (Wait Mode always 1.0)

Persistence (`localStorage`): best result per song (including a star
rating) and the highest unlocked tempo tier per song. Unlocks follow the
rhythm-game convention: finishing a song unlocks the next speed tier,
accuracy earns stars (3 at 95%+, 2 at 80%+, 1 at 60%+). Backend leaderboard
is future scope; the storage keys are versioned (`takeone.best.v1`) so a
server sync can migrate cleanly.

## Fretboard rendering

SVG, built by `fretboard.js`. Frets placed by the real 12th-root-of-2
rule (`fretFraction`), 17 frets (0-17), inlays at 3/5/7/9/12(double)/15.
High e on top with open-string labels, matching how a player looks down
at the neck. The target dot is a circle on the exact string/fret with a
note name + finger cue label; the tab strip under the board shows the
next six notes as `string:fret` chips.

Board fitting (owner ruling 2026-12-19): one static board per song,
built when the song loads. The span is fret 0 to the song's highest
fret, with a 12-fret floor and a 17-fret cap. No mid-song zooming or
rebuilding: a high song shows the whole long board for its entire run.

## Simulate mode

`simulate.js` feeds the exact target frequency into `game.handlePitch`
each position's pitch twice, 130 ms apart, one string at a time. In
Tempo Mode it plays on the scheduled beat. This is the
hardware-optional demo path: the same engine, the same scoring, no
microphone.

## Song format (v2, shape-based)

```js
{ id: string, title: string, bpm: number (>0),
  steps: [ { beat: number (ascending),
             positions: [ { string: 1-6, fret: 0-17 } ] } ] }
```

A step is one fretting shape (one or more positions, at most one per
string). "Hit the chord twice" is two consecutive steps with the same
positions. No note names exist in the format: the UI shows fret numbers
in the dots. The test suite validates geometry, beat ordering, and the
seed songs' expected shapes, so bad content cannot ship.

## Deliberate MVP omissions

- Simultaneous-strum detection: shapes with several strings are played
  one string at a time. Hearing a full strum at once needs chroma or
  multi-f0 DSP. Backlog.
- Backend/leaderboard: local storage only. Keys are versioned for a
  clean migration.
- Tauri wrapper: the app is static files; wrapping is packaging work,
  not architecture work.
- Backing tracks and metronome audio, and any PITCHED target-preview in
  real-play mode: pitched speaker audio feeds back into the microphone
  and causes false hits (a repeated shape would hear its own preview and
  auto-complete). Pitched audio IS allowed in real play when it cannot
  be mistaken for the next target: on shape completion the app plucks
  the just-completed notes as a short reward (main.js onAdvance), and the
  mic is then muted for ~500 ms via AudioInput.muteUntil so the speaker
  echo cannot answer the following shape. Reward plucks use a fast decay
  (decayTauS, src/js/sound.js) so their echo dies before un-mute.
  Percussion (a tick per string hit, a smash per shape) still plays on
  top; MPM returns null on noise, so it can never false-trigger a note.
  Simulate mode plucks each note through Karplus-Strong synthesis; safe
  because the mic is off.
