// Toppleworks — game body: materials, builders, preset scene, scoring
// (destruction points, combos, stars, the golden-ball goal), juice
// (particles, shockwaves, screen shake, popups, banners), the mouse spring,
// and the whole Canvas rendering (layered sky, mountains, hills, grass,
// soft shadows, textured bodies, HUD).

import { World, Body, DistanceJoint, clamp } from './engine.js';

export const W = 1280, H = 800, GROUND_Y = 716;
export const STAR_TARGETS = [500, 1500, 3000];
export const MAX_BODIES = 320;
const MAX_PARTICLES = 900;
const FONT = '"Segoe UI", system-ui, -apple-system, Roboto, "Noto Sans", "DejaVu Sans", sans-serif';

export const MATERIALS = {
  wood:  { density: 0.85, friction: 0.62, restitution: 0.05, fill: '#c98d4e', edge: '#7a4c20', dark: '#a06c33', light: '#e2ab6c' },
  plank: { density: 0.7,  friction: 0.6,  restitution: 0.05, fill: '#deb078', edge: '#8f672c', dark: '#bd8f4c', light: '#f0cc98' },
  steel: { density: 2.4,  friction: 0.42, restitution: 0.12, fill: '#9fb2c1', edge: '#4f6272', dark: '#7d94a6', light: '#d6e2ea' },
  iron:  { density: 3.4,  friction: 0.4,  restitution: 0.1,  fill: '#46525e', edge: '#1b232a', dark: '#2c363f', light: '#8796a3' },
  gold:  { density: 2.0,  friction: 0.35, restitution: 0.22, fill: '#ffd94d', edge: '#b9870c', dark: '#f0b81e', light: '#fff6c4' },
  ball:  { density: 0.6,  friction: 0.5,  restitution: 0.55, fill: '#ef5d60', edge: '#a8282e', dark: '#d6454a', light: '#ffb0a8' },
  rubber:{ density: 1.1,  friction: 0.95, restitution: 0.25, fill: '#2f3840', edge: '#11161a', dark: '#232b32', light: '#56636d' },
  car:   { density: 1.0,  friction: 0.5,  restitution: 0.06, fill: '#3f8fe0', edge: '#1f5794', dark: '#2f74ba', light: '#8cc4ff' },
  bomb:  { density: 1.6,  friction: 0.45, restitution: 0.1,  fill: '#2b2f36', edge: '#0b0d10', dark: '#1c2026', light: '#6a7380' },
  stone: { density: 1.8,  friction: 0.8,  restitution: 0.04, fill: '#a8a49a', edge: '#666258', dark: '#8d897e', light: '#cfcbc0' },
  tnt:   { density: 0.9,  friction: 0.6,  restitution: 0.05, fill: '#d93a2e', edge: '#6e1a13', dark: '#a8261d', light: '#ff7a63' },
};

// Destruction points per toppled body (by label first, then material).
const SCORE_BY_LABEL = { domino: 25, car: 80 };
const SCORE_BY_MATERIAL = { wood: 50, plank: 35, steel: 60, stone: 50, ball: 20 };
const NO_SCORE = new Set(['chain', 'wrecking', 'heavy', 'wheel', 'cab', 'gold', 'bomb', 'tnt', 'crane', 'ramp', 'flagpole', 'ground']);
const DUST = { wood: '#c9a77c', plank: '#d8bf96', stone: '#b9b2a2', steel: '#c4ccd2', iron: '#9aa1a6', car: '#c9cfd6' };

// Deterministic RNG (mulberry32) so shot scenes never depend on Math.random.
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const angDiff = (a, b) => { let d = (a - b) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return Math.abs(d); };
const easeOut = t => 1 - Math.pow(1 - clamp(t, 0, 1), 3);

// ---------- cached art layers (built once per page) ----------
const PAD = 48; // land layers are wider than the canvas so screen shake never shows an edge
let ART = null;
function makeCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function starPath(ctx, x, y, r, inner = 0.46) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * inner : r;
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath();
}

function buildArt() {
  const r = rng(4242);
  const SUN = { x: 1000, y: 168 };
  // Sky: deep blue zenith to a warm, hazy horizon, with a glowing sun.
  const sky = makeCanvas(W, H), s = sky.getContext('2d');
  const g = s.createLinearGradient(0, 0, 0, GROUND_Y);
  g.addColorStop(0, '#2f7fd6'); g.addColorStop(0.32, '#6db8f2'); g.addColorStop(0.66, '#bfe6fb'); g.addColorStop(0.9, '#fde9c8'); g.addColorStop(1, '#ffd9a8');
  s.fillStyle = g; s.fillRect(0, 0, W, H);
  let glow = s.createRadialGradient(SUN.x, SUN.y, 10, SUN.x, SUN.y, 420);
  glow.addColorStop(0, 'rgba(255,248,214,0.95)'); glow.addColorStop(0.18, 'rgba(255,236,170,0.55)'); glow.addColorStop(0.5, 'rgba(255,214,140,0.16)'); glow.addColorStop(1, 'rgba(255,210,140,0)');
  s.fillStyle = glow; s.fillRect(0, 0, W, H);
  s.save(); s.translate(SUN.x, SUN.y);
  for (let i = 0; i < 16; i++) { // soft god-rays
    s.rotate(Math.PI * 2 / 16);
    s.fillStyle = i % 2 ? 'rgba(255,250,225,0.07)' : 'rgba(255,250,225,0.04)';
    s.beginPath(); s.moveTo(0, 0); s.lineTo(520, -34); s.lineTo(520, 34); s.closePath(); s.fill();
  }
  s.restore();
  const disk = s.createRadialGradient(SUN.x - 12, SUN.y - 12, 4, SUN.x, SUN.y, 50);
  disk.addColorStop(0, '#fffef6'); disk.addColorStop(0.55, '#fff0a8'); disk.addColorStop(1, '#ffcf4f');
  s.fillStyle = disk; s.beginPath(); s.arc(SUN.x, SUN.y, 50, 0, 7); s.fill();
  s.strokeStyle = 'rgba(255,255,255,0.45)'; s.lineWidth = 3; s.beginPath(); s.arc(SUN.x, SUN.y, 62, 0, 7); s.stroke();

  // Far layer: two mountain ranges with snow, haze, rolling hills with trees.
  const far = makeCanvas(W + PAD * 2, H + PAD), f = far.getContext('2d');
  f.translate(PAD, 0);
  const range = (peaks, baseY, fillTop, fillBot, snow) => {
    const pts = [[-PAD - 10, baseY]];
    for (let i = 0; i < peaks.length; i++) {
      const [px, py] = peaks[i];
      const prev = i ? peaks[i - 1] : [-PAD - 40, baseY - 40];
      const vx = (prev[0] + px) / 2, vy = Math.max(prev[1], py) + 60 + r() * 50;
      pts.push([vx - 20 + r() * 40, vy]);
      pts.push([px - 40, py + 30 + r() * 12], [px - 14, py + 8], [px, py], [px + 18, py + 12], [px + 44, py + 34 + r() * 10]);
    }
    pts.push([W + PAD + 10, baseY - 30], [W + PAD + 10, baseY + 200], [-PAD - 10, baseY + 200]);
    const gr = f.createLinearGradient(0, Math.min(...peaks.map(p => p[1])), 0, baseY + 60);
    gr.addColorStop(0, fillTop); gr.addColorStop(1, fillBot);
    f.fillStyle = gr; f.beginPath(); pts.forEach(([x, y], i) => i ? f.lineTo(x, y) : f.moveTo(x, y)); f.closePath(); f.fill();
    if (snow) {
      f.fillStyle = snow;
      for (const [px, py] of peaks) {
        f.beginPath(); f.moveTo(px, py); f.lineTo(px + 18, py + 12); f.lineTo(px + 28, py + 24); f.lineTo(px + 14, py + 20); f.lineTo(px + 4, py + 30);
        f.lineTo(px - 8, py + 21); f.lineTo(px - 20, py + 26); f.lineTo(px - 14, py + 8); f.closePath(); f.fill();
      }
    }
  };
  range([[60, 392], [250, 352], [450, 410], [640, 362], [850, 402], [1040, 344], [1230, 388]], 560, '#9cbfdc', '#c7def0', 'rgba(255,255,255,0.92)');
  range([[150, 452], [360, 430], [560, 470], [760, 438], [980, 462], [1180, 432]], 600, '#86aecb', '#b2d0e4', 'rgba(244,250,255,0.85)');
  const haze = f.createLinearGradient(0, 400, 0, 640);
  haze.addColorStop(0, 'rgba(235,245,255,0)'); haze.addColorStop(1, 'rgba(255,240,220,0.7)');
  f.fillStyle = haze; f.fillRect(-PAD, 380, W + PAD * 2, 300);
  const hills = (base, amp, colTop, colBot, seedPhase, treeCol, trees) => {
    f.beginPath(); f.moveTo(-PAD, H);
    const ys = [];
    for (let x = -PAD; x <= W + PAD; x += 8) {
      const y = base - Math.sin(x * 0.006 + seedPhase) * amp - Math.sin(x * 0.0137 + seedPhase * 2.3) * amp * 0.45;
      ys.push([x, y]); f.lineTo(x, y);
    }
    f.lineTo(W + PAD, H); f.closePath();
    const gr = f.createLinearGradient(0, base - amp * 1.5, 0, GROUND_Y);
    gr.addColorStop(0, colTop); gr.addColorStop(1, colBot); f.fillStyle = gr; f.fill();
    for (let i = 0; i < trees; i++) {
      const [x, y] = ys[Math.floor(r() * ys.length)], sz = 9 + r() * 10;
      f.fillStyle = treeCol;
      if (r() < 0.55) { // pine
        f.beginPath(); f.moveTo(x, y - sz * 2.4); f.lineTo(x + sz * 0.8, y + 2); f.lineTo(x - sz * 0.8, y + 2); f.closePath(); f.fill();
      } else { // round tree
        f.fillRect(x - 1.5, y - sz * 0.8, 3, sz);
        f.beginPath(); f.arc(x, y - sz * 1.1, sz * 0.75, 0, 7); f.fill();
      }
    }
  };
  hills(632, 26, '#a5d38e', '#86c171', 0.7, 'rgba(70,130,80,0.55)', 26);
  hills(672, 20, '#8fd072', '#6db455', 2.1, 'rgba(48,110,52,0.7)', 18);

  // Ground layer: grass lip with blades, layered soil with pebbles.
  const ground = makeCanvas(W + PAD * 2, H + PAD), gctx = ground.getContext('2d');
  gctx.translate(PAD, 0);
  const soil = gctx.createLinearGradient(0, GROUND_Y, 0, H + PAD);
  soil.addColorStop(0, '#8d6039'); soil.addColorStop(0.35, '#74492a'); soil.addColorStop(1, '#4a2e19');
  gctx.fillStyle = soil; gctx.fillRect(-PAD, GROUND_Y + 10, W + PAD * 2, H + PAD - GROUND_Y);
  gctx.strokeStyle = 'rgba(40,20,8,0.18)'; gctx.lineWidth = 2;
  for (const yy of [GROUND_Y + 38, GROUND_Y + 62, GROUND_Y + 82]) {
    gctx.beginPath();
    for (let x = -PAD; x <= W + PAD; x += 20) gctx.lineTo(x, yy + Math.sin(x * 0.03 + yy) * 3);
    gctx.stroke();
  }
  for (let i = 0; i < 90; i++) {
    const x = -PAD + r() * (W + PAD * 2), y = GROUND_Y + 22 + r() * (H - GROUND_Y + PAD - 26), rw = 3 + r() * 7;
    gctx.fillStyle = r() < 0.5 ? 'rgba(170,140,110,0.55)' : 'rgba(55,32,16,0.35)';
    gctx.beginPath(); gctx.ellipse(x, y, rw, rw * 0.6, r(), 0, 7); gctx.fill();
    gctx.fillStyle = 'rgba(255,255,255,0.12)'; gctx.beginPath(); gctx.ellipse(x - rw * 0.2, y - rw * 0.2, rw * 0.45, rw * 0.25, 0, 0, 7); gctx.fill();
  }
  const grass = gctx.createLinearGradient(0, GROUND_Y - 2, 0, GROUND_Y + 16);
  grass.addColorStop(0, '#8fdc5c'); grass.addColorStop(0.5, '#62b23f'); grass.addColorStop(1, '#3f7f2a');
  gctx.fillStyle = grass; gctx.beginPath(); gctx.moveTo(-PAD, GROUND_Y - 1);
  for (let x = -PAD; x <= W + PAD; x += 16) gctx.lineTo(x, GROUND_Y + 13 + Math.sin(x * 0.11) * 2.5 + r() * 3);
  gctx.lineTo(W + PAD, GROUND_Y - 1); gctx.closePath(); gctx.fill();
  for (let x = -PAD; x < W + PAD; x += 3) {
    const hgt = 3 + r() * 7, lean = (r() - 0.5) * 5;
    gctx.strokeStyle = r() < 0.5 ? '#7fcf52' : '#5aa63b'; gctx.lineWidth = 1.6;
    gctx.beginPath(); gctx.moveTo(x, GROUND_Y + 2); gctx.lineTo(x + lean, GROUND_Y - hgt); gctx.stroke();
  }
  gctx.fillStyle = 'rgba(255,255,255,0.22)'; gctx.fillRect(-PAD, GROUND_Y - 1, W + PAD * 2, 1.5);

  // Foreground tufts and flowers drawn in front of bodies' feet.
  const front = makeCanvas(W + PAD * 2, 60), fr = front.getContext('2d');
  fr.translate(PAD, -GROUND_Y + 30);
  for (let x = -PAD + 10; x < W + PAD; x += 22 + r() * 46) {
    const n = 4 + Math.floor(r() * 5);
    for (let k = 0; k < n; k++) {
      const bx = x + (k - n / 2) * 2.4, hgt = 7 + r() * 10, lean = (k - n / 2) * 1.6 + (r() - 0.5) * 3;
      fr.strokeStyle = r() < 0.5 ? '#4f9a33' : '#6fc046'; fr.lineWidth = 2; fr.lineCap = 'round';
      fr.beginPath(); fr.moveTo(bx, GROUND_Y + 13); fr.quadraticCurveTo(bx + lean * 0.4, GROUND_Y + 4, bx + lean, GROUND_Y + 13 - hgt); fr.stroke();
    }
    if (r() < 0.28) {
      fr.fillStyle = r() < 0.5 ? '#fff6e0' : '#ffd84a';
      const fx = x + 4, fy = GROUND_Y + 2 - r() * 6;
      for (let k = 0; k < 5; k++) { const a = k * 1.2566; fr.beginPath(); fr.arc(fx + Math.cos(a) * 2.6, fy + Math.sin(a) * 2.6, 2, 0, 7); fr.fill(); }
      fr.fillStyle = '#e8892b'; fr.beginPath(); fr.arc(fx, fy, 1.6, 0, 7); fr.fill();
    }
  }

  // Cloud sprites with shaded undersides.
  const clouds = [];
  for (let k = 0; k < 4; k++) {
    const cw = 260, ch = 120, c = makeCanvas(cw, ch), cx = c.getContext('2d');
    const puffs = [];
    const n = 5 + k;
    for (let i = 0; i < n; i++) puffs.push([40 + (i / (n - 1)) * 180 + (r() - 0.5) * 16, 70 - Math.sin(i / (n - 1) * Math.PI) * (22 + r() * 16), 20 + Math.sin(i / (n - 1) * Math.PI) * 18 + r() * 8]);
    cx.fillStyle = 'rgba(120,150,195,0.28)';
    for (const [x, y, rr] of puffs) { cx.beginPath(); cx.arc(x + 4, y + 9, rr, 0, 7); cx.fill(); }
    const cg = cx.createLinearGradient(0, 20, 0, 100);
    cg.addColorStop(0, '#ffffff'); cg.addColorStop(0.6, '#f4f8fd'); cg.addColorStop(1, '#d5e3f2');
    cx.fillStyle = cg;
    for (const [x, y, rr] of puffs) { cx.beginPath(); cx.arc(x, y, rr, 0, 7); cx.fill(); }
    cx.fillRect(40, 70, 180, 18);
    cx.beginPath(); cx.arc(40, 79, 9, 0, 7); cx.arc(220, 79, 9, 0, 7); cx.fill();
    cx.fillStyle = 'rgba(255,255,255,0.7)';
    for (const [x, y, rr] of puffs) { cx.beginPath(); cx.arc(x - rr * 0.25, y - rr * 0.3, rr * 0.45, 0, 7); cx.fill(); }
    clouds.push(c);
  }

  // Soft shadow blob + vignette.
  const shadow = makeCanvas(128, 32), sh = shadow.getContext('2d');
  const sg = sh.createRadialGradient(64, 16, 2, 64, 16, 64);
  sg.addColorStop(0, 'rgba(20,35,15,1)'); sg.addColorStop(0.55, 'rgba(20,35,15,0.5)'); sg.addColorStop(1, 'rgba(20,35,15,0)');
  sh.setTransform(1, 0, 0, 0.25, 0, 12); sh.fillStyle = sg; sh.fillRect(0, -48, 128, 128);
  const vignette = makeCanvas(W, H), v = vignette.getContext('2d');
  const vg = v.createRadialGradient(W / 2, H * 0.46, 360, W / 2, H * 0.46, 860);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(8,20,38,0.42)');
  v.fillStyle = vg; v.fillRect(0, 0, W, H);
  return { sky, far, ground, front, clouds, shadow, vignette };
}

