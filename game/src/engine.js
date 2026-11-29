// Toppleworks — tiny dependency-free 2D rigid-body engine.
// Boxes and circles, impulse collisions with friction, distance joints,
// sleeping damping so towers can stand, and a fixed-step solver so a
// screenshot scene replays identically every time.

export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const cross = (ax, ay, bx, by) => ax * by - ay * bx;
const crossSV = (s, vx, vy) => ({ x: -s * vy, y: s * vx });
const dot = (ax, ay, bx, by) => ax * bx + ay * by;

let nextId = 1;

export class Body {
  constructor(opts) {
    this.id = nextId++;
    this.shape = opts.shape; // 'box' | 'circle'
    this.x = opts.x; this.y = opts.y;
    this.w = opts.w || 0; this.h = opts.h || 0;
    this.r = opts.r || 0;
    this.angle = opts.angle || 0;
    this.vx = opts.vx || 0; this.vy = opts.vy || 0; this.va = opts.va || 0;
    this.isStatic = !!opts.isStatic;
    this.density = opts.density ?? 1;
    this.friction = opts.friction ?? 0.55;
    this.restitution = opts.restitution ?? 0.08;
    this.material = opts.material || 'wood';
    this.label = opts.label || '';
    this.sleepTime = 0;
    this.sleeping = false;
    this.bomb = !!opts.bomb;
    // Bodies sharing a non-zero group never collide with each other (a car's
    // wheels overlap its chassis; a chain's beads overlap the ball they hold).
    this.group = opts.group || 0;
    if (this.isStatic) { this.mass = Infinity; this.invMass = 0; this.inertia = Infinity; this.invInertia = 0; }
    else if (this.shape === 'circle') {
      this.mass = this.density * Math.PI * this.r * this.r / 100;
      this.inertia = 0.5 * this.mass * this.r * this.r;
      this.invMass = 1 / this.mass; this.invInertia = 1 / this.inertia;
    } else {
      this.mass = this.density * this.w * this.h / 100;
      this.inertia = this.mass * (this.w * this.w + this.h * this.h) / 12;
      this.invMass = 1 / this.mass; this.invInertia = 1 / this.inertia;
    }
  }
  localToWorld(lx, ly) {
    const c = Math.cos(this.angle), s = Math.sin(this.angle);
    return { x: this.x + lx * c - ly * s, y: this.y + lx * s + ly * c };
  }
  worldToLocal(wx, wy) {
    const c = Math.cos(this.angle), s = Math.sin(this.angle);
    const dx = wx - this.x, dy = wy - this.y;
    return { x: dx * c + dy * s, y: -dx * s + dy * c };
  }
  velocityAt(px, py) {
    const rx = px - this.x, ry = py - this.y;
    return { x: this.vx - this.va * ry, y: this.vy + this.va * rx };
  }
  applyImpulse(jx, jy, px, py) {
    if (this.isStatic) return;
    // Solver impulses must not reset sleepTime: a resting stack receives a
    // small impulse every substep, and resetting the timer there meant
    // stacked bodies could never fall asleep and jittered themselves over.
    this.sleeping = false;
    this.vx += jx * this.invMass; this.vy += jy * this.invMass;
    this.va += cross(px - this.x, py - this.y, jx, jy) * this.invInertia;
  }
  wake() { this.sleeping = false; this.sleepTime = 0; }
  corners() {
    const hw = this.w / 2, hh = this.h / 2;
    return [this.localToWorld(-hw, -hh), this.localToWorld(hw, -hh), this.localToWorld(hw, hh), this.localToWorld(-hw, hh)];
  }
  aabb() {
    if (this.shape === 'circle') return { minX: this.x - this.r, maxX: this.x + this.r, minY: this.y - this.r, maxY: this.y + this.r };
    const cs = this.corners();
    let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
    for (const p of cs) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); }
    return { minX, maxX, minY, maxY };
  }
}

