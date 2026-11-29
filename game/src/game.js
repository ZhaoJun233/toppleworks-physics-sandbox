// Toppleworks — game body: materials, builders, preset scenes, particles,
// fixed-step simulation and the whole Canvas rendering (sky, hills, shadows,
// crate hatching, wheel spokes, chains and the little red flag).

import { World, Body, DistanceJoint } from './engine.js';

export const W = 1280, H = 800, GROUND_Y = 716;

export const MATERIALS = {
  wood:  { density: 0.85, friction: 0.62, restitution: 0.05, fill: '#c98d4e', edge: '#8a5a28', dark: '#a06c33' },
  plank: { density: 0.7,  friction: 0.6,  restitution: 0.05, fill: '#deb078', edge: '#9c7434', dark: '#bd8f4c' },
  steel: { density: 2.4,  friction: 0.42, restitution: 0.12, fill: '#9fb2c1', edge: '#5f7282', dark: '#7d94a6' },
  iron:  { density: 3.4,  friction: 0.4,  restitution: 0.1,  fill: '#46525e', edge: '#232c34', dark: '#333f49' },
  gold:  { density: 2.0,  friction: 0.35, restitution: 0.22, fill: '#ffd94d', edge: '#c79a12', dark: '#f0bd26' },
  ball:  { density: 0.6,  friction: 0.5,  restitution: 0.55, fill: '#ef5d60', edge: '#b73338', dark: '#d6454a' },
  rubber:{ density: 1.1,  friction: 0.95, restitution: 0.25, fill: '#2f3840', edge: '#141a1f', dark: '#232b32' },
  car:   { density: 1.0,  friction: 0.5,  restitution: 0.06, fill: '#3f8fe0', edge: '#2563a3', dark: '#2f74ba' },
  bomb:  { density: 1.6,  friction: 0.45, restitution: 0.1,  fill: '#2b2f36', edge: '#0f1216', dark: '#1c2026' },
  stone: { density: 1.8,  friction: 0.8,  restitution: 0.04, fill: '#a8a49a', edge: '#716d63', dark: '#8d897e' },
};

// Deterministic RNG (mulberry32) so shot scenes never depend on Math.random.
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

