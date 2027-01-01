+// smoke_test.js — headless smoke test for CSIGA (no browser needed).
+//
+// Stubs the DOM/canvas/audio APIs, loads the real game.js into a VM context,
+// then drives actual frames through every gameplay scene (all six stages,
+// all three skins), the Santa flyby, and the full Trabant-pub end-scene
+// timeline including the Christmas surprise. Catches ReferenceError/TypeError
+// class bugs that `node --check` cannot see.
+//
+// Usage:  node smoke_test.js        (exit code 0 = all passed)
+'use strict';
const fs = require('fs');
const vm = require('vm');
const path = require('path');

// ---------------- DOM / canvas / audio stubs ----------------
function makeGradient() { return { addColorStop() {} }; }

function makeCtx() {
  const store = {};
  return new Proxy(store, {
    get(t, prop) {
      if (typeof prop === 'symbol') return t[prop];
      if (prop in t) return t[prop];
      if (prop === 'createLinearGradient' || prop === 'createRadialGradient' || prop === 'createPattern') return () => makeGradient();
      if (prop === 'measureText') return (s) => ({ width: String(s).length * 7 });
      if (prop === 'canvas') return { width: 960, height: 600 };
      if (prop === 'getImageData') return () => ({ data: new Uint8ClampedArray(4), width: 1, height: 1 });
      return () => undefined; // every other ctx method is a no-op
    },
    set(t, prop, v) { t[prop] = v; return true; },
  });
}

function makeEl(tag) {
  return {
    tagName: String(tag).toUpperCase(),
    style: {},
    dataset: {},
    children: [],
    width: 960, height: 600,
    textContent: '', innerHTML: '', value: '',
    classList: {
      _set: new Set(),
      add(...cs) { cs.forEach((c) => this._set.add(c)); },
      remove(...cs) { cs.forEach((c) => this._set.delete(c)); },
      toggle(c, force) { const on = force === undefined ? !this._set.has(c) : !!force; if (on) this._set.add(c); else this._set.delete(c); return on; },
      contains(c) { return this._set.has(c); },
    },
    addEventListener() {}, removeEventListener() {},
    appendChild(c) { this.children.push(c); return c; },
    insertBefore(c) { this.children.push(c); return c; },
    removeChild(c) { return c; },
    remove() {},
    setAttribute() {}, getAttribute() { return null; },
    querySelectorAll() { return []; },
    querySelector() { return null; },
    closest() { return null; },
    getContext() { return this._ctx || (this._ctx = makeCtx()); },
    getBoundingClientRect() { return { left: 0, top: 0, right: 960, bottom: 600, width: 960, height: 600, x: 0, y: 0 }; },
    focus() {}, blur() {}, click() {},
    play() { return Promise.resolve(); }, pause() {}, load() {},
    requestFullscreen() { return Promise.resolve(); },
  };
}

const byId = {};
const documentStub = {
  getElementById(id) { return byId[id] || (byId[id] = makeEl('div')); },
  createElement(tag) { return makeEl(tag); },
  querySelectorAll() { return []; },
  querySelector() { return null; },
  addEventListener() {}, removeEventListener() {},
  body: makeEl('body'),
  documentElement: makeEl('html'),
  hidden: false,
  exitFullscreen() {},
};

class AudioStub {
  constructor(src) { this.src = src || ''; this.volume = 1; this.currentTime = 0; this.loop = false; }
  load() {}
  play() { return Promise.resolve(); }
  pause() {}
  addEventListener() {}
  removeEventListener() {}
  dispatchEvent() { return true; }
}
class ImageStub {
  constructor() { this.onload = null; this.onerror = null; this._src = ''; this.width = 64; this.height = 64; }
  set src(v) { this._src = v; const f = this.onload; if (f) setTimeout(() => f({ target: this }), 0); }
  get src() { return this._src; }
  addEventListener() {}
  removeEventListener() {}
}
class AudioContextStub {
  constructor() { this.state = 'running'; this.currentTime = 0; this.destination = {}; this.sampleRate = 44100; }
  createGain() { return { gain: { value: 1, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} }; }
  createOscillator() { return { type: 'sine', frequency: { value: 440, setValueAtTime() {}, linearRampToValueAtTime() {} }, connect() {}, start() {}, stop() {} }; }
  createBufferSource() { return { buffer: null, loop: false, connect() {}, start() {}, stop() {} }; }
  createBuffer(_ch, len) { return { getChannelData: () => new Float32Array(len), length: len }; }
  resume() { return Promise.resolve(); }
  suspend() { return Promise.resolve(); }
  close() { return Promise.resolve(); }
}

const sandbox = {
  console,
  document: documentStub,
  navigator: { userAgent: 'Mozilla/5.0 (X11) Linux x86_64', maxTouchPoints: 0, language: 'en' },
  location: { protocol: 'http:', href: 'http://localhost/index.html' },
  localStorage: {
    _m: new Map(),
    getItem(k) { return this._m.has(k) ? this._m.get(k) : null; },
    setItem(k, v) { this._m.set(k, String(v)); },
    removeItem(k) { this._m.delete(k); },
  },
  performance: { now: () => Date.now() },
  requestAnimationFrame() { return 1; }, // the harness drives gameLoop manually
  cancelAnimationFrame() {},
  setTimeout, clearTimeout, setInterval, clearInterval,
  Audio: AudioStub,
  Image: ImageStub,
  AudioContext: AudioContextStub,
  webkitAudioContext: AudioContextStub,
  fetch() { return Promise.resolve({ ok: true, status: 200, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) }); },
  innerWidth: 960, innerHeight: 600,
  devicePixelRatio: 1,
  matchMedia() { return { matches: false, addEventListener() {}, addListener() {} }; },
  addEventListener() {}, removeEventListener() {},
  screen: { width: 960, height: 600, orientation: { type: 'landscape-primary', addEventListener() {} } },
  alert() {}, confirm: () => true, prompt: () => null,
};
sandbox.window = sandbox;
sandbox.self = sandbox;

