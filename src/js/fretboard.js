// Fretboard UI: renders a horizontal 6-string neck as SVG and owns all
// highlight states. Strings are drawn high e on top, like a tab staff you
// look down at.
//
// One board per song, fitted once at load (owner ruling 2026-12-19): the
// board spans fret 0 to the song's highest fret (minimum 12) and never
// changes mid-song. A song that climbs shows the whole long board the
// whole time; a song that stays home shows the compact one.

import { fretFraction } from './notes.js';

const MAX_FRETS = 17;
const MIN_FRETS = 12;
const INLAY_FRETS = [3, 5, 7, 9, 15];
const OPEN_LABELS = ['e', 'B', 'G', 'D', 'A', 'E']; // top to bottom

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
    this.frets = MAX_FRETS;
    this._build();
  }

  // Fit the board to a song: spans 0..its highest fret (min 12).
  setRange(maxFret) {
    const frets = Math.min(MAX_FRETS, Math.max(MIN_FRETS, maxFret));
    if (frets !== this.frets) {
      this.frets = frets;
      this._build();
    }
  }

  _build() {
    // Clear any previous board (viewport switches rebuild in place).
    while (this.svg.firstChild) this.svg.removeChild(this.svg.firstChild);

    const W = 1200, H = 300;
    const nutX = 40, boardRight = W - 20, topY = 50, botY = H - 50;
    this.svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

    // Absolute fret geometry: position of each fret wire measured from
    // the nut in fretFraction units, mapped across the fitted span 0..frets.
    const absHi = fretFraction(this.frets);
    const xOf = (abs) => nutX + (abs / absHi) * (boardRight - nutX);
    this._xOf = xOf;
    this.geom = { nutX, boardRight, topY, botY };

    const g = (tag, attrs) => {
      const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
      this.svg.appendChild(el);
      return el;
    };

    // Board background and nut
    g('rect', { x: nutX, y: topY - 22, width: boardRight - nutX, height: botY - topY + 44, rx: 8, fill: '#3a2a1a' });
    g('rect', { x: nutX, y: topY - 22, width: 6, height: botY - topY + 44, fill: '#d8cfc0' });

    // Fret wires
    for (let f = 1; f <= this.frets; f++) {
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
      if (f > this.frets) continue;
      const x = xOf((fretFraction(f) + fretFraction(f - 1)) / 2);
      const y = (topY + botY) / 2;
      g('circle', { cx: x, cy: y, r: 7, fill: '#e8e0d0', opacity: 0.6 });
    }
    // 12th fret double dot
    if (this.frets >= 12) {
      const x12 = xOf((fretFraction(12) + fretFraction(11)) / 2);
      g('circle', { cx: x12, cy: topY + (botY - topY) * 0.3, r: 7, fill: '#e8e0d0', opacity: 0.6 });
      g('circle', { cx: x12, cy: topY + (botY - topY) * 0.7, r: 7, fill: '#e8e0d0', opacity: 0.6 });
    }
  }

  _stringFretXY(string, fret) {
    const { nutX, topY, botY } = this.geom;
    const abs = fret === 0 ? 0 : (fretFraction(fret) + fretFraction(fret - 1)) / 2;
    const x = fret === 0 ? nutX - 10 : this._xOf(abs);
    const y = topY + ((string - 1) / 5) * (botY - topY);
    return { x, y };
  }

  // Show the target shape: one dot per position, the fret number printed
  // inside the dot. No note names. Each dot carries a data-string attr so
  // the game can flip individual dots green as their string is heard.
  showTarget(positions) {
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

  // Flip the dot on `string` green with a small pop (per-string feedback).
  markStringHit(string) {
    for (const el of this.dotEls || []) {
      if (el.dataset.string === String(string) && el.tagName === 'circle') {
        el.setAttribute('fill', DOT_COLORS.hit);
        el.dataset.hit = '1';
        el.classList.add('pop');
        setTimeout(() => el.classList?.remove('pop'), 250);
      }
    }
  }

  // The smash moment: every dot swells and explodes, then is cleared.
  explodeDots() {
    for (const el of this.dotEls || []) {
      if (el.tagName === 'circle') {
        el.setAttribute('fill', DOT_COLORS.hit);
        el.classList.add('explode');
      } else {
        el.setAttribute('opacity', '0'); // fret numbers fade with the blast
      }
    }
    const els = this.dotEls;
    setTimeout(() => { for (const el of els) el.remove(); }, 480);
    this.dotEls = [];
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

  // Upcoming strip: the next few shapes as tiny fretboard pictures, left
  // to right, so a beginner can glance ahead without reading tab notation.
  renderTab(song, index) {
    this.tabEl.innerHTML = '';
    const maxFret = Math.max(1, this.frets);
    const upcoming = song.steps.slice(index, index + 6);
    upcoming.forEach((s, i) => {
      const chip = document.createElement('span');
      chip.className = 'tab-chip' + (i === 0 ? ' current' : '');
      chip.title = i === 0 ? 'play this now' : 'up next';
      chip.appendChild(this._shapeIcon(s.positions, maxFret));
      this.tabEl.appendChild(chip);
    });
  }

  // A mini 6-string diagram with dots where the fingers go. Same string
  // order as the big board (high e on top), fret number optional inside.
  _shapeIcon(positions, maxFret) {
    const W = 72, H = 44, pad = 7;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.setAttribute('width', W);
    svg.setAttribute('height', H);
    svg.classList.add('shape-icon');

    for (let s = 1; s <= 6; s++) {
      const y = pad + ((s - 1) / 5) * (H - 2 * pad);
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      line.setAttribute('x1', pad); line.setAttribute('x2', W - pad);
      line.setAttribute('y1', y); line.setAttribute('y2', y);
      line.setAttribute('stroke', '#4b5563');
      line.setAttribute('stroke-width', s === 1 ? 1.4 : 1);
      svg.appendChild(line);
    }
    for (const p of positions) {
      const y = pad + ((p.string - 1) / 5) * (H - 2 * pad);
      const x = p.fret === 0 ? pad - 2 : pad + (p.fret / maxFret) * (W - 2 * pad);
      const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      dot.setAttribute('cx', x); dot.setAttribute('cy', y);
      dot.setAttribute('r', 4.5);
      dot.setAttribute('fill', DOT_COLORS.hit);
      svg.appendChild(dot);
    }
    return svg;
  }
}
