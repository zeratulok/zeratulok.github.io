'use strict';

/* =========================================================================
 * CSIGA - core game engine
 * Fixed internal resolution (960x540); CSS scales the canvas to the screen.
 * ========================================================================= */

const VIEW_WIDTH = 960;
const VIEW_HEIGHT = 540;

/* Walkable band (beat 'em up style vertical movement). */
const FLOOR_TOP = 300;
const FLOOR_BOTTOM = 505;

const PLAYER_SPEED = 265;
const PLAYER_VERTICAL_SPEED = 175;
const PLAYER_FIRE_COOLDOWN = 0.26;
const PLAYER_PROJECTILE_SPEED = 560;

const RESPAWN_DELAY = 3;        // seconds before a defeated enemy returns
const ENEMY_SHOOT_LOCKOUT = 3;  // seconds enemies may not shoot after player respawn
const RESPAWN_BEHIND_MARGIN = 220;

const DIFFICULTIES = {
  beginner: {
    key: 'beginner', label: 'Beginner',
    enemyCount: 3, projectileSpeed: 230, maxFiringEnemies: 1, fireDelay: [2.4, 4.2],
  },
  intermediate: {
    key: 'intermediate', label: 'Intermediate',
    enemyCount: 4, projectileSpeed: 330, maxFiringEnemies: 1, fireDelay: [1.8, 3.2],
  },
  expert: {
    key: 'expert', label: 'Expert',
    enemyCount: 5, projectileSpeed: 440, maxFiringEnemies: 2, fireDelay: [1.2, 2.4],
  },
};

/* ---------------------------- helpers ---------------------------- */

function clamp(v, min, max) { return v < min ? min : (v > max ? max : v); }
function rand(min, max) { return min + Math.random() * (max - min); }
function pick(list) { return list[(Math.random() * list.length) | 0]; }

function rectsOverlap(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function centerOf(e) { return { x: e.x + e.w / 2, y: e.y + e.h / 2 }; }

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
  ctx.fill();
}

/* ---------------------------- entities ---------------------------- */

class Player {
  constructor(def) {
    this.def = def;
    this.w = 44;
    this.h = 76;
    this.facing = 1;
    this.fireCooldown = 0;
    this.walkPhase = 0;
    this.moving = false;
    this.state = 'alive';   // alive | dying
    this.stateTimer = 0;
    this.spin = 0;
    this.reset(def.startX, def.startY);
  }

  reset(x, y) {
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.state = 'alive';
    this.stateTimer = 0;
    this.spin = 0;
    this.fireCooldown = 0;
  }

  get alive() { return this.state === 'alive'; }
}

class Enemy {
  constructor(def, index) {
    this.def = def;
    this.index = index;
    this.w = def.w || 44;
    this.h = def.h || 62;
    this.homeX = def.x;
    this.homeY = def.y;
    this.state = 'alive';   // alive | dying | waiting
    this.deathTimer = 0;
    this.respawnTimer = 0;
    this.fireTimer = rand(1, 3);
    this.patrolDir = Math.random() < 0.5 ? -1 : 1;
    this.patrolTimer = rand(1, 3);
    this.walkPhase = rand(0, Math.PI * 2);
    this.flying = !!def.flying;
    this.bob = rand(0, Math.PI * 2);
  }

  place(x, y) {
    this.x = x;
    this.y = y;
    this.state = 'alive';
    this.deathTimer = 0;
    this.fireTimer = rand(1.2, 3);
  }
}

class Projectile {
  constructor(opts) {
    this.x = opts.x;
    this.y = opts.y;
    this.w = opts.w || 18;
    this.h = opts.h || 18;
    this.vx = opts.vx;
    this.vy = opts.vy;
    this.owner = opts.owner;      // 'player' | 'enemy'
    this.kind = opts.kind || '';
    this.spin = 0;
    this.dead = false;
  }
}

class Effect {
  constructor(kind, x, y, opts) {
    this.kind = kind;
    this.x = x;
    this.y = y;
    this.timer = 0;
    this.duration = (opts && opts.duration) || 0.6;
    this.color = (opts && opts.color) || '#ffffff';
    this.text = (opts && opts.text) || '';
    this.dead = false;
  }
}

/* ---------------------------- engine ---------------------------- */

