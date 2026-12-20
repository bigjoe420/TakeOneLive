// Fretboard UI: renders a horizontal 6-string neck as SVG and owns all
// highlight states. Strings are drawn high e on top, like a tab staff you
// look down at.
//
// Viewports: the default view shows frets 0-17. When a target note lands
// at fret ZOOM_THRESHOLD or higher, the board rebuilds as a magnified
// window (ZOOM_LO..17) so high-position notes stay big and readable.
// The window snaps back when the phrase returns below the threshold.

import { fretFraction } from './notes.js';

const FRETS = 17;
const INLAY_FRETS = [3, 5, 7, 9, 15];
const OPEN_LABELS = ['e', 'B', 'G', 'D', 'A', 'E']; // top to bottom
const ZOOM_THRESHOLD = 10; // target at fret >= this -> magnified window
const ZOOM_LO = 7;         // window shows frets ZOOM_LO..FRETS

export const DOT_COLORS = {
  idle: '#3b82f6',      // waiting for the note
  hit: '#22c55e',       // correct pitch held long enough
  wrong: '#ef4444',     // a wrong pitch was played
};

export class Fretboard {
  constructor(svg, tabEl) {
    this.svg = svg;
    this.tabEl = tabEl;
    this.dotEls = [];
    this.zoomed = false;
    this._build();
  }

  _build() {
    // Clear any previous board (viewport switches rebuild in place).
    while (this.svg.firstChild) this.svg.removeChild(this.svg.firstChild);

    const W = 1200, H = 300;
    const nutX = 40, boardRight = W - 20, topY = 50, botY = H - 50;
    this.svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

    // Absolute fret geometry: position of each fret wire measured from
    // the nut in fretFraction units, then mapped into the viewport.
    const lo = this.zoomed ? ZOOM_LO : 0;
    const absLo = fretFraction(lo);
    const absHi = fretFraction(FRETS);
    const span = absHi - absLo;
    const xOf = (abs) => nutX + ((abs - absLo) / span) * (boardRight - nutX);
    this._xOf = xOf;
    this.geom = { nutX, boardRight, topY, botY, lo };

    const g = (tag, attrs) => {
      const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
      this.svg.appendChild(el);
      return el;
    };

    // Board background, nut only exists inside the window when lo === 0
    g('rect', { x: nutX, y: topY - 22, width: boardRight - nutX, height: botY - topY + 44, rx: 8, fill: '#3a2a1a' });
    if (!this.zoomed) {
      g('rect', { x: nutX, y: topY - 22, width: 6, height: botY - topY + 44, fill: '#d8cfc0' });
    } else {
      // window edge marker + starting fret number
      g('rect', { x: nutX, y: topY - 22, width: 4, height: botY - topY + 44, fill: '#8b7355' });
      const lbl = g('text', { x: nutX + 12, y: topY - 32, fill: '#fbbf24', 'font-size': 16, 'font-weight': 'bold' });
      lbl.textContent = `${ZOOM_LO}fr +`;
    }

    // Fret wires within the window
    for (let f = lo + 1; f <= FRETS; f++) {
      const x = xOf(fretFraction(f));
      g('line', { x1: x, y1: topY - 20, x2: x, y2: botY + 20, stroke: '#c9b896', 'stroke-width': f === 12 ? 3 : 2 });
    }

    // Strings (high e at top) and labels
    for (let s = 0; s < 6; s++) {
      const y = topY + (s / 5) * (botY - topY);
      const w = 1 + (5 - s) * 0.4;
      g('line', { x1: nutX, y1: y, x2: boardRight, y2: y, stroke: '#e8dcc0', 'stroke-width': w });
      const label = g('text', { x: nutX - 14, y: y + 5, 'text-anchor': 'middle', fill: '#9ca3af', 'font-size': 16, 'font-weight': 'bold' });
      label.textContent = OPEN_LABELS[s];
    }

    // Inlay markers between frets (middle of each fret space)
    for (const f of INLAY_FRETS) {
      if (f <= lo) continue;
      const x = xOf((fretFraction(f) + fretFraction(f - 1)) / 2);
      const y = (topY + botY) / 2;
      g('circle', { cx: x, cy: y, r: 7, fill: '#e8e0d0', opacity: 0.6 });
    }
    // 12th fret double dot (skip if the window starts past it)
    if (lo < 12) {
      const x12 = xOf((fretFraction(12) + fretFraction(11)) / 2);
      g('circle', { cx: x12, cy: topY + (botY - topY) * 0.3, r: 7, fill: '#e8e0d0', opacity: 0.6 });
      g('circle', { cx: x12, cy: topY + (botY - topY) * 0.7, r: 7, fill: '#e8e0d0', opacity: 0.6 });
    }
  }

