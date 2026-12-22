'use strict';
/* ============================================================
   CSIGA — six friends, six cities, six missions.
   Canvas engine + DOM overlays. No dependencies.
   ============================================================ */

// ---------------- helpers ----------------
const $ = s => document.querySelector(s);
const clamp = (v, a, b) => v < a ? a : (v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a, b) => a + Math.random() * (b - a);
const pick = arr => arr[(Math.random() * arr.length) | 0];
const dist = (x1, y1, x2, y2) => Math.hypot(x2 - x1, y2 - y1);

function mulberry32(seed) {
  let t = seed >>> 0;
  return function () {
    t += 0x6D2B79F5;
    let r = Math.imul(t ^ (t >>> 15), t | 1);
    r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

// Does segment A->B pass within radius r of point C? (swept collision)
function segHitCircle(ax, ay, bx, by, cx, cy, r) {
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((cx - ax) * dx + (cy - ay) * dy) / len2;
  t = clamp(t, 0, 1);
  const px = ax + dx * t, py = ay + dy * t;
  const ddx = cx - px, ddy = cy - py;
  return ddx * ddx + ddy * ddy <= r * r;
}

// Does segment A->B intersect an AABB? (slab method, expanded by r)
function segHitRect(ax, ay, bx, by, rx, ry, rw, rh, r) {
  rx -= r; ry -= r; rw += 2 * r; rh += 2 * r;
  const dx = bx - ax, dy = by - ay;
  let t0 = 0, t1 = 1;
  if (dx === 0) { if (ax < rx || ax > rx + rw) return false; }
  else {
    let ta = (rx - ax) / dx, tb = (rx + rw - ax) / dx;
    if (ta > tb) { const s = ta; ta = tb; tb = s; }
    t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
    if (t0 > t1) return false;
  }
  if (dy === 0) { if (ay < ry || ay > ry + rh) return false; }
  else {
    let ta = (ry - ay) / dy, tb = (ry + rh - ay) / dy;
    if (ta > tb) { const s = ta; ta = tb; tb = s; }
    t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
    if (t0 > t1) return false;
  }
  return true;
}

function rectOverlap(ax, ay, aw, ah, bx, by, bw, bh) {
  return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
}

// ---------------- data ----------------
const DIFFS = {
  beginner:     { enemies: 3, projSpeed: 250, maxShooters: 1 },
  intermediate: { enemies: 4, projSpeed: 380, maxShooters: 1 },
  expert:       { enemies: 5, projSpeed: 540, maxShooters: 2 },
};
let difficulty = DIFFS.beginner;

const CHARS = [
  { id: 'adriano', name: 'Adriano', location: 'Szeged', theme: 'city',
    objective: 'Buy a csiga at the supermarket', weapon: 'Snails', weaponColor: '#9ccc65',
    enemyName: 'Shoppers', color: '#e5533c', accent: '#ffd54f', levelW: 3600 },
  { id: 'pali', name: 'Pali', location: 'Forest', theme: 'forest',
    objective: 'Reach and defend his wooden house', weapon: 'Anti-pesticide', weaponColor: '#69f0ae',
    enemyName: 'Ants', color: '#43a047', accent: '#8d6e63', levelW: 3300 },
  { id: 'attis', name: 'Attis', location: 'Residential area', theme: 'residential',
    objective: 'Reach his flat safely', weapon: 'Clothes', weaponColor: '#f48fb1',
    enemyName: 'Distractions', color: '#26a69a', accent: '#ff7043', levelW: 3300 },
  { id: 'gyurka', name: 'Gyurka', location: 'Mercedes factory', theme: 'factory',
    objective: 'Reach his office', weapon: 'Wrenches', weaponColor: '#b0bec5',
    enemyName: 'Workers', color: '#5c6bc0', accent: '#cfd8dc', levelW: 3700 },
  { id: 'miki', name: 'Miki', location: 'Switzerland', theme: 'alps',
    objective: 'Reach his luxury-car garage', weapon: 'Banknotes', weaponColor: '#ffd740',
    enemyName: 'Flying sweets & bottles', color: '#8d6e63', accent: '#eceff1', levelW: 3500 },
  { id: 'sanyi', name: 'Sanyi', location: 'Server room', theme: 'server',
    objective: 'Reach the mainframe', weapon: 'Binary code', weaponColor: '#00e676',
    enemyName: 'Colleagues & robots', color: '#00bcd4', accent: '#37474f', levelW: 3400 },
];

const WORLD_H = 980;          // world height in px
const GROUND_TOP = 430;       // walkable band top (feet y)
const GROUND_BOTTOM = 930;    // walkable band bottom (feet y)
const PLAYER_SPEED = 250;
const SHOT_SPEED = 640;

// ---------------- global state ----------------
let state = 'intro';          // intro | difficulty | playing | ending
let activeIdx = 0;
let prog = CHARS.map(() => ({ score: 0, done: false, world: null }));
let cam = { x: 0, y: 0 };
let viewW = 800, viewH = 600;
let now = 0;                  // game clock (seconds)
let toastTimer = null;
let ending = null;            // ending sequence data

const canvas = $('#game');
const ctx = canvas.getContext('2d');

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  viewW = window.innerWidth;
  viewH = window.innerHeight;
  canvas.width = Math.round(viewW * dpr);
  canvas.height = Math.round(viewH * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

// ---------------- input ----------------
const keys = { left: false, right: false, up: false, down: false, fire: false };
const touchAxis = { x: 0, y: 0, active: false };
let fireHeldTouch = false;

const KEYMAP = {
  ArrowLeft: 'left', a: 'left', A: 'left',
  ArrowRight: 'right', d: 'right', D: 'right',
  ArrowUp: 'up', w: 'up', W: 'up',
  ArrowDown: 'down', s: 'down', S: 'down',
};
window.addEventListener('keydown', e => {
  if (KEYMAP[e.key]) { keys[KEYMAP[e.key]] = true; e.preventDefault(); }
  if (e.code === 'Space') { keys.fire = true; e.preventDefault(); }
});
window.addEventListener('keyup', e => {
  if (KEYMAP[e.key]) keys[KEYMAP[e.key]] = false;
  if (e.code === 'Space') keys.fire = false;
});

// touch controls (mobile only)
const isTouchLayout = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0) ||
  window.matchMedia('(pointer: coarse)').matches;

function setupTouch() {
  const zone = $('#stick-zone'), base = $('#stick-base'), knob = $('#stick-knob');
  let touchId = null, ox = 0, oy = 0;
  zone.addEventListener('touchstart', e => {
    const t = e.changedTouches[0];
    touchId = t.identifier; ox = t.clientX; oy = t.clientY;
    base.style.display = 'block';
    base.style.left = (ox - 55) + 'px';
    base.style.top = (oy - 55) + 'px';
    touchAxis.active = true;
    e.preventDefault();
  }, { passive: false });
  zone.addEventListener('touchmove', e => {
    for (const t of e.changedTouches) {
      if (t.identifier !== touchId) continue;
      let dx = t.clientX - ox, dy = t.clientY - oy;
      const m = Math.hypot(dx, dy), max = 48;
      if (m > max) { dx = dx / m * max; dy = dy / m * max; }
      touchAxis.x = dx / max; touchAxis.y = dy / max;
      knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    }
    e.preventDefault();
  }, { passive: false });
  const end = e => {
    for (const t of e.changedTouches) {
      if (t.identifier !== touchId) continue;
      touchId = null; touchAxis.x = 0; touchAxis.y = 0; touchAxis.active = false;
      base.style.display = 'none';
      knob.style.transform = 'translate(-50%,-50%)';
    }
  };
  zone.addEventListener('touchend', end);
  zone.addEventListener('touchcancel', end);

  const fb = $('#fire-btn');
  fb.addEventListener('touchstart', e => { fireHeldTouch = true; e.preventDefault(); }, { passive: false });
  fb.addEventListener('touchend', e => { fireHeldTouch = false; e.preventDefault(); }, { passive: false });
  fb.addEventListener('touchcancel', () => { fireHeldTouch = false; });
}
if (isTouchLayout) setupTouch();

// ---------------- DOM / screens ----------------
function buildTabs() {
  const wrap = $('#tabs');
  wrap.innerHTML = '';
  CHARS.forEach((c, i) => {
    const b = document.createElement('button');
    b.className = 'tab';
    b.type = 'button';
    b.innerHTML = `<span class="face" style="background:${c.color}">${c.name[0]}</span>` +
      `<span class="tname">${c.name}</span><span class="tstat"></span>`;
    b.addEventListener('click', () => {
      if (state !== 'playing' || prog[i].done) return;
      switchCharacter(i);
    });
    wrap.appendChild(b);
  });
  syncTabs();
}

function syncTabs() {
  const tabs = document.querySelectorAll('.tab');
  tabs.forEach((b, i) => {
    b.classList.toggle('active', i === activeIdx && state === 'playing');
    b.classList.toggle('done', prog[i].done);
    b.querySelector('.tstat').textContent = prog[i].done ? 'Mission Completed' : CHARS[i].location;
  });
  const c = CHARS[activeIdx];
  $('#score-name').textContent = c.name;
  $('#score-val').textContent = prog[activeIdx].score;
}

function buildCharList() {
  const wrap = $('#char-list');
  wrap.innerHTML = '';
  CHARS.forEach(c => {
    const d = document.createElement('div');
    d.className = 'char-card';
    d.innerHTML = `<span class="face" style="background:${c.color}">${c.name[0]}</span>` +
      `<div><b>${c.name}</b> — ${c.location}<span>Goal: ${c.objective}. Weapon: ${c.weapon}. Enemies: ${c.enemyName}.</span></div>`;
    wrap.appendChild(d);
  });
}

function showToast(msg, ms) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add('hidden'), ms);
}

function switchCharacter(i) {
  activeIdx = i;
  if (!prog[i].world) prog[i].world = makeWorld(i);
  const w = prog[i].world;
  // snap camera to the new player
  cam.x = clamp(w.player.x - viewW / 2, 0, Math.max(0, w.W - viewW));
  cam.y = clamp(w.player.y - viewH * 0.6, 0, Math.max(0, WORLD_H - viewH));
  syncTabs();
}

function startGame() {
  $('#intro').classList.add('hidden');
  $('#difficulty').classList.remove('hidden');
  state = 'difficulty';
}

function beginPlay(diffKey) {
  difficulty = DIFFS[diffKey];
  $('#difficulty').classList.add('hidden');
  $('#hud').classList.remove('hidden');
  if (isTouchLayout) $('#touch').classList.remove('hidden');
  state = 'playing';
  switchCharacter(activeIdx);
}

function resetAll() {
  prog = CHARS.map(() => ({ score: 0, done: false, world: null }));
  activeIdx = 0;
  ending = null;
  $('#endui').classList.add('hidden');
  $('#hud').classList.add('hidden');
  $('#touch').classList.add('hidden');
  $('#intro').classList.remove('hidden');
  state = 'intro';
  syncTabs();
}

$('#start-btn').addEventListener('click', startGame);
document.querySelectorAll('.diff-btn').forEach(b =>
  b.addEventListener('click', () => beginPlay(b.dataset.diff)));
$('#restart-btn').addEventListener('click', resetAll);
buildTabs();
buildCharList();

// ---------------- world generation ----------------
function makeWorld(ci) {
  const c = CHARS[ci];
  const W = c.levelW;
  const target = makeTarget(ci, W);
  const w = {
    ci, W, theme: c.theme, target,
    player: { x: 130, y: 760, startX: 130, startY: 760, facing: 1, walk: 0,
              state: 'ok', t: 0, shotCd: 0, invulnUntil: 0 },
    enemies: [], pshots: [], eshots: [], effects: [],
    decor: genDecor(c.theme, W),
    noShootUntil: 0,
    gyorgyi: null, gyorgyiCd: 0, gyorgyiTriggers: 0,
  };
  for (let i = 0; i < difficulty.enemies; i++) {
    w.enemies.push(makeEnemy(w, ci, 700 + i * 520 + rand(-80, 80)));
  }
  return w;
}

function makeTarget(ci, W) {
  // Target is large, sits at the far right end of the level.
  const sizes = {
    adriano: [200, 170], pali: [260, 220], attis: [180, 210],
    gyurka: [190, 210], miki: [280, 190], sanyi: [190, 230],
  };
  const key = CHARS[ci].id;
  const [tw, th] = sizes[key];
  return { x: W - tw - 90, y: GROUND_BOTTOM - th + 26, w: tw, h: th };
}

function makeEnemy(w, ci, x) {
  const theme = CHARS[ci].theme;
  const e = {
    x, baseY: rand(GROUND_TOP + 50, GROUND_BOTTOM - 16), y: 0,
    r: 24, state: 'alive', t: 0, respawn: 0,
    cooldown: rand(1.6, 4.2), fireHold: 0,
    wanderT: rand(0.5, 2), wx: 0, wy: 0,
    kind: 'shopper', fly: false, flyPhase: rand(0, 6.28), toHouse: false, entered: false,
  };
  if (theme === 'city') e.kind = 'shopper';
  else if (theme === 'forest') { e.kind = 'ant'; e.r = 16; if (Math.random() < 0.5) e.toHouse = true; }
  else if (theme === 'residential') e.kind = 'bikini';
  else if (theme === 'factory') e.kind = 'worker';
  else if (theme === 'alps') { e.kind = Math.random() < 0.5 ? 'toblerone' : 'whiskey'; e.fly = true; e.baseY = rand(GROUND_TOP - 200, GROUND_BOTTOM - 140); }
  else if (theme === 'server') e.kind = Math.random() < 0.5 ? 'colleague' : 'robot';
  e.y = e.baseY;
  return e;
}

