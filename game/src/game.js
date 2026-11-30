import { PhysicsYard, STEP, clamp, rotate } from './engine.js';

export const FLOOR = 498;
const TAU = Math.PI * 2;
const zero = { x: 0, y: 0 };
const ratings = { crate: 50, plank: 50, steel: 60, domino: 25, car: 80, ball: 25 };
export const rack = [
  ['drag','Drag / Throw','Grab a body, flick to throw. Tap a charge to light it.'],
  ['crate','Crate','Click to drop a stackable timber crate.'],
  ['plank','Plank','Bridge two supports with a timber plank.'],
  ['steel','Steel Beam','Place a heavy crossbeam over two supports.'],
  ['ball','Ball','Drop a rolling ball onto the domino run.'],
  ['car','Car','Place a rally truck. Grab its chassis and flick it up the ramp.'],
  ['bomb','Bomb','Place a charge. Tap it with Drag or press D to ignite.'],
  ['tnt','TNT','Link charges within blast range for a chain reaction.'],
  ['wrecker','Wrecker','Drop a heavy iron ball or fling it at a support.'],
  ['eraser','Eraser','Sweep over bodies to remove them.'],
];
const parts = {
  crate: { w:40,h:40 }, plank: {w:108,h:12}, steel:{w:114,h:15,density:2.6},
  ball:{r:15,bounce:.56}, wrecker:{r:35,density:4.4,bounce:.16},
  gold:{r:21,density:1.7,bounce:.35}, tnt:{w:37,h:32}, bomb:{r:18,density:1.4},
  domino:{w:11,h:49}, car:{w:75,h:17,density:2.7}, cab:{w:37,h:17},
  wheel:{r:12,grip:.95,bounce:.17},
};
function seeded(seed) {
  let s = seed >>> 0;
  return () => ((s = Math.imul(1664525, s) + 1013904223 >>> 0) / 4294967296);
}

