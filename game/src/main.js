// Toppleworks — wiring: toolbar, pointer (drag / throw / erase / detonate),
// the frame loop (with slow-mo), gravity modes, score HUD sync, keyboard
// shortcuts, and the deterministic ?shot= scenes used for the screenshots.

import { Game, W, H, GROUND_Y, STAR_TARGETS, MAX_BODIES } from './game.js';

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || 1);
const shot = params.get('shot');

const canvas = document.getElementById('cv');
const ctx = canvas.getContext('2d');
const countEl = document.getElementById('count');
const hintEl = document.getElementById('hint');
const scoreEl = document.getElementById('score');
const starsEl = document.getElementById('stars');
const pauseBtn = document.getElementById('pauseBtn');
const slowBtn = document.getElementById('slowBtn');

const SLOWMO = 0.35;
let game = new Game(seed);
let tool = 'drag';
let paused = false, slowmo = false;
let lastPos = null, lastMoveT = 0, throwVel = { x: 0, y: 0 };
let pointerDown = false;
let hintTimer = 0, currentHint = hintEl.textContent;

function syncFlags() { game.paused = paused; game.slowmo = slowmo; }
function reset() {
  game.drag = null;
  game = new Game(seed);
  game.buildPlayground();
  const g = document.querySelector('[data-gravity].active');
  if (g) game.world.gravity = { earth: 980, moon: 165, zero: 0 }[g.dataset.gravity];
  syncFlags();
}
function pos(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height };
}
function flashHint(text) {
  hintEl.textContent = text; hintTimer = 2.6;
  hintEl.parentElement.classList.add('warn');
}

// ---- toolbar ----
const SPAWN_TOOLS = new Set(['crate', 'plank', 'beam', 'ball', 'car', 'bomb', 'tnt', 'wrecker']);
function selectTool(btn) {
  tool = btn.dataset.tool;
  document.querySelectorAll('[data-tool]').forEach(b => b.classList.toggle('active', b === btn));
  currentHint = btn.dataset.hint || '';
  hintEl.textContent = currentHint; hintTimer = 0; hintEl.parentElement.classList.remove('warn');
  canvas.style.cursor = tool === 'drag' ? 'grab' : 'crosshair';
}
document.querySelectorAll('[data-tool]').forEach(btn => btn.addEventListener('click', () => selectTool(btn)));
document.querySelectorAll('[data-gravity]').forEach(btn => {
  btn.addEventListener('click', () => {
    const g = { earth: 980, moon: 165, zero: 0 }[btn.dataset.gravity];
    game.world.gravity = g;
    for (const b of game.world.bodies) b.wake();
    document.querySelectorAll('[data-gravity]').forEach(b => b.classList.toggle('active', b === btn));
  });
});
function togglePause() {
  paused = !paused;
  pauseBtn.textContent = paused ? '▶ Resume' : '⏸ Pause';
  pauseBtn.classList.toggle('active', paused);
  syncFlags();
}
function toggleSlow() {
  slowmo = !slowmo;
  slowBtn.classList.toggle('active', slowmo);
  syncFlags();
}
function detonateAll() {
  game.dismissIntro();
  if (!game.detonateAll()) flashHint('Nothing to detonate — place a 💣 Bomb or 🧨 TNT first!');
}
pauseBtn.addEventListener('click', togglePause);
slowBtn.addEventListener('click', toggleSlow);
document.getElementById('resetBtn').addEventListener('click', reset);
document.getElementById('boomBtn').addEventListener('click', detonateAll);

// ---- keyboard shortcuts ----
document.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement || e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if (k === ' ') { e.preventDefault(); togglePause(); }
  else if (k === 's') toggleSlow();
  else if (k === 'r') reset();
  else if (k === 'd') detonateAll();
  else if (/^[0-9]$/.test(k)) {
    const btns = [...document.querySelectorAll('[data-tool]')];
    const b = btns[k === '0' ? 9 : Number(k) - 1];
    if (b) selectTool(b);
  }
});

