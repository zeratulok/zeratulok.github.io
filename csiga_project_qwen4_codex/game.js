// ============================================
// CSIGA - The Game
// ============================================

// --- Constants ---
const DIFFICULTY_CONFIG = {
  beginner:     { enemyCount: 3, projSpeed: 3, maxFiring: 1, enemyFireRate: 3000, walkSpeed: 4,    runSpeed: 6.5,  bossVolley: 1, bossHp: 8,  bossFireRate: 900 },
  intermediate: { enemyCount: 4, projSpeed: 5, maxFiring: 2, enemyFireRate: 2000, walkSpeed: 5.25, runSpeed: 8.5,  bossVolley: 2, bossHp: 12, bossFireRate: 750 },
  expert:       { enemyCount: 5, projSpeed: 7, maxFiring: 3, enemyFireRate: 1200, walkSpeed: 6.5,  runSpeed: 10.5, bossVolley: 3, bossHp: 16, bossFireRate: 600 }
};

// --- Dodge mechanic tuning ---
const DODGE_DURATION  = 240;   // ms of dash movement
const DODGE_SPEED     = 0.55;  // px per ms while dashing (~9px/frame)
const DODGE_IFRAMES   = 480;   // ms of enemy-projectile immunity (dash + tail)
const DODGE_COOLDOWN  = 1400;  // ms before another dodge may start
const PANIC_WINDOW_MS = 280;   // window used to spot a sudden heading change
const PANIC_MIN_ANGLE = 1.75;  // rad (~100 deg): minimum heading snap for a panic dodge
const THREAT_DIST     = 420;   // px: incoming shots closer than this can force a dodge
const THREAT_TIME_MS  = 900;   // ms: the shot must be able to reach the player this soon
const FIRE_WINDOW_MS   = 400;  // ms: rolling window counting enemy shots for the maxFiring limit
const POINTER_IDLE_MS  = 5000; // ms: hide mouse indicators after this much mouse inactivity

// Ground level: player and enemies walk along this line (fraction of screen height)
const GROUND_RATIO = 0.62;
function groundY() { return H * GROUND_RATIO; }

const CHARACTERS = [
  { name:'Adriano', icon:'🏙️', shirt:'#3498db', pants:'#2c3e50', skin:'#f5cba7', hair:'#2b1d12', weapon:'snails',     loc:'Szeged',       targetLabel:'Supermarket' },
  { name:'Pali',    icon:'🌲', shirt:'#27ae60', pants:'#6b4226', skin:'#f5cba7', hair:'#6b4226', hat:'#6b4226', weapon:'pesticide',  loc:'Forest',       targetLabel:'Wooden House' },
  { name:'Attis',   icon:'🏠', shirt:'#e67e22', pants:'#dfe6e9', skin:'#f5cba7', hair:'#3d2b1f', weapon:'clothing',   loc:'Residential',  targetLabel:'His Flat' },
  { name:'Gyurka',  icon:'🏭', shirt:'#636e72', pants:'#2d3436', skin:'#f5cba7', hair:'#7f8c8d', hat:'#f2c14e', weapon:'wrenches',   loc:'Factory',      targetLabel:'Office' },
  { name:'Miki',    icon:'🏔️', shirt:'#6c5ce7', pants:'#2d3436', skin:'#f5cba7', hair:'#d4af37', weapon:'banknotes',  loc:'Switzerland',  targetLabel:'Garage' },
  { name:'Sanyi',   icon:'💻', shirt:'#00b894', pants:'#2d3436', skin:'#f5cba7', hair:'#111111', weapon:'binary',     loc:'Server Room',  targetLabel:'Mainframe' }
];

// --- Global State ---
let canvas, ctx, W, H;
let gameState = 'intro';
let difficulty = null;
let currentChar = 0;
let completed = [false,false,false,false,false,false];
let scores = [0,0,0,0,0,0];
let charGameStates = [];
let animFrame;
let lastTime = 0;
let isMobile = false;
let difficultyPreviewOn = false; // true while the difficulty-select screen is shown
let keys = {};
let touchState = { left:false, right:false, up:false, down:false, fire:false };
// Mouse controls (desktop): hold LEFT button to walk toward the cursor,
// RIGHT button fires at the cursor. mouse.x/y are canvas (screen) coordinates.
let mouse = { x: 0, y: 0, left: false, right: false, over: false, lastMoveClock: -1e9 };
// Game wall-time (ms): advances every frame in any state. Used for the
// mouse-indicator idle timeout (deterministic under headless stepping).
let globalClock = 0;

// --- Per-character game state ---
function createCharGameState(idx) {
  const diff = DIFFICULTY_CONFIG[difficulty];
  const lvl = LEVELS[idx];
  const state = {
    player: { x: 80, y: groundY() - 60, vx: 0, vy: 0, w: 36, h: 60, blinking: false, blinkTimer: 0, dying: false, dieTimer: 0, invincible: false, invTimer: 0, walkPhase: 0, facing: 1, moving: false, running: false, startY: 0, aimX: 1, aimY: 0 },
    camera: { x: 0, y: 0, targetX: 0, targetY: 0 },
    enemies: [],
    projectiles: [],
    enemyProjectiles: [],
    target: { ...lvl.target, pulsePhase: 0 },
    decorations: lvl.decorations.map(d => ({...d})),
    missionDone: false,
    rightIdle: 0,
    dodgeTimer: 0, dodgeCooldown: 0, dodgeInv: 0, dodgeDx: 0, dodgeDy: 0, dodgeMsgShown: false,
    dirWatchX: 0, dirWatchY: 0, dirWatchT: 0, clock: 0,
    enemySpawnTimer: 0,
    activeEnemies: 0,
    noEnemyFireTimer: 0,
    gyorgyi: { active: false, timer: 0, cooldown: 0, sinceLast: 0, x: 0, y: 0, wheel: 0 },
    // End-of-stage boss fight (spawned when the player reaches the goal area)
    boss: { spawned: false, active: false, defeated: false, dying: false, entering: false,
            type: lvl.enemyType,
            x: 0, y: 0, w: 84, h: 108, hp: 0, maxHp: 0, wpIndex: 0,
            pauseUntil: 0, shootTimer: 0, dieTimer: 0, seed: Math.random(), walkPhase: 0,
            speechText: '', speechUntil: 0 }
  };
  // Start a little below the sky/ground line so it is obvious the player can walk down
  const bandTop = groundY() - state.player.h;
  const bandBottom = H - 12 - state.player.h;
  state.player.startY = bandTop + Math.min(90, Math.max(0, (bandBottom - bandTop) * 0.25));
  state.player.y = state.player.startY;
  spawnEnemies(state, idx, diff.enemyCount);
  return state;
}

// --- Enemy Spawning ---
function spawnEnemies(state, charIdx, count) {
  const lvl = LEVELS[charIdx];
  const startX = Math.max(state.player.x + 200, 300);
  for (let i = 0; i < count; i++) {
    const ex = startX + i * (lvl.width - startX - 400) / Math.max(count - 1, 1) + (Math.random() - 0.5) * 200;
    state.enemies.push({
      x: Math.min(ex, lvl.width - 300),
      y: groundY() - 54,
      w: 42, h: 54,
      type: lvl.enemyType,
      alive: true,
      dying: false,
      dieTimer: 0,
      respawnTimer: 0,
      shootTimer: Math.random() * DIFFICULTY_CONFIG[difficulty].enemyFireRate,
      vx: (Math.random() - 0.5) * 1,
      vy: (Math.random() - 0.5) * 0.8,
      facing: 1,
      scared: 0,
      blockAI: Math.random() < 0.5,
      toHouse: charIdx === 1 && Math.random() < 0.4,
      frame: 0,
      seed: Math.random(),
      walkPhase: Math.random() * Math.PI * 2
    });
  }
  state.activeEnemies = count;
}

function respawnEnemy(state, charIdx, enemy) {
  const diff = DIFFICULTY_CONFIG[difficulty];
  const lvl = LEVELS[charIdx];
  // Respawn in visible area, ahead of player
  let nx = state.camera.x + W * 0.5 + Math.random() * W * 0.4;
  nx = Math.min(nx, lvl.width - 200);
  enemy.x = nx;
  enemy.y = groundY() - enemy.h;
  enemy.scared = 0;
  enemy.alive = true;
  enemy.dying = false;
  enemy.dieTimer = 0;
  enemy.respawnTimer = 0;
  enemy.shootTimer = Math.random() * diff.enemyFireRate;
  enemy.frame = 0;
  enemy.walkPhase = Math.random() * Math.PI * 2;
  enemy.vx = (Math.random() - 0.5) * 1;
  enemy.vy = (Math.random() - 0.5) * 0.8;
}

// --- Particle System ---
let particles = [];

function spawnParticle(x, y, vx, vy, life, size, color, gravity) {
  particles.push({ x, y, vx, vy, life, maxLife: life, size, color, gravity: gravity || 0 });
}

// Floating text particle (e.g. the "DODGED!" celebration): drifts up, fades out.
function spawnFloatText(x, y, text, life, color) {
  particles.push({ x, y, vx: 0, vy: -0.028, life, maxLife: life, size: 0,
                   color: color || '#ffd700', gravity: 0, text });
}

function spawnDust(x, y) {
  spawnParticle(x + (Math.random() - 0.5) * 10, y - 2,
    (Math.random() - 0.5) * 0.5, -0.2 - Math.random() * 0.4,
    450, 2 + Math.random() * 2, 'rgba(160,160,160,0.55)');
}

function spawnBurst(x, y, color, n) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = 0.8 + Math.random() * 2.6;
    spawnParticle(x, y, Math.cos(a) * s, Math.sin(a) * s,
      350 + Math.random() * 250, 1.5 + Math.random() * 2.5, color, 0.06);
  }
}

function spawnAmbient(state) {
  const cam = state.camera;
  if (currentChar === 1 && Math.random() < 0.06) {
    // falling leaves in the forest
    spawnParticle(cam.x + Math.random() * W, cam.y - 10,
      -0.3 - Math.random() * 0.3, 0.5 + Math.random() * 0.5, 7000, 3, '#8BC34A');
  } else if (currentChar === 4 && Math.random() < 0.12) {
    // snow in Switzerland
    spawnParticle(cam.x + Math.random() * W, cam.y - 10,
      0.2 + Math.random() * 0.3, 0.7 + Math.random() * 0.5, 7000, 2 + Math.random() * 1.5, 'rgba(255,255,255,0.85)');
  } else if (currentChar === 5 && Math.random() < 0.05) {
    // rising data sparks in the server room
    spawnParticle(cam.x + Math.random() * W, cam.y + H * Math.random(),
      0, -0.6 - Math.random() * 0.5, 2500, 1.5 + Math.random() * 1.5, '#00e5b0');
  } else if (currentChar === 0 && Math.random() < 0.03) {
    // city dust
    spawnParticle(cam.x + Math.random() * W, groundY() + 6,
      0.3 + Math.random() * 0.3, -0.1, 3000, 2, 'rgba(200,200,200,0.4)');
  }
}

function updateParticles(dt) {
  const step = dt / 16.6;
  for (let i = particles.length - 1; i >= 0; i--) {
    const pt = particles[i];
    pt.life -= dt;
    if (pt.life <= 0) { particles.splice(i, 1); continue; }
    pt.vy += pt.gravity * step;
    pt.x += pt.vx * step;
    pt.y += pt.vy * step;
  }
}

