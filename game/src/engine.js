// Fixed-step planar rigid bodies. Contact impulses and joint impulses share
// the same angular effective mass, so an off-centre hit really turns a beam.
export const STEP = 1 / 120;
export const clamp = (v, low, high) => Math.max(low, Math.min(high, v));
export const rotate = (x, y, a) => ({
  x: x * Math.cos(a) - y * Math.sin(a),
  y: x * Math.sin(a) + y * Math.cos(a),
});

export class RigidBody {
  constructor(kind, x, y, options = {}) {
    Object.assign(this, {
      kind, x, y, w: 32, h: 32, r: 0, angle: 0, vx: 0, vy: 0, spin: 0,
      fixed: false, asleep: false, density: 1, bounce: 0.07, grip: 0.58,
      group: 0, quiet: 0, squash: 0,
    }, options);
    const mass = this.density * (this.r ? Math.PI * this.r ** 2 : this.w * this.h) / 800;
    const moment = this.r ? mass * this.r ** 2 / 2 : mass * (this.w ** 2 + this.h ** 2) / 12;
    this.im = this.fixed ? 0 : 1 / mass;
    this.ii = this.fixed ? 0 : 1 / moment;
    this.start = { x, y, a: this.angle };
    this.updateBounds();
  }
  updateBounds() {
    this.c = Math.cos(this.angle);
    this.s = Math.sin(this.angle);
    this.ex = this.r || (Math.abs(this.c) * this.w + Math.abs(this.s) * this.h) / 2;
    this.ey = this.r || (Math.abs(this.s) * this.w + Math.abs(this.c) * this.h) / 2;
  }
  contains(x, y) {
    const p = rotate(x - this.x, y - this.y, -this.angle);
    return this.r ? Math.hypot(p.x, p.y) <= this.r + 3 :
      Math.abs(p.x) <= this.w / 2 + 2 && Math.abs(p.y) <= this.h / 2 + 2;
  }
  wake() {
    this.asleep = false;
    this.quiet = 0;
  }
}

function circleBox(circle, box) {
  const local = rotate(circle.x - box.x, circle.y - box.y, -box.angle);
  let x = clamp(local.x, -box.w / 2, box.w / 2);
  let y = clamp(local.y, -box.h / 2, box.h / 2);
  let dx = local.x - x, dy = local.y - y;
  const dist = Math.hypot(dx, dy);
  if (dist >= circle.r) return;
  let depth = circle.r - dist;
  if (dist > 0.0001) {
    dx /= dist;
    dy /= dist;
  } else if (box.w / 2 - Math.abs(x) < box.h / 2 - Math.abs(y)) {
    dx = Math.sign(x) || 1;
    dy = 0;
    depth += box.w / 2 - Math.abs(x);
    x = dx * box.w / 2;
  } else {
    dx = 0;
    dy = Math.sign(y) || 1;
    depth += box.h / 2 - Math.abs(y);
    y = dy * box.h / 2;
  }
  const n = rotate(dx, dy, box.angle);
  const p = rotate(x, y, box.angle);
  return { nx: -n.x, ny: -n.y, x: box.x + p.x, y: box.y + p.y, depth };
}

function radiusOn(b, x, y) {
  return (Math.abs(b.c * x + b.s * y) * b.w + Math.abs(b.c * y - b.s * x) * b.h) / 2;
}

function faceRange(b, nx, ny) {
  const u = b.c * nx + b.s * ny, v = -b.s * nx + b.c * ny;
  const cx = b.x + (Math.abs(u) < 0.025 ? 0 : Math.sign(u) * b.w * b.c / 2)
    - (Math.abs(v) < 0.025 ? 0 : Math.sign(v) * b.h * b.s / 2);
  const cy = b.y + (Math.abs(u) < 0.025 ? 0 : Math.sign(u) * b.w * b.s / 2)
    + (Math.abs(v) < 0.025 ? 0 : Math.sign(v) * b.h * b.c / 2);
  const t = -ny * cx + nx * cy;
  const extent = (Math.abs(u) < 0.025 ? b.w / 2 : 0) + (Math.abs(v) < 0.025 ? b.h / 2 : 0);
  return [t - extent, t + extent];
}

function contact(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  if (Math.abs(dx) >= a.ex + b.ex || Math.abs(dy) >= a.ey + b.ey) return;
  if (a.r && b.r) {
    const dist = Math.hypot(dx, dy);
    if (dist >= a.r + b.r) return;
    const nx = dist ? dx / dist : 1, ny = dist ? dy / dist : 0;
    return { nx, ny, x: a.x + a.r * nx, y: a.y + a.r * ny, depth: a.r + b.r - dist };
  }
  if (a.r) return circleBox(a, b);
  if (b.r) {
    const c = circleBox(b, a);
    if (c) { c.nx *= -1; c.ny *= -1; }
    return c;
  }
  let depth = Infinity, nx = 0, ny = 0;
  for (const [x, y] of [[a.c,a.s],[-a.s,a.c],[b.c,b.s],[-b.s,b.c]]) {
    const d = dx * x + dy * y;
    const overlap = radiusOn(a, x, y) + radiusOn(b, x, y) - Math.abs(d);
    if (overlap <= 0) return;
    if (overlap < depth) {
      depth = overlap;
      nx = d < 0 ? -x : x;
      ny = d < 0 ? -y : y;
    }
  }
  const fa = faceRange(a, nx, ny), fb = faceRange(b, -nx, -ny);
  // b used the opposite tangent when selecting its facing feature.
  const t = (Math.max(fa[0], -fb[1]) + Math.min(fa[1], -fb[0])) / 2;
  const n = a.x * nx + a.y * ny + radiusOn(a, nx, ny) - depth / 2;
  return { nx, ny, x: nx * n - ny * t, y: ny * n + nx * t, depth };
}