export class DistanceJoint {
  constructor(a, b, ax, ay, bx, by, rest, stiffness = 0.9) {
    this.a = a; this.b = b; this.ax = ax; this.ay = ay; this.bx = bx; this.by = by;
    if (rest == null) {
      const pa = a.localToWorld(ax, ay), pb = b.localToWorld(bx, by);
      this.rest = Math.hypot(pb.x - pa.x, pb.y - pa.y);
    } else this.rest = rest;
    this.stiffness = stiffness;
  }
  anchors() { return [this.a.localToWorld(this.ax, this.ay), this.b.localToWorld(this.bx, this.by)]; }
  solve() {
    const [pa, pb] = this.anchors();
    let dx = pb.x - pa.x, dy = pb.y - pa.y;
    const dist = Math.hypot(dx, dy) || 0.0001;
    const diff = (dist - this.rest) / dist * this.stiffness;
    const wA = this.a.invMass, wB = this.b.invMass, wSum = wA + wB;
    if (wSum === 0) return;
    const corrX = dx * diff, corrY = dy * diff;
    if (!this.a.isStatic) { this.a.x += corrX * (wA / wSum); this.a.y += corrY * (wA / wSum); }
    if (!this.b.isStatic) { this.b.x -= corrX * (wB / wSum); this.b.y -= corrY * (wB / wSum); }
    // Damp relative velocity along the link so chains do not jitter forever.
    const va = this.a.velocityAt(pa.x, pa.y), vb = this.b.velocityAt(pb.x, pb.y);
    const nx = dx / dist, ny = dy / dist;
    const rel = dot(vb.x - va.x, vb.y - va.y, nx, ny);
    const j = -rel * 0.5 / wSum;
    if (!this.a.isStatic) { this.a.vx -= j * nx * wA; this.a.vy -= j * ny * wA; }
    if (!this.b.isStatic) { this.b.vx += j * nx * wB; this.b.vy += j * ny * wB; }
  }
}

// ---- collision detection: each returns {nx,ny,pen,px,py} or null ----
function circleCircle(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, rr = a.r + b.r;
  const d2 = dx * dx + dy * dy;
  if (d2 >= rr * rr) return null;
  const d = Math.sqrt(d2) || 0.0001, nx = dx / d, ny = dy / d;
  return { nx, ny, pen: rr - d, px: a.x + nx * a.r, py: a.y + ny * a.r };
}
function circleBox(circle, box, flip) {
  const l = box.worldToLocal(circle.x, circle.y);
  const hw = box.w / 2, hh = box.h / 2;
  const cx = clamp(l.x, -hw, hw), cy = clamp(l.y, -hh, hh);
  let nxL, nyL, pen, pxL, pyL;
  if (cx === l.x && cy === l.y) { // centre inside box: push out nearest face
    const dx = hw - Math.abs(l.x), dy = hh - Math.abs(l.y);
    if (dx < dy) { nxL = l.x > 0 ? 1 : -1; nyL = 0; pen = dx + circle.r; pxL = l.x > 0 ? hw : -hw; pyL = l.y; }
    else { nxL = 0; nyL = l.y > 0 ? 1 : -1; pen = dy + circle.r; pxL = l.x; pyL = l.y > 0 ? hh : -hh; }
  } else {
    const dx = l.x - cx, dy = l.y - cy, d = Math.hypot(dx, dy);
    if (d >= circle.r) return null;
    nxL = dx / (d || 1); nyL = dy / (d || 1); pen = circle.r - d; pxL = cx; pyL = cy;
  }
  const c = Math.cos(box.angle), s = Math.sin(box.angle);
  let nx = nxL * c - nyL * s, ny = nxL * s + nyL * c;
  const p = box.localToWorld(pxL, pyL);
  if (flip) { nx = -nx; ny = -ny; }
  return { nx, ny, pen, px: p.x, py: p.y };
}
function boxBox(a, b) {
  // SAT over both boxes' axes, allocation-free: project each box onto the
  // four axes analytically instead of building corner lists per axis.
  const ca = Math.cos(a.angle), sa = Math.sin(a.angle), cb = Math.cos(b.angle), sb = Math.sin(b.angle);
  const ahw = a.w / 2, ahh = a.h / 2, bhw = b.w / 2, bhh = b.h / 2;
  const dx = b.x - a.x, dy = b.y - a.y;
  let pen = Infinity, nx = 0, ny = 0;
  for (let k = 0; k < 4; k++) {
    const ux = k === 0 ? ca : k === 1 ? -sa : k === 2 ? cb : -sb;
    const uy = k === 0 ? sa : k === 1 ? ca : k === 2 ? sb : cb;
    const ra = ahw * Math.abs(ca * ux + sa * uy) + ahh * Math.abs(-sa * ux + ca * uy);
    const rb = bhw * Math.abs(cb * ux + sb * uy) + bhh * Math.abs(-sb * ux + cb * uy);
    const pa = a.x * ux + a.y * uy, pb = b.x * ux + b.y * uy;
    const overlap = Math.min(pa + ra, pb + rb) - Math.max(pa - ra, pb - rb);
    if (overlap <= 0) return null;
    if (overlap < pen) {
      pen = overlap;
      if (dx * ux + dy * uy < 0) { nx = -ux; ny = -uy; } else { nx = ux; ny = uy; }
    }
  }
  // Contact manifold: every corner inside the other box is its own contact.
  // A flat box resting on a plank touches at both bottom corners, and two
  // point contacts balance torque the way a real support does — a single
  // (even averaged) point let thin planks seesaw until towers fell.
  const pts = [];
  const SX = [-1, 1, 1, -1], SY = [-1, -1, 1, 1];
  for (let i = 0; i < 4; i++) { // corners of b inside a
    const lx = SX[i] * bhw, ly = SY[i] * bhh;
    const px = b.x + lx * cb - ly * sb, py = b.y + lx * sb + ly * cb;
    const qx = px - a.x, qy = py - a.y;
    if (Math.abs(qx * ca + qy * sa) <= ahw && Math.abs(-qx * sa + qy * ca) <= ahh) pts.push(px, py);
  }
  for (let i = 0; i < 4; i++) { // corners of a inside b
    const lx = SX[i] * ahw, ly = SY[i] * ahh;
    const px = a.x + lx * ca - ly * sa, py = a.y + lx * sa + ly * ca;
    const qx = px - b.x, qy = py - b.y;
    if (Math.abs(qx * cb + qy * sb) <= bhw && Math.abs(-qx * sb + qy * cb) <= bhh) pts.push(px, py);
  }
  if (pts.length === 0) pts.push((a.x + b.x) / 2, (a.y + b.y) / 2);
  const count = pts.length / 2, out = new Array(count);
  for (let i = 0; i < count; i++) out[i] = { nx, ny, pen, px: pts[i * 2], py: pts[i * 2 + 1], count };
  return out;
}
export function collide(a, b) {
  // Always returns an array of contacts (empty when separated).
  if (a.shape === 'circle' && b.shape === 'circle') { const r = circleCircle(a, b); return r ? [{ ...r, count: 1 }] : []; }
  if (a.shape === 'circle' && b.shape === 'box') { const r = circleBox(a, b, false); if (r) { r.nx = -r.nx; r.ny = -r.ny; } return r ? [{ ...r, count: 1 }] : []; }
  // circleBox returns the direction from the box toward the circle, which
  // is exactly the a->b normal when a is the box — no flip. (An earlier
  // version flipped it, which pushed circles into boxes: the gold ball
  // fell straight through the tower's top plank and smashed the tower.)
  if (a.shape === 'box' && b.shape === 'circle') { const r = circleBox(b, a, false); return r ? [{ ...r, count: 1 }] : []; }
  return boxBox(a, b) || [];
}

