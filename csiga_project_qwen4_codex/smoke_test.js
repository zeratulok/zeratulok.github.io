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

// ---------------- Test scenarios (run inside the same VM context) ----------------
const testScript = `
(function () {
  const out = [];
  let failed = 0;
  function step(name, fn) {
    try { fn(); out.push('PASS  ' + name); }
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

  // 3. Santa flyby: force a full pass in the forest and in Switzerland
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

  // 4. Christmas trees actually render as decorations in both scenes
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
    nextSantaAt = globalClock;
    frames(500);
    if (santaFly !== null) throw new Error('city flyby did not finish in winter');
  });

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

  console.log(out.join('\\n'));
  console.log(failed === 0 ? 'SMOKE OK (' + out.length + ' tests)' : 'SMOKE FAILED: ' + failed + ' of ' + out.length);
  if (typeof __report === 'function') __report(failed);
})();
`;

sandbox.__report = (failed) => { process.exitCode = failed === 0 ? 0 : 1; };
vm.runInContext(testScript, context, { filename: 'smoke_tests.js' });