function respawnEnemy(w, ci, ahead) {
  // Respawn inside the visible gameplay area, never on top of the player.
  for (let tries = 0; tries < 24; tries++) {
    const x = ahead
      ? cam.x + viewW * rand(0.55, 0.95)
      : cam.x + rand(60, viewW - 60);
    const y = rand(GROUND_TOP + 50, GROUND_BOTTOM - 16);
    if (dist(x, y, w.player.x, w.player.y) < 260) continue;
    if (x > w.W - 240) continue; // don't respawn on the target
    const e = makeEnemy(w, ci, x);
    e.baseY = y; e.y = y;
    if (e.fly) e.baseY = rand(GROUND_TOP - 200, GROUND_BOTTOM - 140);
    return e;
  }
  return makeEnemy(w, ci, clamp(w.player.x + viewW * 0.7, 100, w.W - 300));
}

// Decorative scenery. Purely visual: never blocks movement.
function genDecor(theme, W) {
  const rng = mulberry32(theme.length * 1013 + 77);
  const far = [], mid = [], near = [];
  const span = W + 1600;
  if (theme === 'city') {
    for (let x = -400; x < span; x += 150 + rng() * 90)
      far.push({ x, w: 100 + rng() * 70, h: 180 + rng() * 220, hue: rng() });
    for (let x = -300; x < span; x += 220 + rng() * 120)
      mid.push({ x, w: 150 + rng() * 90, h: 150 + rng() * 120, shop: (rng() * 4) | 0 });
    for (let x = 100; x < W; x += 260 + rng() * 200) {
      const k = rng();
      if (k < 0.4) near.push({ kind: 'lamp', x, y: GROUND_TOP + 30 });
      else if (k < 0.6) near.push({ kind: 'hydrant', x, y: GROUND_BOTTOM - 20 });
      else if (k < 0.8) near.push({ kind: 'bench', x, y: GROUND_TOP + 60 + rng() * 300 });
      else near.push({ kind: 'car', x, y: GROUND_BOTTOM - 40 - rng() * 100, hue: rng() });
    }
  } else if (theme === 'forest') {
    for (let x = -400; x < span; x += 90 + rng() * 60)
      far.push({ x, r: 70 + rng() * 60, tone: rng() });
    for (let x = -300; x < span; x += 160 + rng() * 120)
      mid.push({ x, h: 200 + rng() * 160, tone: rng() });
    for (let x = 60; x < W; x += 180 + rng() * 160) {
      const k = rng();
      if (k < 0.45) near.push({ kind: 'bush', x, y: GROUND_TOP + 40 + rng() * 380, r: 18 + rng() * 16 });
      else if (k < 0.7) near.push({ kind: 'mushroom', x, y: GROUND_BOTTOM - 30 - rng() * 120 });
      else near.push({ kind: 'flower', x, y: rand(GROUND_TOP + 40, GROUND_BOTTOM - 20), tone: rng() });
    }
  } else if (theme === 'residential') {
    for (let x = -400; x < span; x += 170 + rng() * 100)
      far.push({ x, w: 120 + rng() * 80, h: 160 + rng() * 160, hue: rng() });
    for (let x = -300; x < span; x += 240 + rng() * 90)
      mid.push({ x, w: 190 + rng() * 60, h: 240 + rng() * 90, floors: 3 + ((rng() * 3) | 0) });
    for (let x = 80; x < W; x += 240 + rng() * 180) {
      const k = rng();
      if (k < 0.4) near.push({ kind: 'hedge', x, y: GROUND_TOP + 50 + rng() * 320 });
      else if (k < 0.65) near.push({ kind: 'bin', x, y: rand(GROUND_TOP + 60, GROUND_BOTTOM - 30) });
      else if (k < 0.85) near.push({ kind: 'lamp', x, y: GROUND_TOP + 30 });
      else near.push({ kind: 'bike', x, y: rand(GROUND_TOP + 80, GROUND_BOTTOM - 40) });
    }
  } else if (theme === 'factory') {
    for (let x = -400; x < span; x += 260 + rng() * 140)
      far.push({ x, w: 200 + rng() * 120, h: 170 + rng() * 130, chimney: rng() < 0.5 });
    for (let x = -300; x < span; x += 200 + rng() * 130)
      mid.push({ x, kind: rng() < 0.5 ? 'machine' : 'conveyor', w: 130 + rng() * 80 });
    for (let x = 120; x < W; x += 300 + rng() * 220) {
      const k = rng();
      if (k < 0.35) near.push({ kind: 'crate', x, y: rand(GROUND_TOP + 60, GROUND_BOTTOM - 30) });
      else if (k < 0.6) near.push({ kind: 'barrel', x, y: rand(GROUND_TOP + 60, GROUND_BOTTOM - 30) });
      else if (k < 0.8) near.push({ kind: 'carpart', x, y: rand(GROUND_TOP + 60, GROUND_BOTTOM - 30) });
      else near.push({ kind: 'toolcart', x, y: rand(GROUND_TOP + 60, GROUND_BOTTOM - 30) });
    }
  } else if (theme === 'alps') {
    for (let x = -500; x < span; x += 240 + rng() * 140)
      far.push({ x, w: 260 + rng() * 200, h: 240 + rng() * 200 });
    for (let x = -300; x < span; x += 170 + rng() * 110)
      mid.push({ x, kind: rng() < 0.6 ? 'pine' : 'chalet', h: 120 + rng() * 90 });
    for (let x = 80; x < W; x += 260 + rng() * 200) {
      const k = rng();
      if (k < 0.4) near.push({ kind: 'rock', x, y: rand(GROUND_TOP + 60, GROUND_BOTTOM - 30), r: 14 + rng() * 14 });
      else if (k < 0.7) near.push({ kind: 'pine', x, y: GROUND_TOP + 40 + rng() * 120, h: 100 + rng() * 60 });
      else near.push({ kind: 'flower', x, y: rand(GROUND_TOP + 40, GROUND_BOTTOM - 20), tone: rng() });
    }
  } else { // server
    for (let x = -400; x < span; x += 120 + rng() * 60)
      far.push({ x, w: 90 + rng() * 40, h: 300 + rng() * 80, leds: (rng() * 8) | 0 });
    for (let x = -300; x < span; x += 150 + rng() * 70)
      mid.push({ x, w: 100 + rng() * 50, leds: (rng() * 10) | 0 });
    for (let x = 100; x < W; x += 320 + rng() * 200) {
      const k = rng();
      if (k < 0.4) near.push({ kind: 'cable', x, y: GROUND_BOTTOM - 24 });
      else if (k < 0.7) near.push({ kind: 'crate', x, y: rand(GROUND_TOP + 80, GROUND_BOTTOM - 40) });
      else near.push({ kind: 'fan', x, y: GROUND_TOP + 40 });
    }
  }
  return { far, mid, near };
}

// ---------------- enemy behaviour ----------------
function updateEnemy(w, ci, e, dt) {
  const p = w.player;
  if (e.state === 'dying') {
    e.t += dt;
    if (e.t > 0.45) { e.state = 'dead'; e.respawn = 3.0; }
    return;
  }
  if (e.state === 'dead') {
    e.respawn -= dt;
    if (e.respawn <= 0) {
      const idx = w.enemies.indexOf(e);
      const ne = respawnEnemy(w, ci, true);
      if (idx >= 0) w.enemies[idx] = ne;
    }
    return;
  }
  if (e.state === 'entered') { // ant slipped into the house
    e.t += dt;
    if (e.t > 0.6) { e.state = 'dead'; e.respawn = 3.0; }
    return;
  }

  // movement
  if (e.fly) {
    e.flyPhase += dt * 2.2;
    const drift = clamp(p.x - e.x, -1, 1);
    e.x += drift * 46 * dt + Math.sin(e.flyPhase * 0.7) * 26 * dt;
    e.y = e.baseY + Math.sin(e.flyPhase) * 54;
  } else if (e.toHouse) {
    // ants that try to enter the house
    const tx = w.target.x + w.target.w / 2;
    const dir = Math.sign(tx - e.x);
    e.x += dir * 62 * dt;
    e.y = e.baseY + Math.sin(now * 6 + e.flyPhase) * 3;
    if (Math.abs(e.x - tx) < 34) { e.state = 'entered'; e.t = 0; }
  } else {
    e.wanderT -= dt;
    if (e.wanderT <= 0) {
      e.wanderT = rand(0.8, 2.4);
      // drift toward the player's lane, plus random wander
      const toward = Math.sign(p.y - e.baseY);
      e.wx = rand(-1, 1) + toward * 0.5;
      e.wy = rand(-0.7, 0.7);
      const m = Math.hypot(e.wx, e.wy) || 1;
      e.wx /= m; e.wy /= m;
    }
    const spd = e.kind === 'ant' ? 88 : 55;
    e.x += e.wx * spd * dt;
    e.baseY = clamp(e.baseY + e.wy * spd * 0.6 * dt, GROUND_TOP + 46, GROUND_BOTTOM - 14);
    e.y = e.baseY;
    e.x = clamp(e.x, 40, w.W - 40);
  }

  // fell far behind the player -> respawn ahead in the visible area
  if (e.x < cam.x - 120) {
    const ne = respawnEnemy(w, ci, true);
    const idx = w.enemies.indexOf(e);
    if (idx >= 0) w.enemies[idx] = ne;
    return;
  }

  // firing: random cadence, capped by difficulty shooter slots
  e.fireHold = Math.max(0, e.fireHold - dt);
  e.cooldown -= dt;
  if (e.cooldown <= 0 && p.state === 'ok' && now >= w.noShootUntil) {
    const shooters = w.enemies.filter(o => o.state === 'alive' && o.fireHold > 0).length;
    const d = dist(e.x, e.y - 20, p.x, p.y - 30);
    if (shooters < difficulty.maxShooters && d < 1000) {
      enemyFire(w, e);
      e.fireHold = 0.7;
      e.cooldown = rand(2.2, 4.6);
    } else {
      e.cooldown = rand(0.4, 1.0);
    }
  }
}

function enemyFire(w, e) {
  const p = w.player;
  const sx = e.x, sy = e.y - (e.fly ? 0 : 26);
  let ang = Math.atan2((p.y - 34) - sy, p.x - sx) + rand(-0.07, 0.07);
  const sp = difficulty.projSpeed;
  w.eshots.push({ x: sx, y: sy, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, r: 9, life: 5 });
}

// ---------------- effects ----------------
function poof(w, x, y, color, n) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, Math.PI * 2), s = rand(40, 190);
    w.effects.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 60, life: rand(0.3, 0.6), t: 0, color, size: rand(3, 7) });
  }
}

function updateEffects(w, dt) {
  for (let i = w.effects.length - 1; i >= 0; i--) {
    const f = w.effects[i];
    f.t += dt;
    if (f.t >= f.life) { w.effects.splice(i, 1); continue; }
    f.x += f.vx * dt; f.y += f.vy * dt; f.vy += 320 * dt;
  }
}

// ---------------- player ----------------
function playerRect(p) { return { x: p.x - 20, y: p.y - 62, w: 40, h: 62 }; }

function updatePlayer(w, ci, dt) {
  const p = w.player;
  p.shotCd = Math.max(0, p.shotCd - dt);

  if (p.state === 'hit') {
    // blinking + spinning death animation, then reset to stage start
    p.t += dt;
    if (p.t >= 1.25) {
      p.state = 'ok'; p.t = 0;
      p.x = p.startX; p.y = p.startY;
      p.invulnUntil = now + 1.0;
      w.noShootUntil = now + 3.0;   // enemies cannot shoot for 3s after respawn
      w.eshots.length = 0;          // clear lingering shots
    }
    return;
  }
  if (p.state === 'celebrate') {
    p.t += dt;
    if (p.t >= 1.7) finishMission();
    return;
  }

  // movement input
  let ix = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  let iy = (keys.down ? 1 : 0) - (keys.up ? 1 : 0);
  if (touchAxis.active) { ix = clamp(ix + touchAxis.x, -1, 1); iy = clamp(iy + touchAxis.y, -1, 1); }
  const m = Math.hypot(ix, iy);
  if (m > 1) { ix /= m; iy /= m; }
  if (ix !== 0) p.facing = ix > 0 ? 1 : -1;
  const moving = m > 0.05;
  if (moving) {
    p.x += ix * PLAYER_SPEED * dt;
    p.y += iy * PLAYER_SPEED * 0.72 * dt;
    p.walk += dt * 9 * Math.min(m, 1);
  }
  p.x = clamp(p.x, 30, w.W - 30);
  p.y = clamp(p.y, GROUND_TOP + 26, GROUND_BOTTOM);

  // fire (auto-targets nearest enemy)
  if ((keys.fire || fireHeldTouch) && p.shotCd <= 0) {
    firePlayerShot(w, ci);
    p.shotCd = 0.26;
  }

  // goal: physical touch of the target boundary completes the mission
  const r = playerRect(p);
  const t = w.target;
  if (rectOverlap(r.x, r.y, r.w, r.h, t.x, t.y, t.w, t.h)) completeMission(w);
}

