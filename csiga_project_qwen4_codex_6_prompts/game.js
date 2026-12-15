// ============================================
// CSIGA - The Game
// ============================================

// --- Constants ---
const DIFFICULTY_CONFIG = {
  beginner:     { enemyCount: 3, projSpeed: 3, maxFiring: 1, enemyFireRate: 3000 },
  intermediate: { enemyCount: 4, projSpeed: 5, maxFiring: 1, enemyFireRate: 2000 },
  expert:       { enemyCount: 5, projSpeed: 7, maxFiring: 2, enemyFireRate: 1200 }
};

// Ground level: player and enemies walk along this line (fraction of screen height)
const GROUND_RATIO = 0.62;
function groundY() { return H * GROUND_RATIO; }

const CHARACTERS = [
  { name:'Adriano', icon:'🏙️', shirt:'#3498db', pants:'#2c3e50', skin:'#f5cba7', hair:'#2b1d12', weapon:'snails',     loc:'Szeged',       targetLabel:'Supermarket' },
  { name:'Pali',    icon:'🌲', shirt:'#27ae60', pants:'#6b4226', skin:'#f5cba7', hair:'#6b4226', weapon:'pesticide',  loc:'Forest',       targetLabel:'Wooden House' },
  { name:'Attis',   icon:'🏠', shirt:'#e67e22', pants:'#dfe6e9', skin:'#f5cba7', hair:'#3d2b1f', weapon:'clothing',   loc:'Residential',  targetLabel:'His Flat' },
  { name:'Gyurka',  icon:'🏭', shirt:'#636e72', pants:'#2d3436', skin:'#f5cba7', hair:'#7f8c8d', weapon:'wrenches',   loc:'Factory',      targetLabel:'Office' },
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
let levelsInited = false;
let keys = {};
let touchState = { left:false, right:false, up:false, down:false, fire:false };

// --- Per-character game state ---
function createCharGameState(idx) {
  const diff = DIFFICULTY_CONFIG[difficulty];
  const lvl = LEVELS[idx];
  const state = {
    player: { x: 80, y: groundY() - 60, vx: 0, vy: 0, w: 36, h: 60, blinking: false, blinkTimer: 0, dying: false, dieTimer: 0, invincible: false, invTimer: 0, walkPhase: 0, facing: 1, moving: false, running: false, startY: 0 },
    camera: { x: 0, y: 0, targetX: 0, targetY: 0 },
    enemies: [],
    projectiles: [],
    enemyProjectiles: [],
    target: { ...lvl.target, pulsePhase: 0 },
    decorations: lvl.decorations.map(d => ({...d})),
    missionDone: false,
    enemySpawnTimer: 0,
    activeEnemies: 0,
    noEnemyFireTimer: 0,
    gyorgyi: { active: false, timer: 0, cooldown: 0, sinceLast: 0, x: 0, y: 0, wheel: 0 }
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
  for (const pt of particles) {
    ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(pt.x - cam.x, pt.y - cam.y, pt.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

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
    decs.push({ type: 'building', x, y: gy - bh, w: 120 + Math.random() * 80, h: bh, color: `hsl(${200 + Math.random()*40}, 20%, ${50 + Math.random()*20}%)` });
    decs.push({ type: 'streetlight', x: x + 50, y: gy - 64, w: 8, h: 64 });
    if (Math.random() < 0.4) decs.push({ type: 'car', x: x + 100, y: gy - 30, w: 60, h: 30, color: `hsl(${Math.random()*360}, 60%, 50%)` });
    if (Math.random() < 0.3) decs.push({ type: 'tree', x: x + 150, y: gy - 55, w: 30, h: 55 });
  }
  return decs;
}

function generateForestDecorations() {
  const decs = [];
  const gy = groundY();
  for (let x = 150; x < 4800; x += 120 + Math.random() * 100) {
    const th = H * 0.34 + Math.random() * H * 0.1;
    decs.push({ type: 'tree', x, y: gy - th, w: 40 + Math.random() * 30, h: th });
    if (Math.random() < 0.3) decs.push({ type: 'bush', x: x + 60, y: gy - 25, w: 40, h: 25 });
    if (Math.random() < 0.2) decs.push({ type: 'flower', x: x + 30, y: gy - 15, w: 10, h: 15 });
    if (Math.random() < 0.15) decs.push({ type: 'rock', x: x + 80, y: gy - 15, w: 25, h: 15 });
  }
  return decs;
}

function generateResidentialDecorations() {
  const decs = [];
  const gy = groundY();
  for (let x = 200; x < 4800; x += 250 + Math.random() * 150) {
    const hh = H * 0.36 + Math.random() * H * 0.1;
    decs.push({ type: 'house', x, y: gy - hh, w: 100 + Math.random() * 60, h: hh, color: `hsl(${30 + Math.random()*30}, 50%, ${60 + Math.random()*15}%)` });
    if (Math.random() < 0.4) decs.push({ type: 'fence', x: x + 120, y: gy - 20, w: 80, h: 20 });
    if (Math.random() < 0.3) decs.push({ type: 'car', x: x + 60, y: gy - 28, w: 55, h: 28, color: `hsl(${Math.random()*360}, 50%, 45%)` });
  }
  return decs;
}

function generateFactoryDecorations() {
  const decs = [];
  const gy = groundY();
  for (let x = 200; x < 4800; x += 350 + Math.random() * 200) {
    const mh = H * 0.28 + Math.random() * H * 0.08;
    decs.push({ type: 'machine', x, y: gy - mh, w: 100, h: mh, color: '#666' });
    decs.push({ type: 'conveyor', x: x + 120, y: gy - 15, w: 150, h: 15 });
    if (Math.random() < 0.4) decs.push({ type: 'crate', x: x + 200, y: gy - 30, w: 30, h: 30 });
    if (Math.random() < 0.3) decs.push({ type: 'pipe', x: x + 50, y: H * 0.16, w: 10, h: H * 0.28 });
  }
  return decs;
}

function generateSwissDecorations() {
  const decs = [];
  const gy = groundY();
  for (let x = 100; x < 4800; x += 400 + Math.random() * 200) {
    const mh = H * 0.4 + Math.random() * H * 0.08;
    decs.push({ type: 'mountain', x, y: gy - mh, w: 200 + Math.random() * 100, h: mh });
    if (Math.random() < 0.5) decs.push({ type: 'pine', x: x + 150, y: gy - 60, w: 25, h: 60 });
    if (Math.random() < 0.3) decs.push({ type: 'chalet', x: x + 250, y: gy - 50, w: 60, h: 50 });
    if (Math.random() < 0.2) decs.push({ type: 'flower', x: x + 100, y: gy - 12, w: 8, h: 12 });
  }
  return decs;
}

function generateServerDecorations() {
  const decs = [];
  const gy = groundY();
  for (let x = 150; x < 4800; x += 200 + Math.random() * 100) {
    const sh = H * 0.42 + Math.random() * H * 0.06;
    decs.push({ type: 'server', x, y: gy - sh, w: 50, h: sh });
    if (Math.random() < 0.5) decs.push({ type: 'cable', x: x + 60, y: H * 0.15, w: 80, h: 5 });
    if (Math.random() < 0.3) decs.push({ type: 'fan', x: x + 100, y: H * 0.4, w: 20, h: 20 });
    if (Math.random() < 0.4) decs.push({ type: 'light', x: x + 30, y: H * 0.25, w: 6, h: 6 });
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
  // Sky with vertical gradient (drawn well above the screen top)
  const grad = ctx.createLinearGradient(0, -240, 0, hor);
  grad.addColorStop(0, shade(bg.sky, 0.82));
  grad.addColorStop(1, bg.sky);
  ctx.fillStyle = grad;
  ctx.fillRect(0, -240, W, hor + 240);
  // Ground (extended below the screen bottom)
  ctx.fillStyle = bg.ground;
  ctx.fillRect(0, hor, W, H + 240 - hor);
  // Ground edge highlight + depth shading so the walk band reads clearly
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.fillRect(0, hor, W, 3);
  const ggrad = ctx.createLinearGradient(0, hor, 0, H);
  ggrad.addColorStop(0, 'rgba(0,0,0,0)');
  ggrad.addColorStop(1, 'rgba(0,0,0,0.28)');
  ctx.fillStyle = ggrad;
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
    ctx.fillRect(bx, hor - bh, 100, bh);
  }
  // Road markings
  ctx.strokeStyle = '#fff';
  ctx.setLineDash([20, 15]);
  ctx.lineWidth = 2;
  const roadY = hor + (H - groundY()) * 0.45;
  ctx.beginPath();
  ctx.moveTo(0, roadY);
  ctx.lineTo(W, roadY);
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawForestBG(cam) {
  const hor = groundY() - cam.y;
  // Distant trees
  ctx.fillStyle = '#1a4a1a';
  for (let i = 0; i < 30; i++) {
    const tx = (i * 180 - cam.x * 0.2) % (W + 400) - 100;
    drawSimpleTree(tx, hor - 80, 35, 80, '#1a4a1a');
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

function drawSimpleTree(x, y, w, h, color) {
  ctx.fillStyle = '#4a2f00';
  ctx.fillRect(x + w/2 - 5, y + h * 0.4, 10, h * 0.6);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y + h * 0.5);
  ctx.lineTo(x + w/2, y);
  ctx.lineTo(x + w, y + h * 0.5);
  ctx.fill();
}

function drawDecorations(charIdx, cam) {
  const state = charGameStates[currentChar];
  const lvl = LEVELS[charIdx];
  state.decorations.forEach(d => {
    const sx = d.x - cam.x;
    const sy = d.y - cam.y;
    if (sx + d.w < -50 || sx > W + 50) return;

    ctx.save();
    if (d.type === 'building') {
      ctx.fillStyle = d.color || '#888';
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
      drawSimpleTree(sx, sy, d.w, d.h, '#228B22');
    } else if (d.type === 'bush') {
      ctx.fillStyle = '#2d8b2d';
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
      ctx.fillStyle = '#4a2f00';
      ctx.fillRect(sx + d.w/2 - 4, sy + d.h * 0.6, 8, d.h * 0.4);
      ctx.fillStyle = '#0a5a0a';
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.moveTo(sx - 5 + i * 3, sy + d.h * 0.3 + i * 15);
        ctx.lineTo(sx + d.w/2, sy + i * 10);
        ctx.lineTo(sx + d.w + 5 - i * 3, sy + d.h * 0.3 + i * 15);
        ctx.fill();
      }
    } else if (d.type === 'chalet') {
      ctx.fillStyle = '#deb887';
      ctx.fillRect(sx, sy, d.w, d.h);
      ctx.fillStyle = '#8B4513';
      ctx.beginPath(); ctx.moveTo(sx - 5, sy); ctx.lineTo(sx + d.w/2, sy - 25); ctx.lineTo(sx + d.w + 5, sy); ctx.fill();
    } else if (d.type === 'server') {
      ctx.fillStyle = '#2a2a4a';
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
    }
    ctx.restore();
  });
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

  const anim = { walkPhase: p.walkPhase, moving: p.moving, running: p.running, facing: p.facing, time: time };

  if (p.dying) {
    // Spinning/dying animation
    ctx.save();
    ctx.translate(sx + p.w/2, sy + p.h/2);
    ctx.rotate(p.dieTimer * 0.15);
    ctx.globalAlpha = 0.5 + 0.5 * Math.sin(p.dieTimer * 0.3);
    ctx.translate(-(sx + p.w/2), -(sy + p.h/2));
    drawCharBody(sx, sy, p.w, p.h, c, anim);
    ctx.restore();
    return;
  }

  if (p.blinking) {
    // Blinking animation
    if (Math.floor(p.blinkTimer / 100) % 2 === 0) {
      ctx.globalAlpha = 0.3;
    }
  }

  drawCharBody(sx, sy, p.w, p.h, c, anim);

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

function drawCharBody(sx, sy, w, h, c, anim) {
  anim = anim || {};
  const phase = anim.walkPhase || 0;
  const moving = !!anim.moving;
  const running = !!anim.running && moving;
  const facing = anim.facing || 1;
  const t = anim.time || 0;
  const k = h / 40; // scale fixed details with body size

  const cx = sx + w / 2;
  const hipY = sy + h * 0.60;
  const shoulderY = sy + h * 0.30;
  const legLen = h * 0.36;
  const armLen = h * 0.26;
  const swing = moving ? (running ? 0.8 : 0.55) : 0.06;
  // Body bob while walking; gentle breathing while idle
  const bob = moving ? Math.abs(Math.sin(phase)) * (running ? 3.2 : 2.2) : Math.sin(t * 0.002) * 1.3;

  // Ground shadow
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.beginPath();
  ctx.ellipse(cx, sy + h + 3, w * 0.55, 4 * k, 0, 0, Math.PI * 2);
  ctx.fill();

  // Running lean: tip the whole body forward around the feet
  if (running) {
    ctx.save();
    ctx.translate(cx, sy + h);
    ctx.rotate(facing * 0.13);
    ctx.translate(-cx, -(sy + h));
  }

  const legA = Math.sin(phase) * swing;
  const legB = Math.sin(phase + Math.PI) * swing;
  const armA = Math.sin(phase + Math.PI) * swing * 0.8;
  const armB = Math.sin(phase) * swing * 0.8;

  // Back limbs (slightly darker for depth)
  drawLimb(cx - 3 * k, hipY + bob, legLen, 6 * k, shade(c.pants), legB, '#1a1a1a');
  drawLimb(cx - w * 0.32, shoulderY + bob + 2 * k, armLen, 5 * k, shade(c.skin), armA, null);

  // Torso
  ctx.fillStyle = c.shirt;
  rr(cx - w * 0.34, shoulderY + bob, w * 0.68, hipY - shoulderY + 4, 5);
  // Collar highlight
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  rr(cx - 4 * k + facing * 2 * k, shoulderY + bob, 8 * k, 6 * k, 2 * k);

  // Front limbs
  drawLimb(cx + 3 * k, hipY + bob, legLen, 6 * k, c.pants, legA, '#1a1a1a');
  drawLimb(cx + w * 0.32, shoulderY + bob + 2 * k, armLen, 5 * k, c.skin, armB, null);

  // Head
  const headY = shoulderY - 8 * k + bob;
  ctx.fillStyle = c.skin;
  ctx.beginPath();
  ctx.arc(cx, headY, 9 * k, 0, Math.PI * 2);
  ctx.fill();
  // Hair
  ctx.fillStyle = c.hair || '#2b1d12';
  ctx.beginPath();
  ctx.arc(cx, headY - 1.5 * k, 9 * k, Math.PI * 0.95, Math.PI * 2.05);
  ctx.fill();
  // Eyes (offset toward facing direction)
  ctx.fillStyle = '#222';
  ctx.beginPath(); ctx.arc(cx - 3 * k + facing * 2.5 * k, headY + 1 * k, 1.6 * k, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(cx + 3 * k + facing * 2.5 * k, headY + 1 * k, 1.6 * k, 0, Math.PI * 2); ctx.fill();
  // Mouth
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = 1.2 * k;
  ctx.beginPath();
  ctx.arc(cx + facing * 2 * k, headY + 4.5 * k, 2.5 * k, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();

  if (running) ctx.restore();
}

function drawEnemy(charIdx, cam, enemy, time) {
  const sx = enemy.x - cam.x;
  const sy = enemy.y - cam.y;
  if (sx + enemy.w < -50 || sx > W + 50) return;

  if (enemy.dying) {
    ctx.save();
    ctx.globalAlpha = 1 - enemy.dieTimer / 500;
    ctx.translate(sx + enemy.w/2, sy + enemy.h/2);
    ctx.rotate(enemy.dieTimer * 0.1);
    ctx.scale(1 - enemy.dieTimer / 1000, 1 - enemy.dieTimer / 1000);
    ctx.translate(-(sx + enemy.w/2), -(sy + enemy.h/2));
  }

  drawEnemyBody(sx, sy, enemy.w, enemy.h, enemy, time);

  if (enemy.dying) ctx.restore();
}

// Shared animated humanoid body for ground enemies
function drawEnemyHumanoid(sx, sy, w, h, phase, opt) {
  const cx = sx + w / 2;
  const hipY = sy + h * 0.60;
  const shoulderY = sy + h * 0.32;
  const legLen = h * 0.34;
  const armLen = h * 0.26;
  const swing = 0.5;
  const bob = Math.abs(Math.sin(phase)) * 1.6;
  const skin = opt.skin || '#f5cba7';
  const pants = opt.pants || '#2c3e50';
  const shoe = opt.boots === false ? skin : '#1a1a1a';
  const k = h / 36; // scale fixed details with body size

  // Shadow
  ctx.fillStyle = 'rgba(0,0,0,0.2)';
  ctx.beginPath(); ctx.ellipse(cx, sy + h + 2, w * 0.5, 3.5 * k, 0, 0, Math.PI * 2); ctx.fill();

  const legA = Math.sin(phase) * swing;
  const legB = Math.sin(phase + Math.PI) * swing;
  const armBack = Math.sin(phase) * swing * 0.8;
  const armFront = Math.sin(phase + Math.PI) * swing * 0.8;

  // Back limbs
  drawLimb(cx - 3 * k, hipY + bob, legLen, 5 * k, shade(pants), legB, shoe);
  drawLimb(cx - w * 0.32, shoulderY + bob + 2 * k, armLen, 4.5 * k, shade(skin), armBack, null);

  // Torso
  ctx.fillStyle = opt.shirt;
  rr(cx - w * 0.33, shoulderY + bob, w * 0.66, hipY - shoulderY + 3, 4);

  // Front limbs
  drawLimb(cx + 3 * k, hipY + bob, legLen, 5 * k, pants, legA, shoe);
  const handX = cx + w * 0.32 + Math.sin(armFront) * armLen;
  const handY = shoulderY + bob + 2 * k + Math.cos(armFront) * armLen;
  drawLimb(cx + w * 0.32, shoulderY + bob + 2 * k, armLen, 4.5 * k, skin, armFront, null);

  // Head
  const headY = shoulderY - 7 * k + bob;
  ctx.fillStyle = skin;
  ctx.beginPath(); ctx.arc(cx, headY, 8 * k, 0, Math.PI * 2); ctx.fill();
  if (opt.hair) {
    ctx.fillStyle = opt.hair;
    ctx.beginPath(); ctx.arc(cx, headY - 1.5 * k, 8 * k, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
  }
  ctx.fillStyle = '#222';
  ctx.beginPath(); ctx.arc(cx - 3 * k, headY + 0.5 * k, 1.4 * k, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(cx + 3 * k, headY + 0.5 * k, 1.4 * k, 0, Math.PI * 2); ctx.fill();

  if (opt.extra) opt.extra(cx, headY, bob, handX, handY, k);
}

function drawEnemyBody(sx, sy, w, h, enemy, time) {
  const type = enemy.type;
  const phase = enemy.walkPhase || 0;
  const seed = enemy.seed || 0;

  if (type === 'shopper') {
    const shirt = ['#e74c3c','#3498db','#9b59b6','#e67e22'][Math.floor(seed * 4) % 4];
    drawEnemyHumanoid(sx, sy, w, h, phase, {
      skin: '#f5cba7', shirt: shirt, pants: '#2c3e50',
      hair: ['#2b1d12','#3d2b1f','#5d4037'][Math.floor(seed * 7) % 3],
      extra: function(cx, headY, bob, handX, handY, k) {
        // Shopping bag carried in the swinging front hand
        ctx.fillStyle = '#8B4513';
        rr(handX - 5 * k, handY - 1 * k, 10 * k, 12 * k, 2 * k);
        ctx.strokeStyle = '#5c2d0e'; ctx.lineWidth = 1.5 * k;
        ctx.beginPath(); ctx.arc(handX, handY - 1 * k, 4 * k, Math.PI, 0); ctx.stroke();
      }
    });
  } else if (type === 'ant') {
    // Ant with animated legs and twitching antennae
    const k = h / 36;
    const bob = Math.abs(Math.sin(phase)) * 1.5 * k;
    ctx.strokeStyle = '#1a1a1a'; ctx.lineWidth = 1.5 * k;
    for (let i = 0; i < 3; i++) {
      const lift = Math.sin(phase * 2 + i * 2.1) * 3 * k;
      ctx.beginPath(); ctx.moveTo(sx + 4 * k, sy + 12 * k + i * 6 * k + bob);
      ctx.lineTo(sx - 5 * k, sy + 8 * k + i * 8 * k + lift); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(sx + w - 4 * k, sy + 12 * k + i * 6 * k + bob);
      ctx.lineTo(sx + w + 5 * k, sy + 8 * k + i * 8 * k - lift); ctx.stroke();
    }
    ctx.fillStyle = '#1a1a1a';
    ctx.beginPath(); ctx.ellipse(sx + w/2, sy + h/2 + bob, w/2, h/3, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(sx + w/2, sy + 5 * k + bob, 6 * k, 0, Math.PI * 2); ctx.fill();
    const ant = Math.sin(time * 0.006 + seed * 10) * 4 * k;
    ctx.beginPath(); ctx.moveTo(sx + w/2 - 3 * k, sy + 2 * k + bob);
    ctx.quadraticCurveTo(sx + w/2 - 9 * k, sy - 6 * k + bob, sx + w/2 - 8 * k + ant, sy - 5 * k + bob); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(sx + w/2 + 3 * k, sy + 2 * k + bob);
    ctx.quadraticCurveTo(sx + w/2 + 9 * k, sy - 6 * k + bob, sx + w/2 + 8 * k - ant, sy - 5 * k + bob); ctx.stroke();
  } else if (type === 'bikini') {
    const hairCol = ['#f1c40f','#e67e22','#c0392b','#8d5524'][Math.floor(seed * 4) % 4];
    drawEnemyHumanoid(sx, sy, w, h, phase, {
      skin: '#f5cba7', shirt: '#f5cba7', pants: '#f5cba7', boots: false,
      hair: hairCol,
      extra: function(cx, headY, bob, handX, handY, k) {
        // Bikini
        ctx.fillStyle = '#e94560';
        rr(cx - w * 0.3, sy + h * 0.36 + bob, w * 0.6, 8 * k, 3);
        rr(cx - w * 0.3, sy + h * 0.60 + bob, w * 0.6, 6 * k, 3);
      }
    });
  } else if (type === 'worker') {
    drawEnemyHumanoid(sx, sy, w, h, phase, {
      skin: '#f5cba7', shirt: '#0984e3', pants: '#2d3436',
      extra: function(cx, headY, bob, handX, handY, k) {
        // Hard hat
        ctx.fillStyle = '#f1c40f';
        ctx.beginPath(); ctx.arc(cx, headY - 2 * k, 9 * k, Math.PI, 0); ctx.fill();
        rr(cx - 11 * k, headY - 3 * k, 22 * k, 4 * k, 2 * k);
      }
    });
  } else if (type === 'flying') {
    // Flying Toblerone or whiskey bottle with bob + fast wing flap
    const bob = Math.sin(time * 0.004 + seed * 10) * 3;
    const sy2 = sy + bob;
    const isToblerone = seed < 0.5;
    if (isToblerone) {
      ctx.fillStyle = '#8B4513';
      ctx.beginPath();
      ctx.moveTo(sx + w/2, sy2);
      ctx.lineTo(sx + w, sy2 + h);
      ctx.lineTo(sx, sy2 + h);
      ctx.fill();
      ctx.fillStyle = '#ffd700';
      ctx.font = '8px Arial';
      ctx.textAlign = 'center';
      ctx.fillText('T', sx + w/2, sy2 + h - 5);
    } else {
      ctx.fillStyle = '#d4a017';
      rr(sx + w/2 - 6, sy2 + 8, 12, h - 8, 3);
      ctx.fillStyle = '#8B4513';
      rr(sx + w/2 - 4, sy2, 8, 10, 2);
      ctx.fillStyle = '#fff';
      ctx.fillRect(sx + w/2 - 5, sy2 + 15, 10, 8);
    }
    const wingFlap = Math.sin(time * 0.02 + seed * 10) * 6;
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath(); ctx.ellipse(sx - 5, sy2 + h/2 + wingFlap, 11, 5, -0.3, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(sx + w + 5, sy2 + h/2 - wingFlap, 11, 5, 0.3, 0, Math.PI * 2); ctx.fill();
  } else if (type === 'serverEnemy') {
    const isRobot = seed < 0.5;
    if (isRobot) {
      // Robot with animated legs, blinking antenna and chest light
      const bob = Math.abs(Math.sin(phase)) * 1.2;
      const cx = sx + w / 2;
      drawLimb(cx - 6, sy + h - 10 + bob, 9, 5, '#4a5568', Math.sin(phase + Math.PI) * 0.4, '#2d3436');
      drawLimb(cx + 6, sy + h - 10 + bob, 9, 5, '#4a5568', Math.sin(phase) * 0.4, '#2d3436');
      ctx.fillStyle = '#636e72';
      rr(sx + 4, sy + 12 + bob, w - 8, h - 22, 4);
      ctx.fillStyle = Math.sin(time * 0.005 + seed * 10) > 0 ? '#00b894' : '#0984e3';
      ctx.fillRect(sx + 8, sy + 18 + bob, w - 16, 3);
      ctx.fillStyle = '#b2bec3';
      rr(sx + 6, sy + bob, w - 12, 14, 3);
      ctx.fillStyle = '#e94560';
      ctx.fillRect(sx + 9, sy + 4 + bob, 4, 4);
      ctx.fillRect(sx + w - 13, sy + 4 + bob, 4, 4);
      ctx.strokeStyle = '#636e72'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(cx, sy + bob); ctx.lineTo(cx, sy - 8 + bob); ctx.stroke();
      ctx.fillStyle = Math.sin(time * 0.008) > 0 ? '#e94560' : '#ffd700';
      ctx.beginPath(); ctx.arc(cx, sy - 8 + bob, 3, 0, Math.PI * 2); ctx.fill();
    } else {
      // Colleague with glasses
      drawEnemyHumanoid(sx, sy, w, h, phase, {
        skin: '#f5cba7', shirt: '#dfe6e9', pants: '#2d3436',
        hair: ['#2b1d12','#7f8c8d','#3d2b1f'][Math.floor(seed * 7) % 3],
        extra: function(cx, headY, bob, handX, handY, k) {
          ctx.strokeStyle = '#222'; ctx.lineWidth = 1 * k;
          ctx.beginPath(); ctx.arc(cx - 4 * k, headY + 0.5 * k, 3.5 * k, 0, Math.PI * 2); ctx.stroke();
          ctx.beginPath(); ctx.arc(cx + 4 * k, headY + 0.5 * k, 3.5 * k, 0, Math.PI * 2); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(cx - 0.5 * k, headY + 0.5 * k); ctx.lineTo(cx + 0.5 * k, headY + 0.5 * k); ctx.stroke();
        }
      });
    }
  }
}

function drawProjectile(proj, cam) {
  const sx = proj.x - cam.x;
  const sy = proj.y - cam.y;
  const c = CHARACTERS[currentChar];

  ctx.save();
  // Motion trail
  const tmag = Math.sqrt(proj.vx * proj.vx + proj.vy * proj.vy) || 1;
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(sx - (proj.vx / tmag) * 16, sy - (proj.vy / tmag) * 16);
  ctx.lineTo(sx, sy);
  ctx.stroke();

  if (proj.type === 'snails') {
    // Snail projectile
    ctx.fillStyle = '#8B4513';
    ctx.beginPath(); ctx.arc(sx, sy, 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#228B22';
    ctx.beginPath(); ctx.arc(sx + 4, sy - 2, 3, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#8B4513'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(sx - 4, sy + 3); ctx.lineTo(sx - 8, sy + 5); ctx.stroke();
  } else if (proj.type === 'pesticide') {
    // Spray cloud
    ctx.fillStyle = 'rgba(0,150,255,0.6)';
    ctx.beginPath(); ctx.arc(sx, sy, 8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(0,150,255,0.3)';
    ctx.beginPath(); ctx.arc(sx + 3, sy - 3, 5, 0, Math.PI * 2); ctx.fill();
  } else if (proj.type === 'clothing') {
    // T-shirt
    ctx.fillStyle = '#e94560';
    ctx.fillRect(sx - 6, sy - 4, 12, 10);
    ctx.fillRect(sx - 9, sy - 4, 4, 6);
    ctx.fillRect(sx + 5, sy - 4, 4, 6);
  } else if (proj.type === 'wrenches') {
    // Spinning wrench
    ctx.translate(sx, sy);
    ctx.rotate((proj.x + proj.y) * 0.02);
    ctx.strokeStyle = '#b2bec3'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-6, -6); ctx.lineTo(6, 6); ctx.stroke();
    ctx.fillStyle = '#636e72';
    ctx.beginPath(); ctx.arc(-6, -6, 4, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(6, 6, 4, 0, Math.PI * 2); ctx.fill();
    ctx.translate(-sx, -sy);
  } else if (proj.type === 'banknotes') {
    // Banknote
    ctx.fillStyle = '#27ae60';
    ctx.fillRect(sx - 8, sy - 4, 16, 8);
    ctx.fillStyle = '#fff';
    ctx.font = '6px Arial';
    ctx.textAlign = 'center';
    ctx.fillText('$', sx, sy + 2);
  } else if (proj.type === 'binary') {
    // Binary code
    ctx.fillStyle = '#00b894';
    ctx.font = '10px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(proj.bits || '01', sx, sy + 3);
  }
  ctx.restore();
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
function updateCamera(state) {
  const p = state.player;
  const lvl = LEVELS[currentChar];
  // Slight look-ahead in the facing direction for a smoother feel
  state.camera.targetX = p.x - W * 0.35 + (p.facing || 1) * 45;
  state.camera.targetX = Math.max(0, Math.min(state.camera.targetX, lvl.width - W));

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
function updatePlayer(state, dt) {
  const p = state.player;
  const lvl = LEVELS[currentChar];

  if (p.dying) {
    p.dieTimer += dt;
    if (p.dieTimer > 1000) {
      // Reset to start
      p.x = 80;
      p.y = p.startY || (groundY() - p.h);
      p.dying = false;
      p.dieTimer = 0;
      p.blinking = false;
      p.blinkTimer = 0;
      p.invincible = true;
      p.invTimer = 3000;
      state.noEnemyFireTimer = 3000;
    }
    return;
  }

  if (p.invincible) {
    p.invTimer -= dt;
    if (p.invTimer <= 0) { p.invincible = false; }
  }

  if (p.blinking) {
    p.blinkTimer += dt;
    if (p.blinkTimer > 500) { p.blinking = false; p.blinkTimer = 0; }
  }

  const running = !!(keys['ShiftLeft'] || keys['ShiftRight']);
  const speed = running ? 6.5 : 4;
  let mx = 0, my = 0;
  if (keys['ArrowLeft'] || keys['KeyA'] || touchState.left) mx -= 1;
  if (keys['ArrowRight'] || keys['KeyD'] || touchState.right) mx += 1;
  if (keys['ArrowUp'] || keys['KeyW'] || touchState.up) my -= 1;
  if (keys['ArrowDown'] || keys['KeyS'] || touchState.down) my += 1;

  const nx = p.x + mx * speed;
  const ny = p.y + my * speed;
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

  // Walk animation tracking (driven by total movement on the ground plane)
  const movedDist = Math.abs(p.x - ox) + Math.abs(p.y - oy);
  p.moving = movedDist > 0.01;
  p.running = running && p.moving;
  if (p.moving) {
    if (mx !== 0) p.facing = mx > 0 ? 1 : -1;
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
    if (aabbCheck({ x: p.x, y: p.y, w: p.w, h: p.h }, reach)) {
      completeMission(currentChar, state);
    }
  }
}

// --- Enemy Update ---
function updateEnemies(state, charIdx, dt, time) {
  const p = state.player;
  const diff = DIFFICULTY_CONFIG[difficulty];
  let firingCount = 0;

  // Count currently firing enemies
  for (const e of state.enemies) {
    if (e.alive && !e.dying && e.shootTimer < 200) firingCount++;
  }

  for (const e of state.enemies) {
    if (!e.alive) {
      e.respawnTimer -= dt;
      if (e.respawnTimer <= 0) {
        respawnEnemy(state, charIdx, e);
      }
      continue;
    }
    if (e.dying) {
      e.dieTimer += dt;
      if (e.dieTimer > 500) {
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
          }
        }
        e.shootTimer = diff.enemyFireRate + Math.random() * 1000;
      }
    }

    // Respawn if far behind player
    if (e.x < state.camera.x - W * 0.5) {
      respawnEnemy(state, charIdx, e);
    }
  }

  // Player collision with enemies — push apart along the least-penetrating axis
  for (const e of state.enemies) {
    if (!e.alive || e.dying) continue;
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

  // Player projectiles - auto-target nearest enemy
  if (keys['Space'] || touchState.fire) {
    if (!state._lastFire || Date.now() - state._lastFire > 400) {
      const nearest = findNearestEnemy(state);
      if (nearest) {
        const dx = (nearest.x + nearest.w/2) - (p.x + p.w/2);
        const dy = (nearest.y + nearest.h/2) - (p.y + p.h/2);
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
  }

  // Update player projectiles
  for (let i = state.projectiles.length - 1; i >= 0; i--) {
    const proj = state.projectiles[i];
    proj.x += proj.vx;
    proj.y += proj.vy;

    // Check hit enemy
    let hit = false;
    for (const e of state.enemies) {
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
    if (hit || proj.x < state.camera.x - 50 || proj.x > state.camera.x + W + 50 || proj.y < -50 || proj.y > H + 50) {
      state.projectiles.splice(i, 1);
    }
  }

  // Update enemy projectiles
  for (let i = state.enemyProjectiles.length - 1; i >= 0; i--) {
    const proj = state.enemyProjectiles[i];
    proj.x += proj.vx;
    proj.y += proj.vy;

    // Check hit player
    if (!p.dying && !p.invincible && aabbCheck(proj, { x: p.x, y: p.y, w: p.w, h: p.h })) {
      p.dying = true;
      p.dieTimer = 0;
      p.blinking = true;
      p.blinkTimer = 0;
      spawnBurst(p.x + p.w / 2, p.y + p.h / 2, '#e94560', 14);
      state.enemyProjectiles.splice(i, 1);
      continue;
    }

    // Remove if off viewport
    if (proj.x < state.camera.x - 100 || proj.x > state.camera.x + W + 100 || proj.y < -100 || proj.y > H + 100) {
      state.enemyProjectiles.splice(i, 1);
    }
  }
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

function switchCharacter(idx) {
  if (completed[idx]) return;
  currentChar = idx;
  particles = [];
  updateCharacterBar();
  updateScoreDisplay();
  startHints();
}

function updateScoreDisplay() {
  document.getElementById('score-value').textContent = scores[currentChar];
}

// --- Hint bar (rotating tips at the bottom of the screen) ---
const CONTROL_HINT = 'Move: arrow keys or WASD — hold SHIFT to run! Fire with SPACE. On mobile use the on-screen buttons.';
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
let hintIdx = 0;
let hintTimer = null;

function hintText() {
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
      hintIdx = (hintIdx + 1) % (1 + (CHAR_HINTS[currentChar] || []).length);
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
    keys[e.code] = true;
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

  if (gameState === 'gameplay') {
    const state = charGameStates[currentChar];
    updatePlayer(state, dt);
    updateEnemies(state, currentChar, dt, time);
    updateProjectiles(state, dt);
    updateCamera(state);
    spawnAmbient(state);
    updateParticles(dt);
    render(time);
  } else if (gameState === 'endgame') {
    renderEndgame(time);
  }

  animFrame = requestAnimationFrame(gameLoop);
}

function render(time) {
  const state = charGameStates[currentChar];
  const cam = state.camera;

  ctx.clearRect(0, 0, W, H);
  drawBackground(currentChar, cam);
  drawDecorations(currentChar, cam);
  drawTarget(currentChar, cam, time);
  drawParticles(cam);

  // Draw enemies
  for (const e of state.enemies) {
    drawEnemy(currentChar, cam, e, time);
    if (e.alive && !e.dying && e.scared > 0) {
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 14px Arial';
      ctx.textAlign = 'center';
      ctx.fillText('!', e.x + e.w / 2 - cam.x, e.y - cam.y - 6);
    }
  }

  // Draw Györgyi (Attis rescue) — animated car
  if (currentChar === 2 && state.gyorgyi.active) {
    const g = state.gyorgyi;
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

    // Györgyi's head inside the cabin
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
    ctx.fillText('GYÖRGYI!', gx + 48, bodyY - 22);
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  // Draw player
  drawPlayer(currentChar, cam, time);

  // Draw projectiles
  for (const proj of state.projectiles) {
    drawProjectile(proj, cam);
  }
  for (const proj of state.enemyProjectiles) {
    drawEnemyProjectile(proj, cam);
  }
}

// --- End Game Sequence ---
// --- End Game Sequence (rendered on the canvas with the real game characters) ---
let endState = null;

function startEndGame() {
  gameState = 'endgame';
  stopHints();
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
      { walkPhase: 0, moving: false, facing: i % 2 === 0 ? 1 : -1, time: time });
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

// --- Screens ---
function showScreen(name) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  const el = document.getElementById(name + '-screen');
  if (el) el.classList.add('active');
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
  for (let i = 0; i < 6; i++) {
    LEVELS[i].target = { x: 4600, y: gy - targetDefs[i].h, w: targetDefs[i].w, h: targetDefs[i].h };
    // Keep live game states in sync when the window is resized mid-game
    if (charGameStates[i]) {
      charGameStates[i].target.x = LEVELS[i].target.x;
      charGameStates[i].target.y = LEVELS[i].target.y;
      charGameStates[i].target.w = LEVELS[i].target.w;
      charGameStates[i].target.h = LEVELS[i].target.h;
    }
  }
  if (!levelsInited) {
    LEVELS[0].decorations = generateCityDecorations();
    LEVELS[1].decorations = generateForestDecorations();
    LEVELS[2].decorations = generateResidentialDecorations();
    LEVELS[3].decorations = generateFactoryDecorations();
    LEVELS[4].decorations = generateSwissDecorations();
    LEVELS[5].decorations = generateServerDecorations();
    levelsInited = true;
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