function solveContact(a, b, hit, dt = 1 / 120) {
  const { nx, ny, pen, px, py } = hit;
  const wSum = a.invMass + b.invMass;
  if (wSum === 0) return;
  // Positional correction (split by inverse mass), leaving a small slop,
  // shared across the manifold so two contacts do not double-correct.
  const corr = Math.max(pen - 0.35, 0) * 0.45 / wSum / (hit.count || 1);
  if (!a.isStatic) { a.x -= nx * corr * a.invMass; a.y -= ny * corr * a.invMass; }
  if (!b.isStatic) { b.x += nx * corr * b.invMass; b.y += ny * corr * b.invMass; }
  const va = a.velocityAt(px, py), vb = b.velocityAt(px, py);
  const rvx = vb.x - va.x, rvy = vb.y - va.y;
  // Baumgarte bias: penetrating contacts gain a small separating target
  // velocity. Without it, a resting layer whose neighbours happen to fall
  // at the same speed shows ~zero relative velocity, gets no impulse, and
  // gravity velocity accumulates until the stack creeps and topples.
  const bias = Math.min(0.22 * Math.max(pen - 0.35, 0) / dt, 55);
  const velN = dot(rvx, rvy, nx, ny) - bias;
  if (velN < 0) {
    const rest = velN < -90 ? Math.max(a.restitution, b.restitution) : 0;
    const ra = { x: px - a.x, y: py - a.y }, rb = { x: px - b.x, y: py - b.y };
    const raN = cross(ra.x, ra.y, nx, ny), rbN = cross(rb.x, rb.y, nx, ny);
    const massN = wSum + a.invInertia * raN * raN + b.invInertia * rbN * rbN;
    // Share the impulse across the manifold: solving each corner contact at
    // full strength in sequence overshoots — one corner's impulse rotates
    // the body into the other corner, whose impulse rotates it back harder,
    // pumping angular energy into resting stacks until they fall.
    const j = -(1 + rest) * velN / massN / (hit.count || 1);
    a.applyImpulse(-j * nx, -j * ny, px, py);
    b.applyImpulse(j * nx, j * ny, px, py);
    // Friction along the tangent.
    const va2 = a.velocityAt(px, py), vb2 = b.velocityAt(px, py);
    const tx = -ny, ty = nx;
    const velT = dot(vb2.x - va2.x, vb2.y - va2.y, tx, ty);
    const raT = cross(ra.x, ra.y, tx, ty), rbT = cross(rb.x, rb.y, tx, ty);
    const massT = wSum + a.invInertia * raT * raT + b.invInertia * rbT * rbT;
    let jt = -velT / massT / (hit.count || 1);
    const mu = Math.sqrt(a.friction * b.friction);
    jt = clamp(jt, -Math.abs(j) * mu, Math.abs(j) * mu);
    a.applyImpulse(-jt * tx, -jt * ty, px, py);
    b.applyImpulse(jt * tx, jt * ty, px, py);
  }
}