function firePlayerShot(w, ci) {
  const p = w.player, c = CHARS[ci];
  const sx = p.x + p.facing * 16, sy = p.y - 42;
  let best = null, bd = 1e9;
  for (const e of w.enemies) {
    if (e.state !== 'alive') continue;
    const d = dist(sx, sy, e.x, e.y - (e.fly ? 0 : 18));
    if (d < bd) { bd = d; best = e; }
  }
  let ang;
  if (best && bd < 1400) ang = Math.atan2((best.y - (best.fly ? 0 : 18)) - sy, best.x - sx);
  else ang = p.facing > 0 ? 0 : Math.PI;
  w.pshots.push({ x: sx, y: sy, vx: Math.cos(ang) * SHOT_SPEED, vy: Math.sin(ang) * SHOT_SPEED, r: 10, life: 2.4, kind: c.id });
}

function damagePlayer(w) {
  const p = w.player;
  if (p.state !== 'ok' || now < p.invulnUntil) return;
  p.state = 'hit'; p.t = 0;
  poof(w, p.x, p.y - 30, '#ff7043', 14);
}

// ---------------- projectiles & collisions ----------------
function updateProjectiles(w, ci, dt) {
  const p = w.player;
  const viewL = cam.x - 50, viewR = cam.x + viewW + 50;
  const viewT = cam.y - 50, viewB = cam.y + viewH + 50;

  // player shots
  for (let i = w.pshots.length - 1; i >= 0; i--) {
    const s = w.pshots[i];
    const ax = s.x, ay = s.y;
    s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt;
    let hit = false;
    for (const e of w.enemies) {
      if (e.state !== 'alive') continue;
      const ey = e.y - (e.fly ? 0 : 18);
      if (segHitCircle(ax, ay, s.x, s.y, e.x, ey, e.r + s.r)) {
        e.state = 'dying'; e.t = 0;
        prog[ci].score++;
        syncTabs();
        poof(w, e.x, ey, CHARS[ci].weaponColor, 12);
        hit = true;
        break;
      }
    }
    if (hit || s.life <= 0 || s.x < viewL || s.x > viewR || s.y < viewT || s.y > viewB)
      w.pshots.splice(i, 1);
  }

  // enemy shots: straight flyers, removed on player hit or when leaving the viewport
  const r = playerRect(p);
  for (let i = w.eshots.length - 1; i >= 0; i--) {
    const s = w.eshots[i];
    const ax = s.x, ay = s.y;
    s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt;
    let dead = s.life <= 0 || s.x < viewL || s.x > viewR || s.y < viewT || s.y > viewB;
    if (!dead && p.state === 'ok' && now >= p.invulnUntil &&
        segHitRect(ax, ay, s.x, s.y, r.x, r.y, r.w, r.h, s.r)) {
      dead = true;
      damagePlayer(w);
    }
    if (dead) w.eshots.splice(i, 1);
  }
}

// enemies physically block the player (only enemies block, never scenery)
function resolveEnemyBlocking(w, dt) {
  const p = w.player;
  if (p.state !== 'ok') return;
  const pcx = p.x, pcy = p.y - 28, pr = 22;
  for (const e of w.enemies) {
    if (e.state !== 'alive') continue;
    const ecx = e.x, ecy = e.y - (e.fly ? 0 : 18);
    const minD = pr + e.r;
    let dx = pcx - ecx, dy = pcy - ecy;
    let d = Math.hypot(dx, dy);
    if (d >= minD) continue;
    if (d < 0.001) { dx = 1; dy = 0; d = 1; }
    const push = (minD - d);
    p.x = clamp(p.x + (dx / d) * push, 30, w.W - 30);
    p.y = clamp(p.y + (dy / d) * push * 0.7, GROUND_TOP + 26, GROUND_BOTTOM);
  }
}

// Attis special: Györgyi drives up and shoves a distracting woman away
function updateGyorgyi(w, ci, dt) {
  if (ci !== 2) return;
  const p = w.player;
  w.gyorgyiCd = Math.max(0, w.gyorgyiCd - dt);
  if (w.gyorgyi) {
    const g = w.gyorgyi;
    g.x += g.vx * dt;
    g.t += dt;
    if (g.x > cam.x + viewW + 200) w.gyorgyi = null;
    return;
  }
  if (w.gyorgyiCd > 0 || p.state !== 'ok') return;
  for (const e of w.enemies) {
    if (e.kind !== 'bikini' || e.state !== 'alive') continue;
    if (dist(e.x, e.y - 20, p.x, p.y - 28) < e.r + 30) {
      // a woman reached Attis -> Gyorgyi appears and drives her away
      w.gyorgyi = { x: cam.x - 160, y: p.y - 6, vx: 920, t: 0 };
      w.gyorgyiTriggers++;
      w.gyorgyiCd = 6;
      e.state = 'dying'; e.t = 0.2; // shooed away
      poof(w, e.x, e.y - 20, '#f48fb1', 10);
      break;
    }
  }
}

// ---------------- camera ----------------
function updateCamera(w, dt) {
  const p = w.player;
  const tx = clamp(p.x - viewW / 2, 0, Math.max(0, w.W - viewW));
  const ty = clamp(p.y - viewH * 0.6, 0, Math.max(0, WORLD_H - viewH));
  const k = 1 - Math.exp(-5.5 * dt);
  cam.x += (tx - cam.x) * k;
  cam.y += (ty - cam.y) * k;
}

// ---------------- mission completion ----------------
function completeMission(w) {
  const p = w.player;
  if (p.state !== 'ok') return;
  p.state = 'celebrate'; p.t = 0;
  p.invulnUntil = now + 2.0;
  prog[w.ci].done = true;
  poof(w, w.target.x + w.target.w / 2, w.target.y + w.target.h / 2, '#ffd54f', 24);
  showToast(`Mission Completed — ${CHARS[w.ci].name}!`, 1600);
  syncTabs();
}

function finishMission() {
  const allDone = prog.every(pr => pr.done);
  if (allDone) { startEnding(); return; }
  const next = prog.findIndex(pr => !pr.done);
  switchCharacter(next);
  showToast(`${CHARS[next].name}: ${CHARS[next].objective}`, 2200);
}

// ---------------- ending sequence ----------------
function startEnding() {
  state = 'ending';
  $('#hud').classList.add('hidden');
  $('#touch').classList.add('hidden');
  ending = { t: 0, phase: 1, chars: CHARS.map((c, i) => ({ i, x: -80 - i * 30, entered: false, fade: 0 })) };
}

function updateEnding(dt) {
  const en = ending;
  en.t += dt;
  if (en.phase === 1) {
    const doorX = viewW * 0.62;
    let allIn = true;
    en.chars.forEach((c, i) => {
      const start = 0.6 + i * 1.0;
      if (en.t < start) { allIn = false; return; }
      if (!c.entered) {
        c.x += 150 * dt;
        if (c.x >= doorX) { c.entered = true; }
      } else if (c.fade < 1) {
        c.fade = Math.min(1, c.fade + dt * 2.2);
      }
      if (!(c.entered && c.fade >= 1)) allIn = false;
    });
    if (allIn && en.t > 0.6 + 5 * 1.0 + 2.2) {
      en.phase = 2; en.t = 0;
    }
  } else if (en.phase === 2 && en.t > 1.4) {
    $('#endui').classList.remove('hidden');
  }
}

// ---------------- backdrops & scenery ----------------
const SKY = {
  city: ['#6fa8dc', '#e8f1f7'], forest: ['#90caf9', '#dcedc8'],
  residential: ['#79a7d3', '#f2e8d9'], factory: ['#8aa0ae', '#cfd8dc'],
  alps: ['#5fa8ef', '#eaf4fd'], server: ['#10151f', '#1d2635'],
};

function drawSky(theme) {
  const [a, b] = SKY[theme];
  const g = ctx.createLinearGradient(0, 0, 0, GROUND_TOP + 60);
  g.addColorStop(0, a); g.addColorStop(1, b);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, viewW, GROUND_TOP + 60);
  if (theme === 'alps' || theme === 'city' || theme === 'residential') {
    ctx.fillStyle = 'rgba(255,244,180,0.9)';
    ctx.beginPath(); ctx.arc(viewW * 0.82, 90, 34, 0, 6.283); ctx.fill();
  }
  if (theme === 'server') {
    for (let i = 0; i < 6; i++) {
      const x = (i + 0.5) * viewW / 6;
      ctx.fillStyle = 'rgba(120,180,255,0.10)';
      ctx.beginPath(); ctx.ellipse(x, 30, 60, 14, 0, 0, 6.283); ctx.fill();
    }
  }
}

function drawFar(theme, w) {
  const off = cam.x * 0.3;
  const items = w.decor.far;
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const sx = it.x - off;
    if (sx < -500 || sx > viewW + 500) continue;
    const base = GROUND_TOP - 10;
    if (theme === 'city') {
      ctx.fillStyle = i % 2 ? '#7d8ca0' : '#8b99ac';
      ctx.fillRect(sx, base - it.h, it.w, it.h);
      ctx.fillStyle = 'rgba(255,235,170,0.75)';
      for (let r = 0; r < (it.h / 26) | 0; r++)
        for (let c2 = 0; c2 < (it.w / 22) | 0; c2++)
          if (((i * 7 + r * 3 + c2) % 5) < 2) ctx.fillRect(sx + 5 + c2 * 22, base - it.h + 8 + r * 26, 8, 10);
    } else if (theme === 'forest') {
      ctx.fillStyle = it.tone < 0.5 ? '#2e5d34' : '#376b3c';
      ctx.beginPath(); ctx.ellipse(sx, base - it.r * 0.4, it.r, it.r * 0.8, 0, 0, 6.283); ctx.fill();
    } else if (theme === 'residential') {
      ctx.fillStyle = i % 2 ? '#90a4ae' : '#a7b6c2';
      ctx.fillRect(sx, base - it.h, it.w, it.h);
      ctx.fillStyle = 'rgba(60,72,88,0.55)';
      for (let r = 0; r < (it.h / 30) | 0; r++)
        for (let c2 = 0; c2 < (it.w / 26) | 0; c2++)
          ctx.fillRect(sx + 6 + c2 * 26, base - it.h + 10 + r * 30, 10, 12);
    } else if (theme === 'factory') {
      ctx.fillStyle = '#7c8a97';
      ctx.fillRect(sx, base - it.h, it.w, it.h);
      if (it.chimney) {
        ctx.fillStyle = '#6b7885';
        ctx.fillRect(sx + it.w * 0.7, base - it.h - 70, 22, 70);
        ctx.fillStyle = 'rgba(230,235,240,0.5)';
        ctx.beginPath(); ctx.ellipse(sx + it.w * 0.7 + 11, base - it.h - 84, 16, 10, 0, 0, 6.283); ctx.fill();
      }
    } else if (theme === 'alps') {
      ctx.fillStyle = '#8fa8c8';
      ctx.beginPath(); ctx.moveTo(sx - it.w / 2, base); ctx.lineTo(sx, base - it.h); ctx.lineTo(sx + it.w / 2, base); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#f4f8fc';
      ctx.beginPath(); ctx.moveTo(sx - it.w * 0.16, base - it.h * 0.68); ctx.lineTo(sx, base - it.h); ctx.lineTo(sx + it.w * 0.16, base - it.h * 0.68);
      ctx.lineTo(sx + it.w * 0.06, base - it.h * 0.6); ctx.lineTo(sx - it.w * 0.05, base - it.h * 0.72); ctx.closePath(); ctx.fill();
    } else {
      ctx.fillStyle = '#1a2230';
      ctx.fillRect(sx, base - it.h, it.w, it.h);
      for (let r = 0; r < it.leds; r++) {
        const on = Math.sin(now * 3 + i * 1.7 + r * 2.3) > 0;
        ctx.fillStyle = on ? '#00e676' : '#0b3d26';
        ctx.fillRect(sx + 8 + (r % 4) * 18, base - it.h + 14 + ((r / 4) | 0) * 26, 6, 4);
      }
    }
  }
}