// ---- pointer ----
function eraseAt(p) {
  const b = game.world.bodyAt(p.x, p.y);
  if (!b) return;
  if (game.drag && game.drag.body === b) game.drag = null;
  game.dust(b.x, b.y, 8, '#ffffff', 1);
  game.spawnFx(b.x, b.y);
  game.world.remove(b);
}
function spawn(p) {
  if (game.count() >= MAX_BODIES) { flashHint(`That's a lot of stuff! Erase something first (limit ${MAX_BODIES} objects).`); return; }
  const y = Math.min(p.y, GROUND_Y - 30);
  const make = {
    crate: () => game.crate(p.x, y), plank: () => game.plank(p.x, y), beam: () => game.beam(p.x, y),
    ball: () => game.ball(p.x, y), car: () => game.car(p.x, Math.min(p.y - 20, GROUND_Y - 50)),
    bomb: () => game.bomb(p.x, y), tnt: () => game.tnt(p.x, y), wrecker: () => game.wrecker(p.x, Math.min(p.y, GROUND_Y - 34)),
  }[tool];
  if (make) { make(); game.spawnFx(p.x, y); }
}
canvas.addEventListener('pointerdown', (e) => {
  const p = pos(e); pointerDown = true; lastPos = p; lastMoveT = e.timeStamp; throwVel = { x: 0, y: 0 };
  canvas.setPointerCapture(e.pointerId);
  game.dismissIntro();
  if (tool === 'drag') {
    const b = game.world.bodyAt(p.x, p.y);
    if (b) {
      if (b.explosive) { game.detonate(b); return; }
      game.startDrag(b, p.x, p.y);
      canvas.style.cursor = 'grabbing';
    }
  } else if (tool === 'erase') {
    eraseAt(p);
  } else if (tool === 'bomb' || tool === 'tnt') {
    const b = game.world.bodyAt(p.x, p.y);
    if (b && b.explosive) game.detonate(b); else spawn(p);
  } else if (SPAWN_TOOLS.has(tool)) {
    spawn(p);
  }
});
canvas.addEventListener('pointermove', (e) => {
  const p = pos(e);
  if (lastPos) {
    // Time-based flick velocity, smoothed, so throws feel the same at any
    // pointer event rate.
    const dt = Math.max(8, e.timeStamp - lastMoveT) / 1000;
    const ivx = (p.x - lastPos.x) / dt, ivy = (p.y - lastPos.y) / dt;
    throwVel = { x: throwVel.x * 0.35 + ivx * 0.65, y: throwVel.y * 0.35 + ivy * 0.65 };
  }
  lastPos = p; lastMoveT = e.timeStamp;
  game.moveDrag(p.x, p.y);
  game.hover = tool === 'drag' && !game.drag ? game.world.bodyAt(p.x, p.y) : null;
  game.ghost = SPAWN_TOOLS.has(tool) || tool === 'erase' ? { tool, x: p.x, y: p.y } : null;
  if (pointerDown && tool === 'erase') eraseAt(p);
});
canvas.addEventListener('pointerleave', () => { game.ghost = null; game.hover = null; });
function endDrag(e) {
  if (game.drag) {
    // Throw with the flick velocity (capped so throws stay fun); a pointer
    // held still before release just drops the object.
    const still = e && e.timeStamp - lastMoveT > 90;
    let vx = still ? 0 : throwVel.x, vy = still ? 0 : throwVel.y;
    const sp = Math.hypot(vx, vy), cap = 900;
    if (sp > cap) { vx *= cap / sp; vy *= cap / sp; }
    game.endDrag(vx, vy);
  }
  pointerDown = false; lastPos = null;
  canvas.style.cursor = tool === 'drag' ? 'grab' : 'crosshair';
}
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);