const CLOUDS = [ // sprite, start x, y, scale, speed (px/s) — slower = farther
  [0, 120, 54, 0.9, 6], [1, 520, 22, 0.7, 4], [2, 760, 232, 0.55, 3], [3, 330, 196, 0.5, 2.5], [1, 1150, 250, 0.45, 2], [2, 1010, 40, 0.8, 5.5],
];

export class Game {
  constructor(seed = 1) {
    this.world = new World();
    this.rand = rng(seed * 7919 + 13);
    this.world.rand = this.rand; // explosions draw from the seeded stream
    this.particles = []; this.rings = []; this.popups = []; this.banners = []; this.scorches = [];
    this.flash = 0; this.shake = 0; this.time = 0;
    this.score = 0; this.shownScore = 0; this.stars = 0;
    this.combo = 0; this.comboTimer = 0; this.bestCombo = 0; this.comboPulse = 0;
    this.gold = null; this.goldHomeY = 0; this.goldDone = false; this.goldLost = false;
    this.intro = 0; this.introDismissed = false;
    this.paused = false; this.slowmo = false;
    this.hover = null; this.ghost = null; this.drag = null;
    this.crane = null; this.rampGeom = null; this.flagGeom = null;
    this.groupSeq = 0;
    this.buildStatics();
  }
  buildStatics() {
    const w = this.world;
    const ground = new Body({ shape: 'box', x: W / 2, y: GROUND_Y + 42, w: W + 400, h: 84, isStatic: true, material: 'stone', friction: 0.9 });
    ground.label = 'ground'; w.add(ground);
    const wallL = new Body({ shape: 'box', x: -24, y: H / 2, w: 48, h: H * 2, isStatic: true, material: 'stone' });
    const wallR = new Body({ shape: 'box', x: W + 24, y: H / 2, w: 48, h: H * 2, isStatic: true, material: 'stone' });
    wallL.label = wallR.label = 'ground';
    w.add(wallL); w.add(wallR);
  }
  box(x, y, bw, bh, material = 'wood', opts = {}) {
    const m = MATERIALS[material];
    const b = new Body({ shape: 'box', x, y, w: bw, h: bh, material, density: m.density, friction: m.friction, restitution: m.restitution, ...opts });
    return this.world.add(b);
  }
  circle(x, y, r, material = 'ball', opts = {}) {
    const m = MATERIALS[material];
    const b = new Body({ shape: 'circle', x, y, r, material, density: m.density, friction: m.friction, restitution: m.restitution, ...opts });
    return this.world.add(b);
  }
  joint(a, b, ax, ay, bx, by, rest, stiff) { return this.world.addJoint(new DistanceJoint(a, b, ax, ay, bx, by, rest, stiff)); }

  // ---- tool builders ----
  crate(x, y) { return this.box(x, y, 52, 52, 'wood'); }
  plank(x, y) { return this.box(x, y, 118, 20, 'plank'); }
  beam(x, y) { return this.box(x, y, 132, 24, 'steel'); }
  ball(x, y) { return this.circle(x, y, 24, 'ball'); }
  bomb(x, y) { const b = this.circle(x, y, 22, 'bomb', { bomb: true }); b.label = 'bomb'; b.explosive = 'bomb'; return b; }
  tnt(x, y) { const b = this.box(x, y, 42, 42, 'tnt'); b.label = 'tnt'; b.explosive = 'tnt'; return b; }
  wrecker(x, y) { const b = this.circle(x, y, 32, 'iron', { density: 4.2, restitution: 0.08 }); b.label = 'heavy'; return b; }
  car(x, y) {
    // All parts share a collision group: the wheels overlap the chassis, and
    // letting them collide made the wheels grind the car along by itself.
    const group = { group: ++this.groupSeq };
    const body = this.box(x, y, 118, 30, 'car', group); body.label = 'car';
    const cab = this.box(x - 4, y - 26, 56, 24, 'car', group); cab.label = 'cab';
    this.joint(body, cab, -20, -14, -20, 10, null, 1);
    this.joint(body, cab, 20, -14, 20, 10, null, 1);
    this.joint(body, cab, -28, -14, 26, 10, null, 1);
    this.joint(body, cab, 28, -14, -26, 10, null, 1);
    const w1 = this.circle(x - 38, y + 24, 17, 'rubber', group); w1.label = 'wheel';
    const w2 = this.circle(x + 38, y + 24, 17, 'rubber', group); w2.label = 'wheel';
    // Two links per wheel triangulate a rigid axle (one link alone let the
    // wheel swing like a pendulum once it no longer bumps the chassis).
    for (const [wh, wx] of [[w1, -38], [w2, 38]]) {
      this.joint(body, wh, wx - 16, 6, 0, 0, null, 1);
      this.joint(body, wh, wx + 16, 6, 0, 0, null, 1);
    }
    return body;
  }

