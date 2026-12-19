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

## Note acceptance

- Tolerance: ±30 cents from the target frequency (string/fret geometry
  from standard tuning, `src/js/notes.js`).
- Hit requires the same target held; moving to a new wrong note resets
  the hold. Wrong notes flash the dot red, throttled to 400 ms.

## Game modes

- **Wait Mode:** no clock. The engine advances only on a confirmed hit.
  There are no misses. This is the differentiator; do not add
  auto-advance.
- **Tempo Mode:** beats scheduled from `songStart` at
  `bpm * tempo/100`. A note's hit window is ±half a beat around its
  scheduled beat; timing error feeds the score multiplier (±40 ms = 1.5x,
  ±100 ms = 1.2x). A 50 ms watchdog (`game.tick`) registers a miss when
  the window closes.

## Scoring

`points = 100 * streakMult * tempoMult * timingMult`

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

Viewport zoom: the default view covers frets 0-17. When a target note
sits at fret 10 or higher, the board rebuilds as a magnified window
(frets 7-17, roughly 1.7x wider frets) and snaps back when the phrase
returns below the threshold. Songs are free to use the whole neck; the
UI is not.

## Simulate mode

`simulate.js` feeds the exact target frequency into `game.handlePitch`
twice, 130 ms apart, satisfying the stability hold. In Tempo Mode it
plays on the scheduled beat. This is the hardware-optional demo path:
the same engine, the same scoring, no microphone.

## Song format (v1)

```js
{ id: string, title: string, bpm: number (>0),
  notes: [ { beat: number (ascending), string: 1-6, fret: 0-17, note: 'A4' } ] }
```

`note` must match what the neck geometry produces for
`(string, fret)`; the test suite enforces this so transposed or
mis-fingered content cannot ship.

## Deliberate MVP omissions

- Polyphonic/chord detection: needs a different DSP approach (multi-pitch
  or chroma features). Post-MVP.
- Backend/leaderboard: local storage only. Keys are versioned for a
  clean migration.
- Tauri wrapper: the app is static files; wrapping is packaging work,
  not architecture work.
- Backing tracks and metronome audio: keep the MVP silent-by-design so
  the detector only ever hears the player.
