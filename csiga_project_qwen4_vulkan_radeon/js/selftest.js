/* selftest.js — headless verification of the gameplay rules.
   Run with ?test=1 to execute the suite and print the report into the page. */
(function (global) {
  'use strict';

  const params = new URLSearchParams(global.location.search);
  if (!params.has('test')) return;

  const U = global.CSIGA.U;
  const Game = global.CSIGA.Game;
  const LVL = global.CSIGA.Levels;

  const results = [];
  const DT = 1 / 60;
  const runtimeErrors = [];

  function captureErrors(fn, label) {
    try { fn(); } catch (err) {
      runtimeErrors.push(label + ': ' + (err && err.message ? err.message : String(err)));
    }
  }

  // brightest pixel inside a rectangle given in CSS pixels
  function regionPeak(x, y, w, h) {
    const cv = Game.canvas, ctx = Game.ctx;
    const dpr = cv.width / Math.max(1, Game.view.w);
    const d = ctx.getImageData(
      Math.max(0, Math.round(x * dpr)), Math.max(0, Math.round(y * dpr)),
      Math.max(1, Math.round(w * dpr)), Math.max(1, Math.round(h * dpr))
    ).data;
    let max = 0;
    for (let i = 0; i < d.length; i += 4) {
      const l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      if (l > max) max = l;
    }
    return max;
  }

  function distinctColours() {
    const cv = Game.canvas, ctx = Game.ctx;
    const d = ctx.getImageData(0, 0, cv.width, cv.height).data;
    const seen = new Set();
    // sample a fixed number of pixels so the result does not depend on the window size
    const total = d.length / 4;
    const stride = Math.max(1, Math.floor(total / 15000)) * 4;
    for (let i = 0; i < d.length; i += stride) {
      seen.add((d[i] >> 4) + ',' + (d[i + 1] >> 4) + ',' + (d[i + 2] >> 4));
    }
    return seen.size;
  }

  function check(name, ok, extra) {
    results.push({ name, ok: !!ok, extra: extra || '' });
  }

  function step(seconds) {
    const n = Math.max(1, Math.round(seconds / DT));
    for (let i = 0; i < n; i++) Game.step(DT);
  }

  function clearField(cs) {
    cs.enemies.length = 0;
    cs.pending.length = 0;
    cs.projectiles.length = 0;
    cs.enemyProjectiles.length = 0;
    cs.noTopUp = true;   // stop the engine refilling the field, so a test owns the wave
  }

  function resetInput() {
    const i = Game.input;
    i.left = i.right = i.up = i.down = false;
    i.fire = false;
    i.touchActive = false;
    i.touchX = 0;
    i.touchY = 0;
  }

  /* ---------- 1. level content ---------- */
  function testLevelContent() {
    const keys = Object.keys(LVL.LEVELS);
    check('six playable characters exist', keys.length === 6, keys.join(','));
    keys.forEach(function (k) {
      const lv = LVL.LEVELS[k];
      check(k + ': level is wider than one screen', lv.width > 2000, 'width ' + lv.width);
      check(k + ': has a target', !!(lv.target && lv.target.w > 0));
      check(k + ': has enemy types', lv.enemyTypes.length > 0, lv.enemyTypes.join(','));
      check(k + ': decorative props exist', LVL.getProps(k).length > 10, LVL.getProps(k).length + ' props');
    });
  }

  /* ---------- 2. movement ---------- */
  function testMovement() {
    Game.beginRun('beginner');
    resetInput();
    const cs = Game.activeState();
    const p = cs.player;

    const x0 = p.x;
    Game.input.right = true;
    step(0.5);
    resetInput();
    check('player moves right', p.x > x0 + 60, 'dx=' + (p.x - x0).toFixed(1));

    const y0 = p.y;
    Game.input.up = true;
    step(0.5);
    resetInput();
    check('player moves up (vertical movement)', p.y < y0 - 20, 'dy=' + (p.y - y0).toFixed(1));

    const y1 = p.y;
    Game.input.down = true;
    step(0.6);
    resetInput();
    check('player moves down (vertical movement)', p.y > y1 + 20, 'dy=' + (p.y - y1).toFixed(1));

    // near the level start the camera legitimately clamps to 0, so walk the player
    // out into the middle of the stage before checking that it tracks him
    p.x = 1800;
    step(1.2);
    const lv = cs.level;
    const wantCam = U.clamp(1800 - Game.view.w / 2, 0, lv.width - Game.view.w);
    check('camera follows the player', Math.abs(Game.cam.x - wantCam) < 40,
      'cam.x=' + Game.cam.x.toFixed(0) + ' expected~' + wantCam.toFixed(0) + ' player.x=' + p.x.toFixed(0));
  }

  /* ---------- 3. blocking ---------- */
  function testBlocking() {
    Game.beginRun('beginner');
    resetInput();
    const cs = Game.activeState();
    const p = cs.player;
    clearField(cs);

    const e = Game.spawnEnemy(cs, 'shopper', p.x + 70, p.y);
    e.mode = 'blocker';
    e.homeX = e.x;
    e.homeY = e.y;

    Game.input.right = true;
    step(1.0);
    resetInput();
    check('an enemy blocks the player', p.x < e.x - 25,
      'player.x=' + p.x.toFixed(0) + ' enemy.x=' + e.x.toFixed(0));

    // decorative scenery must never block
    const prop = LVL.getProps('adriano')[0];
    clearField(cs);
    p.x = prop.x;
    p.y = prop.y;
    const px = p.x;
    Game.input.right = true;
    step(0.35);
    resetInput();
    check('decorative props are walk-through', p.x > px + 40, 'dx=' + (p.x - px).toFixed(1));
  }

  /* ---------- 4. projectile collision ---------- */
  function testProjectileCollision() {
    Game.beginRun('beginner');
    resetInput();
    const cs = Game.activeState();
    clearField(cs);
    const p = cs.player;

    const e = Game.spawnEnemy(cs, 'shopper', p.x + 400, p.y);
    // a projectile that would cross the whole gap inside a single frame
    cs.projectiles.push({
      kind: 'snail', x: p.x, y: p.y - 40, vx: 40000, vy: 0,
      angle: 0, life: 2, t: 0, owner: 'player'
    });
    const scoreBefore = cs.score;
    step(DT);
    check('fast projectile cannot tunnel through an enemy', !e.alive, 'enemy alive=' + e.alive);
    check('defeated enemy adds to the character score', cs.score === scoreBefore + 1,
      'score=' + cs.score);
    check('death animation is queued', cs.fx.length === 1, cs.fx.length + ' fx');
  }

  /* ---------- 5. auto-targeting ---------- */
  function testAutoTarget() {
    Game.beginRun('beginner');
    resetInput();
    const cs = Game.activeState();
    clearField(cs);
    const p = cs.player;
    p.facing = -1;

    const near = Game.spawnEnemy(cs, 'shopper', p.x + 300, p.y - 10);
    Game.spawnEnemy(cs, 'shopper', p.x - 700, p.y);

    Game.input.fire = true;
    step(DT);
    resetInput();
    check('firing spawns a projectile', cs.projectiles.length === 1);
    check('projectile travels toward the nearest enemy', cs.projectiles[0].vx > 0,
      'vx=' + cs.projectiles[0].vx.toFixed(0));
    check('facing follows the shot', p.facing === 1);
  }

  /* ---------- 6. respawn rules ---------- */
  function testRespawn() {
    Game.beginRun('beginner');
    resetInput();
    const cs = Game.activeState();
    clearField(cs);
    const p = cs.player;

    const e = Game.spawnEnemy(cs, 'shopper', Game.cam.x + 300, p.y);
    cs.projectiles.push({ kind: 'snail', x: p.x, y: p.y - 40, vx: 40000, vy: 0, angle: 0, life: 2, t: 0, owner: 'player' });
    step(DT * 2);   // the dead body is spliced on the following frame
    check('dead enemy leaves the field and is queued', cs.enemies.length === 0 && cs.pending.length === 1,
      'enemies=' + cs.enemies.length + ' pending=' + cs.pending.length);

    step(2.4);
    check('enemy has not respawned before 3 seconds', cs.enemies.length === 0, 'enemies=' + cs.enemies.length);

    step(0.9);
    const inView = cs.enemies.filter(function (en) {
      return en.x > Game.cam.x - 40 && en.x < Game.cam.x + Game.view.w + 40;
    }).length;
    check('enemy respawns after 3 s inside the visible area', inView >= 1,
      'enemies=' + cs.enemies.length + ' inView=' + inView);

    // an enemy that falls well behind the player is relocated back into view.
    // Move the player out first so cam.x is genuinely ahead of the level start.
    clearField(cs);
    p.x = 1800;
    step(1.2);
    const behind = Game.spawnEnemy(cs, 'shopper', Game.cam.x - 400, p.y);
    step(DT);
    check('enemy far behind the player is moved back into view',
      behind.x > Game.cam.x && behind.x < Game.cam.x + Game.view.w && behind.x > p.x - 400,
      'x=' + behind.x.toFixed(0) + ' cam=' + Game.cam.x.toFixed(0) + ' view=' + Game.view.w);
  }

  /* ---------- 7. enemy projectiles ---------- */
  function testEnemyProjectiles() {
    Game.beginRun('beginner');
    resetInput();
    const cs = Game.activeState();
    clearField(cs);
    const p = cs.player;

    cs.enemyProjectiles.push({ kind: 'pricetag', x: Game.cam.x - 400, y: p.y - 40, vx: -200, vy: 0, angle: Math.PI, life: 4, t: 0, owner: 'enemy' });
    step(DT);
    check('enemy projectile is removed once it leaves the viewport', cs.enemyProjectiles.length === 0,
      'count=' + cs.enemyProjectiles.length);

    // no tracking after launch
    const pr = { kind: 'pricetag', x: p.x + 500, y: p.y - 40, vx: -300, vy: 0, angle: Math.PI, life: 4, t: 0, owner: 'enemy' };
    cs.enemyProjectiles.push(pr);
    const vx0 = pr.vx;
    const vy0 = pr.vy;
    Game.input.down = true;
    step(0.1);
    resetInput();
    check('enemy projectile does not track the player after launch', pr.vx === vx0 && pr.vy === vy0,
      'vx ' + vx0 + ' -> ' + pr.vx);
  }

  /* ---------- 8. firing caps per difficulty ---------- */
  function testFiringCaps() {
    const caps = { beginner: 1, intermediate: 1, expert: 2 };
    const counts = { beginner: 3, intermediate: 4, expert: 5 };

    Object.keys(caps).forEach(function (diff) {
      Game.beginRun(diff);
      resetInput();
      const cs = Game.activeState();
      clearField(cs);
      const p = cs.player;
      p.grace = 0;
      for (let i = 0; i < counts[diff]; i++) {
        const e = Game.spawnEnemy(cs, cs.level.enemyTypes[0], p.x + 150 + i * 60, p.y);
        e.fireCd = 0;
      }
      step(0.2);
      const firing = cs.enemies.filter(function (e) { return e.firingUntil > Game.time; }).length;
      check(diff + ': at most ' + caps[diff] + ' enemy fires at once', firing <= caps[diff], 'firing=' + firing);
      check(diff + ': ' + counts[diff] + ' enemies on the field', cs.enemies.length >= counts[diff],
        'enemies=' + cs.enemies.length);
    });
  }

  /* ---------- 9. player damage ---------- */
  function testPlayerDamage() {
    Game.beginRun('beginner');
    resetInput();
    const cs = Game.activeState();
    clearField(cs);
    const p = cs.player;
    p.state = 'alive';
    p.grace = 0;

    cs.enemyProjectiles.push({ kind: 'pricetag', x: p.x, y: p.y - 40, vx: 0, vy: 0, angle: 0, life: 4, t: 0, owner: 'enemy' });
    step(DT);
    check('hit starts the blinking / spinning death animation', p.state === 'dying', 'state=' + p.state);

    step(1.4);
    check('player is reset to the stage start position',
      p.state === 'alive' && p.x === cs.level.spawn.x && p.y === cs.level.spawn.y,
      'x=' + p.x.toFixed(0) + ' y=' + p.y.toFixed(0));
    check('enemies may not shoot for 3 s after respawn', p.grace > 2.4, 'grace=' + p.grace.toFixed(2));

    const e = Game.spawnEnemy(cs, 'shopper', p.x + 140, p.y);
    e.fireCd = 0;
    step(0.5);
    check('no enemy shot is created during the grace period',
      cs.enemyProjectiles.length === 0 && e.firingUntil === 0,
      'shots=' + cs.enemyProjectiles.length);

    step(3.2);
    check('enemies shoot again once the grace period ends',
      cs.enemyProjectiles.length > 0 || e.firingUntil > 0 || p.state === 'dying',
      'shots=' + cs.enemyProjectiles.length + ' firingUntil>now=' + (e.firingUntil > Game.time) + ' state=' + p.state);
  }

  /* ---------- 9b. several shots in flight at once ---------- */
  function testConcurrentEnemyShots() {
    Game.beginRun('beginner');
    resetInput();
    const cs = Game.activeState();
    clearField(cs);
    const p = cs.player;
    p.state = 'alive';
    p.grace = 0;
    p.x = 1200;
    step(0.3);                      // let the camera settle around the player
    const before = runtimeErrors.length;
    const py = p.y - 40;
    // index 0 stays harmlessly inside the viewport, index 1 is the shot that lands.
    cs.enemyProjectiles.push({ kind: 'pricetag', x: Game.cam.x + 30, y: py, vx: -200, vy: 0, angle: Math.PI, life: 4, t: 0, owner: 'enemy' });
    cs.enemyProjectiles.push({ kind: 'pricetag', x: p.x, y: py, vx: 0, vy: 0, angle: 0, life: 4, t: 0, owner: 'enemy' });
    captureErrors(function () { step(DT); }, 'two shots in flight');
    check('a hit while another shot is still in flight does not throw',
      runtimeErrors.length === before, runtimeErrors.slice(before, before + 2).join(' | '));
    check('the hit still kills the player and clears every shot',
      p.state === 'dying' && cs.enemyProjectiles.length === 0,
      'state=' + p.state + ' shots=' + cs.enemyProjectiles.length);
  }

  /* ---------- 9c. soak: every character x every difficulty, random play ---------- */
  function testSoakNoCrashes() {
    const before = runtimeErrors.length;
    const diffs = ['beginner', 'intermediate', 'expert'];
    const keys = Object.keys(LVL.LEVELS);
    let seed = 20261221;
    const rnd = function () {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed / 0x7fffffff;
    };
    let maxPlayerShots = 0, maxEnemyShots = 0, hits = 0;

    for (let d = 0; d < diffs.length; d++) {
      Game.beginRun(diffs[d]);
      for (let k = 0; k < keys.length; k++) {
        Game.setActive(keys[k]);
        const cs = Game.activeState();
        const p = cs.player;
        for (let f = 0; f < 8 * 60; f++) {
          const i = Game.input;
          i.right = rnd() < 0.7;
          i.left = rnd() < 0.25;
          i.up = rnd() < 0.3;
          i.down = rnd() < 0.3;
          i.fire = rnd() < 0.5;
          if (p.state !== 'alive') { i.left = i.right = i.up = i.down = i.fire = false; hits++; }
          // keep a harmless shot queued *ahead* of the live ones so a hit never
          // lands on the last loop index — that is the configuration that used
          // to crash when the hit cleared the whole list mid-iteration.
          if (f % 25 === 0 && cs.enemyProjectiles.length < 6) {
            cs.enemyProjectiles.unshift({
              kind: 'tracer', x: Game.cam.x + 30, y: Game.cam.y + 20,
              vx: -260, vy: 0, angle: Math.PI, life: 0.6, t: 0, owner: 'enemy'
            });
          }
          Game.step(DT);
          if (cs.projectiles.length > maxPlayerShots) maxPlayerShots = cs.projectiles.length;
          if (cs.enemyProjectiles.length > maxEnemyShots) maxEnemyShots = cs.enemyProjectiles.length;
        }
        resetInput();
        check('soak: ' + keys[k] + ' on ' + diffs[d] + ' runs without errors',
          runtimeErrors.length === before, runtimeErrors.slice(before, before + 1).join(' | '));
      }
    }
    resetInput();
    check('soak: no projectile pile-up (' + hits + ' hits taken)',
      maxPlayerShots <= 30 && maxEnemyShots <= 30,
      'max player=' + maxPlayerShots + ' max enemy=' + maxEnemyShots);
    Game.beginRun('beginner');
  }

  /* ---------- 10. mission completion ---------- */
  function testMissionCompletion() {
    Game.beginRun('beginner');
    resetInput();
    const cs = Game.activeState();
    const t = cs.level.target;

    // tapping / clicking the objective must never complete the mission
    const screenX = t.x + t.w / 2 - Game.cam.x;
    const screenY = t.y + t.h / 2 - Game.cam.y;
    document.getElementById('game-canvas').dispatchEvent(new MouseEvent('click', {
      clientX: screenX, clientY: screenY, bubbles: true
    }));
    step(0.2);
    check('clicking the objective does not complete the mission', !cs.completed);

    // standing far away is not enough
    cs.player.x = t.x - 400;
    cs.player.y = t.y + t.h - 20;
    step(0.2);
    check('distance alone does not complete the mission', !cs.completed);

    // touching the target boundary does
    cs.player.x = t.x + 4;
    cs.player.y = t.y + t.h - 20;
    step(0.1);
    check('touching the target completes the mission', cs.completed);

    const banner = document.getElementById('mission-banner');
    check('mission completed notification is shown', !banner.classList.contains('hidden'), banner.textContent);

    const tab = document.querySelector('.char-tab[data-key="adriano"]');
    check('completed character tab is greyed out', tab.classList.contains('completed'));
    check('completed tab reads "Mission Completed"', /Mission Completed/.test(tab.textContent));
    check('completed character can no longer be played', Game.setActive('adriano') === false);
    check('another character took over automatically', Game.active === 'pali', 'active=' + Game.active);

    // scores stay independent per character
    check('scores are per character', Game.characters.pali.score === 0 && Game.characters.adriano.score >= 0);
  }

  /* ---------- 11. end game ---------- */
  function testEndGame() {
    Game.beginRun('intermediate');
    resetInput();
    const keys = Object.keys(LVL.LEVELS);
    keys.slice(0, 5).forEach(function (k) { Game.characters[k].completed = true; });

    const last = keys[5];
    Game.setActive(last);
    const cs = Game.activeState();
    const t = cs.level.target;
    cs.player.x = t.x + t.w / 2;
    cs.player.y = t.y + t.h - 20;
    step(0.1);
    check('finishing the sixth mission starts the end game', Game.state === 'endgame', 'state=' + Game.state);

    global.CSIGA.EndGame.start();
    check('end game scene 1 is the pub exterior', global.CSIGA.EndGame.scene === 1);
    step(0);
    for (let i = 0; i < 60 * 13; i++) global.CSIGA.EndGame.update(DT);
    check('end game reaches scene 2 (inside the pub)', global.CSIGA.EndGame.scene === 2,
      'scene=' + global.CSIGA.EndGame.scene);

    Game.restart();
    check('restart returns to the intro screen', Game.state === 'intro');
    check('restart clears mission progress',
      Object.keys(Game.characters).every(function (k) { return !Game.characters[k].completed; }) ||
      Object.keys(Game.characters).length === 0);
  }

  /* ---------- 11. rendering ---------- */
  function testRendering() {
    const EG = global.CSIGA.EndGame;
    const keys = Object.keys(LVL.LEVELS);

    keys.forEach(function (key) {
      Game.beginRun('beginner');
      if (key !== 'adriano') Game.setActive(key);
      const cs = Game.activeState();
      clearField(cs);
      // stand next to the objective and snap the camera onto it, so the render
      // check does not depend on how far the camera smoothing has travelled
      const t = cs.level.target;
      cs.player.x = t.x - 150;
      cs.player.y = t.y + t.h - 20;
      Game.cam.x = U.clamp(cs.player.x - Game.view.w / 2, 0, Math.max(0, cs.level.width - Game.view.w));
      Game.cam.y = U.clamp(cs.player.y - Game.view.h * 0.62, 0, Math.max(0, cs.level.worldHeight - Game.view.h));
      captureErrors(function () { Game.renderFrame(); }, key);

      // a blank or flat canvas scores 1-3; every themed level scores far above this
      check(key + ': the level paints a detailed scene', distinctColours() > 40,
        'colours=' + distinctColours());

      const peak = regionPeak(t.x - Game.cam.x, t.y - Game.cam.y, t.w, t.h);
      check(key + ': the target is drawn and visually emphasised', peak > 120,
        'peak=' + peak.toFixed(0) +
        ' screen=(' + (t.x - Game.cam.x).toFixed(0) + ',' + (t.y - Game.cam.y).toFixed(0) + ')' +
        ' size=' + t.w + 'x' + t.h +
        ' cam=(' + Game.cam.x.toFixed(0) + ',' + Game.cam.y.toFixed(0) + ')' +
        ' view=' + Game.view.w + 'x' + Game.view.h +
        ' canvas=' + Game.canvas.width + 'x' + Game.canvas.height);

      const p = cs.player;
      const pPeak = regionPeak(p.x - Game.cam.x - 30, p.y - Game.cam.y - 90, 60, 90);
      check(key + ': the player is drawn', pPeak > 120, 'peak=' + pPeak.toFixed(0));
    });

    // both closing scenes must actually paint their content
    Game.beginRun('beginner');
    keys.forEach(function (k) { Game.characters[k].completed = true; });
    Game.state = 'endgame';
    EG.start();
    captureErrors(function () { EG.update(DT); Game.renderFrame(); }, 'scene1');
    check('scene 1 paints the pub exterior', distinctColours() > 40, 'colours=' + distinctColours());

    EG.scene = 2;
    EG.t = 3;
    captureErrors(function () { Game.renderFrame(); }, 'scene2');
    const view = Game.view;
    const tablePeak = regionPeak(view.w * 0.2, view.h * 0.45, view.w * 0.6, view.h * 0.4);
    check('scene 2 paints the table and the six friends', tablePeak > 120, 'peak=' + tablePeak.toFixed(0));

    check('no runtime errors while rendering', runtimeErrors.length === 0,
      runtimeErrors.slice(0, 3).join(' | '));
  }

  /* ---------- runner ---------- */
  function run() {
    Game.running = false;   // stop the animation loop so stepping is deterministic

    testLevelContent();
    testMovement();
    testBlocking();
    testProjectileCollision();
    testAutoTarget();
    testRespawn();
    testEnemyProjectiles();
    testFiringCaps();
    testPlayerDamage();
    testConcurrentEnemyShots();
    testSoakNoCrashes();
    testMissionCompletion();
    testEndGame();
    testRendering();

    const passed = results.filter(function (r) { return r.ok; }).length;
    const failed = results.length - passed;

    const pre = document.createElement('pre');
    pre.id = 'test-output';
    pre.style.cssText = 'position:fixed;inset:0;z-index:9999;margin:0;padding:16px;overflow:auto;' +
      'background:#0b1222;color:#eaf0ff;font:12px/1.5 monospace;white-space:pre-wrap;';
    let text = 'CSIGA self-test — ' + passed + '/' + results.length + ' passed, ' + failed + ' failed\n\n';
    results.forEach(function (r) {
      text += (r.ok ? 'PASS  ' : 'FAIL  ') + r.name + (r.extra ? '   [' + r.extra + ']' : '') + '\n';
    });
    pre.textContent = text;
    document.body.appendChild(pre);
    global.document.title = 'CSIGA TEST ' + passed + '/' + results.length + (failed ? ' FAILED' : ' OK');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(run, 60); });
  } else {
    setTimeout(run, 60);
  }
})(window);