export class FoundryGame {
  constructor(seed = 1) {
    this.rng = seeded(seed);
    this.world = new PhysicsYard((...args) => this.impact(...args));
    this.time = this.score = this.combo = this.hitstop = this.slowTime = this.shake = 0;
    this.lastTopple = -10;
    this.serial = 1;
    this.missions = [false,false,false];
    this.particles = [];
    this.rings = [];
    this.scorches = [];
    this.numbers = [];
    this.banners = [];
    this.tower = [];
    this.dominoes = [];
    this.trail = [];
    this.buildYard();
  }
  spawn(kind, x, y, options = {}) {
    if (kind === 'car' && !options.group) return this.buildCar(x,y,options.angle || 0,!!options.asleep);
    return this.world.body(kind,x,y,{ ...parts[kind], serial: this.serial++, ...options });
  }
  buildCar(x, y, angle, asleep) {
    const group = this.serial++;
    const part = (kind, lx, ly) => {
      const off = rotate(lx,ly,angle);
      return this.spawn(kind,x+off.x,y+off.y,{angle,asleep,group});
    };
    const chassis = part('car',0,0), cab = part('cab',1,-15);
    for (const dx of [-12,12]) this.world.joint(chassis,cab,{x:1+dx,y:-15},{x:dx,y:0});
    for (const dx of [-25,25]) this.world.joint(chassis,part('wheel',dx,9),{x:dx,y:9},zero);
    return chassis;
  }
  buildYard() {
    this.world.body('ground',480,FLOOR+160,{fixed:true,w:2600,h:320});
    for (const x of [-42,1002]) this.world.body('wall',x,100,{fixed:true,w:40,h:1300});
    this.ramp = this.world.body('ramp',80,465,{w:166,h:10,angle:-.35,fixed:true});
    this.car = this.buildCar(76,439,-.35,true);
    for (let row = 0; row < 3; row++) {
      for (let i = 0; i < 3-row; i++) this.spawn('crate',281+i*38+row*19,FLOOR-19-row*38,
        { w:38,h:38,asleep:true });
    }
    for (let floor = 0; floor < 6; floor++) {
      const cx = 610 - floor * 2, base = FLOOR - floor * 54, spread = 55 - floor * 2.4;
      const put = (kind,x,y,opt) => {
        const b = this.spawn(kind,x,y,{ ...opt,asleep:true,floor });
        this.tower.push(b);
      };
      for (const side of [-1,1]) {
        const stout = (floor + (side+1)/2) % 3 === 0;
        put(stout?'crate':'plank',cx+side*spread,base-21,stout ? {w:42,h:42} : {w:42,h:17,angle:Math.PI/2});
      }
      if (floor === 0 || floor === 2) put('tnt',cx,base-16,{});
      if (floor === 4) put('crate',cx-2,base-18,{w:36,h:36});
      put(floor%2===0?'steel':'plank',cx,base-48,{w:spread*2+50,h:12});
    }
    this.gold = this.spawn('gold',600,FLOOR-324-21,{asleep:true});
    this.pivot = this.world.body('pin',424,92,{fixed:true,r:2});
    this.wrecker = this.spawn('wrecker',487,255,{vx:65,vy:-25});
    this.cable = this.world.joint(this.pivot,this.wrecker,zero,zero,Math.hypot(63,163));
    this.spawn('tnt',683,FLOOR-16,{asleep:true});
    this.spawn('tnt',722,FLOOR-16,{asleep:true});
    for (let i=0;i<9;i++) this.dominoes.push(this.spawn('domino',747+i*22,FLOOR-24.5,{asleep:true,index:i}));
    for (const b of this.world.bodies) b.armed = true;
  }
  pick(x,y) {
    return this.world.bodies.findLast(b=>!b.fixed && b.contains(x,y));
  }
  erase(b) {
    if (!b || b.fixed) return;
    for (const part of this.world.bodies.filter(v=>v===b || (b.group && v.group===b.group))) this.world.remove(part);
  }
  grab(b,x,y) {
    if (!b) return;
    this.release();
    this.world.wakeNear(b);
    const pin = this.world.body('cursor',x,y,{fixed:true,w:0,h:0,group:b.group || -1});
    const local = rotate(x-b.x,y-b.y,-b.angle);
    this.hand = { b, pin, local, x,y };
  }
  release() {
    if (this.hand) this.world.remove(this.hand.pin);
    this.hand = null;
  }
  prime(b, delay = .13, chain = {tnt:0,blasts:0}) {
    if (b && (b.kind==='tnt' || b.kind==='bomb') && (!b.fuse || b.fuse.at>this.time+delay)) {
      b.fuse = {at:this.time+delay,chain};
    }
  }
  detonate() {
    const charges = this.world.bodies.filter(b=>b.kind==='tnt'||b.kind==='bomb').sort((a,b)=>a.x-b.x);
    charges.forEach((b,i)=>this.prime(b,.14 + i*.29));
  }
  impact(a,b,speed,x,y) {
    if (speed>150) {
      this.shake = Math.max(this.shake,clamp((speed-125)/73,0,8));
      a.squash = b.squash = clamp(speed/2400,0,.13);
      if (speed>220 && this.time-(this.lastDust ?? -1)>.035) {
        this.burst(x,y,8,'spark');
        this.lastDust = this.time;
      }
    }
    for (const [charge, striker] of [[a,b],[b,a]]) {
      if (striker.fixed || speed<180 || !(charge.kind==='tnt'||charge.kind==='bomb')) continue;
      const toward = ((charge.x-striker.x)*striker.vx+(charge.y-striker.y)*striker.vy) /
        Math.max(1,Math.hypot(charge.x-striker.x,charge.y-striker.y));
      if (toward>165) this.prime(charge,.08);
    }
  }
  burst(x,y,count,kind) {
    const colors = {spark:['#fff2af','#ffbf58','#ff8643'], chip:['#e9a052','#823e39','#6ec8bd'],
      smoke:['#4e4353','#684c58','#947065'],confetti:['#ffbd45','#86e7d4','#ff6476','#fff0bd']};
    for (let i=0;i<count;i++) {
      const a = this.rng()*TAU, v = (kind==='smoke'?65:kind==='confetti'?200:315)*(.24+this.rng());
      const life = (kind==='smoke'?1.35:kind==='confetti'?1.8:.65)*(.6+this.rng()*.8);
      this.particles.push({kind,x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v-(kind==='confetti'?155:60),
        size:(kind==='smoke'?18:kind==='chip'?6:3)*(.55+this.rng()),life,total:life,
        color:colors[kind][Math.floor(this.rng()*colors[kind].length)],a,spin:(this.rng()-.5)*8});
    }
  }
  explode(b) {
    const {x,y} = b, radius = b.kind==='tnt'?169:119, chain = b.fuse.chain;
    chain.blasts++;
    if (b.kind==='tnt') chain.tnt++;
    this.world.remove(b);
    this.score += 100;
    this.popup(x,y-30,'+100');
    for (const other of this.world.bodies) {
      const dx=other.x-x, dy=other.y-y, dist=Math.hypot(dx,dy);
      if (other.fixed || dist>=radius) continue;
      const force = (1-dist/radius)*820/Math.max(.8,Math.sqrt(1/other.im)*.44);
      other.wake();
      other.vx += (dist?dx/dist:0)*force;
      other.vy += (dy/Math.max(1,dist)-.62)*force;
      other.spin += (this.rng()-.5)*force*.032;
      this.prime(other,.09+dist*.0006,chain);
    }
    this.fireball(x,y,radius);
    this.hitstop = .066;
    if (chain.blasts>=2) this.slowTime=.8;
    if (chain.tnt>=3) this.mission(2,'Triple ignition',x,y);
  }
  fireball(x,y,size) {
    this.rings.push({x,y,size,age:0});
    this.scorches.push({x,size:size*.46});
    this.burst(x,y,31,'smoke');
    this.burst(x,y,65,'spark');
    this.burst(x,y,27,'chip');
    this.shake = 10;
  }
  popup(x,y,label) { this.numbers.push({x,y,label,age:0}); }
  mission(i,title,x,y) {
    if (this.missions[i]) return;
    this.missions[i] = true;
    this.banners.push({title,sub:'MISSION COMPLETE',left:1.8});
    this.burst(x,y,40,'confetti');
    if (this.missions.every(Boolean)) this.banners.push({title:'Demolition complete',sub:'SUNSET FOUNDRY  /  3 OF 3',left:4});
  }
  topple(b) {
    this.combo = this.time-this.lastTopple <= 1.5 ? this.combo+1 : 1;
    this.lastTopple=this.time;
    const value=Math.round(ratings[b.kind]*Math.min(2,1+.1*(this.combo-1)));
    this.score+=value;
    this.popup(b.x,b.y-18,'+'+value);
    if (this.combo>=8) this.mission(1,'Eight-piece combo',b.x,b.y);
  }
  step() {
    this.time+=STEP;
    if (this.hand) {
      const {b,pin,local,x,y}=this.hand, q=rotate(local.x,local.y,b.angle);
      pin.x=x; pin.y=y;
      b.wake();
      const dx=x-b.x-q.x,dy=y-b.y-q.y;
      const fx=clamp(dx*190-(b.vx-b.spin*q.y)*17,-13000,13000);
      const fy=clamp(dy*190-(b.vy+b.spin*q.x)*17,-13000,13000);
      b.vx+=fx*STEP; b.vy+=(fy-this.world.gravity)*STEP;
      b.spin+=(q.x*fy-q.y*fx)*b.ii/b.im*STEP*.58;
    }
    this.world.step();
    for (const b of [...this.world.bodies]) {
      if (b.fixed) continue;
      b.squash *= .86;
      if (b.fuse && b.fuse.at<=this.time) {this.explode(b);continue;}
      if (!b.armed && b.asleep) {b.armed=true;b.start={x:b.x,y:b.y,a:b.angle};}
      if (b.armed && !b.scored && ratings[b.kind] &&
          (Math.abs(b.angle-b.start.a)>.48 || b.y-b.start.y>28 || Math.abs(b.x-b.start.x)>43)) {
        b.scored=true;
        this.topple(b);
      }
      if (b===this.gold && b.y-b.start.y>=200 && !this.missions[0]) {
        this.score+=500;this.slowTime=.8;this.hitstop=.04;
        this.popup(b.x,b.y,'+500');
        this.mission(0,'Golden Ball  +500',b.x,b.y);
      }
    }
    if (this.time-this.lastTopple>1.5) this.combo=0;
    this.shake=Math.max(0,this.shake-STEP*20);
    this.stepEffects();
    if (this.banners[0] && (this.banners[0].left-=STEP)<=0) this.banners.shift();
    if (Math.round(this.time/STEP)%3===0) {
      this.trail.push({x:this.wrecker.x,y:this.wrecker.y});
      if (this.trail.length>18) this.trail.shift();
    }
  }
  stepEffects() {
    for (const p of this.particles) {
      p.x+=p.vx*STEP;p.y+=p.vy*STEP;
      p.vy+=(p.kind==='smoke'?-45:p.kind==='confetti'?125:400)*STEP;
      p.a+=p.spin*STEP;p.life-=STEP;
    }
    this.particles=this.particles.filter(p=>p.life>0);
    for (const r of this.rings) r.age+=STEP;
    this.rings=this.rings.filter(r=>r.age<.63);
    for (const n of this.numbers) n.age+=STEP;
    this.numbers=this.numbers.filter(n=>n.age<.9);
  }
}