function impulsePair(a, b, ax, ay, bx, by, nx, ny, target, lo, hi) {
  const ca = ax * ny - ay * nx, cb = bx * ny - by * nx;
  const mass = a.im + b.im + ca * ca * a.ii + cb * cb * b.ii;
  if (!mass) return 0;
  const velocity = nx * (b.vx - a.vx) + ny * (b.vy - a.vy) + cb * b.spin - ca * a.spin;
  const j = clamp((target - velocity) / mass, lo, hi);
  a.vx -= j * nx * a.im;
  a.vy -= j * ny * a.im;
  a.spin -= j * ca * a.ii;
  b.vx += j * nx * b.im;
  b.vy += j * ny * b.im;
  b.spin += j * cb * b.ii;
  return j;
}

export class PhysicsYard {
  constructor(impact) {
    this.bodies = [];
    this.joints = [];
    this.impact = impact;
    this.gravity = 800;
  }
  body(kind, x, y, options) {
    const b = new RigidBody(kind, x, y, options);
    this.bodies.push(b);
    return b;
  }
  joint(a, b, localA, localB, length = 0) {
    const j = { a, b, localA, localB, length };
    this.joints.push(j);
    return j;
  }
  wakeNear(b) {
    for (const other of this.bodies) {
      if (!other.fixed && Math.abs(other.x - b.x) < b.ex + other.ex + 6 &&
          Math.abs(other.y - b.y) < b.ey + other.ey + 6) other.wake();
    }
  }
  remove(b) {
    this.wakeNear(b);
    this.bodies = this.bodies.filter(other => other !== b);
    this.joints = this.joints.filter(j => j.a !== b && j.b !== b);
  }
  solveJoint({ a, b, localA, localB, length }) {
    if ((a.fixed || a.asleep) && (b.fixed || b.asleep)) return;
    a.asleep = b.asleep = false;
    const p = rotate(localA.x, localA.y, a.angle), q = rotate(localB.x, localB.y, b.angle);
    const dx = b.x + q.x - a.x - p.x, dy = b.y + q.y - a.y - p.y;
    const args = [a, b, p.x, p.y, q.x, q.y];
    if (length === 0) {
      impulsePair(...args, 1, 0, -dx * 26, -Infinity, Infinity);
      impulsePair(...args, 0, 1, -dy * 26, -Infinity, Infinity);
    } else {
      const dist = Math.hypot(dx, dy) || 1;
      impulsePair(...args, dx / dist, dy / dist, (length - dist) * 26, -Infinity, Infinity);
    }
  }
  step() {
    const dt = STEP;
    for (const b of this.bodies) {
      if (b.fixed || b.asleep) continue;
      b.vy += this.gravity * dt;
      b.x += clamp(b.vx, -1800, 1800) * dt;
      b.y += clamp(b.vy, -1800, 1800) * dt;
      b.angle += clamp(b.spin, -22, 22) * dt;
      b.updateBounds();
    }
    const contacts = [];
    const sorted = [...this.bodies].sort((a, b) => a.x - a.ex - (b.x - b.ex));
    for (let i = 0; i < sorted.length; i++) {
      const a = sorted[i];
      for (let k = i + 1; k < sorted.length; k++) {
        const b = sorted[k];
        if (b.x - b.ex >= a.x + a.ex) break;
        if ((a.fixed || a.asleep) && (b.fixed || b.asleep) || a.group && a.group === b.group) continue;
        const c = contact(a, b);
        if (!c) continue;
        if (a.asleep) this.wakeNear(a);
        if (b.asleep) this.wakeNear(b);
        const { nx, ny, x, y, depth } = c;
        const ax = x - a.x, ay = y - a.y, bx = x - b.x, by = y - b.y;
        const speed = -((b.vx - a.vx) * nx + (b.vy - a.vy) * ny
          + b.spin * (bx * ny - by * nx) - a.spin * (ax * ny - ay * nx));
        if (speed > 75) this.impact?.(a, b, speed, x, y);
        const push = Math.max(0, depth - 0.25) * 0.62 / (a.im + b.im);
        a.x -= nx * push * a.im;
        a.y -= ny * push * a.im;
        b.x += nx * push * b.im;
        b.y += ny * push * b.im;
        contacts.push({ a, b, ax, ay, bx, by, nx, ny, target: speed > 80 ? speed * Math.min(a.bounce, b.bounce) : 0,
          grip: Math.sqrt(a.grip * b.grip), n: 0, t: 0 });
      }
    }
    for (let pass = 0; pass < 6; pass++) {
      for (const j of this.joints) this.solveJoint(j);
      for (const c of contacts) {
        const { a, b, ax, ay, bx, by, nx, ny } = c;
        c.n += impulsePair(a,b,ax,ay,bx,by,nx,ny,c.target,-c.n,Infinity);
        const limit = c.n * c.grip;
        c.t += impulsePair(a,b,ax,ay,bx,by,-ny,nx,0,-limit-c.t,limit-c.t);
      }
    }
    for (const b of this.bodies) {
      if (b.fixed || b.asleep) continue;
      b.vx *= 0.9996;
      b.spin *= 0.998;
      if (Math.abs(b.vx) + Math.abs(b.vy) < 4 && Math.abs(b.spin) < 0.065) b.quiet += dt;
      else b.quiet = 0;
      if (b.quiet > 0.47) {
        b.asleep = true;
        b.vx = b.vy = b.spin = 0;
      }
    }
  }
}
