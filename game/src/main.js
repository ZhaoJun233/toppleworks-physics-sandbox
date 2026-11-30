import { PhysicsYard, STEP, clamp } from './engine.js';
import { FoundryGame, YardCamera, FLOOR, rack, toolIcon } from './game.js';

const query = new URLSearchParams(location.search);
const seed = Number(query.get('seed') || 1) >>> 0;
const byId = id => document.getElementById(id);
const canvas = byId('yard');
const camera = new YardCamera(canvas);
const starMarks = [500,1500,3000];
const gravityModes = [['Earth',800],['Moon',133],['Zero',0]];
let game = new FoundryGame(seed);
let shot = ['cover','collapse','vehicle','result'].includes(query.get('shot')) ? query.get('shot') : '';
let selected = 0, gravity = 0, paused = false, slow = false;
let pointer = null, held = null, accumulator = 0, lastFrame = 0;

function advanceFixed(steps, afterStep) {
  for(let i=0;i<steps;i++) { game.step();afterStep?.(i); }
}

function swingAtTower() {
  const b=game.wrecker, length=game.cable.length, angle=-.52;
  b.x=game.pivot.x+length*Math.sin(angle);
  b.y=game.pivot.y+length*Math.cos(angle);
  b.vx=430*Math.cos(angle);b.vy=-430*Math.sin(angle);
  advanceFixed(46);
}

function tiltStoreys() {
  for(const b of [...game.tower,game.gold]) {
    const distance=FLOOR-b.y;
    b.x+=distance**1.5*.0037;
    b.angle+=.023+(distance/320)*.065;
    b.updateBounds();
  }
}

function stageCover() {
  tiltStoreys();
  swingAtTower();
  const support=game.tower.find(b=>b.floor===0 && b.kind==='crate');
  const loose=game.spawn('crate',support.x-45,FLOOR-20,{asleep:true});
  for(const [b,tilt] of [[support,-.17],[loose,.24]]) {
    b.angle=tilt;
    b.updateBounds();
    b.y=FLOOR-b.ey;
  }
  const ball=game.wrecker, x=ball.x+ball.r*.94, y=ball.y-ball.r*.32;
  const first=game.particles.length;
  game.burst(x,y,30,'spark');
  for(const p of game.particles.slice(first)) {
    const travel=.017+game.rng()*.065;
    p.x+=p.vx*travel;
    p.y+=p.vy*travel;
  }
}

function stageFallingGold() {
  // Advance the payload's free flight separately to hold the blast at its peak.
  const flight=new PhysicsYard(), ball=game.gold;
  flight.gravity=game.world.gravity;
  flight.bodies.push(ball);
  Object.assign(ball,{x:ball.start.x,y:ball.start.y,vx:224,vy:-52,spin:2.5});
  ball.wake();
  game.goldTrail=[];
  for(let i=0;i<94;i++) {
    flight.step();
    if(i>=63 && i%3===0) game.goldTrail.push({x:ball.x,y:ball.y});
  }
  game.missions[0]=ball.y-ball.start.y>=200;
  game.numbers.push({x:ball.x+55,y:ball.y-12,label:'+500',age:0,gold:true});
}

function stageCollapse() {
  swingAtTower();
  const charge=game.tower.find(b=>b.floor===2 && b.kind==='tnt');
  game.prime(charge,0);
  for(const b of [...game.tower,game.gold]) {
    const h=(FLOOR-b.y)/324;
    if(h<.3) continue;
    b.wake();b.vx=200*h;b.vy=-90*h;b.spin=h*1.38;
  }
  advanceFixed(30);
  game.score=1240;game.combo=6;game.lastTopple=game.time;
  game.banners=[];game.missions=[false,false,false];game.numbers=[];
  for(const [x,y,n] of [[578,284,100],[710,330,60],[621,434,50]]) game.popup(x,y,'+'+n);
  stageFallingGold();
}

function stageJump() {
  for(const b of game.world.bodies.filter(b=>b.group===game.car.group)) {
    b.x+=45;b.y-=37;b.vx=465;b.vy=-319;b.wake();
  }
  game.carTrail=[];
  for(const [i,b] of game.dominoes.entries()) {
    b.x=386+i*17;b.start.x=b.x;
  }
  const first=game.dominoes[0];
  first.wake();first.spin=4.9;first.vx=81;
  advanceFixed(63,i=>{
    if(i%3===0) game.carTrail.push({x:game.car.x,y:game.car.y});
  });
  game.banners=[];game.numbers=[];
}