function drawParticles(cam) {
  const prevAlign = ctx.textAlign;
  for (const pt of particles) {
    ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
    if (pt.text) {
      ctx.font = 'bold 17px Arial';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(0,0,0,0.7)';
      ctx.fillText(pt.text, pt.x - cam.x + 1.5, pt.y - cam.y + 1.5);
      ctx.fillStyle = pt.color;
      ctx.fillText(pt.text, pt.x - cam.x, pt.y - cam.y);
      continue;
    }
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(pt.x - cam.x, pt.y - cam.y, pt.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = prevAlign;
}

// Random depth within the walkable ground band (0 = far edge, 1 = near edge)
function bandOff() { return 0.05 + Math.random() * 0.9; }

// --- Level Definitions ---
const LEVELS = [
  { width: 5000, enemyType: 'shopper',      target: { x: 4600, y: 0, w: 160, h: 200 }, decorations: [], bgColors: { sky: '#87CEEB', ground: '#808080', building: '#b0b0b0' } },
  { width: 5000, enemyType: 'ant',          target: { x: 4600, y: 0, w: 140, h: 180 }, decorations: [], bgColors: { sky: '#87CEEB', ground: '#228B22', tree: '#2d5a27' } },
  { width: 5000, enemyType: 'bikini',       target: { x: 4600, y: 0, w: 130, h: 200 }, decorations: [], bgColors: { sky: '#87CEEB', ground: '#90ee90', building: '#deb887' } },
  { width: 5000, enemyType: 'worker',       target: { x: 4600, y: 0, w: 120, h: 160 }, decorations: [], bgColors: { sky: '#a0a0a0', ground: '#606060', metal: '#808080' } },
  { width: 5000, enemyType: 'flying',       target: { x: 4600, y: 0, w: 150, h: 170 }, decorations: [], bgColors: { sky: '#87CEEB', ground: '#fff', mountain: '#dcdcdc' } },
  { width: 5000, enemyType: 'serverEnemy',  target: { x: 4600, y: 0, w: 120, h: 220 }, decorations: [], bgColors: { sky: '#1a1a2e', ground: '#2d2d44', rack: '#333355' } }
];

function generateCityDecorations() {
  const decs = [];
  const gy = groundY();
  for (let x = 200; x < 4800; x += 300 + Math.random() * 200) {
    const bh = H * 0.4 + Math.random() * H * 0.12;
    decs.push({ type: 'building', x, y: gy - bh, w: 150 + Math.random() * 120, h: bh, color: `hsl(${200 + Math.random()*40}, 20%, ${50 + Math.random()*20}%)` });
    decs.push({ type: 'streetlight', x: x + 50, y: gy - 64, w: 8, h: 64 });
    if (Math.random() < 0.4) decs.push({ type: 'car', x: x + 100, y: gy - 30, w: 60, h: 30, color: `hsl(${Math.random()*360}, 60%, 50%)` });
    if (Math.random() < 0.55) {
      // Street tree: varied size/shape/colour, planted anywhere along the kerb band
      const th = 40 + Math.random() * 38;
      const variant = treeVariant();
      const tw = treeWidthFor(variant, th);
      const nearHorizon = Math.random() < 0.4;
      const bo = 0.05 + Math.random() * 0.8;
      const d = { type: 'tree', x: x + 110 + Math.random() * 90, w: tw, h: th,
                  variant, color: treeLeafColor(), trunk: treeTrunkColor() };
      if (nearHorizon) d.y = gy - th; else d.bandOff = bo;
      decs.push(d);
    }
  }
  // Street furniture along the road edge and clutter on the asphalt
  for (let x = 120; x < 4800; x += 90 + Math.random() * 70) {
    const r = Math.random();
    if (r < 0.22) decs.push({ type: 'bench', x, bandOff: 0.05 + Math.random() * 0.12, w: 46, h: 26 });
    else if (r < 0.38) decs.push({ type: 'cone', x: x + 30, bandOff: bandOff(), w: 14, h: 18 });
    else if (r < 0.52) decs.push({ type: 'hydrant', x: x + 10, bandOff: 0.1 + Math.random() * 0.3, w: 12, h: 20 });
    else if (r < 0.66) decs.push({ type: 'trashcan', x: x + 40, bandOff: 0.08 + Math.random() * 0.25, w: 16, h: 22 });
    else if (r < 0.74) decs.push({ type: 'busstop', x: x + 20, bandOff: 0.04 + Math.random() * 0.1, w: 24, h: 46 });
  }
  // Road wear: potholes, manholes and patches scattered across the asphalt
  for (let x = 60; x < 4900; x += 110 + Math.random() * 90) {
    const r = Math.random();
    if (r < 0.14) decs.push({ type: 'pothole', x, bandOff: bandOff(), w: 28 + Math.random() * 30, h: 10 });
    else if (r < 0.56) decs.push({ type: 'manhole', x: x + 40, bandOff: bandOff(), w: 26, h: 12 });
    else if (r < 0.82) decs.push({ type: 'roadpatch', x: x + 20, bandOff: bandOff(), w: 40 + Math.random() * 30, h: 8 });
  }
  return decs;
}

// Tree palette helpers - vary leaf and trunk tones so scenery never looks stamped.
function treeLeafColor() {
  const r = Math.random();
  if (r < 0.6) return `hsl(${100 + Math.random() * 35}, ${45 + Math.random() * 20}%, ${24 + Math.random() * 14}%)`;
  if (r < 0.8) return `hsl(${80 + Math.random() * 20}, ${40 + Math.random() * 15}%, ${30 + Math.random() * 12}%)`;
  return `hsl(${135 + Math.random() * 25}, ${40 + Math.random() * 15}%, ${18 + Math.random() * 10}%)`;
}
function treeTrunkColor() {
  return ['#4a2f00', '#5c3a1a', '#3d2b1f', '#6b4423'][Math.floor(Math.random() * 4)];
}
const TREE_VARIANTS = ['classic', 'pine', 'round', 'bushy', 'tall'];
function treeVariant() { return TREE_VARIANTS[Math.floor(Math.random() * TREE_VARIANTS.length)]; }
// Foliage width derived from height per variant, so trees never look like thin
// sticks: pines stay narrow-ish, round/bushy trees are wide relative to height.
function treeWidthFor(variant, th) {
  let f;
  if (variant === 'tall') f = 0.42 + Math.random() * 0.14;
  else if (variant === 'pine') f = 0.55 + Math.random() * 0.18;
  else if (variant === 'classic') f = 0.62 + Math.random() * 0.22;
  else if (variant === 'round') f = 0.78 + Math.random() * 0.26;
  else f = 0.82 + Math.random() * 0.28; // bushy
  return Math.round(th * f);
}

function generateForestDecorations() {
  const decs = [];
  const gy = groundY();
  // Trees grow irregularly: singletons and small clusters, uneven spacing,
  // mixed sizes, shapes and tones. Most are planted anywhere in the walkable
  // band (any ground Y), a few stay near the horizon line. Trees lower in the
  // band are drawn slightly larger so depth reads naturally.
  let x = 80 + Math.random() * 60;
  let placed = 0, bandCount = 0;
  while (x < 4750) {
    const cluster = Math.random() < 0.35 ? 2 + Math.floor(Math.random() * 3) : 1;
    for (let c = 0; c < cluster; c++) {
      const tx = x + c * (30 + Math.random() * 50) + Math.random() * 20;
      placed++;
      // At least half of all trees grow somewhere inside the walkable band;
      // the rest stay on the horizon line as a backdrop tree line.
      const nearHorizon = Math.random() < 0.28 && bandCount >= placed * 0.5;
      if (!nearHorizon) bandCount++;
      // Bias tree depth toward the horizon: deep-band trees are drawn after the
      // player and the biggest ones can hide it, so keep the foreground sparse.
      const bo = nearHorizon ? Math.random() * 0.06 : 0.06 + Math.pow(Math.random(), 1.4) * 0.89;
      const scale = 0.62 + bo * 0.75;
      const th = (H * 0.26 + Math.random() * H * 0.14) * scale;
      const variant = treeVariant();
      const tw = Math.round(treeWidthFor(variant, th) * (0.85 + bo * 0.3));
      const d = { type: 'tree', x: tx, w: tw, h: th, variant, color: treeLeafColor(), trunk: treeTrunkColor() };
      if (nearHorizon) d.y = gy - th; else d.bandOff = bo;
      decs.push(d);
    }
    x += 90 + Math.random() * 200;
    if (Math.random() < 0.3) x += 140 + Math.random() * 260; // occasional glade
  }
  // A few horizon bushes/flowers/rocks tie the tree line together
  for (let bx = 150; bx < 4800; bx += 120 + Math.random() * 100) {
    if (Math.random() < 0.3) decs.push({ type: 'bush', x: bx + 60, y: gy - 25, w: 40, h: 25, color: treeLeafColor() });
    if (Math.random() < 0.2) decs.push({ type: 'flower', x: bx + 30, y: gy - 15, w: 10, h: 15 });
    if (Math.random() < 0.15) decs.push({ type: 'rock', x: bx + 80, y: gy - 15, w: 25, h: 15 });
  }
  // Undergrowth scattered through the walkable grass
  for (let gx = 60; gx < 4900; gx += 55 + Math.random() * 45) {
    const r = Math.random();
    if (r < 0.42) decs.push({ type: 'grass', x: gx, bandOff: bandOff(), w: 14, h: 12 });
    else if (r < 0.62) decs.push({ type: 'flower', x: gx + 20, bandOff: bandOff(), w: 10, h: 15 });
    else if (r < 0.74) decs.push({ type: 'bush', x: gx + 10, bandOff: bandOff(), w: 34 + Math.random() * 14, h: 22, color: treeLeafColor() });
    else if (r < 0.82) decs.push({ type: 'mushroom', x: gx + 30, bandOff: bandOff(), w: 11, h: 13 });
    else if (r < 0.88) decs.push({ type: 'rock', x: gx + 15, bandOff: bandOff(), w: 20, h: 13 });
    else if (r < 0.93) decs.push({ type: 'stump', x: gx + 25, bandOff: bandOff(), w: 18, h: 14 });
    else if (r < 0.97) decs.push({ type: 'log', x: gx + 5, bandOff: bandOff(), w: 52, h: 14 });
  }
  return decs;
}

function generateResidentialDecorations() {
  const decs = [];
  const gy = groundY();
  for (let x = 200; x < 4800; x += 250 + Math.random() * 150) {
    const hh = H * 0.36 + Math.random() * H * 0.1;
    decs.push({ type: 'house', x, y: gy - hh, w: 130 + Math.random() * 90, h: hh, color: `hsl(${30 + Math.random()*30}, 50%, ${60 + Math.random()*15}%)` });
    if (Math.random() < 0.4) decs.push({ type: 'fence', x: x + 120, y: gy - 20, w: 80, h: 20 });
    if (Math.random() < 0.3) decs.push({ type: 'car', x: x + 60, y: gy - 28, w: 55, h: 28, color: `hsl(${Math.random()*360}, 50%, 45%)` });
    if (Math.random() < 0.4) {
      // Yard tree beside the house, anywhere in the band or on the horizon
      const th = 45 + Math.random() * 40;
      const variant = treeVariant();
      const tw = treeWidthFor(variant, th);
      const bo = Math.random() < 0.5 ? Math.random() * 0.15 : 0.2 + Math.random() * 0.7;
      const d = { type: 'tree', x: x - 40 + Math.random() * 30, w: tw, h: th,
                  variant, color: treeLeafColor(), trunk: treeTrunkColor() };
      if (bo <= 0.15) d.y = gy - th; else d.bandOff = bo;
      decs.push(d);
    }
  }
  // Garden life along the walkable strip
  for (let x = 100; x < 4800; x += 80 + Math.random() * 60) {
    const r = Math.random();
    if (r < 0.24) decs.push({ type: 'hedge', x, bandOff: 0.05 + Math.random() * 0.15, w: 60, h: 22 });
    else if (r < 0.34) {
      const gth = 38 + Math.random() * 34;
      const gv = treeVariant();
      decs.push({ type: 'tree', x: x + 15, bandOff: bandOff(), w: treeWidthFor(gv, gth), h: gth,
                 variant: gv, color: treeLeafColor(), trunk: treeTrunkColor() });
    }
    else if (r < 0.50) decs.push({ type: 'flowerpot', x: x + 25, bandOff: bandOff(), w: 13, h: 15 });
    else if (r < 0.62) decs.push({ type: 'mailbox', x: x + 40, bandOff: 0.08 + Math.random() * 0.2, w: 13, h: 32 });
    else if (r < 0.72) decs.push({ type: 'streetlamp', x: x + 10, bandOff: 0.04 + Math.random() * 0.12, w: 8, h: 52 });
    else if (r < 0.80) decs.push({ type: 'bike', x: x + 30, bandOff: bandOff(), w: 42, h: 26 });
    else if (r < 0.88) decs.push({ type: 'gnome', x: x + 50, bandOff: bandOff(), w: 12, h: 20 });
  }
  return decs;
}

function generateFactoryDecorations() {
  const decs = [];
  const gy = groundY();
  for (let x = 200; x < 4800; x += 350 + Math.random() * 200) {
    const mh = H * 0.28 + Math.random() * H * 0.08;
    decs.push({ type: 'machine', x, y: gy - mh, w: 110 + Math.random() * 40, h: mh, color: ['#666', '#5d6d7e', '#6c7a89', '#7f8c8d'][Math.floor(Math.random() * 4)] });
    decs.push({ type: 'conveyor', x: x + 120, y: gy - 15, w: 150, h: 15 });
    if (Math.random() < 0.5) {
      // Crates stacked by the machines or scattered on the slab
      const cw = 24 + Math.random() * 14;
      const cd = { type: 'crate', x: x + 180 + Math.random() * 60, w: cw, h: cw };
      if (Math.random() < 0.4) cd.y = gy - cw; else cd.bandOff = bandOff();
      decs.push(cd);
    }
    if (Math.random() < 0.3) decs.push({ type: 'pipe', x: x + 50, y: H * 0.16, w: 10, h: H * 0.28 });
  }
  // Workshop clutter on the factory slab
  for (let x = 80; x < 4800; x += 85 + Math.random() * 65) {
    const r = Math.random();
    if (r < 0.24) decs.push({ type: 'barrel', x, bandOff: bandOff(), w: 20, h: 26, color: Math.random() < 0.5 ? '#2e86c1' : '#b3542e' });
    else if (r < 0.40) decs.push({ type: 'toolbox', x: x + 25, bandOff: bandOff(), w: 26, h: 14 });
    else if (r < 0.52) decs.push({ type: 'pallet', x: x + 40, bandOff: bandOff(), w: 38, h: 10 });
    else if (r < 0.62) decs.push({ type: 'extinguisher', x: x + 15, bandOff: 0.06 + Math.random() * 0.2, w: 10, h: 22 });
    else if (r < 0.70) decs.push({ type: 'toolrack', x: x + 55, bandOff: 0.05 + Math.random() * 0.18, w: 30, h: 40 });
  }
  // Floor wear: oil stains, hazard stripes and stray bolts
  for (let x = 60; x < 4900; x += 100 + Math.random() * 80) {
    const r = Math.random();
    if (r < 0.38) decs.push({ type: 'oilstain', x, bandOff: bandOff(), w: 26 + Math.random() * 22, h: 8 });
    else if (r < 0.60) decs.push({ type: 'hazardstripe', x: x + 30, bandOff: bandOff(), w: 60, h: 6 });
    else if (r < 0.78) decs.push({ type: 'bolt', x: x + 10, bandOff: bandOff(), w: 5, h: 5 });
  }
  return decs;
}

function generateSwissDecorations() {
  const decs = [];
  const gy = groundY();
  for (let x = 100; x < 4800; x += 400 + Math.random() * 200) {
    const mh = H * 0.4 + Math.random() * H * 0.08;
    decs.push({ type: 'mountain', x, y: gy - mh, w: 200 + Math.random() * 100, h: mh });
    if (Math.random() < 0.65) {
      // Pine groups of 1-3, varied heights/tones, scattered through the meadow band
      const n = 1 + Math.floor(Math.random() * 2.4);
      for (let i = 0; i < n; i++) {
        const nearHorizon = Math.random() < 0.35;
        const bo = 0.06 + Math.random() * 0.84;
        const ph = (44 + Math.random() * 42) * (0.7 + bo * 0.55);
        const pw = Math.round(ph * (0.5 + Math.random() * 0.22));
        const d = { type: 'pine', x: x + 110 + i * (35 + Math.random() * 35) + Math.random() * 25, w: pw, h: ph,
                    color: `hsl(${115 + Math.random() * 30}, ${35 + Math.random() * 20}%, ${15 + Math.random() * 12}%)`, trunk: '#4a2f00' };
        if (nearHorizon) d.y = gy - ph; else d.bandOff = bo;
        decs.push(d);
      }
    }
    if (Math.random() < 0.3) decs.push({ type: 'chalet', x: x + 250, y: gy - 50, w: 60, h: 50 });
    if (Math.random() < 0.2) decs.push({ type: 'flower', x: x + 100, y: gy - 12, w: 8, h: 12 });
  }
  // Alpine life scattered across the snowy meadow
  for (let x = 80; x < 4800; x += 90 + Math.random() * 70) {
    const r = Math.random();
    if (r < 0.26) decs.push({ type: 'rock', x, bandOff: bandOff(), w: 22 + Math.random() * 16, h: 14 });
    else if (r < 0.46) decs.push({ type: 'shrub', x: x + 25, bandOff: bandOff(), w: 22, h: 15 });
    else if (r < 0.56) decs.push({ type: 'stump', x: x + 45, bandOff: bandOff(), w: 16, h: 12 });
    else if (r < 0.64) decs.push({ type: 'flower', x: x + 60, bandOff: bandOff(), w: 9, h: 13 });
    else if (r < 0.72) decs.push({ type: 'snowman', x: x + 35, bandOff: 0.15 + Math.random() * 0.5, w: 22, h: 36 });
    else if (r < 0.86) decs.push({ type: 'cow', x: x + 15, bandOff: bandOff(), w: 46, h: 32 });
  }
  // Snow patches and flat stones on the ground
  for (let x = 50; x < 4900; x += 120 + Math.random() * 90) {
    const r = Math.random();
    if (r < 0.40) decs.push({ type: 'snowpatch', x, bandOff: bandOff(), w: 44 + Math.random() * 34, h: 10 });
    else if (r < 0.62) decs.push({ type: 'flatstone', x: x + 40, bandOff: bandOff(), w: 24, h: 9 });
  }
  return decs;
}

function generateServerDecorations() {
  const decs = [];
  const gy = groundY();
  for (let x = 150; x < 4800; x += 200 + Math.random() * 100) {
    const sh = H * 0.38 + Math.random() * H * 0.1;
    decs.push({ type: 'server', x, y: gy - sh, w: 58 + Math.random() * 22, h: sh,
                color: `hsl(${235 + Math.random() * 20}, ${22 + Math.random() * 12}%, ${13 + Math.random() * 7}%)` });
    if (Math.random() < 0.5) decs.push({ type: 'cable', x: x + 60, y: H * 0.15, w: 80, h: 5 });
    if (Math.random() < 0.3) decs.push({ type: 'fan', x: x + 100, y: H * 0.4, w: 20, h: 20 });
    if (Math.random() < 0.4) decs.push({ type: 'light', x: x + 30, y: H * 0.25, w: 6, h: 6 });
  }
  // Hardware clutter on the data-centre floor
  for (let x = 90; x < 4800; x += 95 + Math.random() * 70) {
    const r = Math.random();
    if (r < 0.26) decs.push({ type: 'coolunit', x, bandOff: 0.06 + Math.random() * 0.3, w: 34, h: 42 });
    else if (r < 0.42) decs.push({ type: 'cablereel', x: x + 30, bandOff: bandOff(), w: 26, h: 26 });
    else if (r < 0.56) decs.push({ type: 'statuspanel', x: x + 55, bandOff: 0.05 + Math.random() * 0.25, w: 20, h: 32 });
  }
  // Floor furniture: vents, cable bundles and marking stripes
  for (let x = 60; x < 4900; x += 105 + Math.random() * 80) {
    const r = Math.random();
    if (r < 0.36) decs.push({ type: 'floorvent', x, bandOff: bandOff(), w: 32, h: 14 });
    else if (r < 0.66) decs.push({ type: 'cablebundle', x: x + 30, bandOff: bandOff(), w: 62, h: 8 });
    else if (r < 0.82) decs.push({ type: 'floormark', x: x + 15, bandOff: bandOff(), w: 52, h: 4 });
  }
  return decs;
}

// --- Collision Detection ---
function aabbCheck(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function aabbCheckExpanded(a, b, expand) {
  return a.x - expand < b.x + b.w && a.x + a.w + expand > b.x && a.y - expand < b.y + b.h && a.y + a.h + expand > b.y;
}

// --- Drawing Functions ---
function drawBackground(charIdx, cam) {
  const lvl = LEVELS[charIdx];
  const bg = lvl.bgColors;
  // Horizon shifts with the camera; fills are extended so panning never reveals voids
  const hor = groundY() - cam.y;
  // Sky: rich multi-stop gradient — deep zenith, base tone, warm horizon glow
  const grad = ctx.createLinearGradient(0, -240, 0, hor);
  grad.addColorStop(0, tint(bg.sky, 0.68));
  grad.addColorStop(0.55, bg.sky);
  grad.addColorStop(1, tint(bg.sky, 1.22));
  ctx.fillStyle = grad;
  ctx.fillRect(0, -240, W, hor + 240);
  // Soft atmospheric haze band just above the horizon for depth
  const haze = ctx.createLinearGradient(0, hor - 110, 0, hor);
  haze.addColorStop(0, 'rgba(255,255,255,0)');
  haze.addColorStop(1, 'rgba(255,255,255,0.14)');
  ctx.fillStyle = haze;
  ctx.fillRect(0, hor - 110, W, 110);
  // Ground: vertical gradient, lighter near the horizon, darker toward the viewer
  const ggrad = ctx.createLinearGradient(0, hor, 0, H + 240);
  ggrad.addColorStop(0, tint(bg.ground, 1.16));
  ggrad.addColorStop(0.45, bg.ground);
  ggrad.addColorStop(1, tint(bg.ground, 0.62));
  ctx.fillStyle = ggrad;
  ctx.fillRect(0, hor, W, H + 240 - hor);
  // Ground edge highlight so the walk band reads clearly
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.fillRect(0, hor, W, 3);
  // Perspective seams anchored to world X: the ground texture scrolls with the
  // camera instead of sitting static on screen. Light seams on dark ground,
  // dark seams on light ground (sibling-project technique).
  const gn = parseInt(bg.ground.slice(1), 16);
  const glum = 0.299 * ((gn >> 16) & 255) + 0.587 * ((gn >> 8) & 255) + 0.114 * (gn & 255);
  ctx.strokeStyle = glum > 128 ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 2;
  const seamOff = -(((cam.x % 90) + 90) % 90);
  for (let x = seamOff; x < W + 120; x += 90) {
    ctx.beginPath();
    ctx.moveTo(x, hor);
    ctx.lineTo(x - 60, H + 20);
    ctx.stroke();
  }
  // Depth shading toward the bottom of the walk band
  const vgrad = ctx.createLinearGradient(0, hor, 0, H);
  vgrad.addColorStop(0, 'rgba(0,0,0,0)');
  vgrad.addColorStop(1, 'rgba(0,0,0,0.30)');
  ctx.fillStyle = vgrad;
  ctx.fillRect(0, hor, W, H - hor);

  if (charIdx === 0) drawCityBG(cam);
  else if (charIdx === 1) drawForestBG(cam);
  else if (charIdx === 2) drawResidentialBG(cam);
  else if (charIdx === 3) drawFactoryBG(cam);
  else if (charIdx === 4) drawSwissBG(cam);
  else if (charIdx === 5) drawServerBG(cam);
}

function drawCityBG(cam) {
  const hor = groundY() - cam.y;
  // Drifting clouds (lag behind the camera for vertical parallax)
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  for (let i = 0; i < 6; i++) {
    const cx = ((i * 420 - cam.x * 0.1 - Date.now() * 0.012) % (W + 600) + W + 600) % (W + 600) - 200;
    const cy = 40 + (i % 3) * 40 - cam.y * 0.35;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 55, 16, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 38, cy - 9, 36, 13, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Distant buildings silhouette (grounded to the horizon)
  ctx.fillStyle = '#6c7a89';
  for (let i = 0; i < 20; i++) {
    const bx = (i * 250 - cam.x * 0.3) % (W + 500) - 100;
    const bh = 80 + Math.sin(i * 1.7) * 60;
    ctx.fillRect(bx, hor - bh, 125, bh);
  }
  // Road markings — dash phase is anchored to world space (lineDashOffset = cam.x)
  // so the stripes scroll past with the camera instead of sitting static on screen
  ctx.strokeStyle = '#fff';
  ctx.setLineDash([20, 15]);
  ctx.lineDashOffset = cam.x;
  ctx.lineWidth = 2;
  const roadY = hor + (H - groundY()) * 0.45;
  ctx.beginPath();
  ctx.moveTo(0, roadY);
  ctx.lineTo(W, roadY);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.lineDashOffset = 0;
}

function drawForestBG(cam) {
  const hor = groundY() - cam.y;
  // Distant trees (varied shapes and sizes so the tree line never looks stamped)
  const bgVariants = ['classic', 'pine', 'round', 'tall'];
  for (let i = 0; i < 30; i++) {
    const tx = (i * 180 - cam.x * 0.2) % (W + 400) - 100;
    const th = 68 + (i % 3) * 14;
    const tw = Math.round(th * (0.55 + (i % 4) * 0.12));
    drawTreeVariant(tx, hor - th, tw, th, { variant: bgVariants[i % bgVariants.length], color: '#1a4a1a' });
  }
  // Grass tufts
  ctx.fillStyle = '#2d8b2d';
  for (let i = 0; i < 50; i++) {
    const gx = (i * 100 - cam.x * 0.8) % W;
    ctx.fillRect(gx, hor, 3, -8);
  }
}

function drawResidentialBG(cam) {
  const hor = groundY() - cam.y;
  // Distant buildings
  ctx.fillStyle = '#c4a882';
  for (let i = 0; i < 15; i++) {
    const bx = (i * 300 - cam.x * 0.3) % (W + 600) - 150;
    ctx.fillRect(bx, hor - 120, 150, 120);
    // Windows
    ctx.fillStyle = '#ffd700';
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
      ctx.fillRect(bx + 15 + c * 45, hor - 110 + r * 35, 20, 25);
    }
    ctx.fillStyle = '#c4a882';
  }
}

function drawFactoryBG(cam) {
  const cy = -cam.y * 0.4;
  // Ceiling beams
  ctx.strokeStyle = '#555';
  ctx.lineWidth = 4;
  for (let i = 0; i < 10; i++) {
    const bx = (i * 500 - cam.x * 0.5) % (W + 1000);
    ctx.beginPath(); ctx.moveTo(bx, cy); ctx.lineTo(bx, H * 0.15 + cy); ctx.stroke();
  }
  // Horizontal beam
  ctx.fillStyle = '#4a4a4a';
  ctx.fillRect(0, H * 0.12 + cy, W, 8);
}

function drawSwissBG(cam) {
  const hor = groundY() - cam.y;
  // Snow-capped mountains in background
  ctx.fillStyle = '#b0c4de';
  for (let i = 0; i < 8; i++) {
    const mx = (i * 600 - cam.x * 0.15) % (W + 1200) - 300;
    const mh = 150 + Math.sin(i * 2.1) * 80;
    ctx.beginPath();
    ctx.moveTo(mx, hor);
    ctx.lineTo(mx + 150, hor - mh);
    ctx.lineTo(mx + 300, hor);
    ctx.fill();
    // Snow cap
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.moveTo(mx + 100, hor - mh + 30);
    ctx.lineTo(mx + 150, hor - mh);
    ctx.lineTo(mx + 200, hor - mh + 30);
    ctx.fill();
    ctx.fillStyle = '#b0c4de';
  }
}

function drawServerBG(cam) {
  const hor = groundY() - cam.y;
  const cy = -cam.y * 0.4;
  // Floor tiles
  ctx.fillStyle = '#2a2a4a';
  for (let i = 0; i < 30; i++) {
    const tx = (i * 80 - cam.x * 0.9) % (W + 200);
    ctx.fillRect(tx, hor, 75, 3);
  }
  // Ceiling lights
  ctx.fillStyle = '#4a4a6a';
  for (let i = 0; i < 15; i++) {
    const lx = (i * 350 - cam.x * 0.4) % (W + 500);
    ctx.fillRect(lx, cy, 40, 6);
    ctx.fillStyle = 'rgba(100,200,255,0.1)';
    ctx.fillRect(lx - 20, 6 + cy, 80, H * 0.3);
    ctx.fillStyle = '#4a4a6a';
  }
}

// Draw a tree by variant so scenery never looks stamped:
// classic = single triangle, pine = stacked tiers, round = blobby crown,
// bushy = wide low crown, tall = narrow spire. Leaf/trunk tones come from the
// decoration (d.color / d.trunk) with sensible fallbacks.
function drawTreeVariant(x, y, w, h, d) {
  const leaf = d.color || '#228B22';
  const trunk = d.trunk || '#4a2f00';
  const variant = d.variant || 'classic';
  const tw = Math.max(5, w * 0.18);
  // Trunk with a horizontal light-to-dark gradient
  const tgrad = ctx.createLinearGradient(x + w / 2 - tw / 2, 0, x + w / 2 + tw / 2, 0);
  tgrad.addColorStop(0, tint(trunk, 1.25));
  tgrad.addColorStop(1, tint(trunk, 0.7));
  ctx.fillStyle = tgrad;
  if (variant === 'round' || variant === 'bushy') {
    ctx.fillRect(x + w / 2 - tw / 2, y + h * 0.55, tw, h * 0.45);
  } else {
    ctx.fillRect(x + w / 2 - tw / 2, y + h * 0.45, tw, h * 0.55);
  }
  // Foliage: vertical gradient, sunlit crown over a shaded underside
  const lgrad = ctx.createLinearGradient(0, y, 0, y + h);
  lgrad.addColorStop(0, tint(leaf, 1.3));
  lgrad.addColorStop(0.6, leaf);
  lgrad.addColorStop(1, tint(leaf, 0.68));
  ctx.fillStyle = lgrad;
  if (variant === 'classic') {
    ctx.beginPath();
    ctx.moveTo(x, y + h * 0.5);
    ctx.lineTo(x + w / 2, y);
    ctx.lineTo(x + w, y + h * 0.5);
    ctx.closePath();
    ctx.fill();
  } else if (variant === 'pine') {
    for (let i = 0; i < 3; i++) {
      const tierTop = y + i * h * 0.2;
      const spread = (w / 2) * (0.55 + i * 0.2);
      ctx.beginPath();
      ctx.moveTo(x + w / 2 - spread, tierTop + h * 0.32);
      ctx.lineTo(x + w / 2, tierTop);
      ctx.lineTo(x + w / 2 + spread, tierTop + h * 0.32);
      ctx.closePath();
      ctx.fill();
    }
  } else if (variant === 'round') {
    const cx = x + w / 2, cy = y + h * 0.38;
    const r = Math.min(w * 0.55, h * 0.4);
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(cx - r * 0.72, cy + r * 0.5, r * 0.72, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(cx + r * 0.72, cy + r * 0.5, r * 0.72, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(cx, cy - r * 0.62, r * 0.78, 0, Math.PI * 2); ctx.fill();
  } else if (variant === 'bushy') {
    const cx = x + w / 2, cy = y + h * 0.42;
    ctx.beginPath(); ctx.ellipse(cx, cy, w * 0.5, h * 0.28, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(cx - w * 0.28, cy - h * 0.1, w * 0.3, h * 0.2, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(cx + w * 0.28, cy - h * 0.1, w * 0.3, h * 0.2, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(cx, cy - h * 0.18, w * 0.32, h * 0.22, 0, 0, Math.PI * 2); ctx.fill();
  } else { // tall spire
    ctx.beginPath();
    ctx.moveTo(x + w * 0.18, y + h * 0.62);
    ctx.lineTo(x + w / 2, y);
    ctx.lineTo(x + w * 0.82, y + h * 0.62);
    ctx.closePath();
    ctx.fill();
  }
}

// Ground-contact baseline (world Y) used for depth sorting: band items sit on
// the walkable band, explicit items stand at their baked y + h.
function decoBaseY(d) {
  return d.bandOff !== undefined
    ? groundY() + d.bandOff * (H - 12 - groundY())
    : d.y + d.h;
}

// Draw every decoration of the current character (kept for compatibility; the
// render pass now calls drawDecoration directly so it can depth-sort).
function drawDecorations(charIdx, cam) {
  const state = charGameStates[currentChar];
  for (const d of state.decorations) drawDecoration(d, cam);
}

// Draw a single decoration at its world position.
function drawDecoration(d, cam) {
    const sx = d.x - cam.x;
    // Band items (bandOff 0..1) sit anywhere in the walkable ground area and
    // stay planted on the ground even after a resize.
    const sy = (d.bandOff !== undefined
      ? groundY() + d.bandOff * (H - 12 - groundY()) - d.h
      : d.y) - cam.y;
    if (sx + d.w < -50 || sx > W + 50) return;

    ctx.save();
    if (d.type === 'building') {
      const bcol = d.color || '#888';
      const bgrad = ctx.createLinearGradient(0, sy, 0, sy + d.h);
      bgrad.addColorStop(0, tint(bcol, 1.18));
      bgrad.addColorStop(1, tint(bcol, 0.72));
      ctx.fillStyle = bgrad;
      ctx.fillRect(sx, sy, d.w, d.h);
      ctx.fillStyle = '#ffd700';
      for (let r = 0; r < Math.floor(d.h / 40); r++)
        for (let c = 0; c < Math.floor(d.w / 30); c++)
          ctx.fillRect(sx + 10 + c * 30, sy + 10 + r * 40, 15, 20);
    } else if (d.type === 'streetlight') {
      ctx.fillStyle = '#333';
      ctx.fillRect(sx, sy, d.w, d.h);
      ctx.fillStyle = '#ffd700';
      ctx.beginPath(); ctx.arc(sx + d.w/2, sy, 8, 0, Math.PI * 2); ctx.fill();
    } else if (d.type === 'car') {
      ctx.fillStyle = d.color;
      ctx.fillRect(sx, sy, d.w, d.h);
      ctx.fillStyle = '#222';
      ctx.beginPath(); ctx.arc(sx + 12, sy + d.h, 6, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(sx + d.w - 12, sy + d.h, 6, 0, Math.PI * 2); ctx.fill();
    } else if (d.type === 'tree') {
      drawTreeVariant(sx, sy, d.w, d.h, d);
    } else if (d.type === 'bush') {
      ctx.fillStyle = d.color || '#2d8b2d';
      ctx.beginPath(); ctx.ellipse(sx + d.w/2, sy + d.h/2, d.w/2, d.h/2, 0, 0, Math.PI * 2); ctx.fill();
    } else if (d.type === 'flower') {
      ctx.fillStyle = '#228B22';
      ctx.fillRect(sx + d.w/2 - 1, sy, 2, d.h);
      ctx.fillStyle = ['#f00','#ff0','#f0f','#f80'][Math.floor(d.x) % 4];
      ctx.beginPath(); ctx.arc(sx + d.w/2, sy, 5, 0, Math.PI * 2); ctx.fill();
    } else if (d.type === 'rock') {
      ctx.fillStyle = '#888';
      ctx.beginPath(); ctx.ellipse(sx + d.w/2, sy + d.h/2, d.w/2, d.h/2, 0, 0, Math.PI * 2); ctx.fill();
    } else if (d.type === 'house') {
      ctx.fillStyle = d.color || '#deb887';
      ctx.fillRect(sx, sy, d.w, d.h);
      ctx.fillStyle = '#8B4513';
      ctx.beginPath(); ctx.moveTo(sx - 10, sy); ctx.lineTo(sx + d.w/2, sy - 30); ctx.lineTo(sx + d.w + 10, sy); ctx.fill();
      ctx.fillStyle = '#5c2d0e';
      ctx.fillRect(sx + d.w/2 - 15, sy + d.h - 50, 30, 50);
    } else if (d.type === 'fence') {
      ctx.fillStyle = '#deb887';
      for (let i = 0; i < d.w; i += 12) ctx.fillRect(sx + i, sy, 4, d.h);
      ctx.fillRect(sx, sy + 5, d.w, 4);
    } else if (d.type === 'machine') {
      ctx.fillStyle = d.color;
      ctx.fillRect(sx, sy, d.w, d.h);
      ctx.fillStyle = '#e74c3c';
      ctx.beginPath(); ctx.arc(sx + d.w/2, sy + 20, 10, 0, Math.PI * 2); ctx.fill();
    } else if (d.type === 'conveyor') {
      ctx.fillStyle = '#444';
      ctx.fillRect(sx, sy, d.w, d.h);
      ctx.fillStyle = '#666';
      for (let i = 0; i < d.w; i += 20) ctx.fillRect(sx + i, sy + 2, 10, d.h - 4);
    } else if (d.type === 'crate') {
      ctx.fillStyle = '#c4a060';
      ctx.fillRect(sx, sy, d.w, d.h);
      ctx.strokeStyle = '#8B4513'; ctx.lineWidth = 2;
      ctx.strokeRect(sx, sy, d.w, d.h);
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + d.w, sy + d.h); ctx.stroke();
    } else if (d.type === 'pipe') {
      ctx.fillStyle = '#888';
      ctx.fillRect(sx, sy, d.w, d.h);
    } else if (d.type === 'mountain') {
      ctx.fillStyle = '#8B7355';
      ctx.beginPath(); ctx.moveTo(sx, sy + d.h); ctx.lineTo(sx + d.w/2, sy); ctx.lineTo(sx + d.w, sy + d.h); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.moveTo(sx + d.w/2 - 30, sy + 40); ctx.lineTo(sx + d.w/2, sy); ctx.lineTo(sx + d.w/2 + 30, sy + 40); ctx.fill();
    } else if (d.type === 'pine') {
      ctx.fillStyle = d.trunk || '#4a2f00';
      ctx.fillRect(sx + d.w/2 - 4, sy + d.h * 0.62, 8, d.h * 0.38);
      ctx.fillStyle = d.color || '#0a5a0a';
      for (let i = 0; i < 3; i++) {
        const tierTop = sy + i * d.h * 0.2;
        const spread = d.w * (0.5 + i * 0.17);
        ctx.beginPath();
        ctx.moveTo(sx + d.w/2 - spread, tierTop + d.h * 0.3);
        ctx.lineTo(sx + d.w/2, tierTop);
        ctx.lineTo(sx + d.w/2 + spread, tierTop + d.h * 0.3);
        ctx.closePath();
        ctx.fill();
      }
    } else if (d.type === 'chalet') {
      ctx.fillStyle = '#deb887';
      ctx.fillRect(sx, sy, d.w, d.h);
      ctx.fillStyle = '#8B4513';
      ctx.beginPath(); ctx.moveTo(sx - 5, sy); ctx.lineTo(sx + d.w/2, sy - 25); ctx.lineTo(sx + d.w + 5, sy); ctx.fill();
    } else if (d.type === 'server') {
      ctx.fillStyle = d.color || '#2a2a4a';
      ctx.fillRect(sx, sy, d.w, d.h);
      ctx.fillStyle = '#0f0';
      for (let r = 0; r < Math.floor(d.h / 20); r++) {
        ctx.fillRect(sx + 5, sy + 5 + r * 20, 4, 4);
        ctx.fillStyle = Math.random() > 0.5 ? '#0f0' : '#0af';
        ctx.fillRect(sx + 15, sy + 5 + r * 20, 4, 4);
        ctx.fillStyle = '#0f0';
      }
    } else if (d.type === 'cable') {
      ctx.strokeStyle = '#555';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(sx, sy);
      ctx.quadraticCurveTo(sx + d.w/2, sy + 20, sx + d.w, sy);
      ctx.stroke();
    } else if (d.type === 'fan') {
      ctx.fillStyle = '#444';
      ctx.beginPath(); ctx.arc(sx + d.w/2, sy + d.h/2, d.w/2, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#888'; ctx.lineWidth = 2;
      const angle = Date.now() * 0.005;
      for (let i = 0; i < 4; i++) {
        const a = angle + i * Math.PI / 2;
        ctx.beginPath(); ctx.moveTo(sx + d.w/2, sy + d.h/2);
        ctx.lineTo(sx + d.w/2 + Math.cos(a) * d.w/2, sy + d.h/2 + Math.sin(a) * d.h/2);
        ctx.stroke();
      }
    } else if (d.type === 'light') {
      ctx.fillStyle = `hsl(${(Date.now() * 0.1 + d.x) % 360}, 80%, 60%)`;
      ctx.beginPath(); ctx.arc(sx, sy, d.w/2, 0, Math.PI * 2); ctx.fill();
    } else if (d.type === 'bench') {
      ctx.fillStyle = '#6d4218';
      ctx.fillRect(sx + 3, sy + d.h - 8, 4, 8);
      ctx.fillRect(sx + d.w - 7, sy + d.h - 8, 4, 8);
      ctx.fillStyle = '#8B5A2B';
      ctx.fillRect(sx, sy + d.h * 0.55, d.w, 5);
      ctx.fillRect(sx, sy + d.h * 0.32, d.w, 4);
      ctx.fillRect(sx, sy + 2, d.w, 4);
    } else if (d.type === 'pothole') {
      ctx.fillStyle = 'rgba(25,25,25,0.5)';
      ctx.beginPath(); ctx.ellipse(sx + d.w/2, sy + d.h/2, d.w/2, d.h/2, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = 1.5; ctx.stroke();
    } else if (d.type === 'manhole') {
      ctx.fillStyle = '#5a5a5a';
      ctx.beginPath(); ctx.ellipse(sx + d.w/2, sy + d.h/2, d.w/2, d.h/2, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#424242'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.ellipse(sx + d.w/2, sy + d.h/2, d.w/3, d.h/3, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(sx + 4, sy + d.h/2); ctx.lineTo(sx + d.w - 4, sy + d.h/2); ctx.stroke();
    } else if (d.type === 'roadpatch') {
      ctx.fillStyle = 'rgba(40,40,40,0.35)';
      rr(sx, sy, d.w, d.h, 3);
    } else if (d.type === 'cone') {
      ctx.fillStyle = '#e67e22';
      ctx.beginPath();
      ctx.moveTo(sx + d.w/2, sy);
      ctx.lineTo(sx + d.w, sy + d.h);
      ctx.lineTo(sx, sy + d.h);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.fillRect(sx + d.w * 0.24, sy + d.h * 0.45, d.w * 0.52, 3);
      ctx.fillStyle = '#d35400';
      ctx.fillRect(sx - 2, sy + d.h - 3, d.w + 4, 3);
    } else if (d.type === 'hydrant') {
      ctx.fillStyle = '#c0392b';
      rr(sx + 2, sy + 4, d.w - 4, d.h - 4, 3);
      ctx.beginPath(); ctx.arc(sx + d.w/2, sy + 5, 4, Math.PI, 0); ctx.fill();
      ctx.fillRect(sx - 2, sy + d.h * 0.42, d.w + 4, 4);
      ctx.fillStyle = '#922b21';
      ctx.fillRect(sx, sy + d.h - 3, d.w, 3);
    } else if (d.type === 'trashcan') {
      ctx.fillStyle = '#5d6d7e';
      rr(sx + 1, sy + 5, d.w - 2, d.h - 5, 3);
      ctx.fillStyle = '#34495e';
      ctx.fillRect(sx - 1, sy + 2, d.w + 2, 4);
      ctx.fillRect(sx + d.w/2 - 3, sy, 6, 3);
    } else if (d.type === 'busstop') {
      ctx.fillStyle = '#7f8c8d';
      ctx.fillRect(sx + d.w/2 - 2, sy + 12, 4, d.h - 12);
      ctx.fillStyle = '#2980b9';
      ctx.beginPath(); ctx.arc(sx + d.w/2, sy + 9, 8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 10px Arial';
      ctx.textAlign = 'center';
      ctx.fillText('H', sx + d.w/2, sy + 12.5);
    } else if (d.type === 'grass') {
      ctx.strokeStyle = '#3aa03a'; ctx.lineWidth = 2;
      for (let i = 0; i < 4; i++) {
        const gx = sx + 2 + i * (d.w - 4) / 3;
        const lean = (i % 2 ? 3 : -3);
        ctx.beginPath();
        ctx.moveTo(gx, sy + d.h);
        ctx.quadraticCurveTo(gx + lean, sy + d.h * 0.5, gx + lean * 1.4, sy);
        ctx.stroke();
      }
    } else if (d.type === 'mushroom') {
      ctx.fillStyle = '#f5e6c8';
      ctx.fillRect(sx + d.w/2 - 2, sy + d.h * 0.45, 4, d.h * 0.55);
      ctx.fillStyle = '#e74c3c';
      ctx.beginPath(); ctx.ellipse(sx + d.w/2, sy + d.h * 0.45, d.w/2, d.h * 0.45, 0, Math.PI, 0); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(sx + d.w/2 - 3, sy + d.h * 0.24, 1.5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(sx + d.w/2 + 3, sy + d.h * 0.3, 1.2, 0, Math.PI * 2); ctx.fill();
    } else if (d.type === 'log') {
      ctx.fillStyle = '#6d4c2f';
      rr(sx, sy + 3, d.w, d.h - 3, (d.h - 3) / 2);
      ctx.fillStyle = '#8a6a45';
      ctx.beginPath(); ctx.ellipse(sx + d.w - 3, sy + d.h/2, 3.5, (d.h - 3)/2, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#5d4023'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(sx + 6, sy + d.h * 0.4); ctx.lineTo(sx + d.w - 10, sy + d.h * 0.4); ctx.stroke();
    } else if (d.type === 'stump') {
      ctx.fillStyle = '#6d4c2f';
      rr(sx + 1, sy + 3, d.w - 2, d.h - 3, 3);
      ctx.fillStyle = '#a0784a';
      ctx.beginPath(); ctx.ellipse(sx + d.w/2, sy + 4, d.w/2 - 1, 4, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#7a5a35'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.ellipse(sx + d.w/2, sy + 4, d.w/4, 2, 0, 0, Math.PI * 2); ctx.stroke();
    } else if (d.type === 'hedge') {
      ctx.fillStyle = '#2e7d32';
      rr(sx, sy + 4, d.w, d.h - 4, 8);
      ctx.fillStyle = '#388e3c';
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.arc(sx + 8 + i * (d.w - 16) / 3, sy + 6, 6, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (d.type === 'flowerpot') {
      ctx.fillStyle = '#b3542e';
      ctx.beginPath();
      ctx.moveTo(sx + 1, sy + d.h * 0.4);
      ctx.lineTo(sx + d.w - 1, sy + d.h * 0.4);
      ctx.lineTo(sx + d.w - 3, sy + d.h);
      ctx.lineTo(sx + 3, sy + d.h);
      ctx.fill();
      ctx.fillStyle = '#e74c3c';
      ctx.beginPath(); ctx.arc(sx + d.w/2, sy + d.h * 0.25, 4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#2e7d32';
      ctx.fillRect(sx + d.w/2 - 1, sy + d.h * 0.3, 2, d.h * 0.15);
    } else if (d.type === 'mailbox') {
      ctx.fillStyle = '#5d4037';
      ctx.fillRect(sx + d.w/2 - 2, sy + d.h * 0.45, 4, d.h * 0.55);
      ctx.fillStyle = '#1e854a';
      rr(sx, sy, d.w, d.h * 0.45, 4);
      ctx.fillStyle = '#fff';
      ctx.fillRect(sx + d.w - 4, sy + 2, 3, d.h * 0.2);
    } else if (d.type === 'streetlamp') {
      ctx.fillStyle = '#4a4a4a';
      ctx.fillRect(sx + d.w/2 - 2, sy + 8, 4, d.h - 8);
      ctx.beginPath();
      ctx.moveTo(sx + d.w/2, sy + 8);
      ctx.quadraticCurveTo(sx + d.w/2 + 10, sy + 2, sx + d.w/2 + 14, sy + 8);
      ctx.lineTo(sx + d.w/2 + 10, sy + 8);
      ctx.fill();
      ctx.fillStyle = '#ffe9a0';
      ctx.beginPath(); ctx.arc(sx + d.w/2 + 12, sy + 10, 4, 0, Math.PI * 2); ctx.fill();
    } else if (d.type === 'bike') {
      ctx.strokeStyle = '#c0392b'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(sx + 9, sy + d.h - 8, 8, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(sx + d.w - 9, sy + d.h - 8, 8, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(sx + 9, sy + d.h - 8);
      ctx.lineTo(sx + d.w/2 - 2, sy + 6);
      ctx.lineTo(sx + d.w - 9, sy + d.h - 8);
      ctx.moveTo(sx + d.w/2 - 2, sy + 6);
      ctx.lineTo(sx + d.w/2 + 6, sy + d.h - 8);
      ctx.stroke();
      ctx.fillStyle = '#2d3436';
      ctx.fillRect(sx + d.w/2 - 6, sy + 3, 8, 3);
    } else if (d.type === 'gnome') {
      ctx.fillStyle = '#2e86c1';
      rr(sx + 2, sy + d.h * 0.5, d.w - 4, d.h * 0.5, 3);
      ctx.fillStyle = '#f5cba7';
      ctx.beginPath(); ctx.arc(sx + d.w/2, sy + d.h * 0.45, 4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ecf0f1';
      ctx.beginPath();
      ctx.moveTo(sx + d.w/2 - 3, sy + d.h * 0.55);
      ctx.lineTo(sx + d.w/2 + 3, sy + d.h * 0.55);
      ctx.lineTo(sx + d.w/2, sy + d.h * 0.85);
      ctx.fill();
      ctx.fillStyle = '#e74c3c';
      ctx.beginPath();
      ctx.moveTo(sx + d.w/2 - 4, sy + d.h * 0.38);
      ctx.lineTo(sx + d.w/2 + 4, sy + d.h * 0.38);
      ctx.lineTo(sx + d.w/2, sy);
      ctx.fill();
    } else if (d.type === 'barrel') {
      ctx.fillStyle = d.color || '#2e86c1';
      rr(sx + 1, sy + 2, d.w - 2, d.h - 2, 4);
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.fillRect(sx + 1, sy + d.h * 0.3, d.w - 2, 3);
      ctx.fillRect(sx + 1, sy + d.h * 0.65, d.w - 2, 3);
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.fillRect(sx + 3, sy + 3, 3, d.h - 6);
    } else if (d.type === 'toolbox') {
      ctx.fillStyle = '#c0392b';
      rr(sx, sy + 3, d.w, d.h - 3, 2);
      ctx.fillStyle = '#922b21';
      ctx.fillRect(sx, sy + 3, d.w, 3);
      ctx.strokeStyle = '#7b241c'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(sx + d.w/2, sy + 3, 4, Math.PI, 0); ctx.stroke();
    } else if (d.type === 'pallet') {
      ctx.fillStyle = '#a0784a';
      for (let i = 0; i < 3; i++) ctx.fillRect(sx, sy + i * (d.h / 2.5), d.w, 3);
      ctx.fillStyle = '#7a5a35';
      ctx.fillRect(sx + 2, sy + d.h - 3, 5, 3);
      ctx.fillRect(sx + d.w/2 - 2, sy + d.h - 3, 5, 3);
      ctx.fillRect(sx + d.w - 7, sy + d.h - 3, 5, 3);
    } else if (d.type === 'extinguisher') {
      ctx.fillStyle = '#e74c3c';
      rr(sx + 1, sy + 5, d.w - 2, d.h - 5, 3);
      ctx.fillStyle = '#2d3436';
      ctx.fillRect(sx + d.w/2 - 2, sy, 4, 5);
      ctx.fillRect(sx + d.w/2 - 5, sy + 4, 7, 2);
      ctx.fillStyle = '#fff';
      ctx.fillRect(sx + 3, sy + d.h * 0.4, d.w - 6, 4);
    } else if (d.type === 'toolrack') {
      ctx.fillStyle = '#5d6d7e';
      rr(sx, sy, d.w, d.h, 3);
      ctx.strokeStyle = '#aab7b8'; ctx.lineWidth = 2;
      for (let i = 0; i < 3; i++) {
        const tx = sx + 6 + i * (d.w - 12) / 2;
        ctx.beginPath(); ctx.moveTo(tx, sy + 6); ctx.lineTo(tx, sy + d.h - 8); ctx.stroke();
        ctx.beginPath(); ctx.arc(tx, sy + 6, 3, 0, Math.PI * 2); ctx.stroke();
      }
    } else if (d.type === 'oilstain') {
      ctx.fillStyle = 'rgba(15,15,20,0.45)';
      ctx.beginPath(); ctx.ellipse(sx + d.w/2, sy + d.h/2, d.w/2, d.h/2, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(sx + d.w * 0.25, sy + d.h * 0.4, d.w * 0.18, d.h * 0.35, 0, 0, Math.PI * 2); ctx.fill();
    } else if (d.type === 'hazardstripe') {
      ctx.fillStyle = '#f1c40f';
      ctx.fillRect(sx, sy, d.w, d.h);
      ctx.fillStyle = '#2d3436';
      for (let i = 0; i < d.w; i += 12) ctx.fillRect(sx + i, sy, 6, d.h);
    } else if (d.type === 'bolt') {
      ctx.fillStyle = '#95a5a6';
      ctx.beginPath(); ctx.arc(sx + d.w/2, sy + d.h/2, d.w/2, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#7f8c8d'; ctx.lineWidth = 1; ctx.stroke();
    } else if (d.type === 'shrub') {
      ctx.fillStyle = '#1e5f2e';
      ctx.beginPath(); ctx.ellipse(sx + d.w/2, sy + d.h * 0.6, d.w/2, d.h * 0.45, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#27743a';
      ctx.beginPath(); ctx.arc(sx + d.w * 0.3, sy + d.h * 0.4, d.w * 0.22, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(sx + d.w * 0.7, sy + d.h * 0.35, d.w * 0.2, 0, Math.PI * 2); ctx.fill();
    } else if (d.type === 'snowman') {
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(sx + d.w/2, sy + d.h - 9, 9, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(sx + d.w/2, sy + d.h * 0.45, 7, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(sx + d.w/2, sy + 7, 6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#e67e22';
      ctx.beginPath();
      ctx.moveTo(sx + d.w/2, sy + 7);
      ctx.lineTo(sx + d.w/2 + 7, sy + 9);
      ctx.lineTo(sx + d.w/2, sy + 10);
      ctx.fill();
      ctx.fillStyle = '#2d3436';
      ctx.beginPath(); ctx.arc(sx + d.w/2 - 2.5, sy + 5.5, 1.2, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(sx + d.w/2 + 2.5, sy + 5.5, 1.2, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#6d4c2f'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(sx + d.w/2 - 7, sy + d.h * 0.45); ctx.lineTo(sx - 2, sy + d.h * 0.3); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(sx + d.w/2 + 7, sy + d.h * 0.45); ctx.lineTo(sx + d.w + 2, sy + d.h * 0.3); ctx.stroke();
    } else if (d.type === 'cow') {
      ctx.fillStyle = '#f8f9f9';
      rr(sx + 6, sy + 8, d.w - 14, d.h - 16, 8);
      ctx.fillStyle = '#2d3436';
      ctx.beginPath(); ctx.ellipse(sx + d.w * 0.35, sy + d.h * 0.4, 6, 4.5, 0.3, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(sx + d.w * 0.62, sy + d.h * 0.6, 5, 4, -0.2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#f8f9f9';
      rr(sx + d.w - 12, sy, 12, 11, 4);
      ctx.fillStyle = '#2d3436';
      ctx.fillRect(sx + d.w - 10, sy + 7, 8, 4);
      ctx.fillStyle = '#f8f9f9';
      ctx.fillRect(sx + 9, sy + d.h - 9, 4, 9);
      ctx.fillRect(sx + d.w - 19, sy + d.h - 9, 4, 9);
      ctx.fillStyle = '#2d3436';
      ctx.fillRect(sx + 9, sy + d.h - 3, 4, 3);
      ctx.fillRect(sx + d.w - 19, sy + d.h - 3, 4, 3);
      ctx.strokeStyle = '#f8f9f9'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(sx + 6, sy + 10); ctx.quadraticCurveTo(sx - 1, sy + 4, sx + 2, sy + 1); ctx.stroke();
    } else if (d.type === 'snowpatch') {
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.beginPath(); ctx.ellipse(sx + d.w/2, sy + d.h/2, d.w/2, d.h/2, 0, 0, Math.PI * 2); ctx.fill();
    } else if (d.type === 'flatstone') {
      ctx.fillStyle = '#8a9a9a';
      ctx.beginPath(); ctx.ellipse(sx + d.w/2, sy + d.h/2, d.w/2, d.h/2, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#6d7d7d'; ctx.lineWidth = 1; ctx.stroke();
    } else if (d.type === 'coolunit') {
      ctx.fillStyle = '#7f8c8d';
      rr(sx, sy, d.w, d.h, 4);
      ctx.fillStyle = '#5d6d7e';
      for (let i = 0; i < 5; i++) ctx.fillRect(sx + 4, sy + 6 + i * 7, d.w - 8, 3);
      ctx.fillStyle = Math.sin(Date.now() * 0.004 + d.x) > 0 ? '#2ecc71' : '#145a32';
      ctx.beginPath(); ctx.arc(sx + d.w - 6, sy + d.h - 6, 2.5, 0, Math.PI * 2); ctx.fill();
    } else if (d.type === 'cablereel') {
      ctx.fillStyle = '#34495e';
      ctx.beginPath(); ctx.arc(sx + d.w/2, sy + d.h/2, d.w/2, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#f39c12'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(sx + d.w/2, sy + d.h/2, d.w/3, 0, Math.PI * 1.5); ctx.stroke();
      ctx.beginPath(); ctx.arc(sx + d.w/2, sy + d.h/2, d.w/5, 0, Math.PI); ctx.stroke();
      ctx.fillStyle = '#2d3436';
      ctx.beginPath(); ctx.arc(sx + d.w/2, sy + d.h/2, 3, 0, Math.PI * 2); ctx.fill();
    } else if (d.type === 'statuspanel') {
      ctx.fillStyle = '#1b2631';
      rr(sx, sy, d.w, d.h, 3);
      for (let i = 0; i < 5; i++) {
        const on = Math.sin(Date.now() * 0.003 + i * 1.7 + d.x) > 0;
        ctx.fillStyle = on ? '#00e5b0' : '#0e6655';
        ctx.fillRect(sx + 4, sy + 5 + i * 6, d.w - 8, 3);
      }
    } else if (d.type === 'floorvent') {
      ctx.fillStyle = '#1c2833';
      rr(sx, sy, d.w, d.h, 2);
      ctx.strokeStyle = '#34708e'; ctx.lineWidth = 1.5;
      for (let i = 1; i < 4; i++) {
        ctx.beginPath(); ctx.moveTo(sx + 3, sy + i * d.h / 4); ctx.lineTo(sx + d.w - 3, sy + i * d.h / 4); ctx.stroke();
      }
    } else if (d.type === 'cablebundle') {
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#c0392b';
      ctx.beginPath(); ctx.moveTo(sx, sy + d.h); ctx.quadraticCurveTo(sx + d.w/2, sy - 2, sx + d.w, sy + d.h); ctx.stroke();
      ctx.strokeStyle = '#2980b9';
      ctx.beginPath(); ctx.moveTo(sx + 4, sy + d.h); ctx.quadraticCurveTo(sx + d.w/2, sy + 2, sx + d.w - 4, sy + d.h); ctx.stroke();
      ctx.strokeStyle = '#f39c12';
      ctx.beginPath(); ctx.moveTo(sx + 8, sy + d.h); ctx.quadraticCurveTo(sx + d.w/2, sy + 5, sx + d.w - 8, sy + d.h); ctx.stroke();
    } else if (d.type === 'floormark') {
      ctx.fillStyle = 'rgba(241,196,15,0.55)';
      ctx.fillRect(sx, sy, d.w, d.h);
    }
    ctx.restore();
}

function drawTarget(charIdx, cam, time) {
  const state = charGameStates[currentChar];
  const t = state.target;
  const sx = t.x - cam.x;
  const sy = t.y - cam.y;
  if (sx + t.w < -50 || sx > W + 50) return;

  // Pulse animation — scale from the bottom edge so the target stays planted on the ground
  const pulse = 1 + 0.08 * Math.sin(time * 0.003);
  const alpha = 0.72 + 0.28 * Math.sin(time * 0.002);

  ctx.save();
  ctx.globalAlpha = Math.max(0.35, alpha);
  ctx.translate(sx + t.w/2, sy + t.h);
  ctx.scale(pulse, pulse);
  ctx.translate(-(sx + t.w/2), -(sy + t.h));

  // Ground glow to emphasise the target
  ctx.fillStyle = 'rgba(233,69,96,0.30)';
  ctx.beginPath();
  ctx.ellipse(sx + t.w/2, sy + t.h + 4, t.w * 0.7, 10, 0, 0, Math.PI * 2);
  ctx.fill();

  // Glow
  ctx.shadowColor = '#e94560';
  ctx.shadowBlur = 20;

  const img = targetImgs[charIdx];
  if (img && img.complete && img.naturalWidth > 0) {
    // Cartoon image, bottom-aligned so it stands on the ground
    const iw = img.naturalWidth, ih = img.naturalHeight;
    const scale = Math.min(t.w / iw, t.h / ih);
    const dw = iw * scale, dh = ih * scale;
    ctx.drawImage(img, sx + (t.w - dw) / 2, sy + t.h - dh, dw, dh);
  } else if (charIdx === 0) {
      // Supermarket fallback
      ctx.fillStyle = '#e74c3c';
      ctx.fillRect(sx, sy, t.w, t.h);
      ctx.fillStyle = '#fff';
      ctx.fillRect(sx + 10, sy + 10, t.w - 20, 30);
      ctx.fillStyle = '#e94560';
      ctx.font = 'bold 16px Arial';
      ctx.textAlign = 'center';
      ctx.fillText('CSIGA', sx + t.w/2, sy + 32);
      ctx.fillStyle = '#ffd700';
      ctx.fillRect(sx + t.w/2 - 20, sy + t.h - 60, 40, 60);
  } else if (charIdx === 1) {
    // Wooden house
    ctx.fillStyle = '#8B4513';
    ctx.fillRect(sx, sy, t.w, t.h);
    ctx.fillStyle = '#A0522D';
    ctx.beginPath(); ctx.moveTo(sx - 15, sy); ctx.lineTo(sx + t.w/2, sy - 40); ctx.lineTo(sx + t.w + 15, sy); ctx.fill();
    ctx.fillStyle = '#5c2d0e';
    ctx.fillRect(sx + t.w/2 - 20, sy + t.h - 60, 40, 60);
    ctx.fillStyle = '#ffd700';
    ctx.fillRect(sx + 20, sy + 30, 25, 25);
    ctx.fillRect(sx + t.w - 45, sy + 30, 25, 25);
  } else if (charIdx === 2) {
    // Flat entrance
    ctx.fillStyle = '#deb887';
    ctx.fillRect(sx, sy, t.w, t.h);
    ctx.fillStyle = '#5c2d0e';
    ctx.fillRect(sx + t.w/2 - 25, sy + t.h - 70, 50, 70);
    ctx.fillStyle = '#ffd700';
    ctx.fillRect(sx + 15, sy + 20, 30, 30);
    ctx.fillRect(sx + t.w - 45, sy + 20, 30, 30);
    ctx.fillStyle = '#e94560';
    ctx.font = 'bold 12px Arial';
    ctx.textAlign = 'center';
    ctx.fillText('FLAT', sx + t.w/2, sy + t.h - 80);
  } else if (charIdx === 3) {
    // Office
    ctx.fillStyle = '#636e72';
    ctx.fillRect(sx, sy, t.w, t.h);
    ctx.fillStyle = '#2d3436';
    ctx.fillRect(sx + t.w/2 - 20, sy + t.h - 60, 40, 60);
    ctx.fillStyle = '#0984e3';
    ctx.font = 'bold 11px Arial';
    ctx.textAlign = 'center';
    ctx.fillText('OFFICE', sx + t.w/2, sy + 25);
    ctx.fillStyle = '#dfe6e9';
    ctx.fillRect(sx + 10, sy + 40, t.w - 20, 30);
  } else if (charIdx === 4) {
    // Luxury garage
    ctx.fillStyle = '#2d3436';
    ctx.fillRect(sx, sy, t.w, t.h);
    ctx.fillStyle = '#636e72';
    ctx.fillRect(sx + 10, sy + t.h - 80, t.w - 20, 80);
    // Car inside
    ctx.fillStyle = '#e94560';
    ctx.fillRect(sx + 25, sy + t.h - 50, t.w - 50, 25);
    ctx.fillStyle = '#ffd700';
    ctx.font = 'bold 10px Arial';
    ctx.textAlign = 'center';
    ctx.fillText('GARAGE', sx + t.w/2, sy + 25);
  } else if (charIdx === 5) {
    // Mainframe
    ctx.fillStyle = '#1a1a3e';
    ctx.fillRect(sx, sy, t.w, t.h);
    ctx.fillStyle = '#00b894';
    for (let r = 0; r < 8; r++) {
      ctx.fillRect(sx + 10, sy + 10 + r * 25, t.w - 20, 3);
      ctx.fillStyle = r % 2 === 0 ? '#00b894' : '#0984e3';
      ctx.fillRect(sx + 15, sy + 15 + r * 25, 6, 6);
      ctx.fillStyle = '#00b894';
    }
  }

  // Label above the target so it is easy to identify
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#ffd700';
  ctx.font = 'bold 13px Arial';
  ctx.textAlign = 'center';
  ctx.fillText(charIdx === 0 ? 'CSIGA!' : CHARACTERS[charIdx].targetLabel.toUpperCase(), sx + t.w / 2, sy - 10);

  ctx.restore();
}

function drawPlayer(charIdx, cam, time) {
  const state = charGameStates[currentChar];
  const p = state.player;
  const c = CHARACTERS[charIdx];
  const sx = p.x - cam.x;
  const sy = p.y - cam.y;

  const skin = getCharacterSkin();
  const bodyOpts = {
    x: sx, y: sy, w: p.w, h: p.h,
    palette: { skin: c.skin, shirt: c.shirt, pants: c.pants, hair: c.hair },
    facing: p.facing, walkPhase: p.walkPhase,
    moving: p.moving, running: p.running, time: time
  };

  if (p.dying) {
    // Spinning/dying animation (transform comes from the active skin)
    const d = skin.animateDeath({ kind: 'player', timer: p.dieTimer });
    ctx.save();
    ctx.globalAlpha = d.alpha;
    ctx.translate(sx + p.w/2, sy + p.h/2);
    ctx.rotate(d.rotate);
    if (d.scale !== 1) ctx.scale(d.scale, d.scale);
    ctx.translate(-(sx + p.w/2), -(sy + p.h/2));
    skin.drawCharacter(ctx, bodyOpts);
    ctx.restore();
    return;
  }

  if (p.blinking) {
    // Blinking animation
    if (Math.floor(p.blinkTimer / 100) % 2 === 0) {
      ctx.globalAlpha = 0.3;
    }
  }

  if (state.dodgeTimer > 0) {
    // Ghost trail behind the dash (params come from the active skin)
    const dg = skin.animateDodge({ dx: state.dodgeDx, dy: state.dodgeDy });
    ctx.save();
    ctx.globalAlpha = dg.ghostAlpha;
    skin.drawCharacter(ctx, Object.assign({}, bodyOpts, { x: sx + dg.ghostX, y: sy + dg.ghostY }));
    ctx.restore();
    // Lean into the dash
    ctx.save();
    ctx.translate(sx + p.w / 2, sy + p.h / 2);
    ctx.rotate(dg.lean);
    ctx.translate(-(sx + p.w / 2), -(sy + p.h / 2));
    skin.drawCharacter(ctx, bodyOpts);
    ctx.restore();
  } else {
    skin.drawCharacter(ctx, bodyOpts);
  }

  // Invincibility shield
  if (p.invincible) {
    ctx.strokeStyle = 'rgba(233,69,96,0.5)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(sx + p.w/2, sy + p.h/2, p.w/2 + 8, p.h/2 + 8, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.globalAlpha = 1;
}

// --- Drawing helpers ---
function shade(hex, f) {
  if (f === undefined) f = 0.72;
  const n = parseInt(hex.slice(1), 16);
  const r = Math.floor(((n >> 16) & 255) * f);
  const g = Math.floor(((n >> 8) & 255) * f);
  const b = Math.floor((n & 255) * f);
  return 'rgb(' + r + ',' + g + ',' + b + ')';
}

// Like shade(), but f > 1 lightens toward white with clamping (shade() would
// emit invalid rgb() values above 255). Handles #rgb and #rrggbb. Used for the
// richer background and scenery tones.
function tint(hex, f) {
  let h = hex.slice(1);
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  const n = parseInt(h, 16);
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  if (f >= 1) {
    r += (255 - r) * (f - 1); g += (255 - g) * (f - 1); b += (255 - b) * (f - 1);
  } else { r *= f; g *= f; b *= f; }
  return 'rgb(' + Math.round(r) + ',' + Math.round(g) + ',' + Math.round(b) + ')';
}

function rr(x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
  ctx.fill();
}

// Draws a swinging limb from (x,y) at the given angle, optional foot/hand
function drawLimb(x, y, len, width, color, angle, footColor) {
  const ex = x + Math.sin(angle) * len;
  const ey = y + Math.cos(angle) * len;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(ex, ey);
  ctx.stroke();
  if (footColor) {
    ctx.fillStyle = footColor;
    ctx.beginPath();
    ctx.ellipse(ex + Math.sin(angle) * 2, ey + 1.5, width * 0.95, width * 0.6, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

// --- Character rendering abstraction ("skin" interface) ---------------------
// The engine never draws characters or enemies directly. It only calls methods
// on the ACTIVE skin, passing positions/sizes/palettes as plain option objects,
// so the concrete drawing implementation can be swapped at runtime:
//
//   registerCharacterSkin(name, skin)   add an implementation
//   setCharacterSkin(name)              switch implementation while running
//   getCharacterSkin()                  the active implementation
//
// Every skin implements this interface (g = canvas context, o = options):
//   name                unique identifier string
//   drawCharacter(g,o)  one humanoid body (player, pub visitors, end sequence)
//                       o = {x, y, w, h, palette:{skin,shirt,pants,hair},
//                            facing, walkPhase, moving, running, time}
//   drawEnemy(g,o)      any enemy body incl. the boss (type-dispatched)
//                       o = {x, y, w, h, type, seed, walkPhase, facing, time}
//   animateMovement(o)  -> {bob, swing, lean} walk-cycle pose offsets
//   animateDodge(o)     o = {dx, dy} -> {ghostAlpha, ghostX, ghostY, lean}
//   animateDeath(o)     o = {kind:'player'|'enemy'|'boss', timer, maxTime}
//                       -> {rotate, alpha, scale} death transform
//   drawProjectile(g,o) player weapon projectile + motion trail
//                       o = {x, y, type, vx, vy, bits}
// Projectile SPAWNING (targeting, physics, collisions) stays in the engine;
// only the projectile RENDERING is delegated to the skin.

const CharacterSkins = {};
let activeSkinName = null;

function registerCharacterSkin(name, skin) {
  if (!skin || typeof skin.drawCharacter !== 'function' || typeof skin.drawEnemy !== 'function'
      || typeof skin.animateMovement !== 'function' || typeof skin.animateDodge !== 'function'
      || typeof skin.animateDeath !== 'function' || typeof skin.drawProjectile !== 'function') {
    console.warn('Skin rejected: incomplete interface', name);
    return false;
  }
  CharacterSkins[name] = skin;
  return true;
}

function setCharacterSkin(name) {
  if (!CharacterSkins[name]) {
    console.warn('Unknown character skin:', name);
    return false;
  }
  activeSkinName = name;
  return true;
}

function getCharacterSkin() {
  return CharacterSkins[activeSkinName] || CharacterSkins.rectangles;
}

// --- Skin implementation: "rectangles" (current placeholder) ----------------
// Every humanoid is two stacked rectangles (torso + legs) coloured from the
// palette; non-humanoid enemy types keep their placeholder shapes. Awaiting
// new design instructions - register a new skin and setCharacterSkin() to swap.

function rectRR(g, x, y, w, h, r) {
  g.beginPath();
  if (g.roundRect) g.roundRect(x, y, w, h, r);
  else g.rect(x, y, w, h);
  g.fill();
}

function rectLimb(g, x, y, len, width, color, angle, footColor) {
  const ex = x + Math.sin(angle) * len;
  const ey = y + Math.cos(angle) * len;
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(ex, ey);
  g.stroke();
  if (footColor) {
    g.fillStyle = footColor;
    g.beginPath();
    g.ellipse(ex + Math.sin(angle) * 2, ey + 1.5, width * 0.95, width * 0.6, 0, 0, Math.PI * 2);
    g.fill();
  }
}

const RectangleSkin = {
  name: 'rectangles',

  // Walk-cycle pose. The rectangle placeholder has no limbs to swing, so the
  // pose stays flat; future skins return real bob/swing/lean values here.
  animateMovement(o) {
    return { bob: 0, swing: 0, lean: 0 };
  },

  // Ghost-trail + lean used while the player dashes (dodge).
  animateDodge(o) {
    return { ghostAlpha: 0.28, ghostX: -o.dx * 18, ghostY: -o.dy * 18, lean: o.dx * 0.3 };
  },

  // Death transforms per kind, matching the previous hard-coded behaviour:
  // player spins fast and blinks; enemies vanish quickly (fade+spin+shrink);
  // bosses are slower and heavier.
  animateDeath(o) {
    if (o.kind === 'player') {
      return { rotate: o.timer * 0.15, alpha: 0.5 + 0.5 * Math.sin(o.timer * 0.3), scale: 1 };
    }
    if (o.kind === 'boss') {
      const dk = Math.min(1, o.timer / (o.maxTime || 600));
      return { rotate: o.timer * 0.06, alpha: Math.max(0, 1 - dk * 1.1), scale: Math.max(0.4, 1 - dk * 0.5) };
    }
    const dk = Math.min(1, o.timer / (o.maxTime || 300));
    return { rotate: o.timer * 0.12, alpha: Math.max(0, 1 - dk * 1.2), scale: Math.max(0.3, 1 - dk * 0.7) };
  },

  drawCharacter(g, o) {
    const pose = this.animateMovement(o);
    const pal = o.palette || {};
    const shirt = pal.shirt || pal.skin || '#f5cba7';
    const pants = pal.pants || '#2c3e50';
    const torsoH = o.h * 0.55;
    g.fillStyle = shirt;
    g.fillRect(o.x, o.y + pose.bob, o.w, torsoH);
    g.fillStyle = pants;
    g.fillRect(o.x, o.y + pose.bob + torsoH, o.w, o.h - torsoH);
  },

  drawEnemy(g, o) {
    const type = o.type;
    const phase = o.walkPhase || 0;
    const seed = o.seed || 0;
    const w = o.w, h = o.h, sx = o.x, sy = o.y;

    if (type === 'shopper') {
      const shirt = ['#e74c3c','#3498db','#9b59b6','#e67e22'][Math.floor(seed * 4) % 4];
      this.drawCharacter(g, { x: sx, y: sy, w: w, h: h, palette: { shirt: shirt, pants: '#2c3e50' }, walkPhase: phase, moving: true, time: o.time });
    } else if (type === 'ant') {
      // Sideways ant in plain blocks: wide low body, head block at the front,
      // six leg strokes, one antenna — anchored to the bottom of the box
      const f = (o.facing || 1) >= 0 ? 1 : -1;
      const botY = sy + h;
      g.save();
      g.translate(sx + w / 2, botY);
      g.scale(f, 1);
      g.translate(-(sx + w / 2), -botY);
      g.fillStyle = '#1a1a1a';
      const bodyH = Math.max(8, h * 0.2);
      const bodyY = botY - bodyH - 3;
      g.fillRect(sx + w * 0.06, bodyY, w * 0.56, bodyH);          // abdomen + thorax
      g.fillRect(sx + w * 0.66, bodyY - 2, w * 0.22, bodyH + 2);  // head
      g.strokeStyle = '#1a1a1a';
      g.lineWidth = 2;
      for (let i = 0; i < 3; i++) {
        const ax = sx + w * (0.16 + i * 0.2);
        g.beginPath(); g.moveTo(ax, bodyY + bodyH); g.lineTo(ax - 5, botY); g.stroke();
        g.beginPath(); g.moveTo(ax + 4, bodyY + bodyH); g.lineTo(ax + 9, botY); g.stroke();
      }
      g.beginPath();
      g.moveTo(sx + w * 0.8, bodyY);
      g.lineTo(sx + w * 0.95, bodyY - 9);
      g.stroke();
      g.restore();
    } else if (type === 'bikini') {
      const bikCols = ['#e94560','#00b894','#6c5ce7','#fd79a8','#00cec9','#fdcb6e'];
      const bikCol = bikCols[Math.floor(seed * 5) % bikCols.length];
      this.drawCharacter(g, { x: sx, y: sy, w: w, h: h, palette: { shirt: bikCol, pants: bikCol }, walkPhase: phase, moving: true, time: o.time });
    } else if (type === 'worker') {
      this.drawCharacter(g, { x: sx, y: sy, w: w, h: h, palette: { shirt: '#0984e3', pants: '#2d3436' }, walkPhase: phase, moving: true, time: o.time });
    } else if (type === 'flying') {
      // Flying Toblerone or whiskey bottle with bob + fast wing flap
      const bob = Math.sin(o.time * 0.004 + seed * 10) * 3;
      const sy2 = sy + bob;
      const isToblerone = seed < 0.5;
      if (isToblerone) {
        g.fillStyle = '#8B4513';
        g.beginPath();
        g.moveTo(sx + w/2, sy2);
        g.lineTo(sx + w, sy2 + h);
        g.lineTo(sx, sy2 + h);
        g.fill();
        g.fillStyle = '#ffd700';
        g.font = '8px Arial';
        g.textAlign = 'center';
        g.fillText('T', sx + w/2, sy2 + h - 5);
      } else {
        g.fillStyle = '#d4a017';
        rectRR(g, sx + w/2 - 6, sy2 + 8, 12, h - 8, 3);
        g.fillStyle = '#8B4513';
        rectRR(g, sx + w/2 - 4, sy2, 8, 10, 2);
        g.fillStyle = '#fff';
        g.fillRect(sx + w/2 - 5, sy2 + 15, 10, 8);
      }
      const wingFlap = Math.sin(o.time * 0.02 + seed * 10) * 6;
      g.fillStyle = 'rgba(255,255,255,0.55)';
      g.beginPath(); g.ellipse(sx - 5, sy2 + h/2 + wingFlap, 11, 5, -0.3, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.ellipse(sx + w + 5, sy2 + h/2 - wingFlap, 11, 5, 0.3, 0, Math.PI * 2); g.fill();
    } else if (type === 'serverEnemy') {
      const isRobot = seed < 0.5;
      if (isRobot) {
        // Robot with animated legs, blinking antenna and chest light
        const bob = Math.abs(Math.sin(phase)) * 1.2;
        const cx = sx + w / 2;
        rectLimb(g, cx - 6, sy + h - 10 + bob, 9, 5, '#4a5568', Math.sin(phase + Math.PI) * 0.4, '#2d3436');
        rectLimb(g, cx + 6, sy + h - 10 + bob, 9, 5, '#4a5568', Math.sin(phase) * 0.4, '#2d3436');
        g.fillStyle = '#636e72';
        rectRR(g, sx + 4, sy + 12 + bob, w - 8, h - 22, 4);
        g.fillStyle = Math.sin(o.time * 0.005 + seed * 10) > 0 ? '#00b894' : '#0984e3';
        g.fillRect(sx + 8, sy + 18 + bob, w - 16, 3);
        g.fillStyle = '#b2bec3';
        rectRR(g, sx + 6, sy + bob, w - 12, 14, 3);
        g.fillStyle = '#e94560';
        g.fillRect(sx + 9, sy + 4 + bob, 4, 4);
        g.fillRect(sx + w - 13, sy + 4 + bob, 4, 4);
        g.strokeStyle = '#636e72'; g.lineWidth = 2;
        g.beginPath(); g.moveTo(cx, sy + bob); g.lineTo(cx, sy - 8 + bob); g.stroke();
        g.fillStyle = Math.sin(o.time * 0.008) > 0 ? '#e94560' : '#ffd700';
        g.beginPath(); g.arc(cx, sy - 8 + bob, 3, 0, Math.PI * 2); g.fill();
      } else {
        // Colleague
        this.drawCharacter(g, { x: sx, y: sy, w: w, h: h, palette: { shirt: '#dfe6e9', pants: '#2d3436' }, walkPhase: phase, moving: true, time: o.time });
      }
    }
  },

  drawProjectile(g, o) {
    const sx = o.x, sy = o.y;
    g.save();
    // Motion trail
    const tmag = Math.sqrt(o.vx * o.vx + o.vy * o.vy) || 1;
    g.strokeStyle = 'rgba(255,255,255,0.35)';
    g.lineWidth = 3;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(sx - (o.vx / tmag) * 16, sy - (o.vy / tmag) * 16);
    g.lineTo(sx, sy);
    g.stroke();

    if (o.type === 'snails') {
      // Snail projectile
      g.fillStyle = '#8B4513';
      g.beginPath(); g.arc(sx, sy, 6, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#228B22';
      g.beginPath(); g.arc(sx + 4, sy - 2, 3, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#8B4513'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(sx - 4, sy + 3); g.lineTo(sx - 8, sy + 5); g.stroke();
    } else if (o.type === 'pesticide') {
      // Spray cloud
      g.fillStyle = 'rgba(0,150,255,0.6)';
      g.beginPath(); g.arc(sx, sy, 8, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(0,150,255,0.3)';
      g.beginPath(); g.arc(sx + 3, sy - 3, 5, 0, Math.PI * 2); g.fill();
    } else if (o.type === 'clothing') {
      // T-shirt
      g.fillStyle = '#e94560';
      g.fillRect(sx - 6, sy - 4, 12, 10);
      g.fillRect(sx - 9, sy - 4, 4, 6);
      g.fillRect(sx + 5, sy - 4, 4, 6);
    } else if (o.type === 'wrenches') {
      // Spinning wrench
      g.translate(sx, sy);
      g.rotate((o.x + o.y) * 0.02);
      g.strokeStyle = '#b2bec3'; g.lineWidth = 3;
      g.beginPath(); g.moveTo(-6, -6); g.lineTo(6, 6); g.stroke();
      g.fillStyle = '#636e72';
      g.beginPath(); g.arc(-6, -6, 4, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(6, 6, 4, 0, Math.PI * 2); g.fill();
      g.translate(-sx, -sy);
    } else if (o.type === 'banknotes') {
      // Banknote
      g.fillStyle = '#27ae60';
      g.fillRect(sx - 8, sy - 4, 16, 8);
      g.fillStyle = '#fff';
      g.font = '6px Arial';
      g.textAlign = 'center';
      g.fillText('$', sx, sy + 2);
    } else if (o.type === 'binary') {
      // Binary code
      g.fillStyle = '#00b894';
      g.font = '10px monospace';
      g.textAlign = 'center';
      g.fillText(o.bits || '01', sx, sy + 3);
    }
    g.restore();
  }
};

registerCharacterSkin('rectangles', RectangleSkin);
setCharacterSkin('rectangles');
// Future skins (detailed cartoon bodies, sprites, downloaded graphics, ...) can
// be registered here and swapped at runtime with setCharacterSkin('their-name').

// --- Skin implementation: "cartoon" (default theme) --------------------------
// Cartoon-style humans built from canvas paths: jointed limbs with hands and
// shoes, shaped torsos, hair and faces. Bikini women get an hourglass
// silhouette, a proper two-piece bikini and hairstyles/colours derived from the
// enemy's seed, so no extra engine data is needed for the variations.

const CT_HAIR_STYLES = ['long', 'ponytail', 'bob', 'short', 'bun'];
const CT_HAIR_COLORS = ['#2b1d12', '#6b4226', '#d4af37', '#111111', '#a0522d', '#c0392b', '#8e9aaf'];
const CT_SKIN_TONES = ['#f5cba7', '#fad7b0', '#e0ac69', '#c68642'];
const CT_BIK_COLS = ['#e94560', '#00b894', '#6c5ce7', '#fd79a8', '#00cec9', '#fdcb6e'];

// Jointed limb segment from (x,y) at `angle` (0 = straight down), returns the end point
function ctLimb(g, x, y, angle, len, width, color) {
  const ex = x + Math.sin(angle) * len;
  const ey = y + Math.cos(angle) * len;
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(ex, ey);
  g.stroke();
  return { x: ex, y: ey };
}

function ctShoe(g, x, y, color, size) {
  g.fillStyle = color;
  g.beginPath();
  g.ellipse(x + size * 0.4, y + size * 0.25, size, size * 0.55, 0, 0, Math.PI * 2);
  g.fill();
}

function ctHand(g, x, y, r, color) {
  g.fillStyle = color;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
}

// Simple face: eyes (offset toward facing), brows, smile
function ctFace(g, cx, cy, hr, facing, woman) {
  const ex = facing * hr * 0.22;
  const eyeY = cy - hr * 0.12;
  const eyeDx = hr * 0.34;
  g.fillStyle = '#ffffff';
  g.beginPath(); g.ellipse(cx - eyeDx + ex, eyeY, hr * 0.20, hr * 0.24, 0, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.ellipse(cx + eyeDx + ex, eyeY, hr * 0.20, hr * 0.24, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#2d3436';
  g.beginPath(); g.arc(cx - eyeDx + ex * 1.3, eyeY, hr * 0.10, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.arc(cx + eyeDx + ex * 1.3, eyeY, hr * 0.10, 0, Math.PI * 2); g.fill();
  if (woman) {
    // lashes + lips
    g.strokeStyle = '#2d3436'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(cx - eyeDx + ex - hr * 0.2, eyeY - hr * 0.22); g.lineTo(cx - eyeDx + ex - hr * 0.32, eyeY - hr * 0.34); g.stroke();
    g.beginPath(); g.moveTo(cx + eyeDx + ex + hr * 0.2, eyeY - hr * 0.22); g.lineTo(cx + eyeDx + ex + hr * 0.32, eyeY - hr * 0.34); g.stroke();
    g.fillStyle = '#e17055';
    g.beginPath(); g.ellipse(cx + ex * 0.6, cy + hr * 0.42, hr * 0.18, hr * 0.10, 0, 0, Math.PI * 2); g.fill();
  } else {
    g.strokeStyle = '#2d3436'; g.lineWidth = 1.4;
    g.beginPath(); g.arc(cx + ex * 0.6, cy + hr * 0.28, hr * 0.30, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke();
  }
}

// Male cartoon body: shirt torso, pants legs, two-segment arms, hair cap.
// opts: {skin, shirt, pants, hair, hat, glasses, bag, facing, pose, walkPhase, moving, time}
function ctDrawMan(g, o, opts) {
  const pose = opts.pose;
  const w = o.w, h = o.h, x = o.x;
  const cx = x + w / 2;
  const facing = opts.facing || 1;
  const skin = opts.skin, shirt = opts.shirt, pants = opts.pants, hair = opts.hair;

  const hipY = o.y + h * 0.58 - pose.bob * 0.5;
  const shoulderY = o.y + h * 0.26 - pose.bob;
  const headR = h * 0.155;
  const headY = o.y + h * 0.155 - pose.bob;

  g.save();
  if (pose.lean) {
    g.translate(cx, o.y + h);
    g.rotate(pose.lean * facing);
    g.translate(-cx, -(o.y + h));
  }

  // Legs (swing opposite each other), shoes at the feet
  const legW = Math.max(3, w * 0.15);
  const legLen = h * 0.42 + pose.bob * 0.5;
  const hipDx = w * 0.15;
  const legAngles = opts.moving ? [pose.swing, -pose.swing] : [0.04, -0.04];
  for (let i = 0; i < 2; i++) {
    const lx = cx + (i === 0 ? -hipDx : hipDx);
    const foot = ctLimb(g, lx, hipY, legAngles[i], legLen, legW, pants);
    ctShoe(g, foot.x, foot.y, '#2d3436', legW * 0.75);
  }

  // Torso: shoulders wider than waist (male trapezoid), rounded
  const shW = w * 0.42, waistW = w * 0.30;
  g.fillStyle = shirt;
  g.beginPath();
  g.moveTo(cx - shW, shoulderY + h * 0.03);
  g.quadraticCurveTo(cx - shW - 1.5, hipY - h * 0.10, cx - waistW, hipY);
  g.lineTo(cx + waistW, hipY);
  g.quadraticCurveTo(cx + shW + 1.5, hipY - h * 0.10, cx + shW, shoulderY + h * 0.03);
  g.quadraticCurveTo(cx, shoulderY - h * 0.02, cx - shW, shoulderY + h * 0.03);
  g.closePath();
  g.fill();
  // Belt
  g.fillStyle = shade(pants, 0.6);
  g.fillRect(cx - waistW, hipY - 2.5, waistW * 2, 3);

  // Arms: shirt sleeve + skin forearm + hand, swinging opposite the legs
  const armW = Math.max(3, w * 0.13);
  const armLen = h * 0.34;
  const armAngles = opts.moving ? [-pose.swing * 0.8, pose.swing * 0.8] : [0.08, -0.08];
  for (let i = 0; i < 2; i++) {
    const ax = cx + (i === 0 ? -shW * 0.92 : shW * 0.92);
    const a = armAngles[i];
    const midA = a * 0.9;
    const elbow = ctLimb(g, ax, shoulderY + h * 0.05, midA, armLen * 0.45, armW, shirt);
    const hand = ctLimb(g, elbow.x, elbow.y, a, armLen * 0.55, armW * 0.8, skin);
    ctHand(g, hand.x, hand.y, armW * 0.62, skin);
    if (opts.bag && i === 1) {
      // shopping bag in the right hand
      g.fillStyle = '#b33939';
      g.fillRect(hand.x - 4, hand.y + 1, 9, 10);
      g.strokeStyle = '#7c2d2d'; g.lineWidth = 1;
      g.beginPath(); g.arc(hand.x + 0.5, hand.y + 1, 3.5, Math.PI, 0); g.stroke();
    }
  }

  // Neck + head + hair cap
  g.fillStyle = skin;
  g.fillRect(cx - h * 0.045, headY + headR * 0.6, h * 0.09, h * 0.06);
  g.beginPath(); g.arc(cx, headY, headR, 0, Math.PI * 2); g.fill();
  g.fillStyle = hair;
  g.beginPath();
  g.arc(cx, headY - headR * 0.18, headR * 1.02, Math.PI * 0.95, Math.PI * 2.05);
  g.closePath();
  g.fill();
  g.fillRect(cx - headR * 1.02, headY - headR * 0.25, headR * 0.30, headR * 0.55);
  g.fillRect(cx + headR * 0.72, headY - headR * 0.25, headR * 0.30, headR * 0.55);

  if (opts.hat) {
    // yellow hard hat (factory worker)
    g.fillStyle = '#fdcb6e';
    g.beginPath(); g.arc(cx, headY - headR * 0.25, headR * 1.05, Math.PI, 0); g.closePath(); g.fill();
    g.fillRect(cx - headR * 1.25, headY - headR * 0.30, headR * 2.5, headR * 0.28);
    g.fillStyle = '#f39c12';
    g.fillRect(cx - headR * 0.12, headY - headR * 1.25, headR * 0.24, headR * 0.95);
  }

  ctFace(g, cx, headY, headR, facing, false);

  if (opts.glasses) {
    g.strokeStyle = '#2d3436'; g.lineWidth = 1.2;
    const ex = facing * headR * 0.22;
    g.beginPath(); g.arc(cx - headR * 0.34 + ex, headY - headR * 0.12, headR * 0.26, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.arc(cx + headR * 0.34 + ex, headY - headR * 0.12, headR * 0.26, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.moveTo(cx - headR * 0.08 + ex, headY - headR * 0.12); g.lineTo(cx + headR * 0.08 + ex, headY - headR * 0.12); g.stroke();
  }

  g.restore();
}

// Feminine cartoon body: hourglass torso (narrow shoulders, waist, wider hips),
// two-piece bikini, thin swinging legs, variable hairstyle.
// opts: {skin, hair, hairStyle, top, bottom, facing, pose, moving, time}
function ctDrawWoman(g, o, opts) {
  const pose = opts.pose;
  const w = o.w, h = o.h, x = o.x;
  const cx = x + w / 2;
  const facing = opts.facing || 1;
  const skin = opts.skin, hair = opts.hair, top = opts.top, bottom = opts.bottom;

  const hipY = o.y + h * 0.56 - pose.bob * 0.5;
  const chestY = o.y + h * 0.34 - pose.bob;
  const shoulderY = o.y + h * 0.27 - pose.bob;
  const headR = h * 0.14;
  const headY = o.y + h * 0.145 - pose.bob;

  g.save();
  if (pose.lean) {
    g.translate(cx, o.y + h);
    g.rotate(pose.lean * facing);
    g.translate(-cx, -(o.y + h));
  }

  // Hair BEHIND the body (long styles fall down the back)
  g.fillStyle = hair;
  if (opts.hairStyle === 'long') {
    g.beginPath();
    g.moveTo(cx - headR * 1.15, headY - headR * 0.2);
    g.quadraticCurveTo(cx - headR * 1.5, headY + h * 0.28, cx - headR * 0.85, headY + h * 0.34);
    g.lineTo(cx + headR * 0.85, headY + h * 0.34);
    g.quadraticCurveTo(cx + headR * 1.5, headY + h * 0.28, cx + headR * 1.15, headY - headR * 0.2);
    g.closePath();
    g.fill();
  } else if (opts.hairStyle === 'ponytail') {
    g.beginPath();
    g.ellipse(cx - facing * headR * 1.15, headY + headR * 0.9, headR * 0.5, headR * 1.15, facing * 0.5, 0, Math.PI * 2);
    g.fill();
  } else if (opts.hairStyle === 'bob') {
    g.beginPath(); g.arc(cx, headY + headR * 0.15, headR * 1.22, 0, Math.PI * 2); g.fill();
  }

  // Legs (thin, swinging), small feet
  const legW = Math.max(2.5, w * 0.105);
  const legLen = h * 0.44 + pose.bob * 0.5;
  const hipDx = w * 0.15;
  const legAngles = opts.moving ? [pose.swing, -pose.swing] : [0.03, -0.03];
  for (let i = 0; i < 2; i++) {
    const lx = cx + (i === 0 ? -hipDx : hipDx);
    ctLimb(g, lx, hipY + h * 0.02, legAngles[i], legLen, legW, skin);
    ctShoe(g, cx + (i === 0 ? -hipDx : hipDx) + Math.sin(legAngles[i]) * legLen, hipY + h * 0.02 + Math.cos(legAngles[i]) * legLen, '#e17055', legW * 0.7);
  }

  // Hourglass torso: narrow shoulders -> waist -> wider hips, bare skin
  const shW = w * 0.30, waistW = w * 0.235, hipW = w * 0.42;
  g.fillStyle = skin;
  g.beginPath();
  g.moveTo(cx - shW, shoulderY + h * 0.02);
  g.quadraticCurveTo(cx - waistW - 1, chestY + h * 0.10, cx - waistW, hipY - h * 0.14);
  g.quadraticCurveTo(cx - hipW - 1.5, hipY - h * 0.04, cx - hipW * 0.85, hipY + h * 0.04);
  g.lineTo(cx + hipW * 0.85, hipY + h * 0.04);
  g.quadraticCurveTo(cx + hipW + 1.5, hipY - h * 0.04, cx + waistW, hipY - h * 0.14);
  g.quadraticCurveTo(cx + waistW + 1, chestY + h * 0.10, cx + shW, shoulderY + h * 0.02);
  g.quadraticCurveTo(cx, shoulderY - h * 0.015, cx - shW, shoulderY + h * 0.02);
  g.closePath();
  g.fill();

  // Bikini bottom: waistband across hips, tapering to NARROW leg openings
  const py = hipY - h * 0.05;
  const ph = h * 0.155;
  g.fillStyle = bottom;
  g.beginPath();
  g.moveTo(cx - hipW * 0.88, py);
  g.lineTo(cx + hipW * 0.88, py);
  g.quadraticCurveTo(cx + hipW * 0.72, py + ph * 0.72, cx + w * 0.085, py + ph);
  g.quadraticCurveTo(cx, py + ph * 0.52, cx - w * 0.085, py + ph);
  g.quadraticCurveTo(cx - hipW * 0.72, py + ph * 0.72, cx - hipW * 0.88, py);
  g.closePath();
  g.fill();

  // Bikini top: band + two cups
  g.fillStyle = top;
  g.fillRect(cx - shW * 0.95, chestY - h * 0.015, shW * 1.9, h * 0.045);
  g.beginPath(); g.ellipse(cx - w * 0.13, chestY + h * 0.015, w * 0.125, h * 0.055, 0, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.ellipse(cx + w * 0.13, chestY + h * 0.015, w * 0.125, h * 0.055, 0, 0, Math.PI * 2); g.fill();
  // straps over the shoulders
  g.strokeStyle = top; g.lineWidth = 1.6;
  g.beginPath(); g.moveTo(cx - w * 0.13, chestY - h * 0.01); g.lineTo(cx - shW * 0.8, shoulderY); g.stroke();
  g.beginPath(); g.moveTo(cx + w * 0.13, chestY - h * 0.01); g.lineTo(cx + shW * 0.8, shoulderY); g.stroke();

  // Arms (thin, skin) swinging opposite the legs, hands
  const armW = Math.max(2.5, w * 0.095);
  const armLen = h * 0.36;
  const armAngles = opts.moving ? [-pose.swing * 0.8, pose.swing * 0.8] : [0.07, -0.07];
  for (let i = 0; i < 2; i++) {
    const ax = cx + (i === 0 ? -shW * 0.95 : shW * 0.95);
    const a = armAngles[i];
    const elbow = ctLimb(g, ax, shoulderY + h * 0.03, a * 0.9, armLen * 0.45, armW, skin);
    const hand = ctLimb(g, elbow.x, elbow.y, a, armLen * 0.55, armW * 0.85, skin);
    ctHand(g, hand.x, hand.y, armW * 0.6, skin);
  }

  // Neck + head + hair front (fringe/bun depending on style)
  g.fillStyle = skin;
  g.fillRect(cx - h * 0.04, headY + headR * 0.6, h * 0.08, h * 0.055);
  g.beginPath(); g.arc(cx, headY, headR, 0, Math.PI * 2); g.fill();
  g.fillStyle = hair;
  g.beginPath();
  g.arc(cx, headY - headR * 0.15, headR * 1.06, Math.PI * 0.9, Math.PI * 2.1);
  g.closePath();
  g.fill();
  if (opts.hairStyle === 'bun') {
    g.beginPath(); g.arc(cx, headY - headR * 1.15, headR * 0.45, 0, Math.PI * 2); g.fill();
  } else if (opts.hairStyle === 'short') {
    g.fillRect(cx - headR * 1.0, headY - headR * 0.2, headR * 0.28, headR * 0.6);
    g.fillRect(cx + headR * 0.72, headY - headR * 0.2, headR * 0.28, headR * 0.6);
  }

  ctFace(g, cx, headY, headR, facing, true);

  g.restore();
}

const CartoonSkin = {
  name: 'cartoon',

  // Walk-cycle pose: bigger swing + bounce when running; subtle idle breathing.
  animateMovement(o) {
    const moving = !!o.moving;
    const running = !!o.running;
    const amp = moving ? (running ? 1.45 : 1.0) : 0;
    return {
      bob: moving
        ? Math.abs(Math.sin(o.walkPhase)) * (running ? 3.2 : 2.1)
        : Math.sin((o.time || 0) * 0.003) * 0.7,
      swing: Math.sin(o.walkPhase) * 0.55 * amp,
      lean: running ? 0.10 : 0,
      amp: amp
    };
  },

  // Same dash feel as the rectangle theme (engine-level dodge, not body art)
  animateDodge(o) {
    return { ghostAlpha: 0.28, ghostX: -o.dx * 18, ghostY: -o.dy * 18, lean: o.dx * 0.3 };
  },

  // Same death transforms as the rectangle theme, so both themes behave alike
  animateDeath(o) {
    if (o.kind === 'player') {
      return { rotate: o.timer * 0.15, alpha: 0.5 + 0.5 * Math.sin(o.timer * 0.3), scale: 1 };
    }
    if (o.kind === 'boss') {
      const dk = Math.min(1, o.timer / (o.maxTime || 600));
      return { rotate: o.timer * 0.06, alpha: Math.max(0, 1 - dk * 1.1), scale: Math.max(0.4, 1 - dk * 0.5) };
    }
    const dk = Math.min(1, o.timer / (o.maxTime || 300));
    return { rotate: o.timer * 0.12, alpha: Math.max(0, 1 - dk * 1.2), scale: Math.max(0.3, 1 - dk * 0.7) };
  },

  drawCharacter(g, o) {
    const pose = this.animateMovement(o);
    const pal = o.palette || {};
    if (o.build === 'female') {
      // Pub women etc.: dress colour doubles as bikini top/bottom colours
      this.drawWomanBody(g, o, pose, {
        pose: pose,
        skin: pal.skin || '#f5cba7',
        hair: pal.hair || '#2b1d12',
        hairStyle: (o.hairLen || 0) > 8 ? 'long' : 'bob',
        top: pal.shirt || pal.skin || '#e94560',
        bottom: pal.pants || pal.shirt || '#e94560',
        facing: o.facing, moving: o.moving, time: o.time
      });
    } else {
      this.drawManBody(g, o, pose, {
        pose: pose,
        skin: pal.skin || '#f5cba7',
        shirt: pal.shirt || pal.skin || '#3498db',
        pants: pal.pants || '#2c3e50',
        hair: pal.hair || '#2b1d12',
        facing: o.facing, moving: o.moving, running: o.running, time: o.time
      });
    }
  },

  drawManBody(g, o, pose, opts) { ctDrawMan(g, o, opts); },
  drawWomanBody(g, o, pose, opts) { ctDrawWoman(g, o, opts); },

  drawEnemy(g, o) {
    const type = o.type;
    const phase = o.walkPhase || 0;
    const seed = o.seed || 0;
    const w = o.w, h = o.h, sx = o.x, sy = o.y;
    const pose = this.animateMovement({ walkPhase: phase, moving: true, running: false, time: o.time });

    if (type === 'shopper') {
      const shirt = ['#e74c3c','#3498db','#9b59b6','#e67e22'][Math.floor(seed * 4) % 4];
      ctDrawMan(g, { x: sx, y: sy, w, h }, {
        pose: pose, skin: CT_SKIN_TONES[Math.floor(seed * 9) % CT_SKIN_TONES.length],
        shirt: shirt, pants: '#2c3e50',
        hair: CT_HAIR_COLORS[Math.floor(seed * 7 + 2) % CT_HAIR_COLORS.length],
        facing: 1, moving: true, bag: true, time: o.time
      });
    } else if (type === 'ant') {
      // Sideways ant: body parallel to the ground, head toward the facing
      // direction, six animated legs, twitching antennae and a little eye.
      // Anchored to the bottom of the box so it walks ON the ground.
      const k = w / 42;
      const f = (o.facing || 1) >= 0 ? 1 : -1;
      const botY = sy + h;
      g.save();
      g.translate(sx + w / 2, botY);
      g.scale(f, 1);
      g.translate(-(sx + w / 2), -botY);
      const bob = Math.abs(Math.sin(phase)) * 1.2 * k;
      const bodyY = botY - 11 * k - bob;
      // Six legs planted on the ground, alternating lift
      g.strokeStyle = '#1a1a1a';
      g.lineWidth = 1.6 * k;
      for (let i = 0; i < 3; i++) {
        const lift = Math.max(0, Math.sin(phase * 2 + i * 2.1)) * 2.5 * k;
        const ax = sx + w * (0.34 + i * 0.13);
        g.beginPath();
        g.moveTo(ax, bodyY + 3 * k);
        g.lineTo(ax - (5 - i * 2) * k, botY - lift);
        g.stroke();
        g.beginPath();
        g.moveTo(ax + 2 * k, bodyY + 3 * k);
        g.lineTo(ax + (7 - i * 2) * k, botY - lift);
        g.stroke();
      }
      g.fillStyle = '#1a1a1a';
      // Abdomen (rear), waist, thorax, head (front)
      g.beginPath(); g.ellipse(sx + w * 0.26, bodyY, w * 0.2, w * 0.135, 0, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.ellipse(sx + w * 0.46, bodyY - 0.5 * k, w * 0.075, w * 0.085, 0, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.ellipse(sx + w * 0.58, bodyY - 1 * k, w * 0.1, w * 0.105, 0, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(sx + w * 0.74, bodyY - 1.5 * k, w * 0.105, 0, Math.PI * 2); g.fill();
      // Antennae reaching forward, twitching
      const ant = Math.sin((o.time || 0) * 0.006 + seed * 10) * 3 * k;
      const hx = sx + w * 0.78, hy = bodyY - 3 * k;
      g.beginPath();
      g.moveTo(hx, hy);
      g.quadraticCurveTo(hx + 7 * k, hy - 6 * k, hx + 11 * k + ant, hy - 7 * k);
      g.stroke();
      g.beginPath();
      g.moveTo(hx, hy + 1.5 * k);
      g.quadraticCurveTo(hx + 8 * k, hy - 2 * k, hx + 12 * k - ant, hy - 3 * k);
      g.stroke();
      // Little eye
      g.fillStyle = '#fff';
      g.beginPath(); g.arc(sx + w * 0.77, bodyY - 2.5 * k, 1.6 * k, 0, Math.PI * 2); g.fill();
      g.restore();
    } else if (type === 'bikini') {
      // Feminine woman: hourglass body, two-piece bikini, variable hair/style/tones
      const top = CT_BIK_COLS[Math.floor(seed * 5) % CT_BIK_COLS.length];
      const bottom = CT_BIK_COLS[Math.floor(seed * 5 + 3) % CT_BIK_COLS.length];
      ctDrawWoman(g, { x: sx, y: sy, w, h }, {
        pose: pose,
        skin: CT_SKIN_TONES[Math.floor(seed * 11 + 4) % CT_SKIN_TONES.length],
        hair: o.isBoss ? CT_HAIR_COLORS[Math.floor(seed * 5) % 5]
                       : CT_HAIR_COLORS[Math.floor(seed * 7 + 1) % CT_HAIR_COLORS.length],
        hairStyle: o.isBoss ? 'long'
                            : CT_HAIR_STYLES[Math.floor(seed * 5) % CT_HAIR_STYLES.length],
        top: top, bottom: bottom, isBoss: !!o.isBoss,
        facing: 1, moving: true, time: o.time
      });
    } else if (type === 'worker') {
      ctDrawMan(g, { x: sx, y: sy, w, h }, {
        pose: pose, skin: CT_SKIN_TONES[Math.floor(seed * 9) % CT_SKIN_TONES.length],
        shirt: '#0984e3', pants: '#2d3436',
        hair: '#2b1d12', facing: 1, moving: true, hat: true, time: o.time
      });
    } else if (type === 'flying') {
      // Flying Toblerone or whiskey bottle with bob + fast wing flap
      const bob = Math.sin(o.time * 0.004 + seed * 10) * 3;
      const sy2 = sy + bob;
      const isToblerone = seed < 0.5;
      if (isToblerone) {
        g.fillStyle = '#8B4513';
        g.beginPath();
        g.moveTo(sx + w/2, sy2);
        g.lineTo(sx + w, sy2 + h);
        g.lineTo(sx, sy2 + h);
        g.closePath();
        g.fill();
        g.fillStyle = '#ffd700';
        g.font = '8px Arial';
        g.textAlign = 'center';
        g.fillText('T', sx + w/2, sy2 + h - 5);
      } else {
        g.fillStyle = '#d4a017';
        rectRR(g, sx + w/2 - 6, sy2 + 8, 12, h - 8, 3);
        g.fillStyle = '#8B4513';
        rectRR(g, sx + w/2 - 4, sy2, 8, 10, 2);
        g.fillStyle = '#fff';
        g.fillRect(sx + w/2 - 5, sy2 + 15, 10, 8);
      }
      const wingFlap = Math.sin(o.time * 0.02 + seed * 10) * 6;
      g.fillStyle = 'rgba(255,255,255,0.55)';
      g.beginPath(); g.ellipse(sx - 5, sy2 + h/2 + wingFlap, 11, 5, -0.3, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.ellipse(sx + w + 5, sy2 + h/2 - wingFlap, 11, 5, 0.3, 0, Math.PI * 2); g.fill();
    } else if (type === 'serverEnemy') {
      const isRobot = seed < 0.5;
      if (isRobot) {
        // Cartoon robot: rounded metal body, screen face, blinking antenna light
        const bob = Math.abs(Math.sin(phase)) * 1.2;
        const cx = sx + w / 2;
        rectLimb(g, cx - 6, sy + h - 10 + bob, 9, 5, '#4a5568', Math.sin(phase + Math.PI) * 0.4, '#2d3436');
        rectLimb(g, cx + 6, sy + h - 10 + bob, 9, 5, '#4a5568', Math.sin(phase) * 0.4, '#2d3436');
        g.fillStyle = '#636e72';
        rectRR(g, sx + 4, sy + 12 + bob, w - 8, h - 22, 6);
        g.fillStyle = '#dfe6e9';
        rectRR(g, sx + 8, sy + 17 + bob, w - 16, 10, 4);
        g.fillStyle = Math.sin(o.time * 0.005 + seed * 10) > 0 ? '#00b894' : '#0984e3';
        g.fillRect(sx + 11, sy + 20 + bob, 5, 4);
        g.fillRect(sx + w - 16, sy + 20 + bob, 5, 4);
        g.fillStyle = '#b2bec3';
        rectRR(g, sx + 6, sy + bob, w - 12, 14, 5);
        g.fillStyle = '#e94560';
        g.fillRect(sx + 10, sy + 4 + bob, 4, 4);
        g.fillRect(sx + w - 14, sy + 4 + bob, 4, 4);
        g.strokeStyle = '#636e72'; g.lineWidth = 2;
        g.beginPath(); g.moveTo(cx, sy + bob); g.lineTo(cx, sy - 8 + bob); g.stroke();
        g.fillStyle = Math.sin(o.time * 0.008) > 0 ? '#e94560' : '#ffd700';
        g.beginPath(); g.arc(cx, sy - 8 + bob, 3, 0, Math.PI * 2); g.fill();
      } else {
        // Colleague with glasses
        ctDrawMan(g, { x: sx, y: sy, w, h }, {
          pose: pose, skin: CT_SKIN_TONES[Math.floor(seed * 9) % CT_SKIN_TONES.length],
          shirt: '#dfe6e9', pants: '#2d3436',
          hair: CT_HAIR_COLORS[Math.floor(seed * 7 + 5) % CT_HAIR_COLORS.length],
          facing: 1, moving: true, glasses: true, time: o.time
        });
      }
    }
  },

  // Weapon projectile visuals are shared across themes (they belong to the
  // character's weapon, not to the body-art theme).
  drawProjectile(g, o) {
    return RectangleSkin.drawProjectile(g, o);
  }
};

registerCharacterSkin('cartoon', CartoonSkin);
setCharacterSkin('cartoon'); // cartoon is the default theme; key 2 -> rectangles

// --- Skin implementation: "vector" (extracted from the csiga_project_qwen4
// design): clean vector humanoids — ground shadow, stroked swinging limbs,
// rounded torso, circular head with arc hair / hard hat; separate woman, ant,
// robot, chocolate-bar and bottle renderers. Third theme: key 3.

const VEC_BIK_COLS = ['#ff7ab6', '#e84393', '#fd79a8', '#ff7675', '#e67e22', '#6c5ce7'];
const VEC_HAIR_COLS = ['#5b3a1e', '#1d1d1d', '#d4af37', '#8e44ad', '#c0392b', '#e67e22', '#95a5a6'];
const VEC_SHIRT_COLS = ['#e07a5f', '#81b29a', '#e74c3c', '#3498db', '#f39c12', '#9b59b6'];
const VEC_SKIN = '#e8b48c';

function vsStroke(g, x1, y1, x2, y2, width, color) {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(x1, y1);
  g.lineTo(x2, y2);
  g.stroke();
}

function vsShadow(g, cx, y, rx, ry) {
  g.fillStyle = 'rgba(0,0,0,0.25)';
  g.beginPath();
  g.ellipse(cx, y, rx, ry, 0, 0, Math.PI * 2);
  g.fill();
}

// Generic vector humanoid: shadow, stroked swinging legs, rounded torso,
// stroked arms, circular head, optional arc hair and hard hat.
function vsHumanoid(g, x, y, w, h, colors, o) {
  o = o || {};
  const cx = x + w / 2;
  const swing = Math.sin(o.walkPhase || 0) * (o.moving ? 8 * (o.running ? 1.3 : 1) : 0);
  vsShadow(g, cx, y + h, w * 0.5, 7);
  vsStroke(g, cx - 6, y + h * 0.62, cx - 6 + swing, y + h, 8, colors.legs);
  vsStroke(g, cx + 6, y + h * 0.62, cx + 6 - swing, y + h, 8, colors.legs);
  g.fillStyle = colors.body;
  rectRR(g, cx - w * 0.34, y + h * 0.26, w * 0.68, h * 0.4, 8);
  const armColor = colors.arms || colors.body;
  const armSwing = o.facing ? -o.facing * 10 : 0;
  vsStroke(g, cx - w * 0.32, y + h * 0.32, cx - w * 0.5, y + h * 0.55 + swing * 0.4, 7, armColor);
  vsStroke(g, cx + w * 0.32, y + h * 0.32, cx + w * 0.5, y + h * 0.55 - swing * 0.4 + armSwing * 0.2, 7, armColor);
  g.fillStyle = colors.skin;
  g.beginPath();
  g.arc(cx, y + h * 0.16, w * 0.24, 0, Math.PI * 2);
  g.fill();
  if (colors.hat) {
    g.fillStyle = colors.hat;
    g.beginPath();
    g.arc(cx, y + h * 0.12, w * 0.26, Math.PI, 0);
    g.fill();
    g.fillRect(cx - w * 0.3, y + h * 0.11, w * 0.6, 4);
  }
  if (colors.hair) {
    g.fillStyle = colors.hair;
    g.beginPath();
    g.arc(cx, y + h * 0.13, w * 0.26, Math.PI * 1.05, Math.PI * 1.95);
    g.fill();
  }
}

// Vector woman (bikini enemies / pub women): skin limbs, two-piece bikini,
// skin torso, head, arc hair. Leg swing is subtle while moving.
function vsWoman(g, x, y, w, h, o) {
  o = o || {};
  const cx = x + w / 2;
  const skin = o.skin || VEC_SKIN;
  const swing = Math.sin(o.walkPhase || 0) * (o.moving ? 4 : 0);
  g.fillStyle = 'rgba(0,0,0,0.22)';
  g.beginPath();
  g.ellipse(cx, y + h, w * 0.45, 6, 0, 0, Math.PI * 2);
  g.fill();
  vsStroke(g, cx - 6, y + h * 0.58, cx - 8 + swing, y + h, 7, skin);
  vsStroke(g, cx + 6, y + h * 0.58, cx + 8 - swing, y + h, 7, skin);
  vsStroke(g, cx - w * 0.3, y + h * 0.34, cx - w * 0.55, y + h * 0.5, 7, skin);
  vsStroke(g, cx + w * 0.3, y + h * 0.34, cx + w * 0.55, y + h * 0.5, 7, skin);
  g.fillStyle = o.top || '#ff7ab6';
  rectRR(g, cx - w * 0.26, y + h * 0.3, w * 0.52, h * 0.14, 5);
  g.fillStyle = o.bottom || o.top || '#ff7ab6';
  rectRR(g, cx - w * 0.24, y + h * 0.48, w * 0.48, h * 0.12, 5);
  g.fillStyle = skin;
  rectRR(g, cx - w * 0.22, y + h * 0.24, w * 0.44, h * 0.26, 8);
  g.beginPath();
  g.arc(cx, y + h * 0.15, w * 0.22, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = o.hair || '#5b3a1e';
  if (o.isBoss) {
    // Boss: long flowing hair (back strands + full cap) so it reads as hair
    g.beginPath();
    g.moveTo(cx - w * 0.30, y + h * 0.10);
    g.quadraticCurveTo(cx - w * 0.42, y + h * 0.42, cx - w * 0.22, y + h * 0.52);
    g.lineTo(cx + w * 0.22, y + h * 0.52);
    g.quadraticCurveTo(cx + w * 0.42, y + h * 0.42, cx + w * 0.30, y + h * 0.10);
    g.closePath();
    g.fill();
    g.beginPath();
    g.arc(cx, y + h * 0.12, w * 0.30, Math.PI * 0.85, Math.PI * 2.15);
    g.fill();
  } else {
    g.beginPath();
    g.arc(cx, y + h * 0.13, w * 0.26, Math.PI * 0.9, Math.PI * 2.1);
    g.fill();
  }
}

function vsAnt(g, x, y, w, h, color, facing, phase) {
  // Sideways ant: body parallel to the ground, head toward the facing side,
  // six legs planted on the bottom of the box, antennae forward, little eye.
  const f = (facing || 1) >= 0 ? 1 : -1;
  const ph = phase || 0;
  const cx = x + w / 2;
  const botY = y + h;
  vsShadow(g, cx, botY, w * 0.4, 5);
  g.save();
  g.translate(cx, botY);
  g.scale(f, 1);
  g.translate(-cx, -botY);
  const k = w / 42;
  const bob = Math.abs(Math.sin(ph)) * 1.2 * k;
  const bodyY = botY - 11 * k - bob;
  // Legs planted on the ground, alternating lift
  g.strokeStyle = color;
  g.lineWidth = 2 * k;
  for (let i = 0; i < 3; i++) {
    const lift = Math.max(0, Math.sin(ph * 2 + i * 2.1)) * 2.5 * k;
    const ax = x + w * (0.34 + i * 0.13);
    g.beginPath(); g.moveTo(ax, bodyY + 3 * k); g.lineTo(ax - (5 - i * 2) * k, botY - lift); g.stroke();
    g.beginPath(); g.moveTo(ax + 2 * k, bodyY + 3 * k); g.lineTo(ax + (7 - i * 2) * k, botY - lift); g.stroke();
  }
  g.fillStyle = color;
  // Abdomen (rear), waist, thorax, head (front)
  g.beginPath(); g.ellipse(x + w * 0.26, bodyY, w * 0.2, w * 0.135, 0, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.ellipse(x + w * 0.46, bodyY - 0.5 * k, w * 0.075, w * 0.085, 0, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.ellipse(x + w * 0.58, bodyY - 1 * k, w * 0.1, w * 0.105, 0, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.arc(x + w * 0.74, bodyY - 1.5 * k, w * 0.105, 0, Math.PI * 2); g.fill();
  // Antennae forward
  g.lineWidth = 1.8 * k;
  g.beginPath();
  g.moveTo(x + w * 0.78, bodyY - 3 * k);
  g.quadraticCurveTo(x + w * 0.85, bodyY - 9 * k, x + w * 0.92, bodyY - 9 * k);
  g.stroke();
  g.beginPath();
  g.moveTo(x + w * 0.78, bodyY - 1.5 * k);
  g.quadraticCurveTo(x + w * 0.87, bodyY - 5 * k, x + w * 0.95, bodyY - 5.5 * k);
  g.stroke();
  // Little eye
  g.fillStyle = '#fff';
  g.beginPath(); g.arc(x + w * 0.77, bodyY - 2.5 * k, 1.7 * k, 0, Math.PI * 2); g.fill();
  g.restore();
}

function vsRobot(g, x, y, w, h, walkPhase) {
  const swing = Math.sin(walkPhase || 0) * 3;
  vsStroke(g, x + w * 0.25, y + h * 0.72, x + w * 0.2 - swing, y + h, 6, '#8d99b5');
  vsStroke(g, x + w * 0.75, y + h * 0.72, x + w * 0.8 + swing, y + h, 6, '#8d99b5');
  g.fillStyle = '#8d99b5';
  rectRR(g, x + w * 0.2, y + h * 0.22, w * 0.6, h * 0.5, 6);
  rectRR(g, x + w * 0.28, y, w * 0.44, h * 0.22, 6);
  g.fillStyle = '#ff4d6d';
  g.fillRect(x + w * 0.34, y + h * 0.08, w * 0.1, 6);
  g.fillRect(x + w * 0.56, y + h * 0.08, w * 0.1, 6);
}

function vsChocolateBar(g, x, y, w, h, label) {
  g.fillStyle = '#4a2c17';
  rectRR(g, x, y, w, h, 4);
  g.strokeStyle = 'rgba(0,0,0,0.35)';
  g.lineWidth = 2;
  for (let i = 1; i < 3; i++) {
    g.beginPath();
    g.moveTo(x + (w / 3) * i, y); g.lineTo(x + (w / 3) * i, y + h);
    g.moveTo(x, y + (h / 2) * i); g.lineTo(x + w, y + (h / 2) * i);
    g.stroke();
  }
  g.fillStyle = '#d9b45b';
  g.font = 'bold 9px Arial';
  g.textAlign = 'center';
  g.fillText(label || 'TOBLERONE', x + w / 2, y + h + 12);
}

function vsBottle(g, x, y, w, h, color) {
  g.fillStyle = color;
  rectRR(g, x + w * 0.25, y + h * 0.25, w * 0.5, h * 0.75, 5);
  g.fillRect(x + w * 0.4, y, w * 0.2, h * 0.3);
  g.fillStyle = 'rgba(255,255,255,0.35)';
  g.fillRect(x + w * 0.3, y + h * 0.45, w * 0.12, h * 0.3);
}

const VectorSkin = {
  name: 'vector',

  // Same walk-cycle feel as the other themes (engine-level consistency)
  animateMovement(o) {
    const moving = !!o.moving;
    const running = !!o.running;
    const amp = moving ? (running ? 1.45 : 1.0) : 0;
    return {
      bob: moving
        ? Math.abs(Math.sin(o.walkPhase)) * (running ? 3.2 : 2.1)
        : Math.sin((o.time || 0) * 0.003) * 0.7,
      swing: Math.sin(o.walkPhase) * 0.55 * amp,
      lean: running ? 0.10 : 0,
      amp: amp
    };
  },

  animateDodge(o) {
    return { ghostAlpha: 0.28, ghostX: -o.dx * 18, ghostY: -o.dy * 18, lean: o.dx * 0.3 };
  },

  animateDeath(o) {
    if (o.kind === 'player') {
      return { rotate: o.timer * 0.15, alpha: 0.5 + 0.5 * Math.sin(o.timer * 0.3), scale: 1 };
    }
    if (o.kind === 'boss') {
      const dk = Math.min(1, o.timer / (o.maxTime || 600));
      return { rotate: o.timer * 0.06, alpha: Math.max(0, 1 - dk * 1.1), scale: Math.max(0.4, 1 - dk * 0.5) };
    }
    const dk = Math.min(1, o.timer / (o.maxTime || 300));
    return { rotate: o.timer * 0.12, alpha: Math.max(0, 1 - dk * 1.2), scale: Math.max(0.3, 1 - dk * 0.7) };
  },

  drawCharacter(g, o) {
    const pose = this.animateMovement(o);
    const pal = o.palette || {};
    if (o.build === 'female') {
      // Pub women etc.: dress colour doubles as bikini top/bottom colours
      vsWoman(g, o.x, o.y, o.w, o.h, {
        skin: pal.skin || VEC_SKIN,
        hair: pal.hair || '#5b3a1e',
        top: pal.shirt || pal.skin || '#e94560',
        bottom: pal.pants || pal.shirt || '#e94560',
        walkPhase: o.walkPhase || 0,
        moving: !!o.moving
      });
    } else {
      vsHumanoid(g, o.x, o.y, o.w, o.h, {
        body: pal.shirt || pal.skin || '#3498db',
        legs: pal.pants || '#2c3e50',
        skin: pal.skin || '#f5cba7',
        arms: pal.shirt || pal.skin || '#3498db',
        hair: pal.hair || null,
        hat: o.hat || null
      }, { walkPhase: o.walkPhase || 0, moving: !!o.moving, running: !!o.running, facing: o.facing || 1 });
    }
  },

  drawEnemy(g, o) {
    const type = o.type;
    const seed = o.seed || 0;
    const w = o.w, h = o.h, sx = o.x, sy = o.y;

    if (type === 'shopper') {
      vsHumanoid(g, sx, sy, w, h, {
        body: VEC_SHIRT_COLS[Math.floor(seed * 6) % VEC_SHIRT_COLS.length],
        legs: '#2f3a52', skin: VEC_SKIN,
        arms: VEC_SHIRT_COLS[Math.floor(seed * 6) % VEC_SHIRT_COLS.length],
        hair: '#4a3524'
      }, { walkPhase: o.walkPhase || 0, moving: true, facing: 1 });
    } else if (type === 'ant') {
      vsAnt(g, sx, sy, w, h, '#5b3a1e', o.facing || 1, o.walkPhase || 0);
    } else if (type === 'bikini') {
      // Seed-variable bikini colours and hair colours, fixed skin tone
      vsWoman(g, sx, sy, w, h, {
        skin: VEC_SKIN,
        hair: VEC_HAIR_COLS[Math.floor(seed * 7 + 1) % VEC_HAIR_COLS.length],
        top: VEC_BIK_COLS[Math.floor(seed * 6) % VEC_BIK_COLS.length],
        bottom: VEC_BIK_COLS[Math.floor(seed * 6 + 3) % VEC_BIK_COLS.length],
        isBoss: !!o.isBoss,
        walkPhase: o.walkPhase || 0, moving: true
      });
    } else if (type === 'worker') {
      vsHumanoid(g, sx, sy, w, h, {
        body: VEC_SHIRT_COLS[Math.floor(seed * 6 + 2) % VEC_SHIRT_COLS.length],
        legs: '#2f3a52', skin: VEC_SKIN,
        arms: VEC_SHIRT_COLS[Math.floor(seed * 6 + 2) % VEC_SHIRT_COLS.length],
        hat: '#f2c14e'
      }, { walkPhase: o.walkPhase || 0, moving: true, facing: 1 });
    } else if (type === 'flying') {
      if (seed < 0.5) {
        vsChocolateBar(g, sx, sy, w, h, 'TOBLERONE');
      } else {
        vsBottle(g, sx, sy, w, h, '#d4a017');
      }
    } else if (type === 'serverEnemy') {
      if (seed < 0.5) {
        vsRobot(g, sx, sy, w, h, o.walkPhase || 0);
      } else {
        // Colleague: light shirt, no hat, variable hair
        vsHumanoid(g, sx, sy, w, h, {
          body: '#dfe6e9',
          legs: '#2d3436', skin: VEC_SKIN,
          arms: '#dfe6e9',
          hair: VEC_HAIR_COLS[Math.floor(seed * 7 + 5) % VEC_HAIR_COLS.length]
        }, { walkPhase: o.walkPhase || 0, moving: true, facing: 1 });
      }
    }
  },

  // Weapon projectile visuals are shared across themes (they belong to the
  // character's weapon, not to the body-art theme).
  drawProjectile(g, o) {
    return RectangleSkin.drawProjectile(g, o);
  }
};

registerCharacterSkin('vector', VectorSkin);

// --- Runtime theme switching (keys 1 = cartoon, 2 = rectangles, 3 = vector) ---
let skinToast = null;

function switchThemeSkin(name) {
  if (!setCharacterSkin(name)) return;
  const toastTexts = {
    cartoon: 'Theme: cartoon characters',
    rectangles: 'Theme: rectangle placeholders',
    vector: 'Theme: vector characters'
  };
  skinToast = {
    text: toastTexts[name] || ('Theme: ' + name),
    until: globalClock + 2200
  };
}

function drawSkinToast() {
  if (!skinToast || globalClock >= skinToast.until) return;
  const a = Math.min(1, (skinToast.until - globalClock) / 400);
  ctx.save();
  ctx.globalAlpha = Math.max(0, a);
  ctx.font = 'bold 16px Arial';
  ctx.textAlign = 'center';
  const tw = ctx.measureText(skinToast.text).width;
  ctx.fillStyle = 'rgba(0,0,0,0.65)';
  rr(W / 2 - tw / 2 - 12, 14, tw + 24, 30, 8);
  ctx.fill();
  ctx.fillStyle = '#ffd700';
  ctx.fillText(skinToast.text, W / 2, 35);
  ctx.restore();
}

// --- Engine-side adapters: engine state -> skin options ----------------------
// These thin wrappers keep existing call sites working; all rendering happens
// inside the active skin.

function drawCharBody(sx, sy, w, h, c, anim) {
  anim = anim || {};
  const pal_hat = c.hat || null;
  getCharacterSkin().drawCharacter(ctx, {
    x: sx, y: sy, w: w, h: h,
    palette: { skin: c.skin, shirt: c.shirt, pants: c.pants, hair: c.hair },
    facing: anim.facing || 1,
    walkPhase: anim.walkPhase || 0,
    moving: !!anim.moving,
    running: !!anim.running,
    time: anim.time || 0,
    // optional look hints (ignored by skins that do not use them, e.g. rectangles)
    build: anim.build || 'male',
    hairLen: anim.hairLen || 0,
    hat: pal_hat
  });
}

function drawEnemy(charIdx, cam, enemy, time) {
  // Dead enemies awaiting respawn must not be drawn: without this guard the body
  // reappears frozen at full opacity at the death spot for the whole 3s respawn wait.
  if (!enemy.alive) return;
  const sx = enemy.x - cam.x;
  const sy = enemy.y - cam.y;
  if (sx + enemy.w < -50 || sx > W + 50) return;

  const skin = getCharacterSkin();
  if (enemy.dying) {
    // Fast, obvious vanish over 300ms (fade + shrink + spin) so a dying enemy
    // never looks like a live target that simply cannot be shot
    const d = skin.animateDeath({ kind: 'enemy', timer: enemy.dieTimer, maxTime: 300 });
    ctx.save();
    ctx.globalAlpha = d.alpha;
    ctx.translate(sx + enemy.w / 2, sy + enemy.h / 2);
    ctx.rotate(d.rotate);
    ctx.scale(d.scale, d.scale);
    ctx.translate(-(sx + enemy.w / 2), -(sy + enemy.h / 2));
  }

  skin.drawEnemy(ctx, {
    x: sx, y: sy, w: enemy.w, h: enemy.h,
    type: enemy.type, seed: enemy.seed || 0,
    walkPhase: enemy.walkPhase || 0, facing: enemy.facing || 1, time: time
  });

  if (enemy.dying) ctx.restore();
}

function drawProjectile(proj, cam) {
  getCharacterSkin().drawProjectile(ctx, {
    x: proj.x - cam.x, y: proj.y - cam.y,
    type: proj.type, vx: proj.vx, vy: proj.vy, bits: proj.bits
  });
}

function drawEnemyProjectile(proj, cam) {
  const sx = proj.x - cam.x;
  const sy = proj.y - cam.y;
  // Motion trail
  const tmag = Math.sqrt(proj.vx * proj.vx + proj.vy * proj.vy) || 1;
  ctx.strokeStyle = 'rgba(233,69,96,0.35)';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(sx - (proj.vx / tmag) * 14, sy - (proj.vy / tmag) * 14);
  ctx.lineTo(sx, sy);
  ctx.stroke();
  ctx.fillStyle = '#e94560';
  ctx.beginPath();
  ctx.arc(sx, sy, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(233,69,96,0.3)';
  ctx.beginPath();
  ctx.arc(sx, sy, 8, 0, Math.PI * 2);
  ctx.fill();
}

// --- Camera ---
// --- Boss Fight (end of every stage) ---
// Reaching the goal area stops the scrolling: a big boss (the stage's enemy type
// at 2x size) marches in, regular enemies leave the arena, and the goal stays
// locked until the boss is worn down. The boss patrols corner-to-corner, fires
// difficulty-scaled volleys, and kills the player on contact without blocking
// movement. Dying in the arena respawns the player at the LEFT side of the view
// while the boss walks back to the RIGHT side (no teleport).
const BOSS_TRIGGER_OFFSET = 550; // px before the goal's left edge that starts the fight
const BOSS_DEATH_MS = 600;       // boss death animation length
const BOSS_SPEED = 2.3;          // px/frame march speed
const BOSS_CORNER_PAUSE = 550;   // ms the boss waits at each corner
const BOSS_SPEECH_MS = 2000;     // boss speech bubble length after marching in
const BOSS_SPEECH = [
  'The csiga is mine!',                                  // Adriano
  'This house is ours!',                                 // Pali
  "You are mine! Gy\u00f6rgyi can't protect you!",      // Attis
  'Stop! We all need your advice!',                      // Gyurka
  'This Toblerone factory is MINE!',                     // Miki
  "We own your LLM! You'll never be able to access it!" // Sanyi
];

// Camera x during the fight: pinned so the goal (plus a small margin) stays on
// screen at any window width -- never past the level's right edge.
function bossPinX(lvl) {
  return Math.max(0, Math.min(lvl.width - W, lvl.target.x + lvl.target.w + 60 - W));
}

// Walkable arena bounds during the fight (inside the pinned view).
function bossArena(state) {
  const boss = state.boss;
  const lvl = LEVELS[currentChar];
  const px = bossPinX(lvl);
  return {
    left: px + 30,
    right: Math.min(lvl.width - boss.w - 16, px + W - boss.w - 16),
    top: groundY() - boss.h,
    bottom: H - 12 - boss.h
  };
}

function startBossFight(state, charIdx) {
  const boss = state.boss;
  const diff = DIFFICULTY_CONFIG[difficulty];
  boss.spawned = true;
  boss.active = true;
  boss.maxHp = diff.bossHp;
  boss.hp = diff.bossHp;
  boss.dying = false;
  boss.dieTimer = 0;
  boss.entering = true;
  boss.wpIndex = 0;
  boss.pauseUntil = 0;
  boss.shootTimer = 1400; // short breather before the first volley
  boss.speechText = '';
  boss.speechUntil = 0;
  boss.walkPhase = 0;
  // March in from beyond the right edge of the locked arena view
  boss.x = state.camera.x + W + 160;
  boss.y = groundY() - boss.h + 16;
  // Regular enemies leave the arena: they walk off to the right and stay gone
  for (const e of state.enemies) {
    e.leaving = true;
    e.scared = 0;
    e.blockAI = false;
    e.toHouse = false;
  }
  spawnBurst(boss.x - 20, boss.y + boss.h / 2, '#ffd700', 12);
  startHints(); // swap the hint bar over to boss-fight messages immediately
}

function updateBoss(state, charIdx, dt, time) {
  const boss = state.boss;
  if (!boss || boss.defeated) return;
  const p = state.player;
  const lvl = LEVELS[charIdx];
  const diff = DIFFICULTY_CONFIG[difficulty];

  // Trigger: once per stage, when the player reached the goal area AND the view
  // has settled near the pinned arena position (so the goal is always on screen).
  if (!boss.spawned && !p.dying && !state.missionDone &&
      p.x >= lvl.target.x - BOSS_TRIGGER_OFFSET &&
      state.camera.x >= bossPinX(lvl) - 150) {
    startBossFight(state, charIdx);
  }
  if (!boss.active) return;

  // Death animation, then the fight is over and the goal is reachable
  if (boss.dying) {
    boss.dieTimer += dt;
    if (boss.dieTimer > BOSS_DEATH_MS) {
      boss.dying = false;
      boss.active = false;
      boss.defeated = true;
      spawnBurst(boss.x + boss.w / 2, boss.y + boss.h / 2, '#ffd700', 26);
    }
    return;
  }

  const arena = bossArena(state);
  const bandTop = arena.top;
  const bandBottom = arena.bottom;
  const arenaL = arena.left;
  const arenaR = arena.right;

  // Movement: entering march to the right side, then corner-to-corner patrol
  let tx, ty;
  if (boss.entering) {
    tx = arenaR;
    ty = bandTop + (bandBottom - bandTop) * 0.35;
    if (Math.abs(boss.x - tx) < 6 && Math.abs(boss.y - ty) < 6) {
      boss.entering = false;
      boss.wpIndex = 0;
      boss.pauseUntil = state.clock + BOSS_CORNER_PAUSE;
      // Speech bubble right after the march-in; no volleys until it fades
      boss.speechText = BOSS_SPEECH[charIdx] || '';
      boss.speechUntil = state.clock + BOSS_SPEECH_MS;
      boss.shootTimer = Math.max(boss.shootTimer, BOSS_SPEECH_MS);
    }
  } else {
    const corners = [
      { x: arenaR, y: bandTop },      // top-right
      { x: arenaL, y: bandTop },      // top-left
      { x: arenaL, y: bandBottom },   // bottom-left
      { x: arenaR, y: bandBottom }    // bottom-right
    ];
    const wp = corners[boss.wpIndex];
    tx = wp.x; ty = wp.y;
    if (Math.abs(boss.x - tx) < 6 && Math.abs(boss.y - ty) < 6) {
      boss.wpIndex = (boss.wpIndex + 1) % 4;
      boss.pauseUntil = state.clock + BOSS_CORNER_PAUSE;
    }
  }

  const eox = boss.x, eoy = boss.y;
  if (state.clock >= boss.pauseUntil) {
    const dx = tx - boss.x, dy = ty - boss.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d > 1) {
      const step = Math.min(d, BOSS_SPEED);
      boss.x += (dx / d) * step;
      boss.y += (dy / d) * step;
    }
  }
  boss.x = Math.max(arenaL - 60, Math.min(boss.x, arenaR + 300));
  boss.y = Math.max(bandTop, Math.min(boss.y, bandBottom));
  const bmove = Math.abs(boss.x - eox) + Math.abs(boss.y - eoy);
  if (bmove > 0.01) boss.walkPhase += bmove * 0.08;
  else boss.walkPhase *= 0.85;

  // Volleys: fired much more often than regular enemies and NOT limited by the
  // normal maxFiring gate. Volley size scales with difficulty (1 / 2 / 3).
  boss.shootTimer -= dt;
  if (boss.shootTimer <= 0 && !p.dying) {
    const pcx = p.x + p.w / 2, pcy = p.y + p.h / 2;
    const bx = boss.x + boss.w / 2, by = boss.y + boss.h / 2;
    for (let i = 0; i < diff.bossVolley; i++) {
      const spread = (Math.random() - 0.5) * (0.22 + 0.08 * i);
      const ang = Math.atan2(pcy - by, pcx - bx) + spread;
      state.enemyProjectiles.push({
        x: bx, y: by,
        vx: Math.cos(ang) * diff.projSpeed,
        vy: Math.sin(ang) * diff.projSpeed,
        w: 12, h: 12,
        bossShot: true
      });
    }
    boss.shootTimer = diff.bossFireRate + Math.random() * 300;
  }

  // Contact: the boss does not block movement, but touching it kills the player
  // (not while it is still marching in — entry is harmless)
  if (!boss.entering && !p.dying && !p.invincible && state.dodgeInv <= 0 &&
      aabbCheck({ x: boss.x + 6, y: boss.y + 6, w: boss.w - 12, h: boss.h - 12 },
                { x: p.x, y: p.y, w: p.w, h: p.h })) {
    p.dying = true;
    p.dieTimer = 0;
    p.blinking = true;
    p.blinkTimer = 0;
    spawnBurst(p.x + p.w / 2, p.y + p.h / 2, '#e94560', 14);
  }
}

function updateCamera(state) {
  const p = state.player;
  const lvl = LEVELS[currentChar];
  // Slight look-ahead in the facing direction for a smoother feel
  state.camera.targetX = p.x - W * 0.35 + (p.facing || 1) * 45;
  state.camera.targetX = Math.max(0, Math.min(state.camera.targetX, lvl.width - W));

  // Boss fight: pin the view to the arena so the goal stays on screen and the
  // scrolling stops while the boss is around.
  const bs = state.boss;
  if (bs && bs.spawned && !bs.defeated) {
    state.camera.targetX = bossPinX(lvl);
  }

  // Gentle vertical follow: as the player moves up/down the ground band the camera
  // drifts a little, so the view "breathes" and the sky lags behind (vertical parallax).
  const bandTop = groundY();
  const bandBottom = H - 12;
  const bandMid = (bandTop + bandBottom) / 2;
  const feetY = p.y + p.h;
  const maxPan = Math.min(56, H * 0.07);
  state.camera.targetY = Math.max(-maxPan, Math.min(maxPan, (feetY - bandMid) * 0.3));

  state.camera.x += (state.camera.targetX - state.camera.x) * 0.08;
  state.camera.y += (state.camera.targetY - state.camera.y) * 0.08;
}

// --- Player Update ---
// --- Dodge ---
// A short dash with brief projectile immunity. Triggered automatically when a sudden
// heading snap happens while an enemy shot is incoming (steering the cursor that far
// takes too long in time).
function triggerDodge(state, dx, dy) {
  if (state.dodgeCooldown > 0 || state.dodgeTimer > 0) return false;
  const len = Math.sqrt(dx * dx + dy * dy);
  if (len < 0.01) return false;
  state.dodgeTimer = DODGE_DURATION;
  state.dodgeCooldown = DODGE_COOLDOWN;
  state.dodgeInv = DODGE_IFRAMES;
  state.dodgeDx = dx / len;
  state.dodgeDy = dy / len;
  state.dodgeMsgShown = false;
  const p = state.player;
  spawnDust(p.x + p.w / 2, p.y + p.h);
  spawnDust(p.x + p.w / 2 - state.dodgeDx * 16, p.y + p.h - 8);
  return true;
}

// True when an enemy projectile is close and heading roughly at the player.
function incomingThreat(state) {
  const p = state.player;
  const pcx = p.x + p.w / 2, pcy = p.y + p.h / 2;
  for (const proj of state.enemyProjectiles) {
    const dx = pcx - (proj.x + proj.w / 2);
    const dy = pcy - (proj.y + proj.h / 2);
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist > THREAT_DIST || dist < 1) continue;
    const speed = Math.sqrt(proj.vx * proj.vx + proj.vy * proj.vy);
    if (speed < 0.01) continue;
    if ((proj.vx * dx + proj.vy * dy) / (speed * dist) < 0.6) continue; // not aimed at us
    if ((dist / speed) * (1000 / 60) < THREAT_TIME_MS) return true;
  }
  return false;
}

// Safest dodge direction against the nearest incoming shot: perpendicular to its
// travel, on the side away from where the shot came from.
function dodgeDirAgainstThreat(state) {
  const p = state.player;
  const pcx = p.x + p.w / 2, pcy = p.y + p.h / 2;
  let best = null, bestDist = Infinity;
  for (const proj of state.enemyProjectiles) {
    const dx = pcx - (proj.x + proj.w / 2);
    const dy = pcy - (proj.y + proj.h / 2);
    const dist = dx * dx + dy * dy;
    if (dist < bestDist) { bestDist = dist; best = proj; }
  }
  if (!best) return null;
  const speed = Math.sqrt(best.vx * best.vx + best.vy * best.vy);
  if (speed < 0.01) return null;
  const px = -best.vy / speed, py = best.vx / speed; // perpendicular to travel
  const fromX = (best.x + best.w / 2) - pcx;
  const fromY = (best.y + best.h / 2) - pcy;
  if (px * fromX + py * fromY > 0) return { x: px, y: py };
  return { x: -px, y: -py };
}

function updatePlayer(state, dt) {
  const p = state.player;
  const lvl = LEVELS[currentChar];

  if (p.dying) {
    p.dieTimer += dt;
    if (p.dieTimer > 1000) {
      const boss = state.boss;
      if (boss && boss.spawned && !boss.defeated) {
        // Boss arena: respawn on the LEFT side of the visible area (not the stage
        // start) and send the boss back to the RIGHT side by normal movement.
        p.x = state.camera.x + 60;
        p.y = p.startY || (groundY() - p.h);
        boss.entering = false;
        boss.wpIndex = 3; // bottom-right corner: the boss walks there
        boss.pauseUntil = 0;
      } else {
        // Reset to start
        p.x = 80;
        p.y = p.startY || (groundY() - p.h);
      }
      p.dying = false;
      state.rightIdle = 0;
      p.dieTimer = 0;
      p.blinking = false;
      p.blinkTimer = 0;
      p.invincible = true;
      p.invTimer = 3000;
      state.noEnemyFireTimer = 3000;
      // A dodge interrupted by death must not fire after respawn (auto-run bug)
      resetCharacterControl(state);
    }
    return;
  }

  // Active dodge: dash along the stored direction, ignoring normal input for its duration
  if (state.dodgeTimer > 0) {
    state.dodgeTimer -= dt;
    state.dodgeInv -= dt;
    if (state.dodgeCooldown > 0) state.dodgeCooldown -= dt;
    if (state.dodgeTimer < 0) state.dodgeTimer = 0;
    const step = DODGE_SPEED * dt;
    const dnx = p.x + state.dodgeDx * step;
    const dny = p.y + state.dodgeDy * step;
    const odx = p.x, ody = p.y;
    let dblockedX = false, dblockedY = false;
    for (const e of state.enemies) {
      if (!e.alive || e.dying) continue;
      const er = { x: e.x, y: e.y, w: e.w, h: e.h };
      if (aabbCheck({ x: dnx, y: ody, w: p.w, h: p.h }, er)) dblockedX = true;
      if (aabbCheck({ x: odx, y: dny, w: p.w, h: p.h }, er)) dblockedY = true;
    }
    const dTop = groundY() - p.h;
    const dBottom = H - 12 - p.h;
    if (!dblockedX) p.x = Math.max(0, Math.min(dnx, lvl.width - p.w));
    if (!dblockedY) p.y = Math.max(dTop, Math.min(dny, dBottom));
    const dbs = state.boss;
    if (dbs && dbs.spawned && dbs.active && !dbs.dying && !dbs.defeated) {
      const dpx = bossPinX(lvl);
      p.x = Math.max(dpx + 10, Math.min(p.x, dpx + W - p.w - 10));
    }
    p.moving = true;
    p.running = true;
    p.walkPhase += step * 0.16;
    if (Math.random() < 0.35) spawnDust(p.x + p.w / 2, p.y + p.h);
    return;
  }

  if (state.dodgeInv > 0) state.dodgeInv -= dt;
  if (state.dodgeCooldown > 0) state.dodgeCooldown -= dt;

  if (p.invincible) {
    p.invTimer -= dt;
    if (p.invTimer <= 0) { p.invincible = false; }
  }

  if (p.blinking) {
    p.blinkTimer += dt;
    if (p.blinkTimer > 500) { p.blinking = false; p.blinkTimer = 0; }
  }

  const running = !!(keys['ShiftLeft'] || keys['ShiftRight']);
  // Movement speed scales with difficulty: expert walks at the old run pace,
  // and Shift-running is faster still (see runSpeed in DIFFICULTY_CONFIG).
  const diffCfg = DIFFICULTY_CONFIG[difficulty] || DIFFICULTY_CONFIG.beginner;
  const speed = running ? diffCfg.runSpeed : diffCfg.walkSpeed;
  let mx = 0, my = 0;
  if (keys['ArrowLeft'] || keys['KeyA'] || touchState.left) mx -= 1;
  if (keys['ArrowRight'] || keys['KeyD'] || touchState.right) mx += 1;
  if (keys['ArrowUp'] || keys['KeyW'] || touchState.up) my -= 1;
  if (keys['ArrowDown'] || keys['KeyS'] || touchState.down) my += 1;

  // Mouse control: holding the LEFT button walks toward the cursor (world point),
  // with a small deadzone so the character settles instead of jittering on top of it.
  let mdx = 0, mdy = 0;
  if (mouse.left && !isMobile) {
    const tdx = (mouse.x + state.camera.x) - (p.x + p.w / 2);
    const tdy = (mouse.y + state.camera.y) - (p.y + p.h / 2);
    const td = Math.sqrt(tdx * tdx + tdy * tdy);
    if (td > 14) { mdx = tdx / td; mdy = tdy / td; }
  }
  // Keyboard wins when both are used; otherwise the mouse steers with a unit vector
  const dirX = (mx !== 0 || my !== 0) ? mx : mdx;
  const dirY = (mx !== 0 || my !== 0) ? my : mdy;

  // Panic dodge: while an enemy shot is incoming, a sudden ~100+ degree heading snap
  // within a short window means the player is trying to juke — but steering the cursor
  // that far takes too long. Auto-dodge perpendicular to the shot instead.
  // (state.clock is advanced once per frame in gameLoop, so it also ticks
  // while the player is dying/dodging -- the panic window needs that.)
  if (state.dirWatchT === 0 || state.clock - state.dirWatchT > PANIC_WINDOW_MS) {
    state.dirWatchX = dirX; state.dirWatchY = dirY; state.dirWatchT = state.clock;
  } else if (state.dodgeCooldown <= 0 && incomingThreat(state)) {
    const wx = state.dirWatchX, wy = state.dirWatchY;
    const wl = Math.sqrt(wx * wx + wy * wy);
    const cl = Math.sqrt(dirX * dirX + dirY * dirY);
    if (wl > 0.01 && cl > 0.01) {
      const dot = (wx * dirX + wy * dirY) / (wl * cl);
      if (dot < Math.cos(PANIC_MIN_ANGLE)) {
        const dd = dodgeDirAgainstThreat(state);
        if (dd) triggerDodge(state, dd.x, dd.y);
      }
    }
  }

  const nx = p.x + dirX * speed;
  const ny = p.y + dirY * speed;
  const ox = p.x;
  const oy = p.y;

  // Free movement across the whole ground area (below the sky/ground line).
  // Feet range from the horizon (far edge) down to near the bottom of the screen.
  const bandTop = groundY() - p.h;
  const bandBottom = H - 12 - p.h;

  // Axis-separated enemy blocking so the player slides around enemies instead of sticking
  let blockedX = false, blockedY = false;
  for (const e of state.enemies) {
    if (!e.alive || e.dying) continue;
    const er = { x: e.x, y: e.y, w: e.w, h: e.h };
    if (aabbCheck({ x: nx, y: oy, w: p.w, h: p.h }, er)) blockedX = true;
    if (aabbCheck({ x: ox, y: ny, w: p.w, h: p.h }, er)) blockedY = true;
  }
  if (!blockedX) p.x = Math.max(0, Math.min(nx, lvl.width - p.w));
  if (!blockedY) p.y = Math.max(bandTop, Math.min(ny, bandBottom));

  // Boss arena: keep the player inside the pinned view (no walking off-screen)
  const bs = state.boss;
  if (bs && bs.spawned && bs.active && !bs.dying && !bs.defeated) {
    const px = bossPinX(lvl);
    p.x = Math.max(px + 10, Math.min(p.x, px + W - p.w - 10));
  }

  // Walk animation tracking (driven by total movement on the ground plane)
  const movedDist = Math.abs(p.x - ox) + Math.abs(p.y - oy);
  p.moving = movedDist > 0.01;
  // Arcade nudge: track time since the player last moved RIGHT
  if (p.x > ox + 0.01) state.rightIdle = 0;
  else state.rightIdle += dt;
  p.running = running && p.moving;
  // Aim follows the pressed direction even when blocked, so shots always match input
  if (mx !== 0 || my !== 0) { p.aimX = mx; p.aimY = my; }
  else if (mdx !== 0 || mdy !== 0) { p.aimX = mdx; p.aimY = mdy; }
  if (p.moving) {
    if (mx !== 0) p.facing = mx > 0 ? 1 : -1;
    else if (mdx !== 0) p.facing = mdx > 0 ? 1 : -1;
    p.walkPhase += movedDist * (running ? 0.11 : 0.09);
    if (Math.random() < 0.15) spawnDust(p.x + p.w / 2, p.y + p.h);
  } else {
    p.walkPhase *= 0.8;
  }

  // Target collision (mission complete). The target art stands on the horizon, but the
  // player walks across the whole ground band, so extend the target's reach down through
  // the band so the mission completes anywhere along the target's column.
  if (!state.missionDone) {
    const t = state.target;
    const reach = { x: t.x, y: t.y, w: t.w, h: (H + 60) - t.y };
    const bossLocked = state.boss && state.boss.spawned && !state.boss.defeated;
    if (!bossLocked && aabbCheck({ x: p.x, y: p.y, w: p.w, h: p.h }, reach)) {
      completeMission(currentChar, state);
    }
  }
}

// --- Enemy Update ---
function updateEnemies(state, charIdx, dt, time) {
  const p = state.player;
  const diff = DIFFICULTY_CONFIG[difficulty];

  // Rolling window of enemy shots ACTUALLY fired in the last FIRE_WINDOW_MS.
  // (The old heuristic counted every enemy with shootTimer < 200 as "currently
  // firing" -- an enemy about to fire always had shootTimer < 200, so on
  // beginner/intermediate (max 1 simultaneous shot) it counted itself and
  // blocked its own shot forever.)
  if (!state.shotTimes) state.shotTimes = [];
  const nowMs = state.clock;
  while (state.shotTimes.length && nowMs - state.shotTimes[0] > FIRE_WINDOW_MS) state.shotTimes.shift();
  let firingCount = state.shotTimes.length;

  const bossFight = !!(state.boss && state.boss.spawned);

  for (const e of state.enemies) {
    // Boss fight started: regular enemies march off to the right and stay gone
    if (e.alive && e.leaving) {
      if (e.x + e.w < state.camera.x - 60 || e.x > state.camera.x + W + 60) {
        // Already outside the arena view: gone immediately
        e.alive = false;
        e.respawnTimer = Infinity;
      } else {
        e.x += 3.4;
        e.walkPhase += 0.45;
        if (e.x > state.camera.x + W + 80) {
          e.alive = false;
          e.respawnTimer = Infinity;
        }
      }
      continue;
    }
    if (!e.alive) {
      e.respawnTimer -= dt;
      if (e.respawnTimer <= 0 && !bossFight) {
        respawnEnemy(state, charIdx, e);
      }
      continue;
    }
    if (e.dying) {
      e.dieTimer += dt;
      if (e.dieTimer > 300) {
        e.alive = false;
        e.dying = false;
        e.respawnTimer = 3000;
      }
      continue;
    }

    e.frame += dt;
    const eox = e.x, eoy = e.y;

    const eBandTop = groundY() - e.h;
    const eBandBottom = H - 12 - e.h;

    // Movement AI (free 2D movement across the ground band)
    if (e.scared > 0) {
      // Fleeing from Györgyi's car (2D, away from the car)
      e.scared -= dt;
      const gx = state.gyorgyi.x + 40, gcy = groundY();
      let fdx = (e.x + e.w / 2) - gx;
      let fdy = (e.y + e.h / 2) - gcy;
      const fd = Math.sqrt(fdx * fdx + fdy * fdy) || 1;
      e.x += (fdx / fd) * 3.4;
      e.y += (fdy / fd) * 3.4;
      if (Math.random() < 0.2) spawnDust(e.x + e.w / 2, e.y + e.h);
    } else if (e.toHouse) {
      // Ants converging on the house (target column), mid-band
      const t = state.target;
      const tx = t.x + t.w / 2;
      const tcy = groundY() + (eBandBottom - groundY()) * 0.5;
      const dx = tx - (e.x + e.w / 2);
      const dy = tcy - (e.y + e.h / 2);
      if (Math.abs(dx) > 30) e.x += Math.sign(dx) * 1.5;
      if (Math.abs(dy) > 20) e.y += Math.sign(dy) * 1.2;
    } else if (e.blockAI) {
      // Chase the player in 2D
      const dx = (p.x + p.w / 2) - (e.x + e.w / 2);
      const dy = (p.y + p.h / 2) - (e.y + e.h / 2);
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist > 60 && dist < 500) {
        e.x += (dx / dist) * 1.2;
        e.y += (dy / dist) * 1.2;
      }
    } else {
      // Patrol: drift in x and y, bouncing off the band and viewport edges
      e.x += e.vx;
      if (e.x < state.camera.x - 100 || e.x > state.camera.x + W + 100) e.vx *= -1;
      e.y += e.vy;
      if (e.y < eBandTop || e.y > eBandBottom) e.vy *= -1;
    }

    // Face the direction of horizontal travel (ground enemies orient their
    // head/face this way — e.g. the sideways ant)
    const edx = e.x - eox;
    if (Math.abs(edx) > 0.01) e.facing = edx > 0 ? 1 : -1;

    // Keep in bounds
    const lvl = LEVELS[charIdx];
    e.x = Math.max(0, Math.min(e.x, lvl.width - e.w));
    e.y = Math.max(eBandTop, Math.min(e.y, eBandBottom));

    // Walk animation tracking (2D movement)
    const emoved = Math.abs(e.x - eox) + Math.abs(e.y - eoy);
    if (emoved > 0.01) e.walkPhase += emoved * 0.12;
    else e.walkPhase *= 0.85;

    // Shooting (scared enemies cannot fire)
    if (e.scared <= 0 && state.noEnemyFireTimer <= 0) {
      e.shootTimer -= dt;
      if (e.shootTimer <= 0) {
        // Check if we can fire (max firing limit)
        if (firingCount < diff.maxFiring) {
          const dx = p.x + p.w / 2 - (e.x + e.w / 2);
          const dy = p.y + p.h / 2 - (e.y + e.h / 2);
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist < 600) {
            // Add some randomness to make it dodgeable
            const spread = (Math.random() - 0.5) * 0.2;
            const angle = Math.atan2(dy, dx) + spread;
            state.enemyProjectiles.push({
              x: e.x + e.w / 2,
              y: e.y + e.h / 2,
              vx: Math.cos(angle) * diff.projSpeed,
              vy: Math.sin(angle) * diff.projSpeed,
              w: 10, h: 10
            });
            firingCount++;
            state.shotTimes.push(nowMs);
          }
        }
        e.shootTimer = diff.enemyFireRate + Math.random() * 1000;
      }
    }

    // Respawn if far behind player (never during the boss fight)
    if (e.x < state.camera.x - W * 0.5 && !bossFight) {
      respawnEnemy(state, charIdx, e);
    }
  }

  // Player collision with enemies — push apart along the least-penetrating axis
  for (const e of state.enemies) {
    if (!e.alive || e.dying || e.leaving) continue;
    if (aabbCheck({ x: p.x, y: p.y, w: p.w, h: p.h }, { x: e.x, y: e.y, w: e.w, h: e.h })) {
      const pcx = p.x + p.w / 2, pcy = p.y + p.h / 2;
      const ecx = e.x + e.w / 2, ecy = e.y + e.h / 2;
      const overlapX = (p.w / 2 + e.w / 2) - Math.abs(pcx - ecx);
      const overlapY = (p.h / 2 + e.h / 2) - Math.abs(pcy - ecy);
      if (overlapX < overlapY) {
        const dir = pcx >= ecx ? 1 : -1;
        p.x = Math.max(0, Math.min(p.x + dir * Math.max(2, overlapX), LEVELS[charIdx].width - p.w));
      } else {
        const dir = pcy >= ecy ? 1 : -1;
        p.y = Math.max(groundY() - p.h, Math.min(p.y + dir * Math.max(2, overlapY), H - 12 - p.h));
      }
    }
  }

  if (state.noEnemyFireTimer > 0) state.noEnemyFireTimer -= dt;

  // Györgyi rescue logic (Attis, charIdx 2)
  updateGyorgyi(state, charIdx, dt);
}

// --- Györgyi Rescue (Attis) ---
function updateGyorgyi(state, charIdx, dt) {
  if (charIdx !== 2) return;
  const g = state.gyorgyi;
  const p = state.player;

  if (g.active) {
    g.timer -= dt;
    // Drive alongside, slightly behind Attis
    const targetX = p.x - 200;
    const dx = targetX - g.x;
    const step = Math.max(-10, Math.min(10, dx * 0.07));
    g.x += step;
    g.wheel += Math.max(0.4, Math.abs(step)) * 0.12;
    g.y = groundY() - 52;
    // Scare nearby bikini women so they flee
    for (const e of state.enemies) {
      if (!e.alive || e.dying || e.type !== 'bikini') continue;
      if (Math.abs((e.x + e.w / 2) - (g.x + 45)) < 340) e.scared = 2600;
    }
    if (Math.random() < 0.35) spawnDust(g.x + 8, groundY());
    if (g.timer <= 0) {
      g.active = false;
      g.cooldown = 6000;
      g.sinceLast = 0;
    }
  } else {
    if (g.cooldown > 0) g.cooldown -= dt;
    g.sinceLast += dt;
    let nearCount = 0, nearestDist = Infinity;
    for (const e of state.enemies) {
      if (!e.alive || e.dying || e.type !== 'bikini' || e.scared > 0) continue;
      const d = Math.abs((e.x + e.w / 2) - (p.x + p.w / 2));
      if (d < nearestDist) nearestDist = d;
      if (d < 320) nearCount++;
    }
    const triggered = g.cooldown <= 0 && (nearCount >= 2 || nearestDist < 120 || (g.sinceLast > 13000 && nearestDist < 800));
    if (triggered) {
      g.active = true;
      g.timer = 6000;
      g.x = Math.max(-100, p.x - 750);
      g.y = groundY() - 52;
      g.wheel = 0;
    }
  }
}

// --- Projectile Update ---
function updateProjectiles(state, dt) {
  const p = state.player;
  const diff = DIFFICULTY_CONFIG[difficulty];

  // Player projectiles — consistent 8-way aiming.
  // A shot ALWAYS fires (even with zero enemies) and flies in the direction the
  // player faces/moves: left, right, up, down or any diagonal. If a live enemy
  // sits in that aimed direction, the shot auto-targets the nearest one (spec).
  if (keys['Space'] || touchState.fire || mouse.right) {
    if (!state._lastFire || Date.now() - state._lastFire > 350) {
      let ax = p.aimX || 0;
      let ay = p.aimY || 0;
      if (ax === 0 && ay === 0) { ax = p.facing || 1; ay = 0; }
      // RIGHT mouse button fires straight at the cursor's world position
      if (mouse.right && !isMobile) {
        const cx2 = (mouse.x + state.camera.x) - (p.x + p.w / 2);
        const cy2 = (mouse.y + state.camera.y) - (p.y + p.h / 2);
        if (cx2 * cx2 + cy2 * cy2 > 4) { ax = cx2; ay = cy2; }
      }
      const alen = Math.sqrt(ax * ax + ay * ay) || 1;
      ax /= alen; ay /= alen;
      const aimed = findEnemyInAim(state, ax, ay);
      let dx, dy;
      if (aimed) {
        dx = (aimed.x + aimed.w/2) - (p.x + p.w/2);
        dy = (aimed.y + aimed.h/2) - (p.y + p.h/2);
      } else {
        dx = ax; dy = ay;
      }
      const dist = Math.sqrt(dx * dx + dy * dy) || 1;
      const speed = 8;
      const c = CHARACTERS[currentChar];
      state.projectiles.push({
        x: p.x + p.w/2,
        y: p.y + p.h/2,
        vx: (dx / dist) * speed,
        vy: (dy / dist) * speed,
        w: 12, h: 12,
        type: c.weapon,
        bits: c.weapon === 'binary' ? (Math.random() > 0.5 ? '10' : '01') : null
      });
      state._lastFire = Date.now();
    }
  }

  // Update player projectiles
  for (let i = state.projectiles.length - 1; i >= 0; i--) {
    const proj = state.projectiles[i];
    proj.x += proj.vx;
    proj.y += proj.vy;

    // Check hit boss (multi-hit energy bar)
    let hit = false;
    const boss = state.boss;
    // The boss is invulnerable while marching in: shots pass straight through it
    if (boss && boss.spawned && boss.active && !boss.dying && !boss.entering &&
        aabbCheck(proj, { x: boss.x, y: boss.y, w: boss.w, h: boss.h })) {
      boss.hp--;
      hit = true;
      spawnBurst(proj.x, proj.y, '#ffd700', 6);
      if (boss.hp <= 0) {
        boss.dying = true;
        boss.dieTimer = 0;
        scores[currentChar]++;
        updateScoreDisplay();
      }
    }

    // Check hit enemy
    if (!hit) for (const e of state.enemies) {
      if (!e.alive || e.dying) continue;
      if (aabbCheck(proj, { x: e.x, y: e.y, w: e.w, h: e.h })) {
        e.dying = true;
        e.dieTimer = 0;
        scores[currentChar]++;
        updateScoreDisplay();
        spawnBurst(e.x + e.w / 2, e.y + e.h / 2, '#ffd700', 10);
        hit = true;
        break;
      }
    }

    // Remove if off screen
    if (hit || proj.x < state.camera.x - 50 || proj.x > state.camera.x + W + 50 || proj.y < state.camera.y - 60 || proj.y > state.camera.y + H + 60) {
      state.projectiles.splice(i, 1);
    }
  }

  // Update enemy projectiles
  for (let i = state.enemyProjectiles.length - 1; i >= 0; i--) {
    const proj = state.enemyProjectiles[i];
    proj.x += proj.vx;
    proj.y += proj.vy;

    // Check hit player — dodge i-frames protect, and the hitbox is slightly forgiving
    if (!p.dying && !p.invincible && state.dodgeInv <= 0 &&
        aabbCheck(proj, { x: p.x + 6, y: p.y + 6, w: p.w - 12, h: p.h - 12 })) {
      p.dying = true;
      p.dieTimer = 0;
      p.blinking = true;
      p.blinkTimer = 0;
      spawnBurst(p.x + p.w / 2, p.y + p.h / 2, '#e94560', 14);
      state.enemyProjectiles.splice(i, 1);
      continue;
    }

    // Dodge celebration: a shot that whizzed past while dodge i-frames were active.
    // The panic dash carries the player ~132px sideways (DODGE_SPEED * DODGE_DURATION),
    // so the old tight 46px radius could never be reached -- shots always whiff wider.
    // New rule: the shot must still be aimed at the player and pass through the dodge
    // corridor (a little wider than the dash distance).
    if (!p.dying && !p.invincible && state.dodgeInv > 0 && !state.dodgeMsgShown) {
      const pcx = p.x + p.w / 2, pcy = p.y + p.h / 2;
      const ddx = pcx - (proj.x + proj.w / 2), ddy = pcy - (proj.y + proj.h / 2);
      const dist = Math.sqrt(ddx * ddx + ddy * ddy);
      const psp = Math.sqrt(proj.vx * proj.vx + proj.vy * proj.vy);
      const aimed = psp > 0.01 && dist > 0.01 &&
                    (proj.vx * ddx + proj.vy * ddy) / (psp * dist) > 0.5;
      if (aimed && dist < 160) {
        state.dodgeMsgShown = true;
        spawnFloatText(proj.x + proj.w / 2, proj.y - 16, 'DODGED!', 1500, '#ffd700');
      }
    }

    // Remove if off viewport
    if (proj.x < state.camera.x - 100 || proj.x > state.camera.x + W + 100 || proj.y < -100 || proj.y > H + 100) {
      state.enemyProjectiles.splice(i, 1);
    }
  }
}

// Picks the enemy the player is actually facing / moving toward. Enemies inside a
// ~53 degree cone around the aim qualify; the best-aligned one wins outright, so a
// faced enemy beats a closer one that sits off to the side.
function findEnemyInAim(state, ax, ay) {
  const p = state.player;
  const px = p.x + p.w / 2, py = p.y + p.h / 2;
  let best = null;
  let bestScore = -Infinity;
  for (const e of state.enemies) {
    if (!e.alive || e.dying) continue;
    const dx = (e.x + e.w / 2) - px;
    const dy = (e.y + e.h / 2) - py;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist < 1) continue;
    const cos = (dx * ax + dy * ay) / dist;
    if (cos < 0.6) continue; // outside the aim cone
    const score = cos * 1000 - dist * 0.05; // alignment dominates, distance only tie-breaks
    if (score > bestScore) { bestScore = score; best = e; }
  }
  return best;
}

function findNearestEnemy(state) {
  const p = state.player;
  let nearest = null;
  let minDist = Infinity;
  for (const e of state.enemies) {
    if (!e.alive || e.dying) continue;
    const dx = (e.x + e.w/2) - (p.x + p.w/2);
    const dy = (e.y + e.h/2) - (p.y + p.h/2);
    const dist = dx * dx + dy * dy;
    if (dist < minDist) { minDist = dist; nearest = e; }
  }
  return nearest;
}

// --- Mission Completion ---
function completeMission(charIdx, state) {
  state.missionDone = true;
  completed[charIdx] = true;

  // Show notification
  const notif = document.getElementById('mission-notification');
  notif.textContent = `${CHARACTERS[charIdx].name}'s Mission Completed!`;
  notif.classList.remove('hidden');
  setTimeout(() => notif.classList.add('hidden'), 2500);

  // Update character bar
  updateCharacterBar();

  // Check if all completed
  if (completed.every(c => c)) {
    setTimeout(() => startEndGame(), 3000);
  } else {
    // Switch to next available character
    setTimeout(() => {
      for (let i = 0; i < 6; i++) {
        if (!completed[i]) { switchCharacter(i); break; }
      }
    }, 2500);
  }
}

// --- Character Bar ---
function updateCharacterBar() {
  const bar = document.getElementById('character-bar');
  bar.innerHTML = '';
  CHARACTERS.forEach((c, i) => {
    const tab = document.createElement('div');
    tab.className = 'char-tab' + (i === currentChar ? ' active' : '') + (completed[i] ? ' completed' : '');
    tab.innerHTML = `<span class="tab-icon">${c.icon}</span><span>${c.name}</span>${completed[i] ? '<span class="tab-status">Mission Completed</span>' : ''}`;
    if (!completed[i]) {
      tab.addEventListener('click', () => switchCharacter(i));
    }
    bar.appendChild(tab);
  });
}

// --- Control state reset ---
// Stage init, character switches and scene changes must never inherit stale
// run/dodge/button state: a dodge timer left over from a previous stage (or a
// character switched away mid-dodge) makes the character auto-run when control
// returns, and stale keys/mouse buttons carry movement across stages.
function resetCharacterControl(st) {
  if (!st) return;
  const p = st.player;
  p.running = false;
  p.moving = false;
  p.walkPhase = 0;
  st.dodgeTimer = 0;
  st.dodgeCooldown = 0;
  st.dodgeInv = 0;
  st.dodgeDx = 0;
  st.dodgeDy = 0;
  st.dodgeMsgShown = false;
  st.dirWatchX = 0;
  st.dirWatchY = 0;
  st.dirWatchT = 0;
}

function resetControlState() {
  for (const st of charGameStates) resetCharacterControl(st);
  for (const k in keys) keys[k] = false;
  touchState.left = false; touchState.right = false;
  touchState.up = false; touchState.down = false;
  touchState.fire = false;
  mouse.left = false;
  mouse.right = false;
  mouse.lastMoveClock = globalClock; // pointer idle timer starts fresh
  if (canvas) canvas.style.cursor = 'default'; // never inherit a hidden cursor
}

function switchCharacter(idx) {
  if (completed[idx]) return;
  currentChar = idx;
  resetControlState(); // fresh stage: no inherited run/dodge/keys/mouse state
  particles = [];
  updateCharacterBar();
  updateScoreDisplay();
  startHints();
}

function updateScoreDisplay() {
  document.getElementById('score-value').textContent = scores[currentChar];
}

// --- Hint bar (rotating tips at the bottom of the screen) ---
const CONTROL_HINT = 'Move: arrows/WASD or hold LEFT mouse button to walk to the cursor. SHIFT = run! Snap the mouse while a shot flies in to DODGE! Fire: SPACE or RIGHT mouse button. Mobile: on-screen buttons. At the end of every stage a BIG boss waits — wear down its energy bar!';
const CHAR_HINTS = [
  [
    'Adriano is hungry for a csiga — but the Szeged shoppers stand in the way.',
    'Shoppers block every aisle. Adriano answers with freshly thrown snails.',
    'The supermarket csiga is the real prize. Waddle over and grab it.',
    'Nobody honks at a man hunting snails. Szeged traffic is strangely polite.'
  ],
  [
    'Pali wants to defend his wooden house — the ants signed the deed already.',
    'Ants are marching on the house. Pali answers with anti-pesticide spray.',
    'Some ants want inside, some want Pali crushed. Spray first, apologize never.',
    'The forest is too quiet. Pali wonders what the ants are plotting.'
  ],
  [
    'Attis only wants to reach his flat — bikini distractions are the real boss.',
    'Whenever women get too close, Györgyi arrives in her car to drive them away.',
    'Attis hurls clothing items at distractions. Fashion over feelings.',
    'Györgyi is on standby. She does not like anyone flirting with Attis.'
  ],
  [
    'Gyurka just wants to reach his office — the workers keep asking for advice.',
    'Every worker needs five minutes of Gyurka wisdom. The wrenches say no.',
    'Factory floor is busy: wrenches flying, advice declined.',
    'The office is close, but the assembly line is chatty today.'
  ],
  [
    "Miki's garage hides expensive cars — and the sky throws Toblerones at him.",
    'Flying whiskey bottles! Miki pays them back with banknotes.',
    'Swiss neutrality does not protect Miki from airborne chocolate.',
    'The luxury cars are waiting. Miki sprints through alpine airspace.'
  ],
  [
    'Sanyi must reach the mainframe before the coffee runs out.',
    'Colleagues ask "do you have a minute?" — Sanyi answers with binary code.',
    "Sanyi's weapon of choice against the robots: 010101.",
    'The mainframe awaits. No one has seen Sanyi push a deploy button late.'
  ]
];
// Boss-fight hints replace the character hints while a boss is on screen
const BOSS_HINTS = [
  'A BIG boss steps in! It is invulnerable while marching — wait for it to plant its feet.',
  'Watch the energy bar above the boss: green, then yellow, then red — that is your progress.',
  'The boss fires faster volleys than any minion. Keep moving, SHIFT to run, snap the mouse to DODGE!',
  'It patrols corner to corner. Sidestep its volleys — never stand in the open.',
  'Empty the energy bar and the goal unlocks. Then walk right in and finish the mission!'
];

let hintIdx = 0;
let hintTimer = null;

function bossFightActive() {
  const st = charGameStates[currentChar];
  const b = st && st.boss;
  return !!(b && b.spawned && !b.defeated);
}

function hintPoolSize() {
  return bossFightActive() ? BOSS_HINTS.length : 1 + (CHAR_HINTS[currentChar] || []).length;
}

function hintText() {
  if (bossFightActive()) return BOSS_HINTS[hintIdx % BOSS_HINTS.length];
  if (hintIdx === 0) return CONTROL_HINT;
  const list = CHAR_HINTS[currentChar] || [];
  return list[(hintIdx - 1) % list.length] || '';
}

function scheduleHint() {
  const el = document.getElementById('hint-bar');
  if (!el) return;
  el.textContent = hintText();
  el.classList.add('visible');
  clearTimeout(hintTimer);
  hintTimer = setTimeout(function () {
    el.classList.remove('visible');
    hintTimer = setTimeout(function () {
      hintIdx = (hintIdx + 1) % hintPoolSize();
      scheduleHint();
    }, 1600);
  }, 3500);
}

function startHints() {
  hintIdx = 0;
  scheduleHint();
}

function stopHints() {
  clearTimeout(hintTimer);
  hintTimer = null;
  const el = document.getElementById('hint-bar');
  if (el) el.classList.remove('visible');
}

// --- Input ---
let cheatBuffer = '';
function setupInput() {
  document.addEventListener('keydown', e => {
    const fresh = !keys[e.code];
    keys[e.code] = true;
    if (fresh) {
      const dirMap = { ArrowLeft:'left', KeyA:'left', ArrowRight:'right', KeyD:'right', ArrowUp:'up', KeyW:'up', ArrowDown:'down', KeyS:'down' };
      const dir = dirMap[e.code];
      if (dir || e.code === 'Space' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        // Keyboard control just used: hide the mouse indicators immediately.
        // They come back on the next mousemove.
        mouse.lastMoveClock = -1e9;
      }
    }
    // Runtime theme switch: 1 = cartoon, 2 = rectangles, 3 = vector
    if (e.key === '1') switchThemeSkin('cartoon');
    else if (e.key === '2') switchThemeSkin('rectangles');
    else if (e.key === '3') switchThemeSkin('vector');
    // Secret cheat: typing "end" on the intro screen jumps to the end sequence
    if (gameState === 'intro' && e.key && e.key.length === 1) {
      cheatBuffer = (cheatBuffer + e.key.toLowerCase()).slice(-3);
      if (cheatBuffer === 'end') { cheatBuffer = ''; startEndGame(); }
    }
    e.preventDefault();
  });
  document.addEventListener('keyup', e => { keys[e.code] = false; });

  // Touch controls
  const touchBtns = ['btn-left','btn-right','btn-up','btn-down','btn-fire'];
  const touchMap = { 'btn-left':'left', 'btn-right':'right', 'btn-up':'up', 'btn-down':'down', 'btn-fire':'fire' };

  touchBtns.forEach(id => {
    const btn = document.getElementById(id);
    if (!btn) return;
    const key = touchMap[id];
    btn.addEventListener('touchstart', e => { e.preventDefault(); touchState[key] = true; });
    btn.addEventListener('touchend', e => { e.preventDefault(); touchState[key] = false; });
    btn.addEventListener('mousedown', e => { touchState[key] = true; });
    btn.addEventListener('mouseup', e => { touchState[key] = false; });
  });
}

function showTouchControls() {
  isMobile = /Android|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) || window.innerWidth < 768;
  const tc = document.getElementById('touch-controls');
  if (isMobile) tc.classList.remove('hidden');
  else tc.classList.add('hidden');
}

// --- Game Loop ---
function gameLoop(time) {
  const dt = Math.min(time - lastTime, 50);
  lastTime = time;
  globalClock += dt;

  if (gameState === 'gameplay') {
    const state = charGameStates[currentChar];
    state.clock += dt;
    updatePlayer(state, dt);
    updateEnemies(state, currentChar, dt, time);
    updateProjectiles(state, dt);
    updateBoss(state, currentChar, dt, time);
    updateCamera(state);
    spawnAmbient(state);
    updateParticles(dt);
    render(time);
    drawSkinToast();
  } else if (gameState === 'endgame') {
    renderEndgame(time);
    drawSkinToast();
  } else if (difficultyPreviewOn) {
    drawDifficultyPreviews(time);
    drawSkinToast();
  }

  animFrame = requestAnimationFrame(gameLoop);
}

// --- Mouse indicator visibility ---
// The move-arrow / fire-crosshair indicators are for desktop MOUSE users only:
// hidden on mobile, outside gameplay, while keyboard control keys are held or
// were just pressed, and after POINTER_IDLE_MS without mouse movement.
// Any mousemove brings them back immediately.
function anyControlKeyHeld() {
  const k = keys;
  return !!(k['ArrowLeft'] || k['KeyA'] || k['ArrowRight'] || k['KeyD'] ||
            k['ArrowUp'] || k['KeyW'] || k['ArrowDown'] || k['KeyS'] ||
            k['Space'] || k['ShiftLeft'] || k['ShiftRight']);
}

function pointerShouldShow() {
  if (isMobile || gameState !== 'gameplay' || !mouse.over) return false;
  if (anyControlKeyHeld()) return false;
  if (mouse.left || mouse.right) return true; // actively using the mouse
  return globalClock - mouse.lastMoveClock < POINTER_IDLE_MS;
}

// --- Boss body and overlay (split out of render for depth sorting) ---
// The boss body is depth-sorted with the rest of the scene; its energy bar,
// speech bubble and label are drawn separately on top so they stay readable.
function drawBossBody(cam, time) {
  const state = charGameStates[currentChar];
  const boss = state.boss;
  if (!boss || !boss.spawned || boss.defeated) return;
  if (!(boss.active || boss.dying)) return;
  const bsx = boss.x - cam.x;
  const bsy = boss.y - cam.y;
  if (bsx + boss.w > -60 && bsx < W + 60) {
    const skin = getCharacterSkin();
    ctx.save();
    if (boss.dying) {
      const d = skin.animateDeath({ kind: 'boss', timer: boss.dieTimer, maxTime: BOSS_DEATH_MS });
      ctx.globalAlpha = d.alpha;
      ctx.translate(bsx + boss.w / 2, bsy + boss.h / 2);
      ctx.rotate(d.rotate);
      ctx.scale(d.scale, d.scale);
      ctx.translate(-(bsx + boss.w / 2), -(bsy + boss.h / 2));
    }
    // While marching in, the boss is translucent: a visual cue that it cannot be hurt yet
    if (boss.entering && !boss.dying) ctx.globalAlpha = 0.55;
    // Menacing glow so the boss reads as special
    ctx.shadowColor = '#e94560';
    ctx.shadowBlur = boss.dying ? 0 : 18;
    skin.drawEnemy(ctx, {
      x: bsx, y: bsy, w: boss.w, h: boss.h,
      type: boss.type, seed: boss.seed || 0, isBoss: true,
      walkPhase: boss.walkPhase || 0, time: time
    });
    ctx.shadowBlur = 0;
    ctx.restore();
  }
}

function drawBossUI(cam, time) {
  const state = charGameStates[currentChar];
  const boss = state.boss;
  if (!boss || !boss.spawned || boss.defeated) return;
  if (!(boss.active || boss.dying) || boss.dying) return;
  const bsx = boss.x - cam.x;
  const bsy = boss.y - cam.y;
  // Cull only when the boss is fully off-screen: left of the view or right of it.
  if (bsx + boss.w < -60 || bsx >= W + 60) return;
  // Energy bar above the boss
  const bw = boss.w + 20;
  const bx = bsx + boss.w / 2 - bw / 2;
  const by = bsy - 16;
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  rr(bx - 2, by - 2, bw + 4, 12, 5);
  ctx.fill();
  const frac = Math.max(0, boss.hp / boss.maxHp);
  ctx.fillStyle = frac > 0.5 ? '#2ecc71' : (frac > 0.25 ? '#f1c40f' : '#e94560');
  if (frac > 0) {
    rr(bx, by, bw * frac, 8, 3);
    ctx.fill();
  }
  // Speech bubble shown briefly after the boss walks in
  if (boss.speechText && boss.speechUntil > state.clock) {
    ctx.globalAlpha = 1;
    ctx.font = 'bold 13px Arial';
    const tw = ctx.measureText(boss.speechText).width;
    const pw = tw + 24, ph = 26;
    const bcx = bsx + boss.w / 2;
    let pbx = bcx - pw / 2;
    pbx = Math.max(6, Math.min(W - pw - 6, pbx));
    const pby = bsy - 70;
    ctx.fillStyle = '#ffffff';
    rr(pbx, pby, pw, ph, 9);
    ctx.beginPath();
    ctx.moveTo(bcx - 7, pby + ph - 1);
    ctx.lineTo(bcx + 7, pby + ph - 1);
    ctx.lineTo(bcx, pby + ph + 9);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#1d1d24';
    ctx.textAlign = 'center';
    ctx.fillText(boss.speechText, pbx + pw / 2, pby + ph - 8);
  }
  ctx.restore();
  // "Defeat the boss!" label while the goal is locked (hidden during the speech)
  if (!(boss.speechText && boss.speechUntil > state.clock)) {
    const la = 0.6 + 0.4 * Math.sin(time * 0.006);
    ctx.globalAlpha = Math.max(0.35, la);
    ctx.fillStyle = boss.entering ? '#9aa3b2' : '#ffd700';
    ctx.font = 'bold 15px Arial';
    ctx.textAlign = 'center';
    ctx.fillText(boss.entering ? 'BOSS APPROACHING — INVULNERABLE!' : 'DEFEAT THE BOSS!',
                 bsx + boss.w / 2, bsy - 24);
    ctx.globalAlpha = 1;
  }
}

// Gyorgyi's rescue car (Attis stage) - animated, drives along the ground line.
function drawGyorgyiCar(cam) {
  const state = charGameStates[currentChar];
  const g = state.gyorgyi;
  if (!g || !g.active) return;
  const gx = g.x - cam.x;
  const gy = groundY() - cam.y;
  const bounce = Math.sin(Date.now() * 0.02) * 1.5;
  const bodyY = gy - 34 + bounce;

  ctx.save();
  // 1.5x scale anchored at the wheel line so the car stays grounded
  ctx.translate(gx + 48, gy - 8);
  ctx.scale(1.5, 1.5);
  ctx.translate(-(gx + 48), -(gy - 8));
  // Headlight beam
  ctx.fillStyle = 'rgba(255, 235, 130, 0.25)';
  ctx.beginPath();
  ctx.moveTo(gx + 96, bodyY + 12);
  ctx.lineTo(gx + 220, bodyY - 6);
  ctx.lineTo(gx + 220, bodyY + 30);
  ctx.closePath();
  ctx.fill();

  // Car body
  ctx.fillStyle = '#e94560';
  rr(gx, bodyY + 8, 96, 22, 8);
  ctx.fill();
  // Roof / cabin
  ctx.fillStyle = '#c0392b';
  rr(gx + 22, bodyY - 8, 52, 20, 7);
  ctx.fill();
  // Window
  ctx.fillStyle = '#aee9ff';
  rr(gx + 28, bodyY - 4, 40, 12, 4);
  ctx.fill();

  // Gyorgyi's head inside the cabin
  ctx.fillStyle = '#f5cba7';
  ctx.beginPath(); ctx.arc(gx + 48, bodyY - 2, 7, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#2d3436';
  ctx.beginPath(); ctx.arc(gx + 48, bodyY - 5, 7, Math.PI, 0); ctx.fill();

  // Wheels with rotating spokes
  for (const wx of [gx + 20, gx + 76]) {
    ctx.fillStyle = '#2d3436';
    ctx.beginPath(); ctx.arc(wx, gy - 8 + bounce * 0.3, 9, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#b2bec3';
    ctx.lineWidth = 1.5;
    for (let s = 0; s < 3; s++) {
      const a = g.wheel + s * Math.PI / 3;
      ctx.beginPath();
      ctx.moveTo(wx, gy - 8 + bounce * 0.3);
      ctx.lineTo(wx + Math.cos(a) * 7, gy - 8 + bounce * 0.3 + Math.sin(a) * 7);
      ctx.stroke();
    }
  }

  // Pulsing label
  const la = 0.6 + 0.4 * Math.sin(Date.now() * 0.006);
  ctx.globalAlpha = Math.max(0.4, la);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 12px Arial';
  ctx.textAlign = 'center';
  ctx.fillText('GYORGYI!', gx + 48, bodyY - 22);
  ctx.globalAlpha = 1;
  ctx.restore();
}

function render(time) {
  const state = charGameStates[currentChar];
  const cam = state.camera;

  ctx.clearRect(0, 0, W, H);

  // Mini-earthquake tremor while the boss marches in (stomping feet): sharp
  // pulses synced to its walk cycle. Purely cosmetic — applied only to the
  // scene translate below, never to the camera, collisions or HUD/UI, and
  // derived from boss state so it stops automatically when the march ends.
  let shakeX = 0, shakeY = 0;
  const boss = state.boss;
  if (boss && boss.spawned && boss.active && boss.entering && !boss.dying) {
    const step = Math.abs(Math.sin(boss.walkPhase));
    const amp = 1.5 + 4 * Math.pow(step, 8);
    shakeX = (Math.random() - 0.5) * 2 * amp;
    shakeY = (Math.random() - 0.5) * 1.3 * amp;
  }

  ctx.save();
  if (shakeX || shakeY) ctx.translate(shakeX, shakeY);
  drawBackground(currentChar, cam);
  // Depth-sorted pass: scenery, target, enemies, boss, Gyorgyi and the player
  // are painted back-to-front by the Y of their ground contact, so whatever
  // stands lower in the ground band (closer to the viewer) is drawn last and
  // covers whoever is behind it. Canvas Y grows downward, so "in front" means
  // a LARGER baseline Y.
  const drawItems = [];
  let maxDecoBase = -Infinity;
  for (const d of state.decorations) {
    const dsx = d.x - cam.x;
    if (dsx + d.w < -50 || dsx > W + 50) continue;
    const dbase = decoBaseY(d);
    if (dbase > maxDecoBase) maxDecoBase = dbase;
    drawItems.push({ base: dbase, draw: () => drawDecoration(d, cam) });
  }
  const tgt = state.target;
  // The goal must never be covered by scenery: sort it in front of every
  // decoration. Characters still sort naturally against it, so anyone walking
  // in the front of the ground band can pass in front of the glowing target.
  const tgtBase = Math.max(tgt.y + tgt.h, maxDecoBase + 1);
  drawItems.push({ base: tgtBase, draw: () => drawTarget(currentChar, cam, time) });
  for (const e of state.enemies) {
    drawItems.push({ base: e.y + e.h, draw: () => {
      drawEnemy(currentChar, cam, e, time);
      if (e.alive && !e.dying && e.scared > 0) {
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 14px Arial';
        ctx.textAlign = 'center';
        ctx.fillText('!', e.x + e.w / 2 - cam.x, e.y - cam.y - 6);
      }
    } });
  }
  if (boss && boss.spawned && (boss.active || boss.dying) && !boss.defeated) {
    drawItems.push({ base: boss.y + boss.h, draw: () => drawBossBody(cam, time) });
  }
  if (currentChar === 2 && state.gyorgyi.active) {
    drawItems.push({ base: groundY(), draw: () => drawGyorgyiCar(cam) });
  }
  drawItems.push({ base: state.player.y + state.player.h, draw: () => drawPlayer(currentChar, cam, time) });
  // Projectiles join the same depth-sorted pass (baseline = their own Y), so
  // scenery standing in front of them covers them exactly like characters do.
  for (const proj of state.projectiles) {
    drawItems.push({ base: proj.y + (proj.h || 12), draw: () => drawProjectile(proj, cam) });
  }
  for (const proj of state.enemyProjectiles) {
    drawItems.push({ base: proj.y + (proj.h || 12), draw: () => drawEnemyProjectile(proj, cam) });
  }
  drawItems.sort((a, b) => a.base - b.base);
  for (const it of drawItems) it.draw();

  drawParticles(cam);
  ctx.restore(); // end the scene pass (and any boss stomp shake)

  // Boss overlay UI (energy bar, speech bubble, label) stays on top of the scene
  drawBossUI(cam, time);

  // Mouse cursor indicator (desktop): a move-arrow by default, switching to a
  // target/crosshair only while the RIGHT button is firing. Hidden while the
  // player uses keyboard controls, on mobile, or after mouse inactivity.
  // The REAL OS cursor follows the same rule: visible while mouse control is
  // active, hidden whenever the indicators are hidden.
  const showMousePointer = pointerShouldShow();
  const wantCursor = showMousePointer ? '' : 'none';
  if (canvas.style.cursor !== wantCursor) canvas.style.cursor = wantCursor;
  if (showMousePointer) {
    ctx.save();
    if (mouse.right) {
      ctx.strokeStyle = '#e94560';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(mouse.x, mouse.y, 9, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(mouse.x - 14, mouse.y); ctx.lineTo(mouse.x - 4, mouse.y);
      ctx.moveTo(mouse.x + 4, mouse.y); ctx.lineTo(mouse.x + 14, mouse.y);
      ctx.moveTo(mouse.x, mouse.y - 14); ctx.lineTo(mouse.x, mouse.y - 4);
      ctx.moveTo(mouse.x, mouse.y + 4); ctx.lineTo(mouse.x, mouse.y + 14);
      ctx.stroke();
    } else {
      // Directional move indicator: an arrow at a FIXED distance from the player
      // that orbits the character and always points toward the real mouse cursor
      // (the direction the player will move). Green + pulsing while walking.
      const p = state.player;
      const pcx = p.x + p.w / 2 - cam.x;
      const pcy = p.y + p.h / 2 - cam.y;
      const ang = Math.atan2(mouse.y - pcy, mouse.x - pcx);
      const MOVE_ARROW_DIST = 70;
      const pulse = mouse.left ? 1 + 0.18 * Math.sin(Date.now() / 110) : 1;
      ctx.translate(pcx + Math.cos(ang) * MOVE_ARROW_DIST, pcy + Math.sin(ang) * MOVE_ARROW_DIST);
      ctx.rotate(ang);
      ctx.scale(pulse, pulse);
      ctx.beginPath();
      ctx.moveTo(15, 0);
      ctx.lineTo(-6, -9);
      ctx.lineTo(-2, 0);
      ctx.lineTo(-6, 9);
      ctx.closePath();
      ctx.fillStyle = mouse.left ? '#2ecc71' : '#ffffff';
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.85)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    ctx.restore();
  }

  // Arcade nudge: blink "Go -> !" in the top-left after 5s without moving right
  if (state.rightIdle > 5000 && !state.player.dying) {
    if (Math.floor(Date.now() / 450) % 2 === 0) {
      ctx.save();
      ctx.font = 'bold 34px "Courier New", monospace';
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(0,0,0,0.8)';
      ctx.fillStyle = '#ffd700';
      ctx.strokeText('Go -> !', 24, 110);
      ctx.fillText('Go -> !', 24, 110);
      ctx.restore();
    }
  }
}

// --- End Game Sequence ---
// --- End Game Sequence (rendered on the canvas with the real game characters) ---
let endState = null;

function startEndGame() {
  gameState = 'endgame';
  stopHints();
  resetControlState(); // clear run/dodge state; restore the OS cursor for the pub scene
  document.getElementById('game-hud').classList.add('hidden');
  document.getElementById('touch-controls').classList.add('hidden');
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById('endgame-screen').classList.add('active');
  const rb = document.getElementById('restart-btn');
  if (rb) rb.classList.add('hidden');
  endState = { start: Date.now(), phase: 'exterior', exteriorDur: 5 * 900 + 3200 + 1400 };
}

function renderEndgame(time) {
  if (!endState) return;
  const elapsed = Date.now() - endState.start;
  if (endState.phase === 'exterior' && elapsed > endState.exteriorDur) {
    endState.phase = 'interior';
    const rb = document.getElementById('restart-btn');
    if (rb) rb.classList.remove('hidden');
  }
  if (endState.phase === 'exterior') renderPubExterior(time, elapsed);
  else renderPubInterior(time, elapsed - endState.exteriorDur);
}

function renderPubExterior(time, elapsed) {
  const streetY = H * 0.78;

  // Night sky
  const sky = ctx.createLinearGradient(0, 0, 0, streetY);
  sky.addColorStop(0, '#0f3460');
  sky.addColorStop(1, '#16213e');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, streetY);

  // Twinkling stars
  ctx.fillStyle = '#fff';
  for (let i = 0; i < 42; i++) {
    const sx = (i * 137.5) % W;
    const sy = (i * 61.8) % (streetY * 0.7);
    ctx.globalAlpha = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(time * 0.002 + i));
    ctx.fillRect(sx, sy, 2, 2);
  }
  ctx.globalAlpha = 1;

  // Moon
  ctx.fillStyle = '#f5f3ce';
  ctx.beginPath(); ctx.arc(W * 0.86, H * 0.16, 24, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#16213e';
  ctx.beginPath(); ctx.arc(W * 0.86 + 9, H * 0.16 - 4, 21, 0, Math.PI * 2); ctx.fill();

  // Street
  ctx.fillStyle = '#2d2d3a';
  ctx.fillRect(0, streetY, W, H - streetY);
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(0, streetY, W, 3);

  // Pub building
  const px = W * 0.62;
  const bw = Math.min(340, W * 0.42);
  const bx = px - bw / 2;
  const bTop = streetY - Math.min(250, H * 0.42);
  const bBottom = streetY + 30;

  // Warm glow spilling from the pub
  const glow = ctx.createRadialGradient(px, streetY - 60, 20, px, streetY - 60, bw);
  glow.addColorStop(0, 'rgba(255,200,80,0.20)');
  glow.addColorStop(1, 'rgba(255,200,80,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(bx - bw / 2, bTop - 40, bw * 2, (bBottom - bTop) + 80);

  // Building body + roof
  ctx.fillStyle = '#8B4513';
  rr(bx, bTop, bw, bBottom - bTop, 8);
  ctx.fillStyle = '#5c2d0e';
  ctx.beginPath();
  ctx.moveTo(bx - 14, bTop);
  ctx.lineTo(px, bTop - 34);
  ctx.lineTo(bx + bw + 14, bTop);
  ctx.closePath();
  ctx.fill();

  // Sign
  const signW = Math.min(200, bw - 40);
  ctx.fillStyle = '#e94560';
  rr(px - signW / 2, bTop + 16, signW, 34, 6);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 20px Arial';
  ctx.textAlign = 'center';
  ctx.fillText('TRABANT', px, bTop + 40);

  // Glowing windows
  const winY = bTop + 66;
  const winGlow = 0.65 + 0.35 * Math.sin(time * 0.003);
  ctx.fillStyle = `rgba(255,215,0,${winGlow.toFixed(3)})`;
  rr(bx + 24, winY, 54, 44, 5);
  rr(bx + bw - 78, winY, 54, 44, 5);
  ctx.strokeStyle = '#5c2d0e';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(bx + 51, winY); ctx.lineTo(bx + 51, winY + 44);
  ctx.moveTo(bx + bw - 51, winY); ctx.lineTo(bx + bw - 51, winY + 44);
  ctx.stroke();

  // Door
  const dw = 64, dx = px - dw / 2, dTop = streetY - 92;
  ctx.fillStyle = '#5c2d0e';
  rr(dx, dTop, dw, bBottom - dTop, 6);
  ctx.fillStyle = '#ffd700';
  ctx.beginPath(); ctx.arc(dx + dw - 12, dTop + 50, 4, 0, Math.PI * 2); ctx.fill();

  // Street lamp with glow
  const lx = W * 0.16;
  const lampGlow = ctx.createRadialGradient(lx + 3, streetY - 120, 4, lx + 3, streetY - 120, 70);
  lampGlow.addColorStop(0, 'rgba(255,235,150,0.35)');
  lampGlow.addColorStop(1, 'rgba(255,235,150,0)');
  ctx.fillStyle = lampGlow;
  ctx.beginPath(); ctx.arc(lx + 3, streetY - 120, 70, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#333';
  ctx.fillRect(lx, streetY - 120, 6, 120);
  ctx.fillStyle = 'rgba(255,235,150,0.95)';
  ctx.beginPath(); ctx.arc(lx + 3, streetY - 120, 9, 0, Math.PI * 2); ctx.fill();

  // The six characters walk in one by one toward the pub door
  const doorX = px;
  CHARACTERS.forEach((c, i) => {
    const delay = i * 900;
    const walkDur = 3200;
    const t = elapsed - delay;
    if (t < 0) return;
    const prog = Math.min(1, t / walkDur);
    const startX = -70;
    const x = startX + (doorX - startX) * prog;
    const chH = 78, chW = 45;
    let alpha = 1;
    if (prog >= 1) {
      alpha = Math.max(0, 1 - (t - walkDur) / 500);
      if (alpha <= 0) return;
    }
    ctx.save();
    ctx.globalAlpha = alpha;
    drawCharBody(x, streetY - chH, chW, chH, c, { walkPhase: t * 0.012, moving: prog < 1, facing: 1, time: time });
    ctx.restore();
  });

  // Caption
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = '16px Arial';
  ctx.textAlign = 'center';
  ctx.fillText('All six friends head to the Trabant pub…', W / 2, H * 0.10);
}

function renderPubInterior(time, elapsedIn) {
  // Warm pub interior
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#2c1810');
  bg.addColorStop(1, '#1a0f0a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Ambient warm light pools
  for (let i = 0; i < 3; i++) {
    const lx = W * (0.2 + i * 0.3);
    const lg = ctx.createRadialGradient(lx, H * 0.18, 10, lx, H * 0.18, 130);
    lg.addColorStop(0, 'rgba(255,180,80,0.10)');
    lg.addColorStop(1, 'rgba(255,180,80,0)');
    ctx.fillStyle = lg;
    ctx.beginPath(); ctx.arc(lx, H * 0.18, 130, 0, Math.PI * 2); ctx.fill();
  }

  // Floor
  ctx.fillStyle = '#3a2416';
  ctx.fillRect(0, H * 0.74, W, H * 0.26);

  // Women chatting and drinking in the background (ambient animation)
  const women = [
    { x: W * 0.10, dress: '#9b59b6', hair: '#2b1d12' },
    { x: W * 0.20, dress: '#e84393', hair: '#5a3821' },
    { x: W * 0.86, dress: '#00cec9', hair: '#d4af37' }
  ];
  women.forEach((w, i) => {
    const floatY = Math.sin(time * 0.0015 + i * 2) * 4;
    const wh = 62;
    const wy = H * 0.66 - wh + floatY;
    drawCharBody(w.x, wy, 35, wh,
      { shirt: w.dress, pants: w.dress, skin: '#f5cba7', hair: w.hair },
      { walkPhase: 0, moving: false, facing: i % 2 === 0 ? 1 : -1, time: time, build: 'female', hairLen: 12 });
    // cocktail in hand
    ctx.fillStyle = '#e17055';
    ctx.fillRect(w.x + 25, wy + wh * 0.42, 7, 11);
  });

  // Table
  const tableW = Math.min(540, W * 0.72);
  const tableX = W / 2 - tableW / 2;
  const tableTop = H * 0.60;
  const tableH = 58;

  // The six characters sit around the table (upper bodies above the table top)
  const n = CHARACTERS.length;
  CHARACTERS.forEach((c, i) => {
    const chH = 78;
    const sx = tableX + 14 + (tableW - 28 - chH) * (i / (n - 1));
    const sy = tableTop - chH * 0.60 + Math.sin(time * 0.002 + i) * 1.6;
    drawCharBody(sx, sy, chH, chH, c, { walkPhase: 0, moving: false, facing: 1, time: time });
  });

  // Table top drawn AFTER the characters so it hides their legs (sitting look)
  ctx.fillStyle = '#8B4513';
  rr(tableX, tableTop, tableW, tableH, 10);
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  rr(tableX, tableTop, tableW, 8, 10);

  // Jägermeister bottles and glasses on the table
  for (let i = 0; i < 5; i++) {
    const bxx = tableX + 30 + i * ((tableW - 60) / 4);
    // bottle
    ctx.fillStyle = '#1e6b3a';
    rr(bxx - 5, tableTop - 26, 10, 26, 3);
    ctx.fillStyle = '#ffd700';
    ctx.fillRect(bxx - 4, tableTop - 18, 8, 8);
    // glass with Jägermeister
    ctx.fillStyle = 'rgba(200,230,200,0.5)';
    rr(bxx + 12, tableTop - 14, 9, 14, 2);
    ctx.fillStyle = '#7a9b2e';
    rr(bxx + 13, tableTop - 9, 7, 9, 2);
  }

  // Congratulations message
  const pulse = 0.85 + 0.15 * Math.sin(time * 0.003);
  ctx.globalAlpha = pulse;
  ctx.fillStyle = '#e94560';
  ctx.font = `bold ${Math.min(34, W * 0.045)}px Arial`;
  ctx.textAlign = 'center';
  ctx.fillText('Congratulations! You completed the game!', W / 2, H * 0.16);
  ctx.globalAlpha = 1;
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.font = '15px Arial';
  ctx.fillText('The six friends celebrate over Jägermeister at the Trabant pub.', W / 2, H * 0.16 + 30);
}

// --- Difficulty screen previews ---
// Tiny animated demos on each difficulty card: that difficulty's real enemy
// count, enemy shots flying at the real projectile speed (px/frame at 60fps,
// converted to px/s), and the mini player blinking when a shot connects — so
// players can feel how each difficulty plays before choosing it.
const diffPreviewStates = {};
let diffPreviewLast = 0;

function drawMiniGuy(ctx, cx, gy, phase, shirt, facing, blink) {
  const legSwing = Math.sin(phase) * 3.5;
  ctx.strokeStyle = blink ? '#e94560' : '#2d3436';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(cx - 3, gy - 10); ctx.lineTo(cx - 3 - legSwing, gy);
  ctx.moveTo(cx + 3, gy - 10); ctx.lineTo(cx + 3 + legSwing, gy);
  ctx.stroke();
  ctx.fillStyle = blink ? '#e94560' : shirt;
  ctx.fillRect(cx - 6, gy - 24, 12, 14);
  ctx.fillStyle = blink ? '#fab1a0' : '#f5cba7';
  ctx.beginPath();
  ctx.arc(cx, gy - 30, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#222';
  ctx.fillRect(cx + facing * 1.5 - 1, gy - 32, 2, 2);
}

function drawDifficultyPreviews(time) {
  const dt = Math.min(Math.max(time - diffPreviewLast, 0), 50);
  diffPreviewLast = time;
  const nodes = document.querySelectorAll('.diff-preview');
  for (const cv of nodes) {
    const btn = cv.closest ? cv.closest('.btn-difficulty') : null;
    const diff = btn ? btn.dataset.diff : null;
    const cfg = DIFFICULTY_CONFIG[diff];
    if (!cfg) continue;
    let st = diffPreviewStates[diff];
    if (!st) {
      st = diffPreviewStates[diff] = { ctx: cv.getContext('2d'), proj: [], nextSpawn: 0, hitUntil: 0 };
    }
    const ctx = st.ctx;
    const Wp = 240, Hp = 84, gy = 64, px = 34;

    // Enemy shots on a gentle timer, flying at the difficulty's real speed
    if (time >= st.nextSpawn) {
      st.nextSpawn = time + 700 + Math.random() * 700;
      const ex = 150 + Math.random() * 70;
      st.proj.push({ x: ex, y: gy - 14 - Math.random() * 12, vx: -cfg.projSpeed * 60, vy: (Math.random() - 0.5) * 24 });
    }
    for (let i = st.proj.length - 1; i >= 0; i--) {
      const pr = st.proj[i];
      pr.x += pr.vx * dt / 1000;
      pr.y += pr.vy * dt / 1000;
      if (pr.x <= px + 9) { st.hitUntil = time + 260; st.proj.splice(i, 1); continue; }
      if (pr.x < -12 || pr.y < -12 || pr.y > Hp + 12) st.proj.splice(i, 1);
    }

    // Draw the mini scene
    ctx.clearRect(0, 0, Wp, Hp);
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    ctx.fillRect(0, gy, Wp, Hp - gy);
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, gy + 0.5); ctx.lineTo(Wp, gy + 0.5); ctx.stroke();

    const blink = time < st.hitUntil;
    // Mini player leg-swing scales with the difficulty's walk speed
    drawMiniGuy(ctx, px, gy, time / 150 * (cfg.walkSpeed / 4), '#0f3460', 1, blink);
    for (let i = 0; i < cfg.enemyCount; i++) {
      const ex = 150 + i * (80 / Math.max(cfg.enemyCount - 1, 1));
      drawMiniGuy(ctx, ex, gy, time / 150 + i * 1.3, '#c0392b', -1, false);
    }
    ctx.fillStyle = '#e94560';
    for (const pr of st.proj) {
      ctx.beginPath();
      ctx.arc(pr.x, pr.y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// --- Screens ---
function showScreen(name) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  const el = document.getElementById(name + '-screen');
  if (el) el.classList.add('active');
  difficultyPreviewOn = (name === 'difficulty');
}

function startGame() {
  showScreen('difficulty');
}

function selectDifficulty(diff) {
  difficulty = diff;
  gameState = 'gameplay';
  completed = [false,false,false,false,false,false];
  scores = [0,0,0,0,0,0];
  charGameStates = [];
  particles = [];
  for (let i = 0; i < 6; i++) {
    charGameStates.push(createCharGameState(i));
  }
  currentChar = 0;
  resetControlState(); // fresh keys/mouse/pointer state for the new game

  showScreen('gameplay');
  document.getElementById('game-hud').classList.remove('hidden');
  showTouchControls();
  updateCharacterBar();
  updateScoreDisplay();
  startHints();
}

function restartGame() {
  gameState = 'intro';
  stopHints();
  resetControlState(); // clear run/dodge state; restore the OS cursor
  completed = [false,false,false,false,false,false];
  scores = [0,0,0,0,0,0];
  charGameStates = [];
  difficulty = null;
  currentChar = 0;
  document.getElementById('endgame-screen').classList.remove('active');
  document.getElementById('game-hud').classList.add('hidden');
  document.getElementById('touch-controls').classList.add('hidden');
  showScreen('intro');
}

// --- Mouse Controls (desktop): LEFT button walks toward the cursor,
// RIGHT button fires at the cursor. Coordinates are canvas/screen space. ---
function setupMouse() {
  canvas.addEventListener('mousemove', e => {
    const r = canvas.getBoundingClientRect();
    mouse.x = e.clientX - r.left;
    mouse.y = e.clientY - r.top;
    mouse.over = true;
    mouse.lastMoveClock = globalClock;
  });
  canvas.addEventListener('mousedown', e => {
    if (e.button === 0) mouse.left = true;
    else if (e.button === 2) mouse.right = true;
  });
  canvas.addEventListener('mouseup', e => {
    if (e.button === 0) mouse.left = false;
    else if (e.button === 2) mouse.right = false;
  });
  canvas.addEventListener('mouseleave', () => { mouse.left = false; mouse.right = false; mouse.over = false; });
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  window.addEventListener('blur', () => { mouse.left = false; mouse.right = false; });
}

// --- Canvas Setup ---
function setupCanvas() {
  canvas = document.getElementById('gameCanvas');
  ctx = canvas.getContext('2d');
  function resize() {
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = W;
    canvas.height = H;
    // Recalculate level targets and decorations based on H
    recalcLevels();
  }
  resize();
  window.addEventListener('resize', resize);
}

function recalcLevels() {
  const gy = H * GROUND_RATIO;
  // Targets stand on the ground line so the player can always reach them
  const targetDefs = [
    { w: 220, h: 130 },
    { w: 160, h: 160 },
    { w: 170, h: 160 },
    { w: 150, h: 160 },
    { w: 200, h: 110 },
    { w: 150, h: 190 }
  ];
  // Decorations bake absolute y positions from the current screen height, so
  // they must be regenerated whenever H changes. Otherwise, after a resize or
  // browser zoom they float above (or sink below) the new ground line.
  LEVELS[0].decorations = generateCityDecorations();
  LEVELS[1].decorations = generateForestDecorations();
  LEVELS[2].decorations = generateResidentialDecorations();
  LEVELS[3].decorations = generateFactoryDecorations();
  LEVELS[4].decorations = generateSwissDecorations();
  LEVELS[5].decorations = generateServerDecorations();
  for (let i = 0; i < 6; i++) {
    LEVELS[i].target = { x: 4600, y: gy - targetDefs[i].h, w: targetDefs[i].w, h: targetDefs[i].h };
    // Keep live game states in sync when the window is resized mid-game
    if (charGameStates[i]) {
      charGameStates[i].target.x = LEVELS[i].target.x;
      charGameStates[i].target.y = LEVELS[i].target.y;
      charGameStates[i].target.w = LEVELS[i].target.w;
      charGameStates[i].target.h = LEVELS[i].target.h;
      charGameStates[i].decorations = LEVELS[i].decorations.map(d => ({...d}));
    }
  }
}

// --- External image assets ---
let targetImgs = [];
function loadAssets() {
  if (typeof Image === 'undefined') return;
  const srcs = ['csiga_cartoon.png', 'house_cartoon.png', 'flat_cartoon.png', 'office_cartoon.png', 'car_cartoon.png', 'server_cartoon.png'];
  targetImgs = srcs.map(s => {
    const im = new Image();
    im.src = s;
    return im;
  });
}

// --- Initialization ---
function init() {
  setupCanvas();
  setupInput();
  setupMouse();
  loadAssets();

  document.getElementById('start-btn').addEventListener('click', startGame);
  document.querySelectorAll('.btn-difficulty').forEach(btn => {
    btn.addEventListener('click', () => selectDifficulty(btn.dataset.diff));
  });
  document.getElementById('restart-btn').addEventListener('click', restartGame);

  lastTime = performance.now();
  animFrame = requestAnimationFrame(gameLoop);
}

init();
