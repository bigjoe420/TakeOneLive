# TakeOne Live

Learn guitar by playing, not reading. TakeOne Live shows the next note
directly on a horizontal 6-string fretboard, and unlike scrolling note-
highway apps, it waits for you: the instant your real guitar plays the
right pitch, the note flashes green and the next one lights up.

Built for beginners: no sheet music, no falling blocks, no metronome
anxiety. You pluck one note at a time, and the app only moves when you
get it right.

## Quickstart (under 2 minutes, no install)

1. Download or clone this repo.
2. Double-click `index.html` (Chrome, Edge, or Firefox).
3. Pick a song, press **Start**, allow the microphone, and play the note
   that lights up.

That is the whole setup: no toolchain, no server, no account. If your
browser blocks the microphone on a double-clicked file, serve the folder
instead with `python -m http.server 8080` and open
`http://localhost:8080`.

No guitar handy? Check **Simulate** before pressing Start and the app
plays the correct notes itself with a built-in synth, so you can see
and hear the full game loop, scoring, and unlocks end to end.

## How it works

- **Shapes, not sheet music:** every target is one or more dots on the
  fretboard with the fret number inside the dot. You do not need to know
  what the note is called. Fret what you see, pick each string, and each
  dot flashes green as the app hears it. When every dot is green, the
  next shape appears.
- **Wait Mode (default):** the app pauses on each shape until every dot
  has been heard in tune (within 30 cents, held 100 ms). It never moves
  on without you.
- **Tempo Mode:** once the shapes are in your hands, switch modes and use
  the speed slider (40%, 60%, 80%, 100%). A beat scheduler scores timing
  precision, and missed beats count as misses.
- **Scoring:** points per shape (double-stops pay double), streak
  multipliers, tempo multipliers, and timing bonuses. Finish a song to
  unlock the next speed tier; accuracy earns up to three stars (95%+ for
  gold). Best scores and unlocks live in your browser's local storage.
- **Smart fretboard:** one static board per song, fitted at load. A song
  that stays in open position gets the compact 0-12 board; a song that
  climbs shows the full board out to its highest fret (up to 17) the
  whole time. No zooming, no jumping, the whole neck is always visible.
- **The thrill:** every string you hit pops its dot green, and every
  completed shape detonates: the dots swell huge, explode into a burst
  of sparks, and flash the stage before the next shape arrives. Your
  combo warms the whole screen (streak counter turns orange, then red),
  milestones shout banners, and a finished song gets the full
  celebration.

## Song library and progression

The library climbs a difficulty ladder, and the song order is the
progression:

| Level | Skill | Songs |
|-------|-------|-------|
| 1 | Single picked notes | Hot Cross Buns, Mary Had a Little Lamb, Ode to Joy, A Minor Pentatonic Drill |
| 2 | Double-stops and power chords | Jingle Bell Rock Riff, Smoke on the Water |
| 3 | Full chords | (next) |
| 4 | Chord progressions | (next) |

Every song is checked by the test suite so the written shapes match real
neck geometry, and every level is play-tested before it counts as
shipped. Songs are data: adding one is an entry in `src/js/songs.js`.
- **Input:** a device dropdown lists every microphone and USB audio
  interface the browser can see, plus a noise-gate slider to reject
  room hum and fret buzz.

## Pitch detection

The detector is a hand-rolled McLeod Pitch Method implementation
(normalized square difference function, clarity-thresholded peak picking,
parabolic interpolation) running on 2048-sample frames from a Web Audio
`AnalyserNode`. It runs entirely in your browser; no audio ever leaves
the machine. Known-answer tests (synthetic signals at exact frequencies)
live in `tests/` and run with:

```
node tests/core.test.mjs
```

## Song format

Songs are plain data in `src/js/songs.js`:

```js
{ id, title, bpm, notes: [ { beat, string, fret, note } ] }
```

`string` is 1 (high e) through 6 (low E). `beat` is quarter notes from
the start. Two songs ship: a Jingle Bell Rock verse melody in the key of
D, and an A minor pentatonic drill. Content validation (including a
check that every written note matches real string/fret geometry) runs
in the test suite, so a bad song fails CI instead of confusing a player.

## Browser support

Chrome, Edge, and Firefox on Windows, macOS, and Linux. A microphone or
audio interface is required for real play; Simulate mode needs nothing.

## Building from source

There is no build. The app is static HTML, CSS, and ES modules. If you
want to serve it during development:

```
python -m http.server 8080
```

## Project layout

```
index.html            the app
src/js/               audio input, MPM detector, note math, fretboard UI,
                      game engine, songs, simulator
src/css/styles.css    dark stage theme
tests/core.test.mjs   known-answer DSP and song-content tests
docs/ARCHITECTURE.md  engine contracts and design decisions
```

## Roadmap

Chord detection, a Tauri desktop wrapper, a backend leaderboard with
weekly song challenges, and a community song format guide. See
`docs/ARCHITECTURE.md` for what is deliberately out of scope in the
MVP and why.