function drawMid(theme, w) {
  const off = cam.x * 0.62;
  const items = w.decor.mid;
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const sx = it.x - off;
    if (sx < -450 || sx > viewW + 450) continue;
    const base = GROUND_TOP - 6;
    if (theme === 'city') {
      ctx.fillStyle = ['#b0bec5', '#a8b6c4', '#c3ced8'][it.shop % 3];
      ctx.fillRect(sx, base - it.h, it.w, it.h);
      const awn = ['#e5533c', '#43a047', '#1e88e5', '#fb8c00'][it.shop % 4];
      ctx.fillStyle = awn;
      ctx.fillRect(sx - 6, base - 46, it.w + 12, 14);
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      for (let s2 = 0; s2 < (it.w / 24) | 0; s2++) ctx.fillRect(sx - 6 + s2 * 24, base - 46, 12, 14);
      ctx.fillStyle = 'rgba(70,84,102,0.6)';
      ctx.fillRect(sx + 12, base - it.h + 14, it.w - 24, it.h - 70);
    } else if (theme === 'forest') {
      ctx.fillStyle = '#5d4037';
      ctx.fillRect(sx - 9, base - it.h, 18, it.h);
      ctx.fillStyle = it.tone < 0.5 ? '#388e3c' : '#2e7d32';
      ctx.beginPath(); ctx.ellipse(sx, base - it.h, 52, 46, 0, 0, 6.283); ctx.fill();
      ctx.beginPath(); ctx.ellipse(sx - 30, base - it.h + 26, 34, 30, 0, 0, 6.283); ctx.fill();
      ctx.beginPath(); ctx.ellipse(sx + 30, base - it.h + 26, 34, 30, 0, 0, 6.283); ctx.fill();
    } else if (theme === 'residential') {
      ctx.fillStyle = i % 2 ? '#bcaaa4' : '#d7ccc8';
      ctx.fillRect(sx, base - it.h, it.w, it.h);
      ctx.fillStyle = '#8d6e63';
      ctx.fillRect(sx - 8, base - it.h - 12, it.w + 16, 12);
      for (let r = 0; r < it.floors; r++) {
        const yy = base - it.h + 24 + r * (it.h - 30) / it.floors;
        ctx.fillStyle = 'rgba(255,224,130,0.55)';
        for (let c2 = 0; c2 < 3; c2++) ctx.fillRect(sx + 18 + c2 * (it.w - 36) / 2.4, yy, 22, 26);
        ctx.strokeStyle = 'rgba(93,64,55,0.5)'; ctx.lineWidth = 2;
        ctx.strokeRect(sx + 10, yy - 6, it.w - 20, 4);
      }
    } else if (theme === 'factory') {
      if (it.kind === 'machine') {
        ctx.fillStyle = '#607d8b';
        rr(ctx, sx, base - 90, it.w, 90, 8); ctx.fill();
        ctx.fillStyle = '#37474f';
        ctx.fillRect(sx + 10, base - 76, it.w - 20, 26);
        ctx.fillStyle = Math.sin(now * 2 + i) > 0 ? '#69f0ae' : '#ffb300';
        ctx.beginPath(); ctx.arc(sx + it.w - 16, base - 80, 5, 0, 6.283); ctx.fill();
      } else {
        ctx.fillStyle = '#546e7a';
        ctx.fillRect(sx, base - 40, it.w, 12);
        ctx.fillStyle = '#455a64';
        for (let r2 = 0; r2 < (it.w / 26) | 0; r2++) {
          ctx.beginPath(); ctx.arc(sx + 13 + r2 * 26, base - 34, 7, 0, 6.283); ctx.fill();
        }
      }
      // Mercedes-style star emblem panel
      if (i % 5 === 2) {
        ctx.fillStyle = '#eceff1';
        ctx.beginPath(); ctx.arc(sx + it.w / 2, base - 130, 26, 0, 6.283); ctx.fill();
        ctx.strokeStyle = '#546e7a'; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(sx + it.w / 2, base - 130, 22, 0, 6.283); ctx.stroke();
        ctx.lineWidth = 3;
        for (let k = 0; k < 3; k++) {
          const a2 = -Math.PI / 2 + k * 2.094;
          ctx.beginPath(); ctx.moveTo(sx + it.w / 2, base - 130);
          ctx.lineTo(sx + it.w / 2 + Math.cos(a2) * 20, base - 130 + Math.sin(a2) * 20); ctx.stroke();
        }
      }
    } else if (theme === 'alps') {
      if (it.kind === 'pine') {
        ctx.fillStyle = '#4e342e';
        ctx.fillRect(sx - 5, base - it.h * 0.3, 10, it.h * 0.3);
        ctx.fillStyle = '#2e7d32';
        for (let t2 = 0; t2 < 3; t2++) {
          const tw = 46 - t2 * 12, ty = base - it.h * 0.3 - t2 * it.h * 0.26;
          ctx.beginPath(); ctx.moveTo(sx - tw / 2, ty); ctx.lineTo(sx, ty - it.h * 0.34); ctx.lineTo(sx + tw / 2, ty); ctx.closePath(); ctx.fill();
        }
      } else {
        ctx.fillStyle = '#8d6e63';
        ctx.fillRect(sx, base - 70, 90, 70);
        ctx.fillStyle = '#5d4037';
        ctx.beginPath(); ctx.moveTo(sx - 12, base - 70); ctx.lineTo(sx + 45, base - 108); ctx.lineTo(sx + 102, base - 70); ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(255,224,130,0.8)';
        ctx.fillRect(sx + 14, base - 56, 20, 20);
        ctx.fillRect(sx + 56, base - 56, 20, 20);
      }
    } else {
      ctx.fillStyle = '#151c28';
      rr(ctx, sx, base - 190, it.w, 190, 6); ctx.fill();
      ctx.strokeStyle = '#2a3547'; ctx.lineWidth = 2;
      for (let r2 = 0; r2 < 6; r2++) ctx.strokeRect(sx + 6, base - 182 + r2 * 30, it.w - 12, 24);
      for (let r2 = 0; r2 < it.leds; r2++) {
        const on = Math.sin(now * 4 + i * 2.1 + r2 * 1.9) > 0.1;
        ctx.fillStyle = on ? (r2 % 3 === 0 ? '#00e5ff' : '#00e676') : '#12351f';
        ctx.fillRect(sx + 10 + (r2 % 5) * ((it.w - 20) / 5), base - 174 + ((r2 / 5) | 0) * 60, 5, 3);
      }
    }
  }
}

function drawFloor(theme) {
  const x0 = cam.x - 90, x1 = cam.x + viewW + 90;
  const top = GROUND_TOP - 12, h = WORLD_H - top + 60;
  const fills = {
    city: '#42474f', forest: '#457a3d', residential: '#565d66',
    factory: '#4d525b', alps: '#e9eff7', server: '#232a38',
  };
  ctx.fillStyle = fills[theme];
  ctx.fillRect(x0, top, x1 - x0, h);

  if (theme === 'city' || theme === 'residential') {
    ctx.fillStyle = theme === 'city' ? '#5c636e' : '#6e7680';
    ctx.fillRect(x0, top, x1 - x0, 66);
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    const step = 90;
    for (let x = Math.floor(x0 / step) * step; x < x1; x += step) ctx.fillRect(x, top + 62, 44, 4);
    if (theme === 'residential') {
      ctx.fillStyle = 'rgba(249,168,37,0.8)';
      for (let x = Math.floor(x0 / 130) * 130; x < x1; x += 130) ctx.fillRect(x, top + 300, 60, 6);
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      for (let x = Math.floor(x0 / 160) * 160; x < x1; x += 160) ctx.fillRect(x, top + 320, 70, 6);
    }
  } else if (theme === 'forest') {
    ctx.fillStyle = 'rgba(46,94,52,0.5)';
    for (let x = Math.floor(x0 / 70) * 70; x < x1; x += 70) {
      const yy = top + 40 + ((x * 13) % 380);
      ctx.beginPath(); ctx.ellipse(x, yy, 26, 9, 0, 0, 6.283); ctx.fill();
    }
  } else if (theme === 'factory') {
    ctx.fillStyle = 'rgba(249,168,37,0.75)';
    ctx.fillRect(x0, top + 30, x1 - x0, 7);
    ctx.fillRect(x0, top + 380, x1 - x0, 7);
    ctx.strokeStyle = 'rgba(255,255,255,0.08)'; ctx.lineWidth = 2;
    for (let x = Math.floor(x0 / 120) * 120; x < x1; x += 120) {
      ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, top + h); ctx.stroke();
    }
  } else if (theme === 'alps') {
    ctx.fillStyle = 'rgba(176,190,197,0.55)';
    ctx.fillRect(x0, top + 180, x1 - x0, 130);
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    for (let x = Math.floor(x0 / 90) * 90; x < x1; x += 90) {
      const yy = top + 30 + ((x * 7) % 400);
      ctx.fillRect(x, yy, 3, 3);
    }
  } else {
    ctx.strokeStyle = 'rgba(80,120,180,0.16)'; ctx.lineWidth = 2;
    for (let x = Math.floor(x0 / 64) * 64; x < x1; x += 64) {
      ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, top + h); ctx.stroke();
    }
    for (let y = top; y < top + h; y += 64) {
      ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(0,230,118,0.10)';
    ctx.fillRect(x0, top, x1 - x0, 5);
  }
}