function stageAftermath() {
  game.detonate();
  advanceFixed(810);
  // The award frame keeps the recovered payload clear of the debris pile.
  const gold=game.gold;
  gold.x=465;gold.y=FLOOR-gold.r;gold.vx=gold.vy=gold.spin=0;gold.asleep=true;
  advanceFixed(4);
  game.missions=[true,true,true];game.score=3250;game.combo=0;game.numbers=[];
  game.banners=[{title:'DEMOLITION COMPLETE',sub:'SUNSET FOUNDRY  /  ALL MISSIONS CLEARED',left:4}];
  for(const x of [340,470,595,690]) game.burst(x,255+game.rng()*55,22,'confetti');
  for(let i=0;i<38;i++) game.stepEffects();
}

function setUpShot() {
  if(shot==='cover') stageCover();
  if(shot==='collapse') stageCollapse();
  if(shot==='vehicle') stageJump();
  if(shot==='result') stageAftermath();
  const captions={cover:'FREE BUILD',collapse:'CHAIN REACTION',vehicle:'RAMP TRIAL',result:'YARD CLEARED'};
  byId('zone').textContent=captions[shot] || 'FREE BUILD';
}

function selectTool(index) {
  selected=index;
  for(const [i,el] of [...byId('tools').children].entries()) el.setAttribute('aria-pressed',String(i===index));
  byId('tool-status').textContent=rack[index][1];
  byId('hint').textContent=rack[index][2];
  canvas.style.cursor=index===0?'grab':index===9?'cell':'crosshair';
}

for(const [i,[kind,name,help]] of rack.entries()) {
  const button=document.createElement('button'),icon=document.createElement('canvas');
  const title=document.createElement('span'),key=document.createElement('span');
  title.textContent=name;key.textContent=(i+1)%10;key.className='tool-key';
  button.className='tool';button.title=help;button.setAttribute('aria-label',name+' ('+key.textContent+')');
  icon.setAttribute('aria-hidden','true');toolIcon(icon,kind);
  button.append(icon,title,key);byId('tools').append(button);
  button.onclick=()=>{leaveShot();selectTool(i);};
}
selectTool(0);

function syncHud() {
  const pretty=game.score.toLocaleString('en-US');
  byId('score').textContent=byId('mission-score').textContent=pretty;
  const stars=byId('stars');
  for(const [i,el] of [...stars.children].entries()) {
    const on=game.score>=starMarks[i];el.classList.toggle('lit',on);el.textContent=on?'★':'☆';
    el.title=starMarks[i].toLocaleString('en-US')+' points';
  }
  stars.setAttribute('aria-label',starMarks.filter(v=>game.score>=v).length+' of 3 stars');
  byId('object-count').textContent=game.world.bodies.filter(b=>!b.fixed).length;
  byId('mission-count').textContent=game.missions.filter(Boolean).length+' / 3';
  document.querySelectorAll('.mission li').forEach((el,i)=>{
    el.classList.toggle('done',game.missions[i]);el.firstElementChild.textContent=game.missions[i]?'✓':'';
  });
  byId('combo').hidden=game.combo<2;
  byId('combo').style.marginTop=shot==='collapse'?'10px':'';
  byId('combo').textContent='COMBO ×'+game.combo;
  const banner=game.banners[0];
  byId('banner').hidden=!banner;
  if(banner) {byId('banner-label').textContent=banner.sub;byId('banner-title').textContent=banner.title.toUpperCase();}
  byId('pause').setAttribute('aria-pressed',String(paused));byId('slow').setAttribute('aria-pressed',String(slow));
  byId('pause').firstChild.nodeValue=paused?'Resume ':'Pause ';
  byId('gravity').textContent='↓ '+gravityModes[gravity][0];
  byId('clock').textContent=paused?'Ⅱ PAUSED':slow||game.slowTime>0?'◷ SLOW MOTION   /   0.35×':'● LIVE   /   1.00×';
}