export class Game {
  constructor(seed = 1) {
    this.world = new World();
    this.particles = [];
    this.flashes = [];
    this.rand = rng(seed * 7919 + 13);
    this.flash = 0;
    this.buildStatics();
  }
  buildStatics() {
    const w = this.world;
    const ground = new Body({ shape: 'box', x: W / 2, y: GROUND_Y + 42, w: W + 400, h: 84, isStatic: true, material: 'stone', friction: 0.9 });
    ground.label = 'ground'; w.add(ground);
    const wallL = new Body({ shape: 'box', x: -24, y: H / 2, w: 48, h: H * 2, isStatic: true, material: 'stone' });
    const wallR = new Body({ shape: 'box', x: W + 24, y: H / 2, w: 48, h: H * 2, isStatic: true, material: 'stone' });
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
  bomb(x, y) { const b = this.circle(x, y, 22, 'bomb', { bomb: true }); b.label = 'bomb'; return b; }
  car(x, y) {
    const body = this.box(x, y, 118, 30, 'car'); body.label = 'car';
    const cab = this.box(x - 4, y - 26, 56, 24, 'car'); cab.label = 'cab';
    this.joint(body, cab, -20, -14, -20, 10, null, 1);
    this.joint(body, cab, 20, -14, 20, 10, null, 1);
    this.joint(body, cab, -28, -14, 26, 10, null, 1);
    this.joint(body, cab, 28, -14, -26, 10, null, 1);
    const w1 = this.circle(x - 38, y + 24, 17, 'rubber'); w1.label = 'wheel';
    const w2 = this.circle(x + 38, y + 24, 17, 'rubber'); w2.label = 'wheel';
    this.joint(body, w1, -38, 8, 0, 0, null, 1);
    this.joint(body, w2, 38, 8, 0, 0, null, 1);
    return body;
  }

  // ---- preset scene pieces ----
  crane(cx, cy) { // post + jib + chain + wrecking ball, top-left area
    const post = this.box(cx, cy + 130, 26, 300, 'steel', { isStatic: true }); post.label = 'crane';
    const jib = this.box(cx + 105, cy - 12, 250, 22, 'steel', { isStatic: true }); jib.label = 'crane';
    const brace = this.box(cx + 48, cy + 42, 150, 14, 'steel', { isStatic: true, angle: -0.62 }); brace.label = 'crane';
    // Chain beads hang centre-to-centre, 26px apart, exactly at their joint
    // rest lengths — anchoring at bead edges made every rest length wrong
    // at spawn and the chain stretched to three times its drawn length.
    let prev = jib, prevX = 92, prevY = 11;
    const links = 5, linkLen = 26, topY = cy - 1;
    for (let i = 0; i < links; i++) {
      const link = this.circle(cx + 197, topY + linkLen * (i + 1), 6, 'iron'); link.label = 'chain';
      this.joint(prev, link, prevX, prevY, 0, 0, linkLen, 1);
      prev = link; prevX = 0; prevY = 0;
    }
    const ball = this.circle(cx + 197, topY + linkLen * links + 34, 31, 'iron'); ball.label = 'wrecking';
    this.joint(prev, ball, 0, 0, 0, 0, 34, 1);
    return { post, jib, ball };
  }
  tower(tx, baseY) { // five storeys of crates + planks, gold ball on top
    // Exact stacking with no spawn overlap: crate (52) sits flush on the
    // plank (20) below it, pitch 72. Overlapping spawns used to pop apart
    // under positional correction and the whole tower walked itself over.
    const pitch = 72;
    for (let i = 0; i < 5; i++) {
      const y = baseY - 26 - i * pitch;
      this.crate(tx - 31, y); this.crate(tx + 31, y);
      this.box(tx, y - 36, 128, 20, 'plank');
    }
    const gold = this.circle(tx, baseY - 5 * pitch - 18, 19, 'gold'); gold.label = 'gold';
    return gold;
  }
  pyramid(px, baseY) {
    const s = 52, rows = 3;
    for (let r = 0; r < rows; r++) {
      const n = rows - r, y = baseY - s / 2 - r * (s + 2);
      for (let i = 0; i < n; i++) this.crate(px + (i - (n - 1) / 2) * (s + 3), y);
    }
  }
  ramp(rx, ry) { // a stone wedge approximated by a rotated static plank + supports
    const slab = this.box(rx, ry, 230, 22, 'stone', { isStatic: true, angle: -0.32 }); slab.label = 'ramp';
    const leg = this.box(rx - 88, ry + 52, 20, 86, 'stone', { isStatic: true }); leg.label = 'ramp';
    return slab;
  }
  dominoes(dx, baseY, n = 9) {
    const out = [];
    for (let i = 0; i < n; i++) { const d = this.box(dx + i * 34, baseY - 30, 12, 60, 'plank'); d.label = 'domino'; out.push(d); }
    return out;
  }
  flagpole(fx, baseY) {
    const pole = this.box(fx, baseY - 90, 10, 180, 'steel', { isStatic: true }); pole.label = 'flagpole';
    return pole;
  }

  buildPlayground() {
    this.crane(120, 92);
    this.ramp(520, 640);
    // The car waits on the flat ground beside the ramp: spawned on the
    // slope it rolled downhill, wheelied and flipped before settling.
    const carBody = this.car(348, GROUND_Y - 41); // clear of the ramp's leg
    this.tower(918, GROUND_Y);
    this.pyramid(1128, GROUND_Y);
    this.dominoes(652, GROUND_Y, 6); // clear of the ramp, where the car rolls
    this.flagpole(1246, GROUND_Y);
    return carBody;
  }

  explodeAt(x, y) {
    this.world.explode(x, y);
    this.flash = 1;
    this.flashes.push({ x, y, r: 12, life: 1 });
    for (let i = 0; i < 42; i++) {
      const a = this.rand() * Math.PI * 2, sp = 90 + this.rand() * 380;
      this.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 90, life: 0.55 + this.rand() * 0.6, max: 1.1, size: 2 + this.rand() * 4, color: ['#ffd94d', '#ff8c42', '#ef5d60', '#6b7280'][i % 4] });
    }
  }
  burst(x, y, color = '#ffffff') {
    for (let i = 0; i < 10; i++) {
      const a = this.rand() * Math.PI * 2, sp = 40 + this.rand() * 120;
      this.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.4, max: 0.4, size: 2.5, color });
    }
  }
  step(dt = 1 / 60) {
    this.world.step(dt);
    for (const p of this.particles) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 520 * dt; p.vx *= 0.985; }
    this.particles = this.particles.filter(p => p.life > 0);
    for (const f of this.flashes) { f.r += 620 * dt; f.life -= dt * 2.4; }
    this.flashes = this.flashes.filter(f => f.life > 0);
    if (this.flash > 0) this.flash = Math.max(0, this.flash - dt * 3.2);
  }
  count() { return this.world.bodies.filter(b => !b.isStatic).length; }

  // ---- rendering ----
  render(ctx) {
    // Sky gradient, sun, clouds, hills.
    const sky = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
    sky.addColorStop(0, '#7ec8f7'); sky.addColorStop(0.62, '#bfe8ff'); sky.addColorStop(1, '#e8f9ff');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#ffd94d'; ctx.beginPath(); ctx.arc(1120, 104, 44, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,217,77,.35)'; ctx.beginPath(); ctx.arc(1120, 104, 66, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.92)';
    for (const [cx, cy, s] of [[220, 92, 1], [560, 58, 0.75], [830, 122, 0.9], [420, 150, 0.55]]) {
      ctx.beginPath();
      ctx.arc(cx, cy, 26 * s, 0, 7); ctx.arc(cx + 28 * s, cy + 4 * s, 20 * s, 0, 7); ctx.arc(cx - 28 * s, cy + 6 * s, 18 * s, 0, 7); ctx.arc(cx + 4 * s, cy + 12 * s, 22 * s, 0, 7);
      ctx.fill();
    }
    ctx.fillStyle = '#9fd08a';
    ctx.beginPath(); ctx.moveTo(0, GROUND_Y);
    ctx.quadraticCurveTo(220, 596, 470, GROUND_Y); ctx.quadraticCurveTo(700, 622, 950, GROUND_Y); ctx.quadraticCurveTo(1120, 640, 1280, GROUND_Y);
    ctx.lineTo(1280, GROUND_Y); ctx.lineTo(0, GROUND_Y); ctx.fill();
    ctx.fillStyle = '#86bd74';
    ctx.beginPath(); ctx.moveTo(0, GROUND_Y); ctx.quadraticCurveTo(360, 640, 720, GROUND_Y); ctx.quadraticCurveTo(1020, 652, 1280, GROUND_Y); ctx.lineTo(1280, GROUND_Y); ctx.lineTo(0, GROUND_Y); ctx.fill();
    // Ground: grass strip + soil.
    ctx.fillStyle = '#69b455'; ctx.fillRect(0, GROUND_Y, W, 16);
    ctx.fillStyle = '#8a6844'; ctx.fillRect(0, GROUND_Y + 16, W, H - GROUND_Y - 16);
    ctx.fillStyle = 'rgba(0,0,0,.08)';
    for (let x = 24; x < W; x += 74) ctx.fillRect(x, GROUND_Y + 40, 26, 7);

    // Joints under bodies (chains), flag behind pole handled in body pass.
    ctx.strokeStyle = '#39434d'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    for (const j of this.world.joints) {
      if (j.a.label === 'chain' || j.b.label === 'chain' || j.b.label === 'wrecking' || j.a.label === 'wrecking') {
        const [pa, pb] = j.anchors();
        ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y); ctx.stroke();
      }
    }
    // Flag (static scene dressing at the pole on the right).
    ctx.fillStyle = '#e63946';
    ctx.beginPath(); ctx.moveTo(1246, 536); ctx.lineTo(1290, 548); ctx.lineTo(1246, 564); ctx.closePath(); ctx.fill();

    for (const b of this.world.bodies) if (b.label !== 'ground') this.drawBody(ctx, b);
    // Particles and explosion flashes.
    for (const f of this.flashes) {
      ctx.strokeStyle = `rgba(255,170,40,${Math.max(0, f.life) * 0.8})`; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 7); ctx.stroke();
    }
    for (const p of this.particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.color; ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;
    if (this.flash > 0) { ctx.fillStyle = `rgba(255,240,190,${this.flash * 0.4})`; ctx.fillRect(0, 0, W, H); }
  }
  drawBody(ctx, b) {
    const m = MATERIALS[b.material] || MATERIALS.wood;
    ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.angle);
    // Soft shadow on the ground.
    ctx.restore();
    const hgt = Math.max(0, GROUND_Y - b.y);
    const shScale = Math.max(0.25, 1 - hgt / 900);
    ctx.fillStyle = `rgba(30,50,20,${0.20 * shScale})`;
    ctx.beginPath(); ctx.ellipse(b.x + 6, GROUND_Y + 8, (b.shape === 'circle' ? b.r : b.w / 2) * shScale + 4, 6 * shScale + 2, 0, 0, 7); ctx.fill();
    ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.angle);
    if (b.shape === 'circle') this.drawCircle(ctx, b, m); else this.drawBox(ctx, b, m);
    ctx.restore();
  }
  drawBox(ctx, b, m) {
    const hw = b.w / 2, hh = b.h / 2;
    ctx.fillStyle = m.fill; ctx.strokeStyle = m.edge; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.roundRect(-hw, -hh, b.w, b.h, 3); ctx.fill(); ctx.stroke();
    if (b.material === 'wood') { // crate frame + diagonal hatching
      ctx.strokeStyle = m.dark; ctx.lineWidth = 3;
      ctx.strokeRect(-hw + 5, -hh + 5, b.w - 10, b.h - 10);
      ctx.lineWidth = 2; ctx.beginPath();
      ctx.moveTo(-hw + 5, -hh + 5); ctx.lineTo(hw - 5, hh - 5); ctx.moveTo(hw - 5, -hh + 5); ctx.lineTo(-hw + 5, hh - 5); ctx.stroke();
    } else if (b.material === 'plank' || b.material === 'stone') {
      ctx.strokeStyle = m.dark; ctx.lineWidth = 1.6; ctx.beginPath();
      for (let i = 1; i <= 2; i++) { ctx.moveTo(-hw + 4, -hh + (b.h / 3) * i); ctx.lineTo(hw - 4, -hh + (b.h / 3) * i); }
      ctx.stroke();
    } else if (b.material === 'steel' || b.material === 'iron') {
      ctx.fillStyle = m.dark;
      for (const [x, y] of [[-hw + 7, -hh + 7], [hw - 7, -hh + 7], [-hw + 7, hh - 7], [hw - 7, hh - 7]]) { ctx.beginPath(); ctx.arc(x, y, 2.4, 0, 7); ctx.fill(); }
    } else if (b.material === 'car') {
      ctx.fillStyle = '#cfeaff'; ctx.fillRect(-hw + 10, -hh + 5, b.w - 20, Math.min(10, b.h - 8));
    }
    if (b.label === 'cab') { ctx.fillStyle = '#cfeaff'; ctx.fillRect(-18, -8, 36, 12); }
  }
  drawCircle(ctx, b, m) {
    const grad = ctx.createRadialGradient(-b.r * 0.35, -b.r * 0.35, b.r * 0.15, 0, 0, b.r);
    grad.addColorStop(0, m.dark); grad.addColorStop(0.35, m.fill); grad.addColorStop(1, m.fill);
    ctx.fillStyle = grad; ctx.strokeStyle = m.edge; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(0, 0, b.r, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.beginPath(); ctx.arc(-b.r * 0.34, -b.r * 0.38, b.r * 0.22, 0, 7); ctx.fill();
    if (b.label === 'wheel') { // spokes
      ctx.strokeStyle = '#cfd8de'; ctx.lineWidth = 3; ctx.beginPath();
      for (let i = 0; i < 3; i++) { const a = i * Math.PI / 3; ctx.moveTo(-Math.cos(a) * b.r * 0.82, -Math.sin(a) * b.r * 0.82); ctx.lineTo(Math.cos(a) * b.r * 0.82, Math.sin(a) * b.r * 0.82); }
      ctx.stroke();
      ctx.fillStyle = '#cfd8de'; ctx.beginPath(); ctx.arc(0, 0, 4, 0, 7); ctx.fill();
    }
    if (b.bomb) { // fuse + spark
      ctx.strokeStyle = '#0f1216'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(0, -b.r); ctx.quadraticCurveTo(8, -b.r - 12, 16, -b.r - 10); ctx.stroke();
      ctx.fillStyle = '#ffb703'; ctx.beginPath(); ctx.arc(17, -b.r - 10, 3.6, 0, 7); ctx.fill();
    }
    if (b.material === 'gold') { ctx.fillStyle = '#fff3b0'; ctx.beginPath(); ctx.arc(-5, -6, 4, 0, 7); ctx.fill(); }
  }
}
