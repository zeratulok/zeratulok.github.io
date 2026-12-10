(function(){
'use strict';

window._CSIGA = window._CSIGA || {};
var g = window._CSIGA;

/* --- Configuration --- */
g.CFG = {
  difficulty: 'beginner',
  maxEnemies: { beginner: 3, intermediate: 4, expert: 5 },
  projectileSpeed: { beginner: 6, intermediate: 8, expert: 12 },
  respawnTime: 3,
  maxFiring: { beginner: 1, intermediate: 1, expert: 2 }
};

g.CHARS = [
  { id:'adriano', name:'Adriano', emoji:'🏙️', desc:'Szeged Supermarket', color:'#e74c3c', weaponEmoji:'🐌' },
  { id:'pali',    name:'Pali',    emoji:'🌲', desc:'Forest House',        color:'#2ecc71', weaponEmoji:'💨' },
  { id:'attis',   name:'Attis',   emoji:'💪', desc:'Residential Flat',    color:'#3498db', weaponEmoji:'👕' },
  { id:'gyurka',  name:'Gyurka',  emoji:'🔧', desc:'Mercedes Factory',    color:'#f39c12', weaponEmoji:'🔩' },
  { id:'miki',    name:'Miki',    emoji:'🏔️', desc:'Swiss Garage',        color:'#9b59b6', weaponEmoji:'💵' },
  { id:'sanyi',   name:'Sanyi',   emoji:'💻', desc:'Data Centre',         color:'#1abc9c', weaponEmoji:'01' }
];

g.LEVELS = [
  { bg:'#87CEEB', ground:'#c2b280', worldW:900,
    buildings:[{x:80,w:80,h:160,c:'#d4a76a'},{x:250,w:65,h:240,c:'#b8860b'},{x:430,w:95,h:150,c:'#c0392b'}],
    shopX:1200,shopW:100 },
  { bg:'#228B22', ground:'#5a4a32', worldW:900,
    trees:[{x:40,h:210},{x:120,h:250},{x:260,h:220},{x:420,h:240}],
    houseX:1150,houseW:120 },
  { bg:'#a8d8ea', ground:'#808080', worldW:1000,
    flats:[{x:120,w:120,h:200,c:'#ecf0f1'},{x:340,w:110,h:240,c:'#bdc3c7'}],
    flatX:1300,flatW:110 },
  { bg:'#607d8b', ground:'#37474f', worldW:1100,
    machines:[{x:80,w:75,h:150,c:'#546e7a'},{x:280,w:90,h:130,c:'#78909c'}],
    officeX:1400,officeW:130 },
  { bg:'#87CEEB', ground:'#f5f5dc', worldW:1200,
    mountains:[{x:240,w:200,h:150},{x:640,w:250,h:180}],
    garageX:1550,garageW:140 },
  { bg:'#1a1a2e', ground:'#2d2d44', worldW:900,
    servers:[{x:80,w:60,h:110,c:'#16213e'},{x:280,w:70,h:120,c:'#0f3460'}],
    mainframeX:1200,mainframeW:150 }
];

/* --- State --- */
g.state = 'intro'; g.charIdx = 0; g.selectedCharOnIntro = 0;
g.scores = [0,0,0,0,0,0]; g.completed = new Array(6).fill(false);
g.player = null; g.enemies = []; g.pProjectiles = []; g.eProjectiles = [];
g.keys = {};
g.animFrame = null;
g.missionDone = false; g.missionTimer = 0;

// Shooting cooldown (frames remaining before next shot allowed)
g.fireCooldown = 0;

var _canvas, _ctx;

/* --- Canvas setup --- */
function setupCanvas() {
  if (!g) return false;
  var raw = document.getElementById('game-canvas');
  if (!raw) return false;
  var container = raw.parentElement;
  var rect = container ? container.getBoundingClientRect() : {width:0,height:0};

  if (rect.width === 0 || rect.height === 0) {
    rect = { width: window.innerWidth, height: Math.max(window.innerHeight - 60, 400) };
  }

  _canvas = raw;
  _ctx = _canvas.getContext('2d');
  if (!_ctx) return false;

  g.W = Math.floor(rect.width);
  g.H = Math.floor(rect.height);
  if (g.W < 100) g.W = 800;
  if (g.H < 100) g.H = 500;

  _canvas.width = g.W;
  _canvas.height = g.H;

  g.camX = 0; g.camY = 0; g.canvas = _canvas; g.ctx = _ctx;
  return true;
}

/* --- UI helpers --- */
function buildCharBar() {
  var bar = document.getElementById('char-bar'); if (!bar) return;
  bar.innerHTML = '';
  g.CHARS.forEach(function(c, i) {
    var d = document.createElement('div');
    d.className = 'char-avatar';
    if (g.completed[i]) {
      d.classList.add('completed');
      d.style.background = 'rgba(100,100,100,.3)';
      d.innerHTML = '<span class="avemoji">' + c.emoji + '</span><span>' + c.name + '</span><span style="font-size:9px;color:#4caf50">Mission Complete</span>';
    } else {
      if (i === g.charIdx && g.state === 'play') d.classList.add('active');
      d.style.background = c.color + '22';
      d.innerHTML = '<span class="avemoji">' + c.emoji + '</span><span>' + c.name + '</span>';
      (function(si) {
        d.onclick = function() { if (g.state === 'play') switchCharacter(si); };
      })(i);
    }
    bar.appendChild(d);
  });
  updateScore();
}

function updateScore() {
  var el = document.getElementById('score-display');
  if (el) el.textContent = 'Score: ' + g.scores[g.charIdx];
}

function showScreen(name) {
  ['intro-screen','diff-screen','game-screen','end-screen'].forEach(function(id) {
    var el = document.getElementById(id);
    if (el) el.style.display = 'none';
  });
  var target = document.getElementById(name + '-screen');
  if (target) target.style.display = 'flex';
}

/* --- Player --- */
function resetPlayer() {
  g.player = {
    x: 50, y: Math.floor(g.H * 0.72), w: 32, h: 40, speed: 5,
    hitTimer: 0, invuln: 30, // Shortened invulnerability for smoother start
    emoji: g.CHARS[g.charIdx].emoji
  };
  g.camX = 0; g.camY = 0;
}

function switchCharacter(idx) {
  if (g.completed[idx] || g.state !== 'play') return;
  stopGame();
  g.charIdx = idx;
  g.enemies = []; g.pProjectiles = []; g.eProjectiles = [];
  g.missionDone = false;
  g.fireCooldown = 0;
  buildCharBar();
  startLevel();
}

function updatePlayer() {
  if (g.missionDone || g.state !== 'play' || !g.player) return;

  var p = g.player;

  // Handle death/respawn delay - DO NOT MOVE DURING DEATH
  if (p.hitTimer > 0) {
    p.hitTimer--;
    if (p.invuln > 0) p.invuln--;
    // When invulnerability ends, reset to start
    if (p.hitTimer <= 0) {
      p.x = 50; p.y = Math.floor(g.H * 0.72);
      g.camX = 0; g.camY = 0;
    }
    return;
  }

  // Movement
  if (g.keys['ArrowLeft']) p.x -= p.speed;
  if (g.keys['ArrowRight']) p.x += p.speed;
  if (g.keys['ArrowUp'])   p.y -= p.speed;
  if (g.keys['ArrowDown']) p.y += p.speed;

  var L = g.LEVELS[g.charIdx];
  var groundY = Math.floor(g.H * 0.72) - p.h;

  // Determine max X based on world width or goal position, whichever is larger
  var targets = [L.shopX, L.houseX, L.flatX, L.officeX, L.garageX, L.mainframeX];
  var maxX = Math.max(L.worldW, (targets[g.charIdx] || 0) + 150) - p.w;

  // Clamp movement to level bounds and keep player on screen
  if (p.x < 0) p.x = 0;
  if (p.x > maxX) p.x = maxX;
  if (p.y < 0) p.y = 0;
  if (p.y > groundY) p.y = groundY;

  // Camera Scroll Logic (smooth follow)
  g.camX += (p.x - g.W * 0.35 - g.camX) * 0.1;
  g.camY += (p.y - g.H * 0.4 - g.camY) * 0.08;

  // Clamp camera - FIXED: Ensure we can scroll to the full world width including goals
  var maxCamX = Math.max(L.worldW, L.shopX, L.houseX, L.flatX, L.officeX, L.garageX, L.mainframeX) - g.W;
  
  // Make sure we don't clamp to a negative value
  if (maxCamX < 0) maxCamX = 0;
  
  g.camX = Math.max(0, Math.min(g.camX, maxCamX));
  g.camY = Math.max(-50, Math.min(g.camY, g.H * 0.2));

  if (!g.missionDone) checkMission();
}

/* --- Enemies --- */
function updateEnemies() {
  // Stop ALL updates when mission is complete
  if (g.missionDone || g.state !== 'play') return;
  if (!_ctx) return;

  var limit = g.CFG.maxEnemies[g.CFG.difficulty];

  while (g.enemies.length < limit) spawnEnemy();

  // Track how many enemies are allowed to fire this frame
  var firingCount = 0;
  var maxFire = g.CFG.maxFiring[g.CFG.difficulty];

  g.enemies.forEach(function(en) {
    if (!en.alive || g.missionDone) return;

    // Only move if in visible viewport (or slightly beyond)
    var screenLeft = g.camX - 100;
    var screenRight = g.camX + g.W + 100;
    if (en.x + en.w < screenLeft || en.x > screenRight) {
      // Out of view — move toward player slowly
      var dx = g.player.x - en.x;
      if (Math.abs(dx) > 50) en.x += Math.sign(dx) * en.speed * 0.3;
      return;
    }

    if (en.type === 'house_ant' || en.flying) {
      // Patrol back and forth
      en.x += en.dir * en.speed;
      if (en.flying) {
        en.y += Math.sin(Date.now() / 500 + en.x) * 0.3;
      } else {
        en.y = g.H * 0.72 - en.h + 15;
      }
    } else {
      var dx = g.player.x - en.x, dy = g.player.y - en.y;
      var dist = Math.sqrt(dx*dx + dy*dy) || 1;

      if (dist < g.W * 0.9) {
        var spd = en.speed * (dist < 200 ? 1.5 : 1);
        if (Math.abs(dx) > Math.abs(dy)) en.x += (dx > 0 ? 1 : -1) * spd;
        else en.y += (dy > 0 ? 1 : -1) * spd;
      }

      // Clamp non-flying to ground
      en.y = Math.min(en.y, g.H * 0.72 - en.h + 15);
    }

    // Shooting logic
    if (firingCount < maxFire) {
      var pDist = Math.abs(g.player.x - en.x) + Math.abs(g.player.y - en.y);
      if (pDist < 400 && Math.random() < 0.015) {
        shootEnemy(en);
        firingCount++;
      }
    }
  });


  // Attis Special Behavior: Györgyi drives away women
  if (g.charIdx === 2) {
    for (var gi = g.enemies.length - 1; gi >= 0; gi--) {
      var w = g.enemies[gi];
      if (w.type === 'woman' && w.alive) {
        var dist = Math.abs(g.player.x + g.player.w/2 - (w.x + w.w/2));
        if (dist < 40) { 
          w.alive = false; // Györgyi drives her away
        }
      }
    }
  }
  hitCheck();
}

function spawnEnemy() {
  var L = g.LEVELS[g.charIdx];
  var types;
  switch(g.charIdx) {
    case 0: types=['shopper']; break; // Adriano
    case 1: types=['house_ant','worker']; break; // Pali - ants & workers
    case 2: types=['woman','colleague']; break; // Attis
    case 3: types=['worker','robot']; break; // Gyurka
    case 4: types=['flyer_toblerone','flyer_whiskey','shopper']; break; // Miki
    case 5: types=['colleague','robot']; break; // Sanyi
    default: types=['shopper'];
  }

  var type = types[Math.floor(Math.random() * types.length)];

  // Spawn in visible area only, ahead or near player
  
  var spawnX;
  do {
    spawnX = g.player.x + (Math.random() - 0.3) * Math.min(g.W * 0.8, L.worldW * 0.5);
  } while (g.player && Math.abs(spawnX - g.player.x) < 200); // Keep safe distance from player
  
  spawnX = Math.max(20, Math.min(spawnX, L.worldW - 40));

  var en = {x: spawnX, y: g.H * 0.6, alive: true, type: type};

  if (type === 'shopper') Object.assign(en, {w:30,h:38,speed:2.0,emoji:'👤'});
  else if (type === 'house_ant') Object.assign(en,{w:24,h:26,speed:1.8,dir:-1,flying:false,emoji:'🐜'});
  else if (type === 'woman') Object.assign(en,{w:26,h:34,speed:1.2,emoji:'💃'});
  else if (type === 'worker') Object.assign(en,{w:30,h:38,speed:1.8,emoji:'👷'});
  else if (type === 'flyer_toblerone') Object.assign(en,{w:28,h:24,speed:2.5,dir:1,flying:true,y:g.H*0.3+Math.random()*g.H*0.2,emoji:'🍫'});
  else if (type === 'flyer_whiskey') Object.assign(en,{w:20,h:30,speed:3.0,dir:-1,flying:true,y:g.H*0.2+Math.random()*g.H*0.3,emoji:'🥃'});
  else if (type === 'colleague') Object.assign(en,{w:28,h:36,speed:2.0,emoji:'👔'});
  else if (type === 'robot') Object.assign(en,{w:32,h:40,speed:1.5,flying:true,y:g.H*0.25+Math.random()*g.H*0.25,emoji:'🤖'});
  else Object.assign(en,{w:30,h:36,speed:2.0,emoji:'👾'});

  g.enemies.push(en);
}

function shootEnemy(en) {
  if (!g.player || en.type === 'house_ant') return;
  var dx = g.player.x - en.x, dy = g.player.y - en.y;
  var dist = Math.sqrt(dx*dx + dy*dy) || 1;
  var dev = (Math.random() * 2 - 1) * 0.5;
  var vx = (dx / dist) * 4 + dev;
  var vy = (dy / dist) * 4 + dev;
  g.eProjectiles.push({x:en.x, y:en.y+10, vx:vx, vy:vy, w:12, h:12, lifespan:300, emoji:'🔥'});
}

/* --- Player projectiles & Collision --- */
function fireProjectile() {
  if (g.state !== 'play' || !g.player || g.fireCooldown > 0) return;

  var nearest = null, minD = Infinity;
  g.enemies.forEach(function(e){
    if (!e.alive) return;
    var dx = e.x - g.player.x;
    var dy = (e.y + e.h/2) - (g.player.y + g.player.h);
    var d = Math.sqrt(dx*dx + dy*dy);
    if (d < minD) { minD = d; nearest = e; }
  });

  if (!nearest || minD > g.W * 1.5) return;

  var dx = nearest.x - g.player.x;
  var dy = (nearest.y + nearest.h/2) - (g.player.y + g.player.h);
  var dist = Math.sqrt(dx*dx + dy*dy) || 1;
  var spd = g.CFG.projectileSpeed[g.CFG.difficulty];

  g.pProjectiles.push({
    x: g.player.x + g.player.w/2,
    y: g.player.y + g.player.h/2,
    vx: (dx/dist)*spd, vy: (dy/dist)*spd,
    w:10, h:10, lifespan:300, emoji: g.CHARS[g.charIdx].weaponEmoji
  });

  // Single press = one shot. Cooldown prevents rapid fire on hold.
  g.fireCooldown = 10; // frames
}

function updateProjectiles() {
  if (g.missionDone || !g.player) return;

  // Player projectiles
  g.pProjectiles = g.pProjectiles.filter(function(p) {
    if (g.state !== 'play') return false;
    p.x += p.vx; p.y += p.vy;

    if (p.lifespan-- <= 0 || p.x < g.camX - g.W*2 || p.x > g.camX + g.W*2 || p.y < -50 || p.y > g.H+50) return false;

    for (var i = g.enemies.length-1; i >= 0; i--) {
      var e = g.enemies[i];
      if (!e.alive) continue;

      if (p.x + p.w > e.x && p.x < e.x + e.w && p.y + p.h > e.y && p.y < e.y + e.h) {
        e.alive = false; // Mark dead immediately — don't remove from array yet
        g.scores[g.charIdx]++;
        updateScore();

        // Respawn after 3 seconds in visible area
        setTimeout(function() {
          if (g.state === 'play' && !g.missionDone) spawnEnemy();
        }, g.CFG.respawnTime * 1000);
        return false;
      }
    }
    return true;
  });

  // Clean up dead enemies from array periodically
  if (g.pProjectiles.length > 0 || Math.random() < 0.01) {
    g.enemies = g.enemies.filter(function(e){ return e.alive; });
  }

  // Enemy projectiles
  g.eProjectiles = g.eProjectiles.filter(function(p) {
    if (g.state !== 'play') return false;
    p.x += p.vx; p.y += p.vy;

    if (p.lifespan-- <= 0 || p.x < g.camX - g.W*2 || p.x > g.camX + g.W*2 || p.y < -50 || p.y > g.H+50) return false;

    if (g.player.invuln <= 0 &&
        p.x + p.w > g.player.x && p.x < g.player.x + g.player.w &&
        p.y + p.h > g.player.y && p.y < g.player.y + g.player.h) {
      g.player.hitTimer = 60;
      g.player.invuln = 180;
      return false;
    }
    return true;
  });
}

/* --- Collision: player vs enemies (AABB) --- */
function hitCheck() {
  if (!g.player || !g.enemies.length) return;

  for (var i = g.enemies.length-1; i >= 0; i--) {
    var e = g.enemies[i];
    if (!e.alive || g.player.invuln > 0) continue;

    if (g.player.x < e.x + e.w &&
        g.player.x + g.player.w > e.x &&
        g.player.y < e.y + e.h &&
        g.player.y + g.player.h > e.y) {
      g.player.hitTimer = 60;
      g.player.invuln = 180;
    }
  }
}

/* --- Mission --- */
function checkMission() {
  if (g.missionDone || g.state !== 'play') return;
  var L = g.LEVELS[g.charIdx];

  var targets = [
    [L.shopX,   L.shopW],
    [L.houseX,  L.houseW],
    [L.flatX,   L.flatW],
    [L.officeX, L.officeW],
    [L.garageX, L.garageW],
    [L.mainframeX, L.mainframeW]
  ];

  var t = targets[g.charIdx];
  if (t) {
    var tx = t[0], tw = t[1];
    // AABB check for mission goal — player touches target rectangle
    if (g.player.x + g.player.w >= tx && g.player.x <= tx + tw) {
      completeMission();
    }
  }
}

function completeMission() {
  g.missionDone = true;
  g.completed[g.charIdx] = true;
  g.missionTimer = 180;

  document.getElementById('mission-title').textContent = g.CHARS[g.charIdx].name + ' Complete!';
  document.getElementById('mission-subtitle').textContent = 'Reached their goal!';
  document.getElementById('mission-overlay').style.display = 'flex';

  buildCharBar();

  // If all missions complete, show end screen
  if (g.completed.every(function(c){ return c; })) {
    setTimeout(function() { window._CSIGA.showEndGame(); }, 2500);
  }
}

/* --- Game loop --- */
/* --- Game loop --- */
function gameLoop() {
  if (g.state !== 'play') return;

  if (g.fireCooldown > 0) g.fireCooldown--;

  if (!g.missionDone) {
    updatePlayer();
    hitCheck();
    updateEnemies();
    updateProjectiles();
  } else {
    // Pause logic but keep loop alive for timers/overlays
    g.missionTimer--;
    if (g.missionTimer <= 0) {
      document.getElementById('mission-overlay').style.display = 'none';
    }
  }

  if (!_ctx) return;

  _ctx.clearRect(0, 0, g.W, g.H);
  
  g.ctx.save();
  _ctx.translate(-g.camX, -g.camY);
  drawBackground(); // Uses camX for parallax correctly inside translation context

  drawTarget();
  drawPlayer();
  drawEnemies();
  drawProjectiles();
  _ctx.restore();

  g.animFrame = requestAnimationFrame(gameLoop);
}
/* --- Start / Stop --- */
function stopGame() {
  if (g.animFrame) { cancelAnimationFrame(g.animFrame); g.animFrame = null; }
}

function startGame(diff) {
  showScreen('game');
  g.state = 'play'; 

  setTimeout(function(){
    setupCanvas();
    resize();

    stopGame();

    g.CFG.difficulty = diff;
    g.charIdx = g.selectedCharOnIntro;
    g.scores = [0,0,0,0,0,0];
    g.completed = new Array(6).fill(false);
    g.missionDone = false;

    buildCharBar();
    startLevel();
  }, 50);
}

function startLevel() {
  if (!_ctx) setupCanvas();
  if (!g.ctx) { setTimeout(startLevel, 30); return; }

  g.enemies = []; g.pProjectiles = []; g.eProjectiles = [];
  g.camX = 0; g.camY = 0;

  resetPlayer();
  g.missionDone = false;
  g.fireCooldown = 0;
  document.getElementById('mission-overlay').style.display = 'none';

  g.animFrame = requestAnimationFrame(gameLoop);
}

/* --- Event bindings --- */
function bindEvents() {
  window.addEventListener('keydown', function(e){
    if (e.code === 'Space') { e.preventDefault(); fireProjectile(); }
    g.keys[e.code] = true;
  });
  window.addEventListener('keyup', function(e){
    g.keys[e.code] = false;
  });

  var cards = document.querySelectorAll('.char-card');
  cards.forEach(function(c, i) {
    c.onclick = function() {
      g.selectedCharOnIntro = i;
      cards.forEach(function(cc){
        cc.classList.remove('selected');
        cc.style.borderColor = 'rgba(255,204,0,.3)';
        cc.style.background = 'rgba(255,255,255,.08)';
      });
      c.classList.add('selected');
      c.style.borderColor = '#ffcc00';
      c.style.background = 'rgba(255,204,0,.2)';
    };
  });

  if (cards.length > 0) {
    cards[0].classList.add('selected');
    cards[0].style.borderColor = '#ffcc00';
    cards[0].style.background = 'rgba(255,204,0,.2)';
  }

  document.getElementById('start-btn').onclick = function(){ showScreen('diff'); };
  document.querySelectorAll('.diff-btn').forEach(function(b){
    b.onclick = function(){ startGame(b.dataset.diff); };
  });
  document.getElementById('restart-btn').onclick = function(){
    g.state = 'intro';
    if (window._CSIGA.stopPub) window._CSIGA.stopPub();
    showScreen('intro');
    buildCharBar();
    var cc = document.querySelectorAll('.char-card');
    cc.forEach(function(c){ c.style.borderColor = ''; c.style.background = ''; c.classList.remove('selected'); });
    if (cc.length > 0) { cc[0].classList.add('selected'); cc[0].style.borderColor = '#ffcc00'; cc[0].style.background = 'rgba(255,204,0,.2)'; }
  };
}

function init() {
  g.state = 'intro';
  setupCanvas();
  resize();
  showScreen('intro');
  bindEvents();
  buildCharBar();
  updateScore();
}

function resize() {
  if (!_canvas || !g.ctx) return;
  var container = _canvas.parentElement;
  var rect = container ? container.getBoundingClientRect() : {width:0,height:0};
  if (rect.width === 0 || rect.height === 0) return;
  g.W = Math.floor(rect.width);
  g.H = Math.floor(rect.height);
  _canvas.width = g.W;
  _canvas.height = g.H;
  if (g.player) { g.player.y = Math.min(g.player.y, g.H * 0.72 - g.player.h); }
}

window.addEventListener('resize', function() { resize(); });

function setupMobile() {
  var map = [['btn-left','ArrowLeft'],['btn-right','ArrowRight'], ['btn-up','ArrowUp'],['btn-down','ArrowDown']];
  map.forEach(function(p) {
    var id = p[0], key = p[1];
    var b = document.getElementById(id); if (!b) return;
    b.addEventListener('touchstart', function(e){ e.preventDefault(); g.keys[key] = true; }, {passive:false});
    b.addEventListener('touchend',   function(e){ e.preventDefault(); g.keys[key] = false;}, {passive:false});
  });
  var fb = document.getElementById('fire-btn');
  if (fb) { fb.addEventListener('touchstart', function(e){ e.preventDefault(); fireProjectile(); }, {passive:false}); }
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();

window._CSIGA.showScreen      = showScreen;
window._CSIGA.startGame       = startGame;
window._CSIGA.startLevel      = startLevel;
window._CSIGA.buildCharBar    = buildCharBar;
window._CSIGA.updateScore     = updateScore;
})();
