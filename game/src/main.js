// Toppleworks — wiring: toolbar, pointer (drag / throw / erase / detonate),
// the frame loop, gravity modes, and the deterministic ?shot= scenes used
// for the entry screenshots.

import { Game, W, H, GROUND_Y } from './game.js';
import { Body, DistanceJoint } from './engine.js';

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || 1);
const shot = params.get('shot');

const canvas = document.getElementById('cv');
const ctx = canvas.getContext('2d');
const countEl = document.getElementById('count');
const hintEl = document.getElementById('hint');

let game = new Game(seed);
let tool = 'drag';
let paused = false;
let dragBody = null, dragJoint = null, dragTarget = null;
let lastPos = null, throwVel = { x: 0, y: 0 };
let pointerDown = false;

const mouseBody = new Body({ shape: 'circle', x: 0, y: 0, r: 4, isStatic: true, material: 'steel' });

function reset() {
  game = new Game(seed);
  game.buildPlayground();
  clearDrag();
}
function clearDrag() {
  if (dragJoint) game.world.removeJoint(dragJoint);
  dragBody = null; dragJoint = null; dragTarget = null;
}
function pos(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height };
}

// ---- toolbar ----
document.querySelectorAll('[data-tool]').forEach(btn => {
  btn.addEventListener('click', () => {
    tool = btn.dataset.tool;
    document.querySelectorAll('[data-tool]').forEach(b => b.classList.toggle('active', b === btn));
    hintEl.textContent = btn.dataset.hint || '';
  });
});
document.querySelectorAll('[data-gravity]').forEach(btn => {
  btn.addEventListener('click', () => {
    const g = { earth: 980, moon: 165, zero: 0 }[btn.dataset.gravity];
    game.world.gravity = g;
    for (const b of game.world.bodies) b.wake();
    document.querySelectorAll('[data-gravity]').forEach(b => b.classList.toggle('active', b === btn));
  });
});
document.getElementById('pauseBtn').addEventListener('click', (e) => { paused = !paused; e.target.textContent = paused ? '▶ Resume' : '⏸ Pause'; });
document.getElementById('resetBtn').addEventListener('click', reset);
document.getElementById('boomBtn').addEventListener('click', () => {
  const bomb = game.world.bodies.find(b => b.bomb);
  if (bomb) detonate(bomb);
});
function detonate(bomb) {
  game.explodeAt(bomb.x, bomb.y);
  game.world.remove(bomb);
}

// ---- pointer ----
canvas.addEventListener('pointerdown', (e) => {
  const p = pos(e); pointerDown = true; lastPos = p; throwVel = { x: 0, y: 0 };
  canvas.setPointerCapture(e.pointerId);
  if (tool === 'drag') {
    const b = game.world.bodyAt(p.x, p.y);
    if (b) {
      if (b.bomb) { detonate(b); return; }
      dragBody = b; b.wake();
      const l = b.worldToLocal(p.x, p.y);
      mouseBody.x = p.x; mouseBody.y = p.y;
      dragJoint = game.world.addJoint(new DistanceJoint(mouseBody, b, 0, 0, l.x, l.y, 0, 0.28));
      dragTarget = p;
    }
  } else if (tool === 'erase') {
    const b = game.world.bodyAt(p.x, p.y);
    if (b) { game.burst(b.x, b.y, '#c98d4e'); game.world.remove(b); }
  } else if (tool === 'bomb') {
    const b = game.world.bodyAt(p.x, p.y);
    if (b && b.bomb) detonate(b); else game.bomb(p.x, p.y);
  } else {
    const spawn = { crate: () => game.crate(p.x, p.y), plank: () => game.plank(p.x, p.y), beam: () => game.beam(p.x, p.y), ball: () => game.ball(p.x, p.y), car: () => game.car(p.x, p.y - 20) }[tool];
    if (spawn) spawn();
  }
});
canvas.addEventListener('pointermove', (e) => {
  const p = pos(e);
  if (lastPos) throwVel = { x: (p.x - lastPos.x) * 14, y: (p.y - lastPos.y) * 14 };
  lastPos = p;
  if (dragBody && dragTarget) {
    // The grab point on the body stays fixed; only the mouse anchor moves,
    // so the spring joint pulls the grabbed point toward the pointer.
    dragTarget = p; mouseBody.x = p.x; mouseBody.y = p.y;
  }
  if (pointerDown && tool === 'erase') {
    const b = game.world.bodyAt(p.x, p.y);
    if (b) { game.burst(b.x, b.y, '#c98d4e'); game.world.remove(b); }
  }
});
function endDrag() {
  if (dragBody) { // throw with the flick velocity, capped so throws stay fun
    dragBody.vx = Math.max(-700, Math.min(700, throwVel.x));
    dragBody.vy = Math.max(-700, Math.min(700, throwVel.y));
  }
  pointerDown = false; clearDrag();
}
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);

// ---- deterministic screenshot scenes ----
function steps(n) { for (let i = 0; i < n; i++) game.step(1 / 60); }
function setupShot(name) {
  game = new Game(seed);
  if (name === 'cover') {
    game.buildPlayground();
    steps(95);
  } else if (name === 'collapse') {
    const crane = game.crane(120, 92);
    game.tower(918, GROUND_Y);
    game.pyramid(1128, GROUND_Y);
    game.flagpole(1246, GROUND_Y);
    steps(80); // let the tower settle, chain hanging still
    // The wrecking ball breaks free of its chain and flies at the tower:
    // unhook it, place it left of the tower at mid height with a strong
    // rightward velocity, then freeze just before impact.
    for (const j of [...game.world.joints]) if (j.a === crane.ball || j.b === crane.ball) game.world.removeJoint(j);
    crane.ball.x = 590; crane.ball.y = 420; crane.ball.vx = 460; crane.ball.vy = -40; crane.ball.wake();
    steps(26);
  } else if (name === 'vehicle') {
    game.ramp(430, 648);
    game.pyramid(1128, GROUND_Y);
    game.flagpole(1246, GROUND_Y);
    // Spawn the car already airborne past the ramp tip, every part given
    // the same velocity and zero spin — launching it off the slope used
    // to tumble it upside down before the freeze frame.
    const before = game.world.bodies.length;
    game.car(560, 468);
    for (const b of game.world.bodies.slice(before)) { b.vx = 380; b.vy = -120; b.va = 0; b.wake(); }
    steps(9); // freeze early, before joint drift can pitch the car over
  } else if (name === 'result') {
    game.tower(918, GROUND_Y);
    game.pyramid(1128, GROUND_Y);
    game.flagpole(1246, GROUND_Y);
    const doms = game.dominoes(300, GROUND_Y, 9);
    steps(80);
    doms[0].vx = 150; doms[0].va = 2.2; doms[0].wake();
    steps(240);
  }
  game.render(ctx);
  countEl.textContent = String(game.count());
  window.__shotReady = true;
}

if (shot) {
  setupShot(shot);
} else {
  game.buildPlayground();
  let last = performance.now(), acc = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    let elapsed = Math.min(0.1, (now - last) / 1000); last = now;
    if (!paused) {
      acc += elapsed;
      while (acc >= 1 / 60) { game.step(1 / 60); acc -= 1 / 60; }
    }
    game.render(ctx);
    countEl.textContent = String(game.count());
  }
  requestAnimationFrame(frame);
}