const ink='#292733', cream='#ffebbc';
function rect(c,x,y,w,h,color) {c.fillStyle=color;c.fillRect(x,y,w,h);}
function poly(c,points,fill,stroke,width=2) {
  c.beginPath();c.moveTo(points[0],points[1]);
  for (let i=2;i<points.length;i+=2) c.lineTo(points[i],points[i+1]);
  c.closePath();
  if (fill) {c.fillStyle=fill;c.fill();}
  if (stroke) {c.lineWidth=width;c.strokeStyle=stroke;c.stroke();}
}
function line(c,points,color,width=1) {
  c.beginPath();c.moveTo(points[0],points[1]);
  for (let i=2;i<points.length;i+=2) c.lineTo(points[i],points[i+1]);
  c.lineWidth=width;c.strokeStyle=color;c.stroke();
}
function disc(c,x,y,r,color) {
  c.beginPath();c.arc(x,y,r,0,TAU);c.fillStyle=color;c.fill();
}
function ellipse(c,x,y,rx,ry,color) {
  c.beginPath();c.ellipse(x,y,rx,ry,0,0,TAU);c.fillStyle=color;c.fill();
}
function label(c,text,x,y,size,color,italic=false) {
  c.fillStyle=color;c.font=(italic?'italic ':'')+'900 '+size+'px Arial, sans-serif';
  c.textAlign='center';c.textBaseline='middle';c.fillText(text,x,y);
}
function stripe(c,x,y,w,h,base,slash,step=11) {
  c.save();c.beginPath();c.rect(x,y,w,h);c.clip();rect(c,x,y,w,h,base);
  for (let i=-h;i<w;i+=step) poly(c,[x+i,y+h,x+i+h,y,x+i+h+step*.49,y,x+i+step*.49,y+h],slash);
  c.restore();
}
function bolt(c,x,y,r=1.8) {disc(c,x,y+1,r+.5,'#423a3c');disc(c,x,y,r,'#d4ccac');}
function flare(c,x,y,r,col) {
  poly(c,[x,y-r,x+r*.16,y-r*.16,x+r,y,x+r*.16,y+r*.16,x,y+r,x-r*.16,y+r*.16,x-r,y,x-r*.16,y-r*.16],col);
}
function boxFace(c,w,h,main,top,side) {
  const x=-w/2,y=-h/2,d=Math.min(5,h*.19);
  poly(c,[x,y,x+d,y-d,-x+d,y-d,-x,y],top,ink,1.5);
  poly(c,[-x,y,-x+d,y-d,-x+d,-y-d,-x,-y],side,ink,1.5);
  rect(c,x,y,w,h,ink);rect(c,x+1.6,y+1.5,w-3.2,h-3,main);
}
function timber(c,w,h,crate,serial) {
  boxFace(c,w,h,crate?'#bc653a':'#bf7243','#ffce82','#733e39');
  const l=-w/2,t=-h/2;
  if (crate) {
    for (let i=1;i<4;i++) {rect(c,l+i*w/4-1,t+2,1.3,h-4,'#854836');rect(c,l+i*w/4,t+3,1,h-6,'#dc8650');}
    for (const flip of [-1,1]) {
      c.save();c.scale(flip,1);
      line(c,[l+4,-t-4,-l-4,t+4],'#854834',6);
      line(c,[l+4,-t-5,-l-4,t+3],'#e6a05a',4);
      c.restore();
    }
    for (const y of [t+2,-t-5]) {rect(c,l+2,y,w-4,4,'#e49955');rect(c,l+2,y,w-4,1,'#ffcd87');}
    for (const x of [l+4,-l-4]) for (const y of [t+4,-t-4]) disc(c,x,y,1.15,'#503a36');
  } else {
    rect(c,l+2,t+2,w-4,2,'#ffbd74');
    for (let i=0;i<3;i++) {
      const x=l+6+((serial*7+i*23)%Math.max(8,w-18)),y=t+4+(i*3)%Math.max(4,h-5);
      line(c,[x,y,Math.min(-l-4,x+7),y-.5,Math.min(-l-3,x+13),y],'#89513c',1);
    }
    for (const x of [l+4,-l-5]) bolt(c,x,0,1.2);
  }
}
function steel(c,w,h) {
  const l=-w/2,t=-h/2;
  boxFace(c,w,h,'#448e9b','#b8ffdf','#365562');
  rect(c,l+2,t+2,w-4,2,'#94efdf');rect(c,l+2,-t-4,w-4,2,'#76d6d2');
  for (let x=l+7;x<-l-7;x+=19) {
    poly(c,[x,t+4,x+12,t+4,x+3,-t-4],'#2e586b');
    bolt(c,x-2,0,1);
  }
}
function roundMetal(c,r,gold,plain=false) {
  const g=c.createRadialGradient(-r*.39,-r*.45,1,r*.16,r*.25,r*1.14);
  g.addColorStop(0,gold?'#fffee1':plain?'#d8ffef':'#c0d7d5');
  g.addColorStop(.27,gold?'#ffda4e':plain?'#6debd0':'#789397');
  g.addColorStop(.62,gold?'#f99829':plain?'#2a9da8':'#465765');
  g.addColorStop(.83,gold?'#c36a2f':plain?'#32617b':'#303441');
  g.addColorStop(1,gold?'#ffe782':plain?'#85cfce':'#78818d');
  disc(c,0,0,r+1.5,ink);disc(c,0,0,r,g);
  c.save();c.beginPath();c.arc(0,0,r-.5,0,TAU);c.clip();
  if (!gold&&!plain) {
    c.rotate(-.22);
    rect(c,-r,3,r*2,11,'#333b48');
    line(c,[-r,3,r,3],'#8a9a9e',1.3);
    for (let i=-r+4;i<r;i+=8) bolt(c,i,8,1.35);
    label(c,'08',0,-4,r*.59,'#e2e0be',true);
  } else if (gold) {
    poly(c,[0,-11,10,0,0,11,-10,0],'#bc731f');
    poly(c,[0,-8,6,0,0,7,-6,0],'#ffe57d');
  }
  c.restore();
  c.beginPath();c.arc(-r*.07,-r*.06,r*.77,3.58,4.48);
  c.lineWidth=gold?2.6:2;c.strokeStyle=gold?'#fffbbd':'#e1e8d9';c.stroke();
}
function charge(c,w,h,lit) {
  boxFace(c,w,h,lit?'#ffb548':'#cd4541','#ff9970','#813e41');
  for (const x of [-w*.35,w*.35]) {rect(c,x-1.5,-h/2+1,3,h-2,'#703e42');rect(c,x-1,-h/2+2,1,h-4,'#ed9470');}
  rect(c,-w/2+2,-7,w-4,14,'#fee3b3');label(c,'TNT',0,1,12,'#793735');
  line(c,[1,-h/2-2,4,-h/2-7,9,-h/2-8,11,-h/2-5],ink,2.5);
  flare(c,11,-h/2-5,lit?8:3,lit?'#fff4a4':'#ffbf54');
}
function rallyPart(c,b) {
  if (b.kind==='wheel') {
    disc(c,0,0,b.r+1,ink);disc(c,0,0,b.r-1,'#343846');
    for(let i=0;i<10;i++){c.rotate(TAU/10);rect(c,-2,-b.r+1,4,2,'#757a7e');}
    disc(c,0,0,b.r*.56,'#c4d1ca');disc(c,0,0,b.r*.34,'#59717b');disc(c,0,0,2,'#ffce76');return;
  }
  if (b.kind==='cab') {
    poly(c,[-20,8,-15,-9,9,-10,20,6,20,9],'#e79041',ink,2);
    poly(c,[-14,3,-11,-6,-3,-6,-3,3],'#497282',ink,1);
    poly(c,[0,3,0,-6,8,-6,15,3],'#96e2df',ink,1);
    line(c,[-14,-10,9,-11],'#fff0ad',3);return;
  }
  poly(c,[-39,-8,-23,-8,-19,-4,12,-6,31,-8,39,-3,36,7,-31,9,-39,4],'#eb7e38',ink,2.6);
  poly(c,[-37,-6,-29,-6,-28,-15,-34,-15],'#67616b',ink,1.6);
  stripe(c,-34,-3,17,8,'#2d4451','#73c5c2',8);
  rect(c,-13,-5,23,12,'#ffedbd');label(c,'07',-2,1.5,12,ink,true);
  rect(c,29,-5,8,5,'#fff6b9');rect(c,-39,2,5,4,'#fc5c57');
  line(c,[-31,8,30,7],'#554049',3);
}

