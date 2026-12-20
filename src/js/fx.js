// Juice: the Guitar-Hero feedback layer. Every completed shape pops sparks
// off its dots, flashes the stage, and feeds the streak heat. Combo
// milestones shout a banner; finishing a song gets the big moment.
// Pure DOM/CSS, no canvas, no dependencies. All elements live in
// index.html's #fx-layer / #flash-overlay / banners.

const SPARK_COLORS = ['#22c55e', '#3b82f6', '#fbbf24', '#a78bfa', '#f472b6'];

export function burstAt(x, y, count = 12, spread = 90) {
  const layer = document.getElementById('fx-layer');
  if (!layer) return;
  for (let i = 0; i < count; i++) {
    const s = document.createElement('div');
    s.className = 'spark';
    const angle = (Math.PI * 2 * i) / count + Math.random() * 0.6;
    const dist = spread * 0.7 + Math.random() * spread;
    s.style.left = `${x}px`;
    s.style.top = `${y}px`;
    s.style.background = SPARK_COLORS[i % SPARK_COLORS.length];
    s.style.setProperty('--dx', `${Math.cos(angle) * dist}px`);
    s.style.setProperty('--dy', `${Math.sin(angle) * dist}px`);
    layer.appendChild(s);
    setTimeout(() => s.remove(), 750);
  }
}

export function burstAtPoints(points, count = 12, spread = 90) {
  for (const { x, y } of points) burstAt(x, y, count, spread);
}

export function stageFlash() {
  const el = document.getElementById('flash-overlay');
  if (!el) return;
  el.classList.remove('go');
  void el.offsetWidth; // restart the animation
  el.classList.add('go');
}

// Streak heat tiers: body class + scoreboard emphasis by combo length.
export function setStreakHeat(streak) {
  const body = document.body;
  body.classList.remove('heat-1', 'heat-2', 'heat-3');
  const tier = streak >= 20 ? 3 : streak >= 10 ? 2 : streak >= 5 ? 1 : 0;
  if (tier > 0) body.classList.add(`heat-${tier}`);

  const streakStat = document.querySelector('.stat:nth-child(2)');
  if (streakStat) {
    streakStat.classList.toggle('streak-hot', streak >= 10 && streak < 20);
    streakStat.classList.toggle('streak-fire', streak >= 20);
  }
  return tier;
}

const COMBO_LINES = { 5: 'WARMING UP', 10: 'ON A ROLL', 20: 'ON FIRE', 40: 'UNSTOPPABLE' };

export function comboBanner(streak) {
  const line = COMBO_LINES[streak];
  if (!line) return;
  const el = document.getElementById('combo-banner');
  if (!el) return;
  el.textContent = line;
  el.classList.remove('show');
  void el.offsetWidth;
  el.classList.add('show');
}

export function completeBanner(stars) {
  const el = document.getElementById('complete-banner');
  if (!el) return;
  el.textContent = stars >= 3 ? 'PERFECT!' : 'SONG COMPLETE';
  el.classList.remove('show');
  void el.offsetWidth;
  el.classList.add('show');
  // Celebration volley: a few staggered bursts across the stage.
  for (let i = 0; i < 6; i++) {
    setTimeout(() => {
      burstAt(
        window.innerWidth * (0.15 + 0.7 * Math.random()),
        window.innerHeight * (0.25 + 0.4 * Math.random()),
        16,
      );
    }, i * 180);
  }
}