  // ---- preset scene pieces ----
  // A tower crane standing on the ground: lattice mast, long jib, and a
  // wrecking ball on a bead chain hanging right beside the tower's top.
  buildCrane(mx = 70, jibY = 112, hookX = 790, links = 7) {
    const mastTop = jibY - 8;
    const mast = this.box(mx, (mastTop + GROUND_Y) / 2 + 4, 28, GROUND_Y - mastTop + 8, 'steel', { isStatic: true }); mast.label = 'crane';
    const jibL = mx - 44, jibR = hookX + 40;
    const jib = this.box((jibL + jibR) / 2, jibY, jibR - jibL, 20, 'steel', { isStatic: true }); jib.label = 'crane';
    // Chain beads hang centre-to-centre at exactly their joint rest length.
    let prev = jib, prevX = hookX - jib.x, prevY = 10;
    const linkLen = 26, topY = jibY + 10;
    for (let i = 0; i < links; i++) {
      const link = this.circle(hookX, topY + linkLen * (i + 1), 6, 'iron'); link.label = 'chain';
      this.joint(prev, link, prevX, prevY, 0, 0, linkLen, 1);
      prev = link; prevX = 0; prevY = 0;
    }
    const ball = this.circle(hookX, topY + linkLen * links + 34, 31, 'iron'); ball.label = 'wrecking';
    this.joint(prev, ball, 0, 0, 0, 0, 34, 1);
    this.crane = { mx, jibY, mastTop, jibL, jibR, hookX, mast, jib, ball };
    return this.crane;
  }
  tower(tx, baseY) { // five storeys of crates + planks, gold ball on top
    // Exact stacking with no spawn overlap: crate (52) sits flush on the
    // plank (20) below it, pitch 72.
    const pitch = 72;
    for (let i = 0; i < 5; i++) {
      const y = baseY - 26 - i * pitch;
      this.crate(tx - 31, y); this.crate(tx + 31, y);
      this.box(tx, y - 36, 128, 20, 'plank');
    }
    const gold = this.circle(tx, baseY - 5 * pitch - 18, 19, 'gold'); gold.label = 'gold';
    this.gold = gold; this.goldHomeY = gold.y; this.goldDone = false; this.goldLost = false;
    return gold;
  }
  pyramid(px, baseY) {
    const s = 52, rows = 3;
    for (let r = 0; r < rows; r++) {
      const n = rows - r, y = baseY - s / 2 - r * (s + 2);
      for (let i = 0; i < n; i++) this.crate(px + (i - (n - 1) / 2) * (s + 3), y);
    }
  }
  ramp(rx, width = 300, angle = 0.3) {
    // A slab whose low end sits flush in the grass so the car can roll up
    // it, propped on a leg under the high end.
    const h = 22, half = width / 2;
    const ry = GROUND_Y - half * Math.sin(angle) + (h / 2) / Math.cos(angle) - 3;
    const slab = this.box(rx, ry, width, h, 'stone', { isStatic: true, angle: -angle }); slab.label = 'ramp';
    const tip = slab.localToWorld(half, -h / 2);
    const legX = rx + half * Math.cos(angle) - 18;
    const legTop = slab.localToWorld((legX - rx) / Math.cos(angle), h / 2).y;
    const leg = this.box(legX, (legTop + GROUND_Y + 8) / 2, 18, GROUND_Y + 8 - legTop, 'stone', { isStatic: true }); leg.label = 'ramp';
    this.rampGeom = { slab, leg, tip };
    return slab;
  }
  dominoes(dx, baseY, n = 9, step = 34) {
    const out = [];
    for (let i = 0; i < n; i++) { const d = this.box(dx + i * step, baseY - 30, 12, 60, 'plank'); d.label = 'domino'; out.push(d); }
    return out;
  }
  flagpole(fx, baseY) {
    const pole = this.box(fx, baseY - 90, 10, 180, 'steel', { isStatic: true }); pole.label = 'flagpole';
    this.flagGeom = { x: fx, top: baseY - 180 };
    return pole;
  }
  markHomes() { // preset pieces count as "standing" right where they were built
    for (const b of this.world.bodies) if (!b.isStatic) { b.home = { x: b.x, y: b.y, a: b.angle }; b.toppled = false; }
  }

  buildPlayground({ car = true } = {}) {
    this.buildCrane(70, 112, 790, 7);
    this.ramp(380);
    const carBody = car ? this.car(170, GROUND_Y - 41) : null;
    this.dominoes(548, GROUND_Y, 8, 31);
    this.tnt(830, GROUND_Y - 21);
    this.tower(918, GROUND_Y);
    this.tnt(1014, GROUND_Y - 21);
    this.pyramid(1128, GROUND_Y);
    this.flagpole(1246, GROUND_Y);
    this.markHomes();
    return carBody;
  }
  findExplosives() { return this.world.bodies.filter(b => b.explosive && !b.removed); }

  // ---- intro / UI state ----
  showIntro() { this.intro = 1; this.introDismissed = false; }
  dismissIntro() { this.introDismissed = true; }
  tickUI(dt) { if (this.introDismissed && this.intro > 0) this.intro = Math.max(0, this.intro - dt * 3.5); }

  // ---- mouse spring (drag / throw) ----
  startDrag(b, x, y) {
    const l = b.worldToLocal(x, y);
    this.drag = { body: b, lx: l.x, ly: l.y, tx: x, ty: y };
    b.thrown = true; b.wake();
  }
  moveDrag(x, y) { if (this.drag) { this.drag.tx = x; this.drag.ty = y; } }
  endDrag(vx, vy) {
    const d = this.drag; this.drag = null;
    if (!d || d.body.removed) return;
    const b = d.body;
    if (vx != null) { b.vx = vx; b.vy = vy; b.wake(); }
    const sp = Math.hypot(b.vx, b.vy);
    if (sp > 260) { // throw feedback: whoosh ring + puff trailing the throw
      this.rings.push({ x: b.x, y: b.y, r: 8, max: 46 + sp * 0.04, life: 0.35, maxLife: 0.35, color: '255,255,255', width: 4 });
      for (let i = 0; i < 8; i++) this.addParticle({ k: 'dust', x: b.x - b.vx * 0.02, y: b.y - b.vy * 0.02, vx: -b.vx * (0.05 + this.rand() * 0.08) + (this.rand() - 0.5) * 60, vy: -b.vy * (0.05 + this.rand() * 0.08) + (this.rand() - 0.5) * 60, life: 0.45, max: 0.45, size: 5 + this.rand() * 5, grow: 20, color: '#ffffff', g: 0, drag: 0.92 });
    }
  }
  applyDrag(dt) {
    const d = this.drag;
    if (!d) return;
    const b = d.body;
    if (b.removed) { this.drag = null; return; }
    b.wake();
    b.vy -= this.world.gravity * dt; // hold it up against gravity
    const p = b.localToWorld(d.lx, d.ly);
    let tvx = (d.tx - p.x) * 16, tvy = (d.ty - p.y) * 16;
    const tl = Math.hypot(tvx, tvy); if (tl > 1500) { tvx *= 1500 / tl; tvy *= 1500 / tl; }
    const v = b.velocityAt(p.x, p.y);
    // Use the effective mass at the grab point so off-centre grabs swing
    // naturally without overshooting.
    const rx = p.x - b.x, ry = p.y - b.y;
    const k = 1 / (b.invMass + (rx * rx + ry * ry) * b.invInertia);
    b.applyImpulse((tvx - v.x) * k * 0.45, (tvy - v.y) * k * 0.45, p.x, p.y);
    b.va *= 0.94;
  }