export function drawPart(c,b) {
  c.save();c.translate(b.x,b.y);c.rotate(b.angle||0);
  if (b.squash) c.scale(1+b.squash,1-b.squash);
  const {kind,w,h,r}=b;
  if (kind==='crate'||kind==='plank') timber(c,w,h,kind==='crate',b.serial||1);
  if (kind==='steel') steel(c,w,h);
  if (kind==='tnt') charge(c,w,h,!!b.fuse);
  if (kind==='car'||kind==='wheel'||kind==='cab') rallyPart(c,b);
  if (kind==='gold'||kind==='wrecker'||kind==='ball') roundMetal(c,r,kind==='gold',kind==='ball');
  if (kind==='bomb') {
    roundMetal(c,r,false,true);rect(c,-4,-r-4,8,5,ink);
    line(c,[0,-r-4,2,-r-10,7,-r-12,10,-r-8],'#ddbe8d',2);
    flare(c,10,-r-8,b.fuse?8:4,'#ffe499');label(c,'✷',0,1,17,cream);
  }
  if (kind==='domino') {
    boxFace(c,w,h,(b.index||0)%2?'#55a9b0':'#f2c078','#ffe8aa','#625462');
    rect(c,-w/2+2,-h/2+3,w-4,4,'#fff0c1');rect(c,-w/2+2,0,w-4,1,ink);
    for(let i=0;i<3;i++) disc(c,0,(i-1)*12-4,1.6,'#364454');
  }
  c.restore();
}

