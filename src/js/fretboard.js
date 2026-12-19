// Fretboard UI: renders a horizontal 6-string neck as SVG and owns all
// highlight states. Strings are drawn high e on top, like a tab staff you
// look down at.
//
// Viewports: the default view shows frets 0-17. When a target note lands
// at fret ZOOM_THRESHOLD or higher, the board rebuilds as a magnified
// window (ZOOM_LO..17) so high-position notes stay big and readable.
// The window snaps back when the phrase returns below the threshold.

import { fretFraction, fingerForFret } from './notes.js';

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
    this.dotEl = null;
    this.cueEl = null;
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

  // Show the target note; switches viewport if the fret is high.
  showTarget(string, fret, noteName) {
    const wantZoom = fret >= ZOOM_THRESHOLD;
    if (wantZoom !== this.zoomed) {
      this.zoomed = wantZoom;
      this._build();
    }
    this.clearTarget();
    const { x, y } = this._stringFretXY(string, fret);

    this.dotEl = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    this.dotEl.setAttribute('cx', x); this.dotEl.setAttribute('cy', y);
    this.dotEl.setAttribute('r', 16);
    this.dotEl.setAttribute('class', 'target-dot');
    this.dotEl.setAttribute('fill', DOT_COLORS.idle);
    this.svg.appendChild(this.dotEl);

    this.cueEl = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    this.cueEl.setAttribute('x', x); this.cueEl.setAttribute('y', y - 28);
    this.cueEl.setAttribute('text-anchor', 'middle');
    this.cueEl.setAttribute('fill', '#fbbf24');
    this.cueEl.setAttribute('font-size', '15');
    this.cueEl.setAttribute('font-weight', 'bold');
    const finger = fingerForFret(fret);
    this.cueEl.textContent = fret === 0 ? `${noteName} (open)` : `${noteName}  finger ${finger}`;
    this.svg.appendChild(this.cueEl);
  }

  setDotState(state) {
    if (this.dotEl) this.dotEl.setAttribute('fill', DOT_COLORS[state] || DOT_COLORS.idle);
  }

  flashHit() {
    this.setDotState('hit');
    if (this.dotEl) {
      this.dotEl.classList.add('pop');
      setTimeout(() => this.dotEl?.classList.remove('pop'), 250);
    }
  }

  clearTarget() {
    this.dotEl?.remove(); this.dotEl = null;
    this.cueEl?.remove(); this.cueEl = null;
  }

  // Tab strip: show the next few notes as "string:fret" chips.
  renderTab(song, index) {
    this.tabEl.innerHTML = '';
    const upcoming = song.notes.slice(index, index + 6);
    upcoming.forEach((n, i) => {
      const chip = document.createElement('span');
      chip.className = 'tab-chip' + (i === 0 ? ' current' : '');
      chip.textContent = `${n.string}:${n.fret} ${n.note}`;
      this.tabEl.appendChild(chip);
    });
  }
}