function drawNear(theme, w) {
  for (const it of w.decor.near) {
    const sx = it.x - cam.x;
    if (sx < -200 || sx > viewW + 200) continue;
    const y = it.y;
    if (it.kind === 'lamp') {
      ctx.strokeStyle = '#37474f'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(it.x, y); ctx.lineTo(it.x, y - 120); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(it.x, y - 120); ctx.lineTo(it.x + 26, y - 128); ctx.stroke();
      ctx.fillStyle = 'rgba(255,236,150,0.9)';
      ctx.beginPath(); ctx.arc(it.x + 30, y - 128, 8, 0, 6.283); ctx.fill();
      ctx.fillStyle = 'rgba(255,236,150,0.12)';
      ctx.beginPath(); ctx.ellipse(it.x + 30, y + 6, 46, 12, 0, 0, 6.283); ctx.fill();
    } else if (it.kind === 'hydrant') {
      ctx.fillStyle = '#e53935';
      rr(ctx, it.x - 7, y - 26, 14, 26, 5); ctx.fill();
      ctx.beginPath(); ctx.arc(it.x, y - 28, 6, 0, 6.283); ctx.fill();
    } else if (it.kind === 'bench') {
      ctx.fillStyle = '#795548';
      rr(ctx, it.x - 30, y - 18, 60, 8, 3); ctx.fill();
      rr(ctx, it.x - 30, y - 38, 60, 7, 3); ctx.fill();
      ctx.fillStyle = '#4e342e';
      ctx.fillRect(it.x - 26, y - 12, 6, 12);
      ctx.fillRect(it.x + 20, y - 12, 6, 12);
    } else if (it.kind === 'car') {
      const cols = ['#90a4ae', '#5c6bc0', '#ef5350', '#66bb6a'];
      ctx.fillStyle = cols[(it.hue * 4) | 0];
      rr(ctx, it.x - 46, y - 26, 92, 22, 9); ctx.fill();
      rr(ctx, it.x - 26, y - 42, 52, 20, 8); ctx.fill();
      ctx.fillStyle = 'rgba(220,235,245,0.85)';
      rr(ctx, it.x - 20, y - 38, 40, 12, 4); ctx.fill();
      ctx.fillStyle = '#21262e';
      ctx.beginPath(); ctx.arc(it.x - 26, y - 4, 9, 0, 6.283); ctx.fill();
      ctx.beginPath(); ctx.arc(it.x + 26, y - 4, 9, 0, 6.283); ctx.fill();
    } else if (it.kind === 'bush') {
      ctx.fillStyle = '#2e7d32';
      ctx.beginPath(); ctx.ellipse(it.x, y - it.r * 0.5, it.r * 1.4, it.r, 0, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#388e3c';
      ctx.beginPath(); ctx.ellipse(it.x - it.r * 0.6, y - it.r * 0.3, it.r * 0.8, it.r * 0.7, 0, 0, 6.283); ctx.fill();
    } else if (it.kind === 'mushroom') {
      ctx.fillStyle = '#efebe9';
      ctx.fillRect(it.x - 3, y - 14, 6, 14);
      ctx.fillStyle = '#e53935';
      ctx.beginPath(); ctx.ellipse(it.x, y - 14, 11, 7, 0, Math.PI, 0); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(it.x - 4, y - 16, 1.6, 0, 6.283); ctx.fill();
      ctx.beginPath(); ctx.arc(it.x + 3, y - 18, 1.4, 0, 6.283); ctx.fill();
    } else if (it.kind === 'flower') {
      const cols = ['#ffca28', '#f06292', '#ba68c8', '#ff8a65'];
      ctx.strokeStyle = '#33691e'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(it.x, y); ctx.lineTo(it.x, y - 12); ctx.stroke();
      ctx.fillStyle = cols[(it.tone * 4) | 0];
      for (let k = 0; k < 5; k++) {
        const a2 = k * 1.256;
        ctx.beginPath(); ctx.arc(it.x + Math.cos(a2) * 4, y - 12 + Math.sin(a2) * 4, 3, 0, 6.283); ctx.fill();
      }
    } else if (it.kind === 'hedge') {
      ctx.fillStyle = '#33691e';
      rr(ctx, it.x - 40, y - 26, 80, 26, 10); ctx.fill();
    } else if (it.kind === 'bin') {
      ctx.fillStyle = '#607d8b';
      rr(ctx, it.x - 12, y - 30, 24, 30, 4); ctx.fill();
      ctx.fillStyle = '#455a64';
      rr(ctx, it.x - 14, y - 34, 28, 6, 3); ctx.fill();
    } else if (it.kind === 'bike') {
      ctx.strokeStyle = '#37474f'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(it.x - 14, y - 8, 10, 0, 6.283); ctx.stroke();
      ctx.beginPath(); ctx.arc(it.x + 14, y - 8, 10, 0, 6.283); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(it.x - 14, y - 8); ctx.lineTo(it.x - 4, y - 24); ctx.lineTo(it.x + 10, y - 24); ctx.lineTo(it.x + 14, y - 8); ctx.stroke();
    } else if (it.kind === 'crate') {
      ctx.fillStyle = '#8d6e63';
      rr(ctx, it.x - 18, y - 30, 36, 30, 3); ctx.fill();
      ctx.strokeStyle = '#5d4037'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(it.x - 18, y - 30); ctx.lineTo(it.x + 18, y); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(it.x + 18, y - 30); ctx.lineTo(it.x - 18, y); ctx.stroke();
    } else if (it.kind === 'barrel') {
      ctx.fillStyle = it.x % 2 ? '#1e88e5' : '#fb8c00';
      rr(ctx, it.x - 13, y - 34, 26, 34, 8); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(it.x - 13, y - 24); ctx.lineTo(it.x + 13, y - 24); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(it.x - 13, y - 12); ctx.lineTo(it.x + 13, y - 12); ctx.stroke();
    } else if (it.kind === 'carpart') {
      ctx.fillStyle = '#21262e';
      ctx.beginPath(); ctx.arc(it.x, y - 12, 13, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#78909c';
      ctx.beginPath(); ctx.arc(it.x, y - 12, 5, 0, 6.283); ctx.fill();
    } else if (it.kind === 'toolcart') {
      ctx.fillStyle = '#e53935';
      rr(ctx, it.x - 16, y - 32, 32, 26, 4); ctx.fill();
      ctx.fillStyle = '#21262e';
      ctx.beginPath(); ctx.arc(it.x - 10, y - 4, 4, 0, 6.283); ctx.fill();
      ctx.beginPath(); ctx.arc(it.x + 10, y - 4, 4, 0, 6.283); ctx.fill();
    } else if (it.kind === 'cable') {
      ctx.strokeStyle = '#3949ab'; ctx.lineWidth = 5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(it.x - 60, y);
      ctx.quadraticCurveTo(it.x - 20, y - 14, it.x + 10, y - 2);
      ctx.quadraticCurveTo(it.x + 40, y + 8, it.x + 70, y - 4);
      ctx.stroke();
    } else if (it.kind === 'fan') {
      ctx.strokeStyle = '#455a64'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(it.x, y - 40); ctx.lineTo(it.x, y); ctx.stroke();
      ctx.save();
      ctx.translate(it.x, y - 46);
      ctx.rotate(now * 6);
      ctx.strokeStyle = '#90a4ae'; ctx.lineWidth = 5;
      for (let k = 0; k < 3; k++) {
        ctx.rotate(2.094);
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(16, 0); ctx.stroke();
      }
      ctx.restore();
    } else if (it.kind === 'rock') {
      ctx.fillStyle = '#90a4ae';
      ctx.beginPath(); ctx.ellipse(it.x, y - it.r * 0.4, it.r * 1.3, it.r, 0, 0, 6.283); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.beginPath(); ctx.ellipse(it.x - it.r * 0.4, y - it.r * 0.7, it.r * 0.5, it.r * 0.4, 0, 0, 6.283); ctx.fill();
    } else if (it.kind === 'pine') {
      ctx.fillStyle = '#4e342e';
      ctx.fillRect(it.x - 4, y - it.h * 0.25, 8, it.h * 0.25);
      ctx.fillStyle = '#2e7d32';
      for (let t2 = 0; t2 < 3; t2++) {
        const tw = 40 - t2 * 10, ty = y - it.h * 0.25 - t2 * it.h * 0.24;
        ctx.beginPath(); ctx.moveTo(it.x - tw / 2, ty); ctx.lineTo(it.x, ty - it.h * 0.3); ctx.lineTo(it.x + tw / 2, ty); ctx.closePath(); ctx.fill();
      }
    }
  }
}

// ---------------- targets (animated, emphasised) ----------------
function drawTarget(w, ci) {
  const t = w.target;
  const cx = t.x + t.w / 2, cy = t.y + t.h / 2;
  const pulse = 1 + 0.07 * Math.sin(now * 3.2);
  const alpha = 0.85 + 0.15 * Math.sin(now * 3.2 + 0.9);

  // glow halo — always visible, makes the target unmistakable
  const gr = ctx.createRadialGradient(cx, cy, 10, cx, cy, Math.max(t.w, t.h) * 0.95);
  gr.addColorStop(0, 'rgba(255,213,79,0.40)');
  gr.addColorStop(1, 'rgba(255,213,79,0)');
  ctx.fillStyle = gr;
  ctx.beginPath(); ctx.arc(cx, cy, Math.max(t.w, t.h) * 0.95, 0, 6.283); ctx.fill();

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(cx, cy);
  ctx.scale(pulse, pulse);
  ctx.translate(-cx, -cy);
  const id = CHARS[ci].id;
  if (id === 'adriano') drawSupermarketSnail(t);
  else if (id === 'pali') drawWoodHouse(t);
  else if (id === 'attis') drawFlatDoor(t);
  else if (id === 'gyurka') drawOffice(t);
  else if (id === 'miki') drawGarage(t);
  else drawMainframe(t);
  ctx.restore();

  // bobbing marker arrow above the target
  const ay = t.y - 26 + Math.sin(now * 3.2) * 8;
  ctx.fillStyle = '#ffd54f';
  ctx.beginPath();
  ctx.moveTo(cx - 12, ay - 14); ctx.lineTo(cx + 12, ay - 14); ctx.lineTo(cx, ay + 4);
  ctx.closePath(); ctx.fill();
}

function drawSupermarketSnail(t) {
  // supermarket facade
  ctx.fillStyle = '#eceff1';
  rr(ctx, t.x - 30, t.y - 60, t.w + 60, t.h + 60, 10); ctx.fill();
  ctx.fillStyle = '#e5533c';
  rr(ctx, t.x - 20, t.y - 52, t.w + 40, 26, 8); ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = '700 16px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('SUPERMARKET', t.x + t.w / 2, t.y - 34);
  ctx.fillStyle = 'rgba(120,180,220,0.65)';
  rr(ctx, t.x + 10, t.y - 14, t.w - 20, t.h - 20, 6); ctx.fill();
  ctx.strokeStyle = '#90a4ae'; ctx.lineWidth = 3;
  ctx.strokeRect(t.x + t.w / 2 - 22, t.y + 10, 44, t.h - 40);
  // the animated csiga
  const slide = Math.sin(now * 1.6) * 6;
  const sx = t.x + t.w / 2 + slide, sy = t.y + t.h - 24;
  ctx.fillStyle = '#d7ccc8';
  rr(ctx, sx - 40, sy - 14, 74, 16, 8); ctx.fill();
  ctx.strokeStyle = '#a1887f'; ctx.lineWidth = 9; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(sx + 6, sy - 34, 24, 0.6, 5.6); ctx.stroke();
  ctx.strokeStyle = '#8d6e63'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(sx + 6, sy - 34, 14, 0.6, 5.6); ctx.stroke();
  ctx.beginPath(); ctx.arc(sx + 6, sy - 34, 5, 0.6, 5.6); ctx.stroke();
  ctx.strokeStyle = '#bcaaa4'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(sx - 34, sy - 14); ctx.lineTo(sx - 40, sy - 30); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(sx - 28, sy - 14); ctx.lineTo(sx - 26, sy - 32); ctx.stroke();
  ctx.fillStyle = '#5d4037';
  ctx.beginPath(); ctx.arc(sx - 40, sy - 32, 3, 0, 6.283); ctx.fill();
  ctx.beginPath(); ctx.arc(sx - 26, sy - 34, 3, 0, 6.283); ctx.fill();
}

function drawWoodHouse(t) {
  ctx.fillStyle = '#8d6e63';
  rr(ctx, t.x, t.y + 30, t.w, t.h - 30, 6); ctx.fill();
  ctx.strokeStyle = 'rgba(93,64,55,0.7)'; ctx.lineWidth = 3;
  for (let y = t.y + 44; y < t.y + t.h; y += 22) {
    ctx.beginPath(); ctx.moveTo(t.x + 4, y); ctx.lineTo(t.x + t.w - 4, y); ctx.stroke();
  }
  ctx.fillStyle = '#5d4037';
  ctx.beginPath();
  ctx.moveTo(t.x - 22, t.y + 34); ctx.lineTo(t.x + t.w / 2, t.y - 34); ctx.lineTo(t.x + t.w + 22, t.y + 34);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#4e342e';
  rr(ctx, t.x + t.w / 2 - 24, t.y + t.h - 74, 48, 74, 6); ctx.fill();
  ctx.fillStyle = 'rgba(255,224,130,0.85)';
  rr(ctx, t.x + 24, t.y + 56, 34, 30, 5); ctx.fill();
  rr(ctx, t.x + t.w - 58, t.y + 56, 34, 30, 5); ctx.fill();
}

function drawFlatDoor(t) {
  ctx.fillStyle = '#d7ccc8';
  rr(ctx, t.x - 20, t.y - 30, t.w + 40, t.h + 30, 8); ctx.fill();
  ctx.fillStyle = 'rgba(255,224,130,0.35)';
  ctx.beginPath();
  ctx.moveTo(t.x + 30, t.y + t.h); ctx.lineTo(t.x + t.w - 30, t.y + t.h);
  ctx.lineTo(t.x + t.w + 10, t.y + t.h + 40); ctx.lineTo(t.x - 10, t.y + t.h + 40);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#6d4c41';
  rr(ctx, t.x + 30, t.y + 20, t.w - 60, t.h - 20, 6); ctx.fill();
  ctx.fillStyle = '#ffd54f';
  rr(ctx, t.x + t.w / 2 - 34, t.y + 34, 68, 20, 4); ctx.fill();
  ctx.fillStyle = '#4e342e';
  ctx.font = '700 12px sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('ATTIS 3B', t.x + t.w / 2, t.y + 48);
  ctx.fillStyle = '#8d6e63';
  rr(ctx, t.x + 24, t.y + t.h - 40, t.w - 48, 14, 4); ctx.fill();
  ctx.fillStyle = '#e91e63';
  for (let i = 0; i < 5; i++) {
    ctx.beginPath(); ctx.arc(t.x + 34 + i * ((t.w - 68) / 4), t.y + t.h - 44, 5, 0, 6.283); ctx.fill();
  }
  ctx.fillStyle = '#3e2723';
  ctx.beginPath(); ctx.arc(t.x + t.w - 46, t.y + t.h / 2 + 10, 4, 0, 6.283); ctx.fill();
}

function drawOffice(t) {
  ctx.fillStyle = '#cfd8dc';
  rr(ctx, t.x - 24, t.y - 40, t.w + 48, t.h + 40, 8); ctx.fill();
  ctx.fillStyle = 'rgba(144,202,249,0.55)';
  rr(ctx, t.x, t.y, t.w, t.h - 30, 6); ctx.fill();
  ctx.strokeStyle = '#78909c'; ctx.lineWidth = 4;
  rr(ctx, t.x, t.y, t.w, t.h - 30, 6); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(t.x + t.w / 2, t.y); ctx.lineTo(t.x + t.w / 2, t.y + t.h - 30); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.beginPath();
  ctx.moveTo(t.x + 12, t.y + t.h - 40); ctx.lineTo(t.x + 40, t.y + 8); ctx.lineTo(t.x + 56, t.y + 8); ctx.lineTo(t.x + 28, t.y + t.h - 40);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#546e7a';
  rr(ctx, t.x + 16, t.y + t.h - 66, 50, 12, 3); ctx.fill();
  ctx.fillRect(t.x + 22, t.y + t.h - 54, 8, 24);
  ctx.fillStyle = '#37474f';
  rr(ctx, t.x + t.w - 52, t.y + t.h - 78, 26, 30, 6); ctx.fill();
  ctx.fillStyle = '#263238';
  rr(ctx, t.x + t.w / 2 - 40, t.y - 34, 80, 22, 6); ctx.fill();
  ctx.fillStyle = '#ffd54f';
  ctx.font = '700 13px sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('OFFICE', t.x + t.w / 2, t.y - 19);
}

function drawGarage(t) {
  ctx.fillStyle = '#eceff1';
  rr(ctx, t.x - 20, t.y - 30, t.w + 40, t.h + 30, 10); ctx.fill();
  const glow = ctx.createLinearGradient(0, t.y, 0, t.y + t.h);
  glow.addColorStop(0, 'rgba(255,213,79,0.75)');
  glow.addColorStop(1, 'rgba(255,167,38,0.25)');
  ctx.fillStyle = glow;
  rr(ctx, t.x + 14, t.y + 6, t.w - 28, t.h - 26, 8); ctx.fill();
  ctx.fillStyle = '#90a4ae';
  for (let y = t.y - 24; y < t.y + 2; y += 8) ctx.fillRect(t.x - 10, y, t.w + 20, 5);
  // two luxury cars
  drawLuxCar(t.x + t.w * 0.28, t.y + t.h - 26, '#e53935');
  drawLuxCar(t.x + t.w * 0.72, t.y + t.h - 26, '#b0bec5');
  ctx.fillStyle = '#263238';
  rr(ctx, t.x + t.w / 2 - 46, t.y - 26, 92, 20, 6); ctx.fill();
  ctx.fillStyle = '#ffd54f';
  ctx.font = '700 12px sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('GARAGE', t.x + t.w / 2, t.y - 12);
}

function drawLuxCar(x, y, color) {
  ctx.fillStyle = color;
  rr(ctx, x - 42, y - 16, 84, 16, 8); ctx.fill();
  rr(ctx, x - 22, y - 27, 44, 14, 7); ctx.fill();
  ctx.fillStyle = 'rgba(230,240,250,0.85)';
  rr(ctx, x - 16, y - 24, 32, 9, 4); ctx.fill();
  ctx.fillStyle = '#14181e';
  ctx.beginPath(); ctx.arc(x - 24, y - 1, 7, 0, 6.283); ctx.fill();
  ctx.beginPath(); ctx.arc(x + 24, y - 1, 7, 0, 6.283); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.fillRect(x - 36, y - 12, 20, 3);
}

function drawMainframe(t) {
  ctx.fillStyle = '#1c242f';
  rr(ctx, t.x, t.y, t.w, t.h, 8); ctx.fill();
  ctx.strokeStyle = '#37474f'; ctx.lineWidth = 3;
  for (let r = 0; r < 6; r++) {
    rr(ctx, t.x + 10, t.y + 12 + r * ((t.h - 24) / 6), t.w - 20, (t.h - 24) / 6 - 8, 4);
    ctx.stroke();
  }
  for (let r = 0; r < 6; r++) {
    for (let c2 = 0; c2 < 4; c2++) {
      const on = Math.sin(now * 5 + r * 1.3 + c2 * 2.1) > 0;
      ctx.fillStyle = on ? (c2 === 3 ? '#00e5ff' : '#00e676') : '#12351f';
      ctx.fillRect(t.x + 18 + c2 * ((t.w - 36) / 3.4), t.y + 18 + r * ((t.h - 24) / 6), 6, 5);
    }
  }
  ctx.fillStyle = '#04120a';
  rr(ctx, t.x + 16, t.y + t.h - 54, t.w - 32, 40, 5); ctx.fill();
  ctx.strokeStyle = '#00e676'; ctx.lineWidth = 2;
  ctx.beginPath();
  for (let x = 0; x <= t.w - 40; x += 4) {
    const yy = t.y + t.h - 34 + Math.sin(x * 0.3 + now * 6) * 10;
    if (x === 0) ctx.moveTo(t.x + 20 + x, yy); else ctx.lineTo(t.x + 20 + x, yy);
  }
  ctx.stroke();
}

// ---------------- entities ----------------
const HATS = ['beret', 'cap', 'shades', 'helmet', 'cap', 'headset'];

function drawPlayerSprite(w, ci) {
  const p = w.player, c = CHARS[ci];
  ctx.save();
  if (p.state === 'hit') {
    const blink = Math.sin(p.t * 26) > -0.2 ? 1 : 0.3;
    ctx.globalAlpha = blink;
    ctx.translate(p.x, p.y - 32);
    ctx.rotate(p.t * 6);
    ctx.translate(-p.x, -(p.y - 32));
  } else if (now < p.invulnUntil && p.state === 'ok') {
    ctx.globalAlpha = 0.6 + 0.3 * Math.sin(now * 16);
  }
  let yOff = 0;
  if (p.state === 'celebrate') yOff = -Math.abs(Math.sin(p.t * 7)) * 20;
  drawDude(ctx, p.x, p.y + yOff, {
    color: c.color, accent: c.accent, facing: p.facing, walk: p.walk,
    hat: HATS[ci] === 'shades' ? 'none' : HATS[ci],
  });
  if (HATS[ci] === 'shades') {
    ctx.fillStyle = '#21262e';
    ctx.fillRect(p.x - 8 + p.facing * 2, p.y - 67 + yOff, 14, 4);
  }
  if (p.state === 'celebrate') {
    ctx.strokeStyle = 'rgba(255,213,79,0.8)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(p.x, p.y - 34 + yOff, 46 + Math.sin(p.t * 8) * 5, 0, 6.283); ctx.stroke();
  }
  ctx.restore();
}

function drawEntities(w, ci) {
  const items = [];
  for (const e of w.enemies) items.push({ y: e.y, fn: () => drawEnemy(ctx, e, ci) });
  items.push({ y: w.player.y, fn: () => drawPlayerSprite(w, ci) });
  if (w.gyorgyi) items.push({ y: w.gyorgyi.y + 6, fn: () => drawGyorgyiCar(w.gyorgyi) });
  items.sort((a, b) => a.y - b.y);
  for (const it of items) it.fn();
}

function drawGyorgyiCar(gcar) {
  const x = gcar.x, y = gcar.y;
  ctx.save();
  // speed lines
  ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 2;
  for (let i = 0; i < 4; i++) {
    ctx.beginPath(); ctx.moveTo(x - 70 - i * 22, y - 10 - i * 8); ctx.lineTo(x - 30 - i * 22, y - 10 - i * 8); ctx.stroke();
  }
  // boxy yellow Trabant-ish ride-in
  ctx.fillStyle = '#fdd835';
  rr(ctx, x - 55, y - 34, 110, 26, 10); ctx.fill();
  rr(ctx, x - 30, y - 52, 62, 22, 9); ctx.fill();
  ctx.fillStyle = 'rgba(220,235,245,0.85)';
  rr(ctx, x - 24, y - 48, 50, 14, 5); ctx.fill();
  // Györgyi at the wheel
  ctx.fillStyle = '#e8b98a';
  ctx.beginPath(); ctx.arc(x + 8, y - 42, 7, 0, 6.283); ctx.fill();
  ctx.fillStyle = '#4e342e';
  ctx.fillRect(x + 2, y - 38, 12, 3);
  ctx.fillStyle = '#21262e';
  ctx.beginPath(); ctx.arc(x - 32, y - 6, 10, 0, 6.283); ctx.fill();
  ctx.beginPath(); ctx.arc(x + 32, y - 6, 10, 0, 6.283); ctx.fill();
  ctx.restore();
}

function drawShots(w) {
  for (const s of w.pshots) drawPlayerShot(s);
  for (const s of w.eshots) {
    ctx.strokeStyle = 'rgba(255,120,100,0.4)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(s.x - s.vx * 0.03, s.y - s.vy * 0.03); ctx.lineTo(s.x, s.y); ctx.stroke();
    const gr = ctx.createRadialGradient(s.x, s.y, 1, s.x, s.y, s.r + 4);
    gr.addColorStop(0, '#ffccbc');
    gr.addColorStop(1, 'rgba(255,87,34,0)');
    ctx.fillStyle = gr;
    ctx.beginPath(); ctx.arc(s.x, s.y, s.r + 4, 0, 6.283); ctx.fill();
    ctx.fillStyle = '#ff7043';
    ctx.beginPath(); ctx.arc(s.x, s.y, s.r * 0.6, 0, 6.283); ctx.fill();
  }
}

function drawPlayerShot(s) {
  const ang = Math.atan2(s.vy, s.vx);
  ctx.save();
  ctx.translate(s.x, s.y);
  if (s.kind === 'adriano') {
    ctx.fillStyle = '#d7ccc8';
    rr(ctx, -9, -2, 16, 6, 3); ctx.fill();
    ctx.strokeStyle = '#8d6e63'; ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.arc(2, -4, 6, 0.5, 5.8); ctx.stroke();
  } else if (s.kind === 'pali') {
    ctx.fillStyle = '#69f0ae';
    for (let i = 0; i < 3; i++) {
      ctx.beginPath(); ctx.ellipse(-i * 7, (i - 1) * 3, 5 - i, 3.4 - i * 0.6, ang, 0, 6.283); ctx.fill();
    }
  } else if (s.kind === 'attis') {
    ctx.rotate(now * 9);
    ctx.fillStyle = '#f48fb1';
    rr(ctx, -7, -6, 14, 12, 3); ctx.fill();
    ctx.fillRect(-11, -6, 4, 6);
    ctx.fillRect(7, -6, 4, 6);
  } else if (s.kind === 'gyurka') {
    ctx.rotate(now * 12);
    ctx.strokeStyle = '#b0bec5'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-8, 0); ctx.lineTo(6, 0); ctx.stroke();
    ctx.beginPath(); ctx.arc(9, 0, 5, 0.8, 5.5); ctx.stroke();
  } else if (s.kind === 'miki') {
    ctx.rotate(Math.sin(now * 10) * 0.4);
    ctx.fillStyle = '#ffd740';
    rr(ctx, -9, -5, 18, 10, 2); ctx.fill();
    ctx.strokeStyle = '#f9a825'; ctx.lineWidth = 1.6;
    ctx.strokeRect(-6, -2.6, 12, 5.2);
  } else {
    ctx.rotate(Math.sin(now * 8) * 0.3);
    ctx.fillStyle = '#00e676';
    ctx.font = '700 13px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('01', 0, 4);
  }
  ctx.restore();
}

function drawEffects(w) {
  for (const f of w.effects) {
    ctx.globalAlpha = 1 - f.t / f.life;
    ctx.fillStyle = f.color;
    ctx.beginPath(); ctx.arc(f.x, f.y, f.size, 0, 6.283); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawWorld(w, ci) {
  const theme = w.theme;
  drawSky(theme);
  ctx.save(); ctx.translate(-cam.x * 0.3, -cam.y); drawFar(theme, w); ctx.restore();
  ctx.save(); ctx.translate(-cam.x * 0.62, -cam.y); drawMid(theme, w); ctx.restore();
  ctx.save(); ctx.translate(-cam.x, -cam.y);
  drawFloor(theme);
  drawNear(theme, w);
  drawTarget(w, ci);
  drawEntities(w, ci);
  drawShots(w);
  drawEffects(w);
  ctx.restore();

  // location banner, top-left under the tabs
  const c = CHARS[ci];
  ctx.save();
  ctx.globalAlpha = 0.85;
  ctx.fillStyle = 'rgba(13,17,26,0.65)';
  const bw = Math.min(viewW - 24, 430);
  rr(ctx, 12, 92, bw, 40, 10); ctx.fill();
  ctx.fillStyle = '#ffd54f';
  ctx.font = '700 13px sans-serif'; ctx.textAlign = 'left';
  ctx.fillText(`${c.name} — ${c.location}`, 24, 109);
  ctx.fillStyle = '#c6d2e0';
  ctx.font = '11px sans-serif';
  ctx.fillText(`Goal: ${c.objective}`, 24, 124);
  ctx.restore();
}

// ---------------- menu backdrop ----------------
function drawMenuBg() {
  const g = ctx.createLinearGradient(0, 0, 0, viewH);
  g.addColorStop(0, '#151c2b'); g.addColorStop(1, '#0b0e14');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, viewW, viewH);
  ctx.fillStyle = 'rgba(255,213,79,0.25)';
  for (let i = 0; i < 26; i++) {
    const x = (i * 173.3) % viewW;
    const y = (i * 97.7 + now * 24) % viewH;
    ctx.beginPath(); ctx.arc(x, y, 2 + (i % 3), 0, 6.283); ctx.fill();
  }
  // a big friendly csiga crawling along the bottom
  const sx = ((now * 40) % (viewW + 300)) - 150;
  const sy = viewH - 40;
  ctx.fillStyle = 'rgba(215,204,200,0.8)';
  rr(ctx, sx - 60, sy - 18, 110, 22, 11); ctx.fill();
  ctx.strokeStyle = 'rgba(161,136,127,0.9)'; ctx.lineWidth = 12; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(sx + 8, sy - 44, 34, 0.6, 5.6); ctx.stroke();
  ctx.strokeStyle = 'rgba(141,110,99,0.9)'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(sx + 8, sy - 44, 20, 0.6, 5.6); ctx.stroke();
  ctx.strokeStyle = 'rgba(188,170,164,0.9)'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(sx - 52, sy - 18); ctx.lineTo(sx - 60, sy - 42); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(sx - 42, sy - 18); ctx.lineTo(sx - 38, sy - 46); ctx.stroke();
  ctx.fillStyle = 'rgba(93,64,55,0.9)';
  ctx.beginPath(); ctx.arc(sx - 60, sy - 44, 4, 0, 6.283); ctx.fill();
  ctx.beginPath(); ctx.arc(sx - 38, sy - 48, 4, 0, 6.283); ctx.fill();
}

// ---------------- ending: the Trabant pub ----------------
function drawEnding() {
  if (ending.phase === 1) drawPubExterior();
  else drawPubInterior();
}

function drawPubExterior() {
  // night sky
  const g = ctx.createLinearGradient(0, 0, 0, viewH);
  g.addColorStop(0, '#0c1220'); g.addColorStop(1, '#1d2a3d');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, viewW, viewH);
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  for (let i = 0; i < 40; i++) {
    const x = (i * 211.7) % viewW, y = (i * 61.3) % (viewH * 0.4);
    const tw = 0.4 + 0.6 * Math.abs(Math.sin(now * 2 + i));
    ctx.globalAlpha = tw;
    ctx.fillRect(x, y, 2, 2);
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#f5f3ce';
  ctx.beginPath(); ctx.arc(viewW * 0.14, viewH * 0.16, 26, 0, 6.283); ctx.fill();

  const groundY = viewH * 0.74;
  // cobblestones
  ctx.fillStyle = '#232833';
  ctx.fillRect(0, groundY, viewW, viewH - groundY);
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  for (let r = 0; r < 4; r++)
    for (let c2 = 0; c2 < viewW / 46 + 1; c2++) {
      ctx.beginPath();
      ctx.ellipse(c2 * 46 + (r % 2) * 23, groundY + 14 + r * 26, 18, 8, 0, 0, 6.283);
      ctx.fill();
    }

  // pub facade
  const bx = viewW * 0.16, bw2 = viewW * 0.78, btop = viewH * 0.18;
  ctx.fillStyle = '#4e342e';
  ctx.fillRect(bx, btop, bw2, groundY - btop);
  ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 2;
  for (let y = btop + 16; y < groundY; y += 18) {
    ctx.beginPath(); ctx.moveTo(bx, y); ctx.lineTo(bx + bw2, y); ctx.stroke();
  }
  ctx.fillStyle = '#3e2723';
  ctx.beginPath();
  ctx.moveTo(bx - 20, btop); ctx.lineTo(bx + bw2 / 2, btop - 46); ctx.lineTo(bx + bw2 + 20, btop);
  ctx.closePath(); ctx.fill();

  // glowing TRABANT sign
  const doorX = viewW * 0.62;
  ctx.save();
  ctx.shadowColor = 'rgba(255,213,79,0.9)';
  ctx.shadowBlur = 24;
  ctx.fillStyle = '#263238';
  rr(ctx, doorX - 110, btop + 18, 220, 44, 10); ctx.fill();
  ctx.fillStyle = '#ffd54f';
  ctx.font = '800 26px sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('TRABANT', doorX, btop + 48);
  ctx.restore();

  // warm windows
  for (const wx of [bx + bw2 * 0.12, bx + bw2 * 0.32, bx + bw2 * 0.78]) {
    ctx.fillStyle = 'rgba(255,183,77,0.85)';
    rr(ctx, wx, btop + 90, 74, 64, 6); ctx.fill();
    ctx.strokeStyle = '#3e2723'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(wx + 37, btop + 90); ctx.lineTo(wx + 37, btop + 154); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(wx, btop + 122); ctx.lineTo(wx + 74, btop + 122); ctx.stroke();
  }

  // door with warm interior light
  ctx.fillStyle = '#ffcc80';
  rr(ctx, doorX - 38, groundY - 120, 76, 120, 8); ctx.fill();
  const dg = ctx.createLinearGradient(0, groundY - 120, 0, groundY);
  dg.addColorStop(0, 'rgba(255,167,38,0.25)');
  dg.addColorStop(1, 'rgba(255,111,0,0.45)');
  ctx.fillStyle = dg;
  rr(ctx, doorX - 38, groundY - 120, 76, 120, 8); ctx.fill();
  ctx.strokeStyle = '#3e2723'; ctx.lineWidth = 5;
  rr(ctx, doorX - 38, groundY - 120, 76, 120, 8); ctx.stroke();
  // light spill on the cobbles
  ctx.fillStyle = 'rgba(255,183,77,0.18)';
  ctx.beginPath();
  ctx.moveTo(doorX - 38, groundY); ctx.lineTo(doorX + 38, groundY);
  ctx.lineTo(doorX + 90, groundY + 60); ctx.lineTo(doorX - 90, groundY + 60);
  ctx.closePath(); ctx.fill();

  // characters arriving one by one from the left
  for (let i = 0; i < ending.chars.length; i++) {
    const c = ending.chars[i];
    if (c.x < -70) continue;
    const alpha = 1 - c.fade;
    if (alpha <= 0) continue;
    ctx.save();
    ctx.globalAlpha = alpha;
    drawDude(ctx, c.x, groundY, {
      color: CHARS[i].color, accent: CHARS[i].accent, facing: 1,
      walk: now * 9 + i * 1.7, hat: HATS[i] === 'shades' ? 'none' : HATS[i],
    });
    ctx.restore();
  }
}

function drawSeated(x, yTop, o, phase) {
  ctx.save();
  ctx.translate(x, yTop);
  const sip = Math.max(0, Math.sin(now * 0.7 + phase));
  ctx.fillStyle = o.color;
  rr(ctx, -13, -38, 26, 44, 10); ctx.fill();
  ctx.strokeStyle = o.color; ctx.lineWidth = 6; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(10, -30); ctx.lineTo(17 + sip * 3, -36 - sip * 14); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-10, -30); ctx.lineTo(-17, -16); ctx.stroke();
  ctx.fillStyle = o.skin || '#e8b98a';
  ctx.beginPath(); ctx.arc(0, -50, 11, 0, 6.283); ctx.fill();
  ctx.fillStyle = o.hair || '#4e342e';
  ctx.beginPath(); ctx.arc(0, -54, 11, Math.PI, 0); ctx.fill();
  ctx.fillStyle = '#1c212b';
  ctx.beginPath(); ctx.arc(-4, -50, 1.7, 0, 6.283); ctx.fill();
  ctx.beginPath(); ctx.arc(4, -50, 1.7, 0, 6.283); ctx.fill();
  // shot glass on the way to the mouth
  ctx.fillStyle = 'rgba(255,193,7,0.92)';
  rr(ctx, 15 + sip * 3, -42 - sip * 14, 7, 10, 2); ctx.fill();
  ctx.restore();
}

function drawJagerBottle(x, y) {
  ctx.fillStyle = '#1b5e20';
  rr(ctx, x - 9, y - 46, 18, 46, 5); ctx.fill();
  ctx.fillRect(x - 4, y - 56, 8, 12);
  ctx.fillStyle = '#ffd54f';
  rr(ctx, x - 7, y - 34, 14, 18, 3); ctx.fill();
  ctx.fillStyle = '#1b5e20';
  ctx.font = '700 5px sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('JÄGER', x, y - 24);
}

function drawPubInterior() {
  // wood-paneled wall
  const g = ctx.createLinearGradient(0, 0, 0, viewH);
  g.addColorStop(0, '#33211c'); g.addColorStop(1, '#4e342e');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, viewW, viewH);
  ctx.strokeStyle = 'rgba(0,0,0,0.22)'; ctx.lineWidth = 2;
  for (let x = 0; x < viewW; x += 42) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, viewH); ctx.stroke();
  }
  // string lights
  for (let i = 0; i < 14; i++) {
    const x = (i + 0.5) * viewW / 14;
    const tw = 0.5 + 0.5 * Math.sin(now * 3 + i * 1.4);
    ctx.fillStyle = `rgba(255,213,79,${0.35 + tw * 0.5})`;
    ctx.beginPath(); ctx.arc(x, 26 + Math.sin(i * 2.2) * 8, 4, 0, 6.283); ctx.fill();
  }
  // back-bar shelf of Jägermeister bottles
  const shelfY = viewH * 0.30;
  ctx.fillStyle = '#5d4037';
  ctx.fillRect(viewW * 0.30, shelfY, viewW * 0.40, 8);
  for (let i = 0; i < 7; i++) drawJagerBottle(viewW * 0.33 + i * (viewW * 0.34 / 6), shelfY);
  // glowing wall sign
  ctx.save();
  ctx.shadowColor = 'rgba(0,230,118,0.8)'; ctx.shadowBlur = 18;
  ctx.fillStyle = '#0d3d16';
  rr(ctx, viewW * 0.38, viewH * 0.10, viewW * 0.24, 40, 8); ctx.fill();
  ctx.fillStyle = '#69f0ae';
  ctx.font = '800 18px sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('JÄGERMEISTER', viewW * 0.5, viewH * 0.10 + 26);
  ctx.restore();

  const tableY = viewH * 0.66;
  // women in the background: chatting and drinking
  drawWoman(ctx, viewW * 0.10, viewH * 0.62, { top: '#ab47bc', bottom: '#7e57c2', gesture: true, phase: 1 });
  drawWoman(ctx, viewW * 0.17, viewH * 0.63, { top: '#26c6da', bottom: '#00897b', gesture: true, phase: 3 });
  drawWoman(ctx, viewW * 0.86, viewH * 0.62, { top: '#ffca28', bottom: '#ef5350', gesture: false, phase: 5 });
  drawWoman(ctx, viewW * 0.93, viewH * 0.63, { top: '#ec407a', bottom: '#5c6bc0', gesture: true, phase: 7 });

  // the table
  ctx.fillStyle = '#3e2723';
  ctx.fillRect(viewW * 0.28, tableY + 20, viewW * 0.44, viewH * 0.10);
  ctx.fillStyle = '#795548';
  rr(ctx, viewW * 0.26, tableY, viewW * 0.48, 24, 10); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  rr(ctx, viewW * 0.27, tableY + 3, viewW * 0.46, 7, 4); ctx.fill();

  // six friends around the table, Jägermeister in hand
  const seats = [0.32, 0.41, 0.50, 0.59, 0.68];
  for (let i = 0; i < 5; i++) {
    drawSeated(viewW * seats[i], tableY + 2, { color: CHARS[i].color, hair: '#3e2723' }, i * 1.3);
  }
  drawSeated(viewW * 0.245, tableY + 14, { color: CHARS[5].color, hair: '#212121' }, 6.5);
  // bottles and glasses on the table
  drawJagerBottle(viewW * 0.5, tableY - 2);
  drawJagerBottle(viewW * 0.56, tableY - 2);
  ctx.fillStyle = 'rgba(255,193,7,0.9)';
  for (const gx of [0.36, 0.45, 0.62, 0.70]) {
    rr(ctx, viewW * gx, tableY - 8, 7, 10, 2); ctx.fill();
  }

  // ambient: rising music notes and warm light
  ctx.fillStyle = 'rgba(255,213,79,0.7)';
  ctx.font = '16px sans-serif'; ctx.textAlign = 'center';
  for (let i = 0; i < 6; i++) {
    const prog2 = ((now * 0.25 + i * 0.17) % 1);
    const y = viewH * 0.55 - prog2 * viewH * 0.4;
    ctx.globalAlpha = (1 - prog2) * 0.7;
    ctx.fillText(i % 2 ? '♪' : '♫', viewW * (0.2 + i * 0.12) + Math.sin(now * 2 + i) * 8, y);
  }
  ctx.globalAlpha = 1;
  const warm = ctx.createRadialGradient(viewW * 0.5, tableY - 40, 30, viewW * 0.5, tableY - 40, viewW * 0.5);
  warm.addColorStop(0, 'rgba(255,183,77,0.16)');
  warm.addColorStop(1, 'rgba(255,183,77,0)');
  ctx.fillStyle = warm;
  ctx.fillRect(0, 0, viewW, viewH);
}