export function toolIcon(canvas,kind) {
  canvas.width=80;canvas.height=80;
  const c=canvas.getContext('2d');c.translate(40,41);c.lineJoin='round';
  if(kind==='drag') {
    c.scale(1.8,1.8);poly(c,[-10,-14,13,1,3,4,9,13,3,16,-3,6,-9,13],'#ffe19c',ink,1.6);
  } else if(kind==='eraser') {
    c.rotate(-.65);boxFace(c,48,25,'#ef9881','#ffd4aa','#ab6062');rect(c,-22,-11,16,22,'#94c5c8');
  } else if(kind==='car') {
    const body={x:0,y:0,angle:-.13};c.rotate(-.08);c.scale(.91,.91);
    for(const [k,x,y] of [['cab',1,-14],['car',0,0],['wheel',-25,9],['wheel',25,9]])
      drawPart(c,{...body,...parts[k],kind:k,x,y});
  } else {
    const scale=kind==='steel'||kind==='plank'?.61:kind==='wrecker'?.87:1.47;
    c.scale(scale,scale);drawPart(c,{...parts[kind],kind,x:0,y:0,angle:kind==='steel'||kind==='plank'?-.52:0});
  }
}

function sunset(c,left,top,width,height,drift) {
  const sky=c.createLinearGradient(0,-65,0,472);
  for(const [stop,col] of [[0,'#202545'],[.28,'#50446a'],[.50,'#ac657d'],[.7,'#f48b62'],[.87,'#ffb55f'],[1,'#ffd68a']]) sky.addColorStop(stop,col);
  rect(c,left,top,width,height,sky);
  const rng=seeded(7409);
  for(let i=0;i<78;i++) {
    const x=rng()*1700-350,y=rng()*244-125;
    if(i%9===0) flare(c,x,y,1.9,'#f9d7ad');
    else disc(c,x,y,.4+rng()*.6,'#d8b9c4');
  }
  const sx=706,sy=305,sr=80;
  const glow=c.createRadialGradient(sx,sy,40,sx,sy,178);
  glow.addColorStop(0,'#ffd48b83');glow.addColorStop(1,'#ffbc7b00');
  disc(c,sx,sy,178,glow);
  c.save();c.beginPath();c.arc(sx,sy,sr,0,TAU);c.clip();
  const sun=c.createLinearGradient(0,sy-sr,0,sy+sr);
  sun.addColorStop(0,'#fff4c2');sun.addColorStop(1,'#ffd279');
  rect(c,sx-sr,sy-sr,sr*2,sr*2,sun);
  for(let i=0;i<7;i++) rect(c,sx-sr,sy+13+i*9,sr*2,1+i*.65,'#fba76c');
  c.restore();
  // Horizontal wind scuds, each with a lit underside and a torn trailing edge.
  for(let i=0;i<36;i++) {
    const x=rng()*1610-320+Math.sin(drift*.03+i)*7,y=48+rng()*276,w=19+rng()*109;
    const high=y<170;
    poly(c,[x,y,x+w*.22,y-1,x+w*.36,y-4,x+w*.56,y-4,x+w*.66,y-7,x+w*.83,y-6,x+w*.77,y-3,x+w,y-2,x+w*.86,y+1,x+w*.13,y+2],
      high?'#9a718d88':'#dd8d8299');
    rect(c,x+w*.15,y+3,w*.57,.9,high?'#dc9e9d99':'#ffc18a');
  }
  for(let layer=0;layer<3;layer++) {
    const base=layer===0?382:layer===1?421:465;
    const tone=['#b47781','#926a80','#695770'][layer], face=['#c28b88','#a87986','#785f76'][layer];
    const xs=[];
    let x=-450;
    while(x<1490) {
      const h=13+rng()*(layer===0?67:54),w=35+rng()*72;
      xs.push(x,base+rng()*12,x+w*.45,base-h+8,x+w*.56,base-h,x+w*.68,base-h+11);
      x+=w;
    }
    const shift=Math.sin(drift*.025)*layer*2;
    c.save();c.translate(shift,0);
    poly(c,[...xs,1500,600,-500,600],tone);
    for(let n=4;n<xs.length-4;n+=8) {
      const px=xs[n],py=xs[n+1];
      poly(c,[px,py,px+9,py+10,px+30,base+6,px+9,base-4,px+15,base,px-5,py+15],face);
    }
    c.restore();
  }
  // The old furnaces give the horizon a different silhouette from the live yard.
  for(const [x,y,s] of [[-43,430,.8],[31,409,.64],[458,455,.65],[793,423,.88],[874,413,.65],[1003,440,.9]]) {
    c.save();c.translate(x,y);c.scale(s,s);
    for(let i=0;i<2;i++) {
      const cx=i*16,h=53-i*15;
      poly(c,[cx-4,20,cx-2,-h,cx+3,-h,cx+6,20],'#736078');
      rect(c,cx-3,-h,7,3,'#b28589');
      for(let j=0;j<3;j++) rect(c,cx-2,-h+11+j*9,6,2,'#9c7785');
      for(let j=0;j<5;j++) ellipse(c,cx+3+j*7,-h-5-j*2.4,6+j*2.2,2+j*.6,'#ad839373');
    }
    poly(c,[-16,60,-16,0,-7,-9,28,-9,36,-1,42,-1,42,60],'#69596f');
    for(let i=0;i<5;i++) rect(c,-10+i*9,7,4,6,i%3?'#bd8d87':'#f2b786');
    c.restore();
  }
  for(let x=-200;x<1200;x+=48) {
    rect(c,x,473,2,27,'#514659');line(c,[x,475,x+48,480,x+48,477],'#776173',1);
    line(c,[x,481,x+48,486],'#776173',1);
  }
}