// ---- top bar HUD sync (only touch the DOM when something changed) ----
let shownScore = -1, shownStars = -1, shownCount = -1;
function updateHud() {
  const s = game.score, st = game.stars, c = game.count();
  if (s !== shownScore) { scoreEl.textContent = s.toLocaleString('en-US'); shownScore = s; scoreEl.parentElement.classList.remove('bump'); void scoreEl.offsetWidth; scoreEl.parentElement.classList.add('bump'); }
  if (st !== shownStars) { starsEl.textContent = '★'.repeat(st) + '☆'.repeat(STAR_TARGETS.length - st); shownStars = st; }
  if (c !== shownCount) { countEl.textContent = String(c); shownCount = c; }
}

// ---- deterministic screenshot scenes ----
function steps(n) { for (let i = 0; i < n; i++) game.step(1 / 60); }
function setupShot(name) {
  game = new Game(seed);
  if (name === 'cover') {
    // The opening view: full playground, mission card and the bobbing goal
    // marker over the golden ball.
    game.buildPlayground();
    game.showIntro();
    steps(95);
  } else if (name === 'collapse') {
    // Mid-demolition: the TNT beside the tower goes off, chain-detonates the
    // second crate, and the frame freezes inside the double blast.
    game.buildPlayground();
    steps(80);
    game.detonate(game.findExplosives().sort((a, b) => a.x - b.x)[0]);
    steps(21);
  } else if (name === 'vehicle') {
    // The car mid-jump off the ramp, sailing over the domino run.
    game.buildPlayground({ car: false });
    steps(60);
    const before = game.world.bodies.length;
    game.car(600, 520);
    // Pitch the whole car rigidly nose-up a touch (joint lengths are
    // unchanged by a rigid rotation), give every part the same velocity.
    const th = -0.12, c = Math.cos(th), s = Math.sin(th);
    for (const b of game.world.bodies.slice(before)) {
      const dx = b.x - 600, dy = b.y - 520;
      b.x = 600 + dx * c - dy * s; b.y = 520 + dx * s + dy * c; b.angle += th;
      b.vx = 400; b.vy = -170; b.va = 0; b.wake();
    }
    game.dust(game.rampGeom.tip.x, game.rampGeom.tip.y, 10, '#e2cfa8', 1.4);
    steps(10);
  } else if (name === 'result') {
    // Aftermath: tower down, golden ball on the grass, celebration banner.
    game.buildPlayground();
    steps(80);
    game.detonate(game.findExplosives().sort((a, b) => a.x - b.x)[0]);
    let n = 0;
    while (!game.goldDone && n < 600) { game.step(1 / 60); n++; }
    steps(48);
  }
  syncFlags();
  game.shownScore = game.score; // freeze-frame shows the settled counter
  game.render(ctx);
  updateHud();
  window.__shotReady = true;
}

if (shot) {
  setupShot(shot);
} else {
  game.buildPlayground();
  game.showIntro();
  let last = performance.now(), acc = 0, fpsT = 0, fpsN = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const elapsed = Math.min(0.1, (now - last) / 1000); last = now;
    game.tickUI(elapsed);
    if (!paused) {
      acc += elapsed * (slowmo ? SLOWMO : 1);
      let n = 0;
      while (acc >= 1 / 60 && n < 4) { game.step(1 / 60); acc -= 1 / 60; n++; }
      if (n === 4) acc = 0; // never spiral: drop time rather than freeze
    }
    game.render(ctx);
    updateHud();
    if (hintTimer > 0) { hintTimer -= elapsed; if (hintTimer <= 0) { hintEl.textContent = currentHint; hintEl.parentElement.classList.remove('warn'); } }
    fpsT += elapsed; fpsN++;
    if (fpsT >= 1) { window.__fps = Math.round(fpsN / fpsT); fpsT = 0; fpsN = 0; }
  }
  requestAnimationFrame(frame);
}