function redraw() {
  camera.resize(shot);
  const preview=pointer && selected>0 && selected<9 && !shot ? {kind:rack[selected][0],...pointer}:null;
  camera.draw(game,slow||game.slowTime>0,preview);
  syncHud();
}
function leaveShot() {
  if(!shot)return;
  shot='';window.__shotReady=false;
  lastFrame=0;accumulator=0;byId('zone').textContent='FREE BUILD';
  camera.resize();requestAnimationFrame(frame);
}
function reset() {
  leaveShot();game=new FoundryGame(seed);accumulator=0;slow=false;paused=false;gravity=0;
  pointer=held=null;selectTool(0);redraw();
}
byId('reset').onclick=reset;
byId('gravity').onclick=()=>{
  leaveShot();gravity=(gravity+1)%gravityModes.length;
  game.world.gravity=gravityModes[gravity][1];syncHud();
};
byId('detonate').onclick=()=>{leaveShot();game.detonate();};
byId('pause').onclick=()=>{leaveShot();paused=!paused;accumulator=0;syncHud();};
byId('slow').onclick=()=>{leaveShot();slow=!slow;syncHud();};
window.addEventListener('keydown',e=>{
  if(e.altKey||e.ctrlKey||e.metaKey||e.repeat)return;
  const keys={' ':'pause',s:'slow',d:'detonate',r:'reset'},key=e.key.toLowerCase();
  if(/^\d$/.test(key)) {leaveShot();selectTool((Number(key)+9)%10);}
  else if(keys[key]) {e.preventDefault();byId(keys[key]).click();}
});

canvas.addEventListener('pointerdown',e=>{
  if(e.button!==0||held)return;
  leaveShot();const p=camera.point(e),b=game.pick(p.x,p.y);pointer=p;
  held={id:e.pointerId,start:p,prev:p,when:e.timeStamp,dx:0,dy:0,travel:0,b};
  canvas.setPointerCapture(e.pointerId);
  if(selected===0) game.grab(b,p.x,p.y);
  else if(selected===9) game.erase(b);
  else game.spawn(rack[selected][0],p.x,Math.min(p.y,FLOOR-16));
  redraw();
});
canvas.addEventListener('pointermove',e=>{
  pointer=camera.point(e);
  if(!held||held.id!==e.pointerId)return;
  const dt=Math.max(.008,(e.timeStamp-held.when)/1000);
  held.dx=clamp((pointer.x-held.prev.x)/dt,-1250,1250);
  held.dy=clamp((pointer.y-held.prev.y)/dt,-1250,1250);
  held.when=e.timeStamp;held.prev=pointer;
  held.travel=Math.max(held.travel,Math.hypot(pointer.x-held.start.x,pointer.y-held.start.y));
  if(game.hand) Object.assign(game.hand,pointer);
  if(selected===9) game.erase(game.pick(pointer.x,pointer.y));
});
function endPointer(e) {
  if(!held||held.id!==e.pointerId)return;
  if(game.hand && e.type==='pointerup') {
    const b=game.hand.b;
    if(held.travel<5) game.prime(b);
    else if(e.timeStamp-held.when<85) {
      b.vx=.55*b.vx+.65*held.dx;b.vy=.55*b.vy+.65*held.dy;
    }
  }
  game.release();held=null;
  if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);
}
canvas.addEventListener('pointerup',endPointer);
canvas.addEventListener('pointercancel',endPointer);
canvas.addEventListener('pointerleave',()=>{if(!held)pointer=null;});
window.addEventListener('blur',()=>{game.release();held=pointer=null;accumulator=0;lastFrame=0;});
window.addEventListener('resize',redraw);

function frame(now) {
  if(shot)return;
  const elapsed=lastFrame?Math.min(.06,(now-lastFrame)/1000):0;lastFrame=now;
  if(!paused) {
    game.slowTime=Math.max(0,game.slowTime-elapsed);
    if(game.hitstop>0) game.hitstop=Math.max(0,game.hitstop-elapsed);
    else {
      accumulator+=elapsed*(slow||game.slowTime>0?.35:1);
      while(accumulator>=STEP && game.hitstop<=0) {game.step();accumulator-=STEP;}
    }
  }
  redraw();requestAnimationFrame(frame);
}

if(shot) {
  setUpShot();redraw();window.__shotReady=true;
} else {
  redraw();requestAnimationFrame(frame);
}