  // ---- particles / effects ----
  addParticle(p) { if (this.particles.length < MAX_PARTICLES) this.particles.push(p); }
  dust(x, y, n, color = '#d8c7a6', power = 1) {
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (this.rand() - 0.5) * 2.8, sp = (30 + this.rand() * 90) * power;
      const life = 0.5 + this.rand() * 0.5;
      this.addParticle({ k: 'dust', x: x + (this.rand() - 0.5) * 10, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.55, life, max: life, size: 3 + this.rand() * 5 * power, grow: 16 + 10 * power, color, g: -14, drag: 0.92 });
    }
  }
  sparks(x, y, n, color = '#ffe28a') {
    for (let i = 0; i < n; i++) {
      const a = this.rand() * Math.PI * 2, sp = 140 + this.rand() * 320, life = 0.18 + this.rand() * 0.3;
      this.addParticle({ k: 'spark', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60, life, max: life, size: 2, color, g: 700, drag: 0.96 });
    }
  }
  debris(x, y, n, colors, power = 1) {
    for (let i = 0; i < n; i++) {
      const a = this.rand() * Math.PI * 2, sp = (80 + this.rand() * 360) * power, life = 0.8 + this.rand() * 0.9;
      this.addParticle({ k: 'debris', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 140 * power, life, max: life, w: 3 + this.rand() * 6, h: 2 + this.rand() * 4, rot: this.rand() * 6, vr: (this.rand() - 0.5) * 18, color: colors[i % colors.length], g: 980, drag: 0.99 });
    }
  }
  confetti(x, y, n, spread = 1, fromSky = false) {
    const cols = ['#ffd94d', '#ef5d60', '#4fc3f7', '#7ee07e', '#c38bff', '#ff9f43', '#ffffff'];
    for (let i = 0; i < n; i++) {
      const life = 2.2 + this.rand() * 1.6;
      const px = fromSky ? this.rand() * W : x, py = fromSky ? -10 - this.rand() * 140 : y;
      const a = -Math.PI / 2 + (this.rand() - 0.5) * 2.2 * spread, sp = fromSky ? 20 + this.rand() * 60 : 220 + this.rand() * 420;
      this.addParticle({ k: 'confetti', x: px, y: py, vx: Math.cos(a) * sp, vy: fromSky ? 40 + this.rand() * 80 : Math.sin(a) * sp, life, max: life, w: 6 + this.rand() * 5, h: 3 + this.rand() * 3, rot: this.rand() * 6, vr: (this.rand() - 0.5) * 14, color: cols[i % cols.length], g: 220, drag: 0.965 });
    }
  }
  spawnFx(x, y) {
    this.rings.push({ x, y, r: 4, max: 34, life: 0.3, maxLife: 0.3, color: '255,255,255', width: 3 });
  }
  popup(text, x, y, color = '#ffffff', size = 20) {
    if (this.popups.length >= 18) this.popups.shift(); // newest numbers win
    this.popups.push({ x, y, text, life: 1.25, max: 1.25, color, size });
  }
  banner(b) {
    // A newer star banner replaces an older one (the HUD already shows the
    // stars), and the golden-ball celebration jumps the queue.
    if (b.kind === 'star' || b.kind === 'gold') this.banners = this.banners.filter(x => x.kind !== 'star');
    const item = { life: 3, ...b, max: b.life || 3 };
    if (b.kind === 'gold') this.banners.unshift(item); else if (this.banners.length < 4) this.banners.push(item);
  }

  // ---- explosions ----
  light(b, delay) {
    if (b.removed) return;
    if (b.fuse == null || b.fuse > delay) b.fuse = delay;
    b.wake();
  }
  detonate(b) {
    if (!b || b.removed) return;
    this.world.remove(b);
    this.explodeAt(b.x, b.y, b.explosive || (b.bomb ? 'bomb' : 'tnt'));
  }
  detonateAll() {
    const list = this.findExplosives().sort((a, b) => a.x - b.x);
    list.forEach((b, i) => this.light(b, i * 0.14));
    return list.length;
  }
  explodeAt(x, y, kind = 'bomb') {
    const big = kind === 'tnt';
    const radius = big ? 300 : 260, power = big ? 760 : 620;
    const hits = this.world.explode(x, y, radius, power);
    this.flash = Math.min(1, this.flash + (big ? 0.85 : 0.7));
    this.shake = Math.min(26, this.shake + (big ? 19 : 15));
    this.rings.push({ x, y, r: 10, max: radius * 1.2, life: 0.5, maxLife: 0.5, color: '255,255,255', width: 12 });
    this.rings.push({ x, y, r: 6, max: radius * 0.8, life: 0.75, maxLife: 0.75, color: '255,160,50', width: 7 });
    this.rings.push({ x, y, r: 20, max: radius * 0.55, life: 0.42, maxLife: 0.42, kind: 'fireball' });
    for (let i = 0; i < 18; i++) {
      const a = this.rand() * Math.PI * 2, sp = 40 + this.rand() * 220, life = 0.3 + this.rand() * 0.35;
      this.addParticle({ k: 'fire', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40, life, max: life, size: 10 + this.rand() * 16, grow: 30, color: i % 3 ? '#ffb340' : '#ffe680', g: -120, drag: 0.9 });
    }
    for (let i = 0; i < 12; i++) {
      const a = this.rand() * Math.PI * 2, sp = 30 + this.rand() * 110, life = 1.1 + this.rand() * 0.9;
      this.addParticle({ k: 'smoke', x: x + Math.cos(a) * 16, y: y + Math.sin(a) * 16, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 50, life, max: life, size: 14 + this.rand() * 14, grow: 34, color: i % 2 ? '#6b6f78' : '#8c8f96', g: -70, drag: 0.94 });
    }
    this.sparks(x, y, 30, '#ffd36b');
    this.debris(x, y, 22, big ? ['#3a2a1e', '#d93a2e', '#c98d4e', '#555'] : ['#2b2f36', '#6b7280', '#ffb703'], 1.1);
    if (y > GROUND_Y - 90) {
      this.dust(x - 40, GROUND_Y, 8, '#b89a74', 2.2); this.dust(x + 40, GROUND_Y, 8, '#b89a74', 2.2);
      this.debris(x, GROUND_Y - 4, 10, ['#6b4a2c', '#8d6039', '#62b23f'], 0.9);
      if (this.scorches.length > 10) this.scorches.shift();
      this.scorches.push({ x, w: big ? 70 : 56, life: 9 });
    }
    this.addScore(100, x, y - 40, { label: 'BOOM +', color: '#ffb340', size: 26, combo: false });
    for (const h of hits) if (h.body.explosive) this.light(h.body, 0.12 + h.dist / 1600);
  }

  // ---- scoring ----
  addScore(pts, x, y, opts = {}) {
    this.score += pts;
    this.popup((opts.label || '+') + pts, x, y, opts.color || '#ffffff', opts.size || (pts >= 100 ? 21 : 17));
    const s = STAR_TARGETS.filter(t => this.score >= t).length;
    if (s > this.stars) {
      this.stars = s;
      this.banner({ kind: 'star', title: s === 3 ? 'DEMOLITION MASTER!' : s === 2 ? 'TWO STARS!' : 'FIRST STAR!', stars: s, life: 2.4 });
      this.confetti(W / 2, 240, 40 + s * 20, 1.4);
    }
  }
  award(b) {
    const base = SCORE_BY_LABEL[b.label] ?? SCORE_BY_MATERIAL[b.material] ?? 20;
    this.combo = this.comboTimer > 0 ? this.combo + 1 : 1;
    this.comboTimer = 1.5;
    this.bestCombo = Math.max(this.bestCombo, this.combo);
    if (this.combo >= 2) this.comboPulse = 1;
    const mult = 1 + Math.min(this.combo - 1, 10) * 0.1;
    const pts = Math.round(base * mult / 5) * 5;
    this.addScore(pts, b.x, b.y - 18, { color: this.combo >= 6 ? '#ff9f43' : this.combo >= 3 ? '#ffe066' : '#ffffff' });
  }
  scoreStep() {
    for (const b of this.world.bodies) {
      if (b.isStatic || NO_SCORE.has(b.label)) continue;
      if (this.drag && this.drag.body === b) continue;
      if (!b.home || b.thrown) { // spawned or thrown pieces start counting once they settle
        if (b.sleeping) { b.home = { x: b.x, y: b.y, a: b.angle }; b.thrown = false; b.toppled = false; }
        continue;
      }
      if (!b.toppled) {
        const d = Math.hypot(b.x - b.home.x, b.y - b.home.y);
        const turned = b.shape === 'box' ? angDiff(b.angle, b.home.a) : 0;
        if (d > 45 || turned > 0.7) { b.toppled = true; this.award(b); }
      } else if (b.sleeping) { b.home = { x: b.x, y: b.y, a: b.angle }; b.toppled = false; } // can be toppled again
    }
    const g = this.gold;
    if (g && !this.goldDone) {
      if (g.removed) { this.goldLost = true; this.gold = null; }
      else if (g.y - this.goldHomeY > 200 && !(this.drag && this.drag.body === g)) {
        this.goldDone = true;
        this.banner({ kind: 'gold', title: 'GOLDEN BALL DOWN!', sub: '+500 BONUS', life: 3.4 });
        this.addScore(500, g.x, g.y - 46, { label: 'GOLD +', color: '#ffd94d', size: 32 });
        this.confetti(0, 0, 130, 1, true);
        this.confetti(g.x, g.y, 50, 1.2);
        this.rings.push({ x: g.x, y: g.y, r: 10, max: 120, life: 0.6, maxLife: 0.6, color: '255,217,77', width: 8 });
        this.flash = Math.max(this.flash, 0.35);
      }
    }
  }

  // ---- simulation ----
  handleImpacts() {
    let fx = 0;
    for (const im of this.world.impacts) {
      const s = im.speed, a = im.a, b = im.b;
      // TNT goes off when something fast slams into it (a thrown crate, the
      // wrecking ball) — but not when the TNT itself is simply dropped.
      if (s > 420) for (const [t, o] of [[a, b], [b, a]]) {
        if (t.label === 'tnt' && !t.removed && !o.isStatic && Math.hypot(o.vx, o.vy) > 380) this.light(t, 0.32);
      }
      if (s < 150 || fx > 14) continue;
      fx++;
      const mat = (a.isStatic ? b : a).material, other = (a.isStatic ? a : b).material;
      const metal = mat === 'steel' || mat === 'iron' || other === 'steel' || other === 'iron';
      const n = Math.min(9, Math.floor(s / 90));
      const col = a.label === 'ground' || b.label === 'ground' ? '#cdb48c' : (DUST[mat] || '#d8c7a6');
      this.dust(im.x, im.y, n, col, clamp(s / 380, 0.6, 2));
      if (metal && s > 260) this.sparks(im.x, im.y, Math.min(12, Math.floor(s / 60)), '#fff1a6');
      if (s > 340 && !metal) this.debris(im.x, im.y, Math.min(6, Math.floor(s / 120)), [MATERIALS[mat]?.dark || '#8a5a28', MATERIALS[mat]?.fill || '#c98d4e'], 0.5);
      if (s > 420) this.shake = Math.min(26, this.shake + Math.min(7, (s - 420) / 70) * (a.mass + b.mass > 150 && isFinite(a.mass + b.mass) ? 1.4 : 1));
    }
  }
  step(dt = 1 / 60) {
    this.time += dt;
    this.applyDrag(dt);
    this.world.step(dt);
    this.handleImpacts();
    // Fuses.
    for (const b of this.world.bodies) {
      if (b.fuse == null) continue;
      b.fuse -= dt;
      if (this.rand() < 0.7) this.addParticle({ k: 'spark', x: b.x + (b.shape === 'box' ? 0 : 16), y: b.y - (b.shape === 'box' ? b.h / 2 + 6 : b.r + 10), vx: (this.rand() - 0.5) * 120, vy: -60 - this.rand() * 120, life: 0.25, max: 0.25, size: 2, color: '#ffd36b', g: 400, drag: 0.95 });
    }
    for (const b of this.world.bodies.filter(b => b.fuse != null && b.fuse <= 0)) this.detonate(b);
    this.scoreStep();
    if (this.comboTimer > 0) { this.comboTimer -= dt; if (this.comboTimer <= 0) { this.comboTimer = 0; this.combo = 0; } }
    this.comboPulse = Math.max(0, this.comboPulse - dt * 4);
    this.shownScore += (this.score - this.shownScore) * Math.min(1, dt * 9);
    if (Math.abs(this.score - this.shownScore) < 1) this.shownScore = this.score;
    // Particles.
    for (const p of this.particles) {
      p.life -= dt;
      p.vx *= p.drag; p.vy = p.vy * p.drag + p.g * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.grow) p.size += p.grow * dt;
      if (p.vr) p.rot += p.vr * dt;
      if ((p.k === 'debris' || p.k === 'confetti') && p.y > GROUND_Y + 4) { p.y = GROUND_Y + 4; p.vy *= -0.3; p.vx *= 0.6; p.vr *= 0.5; }
    }
    this.particles = this.particles.filter(p => p.life > 0);
    for (const r of this.rings) r.life -= dt;
    this.rings = this.rings.filter(r => r.life > 0);
    for (const p of this.popups) { p.life -= dt; p.y -= 46 * dt; }
    this.popups = this.popups.filter(p => p.life > 0);
    if (this.banners.length) { this.banners[0].life -= dt; if (this.banners[0].life <= 0) this.banners.shift(); }
    for (const s of this.scorches) s.life -= dt;
    this.scorches = this.scorches.filter(s => s.life > 0);
    if (this.flash > 0) this.flash = Math.max(0, this.flash - dt * 3.2);
    this.shake = this.shake > 0.3 ? this.shake * 0.87 : 0;
  }
  count() { return this.world.bodies.filter(b => !b.isStatic).length; }

  // ======================= rendering =======================
  render(ctx) {
    if (!ART) ART = buildArt();
    const t = this.time;
    const ox = this.shake ? Math.sin(t * 91.7) * this.shake : 0, oy = this.shake ? Math.cos(t * 77.3) * this.shake * 0.7 : 0;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(ART.sky, 0, 0);
    for (const [i, x0, y, sc, sp] of CLOUDS) {
      const c = ART.clouds[i], cw = c.width * sc, span = W + cw + 80;
      const x = ((x0 + t * sp) % span + span) % span - cw - 40;
      ctx.drawImage(c, x + ox * 0.15, y + oy * 0.15, cw, c.height * sc);
    }
    ctx.drawImage(ART.far, -PAD + ox * 0.35, oy * 0.35);
    ctx.drawImage(ART.ground, -PAD + ox, oy);

    ctx.setTransform(1, 0, 0, 1, ox, oy);
    for (const s of this.scorches) { // scorch decals on the grass
      ctx.globalAlpha = Math.min(1, s.life / 3) * 0.55;
      ctx.drawImage(ART.shadow, s.x - s.w, GROUND_Y - 6, s.w * 2, 18);
    }
    ctx.globalAlpha = 1;
    if (this.crane) this.drawCrane(ctx);
    if (this.flagGeom) this.drawFlag(ctx);
    this.drawShadows(ctx);
    if (this.rampGeom) this.drawRamp(ctx);
    // Chain.
    ctx.lineCap = 'round';
    for (const j of this.world.joints) {
      if (j.a.label === 'chain' || j.b.label === 'chain' || j.b.label === 'wrecking' || j.a.label === 'wrecking') {
        const [pa, pb] = j.anchors();
        ctx.strokeStyle = '#1e262d'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y); ctx.stroke();
        ctx.strokeStyle = '#7d8a96'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y); ctx.stroke();
      }
    }
    // Motion trails for fast bodies.
    for (const b of this.world.bodies) {
      if (b.isStatic) continue;
      const sp = Math.hypot(b.vx, b.vy);
      if (sp < 360 || b.label === 'chain') continue;
      const ext = b.shape === 'circle' ? b.r : Math.max(b.w, b.h) / 2;
      const len = Math.min(90, sp * 0.06), ux = b.vx / sp, uy = b.vy / sp;
      const gr = ctx.createLinearGradient(b.x, b.y, b.x - ux * (len + ext), b.y - uy * (len + ext));
      gr.addColorStop(0, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.strokeStyle = gr; ctx.lineWidth = ext * 1.5; ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(b.x - ux * (len + ext), b.y - uy * (len + ext)); ctx.stroke();
    }
    for (const b of this.world.bodies) if (!b.isStatic || b.label === '') this.drawBody(ctx, b);
    if (this.hover && !this.hover.removed && !this.drag) this.drawOutline(ctx, this.hover, 'rgba(255,255,255,0.95)');
    if (this.gold && !this.goldDone && !this.gold.removed) this.drawGoalMarker(ctx, this.gold);
    if (this.drag && !this.drag.body.removed) this.drawDragLine(ctx);
    ctx.drawImage(ART.front, -PAD, GROUND_Y - 30);
    if (this.ghost) this.drawGhost(ctx, this.ghost);
    this.drawParticles(ctx);
    this.drawPopups(ctx);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (this.flash > 0) { ctx.fillStyle = `rgba(255,244,214,${this.flash * 0.45})`; ctx.fillRect(0, 0, W, H); }
    if (this.slowmo) { ctx.fillStyle = 'rgba(70,120,255,0.07)'; ctx.fillRect(0, 0, W, H); }
    ctx.drawImage(ART.vignette, 0, 0);
    this.drawHUD(ctx);
  }

  drawShadows(ctx) {
    const sun = -0.18; // shadows lean left, away from the sun
    for (const b of this.world.bodies) {
      if (b.isStatic) continue;
      let minX, maxX, bottom;
      if (b.shape === 'circle') { minX = b.x - b.r; maxX = b.x + b.r; bottom = b.y + b.r; }
      else { const a = b.aabb(); minX = a.minX; maxX = a.maxX; bottom = a.maxY; }
      const gap = GROUND_Y - bottom;
      if (gap > 360 || gap < -30) continue;
      const k = clamp(gap / 360, 0, 1), wdt = (maxX - minX) * (1 + k * 0.6) + 14;
      ctx.globalAlpha = 0.55 * (1 - k) + 0.05;
      ctx.drawImage(ART.shadow, (minX + maxX) / 2 + gap * sun - wdt / 2, GROUND_Y - 7 - 3 * k, wdt, 16 + 8 * k);
    }
    ctx.globalAlpha = 1;
  }

  drawCrane(ctx) {
    const c = this.crane, Y = '#f4b400', YD = '#a87400', top = c.mastTop, mx = c.mx;
    ctx.globalAlpha = 0.5; ctx.drawImage(ART.shadow, mx - 70, GROUND_Y - 8, 120, 18); ctx.globalAlpha = 1;
    // Concrete footing.
    ctx.fillStyle = '#9b978d'; ctx.strokeStyle = '#5f5b52'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(mx - 34, GROUND_Y - 14, 68, 22, 3); ctx.fill(); ctx.stroke();
    // Mast lattice.
    const lx = mx - 12, rx = mx + 12;
    const truss = (x1, y1, x2, y2, w = 4) => { ctx.strokeStyle = YD; ctx.lineWidth = w + 2.5; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); ctx.strokeStyle = Y; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); };
    ctx.lineCap = 'round';
    for (let y = top + 10; y < GROUND_Y - 20; y += 30) { truss(lx, y, rx, y + 30, 2.2); truss(rx, y + 30, lx, y + 30, 2); }
    truss(lx, top, lx, GROUND_Y - 12, 4.5); truss(rx, top, rx, GROUND_Y - 12, 4.5);
    // Apex and tie cables.
    const ax = mx, ay = c.jibY - 62;
    ctx.strokeStyle = 'rgba(40,40,40,0.75)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(c.jibR - 30, c.jibY - 10); ctx.moveTo(ax, ay); ctx.lineTo(c.jibR * 0.55, c.jibY - 10); ctx.moveTo(ax, ay); ctx.lineTo(c.jibL + 6, c.jibY - 10); ctx.stroke();
    truss(lx, c.jibY - 10, ax, ay, 3.5); truss(rx, c.jibY - 10, ax, ay, 3.5);
    // Jib truss.
    const jt = c.jibY - 9, jb = c.jibY + 9;
    for (let x = c.jibL + 4; x < c.jibR - 10; x += 22) truss(x, jb, x + 11, jt, 2);
    for (let x = c.jibL + 15; x < c.jibR - 10; x += 22) truss(x, jt, x + 11, jb, 2);
    truss(c.jibL, jt, c.jibR, jt, 4); truss(c.jibL, jb, c.jibR, jb, 4);
    truss(c.jibR, jt, c.jibR, jb, 3);
    // Counterweights and operator cab.
    ctx.fillStyle = '#b5b0a5'; ctx.strokeStyle = '#6c675c'; ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.roundRect(c.jibL + 4 + i * 11, jb, 10, 34, 2); ctx.fill(); ctx.stroke(); }
    ctx.fillStyle = Y; ctx.strokeStyle = YD;
    ctx.beginPath(); ctx.roundRect(mx + 16, jb + 2, 34, 28, 4); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#bfe6ff'; ctx.beginPath(); ctx.roundRect(mx + 30, jb + 7, 16, 13, 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.fillRect(mx + 32, jb + 8, 4, 10);
    // Trolley at the hook.
    ctx.fillStyle = '#39434d'; ctx.beginPath(); ctx.roundRect(c.hookX - 14, jb - 2, 28, 12, 3); ctx.fill();
    ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(c.hookX - 8, jb - 2, 3, 0, 7); ctx.arc(c.hookX + 8, jb - 2, 3, 0, 7); ctx.fill();
    // Warning light blinking on the apex.
    ctx.fillStyle = Math.sin(this.time * 5) > 0 ? '#ff4b3e' : '#7a1d17';
    ctx.beginPath(); ctx.arc(ax, ay - 5, 4.5, 0, 7); ctx.fill();
  }

  drawRamp(ctx) {
    const { slab, leg } = this.rampGeom;
    const hw = slab.w / 2, hh = slab.h / 2;
    const bl = slab.localToWorld(-hw, hh), br = slab.localToWorld(hw - 12, hh);
    // Wooden trestle under the slab.
    ctx.fillStyle = 'rgba(80,50,25,0.3)';
    ctx.beginPath(); ctx.moveTo(bl.x, bl.y); ctx.lineTo(br.x, br.y); ctx.lineTo(br.x, GROUND_Y); ctx.lineTo(bl.x, GROUND_Y); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#7a5230'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath();
    for (let f = 0.3; f < 1; f += 0.23) {
      const p = slab.localToWorld(-hw + slab.w * f, hh);
      ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, GROUND_Y);
      const q = slab.localToWorld(-hw + slab.w * Math.min(1, f + 0.23), hh);
      ctx.moveTo(p.x, GROUND_Y - 2); ctx.lineTo(Math.min(q.x, leg.x), Math.max(q.y, p.y));
    }
    ctx.stroke();
    ctx.globalAlpha = 0.45; ctx.drawImage(ART.shadow, bl.x, GROUND_Y - 8, br.x - bl.x + 40, 18); ctx.globalAlpha = 1;
    this.drawBox(ctx, leg, MATERIALS.stone, true);
    ctx.save(); ctx.translate(slab.x, slab.y); ctx.rotate(slab.angle);
    const gr = ctx.createLinearGradient(0, -hh, 0, hh);
    gr.addColorStop(0, '#e9c48e'); gr.addColorStop(1, '#b98a4e');
    ctx.fillStyle = gr; ctx.strokeStyle = '#7a5230'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.roundRect(-hw, -hh, slab.w, slab.h, 4); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(122,82,48,0.55)'; ctx.lineWidth = 1.5; ctx.beginPath();
    for (let x = -hw + 36; x < hw - 30; x += 36) { ctx.moveTo(x, -hh + 2); ctx.lineTo(x, hh - 2); }
    ctx.stroke();
    // Hazard stripes on the launch lip.
    ctx.save(); ctx.beginPath(); ctx.rect(hw - 34, -hh, 34, slab.h); ctx.clip();
    ctx.fillStyle = '#ffd23f'; ctx.fillRect(hw - 34, -hh, 34, slab.h);
    ctx.fillStyle = '#222';
    for (let x = hw - 46; x < hw + 10; x += 12) { ctx.beginPath(); ctx.moveTo(x, hh); ctx.lineTo(x + 6, hh); ctx.lineTo(x + 6 + slab.h, -hh); ctx.lineTo(x + slab.h, -hh); ctx.closePath(); ctx.fill(); }
    ctx.restore();
    ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(-hw + 4, -hh + 2, slab.w - 8, 2);
    ctx.restore();
  }

  drawFlag(ctx) {
    const { x, top } = this.flagGeom, t = this.time;
    ctx.globalAlpha = 0.45; ctx.drawImage(ART.shadow, x - 22, GROUND_Y - 7, 40, 14); ctx.globalAlpha = 1;
    const pg = ctx.createLinearGradient(x - 5, 0, x + 5, 0);
    pg.addColorStop(0, '#8fa3b3'); pg.addColorStop(0.45, '#eef4f8'); pg.addColorStop(1, '#6d8292');
    ctx.fillStyle = pg; ctx.fillRect(x - 4, top, 8, GROUND_Y - top);
    ctx.fillStyle = '#ffd94d'; ctx.beginPath(); ctx.arc(x, top - 3, 6, 0, 7); ctx.fill();
    ctx.strokeStyle = '#b9870c'; ctx.lineWidth = 1.5; ctx.stroke();
    // Flag ripples to the left.
    const len = 58, fh = 34, y0 = top + 6;
    ctx.beginPath(); ctx.moveTo(x - 3, y0);
    for (let i = 0; i <= 10; i++) { const u = i / 10; ctx.lineTo(x - 3 - u * len, y0 + Math.sin(t * 6 + u * 5) * 4 * u); }
    for (let i = 10; i >= 0; i--) { const u = i / 10; ctx.lineTo(x - 3 - u * len, y0 + fh + Math.sin(t * 6 + u * 5 + 0.4) * 4 * u); }
    ctx.closePath();
    const fg = ctx.createLinearGradient(x - len, 0, x, 0);
    fg.addColorStop(0, '#c81d2c'); fg.addColorStop(0.5, '#f04452'); fg.addColorStop(1, '#d42a38');
    ctx.fillStyle = fg; ctx.fill();
    ctx.fillStyle = '#fff'; starPath(ctx, x - 3 - len * 0.45, y0 + fh / 2 + Math.sin(t * 6 + 2.2) * 2, 8); ctx.fill();
  }

  drawBody(ctx, b) {
    if (b.label === 'crane' || b.label === 'ramp' || b.label === 'flagpole' || b.label === 'ground') return;
    const m = MATERIALS[b.material] || MATERIALS.wood;
    ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.angle);
    if (b.shape === 'circle') this.drawCircle(ctx, b, m); else this.drawBox(ctx, b, m, false);
    ctx.restore();
  }
  drawBox(ctx, b, m, world) {
    if (world) { ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.angle); }
    const hw = b.w / 2, hh = b.h / 2;
    if (b.label === 'domino') {
      const g = ctx.createLinearGradient(-hw, 0, hw, 0);
      g.addColorStop(0, '#fffaf0'); g.addColorStop(1, '#ddd3bf');
      ctx.fillStyle = g; ctx.strokeStyle = '#3a342c'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.roundRect(-hw, -hh, b.w, b.h, 3); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#3a342c'; ctx.fillRect(-hw + 2, -1, b.w - 4, 2);
      const pips = [(b.id % 3) + 1, ((b.id >> 1) % 3) + 1];
      for (let s = 0; s < 2; s++) for (let i = 0; i < pips[s]; i++) {
        ctx.beginPath(); ctx.arc(0, (s ? 1 : -1) * (hh * 0.5) + (i - (pips[s] - 1) / 2) * 8, 1.9, 0, 7); ctx.fill();
      }
    } else if (b.material === 'wood') { // crate
      const g = ctx.createLinearGradient(-hw, -hh, hw, hh);
      g.addColorStop(0, m.light); g.addColorStop(1, m.dark);
      ctx.fillStyle = g; ctx.strokeStyle = m.edge; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.roundRect(-hw, -hh, b.w, b.h, 4); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(90,50,15,0.18)'; ctx.fillRect(-hw + 8, -hh + 8, b.w - 16, b.h - 16);
      ctx.strokeStyle = '#8a5a28'; ctx.lineWidth = 4;
      ctx.strokeRect(-hw + 5, -hh + 5, b.w - 10, b.h - 10);
      ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(-hw + 7, hh - 7); ctx.lineTo(hw - 7, -hh + 7); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,225,170,0.45)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(-hw + 7, hh - 10); ctx.lineTo(hw - 10, -hh + 7); ctx.moveTo(-hw + 4, -hh + 3.5); ctx.lineTo(hw - 4, -hh + 3.5); ctx.stroke();
      ctx.fillStyle = '#4e2f12';
      for (const [x, y] of [[-hw + 5, -hh + 5], [hw - 5, -hh + 5], [-hw + 5, hh - 5], [hw - 5, hh - 5]]) { ctx.beginPath(); ctx.arc(x, y, 1.8, 0, 7); ctx.fill(); }
    } else if (b.material === 'plank') {
      const g = ctx.createLinearGradient(0, -hh, 0, hh);
      g.addColorStop(0, m.light); g.addColorStop(1, m.dark);
      ctx.fillStyle = g; ctx.strokeStyle = m.edge; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.roundRect(-hw, -hh, b.w, b.h, 3); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = 'rgba(130,85,35,0.45)'; ctx.lineWidth = 1.2; ctx.beginPath();
      const seed = b.id * 1.7;
      for (let i = 1; i <= 2; i++) {
        const y = -hh + (b.h / 3) * i;
        ctx.moveTo(-hw + 4, y);
        ctx.bezierCurveTo(-hw * 0.3, y + Math.sin(seed + i) * 2.5, hw * 0.3, y - Math.cos(seed * i) * 2.5, hw - 4, y);
      }
      ctx.stroke();
      ctx.fillStyle = 'rgba(120,75,30,0.5)'; ctx.beginPath(); ctx.ellipse(Math.sin(seed) * hw * 0.5, 0, 4, 2, 0, 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fillRect(-hw + 3, -hh + 2, b.w - 6, 1.5);
    } else if (b.material === 'steel') {
      const g = ctx.createLinearGradient(0, -hh, 0, hh);
      g.addColorStop(0, '#e3ecf2'); g.addColorStop(0.25, '#aebfcc'); g.addColorStop(0.6, '#8ea3b4'); g.addColorStop(1, '#5e7384');
      ctx.fillStyle = g; ctx.strokeStyle = m.edge; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.roundRect(-hw, -hh, b.w, b.h, 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(40,55,70,0.25)'; ctx.fillRect(-hw + 2, -hh + b.h * 0.28, b.w - 4, b.h * 0.44);
      ctx.fillStyle = '#5a6d7c';
      for (let x = -hw + 9; x <= hw - 8; x += (b.w - 18) / 3) for (const y of [-hh + 4.5, hh - 4.5]) { ctx.beginPath(); ctx.arc(x, y, 2, 0, 7); ctx.fill(); }
    } else if (b.material === 'stone') {
      const g = ctx.createLinearGradient(-hw, -hh, hw, hh);
      g.addColorStop(0, m.light); g.addColorStop(1, m.dark);
      ctx.fillStyle = g; ctx.strokeStyle = m.edge; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.roundRect(-hw, -hh, b.w, b.h, 3); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(70,65,55,0.25)';
      for (let i = 0; i < 6; i++) ctx.fillRect(-hw + 3 + ((i * 37 + b.id * 13) % Math.max(4, b.w - 8)), -hh + 3 + ((i * 23) % Math.max(4, b.h - 8)), 3, 3);
    } else if (b.material === 'tnt') {
      const lit = b.fuse != null, blink = lit && Math.sin(this.time * 38) > 0;
      const g = ctx.createLinearGradient(-hw, 0, hw, 0);
      g.addColorStop(0, m.dark); g.addColorStop(0.4, m.light); g.addColorStop(1, m.dark);
      ctx.fillStyle = g; ctx.strokeStyle = m.edge; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.roundRect(-hw, -hh, b.w, b.h, 4); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#2a1410'; ctx.fillRect(-hw + 1, -hh + 7, b.w - 2, 4); ctx.fillRect(-hw + 1, hh - 11, b.w - 2, 4);
      ctx.fillStyle = '#fff4dc'; ctx.beginPath(); ctx.roundRect(-hw + 4, -8, b.w - 8, 16, 2); ctx.fill();
      ctx.fillStyle = '#c0261c'; ctx.font = `900 14px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('TNT', 0, 1);
      ctx.strokeStyle = '#2a1410'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(0, -hh); ctx.quadraticCurveTo(5, -hh - 9, 11, -hh - 7); ctx.stroke();
      if (blink) { ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.beginPath(); ctx.roundRect(-hw, -hh, b.w, b.h, 4); ctx.fill(); }
    } else if (b.material === 'car') {
      const g = ctx.createLinearGradient(0, -hh, 0, hh);
      g.addColorStop(0, m.light); g.addColorStop(0.35, m.fill); g.addColorStop(1, m.edge);
      ctx.fillStyle = g; ctx.strokeStyle = m.edge; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.roundRect(-hw, -hh, b.w, b.h, b.label === 'cab' ? [9, 9, 3, 3] : 7); ctx.fill(); ctx.stroke();
      if (b.label === 'cab') {
        ctx.fillStyle = '#d7f0ff'; ctx.beginPath(); ctx.roundRect(-22, -8, 20, 13, 3); ctx.roundRect(2, -8, 20, 13, 3); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.fillRect(-19, -6, 4, 9); ctx.fillRect(5, -6, 4, 9);
      } else {
        ctx.fillStyle = '#ffffff'; ctx.fillRect(-hw + 6, -2, b.w - 12, 4);
        ctx.fillStyle = '#ffe680'; ctx.beginPath(); ctx.roundRect(hw - 9, -hh + 6, 7, 8, 2); ctx.fill();
        ctx.fillStyle = '#ff5a4f'; ctx.beginPath(); ctx.roundRect(-hw + 2, -hh + 6, 5, 8, 2); ctx.fill();
        ctx.strokeStyle = 'rgba(20,50,90,0.5)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(0, -hh + 3); ctx.lineTo(0, hh - 3); ctx.stroke();
      }
    } else {
      ctx.fillStyle = m.fill; ctx.strokeStyle = m.edge; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.roundRect(-hw, -hh, b.w, b.h, 3); ctx.fill(); ctx.stroke();
    }
    if (world) ctx.restore();
  }
  drawCircle(ctx, b, m) {
    const r = b.r;
    if (b.material === 'gold') { // pulsing halo
      const pulse = 0.5 + 0.5 * Math.sin(this.time * 4);
      const halo = ctx.createRadialGradient(0, 0, r * 0.6, 0, 0, r * 2.4);
      halo.addColorStop(0, `rgba(255,230,120,${0.55 + pulse * 0.25})`); halo.addColorStop(1, 'rgba(255,230,120,0)');
      ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(0, 0, r * 2.4, 0, 7); ctx.fill();
    }
    if (b.label === 'chain') {
      ctx.fillStyle = '#39434d'; ctx.strokeStyle = '#151b20'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#8b98a4'; ctx.beginPath(); ctx.arc(-1.5, -1.5, 2, 0, 7); ctx.fill();
      return;
    }
    if (b.label === 'wheel') {
      ctx.fillStyle = '#1d2328'; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill();
      ctx.strokeStyle = '#3c464e'; ctx.lineWidth = 3; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.arc(0, 0, r - 2.5, 0, 7); ctx.stroke(); ctx.setLineDash([]);
      const hub = ctx.createRadialGradient(-2, -2, 1, 0, 0, r * 0.6);
      hub.addColorStop(0, '#ffffff'); hub.addColorStop(1, '#9aa7b1');
      ctx.fillStyle = hub; ctx.beginPath(); ctx.arc(0, 0, r * 0.58, 0, 7); ctx.fill();
      ctx.strokeStyle = '#6b7882'; ctx.lineWidth = 2.5; ctx.beginPath();
      for (let i = 0; i < 5; i++) { const a = i * Math.PI * 2 / 5; ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * r * 0.55, Math.sin(a) * r * 0.55); }
      ctx.stroke();
      ctx.fillStyle = '#4b5660'; ctx.beginPath(); ctx.arc(0, 0, 3, 0, 7); ctx.fill();
      return;
    }
    // Lit from the upper left in world space (counter-rotate the highlight).
    const ca = Math.cos(-b.angle), sa = Math.sin(-b.angle);
    const hx = (-0.38 * ca + 0.38 * sa) * r, hy = (-0.38 * sa - 0.38 * ca) * r;
    const grad = ctx.createRadialGradient(hx, hy, r * 0.1, 0, 0, r);
    grad.addColorStop(0, m.light); grad.addColorStop(0.45, m.fill); grad.addColorStop(1, m.edge);
    ctx.fillStyle = grad; ctx.strokeStyle = m.edge; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill(); ctx.stroke();
    if (b.material === 'ball') { // beach-ball band that shows the spin
      ctx.save(); ctx.beginPath(); ctx.arc(0, 0, r - 1.5, 0, 7); ctx.clip();
      ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fillRect(-r, -4, r * 2, 8);
      ctx.fillStyle = 'rgba(255,215,90,0.9)'; ctx.fillRect(-4, -r, 8, r * 2);
      ctx.restore();
    }
    if (b.label === 'wrecking' || b.label === 'heavy') {
      ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, r * 0.72, 0, 7); ctx.stroke();
      ctx.fillStyle = '#6f7d89';
      for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; ctx.beginPath(); ctx.arc(Math.cos(a) * r * 0.72, Math.sin(a) * r * 0.72, 2.2, 0, 7); ctx.fill(); }
      if (b.label === 'wrecking') { ctx.fillStyle = '#39434d'; ctx.fillRect(-5, -r - 5, 10, 8); }
    }
    if (b.bomb) { // fuse + flickering spark
      ctx.fillStyle = '#4a515b'; ctx.fillRect(-5, -r - 4, 10, 6);
      ctx.strokeStyle = '#3a2a1e'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(0, -r - 3); ctx.quadraticCurveTo(8, -r - 14, 16, -r - 10); ctx.stroke();
      const f = 3 + Math.sin(this.time * 30 + b.id) * 1.5 + (b.fuse != null ? 3 : 0);
      ctx.fillStyle = 'rgba(255,190,60,0.5)'; ctx.beginPath(); ctx.arc(17, -r - 10, f + 3, 0, 7); ctx.fill();
      ctx.fillStyle = '#fff3a0'; ctx.beginPath(); ctx.arc(17, -r - 10, f * 0.6, 0, 7); ctx.fill();
      if (b.fuse != null && Math.sin(this.time * 38) > 0) { ctx.fillStyle = 'rgba(255,80,60,0.5)'; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill(); }
    }
    // Specular highlight.
    ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.beginPath(); ctx.ellipse(hx * 0.9, hy * 0.9, r * 0.24, r * 0.15, Math.atan2(hy, hx) + Math.PI / 2, 0, 7); ctx.fill();
    if (b.material === 'gold') { // rotating sparkle
      ctx.save(); ctx.translate(hx * 0.6, hy * 0.6); ctx.rotate(this.time * 2 - b.angle);
      ctx.fillStyle = '#ffffff'; ctx.beginPath();
      for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, rr = i % 2 ? 1.6 : 7; ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
      ctx.closePath(); ctx.fill(); ctx.restore();
    }
  }
  bodyPath(ctx, b, pad = 0) {
    ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.angle);
    ctx.beginPath();
    if (b.shape === 'circle') ctx.arc(0, 0, b.r + pad, 0, 7);
    else ctx.roundRect(-b.w / 2 - pad, -b.h / 2 - pad, b.w + pad * 2, b.h + pad * 2, 5);
    ctx.restore();
  }
  drawOutline(ctx, b, color) {
    this.bodyPath(ctx, b, 3);
    ctx.strokeStyle = 'rgba(30,60,90,0.35)'; ctx.lineWidth = 6; ctx.stroke();
    ctx.strokeStyle = color; ctx.lineWidth = 2.5; ctx.stroke();
  }
  drawGoalMarker(ctx, g) {
    const bob = Math.abs(Math.sin(this.time * 3.2)) * 9;
    const x = g.x, y = g.y - g.r - 20 - bob;
    ctx.fillStyle = '#ffd94d'; ctx.strokeStyle = '#7a4d00'; ctx.lineWidth = 3; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(x, y + 12); ctx.lineTo(x - 13, y - 3); ctx.lineTo(x - 5, y - 3); ctx.lineTo(x - 5, y - 14); ctx.lineTo(x + 5, y - 14); ctx.lineTo(x + 5, y - 3); ctx.lineTo(x + 13, y - 3); ctx.closePath();
    ctx.stroke(); ctx.fill();
    ctx.font = `900 15px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(60,35,0,0.85)'; ctx.strokeText('GOAL', x, y - 20);
    ctx.fillStyle = '#fff6c4'; ctx.fillText('GOAL', x, y - 20);
  }
  drawDragLine(ctx) {
    const d = this.drag, p = d.body.localToWorld(d.lx, d.ly);
    ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 2.5; ctx.setLineDash([7, 6]);
    ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(d.tx, d.ty); ctx.stroke(); ctx.setLineDash([]);
    this.drawOutline(ctx, d.body, '#ffd94d');
    ctx.fillStyle = '#ffd94d'; ctx.beginPath(); ctx.arc(p.x, p.y, 4.5, 0, 7); ctx.fill();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(d.tx, d.ty, 9, 0, 7); ctx.stroke();
  }
  drawGhost(ctx, gh) {
    const { tool, x, y } = gh;
    ctx.save(); ctx.globalAlpha = 0.5; ctx.translate(x, y);
    ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.setLineDash([6, 4]);
    const sizes = { crate: [52, 52], plank: [118, 20], beam: [132, 24], tnt: [42, 42], car: [118, 54] };
    const radii = { ball: 24, bomb: 22, wrecker: 32 };
    ctx.beginPath();
    if (sizes[tool]) { const [w, h] = sizes[tool]; ctx.roundRect(-w / 2, tool === 'car' ? -h / 2 - 10 : -h / 2, w, h, 4); }
    else if (radii[tool]) ctx.arc(0, 0, radii[tool], 0, 7);
    else if (tool === 'erase') { ctx.strokeStyle = '#ff6b6b'; ctx.arc(0, 0, 14, 0, 7); ctx.moveTo(-8, -8); ctx.lineTo(8, 8); ctx.moveTo(8, -8); ctx.lineTo(-8, 8); }
    ctx.fill(); ctx.stroke(); ctx.restore();
  }
  drawParticles(ctx) {
    for (const p of this.particles) { // soft stuff first
      if (p.k !== 'dust' && p.k !== 'smoke') continue;
      const a = p.life / p.max;
      ctx.globalAlpha = (p.k === 'smoke' ? 0.55 : 0.6) * a * Math.min(1, (1 - a) * 6 + 0.3);
      ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, 7); ctx.fill();
    }
    for (const p of this.particles) {
      if (p.k !== 'debris' && p.k !== 'confetti') continue;
      const a = Math.min(1, p.life / Math.min(0.5, p.max));
      ctx.globalAlpha = a;
      const c = Math.cos(p.rot), s = Math.sin(p.rot), sy = p.k === 'confetti' ? Math.cos(p.rot * 1.7) : 1;
      ctx.save(); ctx.transform(c, s, -s * sy, c * sy, p.x, p.y);
      ctx.fillStyle = p.color; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    }
    ctx.globalCompositeOperation = 'lighter';
    for (const r of this.rings) {
      if (r.kind !== 'fireball') continue;
      const t = 1 - r.life / r.maxLife, rad = r.r + (r.max - r.r) * easeOut(t);
      const g = ctx.createRadialGradient(r.x, r.y, 0, r.x, r.y, rad);
      g.addColorStop(0, `rgba(255,255,220,${0.95 * (1 - t)})`); g.addColorStop(0.4, `rgba(255,180,60,${0.75 * (1 - t)})`); g.addColorStop(1, 'rgba(255,90,20,0)');
      ctx.globalAlpha = 1; ctx.fillStyle = g; ctx.beginPath(); ctx.arc(r.x, r.y, rad, 0, 7); ctx.fill();
    }
    for (const p of this.particles) {
      if (p.k === 'fire') {
        const a = p.life / p.max; ctx.globalAlpha = a * 0.8;
        ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (0.6 + a * 0.4), 0, 7); ctx.fill();
      } else if (p.k === 'spark') {
        ctx.globalAlpha = Math.min(1, p.life / p.max * 1.5);
        ctx.strokeStyle = p.color; ctx.lineWidth = p.size; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 0.035, p.y - p.vy * 0.035); ctx.stroke();
      }
    }
    ctx.globalCompositeOperation = 'source-over';
    for (const r of this.rings) {
      if (r.kind === 'fireball') continue;
      const t = 1 - r.life / r.maxLife, rad = r.r + (r.max - r.r) * easeOut(t);
      ctx.globalAlpha = (1 - t) * 0.9;
      ctx.strokeStyle = `rgb(${r.color})`; ctx.lineWidth = Math.max(1, r.width * (1 - t));
      ctx.beginPath(); ctx.arc(r.x, r.y, rad, 0, 7); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  drawPopups(ctx) {
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    for (const p of this.popups) {
      const age = p.max - p.life, sc = age < 0.15 ? 0.6 + age / 0.15 * 0.6 : 1.2 - Math.min(0.2, (age - 0.15));
      ctx.globalAlpha = Math.min(1, p.life / 0.4);
      ctx.font = `900 ${Math.round(p.size * sc)}px ${FONT}`;
      ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(25,30,45,0.85)'; ctx.strokeText(p.text, p.x, p.y);
      ctx.fillStyle = p.color; ctx.fillText(p.text, p.x, p.y);
    }
    ctx.globalAlpha = 1;
  }

  // ---- HUD (drawn in screen space, never shaken) ----
  panel(ctx, x, y, w, h, r = 14, fill = 'rgba(16,30,50,0.62)') {
    ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.beginPath(); ctx.roundRect(x, y + 3, w, h, r); ctx.fill();
    ctx.fillStyle = fill; ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.2)'; ctx.lineWidth = 1.5; ctx.stroke();
  }
  drawStar(ctx, x, y, r, on) {
    starPath(ctx, x, y, r);
    if (on) { ctx.fillStyle = '#ffd94d'; ctx.fill(); ctx.strokeStyle = '#a86d00'; ctx.lineWidth = 2; ctx.stroke(); }
    else { ctx.fillStyle = 'rgba(255,255,255,0.1)'; ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 1.5; ctx.stroke(); }
  }
  drawHUD(ctx) {
    ctx.textBaseline = 'alphabetic'; ctx.lineJoin = 'round';
    // Score panel, top right.
    const px = W - 320, py = 14, pw = 304, ph = 78;
    this.panel(ctx, px, py, pw, ph, 16);
    ctx.textAlign = 'left'; ctx.fillStyle = '#9fc7e6'; ctx.font = `800 12px ${FONT}`;
    ctx.fillText('DESTRUCTION SCORE', px + 16, py + 22);
    ctx.fillStyle = '#ffffff'; ctx.font = `900 34px ${FONT}`;
    ctx.fillText(Math.round(this.shownScore).toLocaleString('en-US'), px + 16, py + 56);
    STAR_TARGETS.forEach((tg, i) => {
      const sx = px + 196 + i * 38, on = this.shownScore >= tg;
      this.drawStar(ctx, sx, py + 34, on ? 15 : 13, on);
      ctx.textAlign = 'center'; ctx.font = `700 10px ${FONT}`; ctx.fillStyle = on ? '#ffe9a3' : '#9fb5c8';
      ctx.fillText(tg >= 1000 ? (tg / 1000) + 'k' : String(tg), sx, py + 60);
    });
    const next = STAR_TARGETS.find(tg => this.score < tg), prev = [...STAR_TARGETS].reverse().find(tg => this.score >= tg) || 0;
    const frac = next ? (this.shownScore - prev) / (next - prev) : 1;
    ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.beginPath(); ctx.roundRect(px + 16, py + ph - 12, pw - 32, 5, 3); ctx.fill();
    const bar = ctx.createLinearGradient(px + 16, 0, px + pw - 16, 0); bar.addColorStop(0, '#ffb340'); bar.addColorStop(1, '#ffe066');
    ctx.fillStyle = bar; ctx.beginPath(); ctx.roundRect(px + 16, py + ph - 12, Math.max(5, (pw - 32) * clamp(frac, 0, 1)), 5, 3); ctx.fill();

    // Objective pill, top centre.
    let txt, done = this.goldDone;
    if (this.goldDone) txt = next ? `Golden ball down! Next star at ${next.toLocaleString('en-US')}` : 'Three stars! Total demolition master';
    else if (this.goldLost) txt = 'The golden ball is gone — press Reset to try again';
    else txt = 'GOAL: Knock the golden ball off the tower!';
    ctx.font = `800 17px ${FONT}`;
    const tw = ctx.measureText(txt).width + 70, tx = 520 - tw / 2;
    this.panel(ctx, tx, 16, tw, 40, 20, done ? 'rgba(34,120,64,0.8)' : 'rgba(16,30,50,0.66)');
    const ix = tx + 24, iy = 36;
    if (done) {
      ctx.fillStyle = '#7ee07e'; ctx.beginPath(); ctx.arc(ix, iy, 11, 0, 7); ctx.fill();
      ctx.strokeStyle = '#0f4a22'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(ix - 5, iy); ctx.lineTo(ix - 1, iy + 4); ctx.lineTo(ix + 6, iy - 5); ctx.stroke();
    } else {
      for (const [rr, c] of [[11, '#ef5d60'], [7.5, '#ffffff'], [4, '#ef5d60']]) { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(ix, iy, rr, 0, 7); ctx.fill(); }
    }
    ctx.textAlign = 'left'; ctx.fillStyle = done ? '#eaffea' : '#fff3c4'; ctx.fillText(txt, ix + 20, 42);

    // Combo meter under the objective.
    if (this.combo >= 2 && this.comboTimer > 0) {
      const sc = 1 + this.comboPulse * 0.25, cx = 520, cy = 80;
      ctx.save(); ctx.translate(cx, cy); ctx.scale(sc, sc);
      const cg = ctx.createLinearGradient(-80, 0, 80, 0); cg.addColorStop(0, '#ff7a2f'); cg.addColorStop(1, '#ffc23d');
      ctx.fillStyle = 'rgba(0,0,0,0.2)'; ctx.beginPath(); ctx.roundRect(-78, -15, 156, 34, 17); ctx.fill();
      ctx.fillStyle = cg; ctx.beginPath(); ctx.roundRect(-78, -18, 156, 34, 17); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.4)'; ctx.fillRect(-60, 10, 120 * (this.comboTimer / 1.5), 3);
      ctx.textAlign = 'center'; ctx.font = `900 20px ${FONT}`; ctx.lineWidth = 4; ctx.strokeStyle = '#8a3300';
      const ct = `COMBO x${this.combo}`; ctx.strokeText(ct, 0, 6); ctx.fillStyle = '#ffffff'; ctx.fillText(ct, 0, 6);
      ctx.restore();
    }
    if (this.slowmo) this.chip(ctx, 'SLOW-MO 0.35x', W - 92, H - 30, '#5b8cff');
    if (this.paused) {
      ctx.fillStyle = 'rgba(10,20,35,0.25)'; ctx.fillRect(0, 0, W, H);
      ctx.textAlign = 'center'; ctx.font = `900 54px ${FONT}`; ctx.lineWidth = 8; ctx.strokeStyle = 'rgba(10,20,35,0.7)';
      ctx.strokeText('PAUSED', W / 2, H / 2); ctx.fillStyle = '#ffffff'; ctx.fillText('PAUSED', W / 2, H / 2);
    }
    if (this.banners.length) this.drawBanner(ctx, this.banners[0]);
    if (this.intro > 0) this.drawIntro(ctx, easeOut(this.intro));
  }
  chip(ctx, text, cx, cy, color) {
    ctx.font = `900 14px ${FONT}`; const w = ctx.measureText(text).width + 28;
    ctx.fillStyle = color; ctx.beginPath(); ctx.roundRect(cx - w / 2, cy - 14, w, 28, 14); ctx.fill();
    ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.fillText(text, cx, cy + 5);
  }
  drawBanner(ctx, b) {
    const age = b.max - b.life, inT = clamp(age / 0.35, 0, 1);
    const sc = inT < 1 ? 0.5 + 0.5 * (1 + 2.2 * Math.pow(inT - 1, 3) + 1.2 * Math.pow(inT - 1, 2)) : 1;
    const alpha = Math.min(1, b.life / 0.4);
    const cx = W / 2, cy = 236;
    ctx.save(); ctx.globalAlpha = alpha; ctx.translate(cx, cy); ctx.scale(sc, sc);
    const gold = b.kind === 'gold', w = gold ? 560 : 440, h = gold ? 92 : 78;
    const c1 = gold ? '#ffcf3d' : '#6a7bff', c2 = gold ? '#ff9f1c' : '#9b5cff', edge = gold ? '#8a4b00' : '#2b1a6e';
    // Ribbon tails.
    ctx.fillStyle = gold ? '#d97800' : '#4c32b0';
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(s * (w / 2 - 20), -h / 2 + 18); ctx.lineTo(s * (w / 2 + 40), -h / 2 + 18); ctx.lineTo(s * (w / 2 + 22), 8); ctx.lineTo(s * (w / 2 + 40), h / 2 + 2); ctx.lineTo(s * (w / 2 - 20), h / 2 + 2); ctx.closePath(); ctx.fill(); }
    const g = ctx.createLinearGradient(0, -h / 2, 0, h / 2); g.addColorStop(0, c1); g.addColorStop(1, c2);
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2 + 6, w, h, 18); ctx.fill();
    ctx.fillStyle = g; ctx.strokeStyle = edge; ctx.lineWidth = 3; ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, 18); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.28)'; ctx.beginPath(); ctx.roundRect(-w / 2 + 8, -h / 2 + 6, w - 16, h * 0.32, 12); ctx.fill();
    ctx.textAlign = 'center'; ctx.lineJoin = 'round';
    ctx.font = `900 ${gold ? 40 : 32}px ${FONT}`; ctx.lineWidth = 7; ctx.strokeStyle = edge;
    const ty = b.kind === 'star' ? -2 : (b.sub ? 4 : 12);
    ctx.strokeText(b.title, 0, ty); ctx.fillStyle = '#ffffff'; ctx.fillText(b.title, 0, ty);
    if (b.sub) {
      ctx.font = `900 18px ${FONT}`; const sw = ctx.measureText(b.sub).width + 30;
      ctx.fillStyle = '#2c1600'; ctx.beginPath(); ctx.roundRect(-sw / 2, h / 2 - 14, sw, 30, 15); ctx.fill();
      ctx.fillStyle = '#ffe066'; ctx.fillText(b.sub, 0, h / 2 + 7);
    }
    if (b.kind === 'star') for (let i = 0; i < 3; i++) this.drawStar(ctx, (i - 1) * 40, h / 2 + 4, 15, i < b.stars);
    ctx.restore();
  }
  drawIntro(ctx, a) {
    const cx = 560, cy = 232, w = 664, h = 178;
    ctx.save(); ctx.globalAlpha = a; ctx.translate(cx, cy + (1 - a) * -30);
    this.panel(ctx, -w / 2, -h / 2, w, h, 22, 'rgba(14,28,48,0.8)');
    ctx.textAlign = 'center';
    ctx.font = `800 13px ${FONT}`; ctx.fillStyle = '#9fc7e6'; ctx.fillText('YOUR MISSION', 0, -h / 2 + 30);
    ctx.font = `900 30px ${FONT}`; ctx.lineWidth = 6; ctx.strokeStyle = '#5a3500'; ctx.lineJoin = 'round';
    ctx.strokeText('Knock the golden ball off the tower!', 0, -h / 2 + 66); ctx.fillStyle = '#ffd94d'; ctx.fillText('Knock the golden ball off the tower!', 0, -h / 2 + 66);
    const tips = [['drag', 'Drag & fling anything'], ['ball', 'Swing the wrecking ball'], ['tnt', 'Click TNT to blast']];
    tips.forEach(([icon, label], i) => {
      const x = (i - 1) * 206, y = 12;
      ctx.fillStyle = 'rgba(255,255,255,0.09)'; ctx.beginPath(); ctx.roundRect(x - 99, y - 18, 198, 36, 18); ctx.fill();
      const ix = x - 78;
      if (icon === 'drag') { ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(ix - 8, y + 7); ctx.lineTo(ix + 8, y - 7); ctx.moveTo(ix + 1, y - 8); ctx.lineTo(ix + 8, y - 7); ctx.lineTo(ix + 7, y); ctx.stroke(); }
      else if (icon === 'ball') { ctx.fillStyle = '#56636d'; ctx.beginPath(); ctx.arc(ix, y + 2, 9, 0, 7); ctx.fill(); ctx.strokeStyle = '#c9d2d9'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(ix, y - 7); ctx.lineTo(ix, y - 14); ctx.stroke(); }
      else { ctx.fillStyle = '#d93a2e'; ctx.fillRect(ix - 9, y - 9, 18, 18); ctx.fillStyle = '#fff4dc'; ctx.fillRect(ix - 7, y - 3, 14, 6); }
      ctx.textAlign = 'left'; ctx.font = `700 14px ${FONT}`; ctx.fillStyle = '#e8f3fb'; ctx.fillText(label, ix + 16, y + 5);
    });
    ctx.textAlign = 'center'; ctx.font = `700 14px ${FONT}`;
    ctx.globalAlpha = a * (0.65 + 0.35 * Math.sin(this.time * 4));
    ctx.fillStyle = '#cfe6f7'; ctx.fillText('Click anywhere to start  ·  score 500 / 1,500 / 3,000 for three stars', 0, h / 2 - 20);
    ctx.restore();
  }
}