// Safety limits: nothing may move faster than this, so a bad contact can
// never fling a body into a NaN / infinite-velocity blow-up.
export const MAX_SPEED = 2600, MAX_SPIN = 40;

export class World {
  constructor() {
    this.bodies = []; this.joints = [];
    this.gravity = 980; // px/s^2, Earth by default
    this.time = 0;
    // Random source for explosions. The game swaps in its seeded RNG so the
    // ?shot= scenes stay deterministic even when something blows up.
    this.rand = Math.random;
    // Contact events from the last step: {a, b, x, y, nx, ny, speed}.
    this.impacts = [];
  }
  add(body) { this.bodies.push(body); return body; }
  remove(body) {
    body.removed = true;
    this.bodies = this.bodies.filter(b => b !== body);
    this.joints = this.joints.filter(j => j.a !== body && j.b !== body);
  }
  addJoint(j) { this.joints.push(j); return j; }
  removeJoint(j) { this.joints = this.joints.filter(x => x !== j); }
  bodyAt(x, y) {
    for (let i = this.bodies.length - 1; i >= 0; i--) {
      const b = this.bodies[i];
      if (b.isStatic) continue;
      if (b.shape === 'circle') { if (Math.hypot(x - b.x, y - b.y) <= b.r) return b; }
      else { const l = b.worldToLocal(x, y); if (Math.abs(l.x) <= b.w / 2 && Math.abs(l.y) <= b.h / 2) return b; }
    }
    return null;
  }
  // Radial blast. Returns the bodies it pushed (with their 0..1 falloff) so
  // the game can score them and chain-detonate other explosives.
  explode(x, y, radius = 260, power = 620) {
    const rand = this.rand, hit = [];
    for (const b of this.bodies) {
      if (b.isStatic) continue;
      const dx = b.x - x, dy = b.y - y, d = Math.hypot(dx, dy);
      if (d > radius) continue;
      const fall = 1 - d / radius, nx = dx / (d || 1), ny = dy / (d || 1);
      b.wake();
      b.vx += nx * power * fall + (rand() - 0.5) * 60;
      b.vy += ny * power * fall - 190 * fall;
      b.va += (rand() - 0.5) * 5 * fall;
      hit.push({ body: b, fall, dist: d });
    }
    return hit;
  }
  step(dt) {
    this.time += dt;
    this.impacts = [];
    const sub = 4, h = dt / sub;
    for (let s = 0; s < sub; s++) {
      for (const b of this.bodies) {
        if (b.isStatic || b.sleeping) continue;
        b.vy += this.gravity * h;
        b.vx *= (1 - 0.02 * h); b.vy *= (1 - 0.01 * h); b.va *= (1 - 0.35 * h);
        // Safety: clamp runaway velocities, and park any body that went
        // non-finite far below the world so the cull pass removes it before
        // a NaN can spread through its contacts.
        const sp = Math.hypot(b.vx, b.vy);
        if (sp > MAX_SPEED) { b.vx *= MAX_SPEED / sp; b.vy *= MAX_SPEED / sp; }
        if (b.va > MAX_SPIN) b.va = MAX_SPIN; else if (b.va < -MAX_SPIN) b.va = -MAX_SPIN;
        b.x += b.vx * h; b.y += b.vy * h; b.angle += b.va * h;
        if (!Number.isFinite(b.x + b.y + b.angle + b.vx + b.vy + b.va)) {
          b.x = 0; b.y = 99999; b.vx = b.vy = b.va = 0; b.angle = 0; b.sleeping = true;
        }
      }
      // Broadphase once per substep: cache every AABB (slightly fattened so
      // the relaxation passes' small position corrections stay covered) and
      // collect candidate pairs in the same i<j order the solver always used,
      // instead of rebuilding corner lists for every pair in all 8 passes.
      const bodies = this.bodies, n = bodies.length, M = 3;
      const minX = new Float64Array(n), maxX = new Float64Array(n), minY = new Float64Array(n), maxY = new Float64Array(n);
      const order = new Array(n);
      for (let i = 0; i < n; i++) {
        const bb = bodies[i].aabb();
        minX[i] = bb.minX - M; maxX[i] = bb.maxX + M; minY[i] = bb.minY - M; maxY[i] = bb.maxY + M;
        order[i] = i;
      }
      // Sweep-and-prune along x, then sort the found pairs back into plain
      // (i, j) index order so the solver visits contacts exactly as before.
      order.sort((p, q) => minX[p] - minX[q]);
      const keys = [];
      for (let oi = 0; oi < n; oi++) {
        const i = order[oi], a = bodies[i], aIdle = a.isStatic || a.sleeping, ax = maxX[i];
        for (let oj = oi + 1; oj < n; oj++) {
          const j = order[oj];
          if (minX[j] > ax) break;
          const b = bodies[j];
          // Two idle bodies can only produce a skipped contact — skip early.
          if (aIdle && (b.isStatic || b.sleeping)) continue;
          if (a.group !== 0 && a.group === b.group) continue;
          if (maxY[i] < minY[j] || maxY[j] < minY[i]) continue;
          keys.push(i < j ? i * 65536 + j : j * 65536 + i);
        }
      }
      keys.sort((p, q) => p - q);
      const pairs = new Array(keys.length * 2);
      for (let k = 0; k < keys.length; k++) { pairs[k * 2] = bodies[Math.floor(keys[k] / 65536)]; pairs[k * 2 + 1] = bodies[keys[k] % 65536]; }
      // A few relaxation passes keep stacks and chains stable.
      for (let iter = 0; iter < 8; iter++) {
        for (let k = 0; k < pairs.length; k += 2) {
          const a = pairs[k], b = pairs[k + 1];
          // A sleeping body is left alone unless something fast hits it:
          // waking it for every resting contact kept stacks awake forever.
          // (Checked before the narrow phase — a slow pair is skipped anyway.)
          const lazy = a.sleeping || b.sleeping;
          if (lazy && Math.max(Math.hypot(a.vx, a.vy), Math.hypot(b.vx, b.vy)) < 40) continue;
          const hits = collide(a, b);
          if (hits.length > 0) {
            if (lazy) { a.wake(); b.wake(); }
            if (iter === 0 && this.impacts.length < 96) {
              // Record how hard the pair met (closing speed along the normal)
              // before the solver resolves it — the game turns these into
              // dust, sparks, screen shake and TNT triggers.
              const hit = hits[0];
              const va = a.velocityAt(hit.px, hit.py), vb = b.velocityAt(hit.px, hit.py);
              const closing = -dot(vb.x - va.x, vb.y - va.y, hit.nx, hit.ny);
              if (closing > 70) this.impacts.push({ a, b, x: hit.px, y: hit.py, nx: hit.nx, ny: hit.ny, speed: closing });
            }
            for (const hit of hits) solveContact(a, b, hit, h);
          }
        }
        for (const j of this.joints) { j.solve(); j.solve(); }
      }
      // Rest damping: slow bodies settle instead of creeping forever.
      for (const b of this.bodies) {
        if (b.isStatic || b.sleeping) continue;
        const speed = Math.hypot(b.vx, b.vy), spin = Math.abs(b.va);
        if (speed < 16 && spin < 0.3) {
          b.sleepTime += h;
          b.vx *= 0.75; b.vy *= 0.75; b.va *= 0.6;
          if (b.sleepTime > 0.4) { b.sleeping = true; b.vx = 0; b.vy = 0; b.va = 0; }
        } else b.sleepTime = 0;
      }
    }
    // Cull anything that fell out of the world (or was parked by the NaN guard).
    const before = this.bodies.length;
    this.bodies = this.bodies.filter(b => {
      const keep = b.y < 1400 && b.y > -3000 && b.x > -600 && b.x < 1900;
      if (!keep) b.removed = true;
      return keep;
    });
    if (this.bodies.length !== before) this.joints = this.joints.filter(j => !(j.a.removed || j.b.removed));
  }
}
