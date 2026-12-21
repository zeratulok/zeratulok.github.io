/* game.js — the CSIGA engine: state machine, movement, camera, enemy AI,
   projectiles, collision, scoring, mission completion and rendering. */
(function (global) {
  'use strict';

  const U = global.CSIGA.U;
  const S = global.CSIGA.Sprites;
  const LVL = global.CSIGA.Levels;

  /* ---------------- tuning ---------------- */

  const DIFFICULTY = {
    beginner:     { enemies: 3, projSpeed: 240, maxFiring: 1, fireMin: 2.4, fireMax: 4.2, enemySpeed: 78,  playerSpeed: 235 },
    intermediate: { enemies: 4, projSpeed: 340, maxFiring: 1, fireMin: 1.7, fireMax: 3.0, enemySpeed: 100, playerSpeed: 248 },
    expert:       { enemies: 5, projSpeed: 450, maxFiring: 2, fireMin: 1.1, fireMax: 2.2, enemySpeed: 126, playerSpeed: 262 }
  };

  const PLAYER = {
    boxW: 44, boxH: 78,
    verticalFactor: 0.72,
    fireCooldown: 0.26,
    projSpeed: 640,
    targetRange: 1000,
    respawnGrace: 3.0,
    enemyRespawnDelay: 3.0,
    deathDuration: 1.25,
    behindMargin: 160
  };

  const ENEMY_SPEC = {
    shopper:   { h: 96, bw: 44, bh: 80, speed: 1.00 },
    ant:       { h: 34, bw: 34, bh: 26, speed: 1.35 },
    woman:     { h: 96, bw: 42, bh: 82, speed: 1.05 },
    worker:    { h: 96, bw: 44, bh: 80, speed: 0.95 },
    colleague: { h: 96, bw: 44, bh: 80, speed: 1.00 },
    robot:     { h: 92, bw: 46, bh: 78, speed: 0.85 },
    toblerone: { h: 46, bw: 44, bh: 40, speed: 1.10, fly: true },
    whiskey:   { h: 46, bw: 40, bh: 40, speed: 1.00, fly: true }
  };

  const WOMAN_COLORS = ['#ff4d8d', '#ff7a45', '#4dc9ff', '#b06cff'];
  const WOMAN_HAIR = ['#f0c86a', '#3a2418', '#c96a2c', '#e8e2d2'];

  /* ---------------- state ---------------- */

  const Game = {
    state: 'intro',            // intro | difficulty | playing | endgame
    difficulty: 'beginner',
    characters: Object.create(null),
    active: 'adriano',
    cam: { x: 0, y: 0 },
    view: { w: 960, h: 600 },
    time: 0,
    canvas: null,
    ctx: null,
    input: { left: false, right: false, up: false, down: false, fire: false, touchX: 0, touchY: 0, touchActive: false },
    bannerTimer: 0,
    noteTimer: 0,
    lastTs: 0,
    running: false
  };

  /* ---------------- DOM ---------------- */

  const dom = {};

  function cacheDom() {
    dom.canvas = document.getElementById('game-canvas');
    dom.intro = document.getElementById('intro-screen');
    dom.difficulty = document.getElementById('difficulty-screen');
    dom.hud = document.getElementById('hud');
    dom.touch = document.getElementById('touch-controls');
    dom.charBar = document.getElementById('character-bar');
    dom.scoreChar = document.getElementById('score-character');
    dom.scoreValue = document.getElementById('score-value');
    dom.objective = document.getElementById('objective-text');
    dom.banner = document.getElementById('mission-banner');
    dom.note = document.getElementById('respawn-note');
    dom.endgame = document.getElementById('endgame-ui');
    dom.dpad = document.getElementById('dpad');
    dom.dpadKnob = document.getElementById('dpad-knob');
    dom.fireBtn = document.getElementById('fire-btn');
    dom.ctx = dom.canvas.getContext('2d');
  }

  function isMobileLayout() {
    return document.documentElement.classList.contains('mobile-view');
  }

  function syncMobileLayout() {
    const mobile = isMobileLayout() || window.innerWidth <= 820;
    document.documentElement.classList.toggle('mobile-view', mobile);
    if (dom.touch) dom.touch.classList.toggle('hidden', !(mobile && Game.state === 'playing'));
  }

  function showScreen(name) {
    dom.intro.classList.toggle('active', name === 'intro');
    dom.difficulty.classList.toggle('active', name === 'difficulty');
    dom.hud.classList.toggle('hidden', name !== 'playing');
    // the end-game card is revealed by the end-game scene itself (scene 2)
    dom.endgame.classList.add('hidden');
    syncMobileLayout();
  }

  /* ---------------- character state ---------------- */

  function makeCharacter(key) {
    const level = LVL.LEVELS[key];
    return {
      key,
      level,
      score: 0,
      completed: false,
      completedAt: 0,
      player: {
        x: level.spawn.x, y: level.spawn.y,
        facing: 1, walk: 0,
        state: 'alive',        // alive | dying
        deathT: 0,
        grace: 0,
        fireCd: 0,
        moving: false
      },
      enemies: [],
      pending: [],             // waiting to respawn
      projectiles: [],
      enemyProjectiles: [],
      fx: [],
      gyorgyi: null,
      spawnCursor: 0,
      noTopUp: false          // set by the headless self-test to isolate a single enemy
    };
  }

  function character(key) {
    if (!Game.characters[key]) Game.characters[key] = makeCharacter(key);
    return Game.characters[key];
  }

  function playerBox(p) {
    return { x: p.x - PLAYER.boxW / 2, y: p.y - PLAYER.boxH, w: PLAYER.boxW, h: PLAYER.boxH };
  }

  function enemyBox(e) {
    return { x: e.x - e.bw / 2, y: e.y - e.bh, w: e.bw, h: e.bh };
  }

  /* ---------------- spawning ---------------- */

  function makeEnemy(cs, type, x, y) {
    const spec = ENEMY_SPEC[type] || ENEMY_SPEC.shopper;
    return {
      type,
      x, y,
      bw: spec.bw, bh: spec.bh, h: spec.h,
      fly: !!spec.fly,
      facing: -1,
      walkPhase: Math.random() * 6,
      speedFactor: spec.speed,
      homeX: x,
      homeY: y,
      mode: pickMode(cs, type),
      alive: true,
      alpha: 1,
      spin: 0,
      fireCd: U.rand(0.8, 2.4),
      firingUntil: 0,
      color: U.pick(WOMAN_COLORS),
      hair: U.pick(WOMAN_HAIR),
      askTimer: U.rand(2, 6)
    };
  }

  function pickMode(cs, type) {
    if (cs.key === 'pali') return Math.random() < 0.5 ? 'housebound' : 'blocker';
    if (cs.key === 'attis') return 'chaser';
    if (cs.key === 'miki') return 'flyer';
    if (cs.key === 'sanyi') return type === 'robot' ? 'chaser' : 'blocker';
    return 'blocker';
  }

  /* Choose a spawn point inside the visible gameplay area, ahead of the player
     whenever there is room (used for both respawns and "fell behind" relocations). */
  function spawnPointInView(cs, minDistance) {
    const lv = cs.level;
    const p = cs.player;

    // Candidate band: strictly inside the visible gameplay area whenever it can
    // hold a spawn at all, so respawns and relocations are always on screen.
    let lo = Game.cam.x + 70;
    let hi = Game.cam.x + Game.view.w - 70;
    if (hi - lo < 200) {                    // viewport too narrow: use the ground round the player
      lo = Math.max(40, p.x - 220);
      hi = Math.min(lv.width - 40, p.x + 260);
    }
    lo = U.clamp(lo, 40, Math.max(40, lv.width - 40));
    hi = U.clamp(hi, lo, Math.max(40, lv.width - 40));

    let best = null;
    let bestScore = -Infinity;

    for (let attempt = 0; attempt < 24; attempt++) {
      const ahead = Math.random() < 0.75;
      let a, b;
      if (ahead) { a = Math.max(lo, p.x + 180); b = hi; }
      else       { a = lo; b = Math.min(hi, p.x - 180); }
      if (b - a < 40) { a = lo; b = hi; }   // no room on that side: anywhere in view
      const x = U.rand(a, b);
      const y = U.rand(lv.floorTop + 40, lv.floorBottom - 20);
      const d = U.dist(x, y, p.x, p.y);
      if (d < (minDistance || 220)) continue;
      const score = (ahead ? 300 : 0) - Math.abs(d - 420);
      if (score > bestScore) { bestScore = score; best = { x, y }; }
    }
    if (best) return best;
    return {
      x: U.clamp(p.x + 300, lo, hi),
      y: U.clamp(p.y, lv.floorTop + 40, lv.floorBottom - 20)
    };
  }

  function spawnEnemyInView(cs, type) {
    const pt = spawnPointInView(cs, 240);
    const e = makeEnemy(cs, type, pt.x, pt.y);
    cs.enemies.push(e);
    return e;
  }

  function seedEnemies(cs) {
    const diff = DIFFICULTY[Game.difficulty];
    const lv = cs.level;
    cs.enemies.length = 0;
    cs.seeded = true;
    for (let i = 0; i < diff.enemies; i++) {
      const type = lv.enemyTypes[i % lv.enemyTypes.length];
      // spread the first wave across the stage so the objective needs exploration
      const x = U.clamp(520 + i * ((lv.width - 900) / Math.max(1, diff.enemies - 1)) + U.rand(-120, 120), 200, lv.width - 200);
      const y = U.rand(lv.floorTop + 60, lv.floorBottom - 40);
      cs.enemies.push(makeEnemy(cs, type, x, y));
    }
  }

  /* ---------------- player actions ---------------- */

  function nearestEnemy(cs, maxDist) {
    const p = cs.player;
    let best = null;
    let bestD = maxDist || PLAYER.targetRange;
    for (let i = 0; i < cs.enemies.length; i++) {
      const e = cs.enemies[i];
      if (!e.alive) continue;
      const d = U.dist(e.x, e.y - e.bh / 2, p.x, p.y - PLAYER.boxH / 2);
      if (d < bestD) { bestD = d; best = e; }
    }
    return best;
  }

  function fireWeapon(cs) {
    const p = cs.player;
    if (p.state !== 'alive' || p.fireCd > 0) return false;
    p.fireCd = PLAYER.fireCooldown;

    const originX = p.x + p.facing * 18;
    const originY = p.y - PLAYER.boxH * 0.62;
    const target = nearestEnemy(cs, PLAYER.targetRange);

    let angle;
    if (target) {
      angle = Math.atan2((target.y - target.bh / 2) - originY, target.x - originX);
      p.facing = Math.cos(angle) >= 0 ? 1 : -1;
    } else {
      angle = p.facing === 1 ? 0 : Math.PI;
    }

    cs.projectiles.push({
      kind: S.CHARACTER_META[cs.key].weapon,
      x: originX, y: originY,
      vx: Math.cos(angle) * PLAYER.projSpeed,
      vy: Math.sin(angle) * PLAYER.projSpeed,
      angle,
      life: 2.2,
      t: 0,
      glyph: Math.random() < 0.5 ? '01' : '10',
      owner: 'player'
    });
    return true;
  }

  /* How many more enemies may fire right now (difficulty caps simultaneous firers). */
  function enemyFiringSlots(cs) {
    const diff = DIFFICULTY[Game.difficulty];
    let used = 0;
    for (let i = 0; i < cs.enemies.length; i++) {
      if (cs.enemies[i].firingUntil > Game.time) used++;
    }
    return diff.maxFiring - used;
  }

  function fireEnemyWeapon(cs, e) {
    const p = cs.player;
    const diff = DIFFICULTY[Game.difficulty];
    const ox = e.x;
    const oy = e.y - e.bh * 0.6;
    const base = Math.atan2((p.y - PLAYER.boxH / 2) - oy, p.x - ox);
    const angle = base + U.rand(-0.13, 0.13);   // slight spread keeps shots dodgeable
    cs.enemyProjectiles.push({
      kind: cs.level.enemyProjectile,
      x: ox, y: oy,
      vx: Math.cos(angle) * diff.projSpeed,
      vy: Math.sin(angle) * diff.projSpeed,
      angle,
      life: 4,
      t: 0,
      owner: 'enemy'
    });
  }

  /* ---------------- movement + collision ---------------- */

  function movePlayer(cs, dt) {
    const p = cs.player;
    const lv = cs.level;
    const diff = DIFFICULTY[Game.difficulty];
    const inp = Game.input;

    let dx = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
    let dy = (inp.down ? 1 : 0) - (inp.up ? 1 : 0);

    if (inp.touchActive) { dx = inp.touchX; dy = inp.touchY; }

    const len = Math.hypot(dx, dy);
    if (len > 1) { dx /= len; dy /= len; }

    p.moving = len > 0.01;
    if (Math.abs(dx) > 0.05) p.facing = dx > 0 ? 1 : -1;
    if (p.moving) p.walk += dt * 11; else p.walk = U.lerp(p.walk, 0, 8 * dt);

    const speed = diff.playerSpeed;
    const stepX = dx * speed * dt;
    const stepY = dy * speed * PLAYER.verticalFactor * dt;

    // sub-stepping keeps collision accurate even at high speed / long frames
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(stepX), Math.abs(stepY)) / 8));
    for (let i = 0; i < steps; i++) {
      p.x += stepX / steps;
      resolveAgainstEnemies(cs, 'x');
      p.y += stepY / steps;
      resolveAgainstEnemies(cs, 'y');
    }

    p.x = U.clamp(p.x, 40, lv.width - 40);
    p.y = U.clamp(p.y, lv.floorTop + 30, lv.floorBottom);
  }

  /* Enemies are the only solid objects: props and scenery are walk-through. */
  function resolveAgainstEnemies(cs, axis) {
    const p = cs.player;
    for (let i = 0; i < cs.enemies.length; i++) {
      const e = cs.enemies[i];
      if (!e.alive) continue;
      const pb = playerBox(p);
      const eb = enemyBox(e);
      if (!U.overlaps(pb, eb)) continue;
      const push = U.penetration(pb, eb);
      if (!push) continue;
      if (axis === 'x' && push.y !== 0) continue;
      if (axis === 'y' && push.x !== 0) continue;
      p.x += push.x;
      p.y += push.y;
    }
  }

  function moveEnemy(cs, e, dt) {
    const p = cs.player;
    const lv = cs.level;
    const diff = DIFFICULTY[Game.difficulty];
    const speed = diff.enemySpeed * e.speedFactor;

    let tx = e.homeX;
    let ty = e.homeY;

    const dToPlayer = U.dist(e.x, e.y, p.x, p.y);

    if (e.mode === 'chaser' || (e.mode === 'blocker' && dToPlayer < 430)) {
      tx = p.x; ty = p.y;
    } else if (e.mode === 'housebound') {
      tx = cs.level.target.x + cs.level.target.w / 2;
      ty = U.clamp(cs.level.target.y + cs.level.target.h * 0.6, lv.floorTop + 40, lv.floorBottom - 20);
    } else if (e.mode === 'flyer') {
      tx = p.x;
      ty = p.y - 120 + Math.sin(Game.time * 1.6 + e.homeX) * 60;
    } else {
      // patrol around the home spot
      tx = e.homeX + Math.sin(Game.time * 0.6 + e.homeX * 0.01) * 160;
      ty = e.homeY + Math.sin(Game.time * 0.4 + e.homeY * 0.02) * 60;
    }

    const dx = tx - e.x;
    const dy = ty - e.y;
    const d = Math.hypot(dx, dy) || 1;
    if (d > 6) {
      const nx = (dx / d) * speed * dt;
      const ny = (dy / d) * speed * dt * (e.fly ? 1 : PLAYER.verticalFactor + 0.2);
      const before = { x: e.x, y: e.y };
      e.x += nx;
      if (blockedByPlayer(cs, e, 'x')) e.x = before.x;
      e.y += ny;
      if (blockedByPlayer(cs, e, 'y')) e.y = before.y;
      if (Math.abs(nx) > 0.2) e.facing = nx > 0 ? 1 : -1;
      e.walkPhase += dt * (e.fly ? 9 : 8);
    }

    e.x = U.clamp(e.x, 40, lv.width - 40);
    if (e.fly) {
      e.y = U.clamp(e.y, lv.floorTop - 40, lv.floorBottom);
    } else {
      e.y = U.clamp(e.y, lv.floorTop + 30, lv.floorBottom);
    }
  }

  function blockedByPlayer(cs, e, axis) {
    const p = cs.player;
    if (p.state !== 'alive') return false;
    const eb = enemyBox(e);
    const pb = playerBox(p);
    return U.overlaps(eb, pb);
  }

  /* ---------------- projectiles ---------------- */

  function updateProjectiles(cs, dt) {
    const lv = cs.level;
    const viewLeft = Game.cam.x - 60;
    const viewRight = Game.cam.x + Game.view.w + 60;

    // player shots
    for (let i = cs.projectiles.length - 1; i >= 0; i--) {
      const pr = cs.projectiles[i];
      const px = pr.x, py = pr.y;
      pr.t += dt;
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      pr.angle += dt * 6;
      pr.life -= dt;

      let hit = false;
      for (let j = 0; j < cs.enemies.length; j++) {
        const e = cs.enemies[j];
        if (!e.alive) continue;
        if (U.segmentHitsBox(px, py, pr.x, pr.y, enemyBox(e))) {
          killEnemy(cs, e);
          hit = true;
          break;
        }
      }
      if (hit || pr.life <= 0 || pr.x < viewLeft || pr.x > viewRight || pr.y < Game.cam.y - 80 || pr.y > Game.cam.y + Game.view.h + 80) {
        cs.projectiles.splice(i, 1);
      }
    }

    // enemy shots
    const p = cs.player;
    for (let i = cs.enemyProjectiles.length - 1; i >= 0; i--) {
      const pr = cs.enemyProjectiles[i];
      // hitPlayer() empties the whole list, so an index we have not reached yet
      // may already be gone — never assume cs.enemyProjectiles[i] still exists.
      if (!pr) continue;
      const px = pr.x, py = pr.y;
      pr.t += dt;
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      pr.angle += dt * 4;
      pr.life -= dt;

      let removed = false;
      if (p.state === 'alive' && p.grace <= 0 && U.segmentHitsBox(px, py, pr.x, pr.y, playerBox(p))) {
        hitPlayer(cs);
        removed = true;
      }
      // leave the visible gameplay area -> gone immediately
      if (pr.x < viewLeft || pr.x > viewRight || pr.y < Game.cam.y - 80 || pr.y > Game.cam.y + Game.view.h + 80) removed = true;
      if (pr.life <= 0) removed = true;
      // only remove it if it is still the entry we are looking at
      if (removed && cs.enemyProjectiles[i] === pr) cs.enemyProjectiles.splice(i, 1);
    }

    // effects
    for (let i = cs.fx.length - 1; i >= 0; i--) {
      const f = cs.fx[i];
      f.t += dt;
      if (f.t >= f.dur) cs.fx.splice(i, 1);
    }
  }

  function killEnemy(cs, e) {
    e.alive = false;
    e.alpha = 1;
    e.spin = 0;
    cs.score += 1;
    cs.fx.push({ kind: 'death', type: e.type, x: e.x, y: e.y, h: e.h, facing: e.facing, t: 0, dur: 0.7 });
    cs.pending.push({ type: e.type, at: Game.time + PLAYER.enemyRespawnDelay });
  }

  function hitPlayer(cs) {
    const p = cs.player;
    if (p.state !== 'alive') return;
    p.state = 'dying';
    p.deathT = 0;
    cs.enemyProjectiles.length = 0;
    showNote('Hit! Back to the start…');
  }

  function respawnPlayer(cs) {
    const p = cs.player;
    const lv = cs.level;
    p.x = lv.spawn.x;
    p.y = lv.spawn.y;
    p.state = 'alive';
    p.deathT = 0;
    p.grace = PLAYER.respawnGrace;   // enemies may not shoot for 3 s
    p.fireCd = 0;
    cs.enemyProjectiles.length = 0;
  }

  /* ---------------- enemy lifecycle ---------------- */

  function updateEnemies(cs, dt) {
    const diff = DIFFICULTY[Game.difficulty];
    const p = cs.player;

    for (let i = cs.enemies.length - 1; i >= 0; i--) {
      const e = cs.enemies[i];

      if (!e.alive) {
        // death animation happens in fx; the slot is freed by the pending list
        cs.enemies.splice(i, 1);
        continue;
      }

      moveEnemy(cs, e, dt);

      // fell well behind the player -> respawn ahead, inside the visible area
      if (e.x < Game.cam.x - PLAYER.behindMargin || e.x > Game.cam.x + Game.view.w + PLAYER.behindMargin) {
        const pt = spawnPointInView(cs, 260);
        e.x = pt.x; e.y = pt.y; e.homeX = pt.x; e.homeY = pt.y;
        e.fireCd = Math.max(e.fireCd, 1.0);
      }

      // shooting
      e.fireCd -= dt;
      const dist = U.dist(e.x, e.y, p.x, p.y);
      if (e.fireCd <= 0 && p.state === 'alive' && p.grace <= 0 && dist < 760 && enemyFiringSlots(cs) > 0) {
        fireEnemyWeapon(cs, e);
        e.firingUntil = Game.time + 1.2;
        e.fireCd = U.rand(diff.fireMin, diff.fireMax);
      }
    }

    // respawn queue
    for (let i = cs.pending.length - 1; i >= 0; i--) {
      if (Game.time >= cs.pending[i].at) {
        const type = cs.pending[i].type;
        cs.pending.splice(i, 1);
        spawnEnemyInView(cs, type);
      }
    }

    // keep the on-screen population at the difficulty level
    const alive = cs.enemies.filter(function (e) { return e.alive; }).length;
    if (!cs.noTopUp && alive < diff.enemies && cs.pending.length === 0) {
      cs.pending.push({ type: cs.level.enemyTypes[0], at: Game.time + 0.4 });
    }
  }

  /* ---------------- Attis: Györgyi rescue ---------------- */

  function updateGyorgyi(cs, dt) {
    if (cs.key !== 'attis') return;
    const p = cs.player;

    if (!cs.gyorgyi) {
      for (let i = 0; i < cs.enemies.length; i++) {
        const e = cs.enemies[i];
        if (!e.alive || e.type !== 'woman') continue;
        if (U.dist(e.x, e.y, p.x, p.y) < 60) {
          // she reached him: Györgyi sweeps her away
          killEnemy(cs, e);
          cs.gyorgyi = { x: p.x - 420, y: p.y, t: 0, dur: 2.2 };
          showNote('Györgyi is on her way!');
          break;
        }
      }
      return;
    }

    cs.gyorgyi.t += dt;
    cs.gyorgyi.x += 620 * dt;
    if (cs.gyorgyi.t >= cs.gyorgyi.dur) cs.gyorgyi = null;
  }

  /* ---------------- objective ---------------- */

  function targetBox(cs) {
    const t = cs.level.target;
    return { x: t.x, y: t.y, w: t.w, h: t.h };
  }

  function checkObjective(cs) {
    if (cs.completed) return;
    const p = cs.player;
    if (p.state !== 'alive') return;
    if (!U.overlaps(playerBox(p), targetBox(cs))) return;
    completeMission(cs);
  }

  function completeMission(cs) {
    cs.completed = true;
    cs.completedAt = Game.time;
    cs.projectiles.length = 0;
    cs.enemyProjectiles.length = 0;
    showBanner(cs.level.name + ' — Mission Completed!');
    refreshTabs();

    const remaining = Object.keys(LVL.LEVELS).filter(function (k) { return !Game.characters[k].completed; });
    if (remaining.length === 0) {
      startEndgame();
    } else {
      // the finished character can no longer be played: move to the next one
      Game.setActive(remaining[0], true);
    }
  }

  /* ---------------- camera ---------------- */

  function updateCamera(cs, dt, snap) {
    const lv = cs.level;
    const p = cs.player;
    const targetX = U.clamp(p.x - Game.view.w / 2, 0, Math.max(0, lv.width - Game.view.w));
    const targetY = U.clamp(p.y - Game.view.h * 0.62, 0, Math.max(0, lv.worldHeight - Game.view.h));
    if (snap) {
      Game.cam.x = targetX;
      Game.cam.y = targetY;
      return;
    } else {
      Game.cam.x = U.approach(Game.cam.x, targetX, 6, dt);
    }
    Game.cam.y = lv.worldHeight <= Game.view.h ? targetY : U.approach(Game.cam.y, targetY, 5, dt);
  }

  /* ---------------- per-character update ---------------- */

  function updateCharacter(cs, dt) {
    const p = cs.player;

    if (p.state === 'dying') {
      p.deathT += dt;
      if (p.deathT >= PLAYER.deathDuration) respawnPlayer(cs);
    } else {
      p.grace = Math.max(0, p.grace - dt);
      p.fireCd = Math.max(0, p.fireCd - dt);
      movePlayer(cs, dt);
      if (Game.input.fire) fireWeapon(cs);
    }

    updateEnemies(cs, dt);
    updateGyorgyi(cs, dt);
    updateProjectiles(cs, dt);
    checkObjective(cs);
    updateCamera(cs, dt, false);
  }

  /* ---------------- rendering ---------------- */

  function renderCharacter(cs) {
    const c = dom.ctx;
    const lv = cs.level;
    const cam = Game.cam;
    const view = Game.view;

    lv.paint(c, lv, cam, view, Game.time);

    c.save();
    c.translate(-cam.x, -cam.y);

    // objective first, so characters walk in front of it
    S.drawTarget(c, lv.target, Game.time);

    // depth-sorted scene: props, enemies, player, projectiles
    const items = [];
    const props = LVL.getProps(cs.key);
    for (let i = 0; i < props.length; i++) {
      const d = props[i];
      if (d.x < cam.x - 200 || d.x > cam.x + view.w + 200) continue;
      items.push({ y: d.y, draw: function () { S.drawDecoration(c, d, Game.time); } });
    }
    for (let i = 0; i < cs.enemies.length; i++) {
      const e = cs.enemies[i];
      if (e.x < cam.x - 200 || e.x > cam.x + view.w + 200) continue;
      items.push({ y: e.y, draw: function () { S.drawEnemy(c, e); drawEnemyExtras(c, e); } });
    }
    for (let i = 0; i < cs.fx.length; i++) {
      const f = cs.fx[i];
      items.push({ y: f.y, draw: function () { drawOneFx(c, f); } });
    }
    if (cs.gyorgyi) {
      items.push({ y: cs.gyorgyi.y, draw: function () { S.drawRescueCar(c, cs.gyorgyi.x, cs.gyorgyi.y, Game.time); } });
    }

    const p = cs.player;
    items.push({
      y: p.y,
      draw: function () {
        const blinking = p.grace > 0 && Math.floor(Game.time * 12) % 2 === 0;
        const spinning = p.state === 'dying';
        S.drawCharacter(c, cs.key, {
          x: p.x, y: p.y,
          facing: p.facing,
          walk: p.walk,
          spin: spinning ? p.deathT * 9 : 0,
          alpha: blinking ? 0.35 : 1
        });
        if (p.grace > 0 && !spinning) {
          c.strokeStyle = 'rgba(70,227,183,' + (0.25 + 0.15 * Math.sin(Game.time * 8)) + ')';
          c.lineWidth = 2;
          c.beginPath();
          c.ellipse(p.x, p.y - PLAYER.boxH * 0.5, 34, 48, 0, 0, Math.PI * 2);
          c.stroke();
        }
      }
    });

    for (let i = 0; i < cs.projectiles.length; i++) {
      const pr = cs.projectiles[i];
      items.push({ y: pr.y + 1000, draw: function () { S.drawProjectile(c, pr); } });
    }
    for (let i = 0; i < cs.enemyProjectiles.length; i++) {
      const pr = cs.enemyProjectiles[i];
      items.push({ y: pr.y + 1000, draw: function () { S.drawProjectile(c, pr); } });
    }

    items.sort(function (a, b) { return a.y - b.y; });
    for (let i = 0; i < items.length; i++) items[i].draw();

    c.restore();

    drawObjectiveArrow(c, cs);
  }

  function drawEnemyExtras(c, e) {
    if (e.type === 'worker' && e.askTimer > 0 && Math.floor(Game.time * 0.7) % 2 === 0) {
      c.save();
      c.globalAlpha = 0.9;
      S.fillRR(c, e.x + 18, e.y - e.h - 26, 96, 24, 8, 'rgba(255,255,255,0.92)');
      c.fillStyle = '#22283a';
      c.font = '12px sans-serif';
      c.textAlign = 'left';
      c.fillText('Can you advise me?', e.x + 24, e.y - e.h - 9);
      c.restore();
    }
  }

  function drawOneFx(c, f) {
    const k = f.t / f.dur;
    c.save();
    c.globalAlpha = Math.max(0, 1 - k);
    S.drawEnemy(c, { type: f.type, x: f.x, y: f.y, h: f.h, facing: f.facing, walkPhase: 0, alpha: Math.max(0, 1 - k), spin: k * 5 });
    c.strokeStyle = 'rgba(255,214,120,' + (0.6 * (1 - k)) + ')';
    c.lineWidth = 3;
    c.beginPath();
    c.arc(f.x, f.y - f.h * 0.4, 12 + k * 46, 0, Math.PI * 2);
    c.stroke();
    c.restore();
  }

  function drawObjectiveArrow(c, cs) {
    const t = cs.level.target;
    const sx = t.x + t.w / 2 - Game.cam.x;
    const sy = t.y + t.h / 2 - Game.cam.y;
    const margin = 46;
    if (sx > margin && sx < Game.view.w - margin && sy > margin && sy < Game.view.h - margin) return;

    const cx = U.clamp(sx, margin, Game.view.w - margin);
    const cy = U.clamp(sy, margin, Game.view.h - margin);
    const angle = Math.atan2(sy - Game.view.h / 2, sx - Game.view.w / 2);

    c.save();
    c.translate(cx, cy);
    c.rotate(angle);
    c.globalAlpha = 0.75 + 0.25 * Math.sin(Game.time * 4);
    c.fillStyle = '#ffd678';
    c.beginPath();
    c.moveTo(16, 0); c.lineTo(-10, -11); c.lineTo(-10, 11);
    c.closePath(); c.fill();
    c.restore();
  }

  /* ---------------- HUD ---------------- */

  function buildTabs() {
    dom.charBar.innerHTML = '';
    Object.keys(LVL.LEVELS).forEach(function (key) {
      const meta = S.CHARACTER_META[key];
      const tab = document.createElement('button');
      tab.className = 'char-tab';
      tab.dataset.key = key;
      tab.setAttribute('role', 'tab');
      tab.innerHTML =
        '<span class="tab-emoji">' + meta.emoji + '</span>' +
        '<span class="tab-name">' + meta.name + '</span>' +
        '<span class="tab-score">0</span>';
      tab.addEventListener('click', function () { Game.setActive(key); });
      dom.charBar.appendChild(tab);
    });
  }

  function refreshTabs() {
    const tabs = dom.charBar.querySelectorAll('.char-tab');
    tabs.forEach(function (tab) {
      const key = tab.dataset.key;
      const cs = Game.characters[key];
      if (!cs) return;
      tab.classList.toggle('active', key === Game.active && !cs.completed);
      tab.classList.toggle('completed', cs.completed);
      tab.querySelector('.tab-score').textContent = cs.score + ' kills';
      let done = tab.querySelector('.tab-done');
      if (cs.completed && !done) {
        done = document.createElement('span');
        done.className = 'tab-done';
        done.textContent = 'Mission Completed';
        tab.appendChild(done);
      }
      if (!cs.completed && done) done.remove();
      tab.disabled = cs.completed;
    });
    updateScorePanel();
  }

  function updateScorePanel() {
    const cs = Game.characters[Game.active];
    if (!cs) return;
    dom.scoreChar.textContent = cs.level.name + ' · ' + cs.level.location;
    dom.scoreValue.textContent = String(cs.score);
    dom.objective.textContent = cs.level.objective;
  }

  function showBanner(text) {
    dom.banner.textContent = text;
    dom.banner.classList.remove('hidden');
    Game.bannerTimer = 2.4;
  }

  function showNote(text) {
    dom.note.textContent = text;
    dom.note.classList.remove('hidden');
    Game.noteTimer = 1.8;
  }

  function updateHudTimers(dt) {
    if (Game.bannerTimer > 0) {
      Game.bannerTimer -= dt;
      if (Game.bannerTimer <= 0) dom.banner.classList.add('hidden');
    }
    if (Game.noteTimer > 0) {
      Game.noteTimer -= dt;
      if (Game.noteTimer <= 0) dom.note.classList.add('hidden');
    }
  }

  /* ---------------- flow control ---------------- */

  Game.beginRun = function (difficultyKey) {
    Game.difficulty = DIFFICULTY[difficultyKey] ? difficultyKey : 'beginner';
    Game.characters = Object.create(null);
    Object.keys(LVL.LEVELS).forEach(function (key) { character(key); });
    Game.active = 'adriano';
    seedEnemies(Game.characters.adriano);
    Game.state = 'playing';
    Game.bannerTimer = 0;
    Game.noteTimer = 0;
    showScreen('playing');
    buildTabs();
    refreshTabs();
    updateCamera(Game.characters[Game.active], 0, true);
  };

  Game.setActive = function (key, silent) {
    const cs = Game.characters[key];
    if (!cs || cs.completed) return false;
    if (Game.active === key) return true;
    Game.active = key;
    if (!cs.seeded) { seedEnemies(cs); cs.seeded = true; }
    updateCamera(cs, 0, true);
    refreshTabs();
    updateScorePanel();
    return true;
  };

  Game.activeState = function () { return Game.characters[Game.active]; };

  function startEndgame() {
    Game.state = 'endgame';
    showScreen('endgame');
    global.CSIGA.EndGame.start();
  }

  Game.restart = function () {
    global.CSIGA.EndGame.stop();
    Game.state = 'intro';
    Game.characters = Object.create(null);
    Game.active = 'adriano';
    Game.input.fire = false;
    Game.input.touchActive = false;
    showScreen('intro');
  };

  /* ---------------- main loop ---------------- */

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    Game.view.w = w;
    Game.view.h = h;
    dom.canvas.width = Math.round(w * dpr);
    dom.canvas.height = Math.round(h * dpr);
    dom.canvas.style.width = w + 'px';
    dom.canvas.style.height = h + 'px';
    dom.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    syncMobileLayout();
  }

  function frame(ts) {
    if (!Game.running) return;
    const dt = Game.lastTs ? Math.min(0.05, (ts - Game.lastTs) / 1000) : 0.016;
    Game.lastTs = ts;
    Game.time += dt;

    // A single bad frame must never stop the animation loop: the reschedule
    // happens unconditionally below.
    try {
      if (Game.state === 'playing') {
        const cs = Game.activeState();
        if (cs) updateCharacter(cs, dt);
        updateHudTimers(dt);
        renderCharacter(cs);
      } else if (Game.state === 'endgame') {
        global.CSIGA.EndGame.update(dt);
        global.CSIGA.EndGame.render(dom.ctx, Game.view, Game.time);
      } else {
        // idle backdrop behind the menus
        dom.ctx.fillStyle = '#0b1222';
        dom.ctx.fillRect(0, 0, Game.view.w, Game.view.h);
      }
    } catch (err) {
      if (global.console) console.error('CSIGA frame error:', err);
    }

    requestAnimationFrame(frame);
  }

  /* ---------------- input ---------------- */

  const KEY_MAP = {
    ArrowLeft: 'left', KeyA: 'left',
    ArrowRight: 'right', KeyD: 'right',
    ArrowUp: 'up', KeyW: 'up',
    ArrowDown: 'down', KeyS: 'down'
  };

  function bindKeyboard() {
    window.addEventListener('keydown', function (ev) {
      if (KEY_MAP[ev.code]) {
        Game.input[KEY_MAP[ev.code]] = true;
        ev.preventDefault();
        return;
      }
      if (ev.code === 'Space') {
        Game.input.fire = true;
        ev.preventDefault();
        return;
      }
      if (Game.state === 'playing' && /^Digit[1-6]$/.test(ev.code)) {
        const keys = Object.keys(LVL.LEVELS);
        Game.setActive(keys[Number(ev.code.slice(5)) - 1]);
      }
    });
    window.addEventListener('keyup', function (ev) {
      if (KEY_MAP[ev.code]) { Game.input[KEY_MAP[ev.code]] = false; return; }
      if (ev.code === 'Space') Game.input.fire = false;
    });
    window.addEventListener('blur', function () {
      Game.input.left = Game.input.right = Game.input.up = Game.input.down = false;
      Game.input.fire = false;
    });
  }

  function bindTouch() {
    const dpad = dom.dpad;
    const knob = dom.dpadKnob;
    let activePointer = null;

    function updateFromEvent(ev) {
      const rect = dpad.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dx = ev.clientX - cx;
      const dy = ev.clientY - cy;
      const radius = rect.width / 2;
      const d = Math.hypot(dx, dy);
      if (d < 6) {
        Game.input.touchX = 0; Game.input.touchY = 0;
        knob.style.transform = 'translate(0px, 0px)';
        return;
      }
      const nx = dx / d;
      const ny = dy / d;
      const strength = U.clamp(d / (radius * 0.75), 0, 1);
      Game.input.touchX = nx * strength;
      Game.input.touchY = ny * strength;
      knob.style.transform = 'translate(' + (nx * radius * 0.55) + 'px, ' + (ny * radius * 0.55) + 'px)';
    }

    dpad.addEventListener('pointerdown', function (ev) {
      activePointer = ev.pointerId;
      dpad.setPointerCapture(ev.pointerId);
      Game.input.touchActive = true;
      updateFromEvent(ev);
      ev.preventDefault();
    });
    dpad.addEventListener('pointermove', function (ev) {
      if (ev.pointerId !== activePointer) return;
      updateFromEvent(ev);
      ev.preventDefault();
    });
    function release(ev) {
      if (activePointer !== null && ev.pointerId !== activePointer) return;
      activePointer = null;
      Game.input.touchActive = false;
      Game.input.touchX = 0;
      Game.input.touchY = 0;
      knob.style.transform = 'translate(0px, 0px)';
    }
    dpad.addEventListener('pointerup', release);
    dpad.addEventListener('pointercancel', release);

    dom.fireBtn.addEventListener('pointerdown', function (ev) {
      Game.input.fire = true;
      dom.fireBtn.classList.add('pressed');
      ev.preventDefault();
    });
    const fireUp = function () { Game.input.fire = false; dom.fireBtn.classList.remove('pressed'); };
    dom.fireBtn.addEventListener('pointerup', fireUp);
    dom.fireBtn.addEventListener('pointercancel', fireUp);
    dom.fireBtn.addEventListener('pointerleave', fireUp);
  }

  function bindUi() {
    document.getElementById('start-btn').addEventListener('click', function () {
      Game.state = 'difficulty';
      showScreen('difficulty');
    });
    document.getElementById('diff-back-btn').addEventListener('click', function () {
      Game.state = 'intro';
      showScreen('intro');
    });
    document.querySelectorAll('.diff-card').forEach(function (btn) {
      btn.addEventListener('click', function () { Game.beginRun(btn.dataset.diff); });
    });
    document.getElementById('restart-btn').addEventListener('click', function () { Game.restart(); });

    /* Clicking or tapping the objective must never complete a mission, so the
       canvas deliberately has no gameplay click handling at all. */
    dom.canvas.addEventListener('click', function () { /* intentionally inert */ });
  }

  /* ---------------- boot ---------------- */

  Game.init = function () {
    cacheDom();
    resize();
    bindKeyboard();
    bindTouch();
    bindUi();
    window.addEventListener('resize', resize);
    window.addEventListener('orientationchange', function () { setTimeout(resize, 120); });
    showScreen('intro');
    Game.running = true;
    requestAnimationFrame(frame);
  };

  /* stepping used by the headless self-test */
  Game.step = function (dt) {
    if (Game.state !== 'playing') return;
    Game.time += dt;
    updateCharacter(Game.activeState(), dt);
    updateHudTimers(dt);
  };

  /* single-frame paint + canvas handles, used by the headless self-test */
  Game.renderFrame = function () {
    Game.canvas = dom.canvas;
    Game.ctx = dom.ctx;
    if (Game.state === 'playing') renderCharacter(Game.activeState());
    else if (Game.state === 'endgame') global.CSIGA.EndGame.render(dom.ctx, Game.view, Game.time);
  };

  /* spawning hook used by the headless self-test */
  Game.spawnEnemy = function (cs, type, x, y) {
    const e = makeEnemy(cs, type, x, y);
    cs.enemies.push(e);
    return e;
  };

  global.CSIGA.Game = Game;
  global.CSIGA.DIFFICULTY = DIFFICULTY;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { Game.init(); });
  } else {
    Game.init();
  }
})(window);