function girder(c,x1,y1,x2,y2,thick,tip,sections,primary,highlight) {
  const dx=x2-x1,dy=y2-y1,len=Math.hypot(dx,dy),ang=Math.atan2(dy,dx);
  c.save();c.translate(x1,y1);c.rotate(ang);
  for(let i=0;i<sections;i++) {
    const t=i/sections,u=(i+1)/sections;
    const h=thick+(tip-thick)*t,k=thick+(tip-thick)*u;
    const a=[t*len,-h/2,u*len,k/2],b=[t*len,h/2,u*len,-k/2];
    line(c,a,'#554047',4);line(c,b,primary,3.8);line(c,b,highlight,1);
  }
  for(const side of [-1,1]) {
    line(c,[0,side*thick/2,len,side*tip/2],ink,6);
    line(c,[0,side*thick/2,len,side*tip/2],primary,4);
    line(c,[0,side*thick/2-1.4,len,side*tip/2-1.4],highlight,1);
    for(let i=0;i<=sections;i++) {const t=i/sections;bolt(c,t*len,side*(thick+(tip-thick)*t)/2,1.1);}
  }
  c.restore();
}

function crawlerCrane(c) {
  // Backstay, A-frame, main lattice boom and machinery house share two bearings.
  line(c,[110,452,111,313,424,92],'#36313e',2);
  line(c,[116,450,117,316,424,95],'#6d5354',1.3);
  line(c,[118,318,225,394],'#493d49',2.4);
  girder(c,131,447,113,315,19,7,8,'#846761','#d99973');
  for(let i=0;i<2;i++) line(c,[110+i*4,316,86+i*4,453],'#524250',1.8);
  girder(c,178,448,424,92,36,10,16,'#ce8751','#ffcf83');
  c.save();c.translate(269,314);c.rotate(-.967);
  poly(c,[-26,-11,30,-11,30,11,-26,11],'#344652',ink,2);
  label(c,'TW  /  08',2,1,8,'#f4d293');c.restore();
  disc(c,424,92,10,ink);disc(c,424,92,7,'#dd9959');disc(c,424,92,3,'#554351');
  disc(c,113,315,4,ink);
  c.save();c.translate(147,458);
  poly(c,[-67,19,-61,10,41,10,58,18,57,30,48,37,-57,37,-67,30],'#343745',ink,3);
  for(let i=0;i<7;i++) {disc(c,-53+i*16,24,8,'#766e6a');disc(c,-53+i*16,24,5,'#454754');bolt(c,-53+i*16,24,1.8);}
  for(let i=0;i<13;i++) {rect(c,-59+i*9,12,6,2,'#a59482');rect(c,-58+i*9,32,6,2,'#786e6b');}
  rect(c,-40,2,72,10,'#4c454e');
  poly(c,[-68,1,-68,-24,-57,-34,9,-34,19,-24,34,-23,40,1],'#d89049',ink,3);
  poly(c,[-64,-25,-54,-30,6,-30,13,-24],'#fbc275');
  for(let i=0;i<8;i++) rect(c,-56+i*4,-20,2,10,'#64514e');
  stripe(c,-64,-5,46,7,'#e9ac66','#56474b',12);
  poly(c,[14,0,12,-31,19,-47,40,-47,51,-28,52,-1],'#d89953',ink,3);
  poly(c,[19,-26,22,-42,37,-42,43,-27,42,-19,19,-19],'#73989c',ink,2);
  line(c,[25,-40,22,-29,28,-29,33,-40],'#b2cfbd',2);
  disc(c,32,-11,6,'#584a51');bolt(c,32,-11,2);c.restore();
}