// ---------------- render dispatch & main loop ----------------
function render() {
  ctx.clearRect(0, 0, viewW, viewH);
  if (state === 'playing') {
    const w = prog[activeIdx].world;
    if (w) drawWorld(w, activeIdx);
  } else if (state === 'ending' && ending) {
    drawEnding();
  } else {
    drawMenuBg();
  }
}

let lastT = performance.now();
function frame(t) {
  const dt = Math.min(0.05, Math.max(0.001, (t - lastT) / 1000));
  lastT = t;
  now += dt;

  if (state === 'playing') {
    const w = prog[activeIdx].world;
    if (w) {
      updatePlayer(w, activeIdx, dt);
      for (let i = 0; i < w.enemies.length; i++) updateEnemy(w, activeIdx, w.enemies[i], dt);
      resolveEnemyBlocking(w, dt);
      updateGyorgyi(w, activeIdx, dt);
      updateProjectiles(w, activeIdx, dt);
      updateEffects(w, dt);
      updateCamera(w, dt);
    }
  } else if (state === 'ending') {
    updateEnding(dt);
  }

  render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// --- headless smoke-test hook (only active with ?autotest in the URL) ---
if (new URLSearchParams(location.search).has('autotest')) {
  window.__errs = [];
  window.addEventListener('error', e => window.__errs.push(String(e.message)));
  window.__csiga = {
    get state() { return state; },
    get activeIdx() { return activeIdx; },
    get prog() { return prog; },
    beginPlay, switchCharacter, startEnding, resetAll,
    debugFinishAll() {
      prog.forEach(p => { p.done = true; });
      syncTabs();
      startEnding();
    },
    debugToTarget() {
      const w = prog[activeIdx].world;
      w.player.x = w.target.x + 20;
      w.player.y = w.target.y + w.target.h - 40;
    },
    debugDamage() {
      damagePlayer(prog[activeIdx].world);
    },
  };
  const mode = new URLSearchParams(location.search).get('autotest') || 'play';
  const params = new URLSearchParams(location.search);
  const diffKey = params.get('diff') || 'beginner';
  const charKey = parseInt(params.get('char') || '0', 10);
  // Headless virtual time fires timers but not requestAnimationFrame,
  // so drive the real frame loop from a timer for smoke tests.
  setInterval(() => frame(performance.now()), 16);
  setInterval(() => {
    const w = prog[activeIdx].world;
    const px = w ? Math.round(w.player.x) : -1;
    const en = w ? w.enemies.filter(e => e.state === 'alive').length : -1;
    const tot = w ? w.enemies.length : -1;
    const gy = w ? w.gyorgyiTriggers : 0;
    document.title = `CSIGA|${state}|${activeIdx}|t=${now.toFixed(1)}|px=${px}|en=${en}/${tot}|gy=${gy}|err=${window.__errs.length}|${prog.map(p => p.score + (p.done ? 'D' : '')).join(',')}`;
  }, 200);
  if (mode === 'ending') {
    setTimeout(() => beginPlay(diffKey), 300);
    setTimeout(() => window.__csiga.debugFinishAll(), 800);
  } else if (mode === 'complete') {
    setTimeout(() => beginPlay(diffKey), 300);
    setTimeout(() => window.__csiga.debugToTarget(), 900);
  } else if (mode === 'switch') {
    setTimeout(() => beginPlay(diffKey), 300);
    setTimeout(() => switchCharacter(charKey), 700);
  } else if (mode === 'damage') {
    setTimeout(() => beginPlay(diffKey), 300);
    setTimeout(() => window.__csiga.debugDamage(), 1500);
  } else if (mode === 'gyorgyi') {
    setTimeout(() => { beginPlay(diffKey); switchCharacter(2); }, 300);
    setTimeout(() => {
      const w = prog[2].world;
      const e = w.enemies.find(o => o.kind === 'bikini') || w.enemies[0];
      e.kind = 'bikini';
      e.x = w.player.x + 40;
      e.baseY = w.player.y;
      e.y = e.baseY;
    }, 800);
  } else {
    setTimeout(() => beginPlay(diffKey), 300);
    setTimeout(() => { keys.right = true; keys.fire = true; }, 600);
  }
}

// ---------------- drawing helpers ----------------
function rr(g, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function drawDude(g, x, y, o) {
  const f = o.facing || 1;
  const wp = o.walk || 0;
  const swing = Math.sin(wp) * 7;
  g.save();
  g.translate(x, y);
  g.fillStyle = 'rgba(0,0,0,0.22)';
  g.beginPath(); g.ellipse(0, 2, 15, 5, 0, 0, 6.283); g.fill();
  g.strokeStyle = o.pants || '#2b2f3a';
  g.lineWidth = 7; g.lineCap = 'round';
  g.beginPath(); g.moveTo(-4, -26); g.lineTo(-4 + swing, -3); g.stroke();
  g.beginPath(); g.moveTo(4, -26); g.lineTo(4 - swing, -3); g.stroke();
  g.fillStyle = o.color;
  rr(g, -11, -54, 22, 30, 8); g.fill();
  g.strokeStyle = o.color; g.lineWidth = 6;
  const as = Math.sin(wp + Math.PI) * 5;
  g.beginPath(); g.moveTo(-8 * f, -50); g.lineTo(-8 * f + as, -32); g.stroke();
  g.beginPath(); g.moveTo(8 * f, -50); g.lineTo(8 * f - as, -32); g.stroke();
  g.fillStyle = o.skin || '#e8b98a';
  g.beginPath(); g.arc(0, -64, 10, 0, 6.283); g.fill();
  if (o.hat === 'beret') { g.fillStyle = o.accent; g.beginPath(); g.ellipse(-f * 2, -72, 11, 5, -0.15 * f, 0, 6.283); g.fill(); }
  else if (o.hat === 'cap') { g.fillStyle = o.accent; g.beginPath(); g.arc(0, -70, 10, Math.PI, 0); g.fill(); g.fillRect(f > 0 ? 0 : -14, -71, 14, 3); }
  else if (o.hat === 'helmet') { g.fillStyle = o.accent; g.beginPath(); g.arc(0, -70, 11, Math.PI, 0); g.fill(); g.fillRect(-12, -71, 24, 3); }
  else { g.fillStyle = o.hair || '#4e342e'; g.beginPath(); g.arc(0, -68, 10, Math.PI, 0); g.fill(); }
  g.fillStyle = '#1c212b';
  g.beginPath(); g.arc(f * 4, -64, 1.8, 0, 6.283); g.fill();
  g.restore();
}

function drawWoman(g, x, y, o) {
  const bob = Math.sin(now * 2 + (o.phase || 0)) * 2;
  g.save();
  g.translate(x, y + bob);
  g.fillStyle = 'rgba(0,0,0,0.2)';
  g.beginPath(); g.ellipse(0, 2, 13, 4.5, 0, 0, 6.283); g.fill();
  g.strokeStyle = o.skin || '#e8b98a'; g.lineWidth = 6; g.lineCap = 'round';
  g.beginPath(); g.moveTo(-4, -26); g.lineTo(-5, -3); g.stroke();
  g.beginPath(); g.moveTo(4, -26); g.lineTo(5, -3); g.stroke();
  const armUp = o.gesture ? Math.sin(now * 3 + (o.phase || 0)) * 0.6 : 0;
  g.beginPath(); g.moveTo(-8, -50); g.lineTo(-13, -40 - armUp * 10); g.stroke();
  g.beginPath(); g.moveTo(8, -50); g.lineTo(13, -40 + armUp * 6); g.stroke();
  g.fillStyle = o.skin || '#e8b98a';
  rr(g, -9, -54, 18, 28, 7); g.fill();
  g.fillStyle = o.top;
  rr(g, -9, -52, 18, 8, 4); g.fill();
  g.fillStyle = o.bottom;
  rr(g, -8, -34, 16, 8, 4); g.fill();
  g.fillStyle = o.hair || '#5d4037';
  g.beginPath(); g.arc(0, -64, 10, 0, 6.283); g.fill();
  g.beginPath(); g.ellipse(-8, -58, 4, 9, 0.4, 0, 6.283); g.fill();
  g.beginPath(); g.ellipse(8, -58, 4, 9, -0.4, 0, 6.283); g.fill();
  g.fillStyle = '#1c212b';
  g.beginPath(); g.arc(-3, -64, 1.6, 0, 6.283); g.fill();
  g.beginPath(); g.arc(3, -64, 1.6, 0, 6.283); g.fill();
  g.restore();
}

function drawEnemy(g, e, ci) {
  const c = CHARS[ci];
  g.save();
  if (e.state === 'dying') {
    const k = clamp(e.t / 0.45, 0, 1);
    g.globalAlpha = 1 - k;
    g.translate(e.x, e.y - 20);
    g.rotate(k * 5);
    g.scale(1 - k * 0.8, 1 - k * 0.8);
    g.translate(-e.x, -(e.y - 20));
  } else if (e.state === 'entered') {
    const k = clamp(e.t / 0.6, 0, 1);
    g.globalAlpha = 1 - k;
    g.translate(e.x, e.y); g.scale(1 - k, 1 - k); g.translate(-e.x, -e.y);
  }
  if (e.state === 'dead') { g.restore(); return; }

  const k = e.kind;
  if (k === 'shopper') {
    const pw = prog[ci].world;
    const face = pw && pw.player.x < e.x ? -1 : 1;
    drawDude(g, e.x, e.y, { color: '#8d9bb0', accent: c.accent, facing: face, walk: now * 6 + e.flyPhase, hat: 'none', hair: ['#3e2723', '#212121', '#6d4c41'][(e.flyPhase * 3 | 0) % 3] });
    g.fillStyle = '#a1887f';
    rr(g, e.x + 10, e.y - 40, 12, 14, 3); g.fill();
  } else if (k === 'ant') {
    g.fillStyle = 'rgba(0,0,0,0.2)';
    g.beginPath(); g.ellipse(e.x, e.y + 1, 12, 4, 0, 0, 6.283); g.fill();
    g.fillStyle = '#4e342e';
    g.beginPath(); g.ellipse(e.x - 8, e.y - 8, 6, 5, 0, 0, 6.283); g.fill();
    g.beginPath(); g.ellipse(e.x, e.y - 9, 5, 4.5, 0, 0, 6.283); g.fill();
    g.beginPath(); g.ellipse(e.x + 8, e.y - 9, 7, 5.5, 0, 0, 6.283); g.fill();
    g.strokeStyle = '#4e342e'; g.lineWidth = 1.6;
    for (let i = -1; i <= 1; i++) {
      g.beginPath(); g.moveTo(e.x + i * 5, e.y - 6); g.lineTo(e.x + i * 5 - 5, e.y); g.stroke();
      g.beginPath(); g.moveTo(e.x + i * 5, e.y - 6); g.lineTo(e.x + i * 5 + 5, e.y); g.stroke();
    }
    g.beginPath(); g.moveTo(e.x - 12, e.y - 12); g.lineTo(e.x - 17, e.y - 18); g.stroke();
    g.beginPath(); g.moveTo(e.x - 12, e.y - 10); g.lineTo(e.x - 18, e.y - 13); g.stroke();
    g.fillStyle = '#fff';
    g.beginPath(); g.arc(e.x - 10, e.y - 10, 1.4, 0, 6.283); g.fill();
  } else if (k === 'bikini') {
    drawWoman(g, e.x, e.y, { top: ((e.flyPhase * 10) | 0) % 2 === 0 ? '#ff4f81' : '#ffca28', bottom: '#26c6da', gesture: true, phase: e.flyPhase, skin: '#f0c39a' });
  } else if (k === 'worker') {
    drawDude(g, e.x, e.y, { color: '#78909c', accent: '#ffb300', facing: 1, walk: now * 6 + e.flyPhase, hat: 'helmet' });
    g.fillStyle = '#eceff1';
    rr(g, e.x + 8, e.y - 46, 9, 12, 2); g.fill();
  } else if (k === 'colleague') {
    drawDude(g, e.x, e.y, { color: '#455a64', accent: '#90a4ae', facing: 1, walk: now * 6 + e.flyPhase });
    g.fillStyle = '#e53935';
    g.beginPath(); g.moveTo(e.x, e.y - 52); g.lineTo(e.x - 3, e.y - 44); g.lineTo(e.x, e.y - 36); g.lineTo(e.x + 3, e.y - 44); g.closePath(); g.fill();
  } else if (k === 'robot') {
    g.fillStyle = 'rgba(0,0,0,0.22)';
    g.beginPath(); g.ellipse(e.x, e.y + 1, 16, 5, 0, 0, 6.283); g.fill();
    g.fillStyle = '#546e7a';
    rr(g, e.x - 15, e.y - 46, 30, 34, 6); g.fill();
    g.fillStyle = '#263238';
    rr(g, e.x - 11, e.y - 40, 22, 10, 4); g.fill();
    g.fillStyle = '#00e5ff';
    const blink = (Math.sin(now * 5 + e.flyPhase) > 0) ? 1 : 0.4;
    g.globalAlpha *= blink;
    g.beginPath(); g.arc(e.x - 5, e.y - 35, 2.6, 0, 6.283); g.fill();
    g.beginPath(); g.arc(e.x + 5, e.y - 35, 2.6, 0, 6.283); g.fill();
    g.globalAlpha /= blink;
    g.strokeStyle = '#546e7a'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(e.x, e.y - 46); g.lineTo(e.x, e.y - 56); g.stroke();
    g.fillStyle = '#ff5252';
    g.beginPath(); g.arc(e.x, e.y - 58, 3, 0, 6.283); g.fill();
    g.fillStyle = '#37474f';
    rr(g, e.x - 17, e.y - 12, 34, 10, 4); g.fill();
  } else if (k === 'toblerone') {
    g.save();
    g.translate(e.x, e.y - 14);
    g.rotate(Math.sin(e.flyPhase) * 0.25);
    g.fillStyle = '#8d6e63';
    g.beginPath(); g.moveTo(0, -20); g.lineTo(16, 14); g.lineTo(-16, 14); g.closePath(); g.fill();
    g.fillStyle = '#fffde7';
    g.beginPath(); g.moveTo(0, -8); g.lineTo(6, 6); g.lineTo(-6, 6); g.closePath(); g.fill();
    g.strokeStyle = '#5d4037'; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(-10, 8); g.lineTo(10, 8); g.stroke();
    g.restore();
    g.fillStyle = 'rgba(0,0,0,0.14)';
    g.beginPath(); g.ellipse(e.x, e.y + 2, 12, 4, 0, 0, 6.283); g.fill();
  } else if (k === 'whiskey') {
    g.save();
    g.translate(e.x, e.y - 16);
    g.rotate(Math.sin(e.flyPhase + 1) * 0.3);
    g.fillStyle = '#c98a2d';
    rr(g, -7, -14, 14, 26, 4); g.fill();
    g.fillStyle = '#a5691b';
    g.fillRect(-3, -22, 6, 9);
    g.fillStyle = '#efe6d4';
    rr(g, -5, -6, 10, 10, 2); g.fill();
    g.restore();
    g.fillStyle = 'rgba(0,0,0,0.14)';
    g.beginPath(); g.ellipse(e.x, e.y + 2, 11, 4, 0, 0, 6.283); g.fill();
  }
  g.restore();
}