const context = vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(__dirname, 'game.js'), 'utf8'), context, { filename: 'game.js' });
// Bonus engine file (ideas2 #9): registers BONUS_ENGINES.wimbledon
vm.runInContext(fs.readFileSync(path.join(__dirname, 'bonus_mission_wimbledon.js'), 'utf8'), context, { filename: 'bonus_mission_wimbledon.js' });

// ---------------- Test scenarios (run inside the same VM context) ----------------
const testScript = `
(async function () {
  const out = [];
  let failed = 0;
  function step(name, fn) {
    try {
      const r = fn();
      if (r && typeof r.then === 'function') {
        return r.then(
          () => { out.push('PASS  ' + name); },
          (e) => {
            failed++;
            const lines = (e && e.stack ? e.stack : String(e)).split('\\n').slice(0, 3).join(' | ');
            out.push('FAIL  ' + name + '  ->  ' + lines);
          }
        );
      }
      out.push('PASS  ' + name);
    }
    catch (e) {
      failed++;
      const lines = (e && e.stack ? e.stack : String(e)).split('\\n').slice(0, 3).join(' | ');
      out.push('FAIL  ' + name + '  ->  ' + lines);
    }
  }
  let vt = 1000;
  function frames(n) {           // drive real gameLoop frames
    for (let i = 0; i < n; i++) { vt += 16.7; gameLoop(vt); }
  }
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // Season helpers: gameLoop re-checks the real season every 5s of game time,
  // so tests that force a season pause that check first and restore after.
  let realSeason = SEASON;
  function forceSeason(s) {
    seasonCheckAt = 1e9; // effectively disable the midnight auto-check
    applySeason(s);
    recalcLevels();
  }
  function restoreSeason() {
    applySeason(realSeason);
    recalcLevels();
    seasonCheckAt = 5000;
  }

  difficulty = 'beginner';

  // 1. Every stage: create its state and run ~4s of real frames with shooting
  for (let i = 0; i < 6; i++) {
    step('stage ' + i + ' gameplay frames', function () {
      currentChar = i;
      charGameStates[i] = createCharGameState(i);
      gameState = 'gameplay';
      keys.Space = true;
      frames(240);
      keys.Space = false;
      keys.KeyD = true; frames(30); keys.KeyD = false;   // move right
      keys.ShiftLeft = true; frames(30); keys.ShiftLeft = false; // run
      frames(30);
    });
  }

  // 2. All three skins render during gameplay
  for (const skin of ['rectangles', 'vector', 'cartoon']) {
    step('skin "' + skin + '" gameplay frames', function () {
      setCharacterSkin(skin);
      currentChar = 1;
      frames(60);
      currentChar = 4;
      frames(60);
    });
  }
  setCharacterSkin('cartoon');

  // 3. Santa flyby: force a full pass in the forest and in Switzerland.
  //    Santa only flies during the Christmas season (Dec 1-26), so force it.
  forceSeason('christmas');
  step('santa flyby full pass (forest + swiss)', function () {
    currentChar = 1;
    nextSantaAt = globalClock;
    frames(500);              // ~8.3s: pass starts and completes
    if (santaFly !== null) throw new Error('flyby did not finish (santaFly still set)');
    currentChar = 4;
    nextSantaAt = globalClock;
    frames(500);
    if (santaFly !== null) throw new Error('swiss flyby did not finish');
    // mid-flight render at several progress points (bubble windows included)
    nextSantaAt = globalClock - 1000;
    frames(5);
    drawSantaFlyby(1); drawSantaFlyby(4);
  });
  restoreSeason();

  // 3b. Shootable Santa flyby: both dying animations (sleigh_fire + santa_fall).
  //      Santa only flies during the Christmas season, so force it here too.
  forceSeason('christmas');
  step('santa flyby shootable: sleigh_fire and santa_fall animations', function () {
    currentChar = 1;
    const st = charGameStates[1];
    // Hermetic: no shooters and a fresh life pool, so combat can never trigger
    // gameover mid-animation and freeze the flyby (flaky failure).
    st.enemies.length = 0;
    st.enemyProjectiles.length = 0;
    lives = 3;
    for (const mode of ['sleigh_fire', 'santa_fall']) {
      santaFly = { start: globalClock - 2500, dur: 7000, dir: 1, baseY: 90, hitMode: null };
      const pos = santaFlyPos(santaFly, globalClock);
      const proj = { x: st.camera.x + pos.cx, y: st.camera.y + pos.cy - 10, w: 12, h: 12 };
      if (!hitSantaFlyby(st, proj, mode)) throw new Error('expected hitSantaFlyby to hit in mode ' + mode);
      if (santaFly.hitMode !== mode) throw new Error('wrong hitMode: ' + santaFly.hitMode);
      // second hit while already dying must be ignored
      if (hitSantaFlyby(st, proj, mode)) throw new Error('hitSantaFlyby should ignore already-dying Santa');
      // step frames until animation completes and clears santaFly
      frames(500);
      if (santaFly !== null) throw new Error('santaFly did not clear after ' + mode);
    }
  });
  restoreSeason();

  // 4. Christmas trees actually render as decorations in both scenes
  //    (Christmas-season-only, so force that season for the generation check)
  forceSeason('christmas');
  step('xmastree decorations draw (forest + swiss)', function () {
    for (const idx of [1, 4]) {
      const st = charGameStates[idx];
      const has = st.decorations.some(d => d.type === 'xmastree');
      if (!has) throw new Error('no xmastree decorations generated for stage ' + idx);
      const cam = { x: 500, y: 0 };
      drawDecorations(idx, cam);
      drawBackground(idx, cam);
    }
  });
  restoreSeason();

  // 5. Winter theme: reversible, decorations, split scenes and Santa gating
  step('winter off: all stages render normal themes', function () {
    WINTER_MODE = false;
    recalcLevels();
    if (isSplitScene(3) || isSplitScene(5)) throw new Error('split scenes active with winter off');
    for (let i = 0; i < 6; i++) {
      currentChar = i;
      const cam = { x: 800, y: 0 };
      drawBackground(i, cam);
      drawDecorations(i, cam);
      // Switzerland (stage 4) is snowy all year round by design; every other
      // stage must be completely free of winter decorations.
      if (i === 4) continue;
      for (const d of charGameStates[i].decorations) {
        if (d.type === 'snowman' || d.type === 'snowpatch') throw new Error('snow decoration with winter off');
      }
    }
    WINTER_MODE = true;
    recalcLevels();
  });
  step('winter on: split scenes (outdoor / split / indoor cameras)', function () {
    WINTER_MODE = true;
    recalcLevels();
    currentChar = 3;
    charGameStates[3] = createCharGameState(3);
    drawBackground(3, { x: 0, y: 0 });      // fully outdoor
    drawBackground(3, { x: 2100, y: 0 });   // split view: wall + doorway
    drawBackground(3, { x: 4200, y: 0 });   // fully indoor (boss area)
    currentChar = 5;
    charGameStates[5] = createCharGameState(5);
    drawBackground(5, { x: 0, y: 0 });
    drawBackground(5, { x: 2400, y: 0 });
    drawBackground(5, { x: 4500, y: 0 });
    for (const idx of [3, 5]) {
      const st = charGameStates[idx];
      if (!st.decorations.some(d => d.type === 'snowman' && d.x < SPLIT_X)) {
        throw new Error('no outdoor snowmen in split scene ' + idx);
      }
      for (const d of st.decorations) {
        if ((d.type === 'snowman' || d.type === 'snowpatch') && d.x >= SPLIT_X) {
          throw new Error('snow decoration indoors in split scene ' + idx);
        }
      }
    }
    if (!camOutdoors({ x: 0, y: 0 })) throw new Error('camOutdoors wrong at x=0');
    if (camOutdoors({ x: 4200, y: 0 })) throw new Error('camOutdoors wrong at x=4200');
  });
  // Santa only flies during the Christmas season, so force it for the flyby
  // check (winter decorations come along with the Christmas season anyway).
  forceSeason('christmas');
  step('winter on: snowmen in outdoor scenes + santa visits every scene', function () {
    WINTER_MODE = true;
    recalcLevels();
    // (Switzerland's snowmen are year-round and randomized, so they are not
    // checked here; the winter-only stages are deterministic enough.)
    for (const idx of [0, 1, 2]) {
      if (!LEVELS[idx].decorations.some(d => d.type === 'snowman')) {
        throw new Error('no snowman generated for stage ' + idx);
      }
    }
    currentChar = 0;
    // Hermetic: no shooters and a fresh life pool, so combat can never trigger
    // gameover mid-check and freeze the flyby (flaky failure).
    charGameStates[0].enemies.length = 0;
    charGameStates[0].enemyProjectiles.length = 0;
    lives = 3;
    nextSantaAt = globalClock;
    frames(500);
    if (santaFly !== null) throw new Error('city flyby did not finish in winter');
  });
  restoreSeason();

  // 5b. Winter weapon swap: snowball default, per-character swap, button UI
  step('winter weapon swap: snowball default + swap + button + projectile', function () {
    WINTER_MODE = true;
    recalcLevels();
    weaponSwapped = [false,false,false,false,false,false];
    if (activeWeaponType(0) !== 'snowball') throw new Error('winter default weapon is not snowball');
    if (activeWeaponType(5) !== 'snowball') throw new Error('winter default weapon is not snowball (sanyi)');
    weaponSwapped[3] = true;
    if (activeWeaponType(3) !== 'wrenches') throw new Error('swap did not restore gyurka weapons');
    weaponSwapped[3] = false;
    WINTER_MODE = false;
    weaponSwapped[2] = true;
    if (activeWeaponType(2) !== 'clothing') throw new Error('non-winter weapon changed by swap flag');
    weaponSwapped[2] = false;
    WINTER_MODE = true;
    // Button visibility follows the theme
    const wb = document.getElementById('btn-weapon');
    updateWeaponBtn();
    if (wb.classList.contains('hidden')) throw new Error('weapon button hidden in winter');
    WINTER_MODE = false;
    updateWeaponBtn();
    if (!wb.classList.contains('hidden')) throw new Error('weapon button visible outside winter');
    WINTER_MODE = true;
    currentChar = 1;
    updateWeaponBtn();
    // Real projectile: winter gameplay fires snowballs (enemies cleared so the
    // melee jab cannot swallow the shot)
    charGameStates[1] = createCharGameState(1);
    charGameStates[1].enemies.length = 0;
    gameState = 'gameplay';
    keys.Space = true;
    frames(2);
    keys.Space = false;
    if (!charGameStates[1].projectiles.some(p => p.type === 'snowball')) {
      throw new Error('no snowball projectile spawned in winter gameplay');
    }
    // Snowball renders without errors across all skins
    for (const skin of ['rectangles', 'cartoon', 'vector']) {
      setCharacterSkin(skin);
      drawProjectile({ x: 100, y: 100, type: 'snowball', vx: 4, vy: 0, bits: null }, { x: 0, y: 0 });
    }
    setCharacterSkin('cartoon');
    // Winter ground tints render for attis (asphalt) and pali (snow-dusted grass)
    for (const idx of [1, 2]) {
      drawBackground(idx, { x: 800, y: 0 });
      drawDecorations(idx, { x: 800, y: 0 });
    }
  });

  // 5c. Bejgli plates in Pali's forest: both variants generate, pali only,
  //     and they draw cleanly at many cameras in both themes
  // Bejgli plates are Christmas-season-only, so force that season for the
  // generation check; the drawing loop below still toggles winter itself.
  forceSeason('christmas');
  step('bejgli decorations: pali-only generation + clean drawing', function () {
    recalcLevels();
    const pali = LEVELS[1].decorations;
    const plain = pali.filter(d => d.type === 'bejgli');
    const csiga = pali.filter(d => d.type === 'csigabejgli');
    if (plain.length === 0) throw new Error('no plain bejgli plates generated in pali forest');
    if (csiga.length === 0) throw new Error('no csiga-bejgli plates generated in pali forest');
    for (let i = 0; i < 6; i++) {
      if (i === 1) continue;
      if (LEVELS[i].decorations.some(d => d.type === 'bejgli' || d.type === 'csigabejgli')) {
        throw new Error('bejgli decoration leaked into stage ' + i);
      }
    }
    currentChar = 1;
    for (const winter of [false, true]) {
      WINTER_MODE = winter;
      recalcLevels();
      charGameStates[1] = createCharGameState(1);
      for (const cx of [0, 700, 1800, 3000, 4400]) {
        drawDecorations(1, { x: cx, y: 0 });
      }
    }
    WINTER_MODE = true;
    recalcLevels();
  });
  restoreSeason();

  // 6. End scene: exterior walk-in + full interior Christmas timeline, all skins
  step('endgame exterior frames', function () {
    gameState = 'endgame';
    const dur = 5 * 900 + 3200 + 1400;
    for (const e of [0, 1500, 3000, 5000, 7000, 9000, dur - 100]) {
      endState = { start: Date.now() - e, phase: 'exterior', exteriorDur: dur };
      renderEndgame(vt);
    }
  });
  step('endgame interior + christmas timeline (cartoon)', function () {
    gameState = 'endgame';
    for (const e of [0, 2900, 3300, 4500, 5400, 7000, 8200, 8700, 9100, 9600, 11000, 12500, 20000]) {
      endState = { start: Date.now() - e, phase: 'interior', exteriorDur: 0 };
      renderEndgame(vt);
    }
  });
  for (const skin of ['rectangles', 'vector']) {
    step('endgame interior + christmas timeline (' + skin + ')', function () {
      setCharacterSkin(skin);
      gameState = 'endgame';
      for (const e of [0, 3300, 6000, 9100, 9600, 12500]) {
        endState = { start: Date.now() - e, phase: 'interior', exteriorDur: 0 };
        renderEndgame(vt);
      }
    });
  }
  setCharacterSkin('cartoon');

  // 6b. New Year end scene: exterior fireworks -> short interior toast -> the
  //     outdoor party with the big BÚÉK! (renderPubOutsideParty), plus the
  //     menu banner/UI gating.
  step('endgame NY outdoor party: phases + renderPubOutsideParty', function () {
    forceSeason('newyear');
    gameState = 'endgame';
    const dur = 5 * 900 + 3200 + 1400;
    try {
      // exterior: the fireworks engine spawns rockets over the pub street
      endState = { start: Date.now() - 3000, phase: 'exterior', exteriorDur: dur };
      endFw.rockets = []; endFw.bursts = []; endFw.nextAt = globalClock - 10;
      updateEndFireworks(globalClock);
      if (endFw.rockets.length !== 1) {
        throw new Error('NY end fireworks did not spawn a rocket [NY_MODE=' + NY_MODE + ', len=' + endFw.rockets.length + ', gc=' + Math.round(globalClock) + ', nextAt=' + Math.round(endFw.nextAt) + ', fnOK=' + (typeof updateEndFireworks === 'function') + ']');
      }
      renderEndgame(vt);
      // the interior -> outside transition fires 5s into the interior phase
      endState = { start: Date.now() - (dur + 5200), phase: 'interior', exteriorDur: dur };
      renderEndgame(vt);
      if (endState.phase !== 'outside') throw new Error('NY end scene did not move to the outdoor party');
      // the party renders across the whole walk-out timeline on every skin
      for (const skin of ['rectangles', 'vector', 'cartoon']) {
        setCharacterSkin(skin);
        for (const e of [0, 900, 1800, 2600, 4000, 6000]) {
          endState = { start: Date.now() - e, phase: 'outside', exteriorDur: dur, outsideStart: 0 };
          renderEndgame(vt);
        }
      }
      setCharacterSkin('cartoon');
    } finally {
      restoreSeason();
    }
  });

  step('NY menu UI: ny-ui class + banner visibility', function () {
    try {
      forceSeason('newyear');
      updateWinterUI();
      if (!document.body.classList.contains('ny-ui')) throw new Error('ny-ui class not applied in newyear');
      const banner = document.getElementById('ny-banner');
      if (banner.classList.contains('hidden')) throw new Error('ny-banner hidden in newyear');
      forceSeason('christmas');
      updateWinterUI();
      if (document.body.classList.contains('ny-ui')) throw new Error('ny-ui class still applied in christmas');
      if (!banner.classList.contains('hidden')) throw new Error('ny-banner visible outside newyear');
      forceSeason('winter');
      updateWinterUI();
      if (document.body.classList.contains('ny-ui')) throw new Error('ny-ui class still applied in plain winter');
      if (!banner.classList.contains('hidden')) throw new Error('ny-banner visible in plain winter');
    } finally {
      restoreSeason();
    }
  });

  // 7. Winter menu snow overlay: 2s quiet period, slow start, screen-switch
  //    restart, and cleanup when leaving the menus or toggling winter off.
  step('menu snow overlay: quiet period, slow start, cleanup', function () {
    WINTER_MODE = true;
    updateWinterUI();
    if (!document.body.classList.contains('winter-ui')) throw new Error('winter-ui class not applied');
    const introEl = document.getElementById('intro-screen');
    const diffEl = document.getElementById('difficulty-screen');
    introEl.classList.add('active');
    frames(2); // transition fires: timer starts, no flakes during the quiet period
    if (menuSnowFlakes.length !== 0) throw new Error('flakes spawned during the 2s quiet period');
    frames(160); // ~2.7s total: snow has started
    if (menuSnowFlakes.length === 0) throw new Error('no flakes after the quiet period');
    // switching to the difficulty screen restarts the quiet period
    introEl.classList.remove('active');
    diffEl.classList.add('active');
    frames(2);
    if (menuSnowFlakes.length !== 0) throw new Error('flakes not cleared on screen switch');
    frames(160);
    if (menuSnowFlakes.length === 0) throw new Error('no flakes on difficulty screen');
    // leaving the menus clears + hides the overlay
    diffEl.classList.remove('active');
    gameState = 'gameplay';
    frames(2);
    if (menuSnowFlakes.length !== 0) throw new Error('flakes not cleared outside menus');
    // winter cheat off: body class removed, overlay stays hidden
    WINTER_MODE = false;
    updateWinterUI();
    if (document.body.classList.contains('winter-ui')) throw new Error('winter-ui class not removed');
    WINTER_MODE = true;
    updateWinterUI();
    gameState = 'endgame'; // neutral state for anything that follows
  });

  // 8. Bonus missions (ideas2 #8): data-driven side missions for completed
  //    characters — selector popup, frozen scene, separate completion track,
  //    and the skipBoss quick-test mode.
  step('bonus data shape + runtime arrays', function () {
    if (BONUS_MISSIONS.length !== 6) throw new Error('expected 6 bonus lists');
    if (BONUS_MISSIONS[0].length !== 1) throw new Error('Adriano should have 1 bonus mission (the skeleton test mission was removed)');
    if (BONUS_MISSIONS[0][0].name !== 'Wimbledon') throw new Error('Adriano bonus 0 name wrong');
    if (BONUS_MISSIONS[0][0].engine !== 'wimbledon') throw new Error('Wimbledon bonus should use the engine');
    if (!BONUS_ENGINES.wimbledon || typeof BONUS_ENGINES.wimbledon.start !== 'function') throw new Error('wimbledon engine not registered');
    for (let i = 1; i < 6; i++) {
      if (BONUS_MISSIONS[i].length !== 0) throw new Error('only Adriano should have bonus missions');
    }
    if (bonusDone.length !== 6 || activeBonus.length !== 6 || bonusPopupFor !== -1) {
      throw new Error('bonus runtime state wrong');
    }
  });

  step('completed tabs: bonus-open + checkmark vs plain completed', function () {
    completed[0] = true; // has bonus missions -> stays selectable
    completed[1] = true; // no bonus missions  -> stays disabled
    currentChar = 2;
    updateCharacterBar();
    const bar = document.getElementById('character-bar');
    const tabs = bar.children.slice(-6); // stub innerHTML='' does not clear children
    const t0 = tabs[0], t1 = tabs[1];
    if (t0.className.indexOf('bonus-open') < 0) throw new Error('Adriano tab missing bonus-open');
    if (t0.className.indexOf('completed') >= 0) throw new Error('bonus tab must not be grayed out');
    if (t0.innerHTML.indexOf('\u2713') < 0) throw new Error('Adriano tab missing checkmark');
    if (t1.className.indexOf('completed') < 0) throw new Error('Pali tab (no bonuses) must stay completed');
    if (t1.innerHTML.indexOf('\u2713') < 0) throw new Error('Pali tab missing checkmark');
    // routing: unfinished -> switch; completed+bonus -> popup; completed without -> nothing
    selectCharacterEntry(2);
    if (currentChar !== 2) throw new Error('unfinished char should switch directly');
    selectCharacterEntry(0);
    if (bonusPopupFor !== 0) throw new Error('completed char with bonuses should open popup');
    closeBonusSelector();
    selectCharacterEntry(1);
    if (bonusPopupFor !== -1 || currentChar !== 2) throw new Error('completed char without bonuses should do nothing');
  });

  step('bonus popup: list items, frozen scene, resume after close', function () {
    gameState = 'gameplay';
    currentChar = 0;
    charGameStates[0] = createCharGameState(0);
    const box = document.getElementById('bonus-list');
    box.children.length = 0; // stub innerHTML='' does not clear children
    openBonusSelector(0);
    if (bonusPopupFor !== 0) throw new Error('bonusPopupFor not set');
    if (document.getElementById('bonus-overlay').classList.contains('hidden')) throw new Error('overlay still hidden');
    if (box.children.length !== 1) throw new Error('expected 1 bonus item, got ' + box.children.length);
    if (box.children[0].innerHTML.indexOf('Wimbledon') < 0) throw new Error('item 0 missing name');
    // scene frozen while the popup is open
    const clockBefore = charGameStates[0].clock;
    frames(10);
    if (charGameStates[0].clock !== clockBefore) throw new Error('scene updated while popup open');
    // closing resumes the scene
    closeBonusSelector();
    if (bonusPopupFor !== -1) throw new Error('popup not closed');
    if (!document.getElementById('bonus-overlay').classList.contains('hidden')) throw new Error('overlay not hidden after close');
    frames(10);
    if (charGameStates[0].clock === clockBefore) throw new Error('scene did not resume after close');
  });

  step('startBonusMission: fresh skipBoss instance + resume path', function () {
    // The skeleton "Test bonus mission" data entry was removed; inject a
    // runtime skipBoss mission for Adriano (exactly like the 'test' cheat).
    BONUS_MISSIONS[0].push({ name: 'Test bonus mission', desc: 'runtime test run', skipBoss: true });
    startBonusMission(0, 1);
    if (activeBonus[0] !== 1) throw new Error('activeBonus not set');
    const st = charGameStates[0];
    if (!st.skipBoss) throw new Error('state.skipBoss not set');
    if (st.missionDone) throw new Error('fresh bonus state should not be done');
    if (currentChar !== 0) throw new Error('should be playing Adriano');
    if (!document.getElementById('bonus-overlay').classList.contains('hidden')) throw new Error('popup should close on start');
    // same mission still in progress -> resume keeps the same instance
    startBonusMission(0, 1);
    if (charGameStates[0] !== st) throw new Error('resume should keep the same state instance');
  });

  step('skipBoss gate: boss never spawns, control does spawn', function () {
    currentChar = 0;
    gameState = 'gameplay';
    const st = charGameStates[0]; // the skipBoss instance
    st.player.invincible = true; st.player.invTimer = 999999; // stray shots must not interfere
    st.player.x = LEVELS[0].target.x - 300; // inside the boss trigger zone, short of the goal
    st.camera.x = bossPinX(LEVELS[0]);
    frames(10);
    if (st.boss.spawned) throw new Error('boss spawned despite skipBoss');
    // negative control: identical setup without skipBoss does spawn the boss
    const st2 = createCharGameState(0);
    st2.player.invincible = true; st2.player.invTimer = 999999;
    st2.player.x = LEVELS[0].target.x - 300;
    st2.camera.x = bossPinX(LEVELS[0]);
    charGameStates[0] = st2;
    frames(3);
    if (!st2.boss.spawned) throw new Error('control: boss should spawn without skipBoss');
    charGameStates[0] = st; // restore the skipBoss instance
  });

  step('goal unlocks while boss death animation runs (no pass-through miss)', function () {
    const st = createCharGameState(0);
    if (bossGoalLocked(st)) throw new Error('unspawned boss must not lock the goal');
    st.boss.spawned = true; st.boss.active = true;
    if (!bossGoalLocked(st)) throw new Error('live spawned boss must lock the goal');
    st.boss.dying = true; // killing blow landed, 600ms death anim not finished
    if (bossGoalLocked(st)) throw new Error('dying boss (hp 0) must unlock the goal immediately');
    st.boss.dying = false; st.boss.defeated = true;
    if (bossGoalLocked(st)) throw new Error('defeated boss must not lock the goal');
  });

  step('goal touch completes on the bonus track only', function () {
    completed = [true, true, true, true, true, true]; // auto-switch timer finds no character
    activeBonus[0] = 1; // the injected skipBoss mission (see the previous test)
    const st = charGameStates[0];
    st.missionDone = false;
    st.player.x = LEVELS[0].target.x + 10; // touch the goal column
    frames(2);
    if (!st.missionDone) throw new Error('goal touch did not complete the bonus mission');
    if (!bonusDone[0][1]) throw new Error('bonusDone flag not set');
    if (missionStats[0] !== null) throw new Error('bonus completion must not write main-mission stats');
    if (document.getElementById('mission-notification').textContent.indexOf('Bonus mission completed') < 0) {
      throw new Error('bonus completion notification missing');
    }
    // persistence round-trip: bonus flags survive save/load (non-6/6 completed).
    // The injected mission is still in the list here so the saved shape stays
    // consistent; it is removed right after the round-trip.
    completed[5] = false; // keep the save loadable (not all six done)
    saveProgress();
    bonusDone = BONUS_MISSIONS.map(list => list.map(() => false));
    if (!loadProgress()) throw new Error('loadProgress rejected the save');
    if (!bonusDone[0][1]) throw new Error('bonusDone did not survive the round-trip');
    // the runtime mission leaves no trace: drop it and trim the completion track
    BONUS_MISSIONS[0].pop();
    if (Array.isArray(bonusDone[0])) bonusDone[0] = bonusDone[0].slice(0, 1);
    activeBonus[0] = -1;
    completed = [true, true, true, true, true, true];
  });

  // ---------------- 9. Bonus auto-popup + 'test' cheat ----------------
  // These tests exercise real setTimeout behaviour, so they have to await.
  // First drain any timers left pending by the synchronous phase (test 8f
  // leaves a 2500ms auto-switch timer that would race the new popup timer).
  await sleep(2600);
  if (bonusPopupFor >= 0) closeBonusSelector();

  await step('main completion auto-opens bonus popup for a char with bonus missions', async function () {
    gameState = 'gameplay';
    currentChar = 0;
    activeBonus[0] = -1;
    completed = [false, false, false, false, false, false];
    charGameStates[0] = createCharGameState(0);
    bonusAutoSwitchPending = false;
    completeMission(0, charGameStates[0]);
    if (bonusPopupFor !== -1) throw new Error('popup must not open before the notification is readable');
    await sleep(2700);
    if (bonusPopupFor !== 0) throw new Error('bonus popup did not auto-open for char 0');
    if (document.getElementById('bonus-overlay').classList.contains('hidden')) throw new Error('overlay still hidden after auto-open');
    if (!bonusAutoSwitchPending) throw new Error('auto-switch flag was not set');
    closeBonusSelector();
    if (bonusAutoSwitchPending) throw new Error('auto-switch flag must clear when the popup closes');
    if (!document.getElementById('bonus-overlay').classList.contains('hidden')) throw new Error('overlay should hide on close');
    await sleep(400);
    if (currentChar !== 1) throw new Error('deferred auto-switch did not move to char 1 (got ' + currentChar + ')');
  });

  await step('main completion without bonus missions keeps the old auto-switch', async function () {
    if (BONUS_MISSIONS[1].length !== 0) throw new Error('precondition: Pali must have no bonus missions');
    gameState = 'gameplay';
    currentChar = 1;
    completed[1] = false;
    activeBonus[1] = -1;
    charGameStates[1] = createCharGameState(1);
    bonusAutoSwitchPending = false;
    completeMission(1, charGameStates[1]);
    await sleep(2600);
    if (bonusPopupFor !== -1) throw new Error('popup must NOT open for a char without bonus missions');
    if (currentChar !== 2) throw new Error('old auto-switch should move to char 2 (got ' + currentChar + ')');
  });

  await step('test cheat opens the selector with a runtime-injected mission', async function () {
    gameState = 'gameplay';
    currentChar = 4; // Miki: no bonus missions
    bonusPopupFor = -1;
    bonusAutoSwitchPending = false;
    if (BONUS_MISSIONS[4].length !== 0) throw new Error('precondition: Miki must have no bonus missions');
    document.getElementById('bonus-list').children.length = 0; // stub quirk: innerHTML='' keeps children
    // Replicate the cheat body exactly as wired in setupInput (the harness's
    // document.addEventListener is a no-op, so key events cannot be dispatched).
    cheatBuffer = (cheatBuffer + 'test').slice(-6);
    if (cheatBuffer === 'test') {
      cheatBuffer = '';
      if (BONUS_MISSIONS[currentChar].length === 0) {
        BONUS_MISSIONS[currentChar].push({ name: 'Test bonus mission', desc: 'Cheat-injected test run - reach the goal!', skipBoss: true });
      }
      openBonusSelector(currentChar);
    }
    if (cheatBuffer !== '') throw new Error('cheat buffer should reset after a match');
    if (bonusPopupFor !== 4) throw new Error('cheat did not open the selector for char 4');
    if (document.getElementById('bonus-overlay').classList.contains('hidden')) throw new Error('overlay still hidden after cheat');
    if (document.getElementById('bonus-list').children.length !== 1) throw new Error('selector should list the injected mission');
    startBonusMission(4, 0);
    if (activeBonus[4] !== 0) throw new Error('cheat bonus mission was not activated');
    if (!charGameStates[4].skipBoss) throw new Error('injected mission should run with skipBoss');
    if (bonusPopupFor !== -1) throw new Error('selector should close after picking a mission');
    if (bonusAutoSwitchPending) throw new Error('pending flag must clear when a mission is picked');
    // The injected mission is runtime-only: remove it again so nothing persists.
    BONUS_MISSIONS[4].length = 0;
    bonusDone[4] = [];
    activeBonus[4] = -1;
    charGameStates[4] = createCharGameState(4);
  });

  await step('Wimbledon engine: routing, frames, pause freeze/resume', async function () {
    gameState = 'gameplay';
    currentChar = 0;
    startBonusMission(0, 0);
    if (gameState !== 'bonusminigame') throw new Error('state should be bonusminigame (got ' + gameState + ')');
    if (!activeMiniGame) throw new Error('activeMiniGame should be set by the engine');
    if (activeBonus[0] !== 0) throw new Error('activeBonus not set');
    if (!document.getElementById('game-hud').classList.contains('hidden')) throw new Error('HUD should be hidden during the mini-game');
    // frames drive the engine update + render (opening cinematic phase)
    frames(120);
    togglePause();
    if (gameState !== 'paused') throw new Error('pause should engage');
    frames(10); // frozen mini-game render path
    togglePause();
    if (gameState !== 'bonusminigame') throw new Error('resume should return to the mini-game');
    frames(30);
  });

  await step('Wimbledon engine: finishMiniGame flags, notification, auto-switch', async function () {
    completed[0] = true; completed[1] = false;
    finishMiniGame(0, 0);
    if (!bonusDone[0][0]) throw new Error('bonusDone not set');
    if (activeMiniGame) throw new Error('activeMiniGame should be cleared');
    if (gameState !== 'gameplay') throw new Error('should return to gameplay');
    if (document.getElementById('game-hud').classList.contains('hidden')) throw new Error('HUD should be back');
    if (document.getElementById('mission-notification').textContent.indexOf('Wimbledon') < 0) throw new Error('notification missing');
    await sleep(2600); // the 2500ms deferred auto-switch
    if (currentChar !== 1) throw new Error('auto-switch should move to char 1 (got ' + currentChar + ')');
  });

  await step('Wimbledon engine: quitToMainMenu tears the engine down', async function () {
    startBonusMission(0, 0); // engine missions always start fresh
    if (!activeMiniGame || gameState !== 'bonusminigame') throw new Error('precondition: mini-game running');
    quitToMainMenu();
    if (activeMiniGame) throw new Error('activeMiniGame should be null after quit');
    if (activeBonus[0] !== -1) throw new Error('engine mission slot should be freed');
    if (gameState !== 'intro') throw new Error('should be back at the intro');
  });

  await step('character intros: Adriano plays 4 scenes + skips cleanly, no-intro chars start directly', async function () {
    gameState = 'gameplay';
    charIntroPlayed = [false, false, false, false, false, false];
    activeBonus = [-1, -1, -1, -1, -1, -1];
    // Pali has no intro -> starts gameplay directly
    if (maybeStartCharIntro(1)) throw new Error('Pali should not start an intro');
    if (gameState !== 'gameplay') throw new Error('gameState should remain gameplay when no intro');
    // Adriano has an intro -> enters charintro, renders all 4 beats, finishes into gameplay
    if (!maybeStartCharIntro(0)) throw new Error('Adriano should start an intro');
    if (gameState !== 'charintro' || !activeCharIntro) throw new Error('should be in charintro');
    if (document.getElementById('intro-skip-btn').classList.contains('hidden')) throw new Error('skip button should be visible');
    for (const ms of [500, 3500, 7500, 9900]) {
      activeCharIntro.def.render(ctx, ms, activeCharIntro.duration, W, H);
    }
    finishCharIntro();
    if (gameState !== 'gameplay' || activeCharIntro !== null) throw new Error('finishCharIntro did not return to gameplay');
    if (!document.getElementById('intro-skip-btn').classList.contains('hidden')) throw new Error('skip button should hide after finish');
    // Second entry in same playthrough does not replay
    if (maybeStartCharIntro(0)) throw new Error('intro should not replay twice in one playthrough');
  });

  // ---------------- 10. New Year expansion ----------------
  step('NY: champagne decorations on every level, none outside NY', function () {
    forceSeason('newyear');
    try {
      for (let i = 0; i < 6; i++) {
        if (!LEVELS[i].decorations.some(function (d) { return d.type === 'champagne'; })) {
          throw new Error('level ' + i + ' missing champagne decoration under NY');
        }
      }
      forceSeason('winter');
      for (let i = 0; i < 6; i++) {
        if (LEVELS[i].decorations.some(function (d) { return d.type === 'champagne'; })) {
          throw new Error('level ' + i + ' must not have champagne outside the NY season');
        }
      }
    } finally {
      restoreSeason();
    }
  });

  step('NY: gameplay frames on all stages + all skins (party hats/glasses render)', function () {
    forceSeason('newyear');
    try {
      for (const skin of ['rectangles', 'vector', 'cartoon']) {
        setCharacterSkin(skin);
        for (let i = 0; i < 6; i++) {
          currentChar = i;
          charGameStates[i] = createCharGameState(i);
          gameState = 'gameplay';
          frames(60);
        }
      }
      setCharacterSkin('cartoon');
    } finally {
      restoreSeason();
    }
  });

  step('NY: menu fireworks spawn over the intro screen (independent of snow quiet period)', function () {
    forceSeason('newyear');
    try {
      gameState = 'intro';
      const intro = document.getElementById('intro-screen');
      intro.classList.add('active');
      menuSnowScreen = '';
      menuFw.rockets = []; menuFw.bursts = []; menuFw.nextAt = 0;
      let sawFw = false;
      for (let k = 0; k < 40 && !sawFw; k++) {
        frames(10);
        if (menuFw.rockets.length > 0 || menuFw.bursts.length > 0) sawFw = true;
      }
      if (!sawFw) {
        throw new Error('NY menu fireworks did not spawn [age=' + Math.round(globalClock - menuSnowShownAt) + ', nextAt=' + Math.round(menuFw.nextAt) + ']');
      }
      intro.classList.remove('active');
      menuSnowScreen = '';
      menuFw.rockets = []; menuFw.bursts = []; menuFw.nextAt = 0;
    } finally {
      restoreSeason();
    }
  });

  step('Wimbledon NY: fireworks spawn + night renders (intro/border/eta/finish/drive)', function () {
    forceSeason('newyear');
    try {
      const def = BONUS_MISSIONS[0][0] || { name: 'Wimbledon', engine: 'wimbledon' };
      const mg = BONUS_ENGINES.wimbledon.start(0, 0, def);
      if (!mg) throw new Error('wimbledon engine refused to start under NY');
      activeMiniGame = mg;
      gameState = 'bonusminigame';
      const st = mg._debugState();
      let sawFw = false;
      for (let k = 0; k < 40 && !sawFw; k++) {
        frames(10);
        if (st.fw.rockets.length > 0 || st.fw.bursts.length > 0) sawFw = true;
      }
      if (!sawFw) {
        throw new Error('Wimbledon NY fireworks did not spawn [clockMs=' + Math.round(st.clockMs) + ', nextAt=' + Math.round(st.fw.nextAt) + ']');
      }
      for (const phase of ['intro', 'border', 'eta', 'finish']) {
        st.phase = phase;
        st.phaseT = 3;
        mg.render(vt, false);
      }
      st.phase = 'drive';
      frames(5);
      mg.destroy();
      activeMiniGame = null;
      gameState = 'gameplay';
    } finally {
      restoreSeason();
    }
  });

  step('season date boundaries: NY ends Dec 31, plain winter Jan 1-Feb 1', function () {
    const cases = [
      ['christmas', new Date(2026, 11, 1)],
      ['christmas', new Date(2026, 11, 26)],
      ['newyear', new Date(2026, 11, 27)],
      ['newyear', new Date(2026, 11, 31)],
      ['winter', new Date(2027, 0, 1)],
      ['winter', new Date(2027, 0, 31)],
      ['winter', new Date(2027, 1, 1)],
      ['none', new Date(2027, 1, 2)],
      ['none', new Date(2026, 10, 30)],
      ['none', new Date(2027, 2, 1)]
    ];
    for (const c of cases) {
      const got = computeSeason(c[1]);
      if (got !== c[0]) {
        throw new Error('computeSeason(' + c[1].toDateString() + ') = ' + got + ', expected ' + c[0]);
      }
    }
  });

  // The hint chain reschedules itself forever (the inner 1600ms rotate timer
  // is not tracked by stopHints); stop, wait past that window, and stop again
  // so no timer keeps the test process alive after the assertions are done.
  stopHints();
  await sleep(1800);
  stopHints();

  console.log(out.join('\\n'));
  console.log(failed === 0 ? 'SMOKE OK (' + out.length + ' tests)' : 'SMOKE FAILED: ' + failed + ' of ' + out.length);
  if (typeof __report === 'function') __report(failed);
})();
`;

sandbox.__report = (failed) => { process.exitCode = failed === 0 ? 0 : 1; };
vm.runInContext(testScript, context, { filename: 'smoke_tests.js' });