function platform(c,left,right,bottom) {
  rect(c,left,FLOOR,right-left,bottom-FLOOR+10,'#252c36');
  rect(c,left,FLOOR,right-left,4,'#ffe0a0');
  rect(c,left,FLOOR+4,right-left,5,'#9e796a');
  stripe(c,left,FLOOR+9,right-left,5,'#4e4951','#d39c60',20);
  for(let x=Math.floor(left/85)*85;x<right;x+=85) {
    poly(c,[x+1,FLOOR+16,x+83,FLOOR+16,x+78,FLOOR+36,x+68,FLOOR+42,x+11,FLOOR+42,x+3,FLOOR+36],'#343945','#202733',1.5);
    line(c,[x+5,FLOOR+18,x+79,FLOOR+18],'#5a5560',1);
    for(const sx of [x+9,x+74]) bolt(c,sx,FLOOR+22,1.5);
    for(let j=0;j<5;j++) line(c,[x+23+j*8,FLOOR+24,x+18+j*8,FLOOR+33],'#222936',2.6);
  }
  for(const [x,word] of [[72,'RAMP'],[317,'LOAD BAY'],[610,'TOWER'],[837,'FUSE RUN']]) {
    rect(c,x-29,FLOOR+19,58,16,'#3b4149');label(c,word,x,FLOOR+27,8.5,'#dbc9a6');
  }
}
function jumpRamp(c,b) {
  const tip={x:156,y:431};
  poly(c,[-2,FLOOR,tip.x,tip.y,tip.x,FLOOR],'#5f5256',ink,2);
  for(let x=26;x<151;x+=25) {
    const y=FLOOR-(x+8)*.363;
    poly(c,[x,y+4,x+20,y-3,x+20,FLOOR-4],'#353945');
    line(c,[x,y+4,x+20,FLOOR-4],'#e0a26a',2);
  }
  c.save();c.translate(b.x,b.y);c.rotate(b.angle);steel(c,b.w,b.h);stripe(c,-b.w/2,-4,b.w,4,'#e2af64','#4e4b53',12);c.restore();
}
function checkFlag(c,time) {
  const x=948,y=399;
  rect(c,x-1,y-2,3,FLOOR-y+2,'#413f4d');rect(c,x,y,1,FLOOR-y,'#f0c69b');disc(c,x,y-2,3,'#ffd78e');
  for(let i=0;i<6;i++) for(let j=0;j<4;j++) {
    const f=k=>Math.sin(time*2+k*.8)*2.8+k*.5;
    poly(c,[x+i*4,y+j*4+f(i),x+(i+1)*4,y+j*4+f(i+1),x+(i+1)*4,y+(j+1)*4+f(i+1),x+i*4,y+(j+1)*4+f(i)],(i+j)%2?'#4a4350':'#f6d8a0');
  }
}
function goldBeacon(c,b,time,claimed,labelLeft,cover) {
  const {x,y,r}=b;
  const halo=r*(cover?4.1:3);
  const glow=c.createRadialGradient(x,y,r*.4,x,y,halo);
  glow.addColorStop(0,cover?'#ffe88fe8':'#ffdc7299');glow.addColorStop(.5,cover?'#ffc94778':'#ffcd494a');glow.addColorStop(1,'#ffd34e00');
  disc(c,x,y,halo,glow);
  for(let i=0;i<12;i++) {
    const a=i*TAU/12+time*.16,u=Math.cos(a),v=Math.sin(a);
    const tip=cover?(i%3===0?56:43):(i%3===0?41:34);
    line(c,[x+u*30,y+v*30,x+u*tip,y+v*tip],cover?'#fff3ad':'#ffe19b',cover?2.2:1.5);
  }
  flare(c,x+r*.81,y-r*.83,7,'#fffbc3');
  if(!claimed || labelLeft) {
    const side=labelLeft?-1:1, ty=y-51;
    line(c,[x+side*15,y-24,x+side*33,ty,x+side*131,ty],'#ffdb7b',1.2);
    rect(c,labelLeft?x-134:x+49,ty-14,85,14,'#3b3345');
    label(c,'GOLDEN BALL',x+side*91,ty-6,9,'#ffdf82');
  }
}
function cableAndTrail(c,g) {
  if (!g.world.bodies.includes(g.wrecker)) return;
  const {x,y}=g.wrecker,p=g.pivot,dx=x-p.x,dy=y-p.y,d=Math.hypot(dx,dy);
  if(g.trail.length>2) {
    for(let i=1;i<g.trail.length;i++) {
      const a=g.trail[i-1],b=g.trail[i];c.globalAlpha=i/g.trail.length*.67;
      for(const k of [-.58,0,.64]) line(c,[a.x,a.y+k*32,b.x,b.y+k*32],k?'#ffe3a3':'#e0c5ad',k?1.7:3);
    }
    c.globalAlpha=1;
  }
  c.save();c.translate(p.x,p.y);c.rotate(Math.atan2(dy,dx)-Math.PI/2);
  line(c,[0,0,0,d-26],'#332f3c',4.5);
  for(let z=9;z<d-39;z+=8) line(c,[-1.6,z,1.7,z-3],'#a69b96',1.5);
  poly(c,[-6,d-44,5,d-44,8,d-35,5,d-31,-4,d-31,-8,d-35],'#69787d',ink,2);
  c.restore();
}
function blastEffects(c,g) {
  for(const p of g.particles.filter(p=>p.kind==='smoke')) {
    const t=1-p.life/p.total;
    c.globalAlpha=(1-t)*.78;disc(c,p.x,p.y,p.size*(.25+t*1.5),p.color);
  }
  c.globalAlpha=1;
  for(const r of g.rings) {
    const t=r.age/.63,rad=r.size*(.14+.98*Math.sqrt(t)), hot=1-t;
    c.save();c.translate(r.x,r.y);
    c.globalAlpha=hot;
    c.strokeStyle='#fff0ad';c.lineWidth=1+hot*3;c.beginPath();c.arc(0,0,rad,0,TAU);c.stroke();
    c.strokeStyle='#ffd185';c.lineWidth=1;c.beginPath();c.arc(0,0,rad+5,.2,4.68);c.stroke();
    const glow=c.createRadialGradient(0,0,0,0,0,rad);
    glow.addColorStop(0,'#ffba5288');glow.addColorStop(1,'#ff905400');disc(c,0,0,rad,glow);
    const flame=r.size*(.16+.27*Math.sin(Math.min(1,t*1.6)*Math.PI))*(1-t*.36);
    for(let layer=0;layer<3;layer++) {
      const pts=[];
      for(let i=0;i<36;i++) {
        const a=i*TAU/36+.11*layer;
        const len=flame*(i%2===0?1.04+.40*Math.sin(i*4.5):.51+.08*Math.cos(i*3))*(1-layer*.22);
        pts.push(Math.cos(a)*len,Math.sin(a)*len);
      }
      poly(c,pts,['#ec6042','#ffb741','#fff2a4'][layer]);
    }
    c.restore();
  }
  for(const p of g.particles) {
    if(p.kind==='smoke') continue;
    c.save();c.globalAlpha=Math.min(1,p.life*4);c.translate(p.x,p.y);
    if(p.kind==='spark') line(c,[0,0,-p.vx*.027,-p.vy*.027],p.color,p.size*.63);
    else {c.rotate(p.a);rect(c,-p.size,-p.size*.35,p.size*2,p.size*.8,p.color);}
    c.restore();
  }
}