class GameEngine {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.level = null;
    this.difficulty = DIFFICULTIES.beginner;

    this.player = null;
    this.enemies = [];
    this.projectiles = [];
    this.effects = [];

    this.camera = { x: 0 };
    this.keys = new Set();
    this.touch = { left: false, right: false, up: false, down: false, fire: false };

    this.firingEnemies = new Set();
    this.enemyFireLockout = 0;
    this.missionComplete = false;
    this.running = false;
    this.time = 0;
    this._last = 0;
    this._raf = 0;

    this.onEnemyDefeated = null;
    this.onMissionComplete = null;
    this.onPlayerHit = null;

    this._bindInput();
  }

  /* ---------------- input ---------------- */

  _bindInput() {
    this._onKeyDown = (e) => {
      const code = e.code;
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(code)) e.preventDefault();
      this.keys.add(code);
    };
    this._onKeyUp = (e) => this.keys.delete(e.code);
    this._onBlur = () => { this.keys.clear(); this.touch = { left: false, right: false, up: false, down: false, fire: false }; };

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
  }

  setTouch(control, value) {
    if (control in this.touch) this.touch[control] = !!value;
  }

  _inputAxis() {
    const k = this.keys;
    const t = this.touch;
    return {
      x: (k.has('ArrowRight') || k.has('KeyD') || t.right ? 1 : 0) - (k.has('ArrowLeft') || k.has('KeyA') || t.left ? 1 : 0),
      y: (k.has('ArrowDown') || k.has('KeyS') || t.down ? 1 : 0) - (k.has('ArrowUp') || k.has('KeyW') || t.up ? 1 : 0),
      fire: k.has('Space') || k.has('KeyF') || t.fire,
    };
  }

  /* ---------------- level lifecycle ---------------- */

  loadLevel(level, difficultyKey) {
    this.level = level;
    this.difficulty = DIFFICULTIES[difficultyKey] || DIFFICULTIES.beginner;
    this.player = new Player(level);
    this.enemies = [];
    this.projectiles = [];
    this.effects = [];
    this.firingEnemies.clear();
    this.enemyFireLockout = 0;
    this.missionComplete = false;
    this.camera.x = clamp(this.player.x - VIEW_WIDTH / 2, 0, Math.max(0, level.worldWidth - VIEW_WIDTH));

    const count = this.difficulty.enemyCount;
    for (let i = 0; i < count; i++) {
      const def = level.enemyTypes[i % level.enemyTypes.length];
      const enemy = new Enemy(def, i);
      const span = Math.max(400, level.worldWidth - 900);
      enemy.place(level.startX + 320 + (span / count) * i + rand(-60, 60), rand(FLOOR_TOP + 40, FLOOR_BOTTOM - enemy.h));
      this.enemies.push(enemy);
    }
  }

  start() {
    if (this.running) return;
    this.running = true;
    this._last = performance.now();
    const step = (now) => {
      if (!this.running) return;
      const dt = Math.min(0.05, (now - this._last) / 1000);
      this._last = now;
      this.update(dt);
      this.render();
      this._raf = requestAnimationFrame(step);
    };
    this._raf = requestAnimationFrame(step);
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this._raf);
  }

  /* ---------------- collision ---------------- */

  _solidsFor(entity) {
    // Only enemies block movement. Decorative objects never block.
    return this.enemies.filter((e) => e.state === 'alive' && e !== entity);
  }

  _moveWithCollision(entity, dx, dy) {
    const maxStep = Math.max(2, Math.min(entity.w, entity.h) / 2);
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / maxStep));
    const sx = dx / steps;
    const sy = dy / steps;

    for (let i = 0; i < steps; i++) {
      if (sx !== 0) {
        entity.x += sx;
        const solids = this._solidsFor(entity);
        for (const s of solids) {
          if (rectsOverlap(entity, s)) { entity.x -= sx; break; }
        }
      }
      if (sy !== 0) {
        entity.y += sy;
        const solids = this._solidsFor(entity);
        for (const s of solids) {
          if (rectsOverlap(entity, s)) { entity.y -= sy; break; }
        }
      }
    }

    entity.x = clamp(entity.x, 0, this.level.worldWidth - entity.w);
    entity.y = clamp(entity.y, FLOOR_TOP, FLOOR_BOTTOM - entity.h);
  }

  /* ---------------- update ---------------- */

  update(dt) {
    if (!this.level || !this.player) return;
    this.time += dt;

    this._updatePlayer(dt);
    this._updateEnemies(dt);
    this._updateProjectiles(dt);
    this._updateEffects(dt);
    this._updateCamera(dt);
    this._checkTarget();
  }

  _updatePlayer(dt) {
    const p = this.player;

    if (p.state === 'dying') {
      p.stateTimer += dt;
      p.spin += dt * 12;
      if (p.stateTimer >= 1.4) {
        p.reset(this.level.startX, this.level.startY);
        this.enemyFireLockout = ENEMY_SHOOT_LOCKOUT;
        this.firingEnemies.clear();
        this.projectiles = this.projectiles.filter((pr) => pr.owner === 'player');
      }
      return;
    }

    const input = this._inputAxis();
    p.vx = input.x * PLAYER_SPEED;
    p.vy = input.y * PLAYER_VERTICAL_SPEED;
    if (input.x !== 0) p.facing = input.x > 0 ? 1 : -1;
    p.moving = input.x !== 0 || input.y !== 0;
    if (p.moving) p.walkPhase += dt * 10;

    this._moveWithCollision(p, p.vx * dt, p.vy * dt);

    p.fireCooldown = Math.max(0, p.fireCooldown - dt);
    if (input.fire && p.fireCooldown === 0) this._playerFire();
  }

  _playerFire() {
    const p = this.player;
    let nearest = null;
    let bestDist = Infinity;
    for (const e of this.enemies) {
      if (e.state !== 'alive') continue;
      const a = centerOf(e);
      const b = centerOf(p);
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (d < bestDist) { bestDist = d; nearest = e; }
    }
    if (!nearest) return;

    const from = centerOf(p);
    const to = centerOf(nearest);
    const ang = Math.atan2(to.y - from.y, to.x - from.x);
    p.facing = Math.cos(ang) >= 0 ? 1 : -1;

    this.projectiles.push(new Projectile({
      x: from.x - 9,
      y: from.y - 9,
      vx: Math.cos(ang) * PLAYER_PROJECTILE_SPEED,
      vy: Math.sin(ang) * PLAYER_PROJECTILE_SPEED,
      owner: 'player',
      kind: this.level.weaponProjectile,
      w: 20, h: 20,
    }));
    p.fireCooldown = PLAYER_FIRE_COOLDOWN;
  }

  _updateEnemies(dt) {
    const p = this.player;
    const camX = this.camera.x;

    for (const e of this.enemies) {
      if (e.state === 'dying') {
        e.deathTimer += dt;
        if (e.deathTimer >= 0.7) { e.state = 'waiting'; e.respawnTimer = RESPAWN_DELAY; }
        continue;
      }

      if (e.state === 'waiting') {
        e.respawnTimer -= dt;
        if (e.respawnTimer <= 0) this._respawnEnemy(e);
        continue;
      }

      // Patrol / blocking behaviour.
      if (e.flying) {
        e.bob += dt * 2;
        e.x += e.patrolDir * 40 * dt;
        e.y += Math.sin(e.bob) * 18 * dt;
      } else {
        e.patrolTimer -= dt;
        if (e.patrolTimer <= 0) { e.patrolDir *= -1; e.patrolTimer = rand(1.2, 3); }
        e.x += e.patrolDir * 45 * dt;
        e.walkPhase += dt * 8;
      }

      e.x = clamp(e.x, 0, this.level.worldWidth - e.w);
      e.y = clamp(e.y, FLOOR_TOP, FLOOR_BOTTOM - e.h);

      // Enemy fell far behind the player -> bring it back ahead, in view.
      if (e.x + e.w < camX - RESPAWN_BEHIND_MARGIN) {
        this._respawnEnemy(e);
        continue;
      }

      this._enemyFire(e, dt);
    }
  }

  _respawnEnemy(e) {
    const camX = this.camera.x;
    const aheadMin = this.player.x + 220;
    const aheadMax = camX + VIEW_WIDTH - e.w - 40;
    let x = aheadMin;
    if (aheadMax > aheadMin) x = rand(aheadMin, aheadMax);
    x = clamp(x, 0, this.level.worldWidth - e.w);
    const y = rand(FLOOR_TOP + 30, FLOOR_BOTTOM - e.h);
    e.place(x, y);
    this.effects.push(new Effect('spawn', x + e.w / 2, y + e.h / 2, { duration: 0.5, color: '#8be9fd' }));
  }

  _enemyFire(e, dt) {
    if (this.enemyFireLockout > 0) {
      this.enemyFireLockout = Math.max(0, this.enemyFireLockout - dt);
      return;
    }
    if (this.firingEnemies.size >= this.difficulty.maxFiringEnemies) return;

    e.fireTimer -= dt;
    if (e.fireTimer > 0) return;

    const from = centerOf(e);
    const to = centerOf(this.player);
    const dist = Math.hypot(to.x - from.x, to.y - from.y);
    if (dist > 720 || dist < 40) { e.fireTimer = rand(0.4, 1); return; }

    // Slight inaccuracy so projectiles stay dodgeable; never tracks after launch.
    const ang = Math.atan2(to.y - from.y, to.x - from.x) + rand(-0.12, 0.12);
    const speed = this.difficulty.projectileSpeed;
    this.projectiles.push(new Projectile({
      x: from.x - 8,
      y: from.y - 8,
      vx: Math.cos(ang) * speed,
      vy: Math.sin(ang) * speed,
      owner: 'enemy',
      kind: e.def.projectile,
      w: 16, h: 16,
    }));
    this.firingEnemies.add(e.index);
    e.fireTimer = rand(this.difficulty.fireDelay[0], this.difficulty.fireDelay[1]);
  }

  _updateProjectiles(dt) {
    const camX = this.camera.x;
    const keep = [];

    for (const pr of this.projectiles) {
      // Sub-stepped movement so fast projectiles cannot tunnel through targets.
      const maxStep = Math.max(3, Math.min(pr.w, pr.h) / 2);
      const steps = Math.max(1, Math.ceil(Math.max(Math.abs(pr.vx), Math.abs(pr.vy)) * dt / maxStep));
      const sx = pr.vx * dt / steps;
      const sy = pr.vy * dt / steps;
      pr.spin += dt * 14;

      let removed = false;
      for (let i = 0; i < steps && !removed; i++) {
        pr.x += sx;
        pr.y += sy;

        if (pr.owner === 'player') {
          for (const e of this.enemies) {
            if (e.state !== 'alive') continue;
            if (rectsOverlap(pr, e)) { this._killEnemy(e, pr); removed = true; break; }
          }
        } else if (this.player.alive && rectsOverlap(pr, this.player)) {
          this._hitPlayer(pr);
          removed = true;
          break;
        }
      }

      // Leave the visible gameplay area -> disappear immediately.
      if (!removed && (pr.x + pr.w < camX - 40 || pr.x > camX + VIEW_WIDTH + 40 || pr.y < 0 || pr.y > VIEW_HEIGHT)) {
        removed = true;
      }

      if (removed) {
        pr.dead = true;
        if (pr.owner === 'enemy') {
          for (const idx of this.firingEnemies) {
            const e = this.enemies[idx];
            if (e && e.def.projectile === pr.kind) this.firingEnemies.delete(idx);
          }
        }
      } else {
        keep.push(pr);
      }
    }

    this.projectiles = keep;
  }

  _killEnemy(e, pr) {
    e.state = 'dying';
    e.deathTimer = 0;
    this.firingEnemies.delete(e.index);
    this.effects.push(new Effect('death', e.x + e.w / 2, e.y + e.h / 2, { duration: 0.7, color: e.def.color || '#ff6b6b' }));
    this.effects.push(new Effect('text', e.x + e.w / 2, e.y - 6, { duration: 0.8, text: '+1', color: '#ffcc33' }));
    if (this.onEnemyDefeated) this.onEnemyDefeated(e.def.name, pr);
  }

  _hitPlayer(pr) {
    const p = this.player;
    p.state = 'dying';
    p.stateTimer = 0;
    p.spin = 0;
    this.effects.push(new Effect('hit', p.x + p.w / 2, p.y + p.h / 2, { duration: 0.6, color: '#ff4d6d' }));
    if (this.onPlayerHit) this.onPlayerHit();
  }

  _updateEffects(dt) {
    for (const fx of this.effects) {
      fx.timer += dt;
      if (fx.timer >= fx.duration) fx.dead = true;
    }
    this.effects = this.effects.filter((fx) => !fx.dead);
  }

  _updateCamera(dt) {
    const p = this.player;
    const target = clamp(p.x + p.w / 2 - VIEW_WIDTH / 2, 0, Math.max(0, this.level.worldWidth - VIEW_WIDTH));
    // Smooth follow (frame-rate independent).
    const k = 1 - Math.pow(0.0015, dt);
    this.camera.x += (target - this.camera.x) * k;
  }

  _checkTarget() {
    if (this.missionComplete || !this.level.target) return;
    // Touching the target boundary completes the mission - no clicking/tapping.
    if (rectsOverlap(this.player, this.level.target)) {
      this.missionComplete = true;
      this.effects.push(new Effect('win', this.level.target.x + this.level.target.w / 2, this.level.target.y, { duration: 1.2, color: '#4fd1c5' }));
      if (this.onMissionComplete) this.onMissionComplete(this.level.id);
    }
  }

  /* ---------------- render ---------------- */

  render() {
    const ctx = this.ctx;
    const camX = this.camera.x;
    ctx.clearRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);

    this.level.drawBackground(ctx, camX, this.time);

    const behind = this.level.decor.filter((d) => d.layer === 'back');
    const front = this.level.decor.filter((d) => d.layer !== 'back');
    for (const d of behind) this.level.drawDecor(ctx, d, camX, this.time);

    // Depth sorting by feet position.
    const drawables = [];
    for (const e of this.enemies) if (e.state !== 'waiting') drawables.push({ y: e.y + e.h, draw: () => this.level.drawEnemy(ctx, e, camX, this.time) });
    drawables.push({ y: this.player.y + this.player.h, draw: () => this._drawPlayer(ctx) });
    drawables.sort((a, b) => a.y - b.y);
    for (const d of drawables) d.draw();

    this.level.drawTarget(ctx, this.level.target, camX, this.time);

    for (const pr of this.projectiles) this.level.drawProjectile(ctx, pr, camX, this.time);
    for (const d of front) this.level.drawDecor(ctx, d, camX, this.time);
    for (const fx of this.effects) this._drawEffect(ctx, fx, camX);

    this._drawVignette(ctx);
  }

  _drawPlayer(ctx) {
    const p = this.player;
    const camX = this.camera.x;
    ctx.save();

    if (p.state === 'dying') {
      const blink = Math.floor(p.stateTimer * 12) % 2 === 0;
      ctx.globalAlpha = blink ? 0.35 : 1;
      ctx.translate(p.x + p.w / 2 - camX, p.y + p.h / 2);
      ctx.rotate(p.spin);
      ctx.translate(-(p.w / 2), -(p.h / 2));
      this.level.drawPlayer(ctx, p, camX, this.time);
      ctx.restore();
      return;
    }

    ctx.translate(p.x - camX, p.y);
    this.level.drawPlayer(ctx, p, camX, this.time);
    ctx.restore();
  }

  _drawEffect(ctx, fx, camX) {
    const t = fx.timer / fx.duration;
    const x = fx.x - camX;
    ctx.save();
    ctx.globalAlpha = 1 - t;

    if (fx.kind === 'text') {
      ctx.fillStyle = fx.color;
      ctx.font = 'bold 18px Segoe UI, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(fx.text, x, fx.y - t * 30);
    } else if (fx.kind === 'win') {
      ctx.strokeStyle = fx.color;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(x, fx.y, 20 + t * 90, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.fillStyle = fx.color;
      const r = 8 + t * 34;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(x + Math.cos(a) * r, fx.y + Math.sin(a) * r, 4 * (1 - t) + 1, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  _drawVignette(ctx) {
    const g = ctx.createLinearGradient(0, 0, 0, VIEW_HEIGHT);
    g.addColorStop(0, 'rgba(0,0,0,0.25)');
    g.addColorStop(0.25, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,0.3)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  }
}

window.CSIGA = {
  VIEW_WIDTH,
  VIEW_HEIGHT,
  FLOOR_TOP,
  FLOOR_BOTTOM,
  DIFFICULTIES,
  GameEngine,
  clamp,
  rand,
  pick,
  rectsOverlap,
  roundRect,
  centerOf,
};