  _stringFretXY(string, fret) {
    const { nutX, topY, botY, lo } = this.geom;
    // Open notes do not exist in the zoom window; clamp them to the edge.
    const abs = fret === 0 ? fretFraction(lo) : (fretFraction(fret) + fretFraction(fret - 1)) / 2;
    const x = fret === 0 && lo === 0 ? nutX - 10 : this._xOf(abs);
    const y = topY + ((string - 1) / 5) * (botY - topY);
    return { x, y };
  }

  // Show the target shape: one dot per position, the fret number printed
  // inside the dot. No note names. Each dot carries a data-string attr so
  // the game can flip individual dots green as their string is heard.
  showTarget(positions) {
    const maxFret = Math.max(...positions.map((p) => p.fret));
    const wantZoom = maxFret >= ZOOM_THRESHOLD;
    if (wantZoom !== this.zoomed) {
      this.zoomed = wantZoom;
      this._build();
    }
    this.clearTarget();
    this.dotEls = [];

    for (const p of positions) {
      const { x, y } = this._stringFretXY(p.string, p.fret);

      const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      dot.setAttribute('cx', x); dot.setAttribute('cy', y);
      dot.setAttribute('r', 18);
      dot.setAttribute('class', 'target-dot');
      dot.setAttribute('fill', DOT_COLORS.idle);
      dot.dataset.string = p.string;
      this.svg.appendChild(dot);
      this.dotEls.push(dot);

      const num = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      num.setAttribute('x', x); num.setAttribute('y', y + 6);
      num.setAttribute('text-anchor', 'middle');
      num.setAttribute('fill', '#ffffff');
      num.setAttribute('font-size', '16');
      num.setAttribute('font-weight', 'bold');
      num.setAttribute('pointer-events', 'none');
      num.textContent = p.fret;
      this.svg.appendChild(num);
      this.dotEls.push(num);
    }
  }

  // Flip the dot on `string` to its hit state (game.onShapeUpdate).
  markStringHit(string) {
    for (const el of this.dotEls || []) {
      if (el.dataset.string === String(string)) el.setAttribute('fill', DOT_COLORS.hit);
    }
  }

  // Screen coordinates of the current shape's dots, for the FX layer.
  dotCenters(string = null) {
    const pts = [];
    for (const el of this.dotEls || []) {
      if (el.tagName !== 'circle') continue;
      if (string !== null && el.dataset.string !== String(string)) continue;
      const r = el.getBoundingClientRect();
      pts.push({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
    }
    return pts;
  }

  // All dots green + pop animation, called when the shape completes.
  flashHit() {
    for (const el of this.dotEls || []) {
      if (el.tagName === 'circle') {
        el.setAttribute('fill', DOT_COLORS.hit);
        el.classList.add('pop');
        setTimeout(() => el.classList.remove('pop'), 250);
      }
    }
  }

  // Brief wrong-note signal: flash all dots red without clearing hits.
  flashWrong() {
    for (const el of this.dotEls || []) {
      if (el.tagName === 'circle') el.setAttribute('fill', DOT_COLORS.wrong);
    }
    setTimeout(() => {
      for (const el of this.dotEls || []) {
        if (el.tagName === 'circle' && !el.dataset.hit) el.setAttribute('fill', DOT_COLORS.idle);
      }
    }, 200);
  }

  clearTarget() {
    for (const el of this.dotEls || []) el.remove();
    this.dotEls = [];
  }

  // Tab strip: show the next few shapes as "string:fret" chips.
  renderTab(song, index) {
    this.tabEl.innerHTML = '';
    const upcoming = song.steps.slice(index, index + 6);
    upcoming.forEach((s, i) => {
      const chip = document.createElement('span');
      chip.className = 'tab-chip' + (i === 0 ? ' current' : '');
      chip.textContent = s.positions.map((p) => `${p.string}:${p.fret}`).join(' + ');
      this.tabEl.appendChild(chip);
    });
  }
}