export class YardCamera {
  constructor(canvas) {
    this.canvas=canvas;this.ctx=canvas.getContext('2d',{alpha:false});
    const tile=document.createElement('canvas');tile.width=tile.height=112;
    const tc=tile.getContext('2d'),rng=seeded(831);
    for(let i=0;i<2400;i++) rect(tc,rng()*112,rng()*112,1,1,i%2?'#392a4330':'#ffe3ae25');
    this.grain=this.ctx.createPattern(tile,'repeat');
  }
  resize(frame='') {
    const {width:w,height:h}=this.canvas.getBoundingClientRect(),dpr=Math.min(devicePixelRatio||1,2);
    const cw=Math.round(w*dpr),ch=Math.round(h*dpr);
    if(this.canvas.width!==cw||this.canvas.height!==ch) {this.canvas.width=cw;this.canvas.height=ch;}
    this.w=w;this.h=h;this.dpr=dpr;
    this.frame=frame;
    const result=frame==='result';
    this.scale=Math.min(w/(result?877:978),h/(result?493:545));
    const focus=result?495:480;
    this.ox=w/2-focus*this.scale;
    this.oy=h-(FLOOR+42)*this.scale-Math.max(0,h/this.scale-625)*this.scale*.25;
  }
  point(e) {
    const b=this.canvas.getBoundingClientRect();
    return {x:(e.clientX-b.left-this.ox)/this.scale,y:(e.clientY-b.top-this.oy)/this.scale};
  }
  draw(g,slow=false,preview=null) {
    const c=this.ctx,d=this.dpr,s=this.scale;
    const shakeX=Math.sin(g.time*91)*g.shake,shakeY=Math.cos(g.time*126)*g.shake*.55;
    c.setTransform(s*d,0,0,s*d,(this.ox+shakeX)*d,(this.oy+shakeY)*d);
    c.lineJoin='round';c.lineCap='round';
    const left=-this.ox/s-20,top=-this.oy/s-20,right=left+this.w/s+40,bottom=top+this.h/s+40;
    sunset(c,left,top,right-left,bottom-top,g.time);
    crawlerCrane(c);checkFlag(c,g.time);
    platform(c,left,right,bottom);jumpRamp(c,g.ramp);
    for(const mark of g.scorches) ellipse(c,mark.x,FLOOR+2,mark.size,4,'#554042aa');
    for(const b of g.world.bodies) if(!b.fixed && b.y>FLOOR-75) {
      const a=clamp((b.y-FLOOR+80)/95,0,.52);c.globalAlpha=a;
      ellipse(c,b.x+3,FLOOR,b.ex*1.02+2,2.6,'#392f3e');
    }
    c.globalAlpha=1;
    cableAndTrail(c,g);
    if(this.frame==='collapse' && g.goldTrail) {
      for(const [i,p] of g.goldTrail.entries()) {
        const q=g.goldTrail[i+1] || g.gold,t=(i+1)/g.goldTrail.length;
        c.globalAlpha=t*.76;
        line(c,[p.x,p.y,q.x,q.y],'#ffbb40',2+13*t);
        line(c,[p.x,p.y,q.x,q.y],'#fff1a6',1+3*t);
        if(i%3===0) flare(c,p.x-9,p.y+2,2+2*t,'#ffdf7c');
      }
      c.globalAlpha=1;
    }
    if(g.world.bodies.includes(g.gold)) goldBeacon(c,g.gold,g.time,g.missions[0],this.frame==='collapse',this.frame==='cover');
    if(g.carTrail) {
      for(const [i,p] of g.carTrail.entries()) {
        if(!i)continue;
        const q=g.carTrail[i-1];c.globalAlpha=i/g.carTrail.length*.74;
        for(const dy of [-9,2,12]) line(c,[q.x-21,q.y+dy,p.x-21,p.y+dy],dy===2?'#fff0ad':'#ffc976',dy===2?2.4:1.1);
      }
      c.globalAlpha=1;
    }
    for(const b of g.world.bodies) if(!b.fixed) drawPart(c,b);
    blastEffects(c,g);
    if(g.hand) {
      const {b,x,y,local}=g.hand,q=rotate(local.x,local.y,b.angle);
      line(c,[x,y,b.x+q.x,b.y+q.y],'#fff3b5',2);
      disc(c,b.x+q.x,b.y+q.y,3,'#fff2b9');
    }
    if(preview && parts[preview.kind]) {
      c.globalAlpha=.58;drawPart(c,{...parts[preview.kind],...preview});c.globalAlpha=1;
    }
    for(const n of g.numbers) {
      const y=n.y-n.age*39;
      c.globalAlpha=Math.min(1,(.9-n.age)*4);
      c.font=n.gold?'italic 900 25px Arial':'italic 900 19px Arial';c.textAlign='center';c.textBaseline='middle';c.lineWidth=n.gold?4.5:3.5;c.strokeStyle=ink;
      c.strokeText(n.label,n.x,y);c.fillStyle=n.gold?'#ffcf51':'#fff1ad';c.fillText(n.label,n.x,y);
    }
    c.globalAlpha=1;c.setTransform(d,0,0,d,0,0);
    if(slow) rect(c,0,0,this.w,this.h,'#537cc01b');
    rect(c,0,0,this.w,this.h,this.grain);
  }
}
