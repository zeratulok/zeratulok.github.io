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

// --- Summonable ally tuning ---
const ALLY_COOLDOWN = 15000;   // ms: the ally recharges automatically after a summon
const ALLY_NAMES = ['Leányzó Monique', 'Sakkozólány Judit', 'Györgyi', 'Mädchen', 'Ehefrau', 'Zasszony'];
function allyName() { return ALLY_NAMES[currentChar] || 'Györgyi'; }
const ALLY_CHARGE_BOOST_MS = 15000; // ms an ally-charge pickup shaves off that recharge
// Ally boost pickup: for a short window the ally's car shoots twice as fast and
// her shots deal double damage (they can even chip the boss during the window).
const ALLY_BOOST_MS = 20000;        // ms the boosted-fire window lasts
const ALLY_BOOST_POWERUP = { type: 'allyboost', icon: '\u26A1', color: '#f1c40f', desc: 'ALLY BOOST! Double fire rate + damage!' };
const ALLY_STUN_MS  = 1400;    // ms an enemy stays stunned as her car passes
const ALLY_BOSS_SHOT_CAP = 3;  // max ally gunshots per summon while the boss fight is on
const FIRE_WINDOW_MS   = 400;  // ms: rolling window counting enemy shots for the maxFiring limit
const POINTER_IDLE_MS  = 5000; // ms: hide mouse indicators after this much mouse inactivity

// Mobile view zoom: on phones the world is rendered into a virtual viewport
// 1/ZOOM the size of the physical screen and the canvas is CSS-stretched back
// to full size, so everything appears at 70% and more of each level fits.
const MOBILE_VIEW_ZOOM = 0.7;

// --- Entity size tuning (single place to adjust scales) ---
const CHAR_SCALE = 1.15;    // characters, enemies and bosses
const PICKUP_SCALE = 1.25;  // collectibles
const PLAYER_W = Math.round(36 * CHAR_SCALE);   // 41
const PLAYER_H = Math.round(60 * CHAR_SCALE);   // 69
const ENEMY_W = Math.round(42 * CHAR_SCALE);    // 48
const ENEMY_H = Math.round(54 * CHAR_SCALE);    // 62
const BOSS_W = Math.round(84 * CHAR_SCALE);     // 97
const BOSS_H = Math.round(108 * CHAR_SCALE);    // 124
const TOKEN_SIZE = Math.round(22 * PICKUP_SCALE);   // 28
const RELIC_SIZE = Math.round(24 * PICKUP_SCALE);   // 30
const POWERUP_SIZE = Math.round(30 * PICKUP_SCALE); // 38
const ONEUP_SIZE = Math.round(26 * PICKUP_SCALE);   // 33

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

// --- Minimal WebAudio SFX ---
// Tiny oscillator blips (shoot/kill/hurt/pickup) with a master volume the
// pause-menu slider controls. Created on the first user gesture (Start Game).
let audioCtx = null, masterGain = null;
// Sound and music start UNMUTED when the page loads or reloads. Whatever the
// player changes afterwards (speaker button + pause sliders) is kept for the
// rest of the session; nothing is restored from storage, so a reload always
// starts at full volume again.
let volumePct = 100;
let lastVolumePct = 100;  // level restored when unmuting (first unmute -> 100%)
// Music channel: also unmuted by default. Every character stage has its own
// looping track (MUSIC_FILES); playback starts with the stage and swaps when
// the character is switched. The Trabant pub end scene has its own track.
let musicPct = 100;
let lastMusicPct = 100;   // level restored when unmuting music
let musicGain = null;
let screenShakeOn = true;
try { screenShakeOn = localStorage.getItem('csiga_shake') !== '0'; } catch (e) {}

function initAudio() {
  if (audioCtx) return;
  try {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    masterGain = masterGain || audioCtx.createGain();
    masterGain.gain.value = (volumePct / 100) * 0.3;
    masterGain.connect(audioCtx.destination);
    musicGain = audioCtx.createGain();
    musicGain.gain.value = 0; // nothing is connected to it until the music lands
    musicGain.connect(masterGain);
  } catch (e) { audioCtx = null; }
  loadSfxFiles();
}

function playTone(freq, dur, type, vol) {
  if (!audioCtx || volumePct <= 0) return;
  if (audioCtx.state !== 'running') {
    // Revive it inside this gesture if we can; never schedule tones into a
    // suspended context (they would all fire at once when it resumes).
    try { audioCtx.resume().catch(() => {}); } catch (e) {}
    return;
  }
  try {
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(vol * 0.5, audioCtx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
    o.connect(g);
    g.connect(masterGain);
    o.start();
    o.stop(audioCtx.currentTime + dur);
  } catch (e) {}
}

// --- File-based sound bank (CC0 audio in sounds/, see sounds/README.md) ---
// Each entry maps a sound name to its mp3. Per-sound base gain and a minimum
// retrigger gap keep overlapping spam (rapid fire, many deaths) from clipping.
const SFX_FILES = {
  shoot: 'sounds/shoot.mp3',
  ally_shoot: 'sounds/ally_shoot.mp3',
  dodge: 'sounds/dodge.mp3',
  hit: 'sounds/hit.mp3',
  enemy_die: 'sounds/enemy_die.mp3',
  scream: 'sounds/scream.mp3',
  shield_hit: 'sounds/shield_hit.mp3',
  hurt: 'sounds/hurt.mp3',
  player_die: 'sounds/player_die.mp3',
  gameover: 'sounds/gameover.mp3',
  car_engine: 'sounds/car_engine.mp3',
  stomp: 'sounds/stomp.mp3',
  boss_boom: 'sounds/boss_boom.mp3',
  boss_rumble: 'sounds/boss_rumble.mp3',
  beep: 'sounds/beep.mp3',
  pickup: 'sounds/pickup.mp3',
  mission: 'sounds/mission.mp3',
  phase2: 'sounds/phase2.mp3',
  click: 'sounds/click.mp3',
  pickup_life: 'sounds/pickup_life.mp3',
  pickup_shield: 'sounds/pickup_shield.mp3',
  pickup_speed: 'sounds/pickup_speed.mp3',
  pickup_power: 'sounds/pickup_power.mp3',
  pickup_heal: 'sounds/pickup_heal.mp3',
  pickup_special: 'sounds/pickup_special.mp3',
  pickup_ally: 'sounds/pickup_ally.mp3',
  pickup_vehicle: 'sounds/pickup_vehicle.mp3',
  coin: 'sounds/coin.mp3',
  enemy_shoot: 'sounds/enemy_shoot.mp3',
  boost: 'sounds/boost.mp3'
};
const SFX_GAIN = {
  shoot: 0.8, ally_shoot: 0.6, dodge: 0.7, hit: 0.8, enemy_die: 0.8, scream: 0.9,
  shield_hit: 0.8, hurt: 0.9, player_die: 0.8, gameover: 0.9, car_engine: 0.9,
  stomp: 2.0, boss_boom: 0.9, boss_rumble: 1.1, beep: 0.5, pickup: 0.7,
  mission: 0.9, phase2: 0.7, click: 0.5,
  pickup_life: 0.8, pickup_shield: 0.75, pickup_speed: 0.75, pickup_power: 0.75,
  pickup_heal: 0.75, pickup_special: 0.75, pickup_ally: 0.75, pickup_vehicle: 0.75,
  coin: 0.8, enemy_shoot: 0.55, boost: 0.9
};
const SFX_MIN_GAP = {
  shoot: 50, ally_shoot: 120, dodge: 150, hit: 60, enemy_die: 90, scream: 350,
  shield_hit: 150, hurt: 200, player_die: 500, gameover: 1500, stomp: 400,
  boss_boom: 500, boss_rumble: 500, beep: 400, pickup: 120, mission: 1000,
  phase2: 1000, click: 80,
  pickup_life: 250, pickup_shield: 120, pickup_speed: 120, pickup_power: 120,
  pickup_heal: 120, pickup_special: 120, pickup_ally: 120, pickup_vehicle: 120,
  coin: 100, enemy_shoot: 120, boost: 150
};
const sfxBuffers = {};    // name -> decoded AudioBuffer (WebAudio path)
const sfxHtmlPool = {};   // name -> [Audio, Audio, Audio] fallback (works on file://)
const sfxLastPlay = {};   // name -> timestamp of last trigger (throttle)
const carEngine = { src: null, el: null }; // looping ally car engine
let goBeepCycle = -1;     // idle "Go -> !" blink beep bookkeeping

function makeHtmlPool(name, file) {
  const pool = [];
  for (let i = 0; i < 3; i++) {
    const a = new Audio(file);
    a.preload = 'auto';
    try { a.load(); } catch (e) {} // start fetching now, not lazily at play time
    pool.push(a);
  }
  sfxHtmlPool[name] = pool;
}

// Preload every sound into HTMLAudio elements at page load. Works on both
// file:// and http(s), so the audio data is buffered before gameplay starts
// and unmuting never waits on a cold load.
function preloadAllSounds() {
  for (const name in SFX_FILES) {
    if (!sfxHtmlPool[name]) makeHtmlPool(name, SFX_FILES[name]);
  }
}

// On http(s) also decode everything into WebAudio buffers (lower latency);
// the preloaded pool stays as a fallback. On file:// the pool is the path and
// fetch would only spam CORS errors, so we skip it entirely.
function loadSfxFiles() {
  const httpOk = location.protocol === 'http:' || location.protocol === 'https:';
  if (!httpOk) return;
  for (const name in SFX_FILES) {
    const file = SFX_FILES[name];
    fetch(file)
      .then(r => r.arrayBuffer())
      .then(buf => audioCtx.decodeAudioData(buf))
      .then(decoded => { sfxBuffers[name] = decoded; })
      .catch(() => {});
  }
}

// Play one named sound. Returns true when something actually played, so the
// sfx* wrappers can fall back to their old oscillator blip when it cannot.
function playSfx(name, volMul) {
  if (volumePct <= 0) return false;
  const mul = volMul === undefined ? 1 : volMul;
  const now = Date.now();
  const gap = SFX_MIN_GAP[name] || 0;
  if (gap > 0 && sfxLastPlay[name] && now - sfxLastPlay[name] < gap) return false;
  sfxLastPlay[name] = now;
  const gain = (SFX_GAIN[name] || 0.8) * mul;
  // Only take the WebAudio path when the context is actually running: a
  // suspended context would silently swallow the sound, and the HTML pool
  // below (which only needs click-activation) is the reliable fallback.
  if (audioCtx && audioCtx.state === 'running' && sfxBuffers[name]) {
    try {
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const src = audioCtx.createBufferSource();
      src.buffer = sfxBuffers[name];
      const g = audioCtx.createGain();
      g.gain.value = gain;
      src.connect(g);
      g.connect(masterGain);
      src.start();
      return true;
    } catch (e) { /* fall through to the HTML pool */ }
  }
  const pool = sfxHtmlPool[name];
  if (pool) {
    for (const a of pool) {
      if (a.paused || a.ended) {
        try {
          a.volume = Math.min(1, gain * (volumePct / 100));
          a.currentTime = 0;
          a.play().catch(() => {});
          return true;
        } catch (e) {}
      }
    }
  }
  return false;
}

// Kick the audio pipeline so the first sound after unmuting is instant:
// resume a suspended context, push a tiny silent buffer through the graph,
// and make sure HTML-pool elements have started loading (file:// path).
function warmUpAudio() {
  if (audioCtx) {
    if (audioCtx.state !== 'running') {
      try { audioCtx.resume().catch(() => {}); } catch (e) {}
    }
    try {
      const b = audioCtx.createBuffer(1, 1, audioCtx.sampleRate);
      const s = audioCtx.createBufferSource();
      s.buffer = b;
      s.connect(masterGain);
      s.start();
    } catch (e) {}
  }
  for (const name in sfxHtmlPool) {
    for (const a of sfxHtmlPool[name]) {
      if (a.readyState === 0) { try { a.load(); } catch (e) {} }
    }
  }
}

// The ally car engine loops while she drives; started/stopped by the summon,
// rescue and stage-reset hooks. The master gain (or the HTML element volume,
// which the pause slider keeps in sync) controls how loud it is.
function startCarEngine() {
  if (carEngine.src || carEngine.el) return;
  warmUpAudio(); // a suspended context would keep the loop silent
  if (audioCtx && audioCtx.state === 'running' && sfxBuffers.car_engine) {
    try {
      const src = audioCtx.createBufferSource();
      src.buffer = sfxBuffers.car_engine;
      src.loop = true;
      const g = audioCtx.createGain();
      g.gain.value = SFX_GAIN.car_engine || 0.7;
      src.connect(g);
      g.connect(masterGain);
      src.start();
      carEngine.src = src;
      return;
    } catch (e) { /* fall through to the HTML element */ }
  }
  try {
    const a = new Audio(SFX_FILES.car_engine);
    a.loop = true;
    a.volume = Math.min(1, (SFX_GAIN.car_engine || 0.7) * (volumePct / 100));
    a.play().catch(() => {});
    carEngine.el = a;
  } catch (e) {}
}

function stopCarEngine() {
  if (carEngine.src) { try { carEngine.src.stop(); } catch (e) {} carEngine.src = null; }
  if (carEngine.el) {
    try { carEngine.el.pause(); carEngine.el.currentTime = 0; } catch (e) {}
    carEngine.el = null;
  }
}

// sfx* wrappers: prefer the recorded file, fall back to the old tone blips so
// the game still has audio if a file fails to load.
function sfxShoot()     { if (!playSfx('shoot')) playTone(520, 0.07, 'square', 0.2); }
function sfxKill()      { if (!playSfx('enemy_die')) playTone(180, 0.12, 'sawtooth', 0.35); }
function sfxHurt()      { if (!playSfx('hurt')) playTone(110, 0.28, 'sawtooth', 0.45); }
function sfxPickup()    { if (!playSfx('pickup')) playTone(880, 0.10, 'sine', 0.35); }
function sfxCoin()      { if (!playSfx('coin')) { playTone(988, 0.07, 'square', 0.28); setTimeout(() => playTone(1319, 0.12, 'square', 0.28), 70); } }
function sfxEnemyShoot() { if (!playSfx('enemy_shoot')) playTone(392, 0.07, 'square', 0.18); }
// Power-up grab sounds: each effect family gets its own sound so every grab
// feels distinct. Themed tokens keep the generic pickup sound; the hidden 1-UP
// uses pickup_life.
const POWERUP_SOUND = {
  espresso: 'pickup_speed', rapid: 'pickup_speed', multitool: 'pickup_speed',
  shell: 'pickup_shield', hardhat: 'pickup_shield', toblerone: 'pickup_shield', firewall: 'pickup_shield',
  spread: 'pickup_power', shake: 'pickup_power', goldbar: 'pickup_power', double: 'pickup_power',
  fondue: 'pickup_heal',
  garlic: 'pickup_special', bait: 'pickup_special', glasses: 'pickup_special', ddos: 'pickup_special',
  admin: 'pickup_ally', allyboost: 'pickup_ally', allycharge: 'pickup_ally',
  mercedes: 'pickup_vehicle'
};
function sfxPowerup(type) {
  const name = POWERUP_SOUND[type] || 'pickup';
  if (!playSfx(name)) playTone(880, 0.10, 'sine', 0.35);
}
function sfxDodge()     { if (!playSfx('dodge')) playTone(300, 0.12, 'sine', 0.15); }
function sfxHit()       { if (!playSfx('hit')) playTone(240, 0.08, 'square', 0.2); }
function sfxScream()    { playSfx('scream'); }
function sfxShieldHit() { if (!playSfx('shield_hit')) playTone(660, 0.12, 'sine', 0.25); }
function sfxPlayerDie() { if (!playSfx('player_die')) playTone(140, 0.40, 'sawtooth', 0.40); }
function sfxGameOver()  { if (!playSfx('gameover')) playTone(90, 0.50, 'sawtooth', 0.35); }
function sfxStomp()     { if (!playSfx('stomp')) playTone(70, 0.35, 'sawtooth', 0.50); }
function sfxBossDie()   { playSfx('boss_boom', 1); playSfx('boss_rumble', 0.9); }
function sfxBeep()      { if (!playSfx('beep')) playTone(880, 0.08, 'square', 0.10); }
function sfxMission()   { if (!playSfx('mission')) playTone(660, 0.25, 'sine', 0.30); }
function sfxPhase2()    { if (!playSfx('phase2')) playTone(440, 0.20, 'sine', 0.25); }
function sfxClick()     { if (!playSfx('click')) playTone(500, 0.05, 'square', 0.12); }
function sfxUiHover()   { playSfx('click', 0.25); } // soft tick when hovering a menu button

// --- Mute / volume control ----------------------------------------------
// The game always starts unmuted. One master mute (HUD speaker button or the
// M key) silences BOTH the sound effects and the music at once; the pause
// menu keeps separate sliders for each channel. Muting remembers both levels
// and zeroes them; unmuting restores them and resumes the tune of the
// current screen (stage music, or the pub track in the end scene).
// Everything funnels through applyVolume()/applyMusicVolume() so the master
// gain, the looping car engine (HTML Audio ignores masterGain), the sliders
// and the button icon stay in sync.
function applyVolume() {
  if (masterGain) masterGain.gain.value = (volumePct / 100) * 0.3;
  if (carEngine.el) carEngine.el.volume = Math.min(1, (SFX_GAIN.car_engine || 0.7) * (volumePct / 100));
  const volEl = document.getElementById('pause-volume');
  if (volEl) volEl.value = volumePct;
  updateMuteBtn();
}
function updateMuteBtn() {
  const btn = document.getElementById('mute-btn');
  if (!btn) return;
  // Muted only when BOTH channels are silent; one audible channel = unmuted.
  const muted = volumePct <= 0 && musicPct <= 0;
  const icon = document.getElementById('mute-icon') || btn;
  icon.textContent = muted ? '\u{1F507}' : '\u{1F50A}';
  btn.title = muted ? 'Unmute sound + music (M)' : 'Mute sound + music (M)';
  btn.classList.toggle('muted', muted);
}
function toggleMute() {
  if (volumePct > 0 || musicPct > 0) {
    // Muting: remember both current levels, then zero them and stop the music.
    lastVolumePct = volumePct;
    lastMusicPct = musicPct;
    volumePct = 0;
    musicPct = 0;
    stopMusic();
  } else {
    // Unmuting: restore the levels from before the mute.
    volumePct = lastVolumePct;
    musicPct = lastMusicPct;
    if (volumePct <= 0 && musicPct <= 0) { volumePct = 100; musicPct = 100; }
    initAudio(); // make sure the context exists even if this is the first gesture
    warmUpAudio(); // make sounds ready immediately after unmuting
    sfxClick();
    if (musicPct > 0) {
      // Resume the tune that belongs to the current screen: the end scene has
      // its own track, engine bonus missions theirs; intro/gameover screens
      // stay silent.
      if (gameState === 'endgame') playEndMusic();
      else if (gameState === 'bonusminigame' && activeBonusEngine === 'wimbledon') playWimbledonMusic();
      else playMusicForChar(currentChar);
    }
  }
  applyVolume();
  applyMusicVolume();
}

// --- Music volume control (unmuted by default, same pattern as sound) ------
// Tracks play through looping HTML Audio elements (they work on file:// too,
// unlike the decoded-buffer WebAudio path), so the volume lives on the
// elements themselves and musicGain stays a silent placeholder.
function applyMusicVolume() {
  if (musicGain) musicGain.gain.value = (musicPct / 100) * 0.3;
  const v = musicVolume();
  for (const k in musicEls) { try { musicEls[k].volume = v; } catch (e) {} }
  const musEl = document.getElementById('pause-music-volume');
  if (musEl) musEl.value = musicPct;
  updateMuteBtn();
}

// --- Per-stage music ---------------------------------------------------------
// One looping track per character; switching characters simply swaps the
// active element. Elements are created lazily and cached, so page load stays
// light and each track streams in on first use. All entry points into a
// stage are click gestures, so autoplay policies allow playback.
const MUSIC_FILES = [
  'sounds/music_adriano.mp3', // Adriano - Szeged streets
  'sounds/music_pali.mp3',    // Pali    - forest house
  'sounds/music_attis.mp3',   // Attis   - residential area
  'sounds/music_gyurka.mp3',  // Gyurka  - Mercedes factory
  'sounds/music_miki.mp3',    // Miki    - Switzerland
  'sounds/music_sanyi.mp3',   // Sanyi   - server room
];
const MUSIC_END_FILE = 'sounds/music_endgame.mp3'; // Trabant pub end scene
const MUSIC_END_XMAS_FILE = 'sounds/music_endgame_christmas.mp3'; // winter (December-January) theme
const MUSIC_WIMBLEDON_FILE = 'sounds/music_wimbledon.mp3'; // Wimbledon bonus road trip
const MUSIC_VOL = 0.5;   // music sits underneath the SFX channel
const musicEls = {};     // charIdx -> looping HTMLAudioElement (lazy)
let musicChar = -1;      // whose track is loaded/playing right now

function musicVolume() { return Math.min(1, (musicPct / 100) * MUSIC_VOL); }

function musicAllowed() {
  return musicPct > 0 && (gameState === 'gameplay' || gameState === 'paused' || gameState === 'bonusminigame' || gameState === 'charintro');
}

function stopMusic() {
  for (const k in musicEls) {
    try { musicEls[k].pause(); musicEls[k].currentTime = 0; } catch (e) {}
  }
  musicChar = -1;
}

function playMusicForChar(idx) {
  const file = MUSIC_FILES[idx];
  if (!file) return;
  if (!musicAllowed()) { stopMusic(); return; }
  const cur = musicEls[idx];
  // Already playing this character's track: only refresh the volume.
  if (musicChar === idx && cur && !cur.paused) { cur.volume = musicVolume(); return; }
  for (const k in musicEls) {
    if (Number(k) !== idx) {
      try { musicEls[k].pause(); musicEls[k].currentTime = 0; } catch (e) {}
    }
  }
  let el = cur;
  if (!el) {
    el = new Audio(file);
    el.loop = true;
    el.preload = 'auto';
    musicEls[idx] = el;
  }
  musicChar = idx;
  el.volume = musicVolume();
  try { el.currentTime = 0; } catch (e) {}
  const p = el.play();
  if (p && p.catch) p.catch(() => {}); // autoplay/decode hiccups stay silent
}

// The Trabant pub end scene plays its own looping celebratory track, cached
// under the 'end' key. The Christmas season swaps in the Christmas track
// instead, cached under 'endXmas'. musicChar becomes the key so the
// stage tracks know to yield. The Wimbledon road-trip bonus mission plays
// its own looping racing tune, cached under 'wimbledon'.
function playEndMusic() {
  if (musicPct <= 0) return;
  stopMusic();
  const xmas = XMAS_MODE;
  const key = xmas ? 'endXmas' : 'end';
  const other = xmas ? 'end' : 'endXmas';
  if (musicEls[other]) { try { musicEls[other].pause(); musicEls[other].currentTime = 0; } catch (e) {} }
  let el = musicEls[key];
  if (!el) {
    el = new Audio(xmas ? MUSIC_END_XMAS_FILE : MUSIC_END_FILE);
    el.loop = true;
    el.preload = 'auto';
    musicEls[key] = el;
  }
  musicChar = key;
  el.volume = musicVolume();
  try { el.currentTime = 0; } catch (e) {}
  const p = el.play();
  if (p && p.catch) p.catch(() => {});
}

// The Wimbledon road-trip bonus mission plays its own looping racing tune,
// cached under the 'wimbledon' key so the stage tracks know to yield.
function playWimbledonMusic() {
  if (musicPct <= 0) return;
  stopMusic();
  let el = musicEls['wimbledon'];
  if (!el) {
    el = new Audio(MUSIC_WIMBLEDON_FILE);
    el.loop = true;
    el.preload = 'auto';
    musicEls['wimbledon'] = el;
  }
  musicChar = 'wimbledon';
  el.volume = musicVolume();
  try { el.currentTime = 0; } catch (e) {}
  const p = el.play();
  if (p && p.catch) p.catch(() => {});
}

let completed = [false,false,false,false,false,false];
// Per-mission star rating records: { timeMs, hits, kills, stars }
let missionStats = [null,null,null,null,null,null];

// --- Bonus/extra missions (data-driven) ---
// Every character has one MAIN mission (their LEVELS[idx] stage); completing
// it is what counts toward "character completed". Optionally a character also
// has side missions listed here. They only become selectable once the main
// mission is done: the tab keeps a checkmark and stays clickable, and clicking
// it opens the bonus mission selector popup. Characters with zero bonus
// missions behave exactly as before (tab disabled once completed) - they just
// get the checkmark too. Each bonus mission runs a fresh instance of its
// owner's own stage (same scene, goal and enemies).
// Def fields:
//   name     - label shown in the selector popup
//   desc     - one-line blurb in the popup
//   skipBoss - true: no boss fight at the goal, a simple reach-the-target run
//   engine   - standalone mini-game engine name (BONUS_ENGINES registry);
//              engine missions bypass the side-scrolling pipeline completely
const BONUS_MISSIONS = [
  [ // Adriano: the Wimbledon road trip (the skeleton test mission was removed)
    { name: 'Wimbledon', desc: 'Drive the Duster from Szeged to the Wimbledon final!', engine: 'wimbledon' }
  ],
  [], // Pali
  [], // Attis
  [], // Gyurka
  [], // Miki
  []  // Sanyi
];
let bonusDone = BONUS_MISSIONS.map(list => list.map(() => false)); // completion flags
let activeBonus = [-1,-1,-1,-1,-1,-1]; // per character: loaded bonus mission index (-1 = main)
let bonusPopupFor = -1; // character whose bonus selector popup is open (-1 = closed)
let bonusAutoSwitchPending = false; // bonus popup was auto-opened after a main mission completion; closing it moves on

// --- Standalone bonus-mission engines (ideas2 #9) ---
// Complex bonus missions can bring their own logic + rendering instead of the
// side-scrolling pipeline. Engines register themselves into BONUS_ENGINES and
// are started through startBonusMiniGame(); mission defs carry an `engine` name.
const BONUS_ENGINES = {};
let activeMiniGame = null; // live engine instance while a mini-game mission runs
let activeBonusEngine = null; // engine name of the running mini-game (music routing)

// --- Progress persistence (localStorage) ---
// Mission progress and scores survive a page refresh; the restart button
// (or GAME OVER -> MAIN MENU) is the only way to wipe the save.
const SAVE_KEY = 'csiga_save_v1';
let saveThrottle = 0;
let resumeSave = false; // intro choice: continue a saved run, or start from beginning

function saveProgress() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({ v: 1, completed, scores, missionStats, relicUnlocked, bonusDone, savedAt: Date.now() }));
  } catch (e) { /* storage unavailable: play without saving */ }
}

function clearProgress() {
  try { localStorage.removeItem(SAVE_KEY); } catch (e) {}
}

// Apply a saved game if one exists. Returns true when progress was resumed.
// A save with all six missions done is ignored — there is nothing left to play.
function loadProgress() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return false;
    const d = JSON.parse(raw);
    if (!d || d.v !== 1 || !Array.isArray(d.completed) || d.completed.length !== 6) return false;
    if (d.completed.every(Boolean)) return false;
    completed = d.completed.map(Boolean);
    if (Array.isArray(d.scores) && d.scores.length === 6) scores = d.scores.map(n => Number(n) || 0);
    if (Array.isArray(d.missionStats)) missionStats = d.missionStats;
    if (Array.isArray(d.relicUnlocked) && d.relicUnlocked.length === 6) relicUnlocked = d.relicUnlocked.map(Boolean);
    if (Array.isArray(d.bonusDone) && d.bonusDone.length === 6) {
      // One-time migration: Adriano's skeleton 'Test bonus mission' entry was
      // removed from the list, so an old save's flags for him carry one extra
      // leading entry - drop it (the test flag) so Wimbledon keeps its own.
      if (Array.isArray(d.bonusDone[0]) && d.bonusDone[0].length === BONUS_MISSIONS[0].length + 1) {
        d.bonusDone[0] = d.bonusDone[0].slice(1);
      }
      // Normalize to the current BONUS_MISSIONS shape (defensive against saves
      // written with a different mission list).
      bonusDone = BONUS_MISSIONS.map((list, i) => {
        const saved = Array.isArray(d.bonusDone[i]) ? d.bonusDone[i] : [];
        return list.map((_, j) => !!saved[j]);
      });
    }
    return true;
  } catch (e) { return false; }
}

// Missions completed in the save file (for the intro screen note), 0 if none.
function savedMissionCount() {
  try {
    const d = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
    return d && Array.isArray(d.completed) ? d.completed.filter(Boolean).length : 0;
  } catch (e) { return 0; }
}

// Per-mission completion flags from the save file (null when there is none).
function savedCompleted() {
  try {
    const d = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
    return d && Array.isArray(d.completed) ? d.completed.map(Boolean) : null;
  } catch (e) { return null; }
}

function refreshSaveNote() {
  const el = document.getElementById('save-note');
  const cont = document.getElementById('intro-continue-btn');
  const start = document.getElementById('start-btn');
  const n = savedMissionCount();
  const hasSave = n > 0 && n < 6; // a 6/6 save is dead: loadProgress ignores it
  if (hasSave) {
    if (el) { el.textContent = `Saved progress: ${n}/6 missions complete.`; el.classList.remove('hidden'); }
    if (start) start.textContent = 'Start from beginning';
    if (cont) cont.classList.remove('hidden');
  } else {
    if (el) el.classList.add('hidden');
    if (start) start.textContent = 'Start Game';
    if (cont) cont.classList.add('hidden');
  }
  // Intro roster: badge the missions that are already complete in the save.
  const done = savedCompleted();
  document.querySelectorAll('.char-preview').forEach((prev, idx) => {
    const i = prev.dataset.char !== undefined ? Number(prev.dataset.char) : idx;
    prev.classList.toggle('done', !!done && !!done[i]);
  });
}
let scores = [0,0,0,0,0,0];
let relicUnlocked = [false,false,false,false,false,false];
let lives = 3; // arcade life pool, shared across all six characters
let gameOverCountdown = 0;
let charGameStates = [];
let animFrame;
let lastTime = 0;
let isMobile = false;
let difficultyPreviewOn = false; // true while the difficulty-select screen is shown
let keys = {};
let touchState = { left:false, right:false, up:false, down:false, fire:false };
// Set by the d-pad wiring so control resets can clear the highlighted sector.
let dpadClearFn = null;
// Mouse controls (desktop): hold LEFT button to walk toward the cursor,
// RIGHT button fires at the cursor. mouse.x/y are canvas (screen) coordinates.
let mouse = { x: 0, y: 0, left: false, right: false, over: false, lastMoveClock: -1e9 };
// Game wall-time (ms): advances every frame in any state. Used for the
// mouse-indicator idle timeout (deterministic under headless stepping).
let globalClock = 0;

// --- Seasonal themes --------------------------------------------------------
// Three windows, driven by the real-world date:
//   Dec 1-26       christmas: trees, bejglis, Santa flybys, pub surprise
//   Dec 27-Jan 1   newyear:   night sky, fireworks, confetti, balloons, BÚÉK!
//   Jan 2-Feb 1    winter:    plain winter (snow, gear, snowballs only)
// Outside those windows the game uses the normal themes. Snow, winter gear,
// the snowball weapon and the split scenes belong to every winter window
// (WINTER_MODE); Christmas-only bits are gated by XMAS_MODE, New Year bits
// by NY_MODE. Hidden cheats on the intro screen: "winter" cycles the seasons
// for testing, "xmas"/"ny"/"none" force one.
function computeSeason(d) {
  const m = d.getMonth(), day = d.getDate();
  if (m === 11) return day <= 26 ? 'christmas' : 'newyear';
  if (m === 0) return day === 1 ? 'newyear' : 'winter';
  if (m === 1) return day === 1 ? 'winter' : 'none';
  return 'none';
}
let SEASON = computeSeason(new Date());
let WINTER_MODE = SEASON !== 'none';
let XMAS_MODE = SEASON === 'christmas';
let NY_MODE = SEASON === 'newyear';
function applySeason(s) {
  SEASON = s;
  WINTER_MODE = s !== 'none';
  XMAS_MODE = s === 'christmas';
  NY_MODE = s === 'newyear';
}
let seasonCheckAt = 5000;
// Re-apply a season everywhere: regenerate decorations for the new theme,
// refresh the menu UI and weapon button, clear any in-flight Santa and reset
// all fireworks shows. Used by the intro-screen cheats and the periodic
// midnight season check in gameLoop.
function refreshSeason(s) {
  applySeason(s);
  recalcLevels();
  updateWinterUI();
  updateWeaponBtn();
  resetWorldFireworks();
  santaFly = null;
  nextSantaAt = 0;
  menuFw.rockets = []; menuFw.bursts = []; menuFw.nextAt = 0;
  endFw.rockets = []; endFw.bursts = []; endFw.nextAt = 0;
}

// Winter default weapon: in winter every character throws snowballs instead
// of their signature weapon. The swap-weapon button (next to dodge/ally) flips
// the active character back to their own weapon; weaponSwapped[i] tracks that
// per character and resets with every new game.
let weaponSwapped = [false, false, false, false, false, false];
const WEAPON_ICONS = { snails: '🐌', pesticide: '🧴', clothing: '👕', wrenches: '🔧', banknotes: '💶', binary: '01', snowball: '❄️' };

// The weapon a character actually fires right now. Outside winter everyone
// keeps their signature weapon; in winter they start on snowballs unless the
// player has swapped them back.
function activeWeaponType(charIdx) {
  const c = CHARACTERS[charIdx] || CHARACTERS[0];
  if (!WINTER_MODE) return c.weapon;
  return weaponSwapped[charIdx] ? c.weapon : 'snowball';
}

// Refresh the swap-weapon button: only visible in winter; its icon always
// previews the weapon you would switch TO (snowball active -> the character's
// own weapon icon; swapped -> the snowball).
function updateWeaponBtn() {
  const btn = document.getElementById('btn-weapon');
  if (!btn) return;
  if (!WINTER_MODE) { btn.classList.add('hidden'); return; }
  btn.classList.remove('hidden');
  const c = CHARACTERS[currentChar] || CHARACTERS[0];
  const other = weaponSwapped[currentChar] ? 'snowball' : c.weapon;
  const icon = WEAPON_ICONS[other] || '❄️';
  const iconEl = typeof btn.querySelector === 'function' ? btn.querySelector('.action-icon') : null;
  if (iconEl) iconEl.textContent = icon;
  else btn.textContent = icon;
  btn.title = weaponSwapped[currentChar] ? 'Swap weapon: snowballs' : 'Swap weapon: ' + c.weapon;
}

// Winter menu snowfall: a full-viewport canvas overlay that drifts over the
// intro and difficulty screens (winter theme only). Each time a menu screen
// appears or changes it stays empty for 2 seconds, then snow starts slowly
// and eases up to a gentle steady fall. Leaving the menus (or toggling winter
// off via the hidden cheat) clears and hides it; toggling winter back on
// restarts the timer live.
let menuSnowFlakes = [];
let menuSnowScreen = '';
let menuSnowShownAt = 0;
// New Year fireworks over the menu screens (rocket list, burst list, next
// spawn time); cleared whenever the visible screen changes.
let menuFw = { rockets: [], bursts: [], nextAt: 0 };
function updateWinterUI() {
  document.body.classList.toggle('winter-ui', WINTER_MODE);
  document.body.classList.toggle('ny-ui', NY_MODE);
  const banner = document.getElementById('ny-banner');
  if (banner) banner.classList.toggle('hidden', !NY_MODE);
}
function menuScreenName() {
  if (!WINTER_MODE) return '';
  const intro = document.getElementById('intro-screen');
  const diff = document.getElementById('difficulty-screen');
  if (intro && intro.classList.contains('active')) return 'intro';
  if (diff && diff.classList.contains('active')) return 'difficulty';
  return '';
}
function updateMenuSnow(dt) {
  const canvas = document.getElementById('menu-snow');
  if (!canvas || !canvas.getContext) return;
  const ctx = canvas.getContext('2d');
  const screen = menuScreenName();
  if (screen !== menuSnowScreen) {
    // Screen appeared, switched, or closed: restart the quiet period or clear.
    menuSnowScreen = screen;
    menuSnowShownAt = globalClock;
    menuSnowFlakes = [];
    menuFw.rockets = []; menuFw.bursts = []; menuFw.nextAt = 0;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    canvas.classList.toggle('hidden', !screen);
  }
  if (!screen) return;
  canvas.classList.remove('hidden');
  const w = window.innerWidth, h = window.innerHeight;
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const age = globalClock - menuSnowShownAt;
  // New Year: fireworks run over the menu screens from the first seconds,
  // independent of the snow's quiet period.
  if (NY_MODE) {
    ctx.clearRect(0, 0, w, h);
    const now = globalClock;
    if (age >= 1200) {
      if (menuFw.nextAt <= 0) menuFw.nextAt = now + 400 + Math.random() * 800;
      if (now >= menuFw.nextAt && menuFw.rockets.length < 4) {
        menuFw.nextAt = now + 500 + Math.random() * 900;
        fwSpawnRocket(menuFw.rockets, now, 40 + Math.random() * (w - 80), h + 6,
          h * (0.10 + Math.random() * 0.30), (Math.random() - 0.5) * 60);
      }
      fwStep(menuFw.rockets, menuFw.bursts, now);
    }
    fwDraw(ctx, menuFw.rockets, menuFw.bursts, now, 0, 0);
  }
  if (age < 2000) return; // 2s quiet period: the sky stays clear
  const ramp = Math.min(1, (age - 2000) / 5000); // ease in over 5s
  const target = Math.round(8 + 42 * ramp);
  if (menuSnowFlakes.length < target) {
    const spawn = Math.min(2, target - menuSnowFlakes.length);
    for (let i = 0; i < spawn; i++) {
      menuSnowFlakes.push({
        x: Math.random() * w,
        y: -12 - Math.random() * 60,
        r: 1.4 + Math.random() * 2.4,
        vy: 16 + Math.random() * 20,
        sway: 0.6 + Math.random() * 1.1,
        phase: Math.random() * Math.PI * 2,
        alpha: 0.45 + Math.random() * 0.4,
      });
    }
  }
  if (!NY_MODE) ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#ffffff';
  const s = dt / 1000;
  for (let i = menuSnowFlakes.length - 1; i >= 0; i--) {
    const f = menuSnowFlakes[i];
    f.y += f.vy * s;
    f.phase += s * f.sway;
    if (f.y > h + 12) { f.y = -12; f.x = Math.random() * w; }
    ctx.globalAlpha = f.alpha;
    ctx.beginPath();
    ctx.arc(f.x + Math.sin(f.phase) * 14, f.y, f.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}
// Gyurka's factory and Sanyi's data centre are indoor scenes. In winter the
// first half of the level is outdoor (snowing) and the second half is inside
// the building (no snow, no snowmen, no Santa overhead). SPLIT_X is the
// world-x boundary between the two halves.
const SPLIT_X = 2500;
function isSplitScene(charIdx) { return WINTER_MODE && (charIdx === 3 || charIdx === 5); }
// True when the camera currently shows the outdoor half of a split scene.
function camOutdoors(cam) { return !cam || cam.x + W * 0.5 <= SPLIT_X; }
// Enemy types that are humanoid and therefore wear winter gear. Flying
// objects (Toblerone / whiskey bottles) and ants never do; a serverEnemy only
// does when it is the human colleague variant (seed >= 0.5), not the robot.
function enemyWearsGear(type, seed) {
  if (type === 'shopper' || type === 'bikini' || type === 'worker') return true;
  return type === 'serverEnemy' && (seed === undefined || seed >= 0.5);
}

// --- New Year fireworks ------------------------------------------------------
// Deterministic, timestamp-driven particle show. Every rocket and spark stores
// its spawn time and its position is derived from (now - born), so nothing
// drifts under frame drops or headless time-stepping. Rockets climb from the
// ground and burst into a ring of sparkling sparks that sag slightly under
// gravity and fade out. Used only while NY_MODE is on.
const FW_PALETTE = [
  ['#ff4d6d', '#ffc2d1'], ['#ffd166', '#fff3b0'], ['#6ee7b7', '#d1fae5'],
  ['#60a3ff', '#bfdbfe'], ['#c084fc', '#e9d5ff'], ['#ff9f1a', '#fde68a'],
  ['#5eead4', '#ccfbf1']
];
const FW_GRAVITY = 55; // px/s^2 gentle sag on burst sparks

function fwSpawnRocket(list, now, x0, y0, targetY, drift) {
  list.push({
    born: now, x0, y0, targetY, drift,
    dur: 650 + Math.random() * 500,
    colors: FW_PALETTE[Math.floor(Math.random() * FW_PALETTE.length)]
  });
}

function fwSpawnBurst(list, now, x, y, colors, big) {
  const n = big ? 44 : 30;
  const base = (big ? 105 : 78) * (0.4 + Math.random() * 0.8);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + (Math.random() - 0.5) * 0.22;
    list.push({
      born: now, bx: x, by: y,
      vx: Math.cos(a) * base, vy: Math.sin(a) * base * 0.9,
      life: 1050 + Math.random() * 650,
      r: 1.5 + Math.random() * 1.9,
      col: colors[i % 2]
    });
  }
}

function fwStep(rockets, bursts, now) {
  for (let i = rockets.length - 1; i >= 0; i--) {
    const r = rockets[i];
    if (now - r.born >= r.dur) {
      fwSpawnBurst(bursts, now, r.x0 + r.drift, r.targetY, r.colors, Math.random() < 0.3);
      rockets.splice(i, 1);
    }
  }
  for (let i = bursts.length - 1; i >= 0; i--) {
    if (now - bursts[i].born > bursts[i].life + 150) bursts.splice(i, 1);
  }
}

function fwDraw(g, rockets, bursts, now, camX, camY) {
  for (const r of rockets) {
    const age = now - r.born;
    const k = Math.min(1, age / r.dur);
    const x = r.x0 + r.drift * k - camX;
    const y = r.y0 + (r.targetY - r.y0) * k - camY;
    g.strokeStyle = 'rgba(255,214,140,0.55)';
    g.lineWidth = 1.6;
    g.beginPath();
    g.moveTo(x - r.drift * 0.08, y - (r.targetY - r.y0) * 0.08);
    g.lineTo(x, y);
    g.stroke();
    g.fillStyle = '#fff6d8';
    g.beginPath(); g.arc(x, y, 2.1, 0, Math.PI * 2); g.fill();
  }
  for (const b of bursts) {
    const age = now - b.born;
    const s = age / 1000;
    const fade = age > b.life * 0.55 ? 1 - (age - b.life * 0.55) / (b.life * 0.45) : 1;
    const px = b.bx + b.vx * s - camX;
    const py = b.by + b.vy * s + 0.5 * FW_GRAVITY * s * s - camY;
    g.globalAlpha = Math.max(0, fade) * (0.75 + 0.25 * Math.sin(age * 0.012));
    g.fillStyle = b.col;
    g.beginPath();
    g.arc(px, py, Math.max(0.4, b.r * (0.55 + 0.45 * fade)), 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;
}

// World show: rockets launch from the ground somewhere in the camera view and
// burst in the sky above the horizon. Stepped with the rest of the gameplay.
const fwWorld = { rockets: [], bursts: [], nextAt: 0 };
function resetWorldFireworks() { fwWorld.rockets = []; fwWorld.bursts = []; fwWorld.nextAt = 0; }
function updateWorldFireworks(cam) {
  if (!NY_MODE || !cam) return;
  const now = globalClock;
  if (fwWorld.nextAt <= 0) fwWorld.nextAt = now + 900 + Math.random() * 1600;
  if (now >= fwWorld.nextAt && fwWorld.rockets.length < 3) {
    fwWorld.nextAt = now + 1400 + Math.random() * 2400;
    const x = cam.x + 50 + Math.random() * Math.max(60, W - 100);
    const targetY = cam.y + H * (0.05 + Math.random() * 0.24);
    fwSpawnRocket(fwWorld.rockets, now, x, groundY(), targetY, (Math.random() - 0.5) * 50);
  }
  fwStep(fwWorld.rockets, fwWorld.bursts, now);
}
function drawWorldFireworks(cam) {
  if (!NY_MODE || !cam) return;
  fwDraw(ctx, fwWorld.rockets, fwWorld.bursts, globalClock, cam.x, cam.y);
}

// --- Per-character game state ---
// Per-character power-up tables: type id, emoji icon, glow color, pickup message.
// A character only appears here once its effects are implemented, so nothing
// half-working can ever spawn. Each character's set lands with its own idea.
const POWERUP_DEFS = {
  0: [
    { type: 'espresso', icon: '☕', color: '#a0745a', desc: 'ESPRESSO! Speed boost!' },
    { type: 'shell', icon: '🐌', color: '#c9b896', desc: 'CSIGA SHELL! Shield up!' },
    { type: 'garlic', icon: '🧄', color: '#f0f0e0', desc: 'GARLIC BLAST! Shoppers repelled!' }
  ],
  1: [
    { type: 'spread', icon: '🧴', color: '#2ecc71', desc: 'PESTICIDE UPGRADE! 3-way spray!' },
    { type: 'rapid', icon: '💨', color: '#3498db', desc: 'GARDEN HOSE! Rapid fire!' },
    { type: 'bait', icon: '🐜', color: '#a0745a', desc: 'ANT BAIT! The ants are distracted!' }
  ],
  2: [
    { type: 'glasses', icon: '🕶️', color: '#5d6d7e', desc: 'SUNGLASSES! Everyone freezes!' },
    { type: 'shake', icon: '💪', color: '#e74c3c', desc: 'PROTEIN SHAKE! Power shots!' }
  ],
  3: [
    { type: 'hardhat', icon: '⛑️', color: '#f1c40f', desc: 'HARD HAT! Shield up!' },
    { type: 'multitool', icon: '🔧', color: '#95a5a6', desc: 'MULTITOOL! Rapid wrenches!' },
    { type: 'mercedes', icon: '🔑', color: '#bdc3c7', desc: 'MERCEDES KEY! It drives in!' }
  ],
  4: [
    { type: 'goldbar', icon: '🪙', color: '#f1c40f', desc: 'GOLD BAR! Piercing banknotes!' },
    { type: 'toblerone', icon: '🍫', color: '#b0713a', desc: 'TOBLERONE! Shield up!' },
    { type: 'fondue', icon: '🧀', color: '#f39c12', desc: 'FONDUE! A heart restored!' }
  ],
  5: [
    { type: 'firewall', icon: '🔥', color: '#e74c3c', desc: 'FIREWALL! 3 hits absorbed!' },
    { type: 'admin', icon: '👑', color: '#9b59b6', desc: 'ADMIN RIGHTS! Untouchable!' },
    { type: 'ddos', icon: '💻', color: '#3498db', desc: 'DDOS! Screen wiped!' }
  ]
};

// A power-up shared by every character: it spawns once in each stage on top of
// the character-specific set.
const SHARED_POWERUP = { type: 'double', icon: '⚡', color: '#f1c40f', desc: 'DOUBLE SHOT! Twice the fun!' };

// Themed collectible tokens scattered through each stage: small bonus-point
// pickups that reward exploring off the main path instead of beelining to the goal.
// Shared ally-charge pickup: one per stage, boosts the ally recharge when grabbed.
const ALLY_CHARGE_POWERUP = { type: 'allycharge', icon: '🔋', color: '#2ecc71', desc: 'ALLY CHARGE! Recharge boosted!' };

const TOKEN_THEMES = [
  { icon: '🐌', color: '#e67e22' }, // Adriano: csigas
  { icon: '🍄', color: '#e74c3c' }, // Pali: forest mushrooms
  { icon: '🌴', color: '#2ecc71' }, // Attis: resort palm tokens
  { icon: '🔧', color: '#95a5a6' }, // Gyurka: wrenches
  { icon: '💶', color: '#f1c40f' }, // Miki: banknotes
  { icon: '💾', color: '#3498db' }  // Sanyi: floppy binary tokens
];
const TOKEN_FALLBACK = { icon: '⭐', color: '#f1c40f' };

// Stage spawn x. Desktop starts at the far left of the level. On mobile the
// camera is clamped to world x=0 at stage start, so a left-edge spawn would
// put the player at the very left of the screen — behind the bottom-left
// d-pad. Spawning ~300 virtual px right (≈210 physical px) keeps the player
// clear of the controls; everything else (enemy spread, Adriano's prank) is
// placed relative to the player, so it adapts automatically.
function stageStartX() {
  return isMobile ? 300 : 80;
}

function createCharGameState(idx, opts) {
  const diff = DIFFICULTY_CONFIG[difficulty];
  const lvl = LEVELS[idx];
  const state = {
    player: { x: stageStartX(), y: groundY() - PLAYER_H, vx: 0, vy: 0, w: PLAYER_W, h: PLAYER_H, blinking: false, blinkTimer: 0, dying: false, dieTimer: 0, invincible: false, invTimer: 0, hearts: 3, maxHearts: 3, shield: 0, speedUntil: 0, spreadUntil: 0, rapidUntil: 0, powerShotUntil: 0, pierceUntil: 0, adminUntil: 0, doubleUntil: 0, walkPhase: 0, facing: 1, moving: false, running: false, startY: 0, aimX: 1, aimY: 0 },
    camera: { x: 0, y: 0, targetX: 0, targetY: 0 },
    enemies: [],
    projectiles: [],
    enemyProjectiles: [],
    target: { ...lvl.target, pulsePhase: 0 },
    decorations: lvl.decorations.map(d => ({...d})),
    missionDone: false,
    skipBoss: !!(opts && opts.skipBoss), // bonus missions can run without the boss fight
    tokensCollected: 0,
    combo: 0,
    relicsFound: 0,
    baitUntil: 0,
    freezeUntil: 0,
    rightIdle: 0,
    prankStrikeAt: 0, // Adriano prank: when the forced strike lands (stage ms)
    dodgeTimer: 0, dodgeCooldown: 0, dodgeInv: 0, dodgeDx: 0, dodgeDy: 0, dodgeMsgShown: false, dodgeQueued: false,
    dirWatchX: 0, dirWatchY: 0, dirWatchT: 0, clock: 0,
    enemySpawnTimer: 0,
    activeEnemies: 0,
    stats: { kills: 0, hits: 0 },
    noEnemyFireTimer: 0,
    gyorgyi: { active: false, summoned: false, timer: 0, cooldown: 0, sinceLast: 0, x: 0, y: 0, wheel: 0, dir: 1, lastShot: 0, boostUntil: 0, bossShots: 0 },
    carAttack: { active: false, x: 0, y: 0, w: 130, h: 54, vx: 0, wheel: 0 },
    // End-of-stage boss fight (spawned when the player reaches the goal area)
    boss: { spawned: false, active: false, defeated: false, dying: false, entering: false,
            type: lvl.enemyType,
            x: 0, y: 0, w: BOSS_W, h: BOSS_H, hp: 0, maxHp: 0, wpIndex: 0,
            pauseUntil: 0, shootTimer: 0, dieTimer: 0, seed: Math.random(), walkPhase: 0, phase2: false, summonTimer: 0,
            chargeState: 'idle', chargeTimer: 0, chargeTx: 0, chargeTy: 0, chargeDx: 0, chargeDy: 0,
            stompAcc: 0,
            speechText: '', speechUntil: 0 }
  };
  // Start a little below the sky/ground line so it is obvious the player can walk down
  const bandTop = groundY() - state.player.h;
  const bandBottom = H - 12 - state.player.h;
  state.player.startY = bandTop + Math.min(90, Math.max(0, (bandBottom - bandTop) * 0.25));
  state.player.y = state.player.startY;
  // Rare hidden 1-UP: a themed collectible tucked into the far half of the
  // level, away from scenery and off the direct path to the goal.
  let puX = 0, puY = 0;
  for (let tries = 0; tries < 12; tries++) {
    puX = lvl.width * (0.45 + Math.random() * 0.42);
    puY = bandTop + 14 + Math.random() * Math.max(10, (bandBottom - bandTop) - 30);
    const puRect = { x: puX - 34, y: puY - 24, w: 94, h: 74 };
    let clash = false;
    for (const d of state.decorations) {
      if (typeof d.x !== 'number' || typeof d.w !== 'number') continue;
      const dTop = d.y !== undefined ? d.y : groundY() + (d.bandOff || 0) * (H - 12 - groundY()) - 40;
      if (aabbCheck(puRect, { x: d.x, y: dTop, w: d.w, h: 90 })) { clash = true; break; }
    }
    if (!clash) break;
  }
  state.pickup1up = { x: puX, y: puY, w: ONEUP_SIZE, h: ONEUP_SIZE, collected: false, phase: Math.random() * Math.PI * 2 };
  // Character power-ups scattered through the stage (visible, pulsing)
  state.powerups = [];
  const puDefs = POWERUP_DEFS[idx] || [];
  const spawnDefs = [];
  for (let i = 0; i < 4 && puDefs.length; i++) {
    spawnDefs.push(puDefs[Math.floor(Math.random() * puDefs.length)]);
  }
  if (SHARED_POWERUP) spawnDefs.push(SHARED_POWERUP);
  if (ALLY_CHARGE_POWERUP) spawnDefs.push(ALLY_CHARGE_POWERUP);
  if (ALLY_BOOST_POWERUP) spawnDefs.push(ALLY_BOOST_POWERUP);
  for (const def of spawnDefs) {
    let px = 0, py = 0;
    for (let tries = 0; tries < 12; tries++) {
      px = lvl.width * (0.18 + Math.random() * 0.66);
      py = bandTop + 14 + Math.random() * Math.max(10, (bandBottom - bandTop) - 30);
      let ok = true;
      for (const d of state.decorations) {
        if (typeof d.x !== 'number' || typeof d.w !== 'number') continue;
        const dTop = d.y !== undefined ? d.y : groundY() + (d.bandOff || 0) * (H - 12 - groundY()) - 40;
        if (aabbCheck({ x: px - 30, y: py - 20, w: 86, h: 70 }, { x: d.x, y: dTop, w: d.w, h: 90 })) { ok = false; break; }
      }
      if (ok && state.pickup1up && Math.abs(px - state.pickup1up.x) < 90 && Math.abs(py - state.pickup1up.y) < 70) ok = false;
      if (ok) for (const other of state.powerups) {
        if (Math.abs(px - other.x) < 90 && Math.abs(py - other.y) < 70) { ok = false; break; }
      }
      if (ok) break;
    }
    state.powerups.push({ x: px, y: py, w: POWERUP_SIZE, h: POWERUP_SIZE, type: def.type, icon: def.icon, color: def.color, desc: def.desc, phase: Math.random() * Math.PI * 2, collected: false });
  }
  // Themed bonus tokens scattered across the whole level.
  const tokenTheme = TOKEN_THEMES[idx] || TOKEN_FALLBACK;
  state.tokens = [];
  for (let i = 0; i < 10; i++) {
    let tx = 0, ty = 0;
    for (let tries = 0; tries < 10; tries++) {
      tx = lvl.width * (0.1 + Math.random() * 0.85);
      ty = bandTop + 16 + Math.random() * Math.max(10, (bandBottom - bandTop) - 34);
      let ok = true;
      for (const d of state.decorations) {
        if (typeof d.x !== 'number' || typeof d.w !== 'number') continue;
        const dTop = d.y !== undefined ? d.y : groundY() + (d.bandOff || 0) * (H - 12 - groundY()) - 40;
        if (aabbCheck({ x: tx - 20, y: ty - 16, w: 60, h: 56 }, { x: d.x, y: dTop, w: d.w, h: 90 })) { ok = false; break; }
      }
      if (ok && state.pickup1up && Math.abs(tx - state.pickup1up.x) < 60 && Math.abs(ty - state.pickup1up.y) < 50) ok = false;
      if (ok) for (const other of state.powerups) {
        if (Math.abs(tx - other.x) < 60 && Math.abs(ty - other.y) < 50) { ok = false; break; }
      }
      if (ok) for (const other of state.tokens) {
        if (Math.abs(tx - other.x) < 70 && Math.abs(ty - other.y) < 50) { ok = false; break; }
      }
      if (ok) break;
    }
    state.tokens.push({ x: tx, y: ty, w: TOKEN_SIZE, h: TOKEN_SIZE, icon: tokenTheme.icon, color: tokenTheme.color, collected: false, phase: Math.random() * Math.PI * 2 });
  }
  // Hidden relic set: 5 golden amphorae tucked off the main path — the far half
  // of the level, hugging the back (top) or front (bottom) edge of the ground
  // band. Collect all 5 to unlock that character's golden portrait on the bar.
  state.relics = [];
  for (let i = 0; i < 5; i++) {
    let rx = 0, ry = 0;
    for (let tries = 0; tries < 14; tries++) {
      rx = lvl.width * (0.25 + Math.random() * 0.7);
      ry = (Math.random() < 0.5)
        ? bandTop + 4 + Math.random() * 14
        : bandBottom - 10 + Math.random() * 8;
      let ok = true;
      for (const d of state.decorations) {
        if (typeof d.x !== 'number' || typeof d.w !== 'number') continue;
        const dTop = d.y !== undefined ? d.y : groundY() + (d.bandOff || 0) * (H - 12 - groundY()) - 40;
        if (aabbCheck({ x: rx - 18, y: ry - 14, w: 56, h: 50 }, { x: d.x, y: dTop, w: d.w, h: 90 })) { ok = false; break; }
      }
      if (ok && state.pickup1up && Math.abs(rx - state.pickup1up.x) < 60 && Math.abs(ry - state.pickup1up.y) < 50) ok = false;
      if (ok) for (const other of state.powerups) {
        if (Math.abs(rx - other.x) < 60 && Math.abs(ry - other.y) < 50) { ok = false; break; }
      }
      if (ok) for (const other of state.tokens) {
        if (Math.abs(rx - other.x) < 60 && Math.abs(ry - other.y) < 50) { ok = false; break; }
      }
      if (ok) for (const other of state.relics) {
        if (Math.abs(rx - other.x) < 80 && Math.abs(ry - other.y) < 40) { ok = false; break; }
      }
      if (ok) break;
    }
    state.relics.push({ x: rx, y: ry, w: RELIC_SIZE, h: RELIC_SIZE, collected: false, phase: Math.random() * Math.PI * 2 });
  }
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
      y: groundY() - ENEMY_H,
      w: ENEMY_W, h: ENEMY_H,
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
      stunUntil: 0,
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
  enemy.stunUntil = 0;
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

// PERF: hard cap on live decorative particles. Boss fights throw volleys, hit
// bursts and explosions constantly, and the extra alpha-blended draws choke
// weak mobile GPUs. Float-text ("DODGED!") and slash effects push straight
// into the array and are never dropped by this cap.
function maxParticles() { return isMobile ? 80 : 400; }

function spawnParticle(x, y, vx, vy, life, size, color, gravity) {
  if (particles.length >= maxParticles()) return;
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

// Melee slash visual: a short-lived sweeping arc centered on the jab direction.
function spawnSlash(x, y, ang) {
  particles.push({ x, y, vx: 0, vy: 0, life: 220, maxLife: 220, size: 0,
    color: '#ffffff', gravity: 0, slash: true, ang });
}

function spawnAmbient(state) {
  const cam = state.camera;
  // PERF: halve ambient weather density on mobile -- these particles live for
  // seconds, so the spawn rate decides how many are on screen at once.
  const ambP = isMobile ? 0.5 : 1;
  const split = isSplitScene(currentChar);
  const outdoors = !split || camOutdoors(cam);
  if (WINTER_MODE && currentChar !== 4 && outdoors && Math.random() < 0.12 * ambP) {
    // Winter snowfall: slow drifting flakes in every outdoor scene
    // (Switzerland-style). Split scenes only snow over the outdoor half.
    const maxX = split ? Math.min(W, SPLIT_X - cam.x) : W;
    if (maxX > 20) {
      spawnParticle(cam.x + Math.random() * maxX, cam.y - 10,
        0.2 + Math.random() * 0.3, 0.7 + Math.random() * 0.5, 7000,
        2 + Math.random() * 1.5, 'rgba(255,255,255,0.85)');
      // New Year: confetti drifts down together with the snow
      if (NY_MODE && Math.random() < 0.30 * ambP) {
        const confCols = ['#ff4d6d', '#ffd166', '#6ee7b7', '#60a3ff', '#c084fc'];
        spawnParticle(cam.x + Math.random() * maxX, cam.y - 10,
          (Math.random() - 0.5) * 0.6, 0.5 + Math.random() * 0.4, 6000,
          2.5 + Math.random() * 2, confCols[Math.floor(Math.random() * confCols.length)]);
      }
    }
  } else if (currentChar === 4 && Math.random() < 0.12 * ambP) {
    // snow in Switzerland (year-round)
    spawnParticle(cam.x + Math.random() * W, cam.y - 10,
      0.2 + Math.random() * 0.3, 0.7 + Math.random() * 0.5, 7000, 2 + Math.random() * 1.5, 'rgba(255,255,255,0.85)');
    // New Year: confetti over the Swiss snow as well
    if (NY_MODE && Math.random() < 0.30 * ambP) {
      const confCols = ['#ff4d6d', '#ffd166', '#6ee7b7', '#60a3ff', '#c084fc'];
      spawnParticle(cam.x + Math.random() * W, cam.y - 10,
        (Math.random() - 0.5) * 0.6, 0.5 + Math.random() * 0.4, 6000,
        2.5 + Math.random() * 2, confCols[Math.floor(Math.random() * confCols.length)]);
    }
  } else if (currentChar === 1 && Math.random() < 0.06 * ambP) {
    // falling leaves in the forest
    spawnParticle(cam.x + Math.random() * W, cam.y - 10,
      -0.3 - Math.random() * 0.3, 0.5 + Math.random() * 0.5, 7000, 3, '#8BC34A');
  } else if (currentChar === 5 && (!split || !outdoors) && Math.random() < 0.05 * ambP) {
    // rising data sparks in the server room
    spawnParticle(cam.x + Math.random() * W, cam.y + H * Math.random(),
      0, -0.6 - Math.random() * 0.5, 2500, 1.5 + Math.random() * 1.5, '#00e5b0');
  } else if (currentChar === 0 && !WINTER_MODE && Math.random() < 0.03 * ambP) {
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
    if (pt.slash) {
      const t = 1 - pt.life / pt.maxLife; // 0 -> 1 over its life
      ctx.strokeStyle = pt.color;
      ctx.lineWidth = 5 * (1 - t) + 1;
      ctx.beginPath();
      ctx.arc(pt.x - cam.x, pt.y - cam.y, 24 + t * 16, pt.ang - 0.9, pt.ang + 0.9);
      ctx.stroke();
      continue;
    }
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
  // Winter: snowmen on the kerb and drifted snow on the asphalt
  if (WINTER_MODE) {
    for (let x = 100; x < 4900; x += 160 + Math.random() * 120) {
      const r = Math.random();
      if (r < 0.30) decs.push({ type: 'snowman', x, bandOff: 0.15 + Math.random() * 0.5, w: 22, h: 36 });
      else if (r < 0.78) decs.push({ type: 'snowpatch', x: x + 40, bandOff: bandOff(), w: 44 + Math.random() * 34, h: 10 });
    }
  }
  // New Year: festive balloons tied somewhere along the street
  if (NY_MODE) {
    for (let bx = 180 + Math.random() * 140; bx < 4800; bx += 560 + Math.random() * 480) {
      const bh = 46 + Math.random() * 24;
      decs.push({ type: 'balloon', x: bx, bandOff: 0.08 + Math.random() * 0.55, w: Math.round(bh * 0.55), h: bh });
    }
    for (let cx = 450 + Math.random() * 200; cx < 4800; cx += 950 + Math.random() * 700) {
      decs.push({ type: 'champagne', x: cx, bandOff: 0.12 + Math.random() * 0.45, w: 50, h: 44 });
    }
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
  // Decorated Christmas trees scattered through the forest (Christmas season
  // only; kept mid-band so they never dominate the foreground the way the tall
  // trees can)
  if (XMAS_MODE) {
  for (let cx = 300; cx < 4700; cx += 550 + Math.random() * 500) {
    const th = 68 + Math.random() * 42;
    const d = { type: 'xmastree', x: cx, w: Math.round(th * 0.62), h: th,
                bandOff: 0.12 + Math.random() * 0.45 };
    decs.push(d);
  }
  }
  // Christmas bake left in the forest: plates with two bejglis. The variants
  // alternate (plain / snail-shaped csiga-bejgli) so both always appear; sizes,
  // depths and spacing stay irregular like the rest of the scenery.
  if (XMAS_MODE) {
  let bejgliIdx = 0;
  for (let bx = 240 + Math.random() * 120; bx < 4700; bx += 560 + Math.random() * 560) {
    const bw = Math.round(56 + Math.random() * 28);
    decs.push({
      type: (bejgliIdx++ % 2 === 0) ? 'csigabejgli' : 'bejgli',
      x: bx, bandOff: 0.12 + Math.random() * 0.55, w: bw, h: Math.round(bw * 0.36)
    });
  }
  }
  // Winter: snowmen in the clearings and drifted snow under the trees
  if (WINTER_MODE) {
    for (let x = 120; x < 4800; x += 140 + Math.random() * 110) {
      const r = Math.random();
      if (r < 0.32) decs.push({ type: 'snowman', x, bandOff: 0.15 + Math.random() * 0.5, w: 22, h: 36 });
      // Winter: drifted snow under the trees (more patches, a bit wider, so the
      // forest floor reads snowier on top of the snow-dusted ground tint)
      else if (r < 0.88) decs.push({ type: 'snowpatch', x: x + 30, bandOff: bandOff(), w: 50 + Math.random() * 40, h: 11 });
    }
  }
  // New Year: party balloons floating over the forest clearings
  if (NY_MODE) {
    for (let bx = 260 + Math.random() * 160; bx < 4700; bx += 620 + Math.random() * 520) {
      const bh = 44 + Math.random() * 26;
      decs.push({ type: 'balloon', x: bx, bandOff: 0.15 + Math.random() * 0.5, w: Math.round(bh * 0.55), h: bh });
    }
    for (let cx = 500 + Math.random() * 200; cx < 4700; cx += 950 + Math.random() * 700) {
      decs.push({ type: 'champagne', x: cx, bandOff: 0.12 + Math.random() * 0.45, w: 50, h: 44 });
    }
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
  // Winter: snowmen in the front gardens and drifted snow on the verges
  if (WINTER_MODE) {
    for (let x = 110; x < 4800; x += 150 + Math.random() * 110) {
      const r = Math.random();
      if (r < 0.30) decs.push({ type: 'snowman', x, bandOff: 0.15 + Math.random() * 0.5, w: 22, h: 36 });
      else if (r < 0.78) decs.push({ type: 'snowpatch', x: x + 35, bandOff: bandOff(), w: 44 + Math.random() * 34, h: 10 });
    }
  }
  // New Year: balloons bobbing in the front gardens
  if (NY_MODE) {
    for (let bx = 150 + Math.random() * 120; bx < 4800; bx += 520 + Math.random() * 420) {
      const bh = 42 + Math.random() * 24;
      decs.push({ type: 'balloon', x: bx, bandOff: 0.1 + Math.random() * 0.5, w: Math.round(bh * 0.55), h: bh });
    }
    for (let cx = 450 + Math.random() * 200; cx < 4800; cx += 950 + Math.random() * 700) {
      decs.push({ type: 'champagne', x: cx, bandOff: 0.12 + Math.random() * 0.45, w: 50, h: 44 });
    }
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
  // New Year: party balloons and a champagne corner on the factory slab
  if (NY_MODE) {
    for (let bx = 300 + Math.random() * 200; bx < 4700; bx += 700 + Math.random() * 600) {
      const bh = 40 + Math.random() * 22;
      decs.push({ type: 'balloon', x: bx, bandOff: 0.12 + Math.random() * 0.45, w: Math.round(bh * 0.55), h: bh });
    }
    for (let cx = 450 + Math.random() * 200; cx < 4700; cx += 950 + Math.random() * 700) {
      decs.push({ type: 'champagne', x: cx, bandOff: 0.12 + Math.random() * 0.45, w: 50, h: 44 });
    }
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
  // Decorated Christmas trees standing among the alpine pines (Christmas only)
  if (XMAS_MODE) {
  for (let cx = 250; cx < 4700; cx += 600 + Math.random() * 500) {
    const th = 52 + Math.random() * 34;
    decs.push({ type: 'xmastree', x: cx, w: Math.round(th * 0.62), h: th,
                bandOff: 0.10 + Math.random() * 0.5 });
  }
  }
  // New Year: balloons above the snowy meadow
  if (NY_MODE) {
    for (let bx = 300 + Math.random() * 180; bx < 4700; bx += 640 + Math.random() * 540) {
      const bh = 46 + Math.random() * 26;
      decs.push({ type: 'balloon', x: bx, bandOff: 0.12 + Math.random() * 0.5, w: Math.round(bh * 0.55), h: bh });
    }
    for (let cx = 500 + Math.random() * 200; cx < 4700; cx += 950 + Math.random() * 700) {
      decs.push({ type: 'champagne', x: cx, bandOff: 0.12 + Math.random() * 0.45, w: 50, h: 44 });
    }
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
  // New Year: a few party balloons inside the data centre
  if (NY_MODE) {
    for (let bx = 350 + Math.random() * 200; bx < 4800; bx += 700 + Math.random() * 600) {
      const bh = 40 + Math.random() * 22;
      decs.push({ type: 'balloon', x: bx, bandOff: 0.1 + Math.random() * 0.6, w: Math.round(bh * 0.55), h: bh });
    }
    for (let cx = 450 + Math.random() * 200; cx < 4800; cx += 950 + Math.random() * 700) {
      decs.push({ type: 'champagne', x: cx, bandOff: 0.12 + Math.random() * 0.45, w: 50, h: 44 });
    }
  }
  return decs;
}

// Winter outdoor half of the split (indoor/outdoor) scenes: snow-dusted pines,
// snowmen, drifts and half-buried rocks between the level start and the
// building entrance. Used by recalcLevels for Gyurka's factory and Sanyi's
// data centre when WINTER_MODE is on.
function generateWinterOutdoorDecorations() {
  const decs = [];
  const gy = groundY();
  // Snowy pines of varied size and tone, planted anywhere in the walk band
  for (let x = 150; x < SPLIT_X - 250; x += 160 + Math.random() * 120) {
    const ph = 46 + Math.random() * 46;
    const pw = Math.round(ph * (0.52 + Math.random() * 0.2));
    const nearHorizon = Math.random() < 0.3;
    const bo = 0.06 + Math.random() * 0.84;
    const d = { type: 'pine', x, w: pw, h: ph,
                color: `hsl(${115 + Math.random() * 30}, ${35 + Math.random() * 20}%, ${15 + Math.random() * 12}%)`,
                trunk: '#4a2f00' };
    if (nearHorizon) d.y = gy - ph; else d.bandOff = bo;
    decs.push(d);
  }
  // Snowmen, drifts and half-buried rocks along the snowy lot
  for (let x = 120; x < SPLIT_X - 150; x += 130 + Math.random() * 100) {
    const r = Math.random();
    if (r < 0.32) decs.push({ type: 'snowman', x, bandOff: 0.15 + Math.random() * 0.5, w: 22, h: 36 });
    else if (r < 0.68) decs.push({ type: 'snowpatch', x: x + 35, bandOff: bandOff(), w: 44 + Math.random() * 34, h: 10 });
    else if (r < 0.84) decs.push({ type: 'rock', x: x + 60, bandOff: bandOff(), w: 22 + Math.random() * 14, h: 13 });
  }
  // A Christmas tree or two waiting by the building entrance (Christmas only)
  if (XMAS_MODE) {
  for (let cx = SPLIT_X - 520; cx < SPLIT_X - 220; cx += 260) {
    const th = 56 + Math.random() * 22;
    decs.push({ type: 'xmastree', x: cx + Math.random() * 60, w: Math.round(th * 0.62), h: th,
                bandOff: 0.12 + Math.random() * 0.4 });
  }
  }
  // New Year: balloons on the snowy lot outside the building
  if (NY_MODE) {
    for (let bx = 300; bx < SPLIT_X - 300; bx += 420 + Math.random() * 320) {
      const bh = 42 + Math.random() * 22;
      decs.push({ type: 'balloon', x: bx, bandOff: 0.15 + Math.random() * 0.45, w: Math.round(bh * 0.55), h: bh });
    }
    for (let cx = 420; cx < SPLIT_X - 300; cx += 800 + Math.random() * 600) {
      decs.push({ type: 'champagne', x: cx, bandOff: 0.12 + Math.random() * 0.45, w: 50, h: 44 });
    }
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
// --- Santa flyby (winter: every scene; outside winter: forest + Switzerland) --
// At random intervals Santa crosses the sky with his reindeer and sleigh,
// crying "Ho ho ho!" in a speech bubble. Purely decorative: never blocks
// anything; one pass lasts ~7s, then the next comes 14-30s later. Split scenes
// only fly over while the camera shows the outdoor half.
let santaFly = null;
let nextSantaAt = 0;

function drawReindeer(g, x, y, facing, phase, lead) {
  const sw = Math.sin(phase) * 5;
  // galloping legs
  g.strokeStyle = '#6b4226';
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(x - 8, y + 5); g.lineTo(x - 8 + sw, y + 15);
  g.moveTo(x + 8, y + 5); g.lineTo(x + 8 - sw, y + 15);
  g.stroke();
  // body + head
  g.fillStyle = '#8d5524';
  rr(x - 15, y - 7, 30, 13, 6);
  g.beginPath();
  g.arc(x + facing * 17, y - 9, 6, 0, Math.PI * 2);
  g.fill();
  // antlers
  g.strokeStyle = '#5c3a1a';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(x + facing * 15, y - 14); g.lineTo(x + facing * 11, y - 23);
  g.moveTo(x + facing * 12, y - 19); g.lineTo(x + facing * 6, y - 21);
  g.moveTo(x + facing * 19, y - 14); g.lineTo(x + facing * 23, y - 23);
  g.moveTo(x + facing * 21, y - 19); g.lineTo(x + facing * 27, y - 21);
  g.stroke();
  // glowing red nose on the lead reindeer (Rudolph!)
  if (lead) {
    g.fillStyle = '#e94560';
    g.beginPath();
    g.arc(x + facing * 23, y - 8, 3, 0, Math.PI * 2);
    g.fill();
  }
}

function drawSantaFigure(g, cx, cy) {
  // Santa: red suit, black belt, fair skin, classic hat with trim + pompom
  g.fillStyle = '#d63031';
  rr(cx - 8, cy - 26, 15, 18, 5);
  g.fillStyle = '#222';
  g.fillRect(cx - 8, cy - 15, 15, 3);
  g.fillStyle = '#f5cba7';
  g.beginPath();
  g.arc(cx, cy - 31, 6, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#d63031';
  g.beginPath();
  g.moveTo(cx - 6, cy - 34);
  g.lineTo(cx + 1, cy - 45);
  g.lineTo(cx + 6, cy - 33);
  g.closePath();
  g.fill();
  g.fillStyle = '#ffffff';
  rr(cx - 7, cy - 35, 14, 4, 2);
  g.beginPath();
  g.arc(cx + 2, cy - 44, 3, 0, Math.PI * 2);
  g.fill();
}

function drawSantaFlames(g, x, y, scale, phase) {
  const s = scale || 1;
  // rising dark smoke puff
  g.fillStyle = 'rgba(55, 50, 50, 0.45)';
  g.beginPath();
  g.arc(x + Math.sin(phase * 1.3) * 4 * s, y - 16 * s, 9 * s, 0, Math.PI * 2);
  g.fill();
  // outer red-orange flame tongues
  for (let i = -1; i <= 1; i++) {
    const flick = Math.sin(phase * 2.1 + i * 1.7) * 4 * s;
    const fx = x + i * 7 * s;
    g.fillStyle = '#ff3b1f';
    g.beginPath();
    g.moveTo(fx - 7 * s, y + 4 * s);
    g.quadraticCurveTo(fx - 4 * s, y - (14 * s + flick), fx, y - (20 * s + flick));
    g.quadraticCurveTo(fx + 4 * s, y - (14 * s + flick), fx + 7 * s, y + 4 * s);
    g.closePath();
    g.fill();
    g.fillStyle = '#ff9f1a';
    g.beginPath();
    g.moveTo(fx - 4.5 * s, y + 3 * s);
    g.quadraticCurveTo(fx, y - (13 * s + flick * 0.7), fx + 4.5 * s, y + 3 * s);
    g.closePath();
    g.fill();
    g.fillStyle = '#fff200';
    g.beginPath();
    g.arc(fx, y - 2 * s, 3 * s, 0, Math.PI * 2);
    g.fill();
  }
}

function drawSleighTeam(g, cx, cy, facing, phase, includeSanta) {
  if (includeSanta === undefined) includeSanta = true;
  // harness lines from sleigh to the reindeer pair
  g.strokeStyle = 'rgba(90,60,30,0.8)';
  g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(cx + facing * 20, cy - 2);
  g.lineTo(cx + facing * 78, cy - 4);
  g.moveTo(cx + facing * 20, cy + 2);
  g.lineTo(cx + facing * 78, cy);
  g.stroke();
  // two reindeer ahead (the lead one has the red nose)
  drawReindeer(g, cx + facing * 62, cy - 4, facing, phase, false);
  drawReindeer(g, cx + facing * 96, cy - 2, facing, phase + 0.7, true);
  // sleigh body
  g.fillStyle = '#c0392b';
  g.beginPath();
  g.moveTo(cx - 24, cy - 14);
  g.quadraticCurveTo(cx - 28, cy + 6, cx - 16, cy + 9);
  g.lineTo(cx + 14, cy + 9);
  g.quadraticCurveTo(cx + 26, cy + 6, cx + 26, cy - 16);
  g.quadraticCurveTo(cx + 18, cy - 4, cx + 8, cy - 4);
  g.lineTo(cx - 14, cy - 4);
  g.closePath();
  g.fill();
  // golden runner
  g.strokeStyle = '#f6b93b';
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(cx - 22, cy + 13);
  g.quadraticCurveTo(cx, cy + 18, cx + 24, cy + 11);
  g.stroke();
  // gift sack behind Santa
  g.fillStyle = '#b33939';
  g.beginPath();
  g.arc(cx - 17, cy - 12, 8, 0, Math.PI * 2);
  g.fill();
  if (includeSanta) {
    drawSantaFigure(g, cx, cy);
  }
}

function santaFlyPos(fly, now) {
  const t = (now - fly.start) / fly.dur;
  const span = W + 560;
  const cx = fly.dir > 0 ? -280 + span * t : W + 280 - span * t;
  const cy = fly.baseY + Math.sin(t * Math.PI * 3) * 14;
  return { t, cx, cy };
}

function hitSantaFlyby(state, proj, forcedMode) {
  if (!santaFly || santaFly.hitMode) return false;
  const now = globalClock;
  const pos = santaFlyPos(santaFly, now);
  if (pos.t < 0 || pos.t >= 1) return false;
  const sx = proj.x - state.camera.x;
  const sy = proj.y - state.camera.y;
  const minX = Math.min(pos.cx - 32, pos.cx + santaFly.dir * 115);
  const maxX = Math.max(pos.cx + 32, pos.cx + santaFly.dir * 115);
  const box = { x: minX, y: pos.cy - 48, w: maxX - minX, h: 68 };
  if (!aabbCheck({ x: sx, y: sy, w: proj.w, h: proj.h }, box)) return false;

  santaFly.hitMode = forcedMode || (Math.random() < 0.5 ? 'sleigh_fire' : 'santa_fall');
  santaFly.hitAt = now;
  santaFly.hitX = pos.cx;
  santaFly.hitY = pos.cy;
  spawnBurst(state.camera.x + pos.cx, state.camera.y + pos.cy - 15, '#ff6b2b', 14);
  if (santaFly.hitMode === 'santa_fall') {
    sfxScream();
  } else {
    sfxHit();
    playSfx('enemy_die');
  }
  return true;
}

function drawSantaFlyby(charIdx, cam) {
  // Santa only flies during the Christmas season (Dec 1-26), in every scene.
  // Split scenes only fly while the camera shows the outdoor half.
  if (!XMAS_MODE) return;
  if (isSplitScene(charIdx) && !camOutdoors(cam)) return;
  const now = globalClock; // module-level clock (state is per-character and not in scope here)
  if (!santaFly) {
    if (nextSantaAt <= 0) nextSantaAt = now + 5000 + Math.random() * 10000;
    if (now < nextSantaAt) return;
    santaFly = {
      start: now, dur: 7000,
      dir: Math.random() < 0.5 ? 1 : -1,
      baseY: H * (0.10 + Math.random() * 0.13),
      hitMode: null
    };
  }
  const phase = now * 0.012;

  // Animation 1: whole sleigh + reindeer + Santa catch fire and fall down
  if (santaFly.hitMode === 'sleigh_fire') {
    const dt = Math.max(0, (now - santaFly.hitAt) / 1000);
    const fx = santaFly.hitX + santaFly.dir * 110 * dt;
    const fy = santaFly.hitY + 35 * dt + 240 * dt * dt;
    if (fy > H + 120) {
      santaFly = null;
      nextSantaAt = now + 14000 + Math.random() * 16000;
      return;
    }
    const tilt = santaFly.dir * Math.min(0.65, dt * 0.55);
    ctx.save();
    ctx.translate(fx, fy);
    ctx.rotate(tilt);
    drawSleighTeam(ctx, 0, 0, santaFly.dir, phase * 1.8, true);
    drawSantaFlames(ctx, 0, -14, 1.15, phase * 1.6);
    drawSantaFlames(ctx, santaFly.dir * 62, -6, 0.85, phase * 1.9 + 1.1);
    drawSantaFlames(ctx, santaFly.dir * 96, -4, 0.85, phase * 1.7 + 2.3);
    ctx.restore();
    return;
  }

  // Animation 2: only Santa is hit — he catches fire, spins & falls down screaming
  // while the empty sleigh continues flying off screen
  if (santaFly.hitMode === 'santa_fall') {
    const pos = santaFlyPos(santaFly, now);
    const sleighDone = pos.t >= 1;
    if (!sleighDone) {
      drawSleighTeam(ctx, pos.cx, pos.cy, santaFly.dir, phase * 1.3, false);
    }
    const dt = Math.max(0, (now - santaFly.hitAt) / 1000);
    const sx = santaFly.hitX - santaFly.dir * 45 * dt;
    const sy = santaFly.hitY - 140 * dt + 290 * dt * dt;
    const santaDone = sy > H + 100;
    if (!santaDone) {
      ctx.save();
      ctx.translate(sx, sy - 22);
      ctx.rotate(dt * 11 * santaFly.dir);
      drawSantaFigure(ctx, 0, 22);
      drawSantaFlames(ctx, 0, 0, 0.95, phase * 2.0);
      ctx.restore();
    }
    if (sleighDone && santaDone) {
      santaFly = null;
      nextSantaAt = now + 14000 + Math.random() * 16000;
    }
    return;
  }

  const pos = santaFlyPos(santaFly, now);
  if (pos.t >= 1) {
    santaFly = null;
    nextSantaAt = now + 14000 + Math.random() * 16000;
    return;
  }
  drawSleighTeam(ctx, pos.cx, pos.cy, santaFly.dir, phase, true);
  // "Ho ho ho!" bubbles: two passes during the flight, fading at the edges
  const in1 = pos.t > 0.10 && pos.t < 0.42;
  const in2 = pos.t > 0.55 && pos.t < 0.88;
  if (in1 || in2) {
    const local = in1 ? (pos.t - 0.10) / 0.32 : (pos.t - 0.55) / 0.33;
    const alpha = Math.min(1, local / 0.15, (1 - local) / 0.15);
    drawEndBubble(ctx, pos.cx, pos.cy - 52, 'Ho ho ho!', alpha);
  }
}

// --- New Year night sky helpers ---------------------------------------------
// Deterministic star field and crescent moon for the dark New Year sky. Stars
// twinkle slowly off the global clock; positions are hash-like so the field is
// stable frame to frame.
function drawNightSkyStars(hor) {
  ctx.fillStyle = '#ffffff';
  for (let i = 0; i < 46; i++) {
    const sx = (i * 137.5) % W;
    const sy = (i * 61.8) % Math.max(40, hor - 30);
    ctx.globalAlpha = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(globalClock * 0.002 + i * 1.7));
    ctx.fillRect(sx, sy, 2, 2);
  }
  ctx.globalAlpha = 1;
}
function drawNightMoon(hor) {
  const mx = W * 0.85, my = Math.min(H * 0.16, Math.max(30, hor - 60));
  ctx.fillStyle = '#f5f3ce';
  ctx.beginPath(); ctx.arc(mx, my, 22, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#0d1533';
  ctx.beginPath(); ctx.arc(mx + 8, my - 4, 19, 0, Math.PI * 2); ctx.fill();
}

function drawBackground(charIdx, cam) {
  // Winter split scenes (factory / data centre): outdoor snowy half + indoor half
  if (isSplitScene(charIdx)) { drawSplitBG(charIdx, cam); return; }
  const lvl = LEVELS[charIdx];
  const bg = lvl.bgColors;
  // Horizon shifts with the camera; fills are extended so panning never reveals voids
  const hor = groundY() - cam.y;
  // Sky: rich multi-stop gradient — deep zenith, base tone, warm horizon glow.
  // New Year nights get a dark festive sky instead of the pale winter one.
  const skyCol = NY_MODE ? '#0d1533' : (WINTER_MODE ? winterSkyHex(bg.sky) : bg.sky);
  const grad = ctx.createLinearGradient(0, -240, 0, hor);
  grad.addColorStop(0, tint(skyCol, 0.68));
  grad.addColorStop(0.55, skyCol);
  grad.addColorStop(1, tint(skyCol, 1.22));
  ctx.fillStyle = grad;
  ctx.fillRect(0, -240, W, hor + 240);
  // Warm sun with a soft halo (outdoor scenes): one consistent light source
  // that the ground shadows below implicitly follow. No sun on New Year nights.
  if (!NY_MODE && (charIdx === 0 || charIdx === 1 || charIdx === 2 || charIdx === 4)) {
    const sunX = W * 0.76, sunY = Math.min(H * 0.14, hor - 80);
    const halo = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 95);
    halo.addColorStop(0, 'rgba(255,247,205,0.95)');
    halo.addColorStop(0.3, 'rgba(255,240,170,0.35)');
    halo.addColorStop(1, 'rgba(255,240,170,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(sunX - 95, sunY - 95, 190, 190);
    ctx.fillStyle = 'rgba(255,251,225,0.95)';
    ctx.beginPath(); ctx.arc(sunX, sunY, 13, 0, Math.PI * 2); ctx.fill();
  }
  // Soft atmospheric haze band just above the horizon for depth
  const haze = ctx.createLinearGradient(0, hor - 110, 0, hor);
  haze.addColorStop(0, 'rgba(255,255,255,0)');
  haze.addColorStop(1, 'rgba(255,255,255,0.14)');
  ctx.fillStyle = haze;
  ctx.fillRect(0, hor - 110, W, 110);
  // New Year night sky: stars, moon and the world fireworks show
  if (NY_MODE) {
    drawNightSkyStars(hor);
    drawNightMoon(hor);
    drawWorldFireworks(cam);
  }
  // Ground: vertical gradient, lighter near the horizon, darker toward the viewer.
  // Winter tints: Attis's bright-green lawn becomes icy grey asphalt so it matches
  // the snowy theme; Pali's forest grass gets a lighter, snow-dusted tone (still
  // recognisable as grass, just wintry).
  let groundCol = bg.ground;
  if (WINTER_MODE) {
    if (charIdx === 2) groundCol = '#8b98a5';
    else if (charIdx === 1) groundCol = mixHex(bg.ground, '#eef3f6', 0.38);
  }
  const ggrad = ctx.createLinearGradient(0, hor, 0, H + 240);
  ggrad.addColorStop(0, tint(groundCol, 1.16));
  ggrad.addColorStop(0.45, groundCol);
  ggrad.addColorStop(1, tint(groundCol, 0.62));
  ctx.fillStyle = ggrad;
  ctx.fillRect(0, hor, W, H + 240 - hor);
  // Ground edge highlight so the walk band reads clearly
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.fillRect(0, hor, W, 3);
  // Perspective seams anchored to world X: the ground texture scrolls with the
  // camera instead of sitting static on screen. Light seams on dark ground,
  // dark seams on light ground (sibling-project technique).
  const gn = parseInt(groundCol.slice(1), 16);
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
  // Santa flyby high in the sky (winter: every scene; outside winter: forest +
  // Switzerland only), drawn last so mountains/tree lines never cover it
  drawSantaFlyby(charIdx, cam);
}

function drawCityBG(cam) {
  const hor = groundY() - cam.y;
  // Drifting clouds (lag behind the camera for vertical parallax); the New
  // Year night sky stays cloudless so the stars and fireworks read clearly
  if (!NY_MODE) {
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  for (let i = 0; i < 6; i++) {
    const cx = ((i * 420 - cam.x * 0.1 - Date.now() * 0.012) % (W + 600) + W + 600) % (W + 600) - 200;
    const cy = 40 + (i % 3) * 40 - cam.y * 0.35;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 55, 16, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 38, cy - 9, 36, 13, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  }
  // Distant buildings silhouette (grounded to the horizon)
  ctx.fillStyle = '#6c7a89';
  for (let i = 0; i < 20; i++) {
    const bx = (i * 250 - cam.x * 0.3) % (W + 500) - 100;
    const bh = 80 + Math.sin(i * 1.7) * 60;
    ctx.fillRect(bx, hor - bh, 125, bh);
    if (WINTER_MODE) {
      // Snow cap on the roof
      ctx.fillStyle = '#f4f8fb';
      ctx.fillRect(bx - 4, hor - bh - 5, 133, 7);
      ctx.fillStyle = '#6c7a89';
    }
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
  ctx.fillStyle = WINTER_MODE ? '#dfe9f0' : '#2d8b2d';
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
    if (WINTER_MODE) {
      // Snow cap on the roof
      ctx.fillStyle = '#f4f8fb';
      ctx.fillRect(bx - 5, hor - 125, 160, 7);
      ctx.fillStyle = '#c4a882';
    }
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

// Winter split scenes (Gyurka's factory, Sanyi's data centre): the first half
// of the level is an outdoor lot in the snow, the second half is inside the
// building. drawBackground routes split scenes here. Depending on where the
// camera is it paints the outdoor scenery, the indoor scenery, or both with a
// wall and doorway at the boundary.
function drawSplitBG(charIdx, cam) {
  const hor = groundY() - cam.y;
  const sX = SPLIT_X - cam.x;
  if (sX >= W) { drawWinterOutdoorBG(charIdx, cam); return; }
  if (sX <= 0) { drawIndoorBG(charIdx, cam); return; }
  // Split view: outdoor on the left, indoor on the right, wall between them
  ctx.save();
  ctx.beginPath(); ctx.rect(-40, -260, sX + 40, H + 520); ctx.clip();
  drawWinterOutdoorBG(charIdx, cam);
  ctx.restore();
  ctx.save();
  ctx.beginPath(); ctx.rect(sX, -260, W - sX + 40, H + 520); ctx.clip();
  drawIndoorBG(charIdx, cam);
  ctx.restore();
  drawSplitWall(charIdx, hor, sX);
}

// Icy winter sky + snow ground + distant snow-capped silhouettes and pines:
// the outdoor half of a split scene.
function drawWinterOutdoorBG(charIdx, cam) {
  const hor = groundY() - cam.y;
  const sky = NY_MODE ? '#0d1533' : '#a9c7de';
  const grad = ctx.createLinearGradient(0, -240, 0, hor);
  grad.addColorStop(0, tint(sky, 0.70));
  grad.addColorStop(0.55, sky);
  grad.addColorStop(1, tint(sky, 1.25));
  ctx.fillStyle = grad;
  ctx.fillRect(0, -240, W, hor + 240);
  if (NY_MODE) {
    // New Year night: stars and moon instead of the pale winter sun
    drawNightSkyStars(hor);
    drawNightMoon(hor);
  } else {
    // Pale winter sun with a soft halo
    const sunX = W * 0.76, sunY = Math.min(H * 0.14, hor - 80);
    const halo = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 95);
    halo.addColorStop(0, 'rgba(255,250,235,0.9)');
    halo.addColorStop(0.35, 'rgba(255,244,200,0.3)');
    halo.addColorStop(1, 'rgba(255,244,200,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(sunX - 95, sunY - 95, 190, 190);
    ctx.fillStyle = 'rgba(255,252,240,0.9)';
    ctx.beginPath(); ctx.arc(sunX, sunY, 12, 0, Math.PI * 2); ctx.fill();
  }
  // Atmospheric haze just above the horizon
  const haze = ctx.createLinearGradient(0, hor - 110, 0, hor);
  haze.addColorStop(0, 'rgba(255,255,255,0)');
  haze.addColorStop(1, 'rgba(255,255,255,0.18)');
  ctx.fillStyle = haze;
  ctx.fillRect(0, hor - 110, W, 110);
  // New Year: fireworks over the outdoor half of split scenes
  if (NY_MODE) drawWorldFireworks(cam);
  // Snow ground
  const sg = ctx.createLinearGradient(0, hor, 0, H + 240);
  sg.addColorStop(0, '#f2f6fa');
  sg.addColorStop(0.45, '#e9eff5');
  sg.addColorStop(1, '#c9d6e2');
  ctx.fillStyle = sg;
  ctx.fillRect(0, hor, W, H + 240 - hor);
  ctx.fillStyle = 'rgba(120,150,180,0.35)';
  ctx.fillRect(0, hor, W, 3);
  // Distant factory / data-centre silhouettes with snow caps
  const silCol = charIdx === 3 ? '#6c7a89' : '#3d3d66';
  for (let i = 0; i < 8; i++) {
    const bx = (i * 300 - cam.x * 0.25) % (W + 700) - 150;
    const bh = 70 + Math.sin(i * 1.9) * 45 + (i % 3) * 18;
    ctx.fillStyle = silCol;
    ctx.fillRect(bx, hor - bh, 150, bh);
    ctx.fillStyle = '#f4f8fb';
    ctx.fillRect(bx - 4, hor - bh - 5, 158, 7);
  }
  // Distant snowy pines along the horizon
  for (let i = 0; i < 14; i++) {
    const tx = (i * 210 - cam.x * 0.18) % (W + 500) - 120;
    const th = 55 + (i % 3) * 12;
    drawTreeVariant(tx, hor - th, Math.round(th * 0.6), th, { variant: 'pine', color: '#274e35' });
  }
}

// The normal indoor background (factory ceiling beams / server-room floor and
// lights) with the original (non-winter) sky and floor tones.
function drawIndoorBG(charIdx, cam) {
  const bg = LEVELS[charIdx].bgColors;
  const hor = groundY() - cam.y;
  const grad = ctx.createLinearGradient(0, -240, 0, hor);
  grad.addColorStop(0, tint(bg.sky, 0.68));
  grad.addColorStop(0.55, bg.sky);
  grad.addColorStop(1, tint(bg.sky, 1.22));
  ctx.fillStyle = grad;
  ctx.fillRect(0, -240, W, hor + 240);
  const ggrad = ctx.createLinearGradient(0, hor, 0, H + 240);
  ggrad.addColorStop(0, tint(bg.ground, 1.16));
  ggrad.addColorStop(0.45, bg.ground);
  ggrad.addColorStop(1, tint(bg.ground, 0.62));
  ctx.fillStyle = ggrad;
  ctx.fillRect(0, hor, W, H + 240 - hor);
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.fillRect(0, hor, W, 3);
  const vgrad = ctx.createLinearGradient(0, hor, 0, H);
  vgrad.addColorStop(0, 'rgba(0,0,0,0)');
  vgrad.addColorStop(1, 'rgba(0,0,0,0.30)');
  ctx.fillStyle = vgrad;
  ctx.fillRect(0, hor, W, H - hor);
  if (charIdx === 3) drawFactoryBG(cam); else drawServerBG(cam);
}

// The building wall where the outdoor lot meets the indoor half: a strip from
// the top of the screen down to the ground line, with a dark doorway opening
// across the walkable band so the player can see through into the building.
function drawSplitWall(charIdx, hor, sX) {
  const wallCol = charIdx === 3 ? '#5a6270' : '#3a3a5c';
  const wallW = 26;
  ctx.fillStyle = wallCol;
  ctx.fillRect(sX - wallW / 2, -240, wallW, hor + 240);
  // Shaded inner edge for depth
  ctx.fillStyle = tint(wallCol, 0.72);
  ctx.fillRect(sX + wallW / 2 - 6, -240, 6, hor + 240);
  // Doorway: dark opening across the walk band
  const doorTop = hor + 6;
  ctx.fillStyle = 'rgba(10,10,18,0.85)';
  ctx.fillRect(sX - wallW / 2 - 4, doorTop, wallW + 8, H - doorTop);
  // Snowy lintel above the doorway
  ctx.fillStyle = '#f4f8fb';
  ctx.fillRect(sX - wallW / 2 - 7, doorTop - 7, wallW + 14, 7);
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
  // Winter: snow settles on the crown (variant-aware so it never floats)
  if (WINTER_MODE) {
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    if (variant === 'round' || variant === 'bushy') {
      const cx = x + w / 2;
      const topY = variant === 'round'
        ? y + h * 0.38 - Math.min(w * 0.55, h * 0.4) * 1.4
        : y + h * 0.02;
      ctx.beginPath();
      ctx.ellipse(cx, topY + h * 0.045, w * 0.26, h * 0.05, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (variant === 'pine') {
      // Snow on the tip of every tier
      for (let i = 0; i < 3; i++) {
        const tierTop = y + i * h * 0.2;
        ctx.beginPath();
        ctx.moveTo(x + w / 2 - w * 0.13, tierTop + h * 0.09);
        ctx.lineTo(x + w / 2, tierTop);
        ctx.lineTo(x + w / 2 + w * 0.13, tierTop + h * 0.09);
        ctx.closePath();
        ctx.fill();
      }
    } else if (variant === 'tall') {
      ctx.beginPath();
      ctx.moveTo(x + w * 0.36, y + h * 0.24);
      ctx.lineTo(x + w / 2, y);
      ctx.lineTo(x + w * 0.64, y + h * 0.24);
      ctx.lineTo(x + w / 2, y + h * 0.13);
      ctx.closePath();
      ctx.fill();
    } else { // classic
      ctx.beginPath();
      ctx.moveTo(x + w * 0.24, y + h * 0.22);
      ctx.lineTo(x + w / 2, y);
      ctx.lineTo(x + w * 0.76, y + h * 0.22);
      ctx.lineTo(x + w / 2, y + h * 0.12);
      ctx.closePath();
      ctx.fill();
    }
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
// --- Bejgli (Hungarian Christmas bake) decorations for Pali's forest --------
// A bejgli is a sweet rolled pastry: yeast dough rolled around walnut or
// poppy-seed filling, baked golden brown, sliced to show the filling spiral.
// These decorations put two bejglis on one plate. The 'csigabejgli' variant
// shapes the rolls a bit like snails (csiga): a stronger spiral on the cut end
// plus a tiny head with two antennae peeking out of the left roll.
function drawBejgliPlateD(g, cx, baseY, rx) {
  // White oval plate with a rim line
  g.fillStyle = '#f7f3ea';
  g.beginPath(); g.ellipse(cx, baseY, rx, rx * 0.22, 0, 0, Math.PI * 2); g.fill();
  g.strokeStyle = 'rgba(160,150,130,0.55)'; g.lineWidth = 1;
  g.beginPath(); g.ellipse(cx, baseY, rx * 0.8, rx * 0.15, 0, 0, Math.PI * 2); g.stroke();
}

function drawBejgliRollD(g, x, y, w, h, csiga) {
  // Golden-brown cylindrical roll lying horizontally, cut end showing the spiral
  const grad = g.createLinearGradient(0, y, 0, y + h);
  grad.addColorStop(0, '#e0a552');
  grad.addColorStop(0.55, '#c67f33');
  grad.addColorStop(1, '#9a5f22');
  g.fillStyle = grad;
  g.beginPath();
  if (g.roundRect) g.roundRect(x, y, w, h, h / 2); else g.rect(x, y, w, h);
  g.fill();
  // Lighter glazed sheen along the top crust
  g.fillStyle = 'rgba(255,235,200,0.35)';
  g.beginPath();
  if (g.roundRect) g.roundRect(x + 3, y + 1.5, w - 6, h * 0.3, h * 0.15); else g.rect(x + 3, y + 1.5, w - 6, h * 0.3);
  g.fill();
  // Tiny snail head peeking from the left end (csiga variant only)
  if (csiga) {
    g.fillStyle = '#d9b98c';
    g.beginPath(); g.ellipse(x - 2, y + h * 0.55, h * 0.32, h * 0.28, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#d9b98c'; g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(x - 3, y + h * 0.35); g.lineTo(x - 5.5, y + h * 0.08); g.stroke();
    g.beginPath(); g.moveTo(x - 0.5, y + h * 0.35); g.lineTo(x + 1.5, y + h * 0.05); g.stroke();
    g.fillStyle = '#8a5a20';
    g.beginPath(); g.arc(x - 5.5, y + h * 0.08, 1.2, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(x + 1.5, y + h * 0.05, 1.2, 0, Math.PI * 2); g.fill();
  }
  // Cut end: dough-coloured disc with the dark filling spiral
  const ex = x + w - h * 0.42, ey = y + h / 2;
  g.fillStyle = '#e9c98f';
  g.beginPath(); g.ellipse(ex, ey, h * 0.42, h * 0.46, 0, 0, Math.PI * 2); g.fill();
  g.strokeStyle = csiga ? '#4a2c14' : '#5b3a1e';
  g.lineWidth = Math.max(1, h * 0.13);
  const total = Math.PI * 2 * (csiga ? 2.6 : 1.7);
  g.beginPath();
  for (let a = 0; a <= total; a += 0.22) {
    const sr = h * 0.38 * (1 - a / total);
    const px = ex + Math.cos(a) * sr;
    const py = ey + Math.sin(a) * sr * 1.05;
    if (a === 0) g.moveTo(px, py); else g.lineTo(px, py);
  }
  g.stroke();
  // Powdered-sugar dusting on top
  g.fillStyle = 'rgba(255,255,255,0.85)';
  for (let i = 0; i < 5; i++) {
    g.beginPath();
    g.arc(x + w * (0.14 + i * 0.16), y + h * (0.22 + (i % 2) * 0.22), 0.9, 0, Math.PI * 2);
    g.fill();
  }
}

// Champagne celebration set: dark-green bottle with gold foil + cream label,
// two flutes with golden fizz. Anchored at (x, baseY) = bottom-left corner of
// the set, drawn at scale s (s = 1 gives a ~46px bottle, ~50px total width).
// Used by the NY 'champagne' decoration and the end-scene party props.
function drawChampagneSet(g, x, baseY, s) {
  const bx = x + 9 * s;
  // Bottle body: shoulders taper into the neck
  g.fillStyle = '#1e4d2b';
  g.beginPath();
  g.moveTo(bx - 7 * s, baseY);
  g.lineTo(bx - 7 * s, baseY - 30 * s);
  g.quadraticCurveTo(bx - 7 * s, baseY - 38 * s, bx - 3 * s, baseY - 40 * s);
  g.lineTo(bx - 3 * s, baseY - 46 * s);
  g.lineTo(bx + 3 * s, baseY - 46 * s);
  g.lineTo(bx + 3 * s, baseY - 40 * s);
  g.quadraticCurveTo(bx + 7 * s, baseY - 38 * s, bx + 7 * s, baseY - 30 * s);
  g.lineTo(bx + 7 * s, baseY);
  g.closePath();
  g.fill();
  // Gold foil cap
  g.fillStyle = '#ffd700';
  g.fillRect(bx - 3.5 * s, baseY - 46 * s, 7 * s, 8 * s);
  // Cream label with a gold stripe
  g.fillStyle = '#f5ecd7';
  g.fillRect(bx - 5.5 * s, baseY - 24 * s, 11 * s, 12 * s);
  g.fillStyle = '#b8860b';
  g.fillRect(bx - 4 * s, baseY - 20 * s, 8 * s, 2.5 * s);
  // Two flutes with golden liquid
  for (let i = 0; i < 2; i++) {
    const fx = x + (28 + i * 15) * s;
    const fh = 22 * s;
    // Bowl
    g.fillStyle = 'rgba(255,255,255,0.4)';
    g.beginPath();
    g.moveTo(fx - 4 * s, baseY - fh);
    g.lineTo(fx + 4 * s, baseY - fh);
    g.lineTo(fx + 1.5 * s, baseY - fh * 0.42);
    g.lineTo(fx - 1.5 * s, baseY - fh * 0.42);
    g.closePath();
    g.fill();
    // Liquid
    g.fillStyle = '#f4c430';
    g.beginPath();
    g.moveTo(fx - 3.4 * s, baseY - fh * 0.70);
    g.lineTo(fx + 3.4 * s, baseY - fh * 0.70);
    g.lineTo(fx + 1.5 * s, baseY - fh * 0.42);
    g.lineTo(fx - 1.5 * s, baseY - fh * 0.42);
    g.closePath();
    g.fill();
    // Stem + foot
    g.strokeStyle = 'rgba(255,255,255,0.65)';
    g.lineWidth = Math.max(1, 1.4 * s);
    g.beginPath(); g.moveTo(fx, baseY - fh * 0.42); g.lineTo(fx, baseY - 2 * s); g.stroke();
    g.beginPath(); g.moveTo(fx - 3.5 * s, baseY); g.lineTo(fx + 3.5 * s, baseY); g.stroke();
    // Fizz sparkle above the rim
    g.fillStyle = 'rgba(255,235,150,0.9)';
    g.beginPath(); g.arc(fx + 1 * s, baseY - fh - 3 * s, Math.max(1, 1.2 * s), 0, Math.PI * 2); g.fill();
  }
}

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

    // Grounding shadow under everything that stands on the ground
    if (!NO_GROUND_SHADOW.has(d.type)) {
      softShadow(ctx, sx + d.w / 2, sy + d.h,
                 Math.max(6, Math.min(d.w * 0.55, 110)),
                 d.type === 'building' ? 0.16 : 0.22);
    }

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
      if (WINTER_MODE) {
        // Snow cap on the flat roof
        ctx.fillStyle = '#f4f8fb';
        rr(sx - 5, sy - 6, d.w + 10, 9, 4);
      }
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
      if (WINTER_MODE) {
        // Snow settled along the roof slopes
        ctx.strokeStyle = '#f4f8fb';
        ctx.lineWidth = 7;
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(sx - 7, sy - 2);
        ctx.lineTo(sx + d.w / 2, sy - 29);
        ctx.lineTo(sx + d.w + 7, sy - 2);
        ctx.stroke();
      }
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
    } else if (d.type === 'xmastree') {
      // Decorated Christmas tree (shared with the Trabant pub end scene):
      // layered gradient tiers, twinkling ornaments, star + a little gift at the base
      drawChristmasTree(ctx, sx + d.w / 2, sy + d.h, d.h, globalClock);
      drawGiftBox(ctx, sx + d.w * 0.72, sy + d.h - 13, 13, 11, '#e94560', '#ffd700');
    } else if (d.type === 'balloon') {
      // New Year party balloon: bobbing gently on its string, anchored to the
      // ground band (the softShadow above already grounds the string end)
      const bob = Math.sin(globalClock * 0.0012 + d.x * 0.05) * 4;
      const bcx = sx + d.w / 2;
      const col = FW_PALETTE[Math.floor(d.x) % FW_PALETTE.length][0];
      const bodyY = sy + d.h * 0.32 + bob;
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(bcx, sy + d.h);
      ctx.quadraticCurveTo(bcx + 3, sy + d.h * 0.75 + bob * 0.5, bcx, bodyY + d.h * 0.28);
      ctx.stroke();
      // knot
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(bcx - 2.5, bodyY + d.h * 0.30);
      ctx.lineTo(bcx + 2.5, bodyY + d.h * 0.30);
      ctx.lineTo(bcx, bodyY + d.h * 0.30 + 4);
      ctx.closePath();
      ctx.fill();
      // body
      ctx.beginPath();
      ctx.ellipse(bcx, bodyY, d.w * 0.42, d.h * 0.30, 0, 0, Math.PI * 2);
      ctx.fill();
      // highlight
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.beginPath();
      ctx.ellipse(bcx - d.w * 0.14, bodyY - d.h * 0.10, d.w * 0.12, d.h * 0.08, -0.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (d.type === 'champagne') {
      // New Year celebration corner: champagne bottle + two flutes on the ground
      drawChampagneSet(ctx, sx, sy + d.h, d.h / 46);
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
    } else if (d.type === 'bejgli' || d.type === 'csigabejgli') {
      const csiga = d.type === 'csigabejgli';
      const plateY = sy + d.h - 3;
      drawBejgliPlateD(ctx, sx + d.w / 2, plateY, d.w / 2 - 2);
      // Two rolls on the plate: one resting behind (higher), one in front (lower)
      const rw = d.w * 0.6, rh = d.h * 0.4;
      drawBejgliRollD(ctx, sx + 3, sy + 1, rw, rh, csiga);
      drawBejgliRollD(ctx, sx + d.w * 0.32, sy + d.h * 0.38, rw, rh, csiga);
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

  // Winter gear (coat + beanie + scarf + mittens) rides along with every body
  // pass so it rotates/blinks together with the player
  const gearOpts = WINTER_MODE ? {
    female: false, walkPhase: p.walkPhase, moving: p.moving,
    seed: charIdx * 0.173 + 0.09, coat: true
  } : null;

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
    if (gearOpts) drawWinterGear(sx, sy, p.w, p.h, gearOpts);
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
    if (gearOpts) drawWinterGear(sx, sy, p.w, p.h, gearOpts);
    ctx.restore();
  } else {
    skin.drawCharacter(ctx, bodyOpts);
    if (gearOpts) drawWinterGear(sx, sy, p.w, p.h, gearOpts);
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
// Blend a sky colour toward a pale icy blue so winter skies read cold
// (returns a hex string so tint() keeps working on it)
function winterSkyHex(hex) {
  const a = parseInt(hex.slice(1), 16);
  const mix = (v, t) => Math.round(v * 0.55 + t * 0.45);
  const r = mix((a >> 16) & 255, 205), g = mix((a >> 8) & 255, 224), b = mix(a & 255, 238);
  return '#' + ((r << 16) | (g << 8) | b).toString(16).padStart(6, '0');
}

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

// Blend two hex colours: t = 0 returns a, t = 1 returns b. Used for the winter
// ground tints (e.g. snow-dusted grass in Pali's forest).
function mixHex(a, b, t) {
  const parse = h => { h = h.slice(1); if (h.length === 3) h = h[0]+h[0]+h[1]+h[1]+h[2]+h[2]; return parseInt(h, 16); };
  const na = parse(a), nb = parse(b);
  const r = Math.round(((na >> 16) & 255) * (1 - t) + ((nb >> 16) & 255) * t);
  const g = Math.round(((na >> 8) & 255) * (1 - t) + ((nb >> 8) & 255) * t);
  const bl = Math.round((na & 255) * (1 - t) + (nb & 255) * t);
  return '#' + ((r << 16) | (g << 8) | bl).toString(16).padStart(6, '0');
}

// Soft grounding shadow: a radial-gradient blob squashed into an ellipse.
// Every object that stands on the ground gets one so characters, enemies and
// scenery sit on the surface instead of floating over it.
function softShadow(g, cx, baseY, rx, alpha) {
  const ry = Math.max(2.5, rx * 0.28);
  g.save();
  g.translate(cx, baseY);
  g.scale(1, ry / rx);
  const grad = g.createRadialGradient(0, 0, rx * 0.25, 0, 0, rx);
  grad.addColorStop(0, 'rgba(0,0,0,' + alpha + ')');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.beginPath();
  g.arc(0, 0, rx, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

// Flat road decals and hanging/wall fixtures are already flat or airborne:
// they must never get a ground shadow.
const NO_GROUND_SHADOW = new Set(['pothole', 'manhole', 'roadpatch', 'oilstain', 'floormark',
  'hazardstripe', 'flatstone', 'snowpatch', 'floorvent', 'cable', 'cablebundle', 'light', 'statuspanel']);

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

// Whiskey bottle sprite (Miki's flying enemies + boss), shared across all art
// themes because it is a scene prop rather than body art (like the weapon
// projectiles). Styled after Pali's Jägermeister 1-UP bottle: dark cap with
// gold foil band, narrow neck, shoulders, amber glass body, cream label "W".
function drawWhiskeyBottleSprite(g, cx, topY, w, h) {
  const capH = Math.max(4, h * 0.07);
  const neckH = Math.max(6, h * 0.12);
  const shoulderH = Math.max(4, h * 0.08);
  const neckW = Math.max(5, w * 0.15);
  const bodyW = Math.max(14, w * 0.44);
  const bodyTop = topY + capH + neckH * 0.7;
  const bodyH = topY + h - bodyTop;

  // Dark cork cap with a gold foil band
  g.fillStyle = '#2b1a0e';
  rectRR(g, cx - neckW * 0.55, topY, neckW * 1.1, capH, 2);
  g.fillStyle = '#c9a227';
  g.fillRect(cx - neckW * 0.55, topY + capH * 0.6, neckW * 1.1, Math.max(1.2, capH * 0.25));

  // Amber glass with a horizontal gradient so the cylinder reads as glass
  const glass = g.createLinearGradient(cx - bodyW / 2, 0, cx + bodyW / 2, 0);
  glass.addColorStop(0, '#6e3f10');
  glass.addColorStop(0.3, '#a86a1c');
  glass.addColorStop(0.5, '#d99a2b');
  glass.addColorStop(0.7, '#a86a1c');
  glass.addColorStop(1, '#6e3f10');
  g.fillStyle = glass;
  // Neck
  rectRR(g, cx - neckW / 2, topY + capH * 0.8, neckW, neckH + shoulderH * 0.4, 2);
  // Shoulder flare from neck width down to body width
  g.beginPath();
  g.moveTo(cx - neckW / 2, topY + capH + neckH * 0.9);
  g.lineTo(cx + neckW / 2, topY + capH + neckH * 0.9);
  g.lineTo(cx + bodyW / 2, bodyTop + shoulderH);
  g.lineTo(cx - bodyW / 2, bodyTop + shoulderH);
  g.closePath();
  g.fill();
  // Body
  rectRR(g, cx - bodyW / 2, bodyTop, bodyW, bodyH, Math.max(3, bodyW * 0.16));

  // Cream label with gold trim and a bold "W"
  const labH = bodyH * 0.4;
  const labY = bodyTop + bodyH * 0.28;
  g.fillStyle = '#f3e5c0';
  rectRR(g, cx - bodyW / 2 + 1.5, labY, bodyW - 3, labH, 2);
  if (g.roundRect) {
    g.strokeStyle = '#b8860b';
    g.lineWidth = 1;
    g.beginPath();
    g.roundRect(cx - bodyW / 2 + 1.5, labY, bodyW - 3, labH, 2);
    g.stroke();
  }
  g.fillStyle = '#5c3a10';
  g.font = 'bold ' + Math.max(7, Math.round(bodyH * 0.2)) + 'px Arial';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('W', cx, labY + labH / 2 + 0.5);
  g.textBaseline = 'alphabetic';

  // Vertical sheen so the glass catches the light
  g.fillStyle = 'rgba(255,255,255,0.22)';
  rectRR(g, cx - bodyW / 2 + bodyW * 0.14, bodyTop + bodyH * 0.05, Math.max(1.5, bodyW * 0.09), bodyH * 0.9, 1);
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
    softShadow(g, o.x + o.w / 2, o.y + o.h, o.w * 0.6, 0.25);
    const shirt = pal.shirt || pal.skin || '#f5cba7';
    const pants = pal.pants || '#2c3e50';
    const torsoH = o.h * 0.55;
    g.fillStyle = shirt;
    g.fillRect(o.x, o.y + pose.bob, o.w, torsoH);
    g.fillStyle = pants;
    g.fillRect(o.x, o.y + pose.bob + torsoH, o.w, o.h - torsoH);
    // New Year: simple party cone on top of the torso box (no glasses - the
    // rectangle theme stays a minimal placeholder)
    if (NY_MODE) {
      const nySeed = o.nySeed != null ? o.nySeed : 0.5;
      const cols = NY_HAT_COLS[Math.floor(nySeed * NY_HAT_COLS.length) % NY_HAT_COLS.length];
      const topY = o.y + pose.bob;
      const hx = o.x + o.w / 2;
      g.fillStyle = cols[0];
      g.beginPath();
      g.moveTo(hx - o.w * 0.42, topY);
      g.lineTo(hx, topY - o.h * 0.30);
      g.lineTo(hx + o.w * 0.42, topY);
      g.closePath();
      g.fill();
      g.fillStyle = '#ffd700';
      g.beginPath();
      g.arc(hx, topY - o.h * 0.30, Math.max(2, o.w * 0.09), 0, Math.PI * 2);
      g.fill();
    }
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
        drawWhiskeyBottleSprite(g, sx + w / 2, sy2, w, h);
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
    } else if (o.type === 'snowball') {
      // Snowball: shaded white ball with a rim and a sparkle highlight
      const r = 7;
      const sg = g.createRadialGradient(sx - 2, sy - 2, 1, sx, sy, r + 2);
      sg.addColorStop(0, '#ffffff');
      sg.addColorStop(0.65, '#f0f6fa');
      sg.addColorStop(1, '#c7d5df');
      g.fillStyle = sg;
      g.beginPath(); g.arc(sx, sy, r, 0, Math.PI * 2); g.fill();
      g.strokeStyle = 'rgba(150,170,185,0.7)'; g.lineWidth = 1;
      g.beginPath(); g.arc(sx, sy, r, 0, Math.PI * 2); g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.95)';
      g.beginPath(); g.arc(sx - 2.5, sy - 2.5, 1.6, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(sx + 3, sy + 2, 1.1, 0, Math.PI * 2); g.fill();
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

// --- New Year party gear (drawn by each skin at its own head coordinates) ---
// Party hat + gold star glasses. The engine passes a stable nySeed per
// character/enemy (never derived from position) so hat colours never flicker
// while a character walks. All hooks are gated on NY_MODE.
const NY_HAT_COLS = [
  ['#ffd166', '#e17055'], ['#f5f6fa', '#6c5ce7'], ['#00b894', '#ffd166'],
  ['#e84393', '#ffeaa7'], ['#0984e3', '#f5f6fa'], ['#6c5ce7', '#00cec9']
];
// Stable 0..1 seed from a character palette (shirt+skin+pants), so the hat
// colour is per-character and never changes while walking.
function nySeedFromPalette(pal) {
  const s = (pal.shirt || '') + (pal.skin || '') + (pal.pants || '');
  let h = 7;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 9973;
  return (h % 1000) / 1000;
}
// Tilted striped party cone with a base band. baseY is the brim line; r
// roughly the head radius.
function nyPartyHat(g, cx, baseY, r, tilt, seed) {
  const cols = NY_HAT_COLS[Math.floor(seed * NY_HAT_COLS.length) % NY_HAT_COLS.length];
  const coneH = r * 1.9;
  g.save();
  g.translate(cx, baseY);
  g.rotate(tilt || 0);
  g.fillStyle = cols[0];
  g.beginPath();
  g.moveTo(-r * 0.85, 0);
  g.quadraticCurveTo(0, -coneH * 1.12, r * 0.85, 0);
  g.closePath();
  g.fill();
  // diagonal stripes clipped to the cone
  g.save();
  g.beginPath();
  g.moveTo(-r * 0.85, 0);
  g.quadraticCurveTo(0, -coneH * 1.12, r * 0.85, 0);
  g.closePath();
  g.clip();
  g.fillStyle = cols[1];
  for (let i = -2; i <= 2; i++) {
    g.save();
    g.translate(i * r * 0.62, -coneH * 0.5);
    g.rotate(-0.55);
    g.fillRect(-r * 0.17, -coneH, r * 0.34, coneH * 2);
    g.restore();
  }
  g.restore();
  // base band
  g.fillStyle = cols[1];
  g.beginPath();
  g.ellipse(0, 0, r * 0.95, r * 0.26, 0, 0, Math.PI * 2);
  g.fill();
  g.restore();
}
// 5-point star path centred on (cx, cy)
function nyStarPath(g, cx, cy, r) {
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const ang = -Math.PI / 2 + i * Math.PI / 5;
    const rad = i % 2 === 0 ? r : r * 0.45;
    const px = cx + Math.cos(ang) * rad;
    const py = cy + Math.sin(ang) * rad;
    if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
  }
  g.closePath();
}
// Gold star-shaped glasses: two translucent star lenses + bridge + temple arm
function nyStarGlasses(g, cx, eyeY, r, facing) {
  const f = (facing || 1) >= 0 ? 1 : -1;
  const dx = r * 0.36, lr = r * 0.34, ex = f * r * 0.08;
  g.save();
  g.strokeStyle = '#ffd700';
  g.lineWidth = Math.max(1.2, r * 0.09);
  g.fillStyle = 'rgba(255,209,102,0.16)';
  for (const s of [-1, 1]) {
    nyStarPath(g, cx + s * dx + ex, eyeY, lr);
    g.fill();
    g.stroke();
  }
  g.beginPath();
  g.moveTo(cx - dx + lr * 0.85 + ex, eyeY);
  g.lineTo(cx + dx - lr * 0.85 + ex, eyeY);
  g.stroke();
  g.beginPath();
  g.moveTo(cx + f * (dx + lr * 0.85) + ex, eyeY);
  g.lineTo(cx + f * (dx + lr * 1.45) + ex, eyeY + lr * 0.35);
  g.stroke();
  g.restore();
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

  // Grounding shadow (drawn before the lean transform so it stays flat)
  softShadow(g, cx, o.y + h, w * 0.55, 0.25);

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
    // Far-side leg drawn slightly darker for depth
    const foot = ctLimb(g, lx, hipY, legAngles[i], legLen, legW, i === 0 ? tint(pants, 0.78) : pants);
    ctShoe(g, foot.x, foot.y, '#2d3436', legW * 0.75);
  }

  // Torso: shoulders wider than waist (male trapezoid), rounded, with a
  // vertical light-to-dark gradient so the body reads as a volume
  const shW = w * 0.42, waistW = w * 0.30;
  const tgrad = g.createLinearGradient(0, shoulderY, 0, hipY);
  tgrad.addColorStop(0, tint(shirt, 1.12));
  tgrad.addColorStop(1, tint(shirt, 0.80));
  g.fillStyle = tgrad;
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
    const far = i === 0; // far-side arm slightly darker for depth
    const elbow = ctLimb(g, ax, shoulderY + h * 0.05, midA, armLen * 0.45, armW, far ? tint(shirt, 0.85) : shirt);
    const hand = ctLimb(g, elbow.x, elbow.y, a, armLen * 0.55, armW * 0.8, far ? tint(skin, 0.85) : skin);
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
  // Head: radial gradient lit from above (biased toward the facing side) for volume
  const hgrad = g.createRadialGradient(cx + facing * headR * 0.25, headY - headR * 0.3, headR * 0.2, cx, headY, headR * 1.05);
  hgrad.addColorStop(0, tint(skin, 1.10));
  hgrad.addColorStop(1, tint(skin, 0.82));
  g.fillStyle = hgrad;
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

  if (opts.glasses && !NY_MODE) {
    g.strokeStyle = '#2d3436'; g.lineWidth = 1.2;
    const ex = facing * headR * 0.22;
    g.beginPath(); g.arc(cx - headR * 0.34 + ex, headY - headR * 0.12, headR * 0.26, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.arc(cx + headR * 0.34 + ex, headY - headR * 0.12, headR * 0.26, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.moveTo(cx - headR * 0.08 + ex, headY - headR * 0.12); g.lineTo(cx + headR * 0.08 + ex, headY - headR * 0.12); g.stroke();
  }

  // New Year: party hat (perched on the hard hat when worn) + star glasses
  if (NY_MODE) {
    const nySeed = opts.nySeed != null ? opts.nySeed : 0.5;
    const hatBase = opts.hat ? headY - headR * 1.30 : headY - headR * 0.62;
    nyPartyHat(g, cx, hatBase, headR * 0.9, 0.10 * (nySeed > 0.5 ? 1 : -1), nySeed);
    nyStarGlasses(g, cx, headY - headR * 0.12, headR, facing);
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

  // Grounding shadow (drawn before the lean transform so it stays flat)
  softShadow(g, cx, o.y + h, w * 0.55, 0.25);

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
    ctLimb(g, lx, hipY + h * 0.02, legAngles[i], legLen, legW, i === 0 ? tint(skin, 0.8) : skin);
    ctShoe(g, cx + (i === 0 ? -hipDx : hipDx) + Math.sin(legAngles[i]) * legLen, hipY + h * 0.02 + Math.cos(legAngles[i]) * legLen, '#e17055', legW * 0.7);
  }

  // Hourglass torso: narrow shoulders -> waist -> wider hips, bare skin,
  // vertical light-to-dark gradient for volume
  const shW = w * 0.30, waistW = w * 0.235, hipW = w * 0.42;
  const tgrad = g.createLinearGradient(0, shoulderY, 0, hipY + h * 0.04);
  tgrad.addColorStop(0, tint(skin, 1.10));
  tgrad.addColorStop(1, tint(skin, 0.84));
  g.fillStyle = tgrad;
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
    const far = i === 0; // far-side arm slightly darker for depth
    const elbow = ctLimb(g, ax, shoulderY + h * 0.03, a * 0.9, armLen * 0.45, armW, far ? tint(skin, 0.85) : skin);
    const hand = ctLimb(g, elbow.x, elbow.y, a, armLen * 0.55, armW * 0.85, far ? tint(skin, 0.85) : skin);
    ctHand(g, hand.x, hand.y, armW * 0.6, skin);
  }

  // Neck + head + hair front (fringe/bun depending on style)
  g.fillStyle = skin;
  g.fillRect(cx - h * 0.04, headY + headR * 0.6, h * 0.08, h * 0.055);
  // Head: radial gradient lit from above for volume
  const hgrad = g.createRadialGradient(cx + facing * headR * 0.25, headY - headR * 0.3, headR * 0.2, cx, headY, headR * 1.05);
  hgrad.addColorStop(0, tint(skin, 1.10));
  hgrad.addColorStop(1, tint(skin, 0.82));
  g.fillStyle = hgrad;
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

  // New Year: party hat (perched on the bun when that style) + star glasses
  if (NY_MODE) {
    const nySeed = opts.nySeed != null ? opts.nySeed : 0.5;
    const hatBase = opts.hairStyle === 'bun' ? headY - headR * 1.55 : headY - headR * 0.66;
    nyPartyHat(g, cx, hatBase, headR * 0.85, 0.10 * (nySeed > 0.5 ? 1 : -1), nySeed);
    nyStarGlasses(g, cx, headY - headR * 0.12, headR, facing);
  }

  g.restore();
}

const CartoonSkin = {
  name: 'cartoon',

  // Walk-cycle pose: sin^2 bounce instead of |sin| — the cusp of |sin| made the
  // gait feel bouncy/clumsy; sin^2 is smooth at both extremes so the body rises
  // and falls fluidly. Slightly tighter leg swing and a small purposeful forward
  // lean while walking; bigger stride and lean when running.
  animateMovement(o) {
    const moving = !!o.moving;
    const running = !!o.running;
    const amp = moving ? (running ? 1.45 : 1.0) : 0;
    const s = Math.sin(o.walkPhase);
    return {
      bob: moving
        ? s * s * (running ? 2.5 : 1.6)
        : Math.sin((o.time || 0) * 0.003) * 0.7,
      swing: s * (running ? 0.62 : 0.45),
      lean: running ? 0.10 : (moving ? 0.018 : 0),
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
    // Stable per-character hat seed (palette hash), overridable via o.nySeed
    const nySeed = o.nySeed != null ? o.nySeed : nySeedFromPalette(pal);
    if (o.build === 'female') {
      // Pub women etc.: dress colour doubles as bikini top/bottom colours
      this.drawWomanBody(g, o, pose, {
        pose: pose,
        skin: pal.skin || '#f5cba7',
        hair: pal.hair || '#2b1d12',
        hairStyle: (o.hairLen || 0) > 8 ? 'long' : 'bob',
        top: pal.shirt || pal.skin || '#e94560',
        bottom: pal.pants || pal.shirt || '#e94560',
        facing: o.facing, moving: o.moving, time: o.time, nySeed: nySeed
      });
    } else {
      this.drawManBody(g, o, pose, {
        pose: pose,
        skin: pal.skin || '#f5cba7',
        shirt: pal.shirt || pal.skin || '#3498db',
        pants: pal.pants || '#2c3e50',
        hair: pal.hair || '#2b1d12',
        facing: o.facing, moving: o.moving, running: o.running, time: o.time, nySeed: nySeed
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
        facing: 1, moving: true, bag: true, time: o.time, nySeed: seed
      });
    } else if (type === 'ant') {
      softShadow(g, sx + w / 2, sy + h, w * 0.45, 0.2);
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
        facing: 1, moving: true, time: o.time, nySeed: seed
      });
    } else if (type === 'worker') {
      ctDrawMan(g, { x: sx, y: sy, w, h }, {
        pose: pose, skin: CT_SKIN_TONES[Math.floor(seed * 9) % CT_SKIN_TONES.length],
        shirt: '#0984e3', pants: '#2d3436',
        hair: '#2b1d12', facing: 1, moving: true, hat: true, time: o.time, nySeed: seed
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
        drawWhiskeyBottleSprite(g, sx + w / 2, sy2, w, h);
      }
      const wingFlap = Math.sin(o.time * 0.02 + seed * 10) * 6;
      g.fillStyle = 'rgba(255,255,255,0.55)';
      g.beginPath(); g.ellipse(sx - 5, sy2 + h/2 + wingFlap, 11, 5, -0.3, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.ellipse(sx + w + 5, sy2 + h/2 - wingFlap, 11, 5, 0.3, 0, Math.PI * 2); g.fill();
    } else if (type === 'serverEnemy') {
      const isRobot = seed < 0.5;
      if (isRobot) {
        // Cartoon robot: rounded metal body, screen face, blinking antenna light
        softShadow(g, sx + w / 2, sy + h, w * 0.5, 0.22);
        const bob = Math.abs(Math.sin(phase)) * 1.2;
        const cx = sx + w / 2;
        rectLimb(g, cx - 6, sy + h - 10 + bob, 9, 5, '#4a5568', Math.sin(phase + Math.PI) * 0.4, '#2d3436');
        rectLimb(g, cx + 6, sy + h - 10 + bob, 9, 5, '#4a5568', Math.sin(phase) * 0.4, '#2d3436');
        const rgrad = g.createLinearGradient(0, sy + 12 + bob, 0, sy + h - 10 + bob);
        rgrad.addColorStop(0, tint('#636e72', 1.15));
        rgrad.addColorStop(1, tint('#636e72', 0.75));
        g.fillStyle = rgrad;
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
  // New Year: party hat + star glasses (this skin has no eyes, so the gold
  // stars read as festive glasses on their own)
  if (NY_MODE) {
    const nySeed = o.nySeed != null ? o.nySeed : 0.5;
    const headR = w * 0.24;
    const hatBase = colors.hat ? y + h * 0.12 - w * 0.26 : y + h * 0.16 - headR * 0.95;
    nyPartyHat(g, cx, hatBase, headR * 0.8, 0.10 * (nySeed > 0.5 ? 1 : -1), nySeed);
    nyStarGlasses(g, cx, y + h * 0.16 - headR * 0.10, headR, o.facing || 1);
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
  // New Year: party hat sitting on the hair + star glasses
  if (NY_MODE) {
    const nySeed = o.nySeed != null ? o.nySeed : 0.5;
    const headR = w * 0.22;
    nyPartyHat(g, cx, y + h * 0.15 - headR * 0.95, headR * 0.8, 0.10 * (nySeed > 0.5 ? 1 : -1), nySeed);
    nyStarGlasses(g, cx, y + h * 0.15 - headR * 0.10, headR, o.facing || 1);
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
  softShadow(g, x + w / 2, y + h, w * 0.5, 0.22);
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
    const nySeed = o.nySeed != null ? o.nySeed : nySeedFromPalette(pal);
    if (o.build === 'female') {
      // Pub women etc.: dress colour doubles as bikini top/bottom colours
      vsWoman(g, o.x, o.y, o.w, o.h, {
        skin: pal.skin || VEC_SKIN,
        hair: pal.hair || '#5b3a1e',
        top: pal.shirt || pal.skin || '#e94560',
        bottom: pal.pants || pal.shirt || '#e94560',
        walkPhase: o.walkPhase || 0,
        moving: !!o.moving, nySeed: nySeed
      });
    } else {
      vsHumanoid(g, o.x, o.y, o.w, o.h, {
        body: pal.shirt || pal.skin || '#3498db',
        legs: pal.pants || '#2c3e50',
        skin: pal.skin || '#f5cba7',
        arms: pal.shirt || pal.skin || '#3498db',
        hair: pal.hair || null,
        hat: o.hat || null
      }, { walkPhase: o.walkPhase || 0, moving: !!o.moving, running: !!o.running, facing: o.facing || 1, nySeed: nySeed });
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
      }, { walkPhase: o.walkPhase || 0, moving: true, facing: 1, nySeed: seed });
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
        walkPhase: o.walkPhase || 0, moving: true, nySeed: seed
      });
    } else if (type === 'worker') {
      vsHumanoid(g, sx, sy, w, h, {
        body: VEC_SHIRT_COLS[Math.floor(seed * 6 + 2) % VEC_SHIRT_COLS.length],
        legs: '#2f3a52', skin: VEC_SKIN,
        arms: VEC_SHIRT_COLS[Math.floor(seed * 6 + 2) % VEC_SHIRT_COLS.length],
        hat: '#f2c14e'
      }, { walkPhase: o.walkPhase || 0, moving: true, facing: 1, nySeed: seed });
    } else if (type === 'flying') {
      if (seed < 0.5) {
        vsChocolateBar(g, sx, sy, w, h, 'TOBLERONE');
      } else {
        drawWhiskeyBottleSprite(g, sx + w / 2, sy, w, h);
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
        }, { walkPhase: o.walkPhase || 0, moving: true, facing: 1, nySeed: seed });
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

// --- Winter gear overlay (skin-independent) --------------------------------
// Drawn on top of whatever skin rendered the body, so it works with all three
// themes at runtime and the engine stays unaware of the drawing details.
// Male / generic: beanie + scarf + mittens. Bikini women keep the bikini
// visible: beanie + mittens + a short shoulder capelet instead of a scarf.
const WINTER_HAT_COLS = ['#c0392b', '#27ae60', '#2980b9', '#8e44ad', '#d35400'];
const WINTER_SCARF_COLS = ['#f5f6fa', '#fbc531', '#e84393', '#00a8ff', '#7ed6df'];
const WINTER_COAT_COLS = ['#8e3b2f', '#2c5f8a', '#3d6b35', '#6d4c8d', '#4a5568'];
function drawWinterGear(sx, sy, w, h, o) {
  o = o || {};
  const cx = sx + w / 2;
  const seed = Math.abs(Math.floor((o.seed || 0) * 100));
  const hatCol = WINTER_HAT_COLS[seed % WINTER_HAT_COLS.length];
  const scarfCol = WINTER_SCARF_COLS[(seed + 2) % WINTER_SCARF_COLS.length];
  const female = !!o.female;
  const swing = o.moving ? Math.sin(o.walkPhase || 0) * w * 0.09 : 0;
  // The head sits at the top of the box in every skin/build, so the beanie
  // anchors to the box top and reads correctly on all three themes
  const headTop = sy + h * 0.01;
  const headR = Math.max(w * 0.26, h * 0.10);
  // Beanie: dome + lighter brim band + white pompom. Skipped during New Year:
  // the skins draw a party hat instead, so the two never stack.
  if (!NY_MODE) {
    ctx.fillStyle = hatCol;
    ctx.beginPath();
    ctx.arc(cx, headTop + h * 0.095, headR, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = tint(hatCol, 1.3);
    rr(cx - headR, headTop + h * 0.062, headR * 2, h * 0.038, 3);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx, headTop + h * 0.012, Math.max(2.5, w * 0.07), 0, Math.PI * 2);
    ctx.fill();
  }
  if (o.coat && !female) {
    // Winter coat: flared body, sleeves down to the mittens, zipper + buttons
    const coatCol = WINTER_COAT_COLS[(seed + 4) % WINTER_COAT_COLS.length];
    const shY = sy + h * 0.27;
    const hemY = sy + h * 0.72;
    const handY = sy + h * 0.56;
    ctx.strokeStyle = shade(coatCol, 0.85);
    ctx.lineWidth = Math.max(4, w * 0.16);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - w * 0.26, shY + h * 0.05);
    ctx.lineTo(cx - w * 0.40 - swing, handY);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx + w * 0.26, shY + h * 0.05);
    ctx.lineTo(cx + w * 0.40 + swing, handY);
    ctx.stroke();
    ctx.fillStyle = coatCol;
    ctx.beginPath();
    ctx.moveTo(cx - w * 0.30, shY);
    ctx.quadraticCurveTo(cx - w * 0.34, (shY + hemY) / 2, cx - w * 0.40, hemY);
    ctx.quadraticCurveTo(cx, hemY + h * 0.05, cx + w * 0.40, hemY);
    ctx.quadraticCurveTo(cx + w * 0.34, (shY + hemY) / 2, cx + w * 0.30, shY);
    ctx.quadraticCurveTo(cx, shY - h * 0.035, cx - w * 0.30, shY);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = tint(coatCol, 0.55);
    ctx.lineWidth = Math.max(1.5, w * 0.035);
    ctx.beginPath();
    ctx.moveTo(cx, shY + h * 0.03);
    ctx.lineTo(cx, hemY - h * 0.015);
    ctx.stroke();
    ctx.fillStyle = tint(coatCol, 1.6);
    for (let b = 0; b < 3; b++) {
      ctx.beginPath();
      ctx.arc(cx + w * 0.055, shY + h * (0.12 + b * 0.14), Math.max(1.5, w * 0.028), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (female) {
    // Short shoulder capelet: ends above the bikini top so the bikini stays visible
    const capY = sy + h * 0.235;
    ctx.fillStyle = tint(hatCol, 0.82);
    ctx.beginPath();
    ctx.moveTo(cx - w * 0.44, capY + h * 0.085);
    ctx.quadraticCurveTo(cx, capY - h * 0.05, cx + w * 0.44, capY + h * 0.085);
    ctx.quadraticCurveTo(cx, capY + h * 0.045, cx - w * 0.44, capY + h * 0.085);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx, capY - h * 0.005, Math.max(2, w * 0.05), 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Scarf: band at the neck + a tail hanging down the front
    const neckY = sy + h * 0.25;
    ctx.fillStyle = scarfCol;
    rr(cx - w * 0.30, neckY, w * 0.60, h * 0.055, 4);
    ctx.fillStyle = tint(scarfCol, 0.8);
    rr(cx + w * 0.08, neckY + h * 0.035, w * 0.15, h * 0.17, 4);
  }
  // Mittens at the approximate hand positions, swinging with the walk cycle
  const handY = sy + h * 0.52;
  ctx.fillStyle = female ? tint(hatCol, 1.1) : scarfCol;
  rr(cx - w * 0.47 - swing, handY, w * 0.14, h * 0.08, 4);
  rr(cx + w * 0.33 + swing, handY, w * 0.14, h * 0.08, 4);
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
  if (WINTER_MODE && !anim.noWinter) {
    drawWinterGear(sx, sy, w, h, {
      female: anim.build === 'female',
      walkPhase: anim.walkPhase || 0,
      moving: !!anim.moving,
      seed: anim.gearSeed || 0,
      coat: !!anim.coat
    });
  }
}

function drawEnemy(charIdx, cam, enemy, time) {
  // Dead enemies awaiting respawn must not be drawn: without this guard the body
  // reappears frozen at full opacity at the death spot for the whole 3s respawn wait.
  if (!enemy.alive) return;
  const sx = enemy.x - cam.x;
  const sy = enemy.y - cam.y;
  if (sx + enemy.w < -50 || sx > W + 50) return;

  // Airborne enemies keep a faint shadow on the ground below them so their
  // height above the surface reads clearly
  if (enemy.type === 'flying') {
    softShadow(ctx, sx + enemy.w / 2, groundY() - cam.y, enemy.w * 0.5, 0.15);
  }

  const skin = getCharacterSkin();
  if (enemy.dying) {
    // Normal deaths vanish fast (300ms); launched (run-over) enemies stay airborne
    // up to 1600ms, so their fade matches the flight
    const d = skin.animateDeath({ kind: 'enemy', timer: enemy.dieTimer, maxTime: enemy.launched ? 1600 : 300 });
    ctx.save();
    ctx.globalAlpha = d.alpha;
    ctx.translate(sx + enemy.w / 2, sy + enemy.h / 2);
    ctx.rotate(d.rotate + (enemy.lrot || 0));
    ctx.scale(d.scale, d.scale);
    ctx.translate(-(sx + enemy.w / 2), -(sy + enemy.h / 2));
  }

  skin.drawEnemy(ctx, {
    x: sx, y: sy, w: enemy.w, h: enemy.h,
    type: enemy.type, seed: enemy.seed || 0,
    walkPhase: enemy.walkPhase || 0, facing: enemy.facing || 1, time: time
  });
  if (WINTER_MODE && enemyWearsGear(enemy.type, enemy.seed)) {
    drawWinterGear(sx, sy, enemy.w, enemy.h, {
      female: enemy.type === 'bikini',
      walkPhase: enemy.walkPhase || 0,
      moving: true,
      seed: enemy.seed || 0
    });
  }

  if (enemy.dying) ctx.restore();
  if (enemy.dying && enemy.launched && enemy.scream) {
    // Screaming while airborne: the cry fades out with the flight
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - enemy.dieTimer / 1600);
    ctx.font = 'bold 15px Arial';
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.fillStyle = '#ffffff';
    const stx = sx + enemy.w / 2, sty = sy - 8;
    ctx.strokeText(enemy.scream, stx, sty);
    ctx.fillText(enemy.scream, stx, sty);
    ctx.restore();
  }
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
  // Phase-2 themed shots: elongated laser beams or themed icons
  if (proj.beam) {
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(Math.atan2(proj.vy, proj.vx));
    ctx.fillStyle = 'rgba(233,69,96,0.35)';
    rr(-16, -5, 32, 10, 5);
    ctx.fill();
    ctx.fillStyle = '#ff6b81';
    rr(-14, -3, 28, 6, 3);
    ctx.fill();
    ctx.restore();
    return;
  }
  if (proj.icon) {
    // Themed volley sprites are painted as fully opaque shapes/images. Emoji
    // glyphs are never used here: depending on the font fallback they can
    // render hollow or faint, which made the boss volleys look transparent.
    ctx.save();
    ctx.globalAlpha = 1; // zero transparency, same as every other projectile
    if (proj.icon === 'csiga') {
      const img = targetImgs[0];
      if (img && img.complete && img.naturalWidth > 0) {
        const s = Math.max(proj.w, proj.h) + 6;
        ctx.drawImage(img, sx - s / 2, sy - s / 2, s, s);
      } else {
        // Fallback snail drawn with shapes so the volley never depends on assets
        ctx.fillStyle = '#8B4513';
        ctx.beginPath(); ctx.arc(sx, sy, 7, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#228B22';
        ctx.beginPath(); ctx.arc(sx + 5, sy - 3, 4, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#8B4513'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(sx - 5, sy + 4); ctx.lineTo(sx - 9, sy + 6); ctx.stroke();
      }
    } else if (proj.icon === 'heart') {
      ctx.fillStyle = '#ffd700';
      ctx.beginPath();
      ctx.moveTo(sx, sy + 7);
      ctx.bezierCurveTo(sx - 11, sy - 3, sx - 5, sy - 11, sx, sy - 4);
      ctx.bezierCurveTo(sx + 5, sy - 11, sx + 11, sy - 3, sx, sy + 7);
      ctx.fill();
      ctx.strokeStyle = '#e67e22'; ctx.lineWidth = 1.5;
      ctx.stroke();
    } else if (proj.icon === 'note') {
      ctx.fillStyle = '#27ae60';
      ctx.fillRect(sx - 9, sy - 6, 18, 12);
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 1;
      ctx.strokeRect(sx - 6.5, sy - 3.5, 13, 7);
    } else {
      // Unknown key: opaque disc so the projectile stays fully visible
      ctx.fillStyle = '#e94560';
      ctx.beginPath(); ctx.arc(sx, sy, 7, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    return;
  }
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

// Shouted when the boss drops to 50% energy and switches to its phase-2 pattern
const BOSS_PHASE2_SPEECH = [
  'Csiga volleys! Take that!',                 // Adriano
  'Pesticide cloud! Choke on it!',             // Pali
  'Hearts and flowers! No escape!',            // Attis
  'Wrench storm! Hold still!',                 // Gyurka
  'Rain of gold! Go on, pick it up!',          // Miki
  'LASER GRID ENGAGED!'                        // Sanyi
];

// Camera x during the fight: pinned so the goal (plus a small margin) stays on
// screen at any window width -- never past the level's right edge.
function bossPinX(lvl) {
  return Math.max(0, Math.min(lvl.width - W, lvl.target.x + lvl.target.w + 60 - W));
}

// The goal stays locked while a spawned boss is alive. Once the killing blow
// lands (boss.dying, hp already 0) the goal unlocks immediately instead of
// waiting out the 600ms death animation: a player sprinting right through the
// goal column during that window would otherwise sail past it before
// boss.defeated flipped and the mission would never register completion.
function bossGoalLocked(state) {
  const boss = state && state.boss;
  return !!(boss && boss.spawned && !boss.defeated && !boss.dying);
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

// When the boss dies, every shot already in the air becomes harmless: the volleys
// pop out of existence so the victory lap is never cheapened by leftover fire.
function defuseEnemyShots(state) {
  for (const proj of state.enemyProjectiles) {
    spawnBurst(proj.x + proj.w / 2, proj.y + proj.h / 2, '#95afc0', 4);
  }
  state.enemyProjectiles.length = 0;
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
  boss.stompAcc = 0;
  sfxStomp(); // the march-in begins with a heavy stomp
  boss.wpIndex = 0;
  boss.pauseUntil = 0;
  boss.shootTimer = 1400; // short breather before the first volley
  boss.phase2 = false;
  boss.summonTimer = 6000; // first minion wave arrives after 6s
  boss.chargeState = 'idle';
  boss.chargeTimer = 6000; // first charge telegraph after 6s of patrolling
  boss.chargeTx = 0; boss.chargeTy = 0; boss.chargeDx = 0; boss.chargeDy = 0;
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

// Phase-2 attack patterns — one distinct behaviour per character, triggered at
// 50% boss energy. All projectiles still travel independently after launch.
function bossPhase2Volley(state, charIdx, diff) {
  const boss = state.boss;
  const p = state.player;
  const pcx = p.x + p.w / 2, pcy = p.y + p.h / 2;
  const bx = boss.x + boss.w / 2, by = boss.y + boss.h / 2;
  const aim = Math.atan2(pcy - by, pcx - bx);
  const spd = diff.projSpeed;
  const shoot = (x, y, ang, speed, w, h, extra) => {
    state.enemyProjectiles.push(Object.assign({
      x, y,
      vx: Math.cos(ang) * speed,
      vy: Math.sin(ang) * speed,
      w, h,
      bossShot: true
    }, extra || {}));
  };
  switch (charIdx) {
    case 0: // Adriano: arc of csiga volleys
      for (let i = 0; i < 6; i++) shoot(bx, by, aim + (i - 2.5) * 0.18, spd * 0.85, 16, 16, { icon: 'csiga' });
      break;
    case 1: // Pali: dense pesticide cloud
      for (let i = 0; i < 5; i++) shoot(bx, by, aim + (Math.random() - 0.5) * 0.55, spd * 0.95, 12, 12);
      break;
    case 2: // Attis: fan of hearts
      for (let i = 0; i < 5; i++) shoot(bx, by, aim + (i - 2) * 0.24, spd * 0.8, 14, 14, { icon: 'heart' });
      break;
    case 3: // Gyurka: heavy wrench storm
      for (let i = 0; i < 3; i++) shoot(bx, by, aim + (i - 1) * 0.16, spd * 1.15, 16, 10);
      break;
    case 4: { // Miki: rain of banknotes falling from above the arena
      for (let i = 0; i < 5; i++) {
        const rx = state.camera.x + 40 + Math.random() * Math.max(60, W - 80);
        shoot(rx, boss.y - 30 - Math.random() * 40, Math.PI / 2 + (Math.random() - 0.5) * 0.15, spd * 0.9, 14, 10, { icon: 'note' });
      }
      break;
    }
    case 5: { // Sanyi: laser grid — two horizontal beams plus one from above
      const arena = bossArena(state);
      shoot(arena.left - 20, pcy, 0, spd * 1.25, 26, 6, { beam: true });
      shoot(arena.right + boss.w + 20, pcy, Math.PI, spd * 1.25, 26, 6, { beam: true });
      shoot(pcx, arena.top - 16, Math.PI / 2, spd * 1.25, 6, 26, { beam: true });
      break;
    }
  }
}

// A summoned minion: a regular stage enemy marching into the boss arena from
// one side of the pinned view. It behaves like any enemy (blocks, shoots) and
// can be farmed for score, but it never respawns on its own.
function summonMinion(state, charIdx) {
  const lvl = LEVELS[charIdx];
  const fromLeft = Math.random() < 0.5;
  const bandTop = groundY() - ENEMY_H;
  const bandBottom = H - 12 - ENEMY_H;
  const mx = fromLeft ? state.camera.x - 30 : state.camera.x + W + 30;
  const my = bandTop + Math.random() * Math.max(0, bandBottom - bandTop);
  state.enemies.push({
    x: mx,
    y: my,
    w: ENEMY_W, h: ENEMY_H,
    type: lvl.enemyType,
    alive: true,
    dying: false,
    dieTimer: 0,
    respawnTimer: Infinity, // minions do not respawn
    shootTimer: 1200 + Math.random() * 1500,
    vx: (fromLeft ? 1 : -1) * 0.8,
    vy: (Math.random() - 0.5) * 0.8,
    facing: fromLeft ? 1 : -1,
    scared: 0,
    stunUntil: 0,
    blockAI: Math.random() < 0.5,
    toHouse: charIdx === 1 && Math.random() < 0.4,
    frame: 0,
    seed: Math.random(),
    walkPhase: Math.random() * Math.PI * 2,
    minion: true
  });
  spawnBurst(mx + 21, my + 27, '#e94560', 8);
}

function updateBoss(state, charIdx, dt, time) {
  const boss = state.boss;
  if (!boss || boss.defeated) return;
  const p = state.player;
  const lvl = LEVELS[charIdx];
  const diff = DIFFICULTY_CONFIG[difficulty];

  // Trigger: once per stage, when the player reached the goal area AND the view
  // has settled near the pinned arena position (so the goal is always on screen).
  if (!boss.spawned && !p.dying && !state.missionDone && !state.skipBoss &&
      p.x >= lvl.target.x - BOSS_TRIGGER_OFFSET &&
      state.camera.x >= bossPinX(lvl) - 150) {
    startBossFight(state, charIdx);
  }
  if (!boss.active) return;

  // Phase 2: at half energy the boss changes behaviour — a per-character attack
  // pattern kicks in, the march gets faster, and a speech cue announces it.
  if (!boss.phase2 && boss.hp > 0 && boss.hp <= Math.ceil(boss.maxHp / 2)) {
    boss.phase2 = true;
    sfxPhase2();
    boss.speechText = BOSS_PHASE2_SPEECH[charIdx] || 'ENRAGED!';
    boss.speechUntil = state.clock + BOSS_SPEECH_MS;
    boss.shootTimer = Math.max(boss.shootTimer, 800); // brief breather so the cue reads
    spawnBurst(boss.x + boss.w / 2, boss.y + boss.h / 2, '#e94560', 20);
    spawnFloatText(boss.x + boss.w / 2, boss.y - 24, 'PHASE 2!', 1200, '#e94560');
  }

  // Death animation, then the fight is over and the goal is reachable
  if (boss.dying) {
    boss.dieTimer += dt;
    if (boss.dieTimer > BOSS_DEATH_MS) {
      boss.dying = false;
      boss.active = false;
      boss.defeated = true;
      // Summoned minions leave the arena together with their boss
      for (const e of state.enemies) {
        if (e.alive && !e.dying) e.leaving = true;
      }
      spawnBurst(boss.x + boss.w / 2, boss.y + boss.h / 2, '#ffd700', 26);
    }
    return;
  }

  const arena = bossArena(state);
  const bandTop = arena.top;
  const bandBottom = arena.bottom;
  const arenaL = arena.left;
  const arenaR = arena.right;

  const eox = boss.x, eoy = boss.y; // snapshot before charge/patrol movement

  // --- Telegraphed charge attack -----------------------------------------
  // The boss winds up with a visible tell (trembling body, red "!", tightening
  // glow), then commits to a lunge at the player's position locked at the end
  // of the wind-up. Contact still kills, but the tell makes it fair.
  let charging = false;
  if (!boss.entering && !boss.dying) {
    if (boss.chargeState === 'idle') {
      boss.chargeTimer -= dt;
      if (boss.chargeTimer <= 0) {
        boss.chargeState = 'wind';
        boss.chargeTimer = boss.phase2 ? 600 : 850;
      }
    } else {
      charging = true;
      boss.chargeTimer -= dt;
      if (boss.chargeState === 'wind') {
        if (boss.chargeTimer <= 0) {
          // Commit: lock the lunge line at the player's current position
          boss.chargeTx = p.x + p.w / 2;
          boss.chargeTy = p.y + p.h / 2;
          const ddx = boss.chargeTx - (boss.x + boss.w / 2);
          const ddy = boss.chargeTy - (boss.y + boss.h / 2);
          const dd = Math.max(1, Math.sqrt(ddx * ddx + ddy * ddy));
          boss.chargeDx = ddx / dd;
          boss.chargeDy = ddy / dd;
          boss.chargeState = 'lunge';
          boss.chargeTimer = boss.phase2 ? 700 : 600;
          spawnBurst(boss.x + boss.w / 2, boss.y + boss.h / 2, '#e94560', 10);
        }
      } else if (boss.chargeState === 'lunge') {
        const speed = boss.phase2 ? 7.5 : 6.2;
        const bcx = boss.x + boss.w / 2, bcy = boss.y + boss.h / 2;
        const dx = boss.chargeTx - bcx, dy = boss.chargeTy - bcy;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d > speed && boss.chargeTimer > 0) {
          boss.x += (dx / d) * speed;
          boss.y += (dy / d) * speed;
        }
        if (boss.chargeTimer <= 0) {
          boss.chargeState = 'recover';
          boss.chargeTimer = 450;
        }
      } else { // recover
        if (boss.chargeTimer <= 0) {
          boss.chargeState = 'idle';
          boss.chargeTimer = (boss.phase2 ? 4500 : 7000) + Math.random() * 3000;
        }
      }
    }
  }

  // Movement: entering march to the right side, then corner-to-corner patrol.
  // While a charge runs, the charge logic above moves the boss instead.
  let tx, ty;
  if (charging) {
    tx = boss.x; ty = boss.y;
  } else if (boss.entering) {
    // Heavy footfalls rumble the whole march-in (louder and longer than one thud)
    boss.stompAcc += dt;
    if (boss.stompAcc >= 450) { boss.stompAcc = 0; sfxStomp(); }
    tx = arenaR;
    ty = bandTop + (bandBottom - bandTop) * 0.35;
    if (Math.abs(boss.x - tx) < 6 && Math.abs(boss.y - ty) < 6) {
      boss.entering = false;
      sfxStomp(); // arrival thud as the boss plants its feet
      playSfx('boss_rumble', 0.9); // longer rumbling tail after the last step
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

  if (state.clock >= boss.pauseUntil) {
    const dx = tx - boss.x, dy = ty - boss.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d > 1) {
      const step = Math.min(d, boss.phase2 ? BOSS_SPEED * 1.35 : BOSS_SPEED);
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
    sfxEnemyShoot();
    if (boss.phase2) {
      bossPhase2Volley(state, charIdx, diff);
    } else {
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
    }
    const rate = boss.phase2 ? diff.bossFireRate * 0.7 : diff.bossFireRate;
    boss.shootTimer = rate + Math.random() * 300;
  }

  // Minion summons: every few seconds the boss calls in 1-2 regular enemies
  // (max 2 alive at once). They can be ignored or farmed for score.
  if (!boss.entering && !boss.dying) {
    boss.summonTimer -= dt;
    if (boss.summonTimer <= 0) {
      boss.summonTimer = 7000 + Math.random() * 3000;
      let living = 0;
      for (const e of state.enemies) if (e.alive && !e.dying && !e.leaving) living++;
      const want = Math.min(2 - living, Math.random() < 0.4 ? 2 : 1);
      for (let i = 0; i < want; i++) summonMinion(state, charIdx);
      if (want > 0) spawnFloatText(boss.x + boss.w / 2, boss.y - 34, 'MINIONS!', 900, '#e94560');
    }
  }

  // Contact: the boss does not block movement, but touching it kills the player
  // (not while it is still marching in — entry is harmless)
  if (!boss.entering && !p.dying && !p.invincible && state.dodgeInv <= 0 &&
      aabbCheck({ x: boss.x + 6, y: boss.y + 6, w: boss.w - 12, h: boss.h - 12 },
                { x: p.x, y: p.y, w: p.w, h: p.h })) {
    damagePlayer(state);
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
  sfxDodge();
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

// Central damage gate (hearts system): a hit costs one heart and grants a brief
// invincibility blink; losing the last heart triggers the full death flow.
// All future damage hooks (shields, heals, lives) belong here so every damage
// source goes through one consistent path.
function damagePlayer(state) {
  const p = state.player;
  if (p.dying || p.invincible || state.dodgeInv > 0) return false;
  // Admin rights: temporary full invincibility — nothing lands while it runs
  if (p.adminUntil > state.clock) return false;
  // A landed hit breaks the combo chain (admin rights keep it alive)
  state.combo = 0;
  updateComboDisplay();
  // Shields (csiga shell, hard hat, firewall...) absorb hits before hearts
  if (p.shield > 0) {
    p.shield--;
    sfxShieldHit();
    updateHeartsDisplay();
    spawnFloatText(p.x + p.w / 2, p.y - 14, 'SHIELD ABSORBED IT!', 900, '#7ec8e3');
    spawnBurst(p.x + p.w / 2, p.y + p.h / 2, '#7ec8e3', 12);
    p.invincible = true;
    p.invTimer = 800;
    return false;
  }
  p.hearts = Math.max(0, p.hearts - 1);
  state.stats.hits++;
  sfxHurt();
  updateHeartsDisplay();
  spawnBurst(p.x + p.w / 2, p.y + p.h / 2, '#e94560', 10);
  if (p.hearts > 0) {
    // Non-fatal hit: blink through a short invincibility window, stay in place
    p.invincible = true;
    p.invTimer = 1500;
    p.blinking = true;
    p.blinkTimer = 0;
    return false;
  }
  // Last heart: full death sequence (respawn restores hearts to full)
  p.dying = true;
  sfxPlayerDie();
  p.dieTimer = 0;
  p.blinking = true;
  p.blinkTimer = 0;
  spawnBurst(p.x + p.w / 2, p.y + p.h / 2, '#e94560', 14);
  return true;
}

function updatePlayer(state, dt) {
  const p = state.player;
  const lvl = LEVELS[currentChar];

  if (p.dying) {
    p.dieTimer += dt;
    if (p.dieTimer > 1000) {
      lives--; // arcade lives: every death costs one
      updateLivesDisplay();
      if (lives <= 0) {
        // No lives left: GAME OVER screen with a continue countdown
        p.dying = false;
        p.dieTimer = 0;
        p.blinking = false;
        p.blinkTimer = 0;
        resetCharacterControl(state);
        triggerGameOver(state);
        return;
      }
      const boss = state.boss;
      if (boss && boss.spawned && !boss.defeated) {
        // Boss arena: respawn on the LEFT side of the visible area (not the stage
        // start) and send the boss back to the RIGHT side by normal movement.
        p.x = state.camera.x + 60;
        p.y = p.startY || (groundY() - p.h);
        boss.entering = false;
        boss.wpIndex = 3; // bottom-right corner: the boss walks there
        boss.pauseUntil = 0;
        boss.chargeState = 'idle';
        boss.chargeTimer = 6000; // fresh wind-up once it starts walking back
      } else {
        // Reset to start
        p.x = stageStartX();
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
      p.hearts = p.maxHearts; // fresh hearts for the new life
      updateHeartsDisplay();
      spawnFloatText(p.x + p.w / 2, p.y - 16, 'LIVES LEFT: ' + lives, 1200, '#ffd700');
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
    if (p.dying) {
      if (p.blinkTimer > 500) { p.blinking = false; p.blinkTimer = 0; }
    } else if (!p.invincible || p.invTimer <= 0) {
      // Non-fatal heart hit: keep blinking until the invincibility window ends
      p.blinking = false; p.blinkTimer = 0;
    }
  }

  const running = !!(keys['ShiftLeft'] || keys['ShiftRight']);
  // Movement speed scales with difficulty: expert walks at the old run pace,
  // and Shift-running is faster still (see runSpeed in DIFFICULTY_CONFIG).
  const diffCfg = DIFFICULTY_CONFIG[difficulty] || DIFFICULTY_CONFIG.beginner;
  // Espresso power-up: 1.5x movement while its timer is running
  const speedMul = p.speedUntil > state.clock ? 1.5 : 1;
  const speed = (running ? diffCfg.runSpeed : diffCfg.walkSpeed) * speedMul;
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

  // Explicit dodge roll (G key or touch button): dash along the held direction;
  // with no direction held, slip perpendicular away from the nearest incoming
  // shot, or backwards along the aim when there is no threat.
  if (state.dodgeQueued) {
    state.dodgeQueued = false;
    if (!p.dying && state.dodgeCooldown <= 0 && state.dodgeTimer <= 0) {
      const ql = Math.sqrt(dirX * dirX + dirY * dirY);
      let dd = ql > 0.01 ? { x: dirX / ql, y: dirY / ql } : dodgeDirAgainstThreat(state);
      if (!dd) dd = { x: -(p.aimX || 1), y: -(p.aimY || 0) };
      if (triggerDodge(state, dd.x, dd.y)) {
        spawnFloatText(p.x + p.w / 2, p.y - 14, 'ROLL!', 700, '#7ec8e3');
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
    const bossLocked = bossGoalLocked(state);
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
  // Ant bait: while active, every enemy forgets its mission and wanders
  const baited = state.baitUntil > state.clock;
  // Sunglasses power-up: enemies stand comically frozen mid-stride
  const frozen = state.freezeUntil > state.clock;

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
      if (e.launched) {
        // Run over by the ally: tumble through the air until off-screen or spent
        e.x += e.lvx * dt;
        e.y += e.lvy * dt;
        e.lvy += 0.0016 * dt;
        e.lrot += e.lspin * dt;
        if (e.x + e.w < state.camera.x - 80 || e.x > state.camera.x + W + 80 ||
            e.y > H + 60 || e.dieTimer > 1600) {
          e.alive = false;
          e.dying = false;
          e.launched = false;
          e.respawnTimer = 3000;
        }
      } else if (e.dieTimer > 300) {
        e.alive = false;
        e.dying = false;
        e.respawnTimer = 3000;
      }
      continue;
    }

    if (frozen) {
      // Comically frozen: no movement, no shooting, dizzy stars overhead
      e.walkPhase *= 0.8;
      continue;
    }
    // Györgyi's summon sweep: enemies near her car stand stunned
    if (e.stunUntil > 0 && e.stunUntil > state.clock) {
      e.walkPhase *= 0.8;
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
    } else if (e.toHouse && !baited) {
      // Ants converging on the house (target column), mid-band
      const t = state.target;
      const tx = t.x + t.w / 2;
      const tcy = groundY() + (eBandBottom - groundY()) * 0.5;
      const dx = tx - (e.x + e.w / 2);
      const dy = tcy - (e.y + e.h / 2);
      if (Math.abs(dx) > 30) e.x += Math.sign(dx) * 1.5;
      if (Math.abs(dy) > 20) e.y += Math.sign(dy) * 1.2;
    } else if (e.blockAI && !baited) {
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
      // (also the fallback while baited -- bait makes enemies forget everything)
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
    if (!baited && e.scared <= 0 && state.noEnemyFireTimer <= 0) {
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
            sfxEnemyShoot();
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
// Summon the scene ally (H key / ally button): her car races across the screen
// stunning every enemy it passes. Long cooldown. Works for any character.
function summonAlly(state) {
  const g = state.gyorgyi;
  if (!g || g.active || g.cooldown > 0) return false;
  g.active = true;
  g.summoned = true;
  g.timer = 4000;
  g.x = state.camera.x - 160;
  g.wheel = 0;
  g.bossShots = 0;
  startCarEngine();
  const p = state.player;
  spawnFloatText(p.x + p.w / 2, p.y - 22, allyName() + ' IS COMING!', 1300, '#ffd700');
  return true;
}

const ALLY_SCREAMS = ['Aaaaa...', 'Aaaaa!!', 'Hyaaa!', 'Teefd!'];

// The ally's car runs an enemy over: it goes airborne, spins and screams while
// it flies out of the viewport, then counts as a kill (respawns per normal rules).
function launchEnemy(state, e, dir) {
  e.dying = true;
  e.dieTimer = 0;
  e.launched = true;
  e.lvx = dir * (0.45 + Math.random() * 0.3);
  e.lvy = -(0.35 + Math.random() * 0.25);
  e.lrot = 0;
  e.lspin = (Math.random() < 0.5 ? -1 : 1) * (0.008 + Math.random() * 0.008);
  e.scream = ALLY_SCREAMS[(Math.random() * ALLY_SCREAMS.length) | 0];
  sfxScream();
  registerKill(state, 1);
  spawnBurst(e.x + e.w / 2, e.y + e.h / 2, '#e94560', 12);
}

// The ally also fires at the nearest living enemy while she drives, so her pass
// clears a lane instead of only stunning. Boosted (power-up) shots fire twice as
// fast and carry the allyBoost flag so they can chip the boss for double damage.
function allyShoot(state, charIdx, g) {
  // Ally gunfire is a helper, not a carry: while the boss fight is on she gets
  // only ALLY_BOSS_SHOT_CAP shots per summon, so the player still does the fight.
  const bNow = state.boss;
  const bossFight = !!bNow && bNow.spawned && bNow.active && !bNow.entering && !bNow.dying && !bNow.defeated;
  if (bossFight && g.bossShots >= ALLY_BOSS_SHOT_CAP) return;
  const boosted = g.boostUntil > state.clock;
  const interval = boosted ? 210 : 420;
  if (g.lastShot && state.clock - g.lastShot < interval) return;
  let best = null, bestD = Infinity;
  const cx = g.x + 48, cy = groundY() - 55;
  for (const e of state.enemies) {
    if (!e.alive || e.dying || e.leaving) continue;
    const dx = (e.x + e.w / 2) - cx, dy = (e.y + e.h / 2) - cy;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d < 650 && d < bestD) { bestD = d; best = e; }
  }
  let tx, ty;
  if (best) {
    tx = best.x + best.w / 2; ty = best.y + best.h / 2;
  } else {
    // No minion in range: during a boss fight the ally guns target the boss
    // itself, so the summon still chips the energy bar with no minions alive.
    const boss = state.boss;
    if (!boss || !boss.spawned || !boss.active || boss.entering || boss.dying) return;
    tx = boss.x + boss.w / 2; ty = boss.y + boss.h / 2;
  }
  const dx = tx - cx, dy = ty - cy;
  const d = Math.sqrt(dx * dx + dy * dy) || 1;
  const wtype = activeWeaponType(charIdx);
  state.projectiles.push({
    x: cx, y: cy,
    vx: (dx / d) * 8, vy: (dy / d) * 8,
    w: 12, h: 12,
    type: wtype,
    bits: wtype === 'binary' ? (Math.random() > 0.5 ? '10' : '01') : null,
    ally: true, allyBoost: boosted, hitSet: []
  });
  g.lastShot = state.clock;
  if (bossFight) g.bossShots++;
  if (!playSfx('ally_shoot')) playTone(boosted ? 620 : 440, 0.05, 'square', 0.1);
}

function updateGyorgyi(state, charIdx, dt) {
  const g = state.gyorgyi;
  const p = state.player;

  // Ally recharge ticks down for EVERY character once the summon sweep ends.
  // (Previously it only decremented inside Attis's auto-rescue branch, so on
  // every other stage the cooldown never dropped and the button stayed cold.)
  if (!g.active && g.cooldown > 0) g.cooldown -= dt;

  // Summoned sweep (any character): race across the viewport, running over and stunning enemies
  if (g.active && g.summoned) {
    g.timer -= dt;
    g.x += 13;
    g.wheel += 1.6;
    g.y = groundY() - 52;
    g.dir = 1;
    // Run over: any enemy the car body touches is launched, screaming, and dies
    const carRect = { x: g.x - 30, y: groundY() - 70, w: 156, h: 78 };
    for (const e of state.enemies) {
      if (!e.alive || e.dying || e.leaving) continue;
      if (aabbCheck(carRect, { x: e.x, y: e.y, w: e.w, h: e.h })) {
        launchEnemy(state, e, 1);
      } else if (Math.abs((e.x + e.w / 2) - (g.x + 45)) < 300) {
        e.stunUntil = state.clock + ALLY_STUN_MS;
      }
    }
    allyShoot(state, charIdx, g);
    if (Math.random() < 0.5) spawnDust(g.x + 8, groundY());
    if (g.timer <= 0 || g.x > state.camera.x + W + 160) {
      g.active = false;
      g.summoned = false;
      g.cooldown = ALLY_COOLDOWN;
      stopCarEngine();
    }
    return;
  }

  // Attis's automatic rescue drive (his own stage only)
  if (charIdx !== 2) return;

  if (g.active) {
    g.timer -= dt;
    // Drive alongside, slightly behind Attis
    const targetX = p.x - 200;
    const dx = targetX - g.x;
    const step = Math.max(-10, Math.min(10, dx * 0.07));
    g.x += step;
    g.wheel += Math.max(0.4, Math.abs(step)) * 0.12;
    g.y = groundY() - 52;
    if (Math.abs(step) > 0.5) g.dir = step > 0 ? 1 : -1;
    const carRect = { x: g.x - 30, y: groundY() - 70, w: 156, h: 78 };
    // Scare nearby bikini women so they flee; run over anything the car touches
    for (const e of state.enemies) {
      if (!e.alive || e.dying || e.leaving) continue;
      if (e.type === 'bikini' && Math.abs((e.x + e.w / 2) - (g.x + 45)) < 340) e.scared = 2600;
      if (aabbCheck(carRect, { x: e.x, y: e.y, w: e.w, h: e.h })) launchEnemy(state, e, g.dir || 1);
    }
    allyShoot(state, charIdx, g);
    if (Math.random() < 0.35) spawnDust(g.x + 8, groundY());
    if (g.timer <= 0) {
      g.active = false;
      g.cooldown = 6000;
      g.sinceLast = 0;
      stopCarEngine();
    }
  } else {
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
      g.bossShots = 0;
      g.active = true;
      g.timer = 6000;
      g.x = Math.max(-100, p.x - 750);
      g.y = groundY() - 52;
      g.wheel = 0;
      startCarEngine();
    }
  }
}

// Bullet-time: enemy shots crawl during a boss fight so the dodge mechanic
// shines. The player keeps full speed, so dodging becomes a genuine skill win.
function bossSlowFactor(state) {
  const b = state.boss;
  if (b && b.spawned && b.active && !b.entering && !b.dying && !b.defeated) return 0.55;
  return 1;
}

// --- Projectile Update ---
// --- Melee Backup ---
// A short-range jab fired whenever the fire input is pressed while projectiles
// are still recharging: the closest enemy in front of the aim takes a hit, so
// the player is never helpless between shots. The boss counts as a jab target
// too (one energy point per swing).
const MELEE_RANGE = 95;
const MELEE_COOLDOWN = 550;

function meleeJab(state) {
  const p = state.player;
  if (p.dying) return false;
  const now = Date.now();
  if (state._lastMelee && now - state._lastMelee < MELEE_COOLDOWN) return false;
  // Aim: cursor direction with RIGHT mouse, otherwise facing/aim direction
  let ax = p.aimX || 0, ay = p.aimY || 0;
  if (ax === 0 && ay === 0) { ax = p.facing || 1; ay = 0; }
  if (mouse.right && !isMobile) {
    const cx2 = (mouse.x + state.camera.x) - (p.x + p.w / 2);
    const cy2 = (mouse.y + state.camera.y) - (p.y + p.h / 2);
    if (cx2 * cx2 + cy2 * cy2 > 4) { ax = cx2; ay = cy2; }
  }
  const al = Math.sqrt(ax * ax + ay * ay) || 1;
  ax /= al; ay /= al;
  const pcx = p.x + p.w / 2, pcy = p.y + p.h / 2;
  // Find the closest target inside the jab arc FIRST. Only commit the jab when
  // something is actually within reach, so the slash never shows at empty air.
  let best = null, bestD = Infinity;
  for (const e of state.enemies) {
    if (!e.alive || e.dying) continue;
    const dx = (e.x + e.w / 2) - pcx, dy = (e.y + e.h / 2) - pcy;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d > MELEE_RANGE + Math.max(e.w, e.h) / 2) continue;
    if (d > 1 && (dx * ax + dy * ay) / d < 0.1) continue; // behind the swing
    if (d < bestD) { bestD = d; best = e; }
  }
  const boss = state.boss;
  let bossInRange = false;
  if (boss && boss.spawned && boss.active && !boss.dying && !boss.entering) {
    const dx = (boss.x + boss.w / 2) - pcx, dy = (boss.y + boss.h / 2) - pcy;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d < MELEE_RANGE + boss.w / 2 && (d < 1 || (dx * ax + dy * ay) / d >= 0.1)) bossInRange = true;
  }
  if (!best && !bossInRange) return false; // nothing in reach: no slash, no cooldown
  // A target is in reach: commit the jab (slash visual, cooldown, damage)
  state._lastMelee = now;
  spawnSlash(pcx + ax * 34, pcy + ay * 34, Math.atan2(ay, ax));
  if (best) {
    best.dying = true;
    best.dieTimer = 0;
    registerKill(state, 1);
    spawnBurst(best.x + best.w / 2, best.y + best.h / 2, '#ffd700', 10);
    return true;
  }
  // Boss jab: one energy point, only once it has planted its feet
  boss.hp--;
  sfxHit();
  spawnBurst(pcx + ax * 40, pcy + ay * 40, '#ffd700', 8);
  if (boss.hp <= 0) {
    boss.dying = true;
    boss.dieTimer = 0;
    sfxBossDie();
    registerKill(state, 1);
    defuseEnemyShots(state);
  }
  return true;
}

function updateProjectiles(state, dt) {
  const p = state.player;
  const diff = DIFFICULTY_CONFIG[difficulty];

  // Player projectiles — consistent 8-way aiming.
  // A shot ALWAYS fires (even with zero enemies) and flies in the direction the
  // player faces/moves: left, right, up, down or any diagonal. If a live enemy
  // sits in that aimed direction, the shot auto-targets the nearest one (spec).
  if (keys['Space'] || touchState.fire || mouse.right) {
    // Melee jab has priority when an enemy is within reach — and when it lands,
    // no projectile fires on that press. With nothing in reach it falls through
    // to normal shooting, gated by the projectile cooldown.
    const meleeLanded = meleeJab(state);
    // Garden hose power-up: rapid fire while its timer runs
    const fireCooldown = p.rapidUntil > state.clock ? 120 : 350;
    if (!meleeLanded && (!state._lastFire || Date.now() - state._lastFire > fireCooldown)) {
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
      const wtype = activeWeaponType(currentChar);
      const ps = p.powerShotUntil > state.clock ? 20 : (p.pierceUntil > state.clock ? 18 : 12);
      const fireOne = (fx, fy, ox, oy) => {
        const fl = Math.sqrt(fx * fx + fy * fy) || 1;
        state.projectiles.push({
          x: p.x + p.w/2 + (ox || 0),
          y: p.y + p.h/2 + (oy || 0),
          vx: (fx / fl) * speed,
          vy: (fy / fl) * speed,
          w: ps, h: ps,
          type: wtype,
          bits: wtype === 'binary' ? (Math.random() > 0.5 ? '10' : '01') : null,
          pierce: p.pierceUntil > state.clock,
          hitSet: []
        });
      };
      if (p.spreadUntil > state.clock) {
        // Pesticide upgrade: 3-way spray fan (~18 degrees each side) around the aim
        const baseAng = Math.atan2(dy, dx);
        for (const off of [-0.32, 0, 0.32]) {
          fireOne(Math.cos(baseAng + off), Math.sin(baseAng + off));
        }
      } else if (p.doubleUntil > state.clock) {
        // Double shot: two parallel projectiles side by side along the aim
        const baseAng = Math.atan2(dy, dx);
        const perpX = Math.cos(baseAng + Math.PI / 2) * 9;
        const perpY = Math.sin(baseAng + Math.PI / 2) * 9;
        const ax = Math.cos(baseAng), ay = Math.sin(baseAng);
        fireOne(ax, ay, perpX, perpY);
        fireOne(ax, ay, -perpX, -perpY);
      } else {
        fireOne(dx, dy);
      }
      state._lastFire = Date.now();
      sfxShoot();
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
    // The boss is invulnerable while marching in: shots pass straight through it.
    // Every shot counts: player fire, and ally gunfire too (double damage while
    // the boost power-up is active). The ally car run-over never touches the
    // boss -- it lives in state.boss, separate from state.enemies.
    if (boss && boss.spawned && boss.active && !boss.dying && !boss.entering &&
        aabbCheck(proj, { x: boss.x, y: boss.y, w: boss.w, h: boss.h })) {
      boss.hp -= proj.allyBoost ? 2 : 1;
      sfxHit();
      hit = true;
      spawnBurst(proj.x, proj.y, '#ffd700', 6);
      if (boss.hp <= 0) {
        boss.dying = true;
        boss.dieTimer = 0;
        sfxBossDie();
        registerKill(state, 1);
        defuseEnemyShots(state);
      }
    }

    // Check hit enemy
    if (!hit) for (const e of state.enemies) {
      if (!e.alive || e.dying) continue;
      if (proj.pierce && proj.hitSet.includes(e)) continue; // gold bar already pierced this one
      if (aabbCheck(proj, { x: e.x, y: e.y, w: e.w, h: e.h })) {
        e.dying = true;
        e.dieTimer = 0;
        registerKill(state, 1);
        spawnBurst(e.x + e.w / 2, e.y + e.h / 2, '#ffd700', 10);
        if (proj.pierce) proj.hitSet.push(e);
        if (p.powerShotUntil > state.clock) {
          // Protein shake: the impact rattles nearby enemies backwards
          for (const other of state.enemies) {
            if (!other.alive || other.dying || other === e) continue;
            const ox2 = (other.x + other.w / 2) - (proj.x + proj.w / 2);
            const oy2 = (other.y + other.h / 2) - (proj.y + proj.h / 2);
            const od = Math.sqrt(ox2 * ox2 + oy2 * oy2);
            if (od < 160 && od > 0.01) {
              other.x += (ox2 / od) * 30;
              other.y += (oy2 / od) * 18;
            }
          }
        }
        if (!proj.pierce) { hit = true; break; }
        // Gold bar: the note plows through — keep scanning for more victims.
      }
    }

    // Check hit Santa flyby (normal missions)
    if (!hit && hitSantaFlyby(state, proj)) {
      hit = true;
    }

    // Remove if off screen
    if (hit || proj.x < state.camera.x - 50 || proj.x > state.camera.x + W + 50 || proj.y < state.camera.y - 60 || proj.y > state.camera.y + H + 60) {
      state.projectiles.splice(i, 1);
    }
  }

  // Update enemy projectiles (slowed to bullet-time during boss fights)
  const bossSlow = bossSlowFactor(state);
  for (let i = state.enemyProjectiles.length - 1; i >= 0; i--) {
    const proj = state.enemyProjectiles[i];
    proj.x += proj.vx * bossSlow;
    proj.y += proj.vy * bossSlow;

    // Check hit player — dodge i-frames protect, and the hitbox is slightly forgiving
    if (!p.dying && !p.invincible && state.dodgeInv <= 0 &&
        aabbCheck(proj, { x: p.x + 6, y: p.y + 6, w: p.w - 12, h: p.h - 12 })) {
      damagePlayer(state);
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

// --- Star rating helpers ---
function starString(n) { return '★★★'.slice(0, n) + '☆☆☆'.slice(0, 3 - n); }
function formatTime(ms) {
  const s = Math.floor(ms / 1000);
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}

// --- Mission Completion ---
function completeMission(charIdx, state) {
  // A loaded bonus mission completes on its own track: it never touches the
  // main-mission flags, star stats or the six-mission end sequence.
  const bIdx = activeBonus[charIdx];
  if (bIdx >= 0) { completeBonusMission(charIdx, bIdx, state); return; }
  state.missionDone = true;
  completed[charIdx] = true;
  sfxMission();

  // Per-mission star rating: ★ for completing, ★ for finishing under 2:30,
  // ★ for taking 2 or fewer hits. Kills are shown in the tab tooltip.
  const timeMs = state.clock;
  const stars = 1 + (timeMs <= 150000 ? 1 : 0) + (state.stats.hits <= 2 ? 1 : 0);
  missionStats[charIdx] = { timeMs, hits: state.stats.hits, kills: state.stats.kills, stars };
  saveProgress();

  // Show notification
  const notif = document.getElementById('mission-notification');
  notif.textContent = `${CHARACTERS[charIdx].name}'s Mission Completed! ${starString(stars)}`;
  notif.classList.remove('hidden');
  setTimeout(() => notif.classList.add('hidden'), 2500);

  // Update character bar
  updateCharacterBar();

  // Check if all completed
  if (completed.every(c => c)) {
    setTimeout(() => startEndGame(), 3000);
  } else if (BONUS_MISSIONS[charIdx].length > 0) {
    // This character has bonus missions: once the completion notification
    // has been readable, open the bonus selector instead of switching away.
    // Closing the popup without picking a mission moves on to the next
    // character whose main mission is still open.
    setTimeout(() => {
      if (gameState === 'gameplay' && bonusPopupFor < 0 && currentChar === charIdx) {
        bonusAutoSwitchPending = true;
        openBonusSelector(charIdx);
      }
    }, 2600);
  } else {
    // Switch to next available character
    setTimeout(() => {
      for (let i = 0; i < 6; i++) {
        if (!completed[i]) { switchCharacter(i); break; }
      }
    }, 2500);
  }
}

// Bonus mission finished: flag it, notify, and move on to the next character
// whose main mission is still open. Bonus missions never count toward the
// end sequence (only the six main missions do).
function completeBonusMission(charIdx, bonusIdx, state) {
  state.missionDone = true;
  if (bonusDone[charIdx]) bonusDone[charIdx][bonusIdx] = true;
  // Free the character's bonus slot: hand back a fresh MAIN-mission instance
  // and clear activeBonus, so a still-open main mission is playable again
  // instead of the completed bonus instance (missionDone=true) silently
  // blocking goal detection and the boss trigger on re-entry.
  activeBonus[charIdx] = -1;
  charGameStates[charIdx] = createCharGameState(charIdx);
  sfxMission();
  saveProgress();
  const def = BONUS_MISSIONS[charIdx][bonusIdx];
  const notif = document.getElementById('mission-notification');
  notif.textContent = `Bonus mission completed! ${def ? def.name : ''}`;
  notif.classList.remove('hidden');
  setTimeout(() => notif.classList.add('hidden'), 2500);
  updateCharacterBar();
  setTimeout(() => {
    if (gameState !== 'gameplay') return; // player left to menus; don't yank them back
    for (let i = 0; i < 6; i++) {
      if (!completed[i]) { switchCharacter(i); break; }
    }
  }, 2500);
}

// --- Character Bar ---
function updateCharacterBar() {
  const bar = document.getElementById('character-bar');
  bar.innerHTML = '';
  CHARACTERS.forEach((c, i) => {
    const tab = document.createElement('div');
    const hasBonus = BONUS_MISSIONS[i].length > 0;
    let cls = 'char-tab';
    if (i === currentChar) cls += ' active';
    // Completed characters with bonus missions stay selectable (gold-trimmed,
    // checkmark); completed characters without any keep the old disabled look.
    if (completed[i]) cls += hasBonus ? ' bonus-open' : ' completed';
    tab.className = cls;
    const ms = missionStats[i];
    const checkTag = completed[i] ? '<span class="tab-check" title="Main mission completed">\u{2713}</span>' : '';
    const statusTag = completed[i]
      ? (ms ? `<span class="tab-status" title="Time ${formatTime(ms.timeMs)} · ${ms.hits} hits · ${ms.kills} kills">Mission Completed <span class="tab-stars">${starString(ms.stars)}</span></span>`
            : '<span class="tab-status">Mission Completed</span>')
      : '';
    tab.innerHTML = `<span class="tab-icon">${c.icon}</span>${checkTag}<span>${c.name}</span><span class="tab-key">${i + 1}</span>${relicUnlocked[i] ? '<span class="tab-portrait" title="Golden portrait unlocked!">\u{1F5BC}\u{FE0F}</span>' : ''}${statusTag}`;
    if (!completed[i] || hasBonus) {
      tab.addEventListener('click', () => selectCharacterEntry(i));
    }
    bar.appendChild(tab);
  });
}

// One entry point for choosing a character: unfinished characters switch
// directly; completed ones open the bonus mission selector when they have any
// bonus missions, and stay disabled (as before) when they have none.
function selectCharacterEntry(idx) {
  if (!completed[idx]) { switchCharacter(idx); return; }
  if (BONUS_MISSIONS[idx].length > 0) openBonusSelector(idx);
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
  st.dodgeQueued = false;
  st.dirWatchX = 0;
  st.dirWatchY = 0;
  st.dirWatchT = 0;
}

function resetControlState() {
  stopCarEngine(); // never leave the ally engine looping into menus or a new stage
  for (const st of charGameStates) resetCharacterControl(st);
  for (const k in keys) keys[k] = false;
  touchState.left = false; touchState.right = false;
  touchState.up = false; touchState.down = false;
  touchState.fire = false;
  if (dpadClearFn) dpadClearFn(); // clear the d-pad sector highlight too
  mouse.left = false;
  mouse.right = false;
  mouse.lastMoveClock = globalClock; // pointer idle timer starts fresh
  if (canvas) canvas.style.cursor = 'default'; // never inherit a hidden cursor
}

// --- Per-character mission intros ---
// Data-driven: CHAR_INTROS[charIdx] holds an optional intro definition
// { duration, render(ctx, elapsed, duration, W, H) }. Characters with null
// start gameplay immediately as usual. Each intro plays once per playthrough
// when entering that character's main mission and can be skipped with Space
// (desktop) or the #intro-skip-btn touch button (mobile).
let charIntroPlayed = [false, false, false, false, false, false];
let activeCharIntro = null;

function drawAdrianoLivingRoom(g, elapsed, W, H, paperLowerFrac, showBubble) {
  const tSec = elapsed / 1000;
  // Warm living-room wall + wooden floor
  const wallGrad = g.createLinearGradient(0, 0, 0, H * 0.72);
  wallGrad.addColorStop(0, '#2c2538');
  wallGrad.addColorStop(1, '#463952');
  g.fillStyle = wallGrad;
  g.fillRect(0, 0, W, H * 0.72);

  // Baseboard + wooden floor
  g.fillStyle = '#3b2b22';
  g.fillRect(0, H * 0.72 - 8, W, 10);
  const floorGrad = g.createLinearGradient(0, H * 0.72, 0, H);
  floorGrad.addColorStop(0, '#6e4b32');
  floorGrad.addColorStop(1, '#4a301e');
  g.fillStyle = floorGrad;
  g.fillRect(0, H * 0.72, W, H * 0.28);

  // Rug under sofa
  g.fillStyle = '#7f2c2c';
  g.beginPath();
  g.ellipse(W * 0.50, H * 0.86, W * 0.30, H * 0.08, 0, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#d4a359';
  g.lineWidth = 3;
  g.stroke();

  // Framed snail painting on left wall
  const picX = W * 0.14, picY = H * 0.16, picW = 110, picH = 82;
  g.fillStyle = '#5c3d24';
  g.fillRect(picX - 6, picY - 6, picW + 12, picH + 12);
  g.fillStyle = '#87ceeb';
  g.fillRect(picX, picY, picW, picH);
  g.fillStyle = '#6ab04c';
  g.fillRect(picX, picY + picH * 0.65, picW, picH * 0.35);
  g.fillStyle = '#c0392b';
  g.beginPath();
  g.arc(picX + picW * 0.5, picY + picH * 0.55, 16, 0, Math.PI * 2);
  g.fill();

  // Background telly on TV stand (right-back) with flashing / pulsating lights
  const tvX = W * 0.72, tvY = H * 0.24, tvW = 164, tvH = 104;
  const tvColors = ['#3498db', '#9b59b6', '#e67e22', '#1abc9c', '#f1c40f'];
  const cIdx = Math.floor(tSec * 3.2) % tvColors.length;
  const tvCol = tvColors[cIdx];
  const pulse = 0.55 + 0.45 * Math.sin(tSec * 9.5);

  // Pulsating ambient light cast by the telly onto wall & room
  const glow = g.createRadialGradient(tvX + tvW / 2, tvY + tvH / 2, 18, tvX + tvW / 2, tvY + tvH / 2, 230);
  glow.addColorStop(0, tvCol);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  g.save();
  g.globalAlpha = 0.26 * pulse;
  g.fillStyle = glow;
  g.fillRect(tvX - 180, tvY - 140, tvW + 360, tvH + 300);
  g.restore();

  // TV stand
  g.fillStyle = '#2d221c';
  g.fillRect(tvX - 10, tvY + tvH + 14, tvW + 20, 44);
  g.fillStyle = '#1e1612';
  g.fillRect(tvX + tvW * 0.42, tvY + tvH, tvW * 0.16, 16);

  // TV bezel + flashing screen
  g.fillStyle = '#16161d';
  g.fillRect(tvX - 8, tvY - 8, tvW + 16, tvH + 16);
  g.fillStyle = tvCol;
  g.globalAlpha = 0.65 + 0.35 * pulse;
  g.fillRect(tvX, tvY, tvW, tvH);
  // Animated scanlines / flickering shapes on the telly
  g.fillStyle = 'rgba(255,255,255,0.35)';
  const barY = tvY + ((tSec * 65) % tvH);
  g.fillRect(tvX, barY, tvW, 8);
  g.fillRect(tvX + 18 + Math.sin(tSec * 5) * 14, tvY + 26, 46, 36);
  g.globalAlpha = 1;

  // Sofa (center-left)
  const sfX = W * 0.25, sfY = H * 0.50, sfW = 310, sfH = 128;
  // Backrest
  g.fillStyle = '#2d6a4f';
  g.fillRect(sfX + 18, sfY - 26, sfW - 36, 78);
  // Seat cushion
  g.fillStyle = '#40916c';
  g.fillRect(sfX + 14, sfY + 40, sfW - 28, 48);
  // Armrests
  g.fillStyle = '#1b4332';
  g.fillRect(sfX, sfY + 14, 28, 86);
  g.fillRect(sfX + sfW - 28, sfY + 14, 28, 86);
  // Sofa legs
  g.fillStyle = '#3b2415';
  g.fillRect(sfX + 14, sfY + 98, 12, 22);
  g.fillRect(sfX + sfW - 26, sfY + 98, 12, 22);

  // Adriano sitting on the sofa (using CHARACTERS[0] colors)
  const ad = CHARACTERS[0];
  const ax = sfX + sfW * 0.48;
  const ay = sfY + 48;
  // Pants / legs seated
  g.fillStyle = ad.pantsColor || '#2c3e50';
  g.fillRect(ax - 24, ay + 12, 20, 44);
  g.fillRect(ax + 4, ay + 12, 20, 44);
  // Shoes
  g.fillStyle = '#1e1e24';
  g.fillRect(ax - 28, ay + 52, 24, 10);
  g.fillRect(ax + 4, ay + 52, 24, 10);
  // Torso / shirt
  g.fillStyle = ad.shirtColor || '#e94560';
  g.fillRect(ax - 26, ay - 38, 52, 54);
  // Head
  g.fillStyle = ad.skinColor || '#f5cba7';
  g.beginPath();
  g.arc(ax, ay - 60, 22, 0, Math.PI * 2);
  g.fill();
  // Hair
  g.fillStyle = ad.hairColor || '#3d2b1f';
  g.beginPath();
  g.arc(ax, ay - 66, 22, Math.PI, Math.PI * 2);
  g.fill();
  // Face (clearly visible when newspaper lowers)
  g.fillStyle = '#1a1a1a';
  g.beginPath();
  g.arc(ax - 7, ay - 62, 3, 0, Math.PI * 2);
  g.arc(ax + 7, ay - 62, 3, 0, Math.PI * 2);
  g.fill();
  // Surprised / determined mouth when lowering paper
  g.strokeStyle = '#5c2c16';
  g.lineWidth = 2.5;
  g.beginPath();
  if (paperLowerFrac > 0.4) {
    g.arc(ax, ay - 49, 5, 0, Math.PI * 2);
  } else {
    g.moveTo(ax - 6, ay - 50);
    g.lineTo(ax + 6, ay - 50);
  }
  g.stroke();

  // Newspaper held by Adriano (high in front of face in scene 1, lowered in scene 3)
  const paperY = (ay - 74) + paperLowerFrac * 68;
  const paperH = 66 - paperLowerFrac * 22;
  g.fillStyle = '#f2ead3';
  g.fillRect(ax - 46, paperY, 92, paperH);
  g.strokeStyle = '#b7ab8a';
  g.lineWidth = 2;
  g.strokeRect(ax - 46, paperY, 92, paperH);
  g.fillStyle = '#222';
  g.font = 'bold 9px Georgia, serif';
  g.textAlign = 'center';
  g.fillText('CSIGA', ax, paperY + 14);
  g.font = 'bold 7px Georgia, serif';
  g.fillText('STOCKMARKET', ax, paperY + 24);
  // Hands holding the sides of the paper
  g.fillStyle = ad.skinColor || '#f5cba7';
  g.beginPath();
  g.arc(ax - 46, paperY + paperH * 0.55, 6, 0, Math.PI * 2);
  g.arc(ax + 46, paperY + paperH * 0.55, 6, 0, Math.PI * 2);
  g.fill();

  // Speech bubble in scene 3
  if (showBubble) {
    drawEndBubble(g, ax + 18, ay - 104, 'I need to buy csiga, now!', 1);
  }
}

function drawAdrianoNewspaper(g, sceneElapsed, W, H) {
  // Warm desk/dark vignette behind the close-up newspaper
  g.fillStyle = '#1b1815';
  g.fillRect(0, 0, W, H);

  const padX = W * 0.08, padY = H * 0.06;
  const pw = W - padX * 2, ph = H - padY * 2;
  g.fillStyle = '#f4ecd8';
  g.fillRect(padX, padY, pw, ph);
  g.strokeStyle = '#8c7d5c';
  g.lineWidth = 4;
  g.strokeRect(padX, padY, pw, ph);

  // Masthead
  g.fillStyle = '#1e1b18';
  g.font = 'bold 34px Georgia, serif';
  g.textAlign = 'center';
  g.fillText('THE CSIGA STOCKMARKET', W / 2, padY + 46);
  g.strokeStyle = '#1e1b18';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(padX + 24, padY + 58); g.lineTo(padX + pw - 24, padY + 58);
  g.moveTo(padX + 24, padY + 63); g.lineTo(padX + pw - 24, padY + 63);
  g.stroke();

  // Left & right columns of scrambled newsprint text
  const scrambleLines = [
    'XQRV LPKM 84.2% TZN', 'BRKT WZPLM QNVDX', 'CSG-IDX +912.4 PTS',
    'KLMN PRSTV ZXQWB', 'HJKF DGLPQ MNRST', 'VWXY ZABCD EFGHI',
    'QWRT YPSDF GHKLZ', 'MNBV CXZAS DFGHJ', 'PLOK IJUHY GTFRE'
  ];
  g.textAlign = 'left';
  const drawColumn = (cx, cy, cw) => {
    g.fillStyle = '#2d2924';
    g.font = 'bold 12px monospace';
    g.fillText('MKT BRF // XQ-9', cx, cy);
    g.font = '11px monospace';
    g.fillStyle = '#4a4339';
    for (let i = 0; i < scrambleLines.length; i++) {
      g.fillText(scrambleLines[i], cx, cy + 20 + i * 18);
      g.fillStyle = 'rgba(60,52,42,0.22)';
      g.fillRect(cx, cy + 25 + i * 18, cw * (0.65 + (i % 3) * 0.12), 4);
      g.fillStyle = '#4a4339';
    }
  };
  drawColumn(padX + 26, padY + 96, pw * 0.21);
  drawColumn(padX + pw * 0.76, padY + 96, pw * 0.20);

  // Center main article: CSIGA INFLATION & RISING PRICES GRAPH
  const gx = padX + pw * 0.26, gy = padY + 84;
  const gw = pw * 0.47, gh = ph - 118;
  g.fillStyle = '#fff9ea';
  g.fillRect(gx, gy, gw, gh);
  g.strokeStyle = '#c0392b';
  g.lineWidth = 3;
  g.strokeRect(gx, gy, gw, gh);

  g.fillStyle = '#c0392b';
  g.font = 'bold 22px Georgia, serif';
  g.textAlign = 'center';
  g.fillText('CSIGA INFLATION SUPER HIGH!', gx + gw / 2, gy + 32);
  g.fillStyle = '#222';
  g.font = 'bold 14px sans-serif';
  g.fillText('CSIGA PRICES GOING UP FAST ▲', gx + gw / 2, gy + 54);

  // Graph plot area
  const px = gx + 42, py = gy + 74, plotW = gw - 68, plotH = gh - 116;
  g.strokeStyle = 'rgba(0,0,0,0.12)';
  g.lineWidth = 1;
  for (let r = 0; r <= 4; r++) {
    const yy = py + (plotH * r) / 4;
    g.beginPath(); g.moveTo(px, yy); g.lineTo(px + plotW, yy); g.stroke();
  }
  // Axes
  g.strokeStyle = '#222';
  g.lineWidth = 2.5;
  g.beginPath();
  g.moveTo(px, py); g.lineTo(px, py + plotH); g.lineTo(px + plotW, py + plotH);
  g.stroke();

  // Animated skyrocketing price curve
  const prog = Math.min(1, sceneElapsed / 2200);
  const pts = [
    [0.00, 0.90], [0.16, 0.84], [0.30, 0.78], [0.46, 0.66],
    [0.62, 0.50], [0.76, 0.30], [0.88, 0.14], [1.00, 0.04]
  ];
  g.strokeStyle = '#e74c3c';
  g.lineWidth = 4;
  g.beginPath();
  const maxIdx = Math.max(1, Math.floor(prog * (pts.length - 1)));
  for (let i = 0; i <= maxIdx; i++) {
    const x = px + pts[i][0] * plotW;
    const y = py + pts[i][1] * plotH;
    if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
  }
  g.stroke();
  if (prog > 0.75) {
    const ex = px + plotW, ey = py + pts[pts.length - 1][1] * plotH;
    g.fillStyle = '#e74c3c';
    g.font = 'bold 16px sans-serif';
    g.textAlign = 'right';
    g.fillText('▲ +420%!', ex - 4, ey + 22);
  }
  g.fillStyle = '#555';
  g.font = '11px sans-serif';
  g.textAlign = 'center';
  g.fillText('TIME →', px + plotW / 2, py + plotH + 22);
}

function renderAdrianoIntro(g, elapsed, duration, W, H) {
  // 0..3000ms: living room sofa + telly + reading newspaper
  // 3000..6800ms: close-up of CSIGA STOCKMARKET newspaper + inflation graph
  // 6800..9300ms: back to sofa, Adriano lowers paper, "I need to buy csiga, now!"
  // 9300..10500ms: montage iris/zoom-out disappear into the game
  if (elapsed < 3000) {
    drawAdrianoLivingRoom(g, elapsed, W, H, 0, false);
  } else if (elapsed < 6800) {
    drawAdrianoNewspaper(g, elapsed - 3000, W, H);
  } else if (elapsed < 9300) {
    const local = elapsed - 6800;
    const lowerFrac = Math.min(1, local / 600);
    drawAdrianoLivingRoom(g, elapsed, W, H, lowerFrac, local > 450);
  } else {
    // Montage disappear: scene shrinks/spins out with a bright flash into gameplay
    const m = Math.min(1, (elapsed - 9300) / Math.max(1, duration - 9300));
    g.fillStyle = '#0d0f18';
    g.fillRect(0, 0, W, H);
    g.save();
    g.translate(W / 2, H / 2);
    g.scale(Math.max(0.01, 1 - m * 0.92), Math.max(0.01, 1 - m * 0.92));
    g.rotate(m * 0.35);
    g.translate(-W / 2, -H / 2);
    g.globalAlpha = Math.max(0, 1 - m);
    drawAdrianoLivingRoom(g, elapsed, W, H, 1, true);
    g.restore();
    if (m > 0.7) {
      g.fillStyle = `rgba(255,255,255,${((m - 0.7) / 0.3) * 0.6})`;
      g.fillRect(0, 0, W, H);
    }
  }
}

const CHAR_INTROS = [
  { duration: 10500, render: renderAdrianoIntro }, // 0: Adriano
  null, // 1: Pali (to be added later)
  null, // 2: Attis (to be added later)
  null, // 3: Gyurka (to be added later)
  null, // 4: Miki (to be added later)
  null  // 5: Sanyi (to be added later)
];

function maybeStartCharIntro(charIdx) {
  const def = CHAR_INTROS[charIdx];
  if (!def || charIntroPlayed[charIdx] || activeBonus[charIdx] >= 0) return false;
  charIntroPlayed[charIdx] = true;
  activeCharIntro = { charIdx, elapsed: 0, duration: def.duration, def };
  gameState = 'charintro';
  resetControlState();
  stopHints();
  document.getElementById('game-hud').classList.add('hidden');
  document.getElementById('touch-controls').classList.add('hidden');
  document.getElementById('action-buttons').classList.add('hidden');
  const skipBtn = document.getElementById('intro-skip-btn');
  if (skipBtn) skipBtn.classList.remove('hidden');
  return true;
}

function finishCharIntro() {
  if (!activeCharIntro) return;
  activeCharIntro = null;
  const skipBtn = document.getElementById('intro-skip-btn');
  if (skipBtn) skipBtn.classList.add('hidden');
  gameState = 'gameplay';
  resetControlState();
  document.getElementById('game-hud').classList.remove('hidden');
  showTouchControls();
  document.getElementById('action-buttons').classList.remove('hidden');
  startHints();
}

function cancelCharIntro() {
  activeCharIntro = null;
  const skipBtn = document.getElementById('intro-skip-btn');
  if (skipBtn) skipBtn.classList.add('hidden');
}

function switchCharacter(idx) {
  if (completed[idx]) return;
  enterCharacterStage(idx);
}

// Enter character idx's currently loaded stage (main mission or a bonus
// mission). Shared by switchCharacter and startBonusMission.
function enterCharacterStage(idx) {
  // Leaving Adriano's stage counts as a switch: the opening prank is skipped.
  if (currentChar === 0 && idx !== 0) adrianoPrankArmed = false;
  currentChar = idx;
  resetControlState(); // fresh stage: no inherited run/dodge/keys/mouse state
  particles = [];
  updateCharacterBar();
  updateScoreDisplay();
  updateHeartsDisplay();
  updateComboDisplay();
  updateRelicDisplay();
  updateWeaponBtn();
  playMusicForChar(idx); // each stage carries its own tune
  if (!maybeStartCharIntro(idx)) {
    startHints();
  }
}

// --- Bonus mission selector popup ---
// Opened by clicking a completed character's tab (only when they have bonus
// missions). While it is open the scene stays frozen behind the overlay.
function openBonusSelector(charIdx) {
  const list = BONUS_MISSIONS[charIdx];
  if (!list.length) return;
  bonusPopupFor = charIdx;
  resetControlState(); // no stale keys/mouse carried into the frozen scene
  stopHints();
  document.getElementById('bonus-title').textContent = `${CHARACTERS[charIdx].name} \u{2014} bonus missions`;
  const doneCount = bonusDone[charIdx].filter(Boolean).length;
  document.getElementById('bonus-sub').textContent =
    `Main mission complete \u{2014} pick a bonus mission to play (${doneCount}/${list.length} done)`;
  const box = document.getElementById('bonus-list');
  box.innerHTML = '';
  list.forEach((def, j) => {
    const item = document.createElement('button');
    item.className = 'bonus-item' + (bonusDone[charIdx][j] ? ' done' : '');
    item.innerHTML = `<span class="bonus-item-name">${def.name}${bonusDone[charIdx][j] ? ' \u{2713}' : ''}</span><span class="bonus-item-desc">${def.desc || ''}</span>`;
    item.addEventListener('click', () => { sfxClick(); startBonusMission(charIdx, j); });
    item.addEventListener('mouseenter', sfxUiHover);
    box.appendChild(item);
  });
  document.getElementById('bonus-overlay').classList.remove('hidden');
}

function closeBonusSelector() {
  bonusPopupFor = -1;
  const ov = document.getElementById('bonus-overlay');
  if (ov) ov.classList.add('hidden');
  if (gameState === 'gameplay') startHints();
  if (bonusAutoSwitchPending && gameState === 'gameplay') {
    // The popup was auto-opened after the main mission finished: move on to
    // the next character whose main mission is still open (same as the old
    // auto-switch behaviour, just deferred until the popup is dismissed).
    bonusAutoSwitchPending = false;
    setTimeout(() => {
      for (let i = 0; i < 6; i++) {
        if (!completed[i]) { switchCharacter(i); break; }
      }
    }, 350);
  }
}

// Start (or resume) a bonus mission for charIdx. The mission runs a fresh
// instance of the character's own stage; the previous instance (the completed
// main mission, or an earlier bonus) is replaced in the character's state slot.
function startBonusMission(charIdx, bonusIdx) {
  const def = BONUS_MISSIONS[charIdx][bonusIdx];
  if (!def) return;
  bonusAutoSwitchPending = false; // picking a mission replaces the auto-switch
  closeBonusSelector();
  // Engine-driven missions (own file, own render pipeline) always start fresh:
  // there is no resumable side-scrolling state behind them.
  if (def.engine && BONUS_ENGINES[def.engine]) {
    startBonusMiniGame(charIdx, bonusIdx, def);
    return;
  }
  const st = charGameStates[charIdx];
  if (activeBonus[charIdx] === bonusIdx && st && !st.missionDone) {
    enterCharacterStage(charIdx); // same mission still in progress: just resume
    return;
  }
  adrianoPrankArmed = false; // the opening prank belongs to the game start only
  activeBonus[charIdx] = bonusIdx;
  charGameStates[charIdx] = createCharGameState(charIdx, def);
  enterCharacterStage(charIdx);
  const notif = document.getElementById('mission-notification');
  notif.textContent = `Bonus mission: ${def.name}`;
  notif.classList.remove('hidden');
  setTimeout(() => notif.classList.add('hidden'), 2000);
}

// --- Standalone mini-game lifecycle -----------------------------------------
// Engine missions (BONUS_ENGINES) run their own update/render loop under the
// 'bonusminigame' game state. These functions own the transitions in and out;
// the engine files never touch the HUD or the save state themselves.
function startBonusMiniGame(charIdx, bonusIdx, def) {
  const engine = BONUS_ENGINES[def.engine];
  if (!engine || typeof engine.start !== 'function') {
    console.warn('Bonus engine missing:', def.engine);
    return;
  }
  stopHints(); // the DOM hint bar belongs to the side-scrolling stages
  activeBonus[charIdx] = bonusIdx;
  gameState = 'bonusminigame';
  document.getElementById('game-hud').classList.add('hidden');
  document.getElementById('action-buttons').classList.add('hidden');
  showTouchControls(); // d-pad stays available for steering on mobile
  activeBonusEngine = def.engine || null; // remember the engine for music routing
  if (def.engine === 'wimbledon') playWimbledonMusic(); // the road trip has its own tune
  else playMusicForChar(charIdx); // other engine missions ride along with the owner's tune
  resetControlState(); // fresh keys/pointer state; never inherit a stuck run
  try {
    activeMiniGame = engine.start(charIdx, bonusIdx, def) || null;
  } catch (e) {
    console.warn('Bonus engine failed to start:', e);
    activeMiniGame = null;
  }
  if (!activeMiniGame) { // engine refused: fall back to the main game screen
    gameState = 'gameplay';
    activeBonus[charIdx] = -1;
    activeBonusEngine = null;
    document.getElementById('game-hud').classList.remove('hidden');
    document.getElementById('action-buttons').classList.remove('hidden');
    return;
  }
}

// The engine calls this when its mission is won. Mirrors completeBonusMission
// but without any side-scrolling state: flag, notify, then move on to the
// next character whose main mission is still open.
function finishMiniGame(charIdx, bonusIdx) {
  const mg = activeMiniGame;
  activeMiniGame = null;
  activeBonusEngine = null;
  if (mg && typeof mg.destroy === 'function') { try { mg.destroy(); } catch (e) {} }
  if (bonusDone[charIdx]) bonusDone[charIdx][bonusIdx] = true;
  // Engine missions never touch the side-scrolling slot, but the routing flag
  // must be freed: leaving activeBonus >= 0 would mis-route the character's
  // later MAIN-mission completion into completeBonusMission (completeMission
  // checks activeBonus first), so the main mission would never complete.
  activeBonus[charIdx] = -1;
  sfxMission();
  saveProgress();
  const def = BONUS_MISSIONS[charIdx][bonusIdx];
  // The notification lives inside game-hud, so the HUD comes back first.
  gameState = 'gameplay';
  if (!charGameStates[currentChar]) charGameStates[currentChar] = createCharGameState(currentChar);
  document.getElementById('game-hud').classList.remove('hidden');
  document.getElementById('action-buttons').classList.remove('hidden');
  showTouchControls();
  const notif = document.getElementById('mission-notification');
  notif.textContent = `Bonus mission completed! ${def ? def.name : ''}`;
  notif.classList.remove('hidden');
  setTimeout(() => notif.classList.add('hidden'), 2500);
  updateCharacterBar();
  setTimeout(() => {
    for (let i = 0; i < 6; i++) {
      if (!completed[i]) { switchCharacter(i); break; }
    }
  }, 2500);
}

// Abandon a running mini-game (menus, restart, new difficulty). The engine is
// torn down and its mission slot freed so it can be picked up fresh later.
function cleanupMiniGame() {
  const mg = activeMiniGame;
  activeMiniGame = null;
  activeBonusEngine = null;
  if (mg && typeof mg.destroy === 'function') { try { mg.destroy(); } catch (e) {} }
  for (let i = 0; i < 6; i++) {
    const b = activeBonus[i];
    if (b >= 0 && BONUS_MISSIONS[i][b] && BONUS_MISSIONS[i][b].engine) activeBonus[i] = -1;
  }
}

function updateScoreDisplay() {
  document.getElementById('score-value').textContent = scores[currentChar];
  // Throttled progress save so score/kill progress survives a refresh
  const now = Date.now();
  if (gameState === 'gameplay' && now - saveThrottle > 1000) {
    saveThrottle = now;
    saveProgress();
  }
}

// Combo counter: consecutive kills without getting hit raise a score multiplier.
// Every 3 kills in a row bumps the multiplier (max x5); taking a hit resets it.
function comboMultiplier(combo) {
  return Math.min(5, 1 + Math.floor(combo / 3));
}

function updateComboDisplay() {
  const el = document.getElementById('combo-display');
  if (!el) return;
  const st = charGameStates[currentChar];
  const combo = st ? st.combo : 0;
  if (combo >= 2) {
    el.textContent = 'COMBO ' + combo + ' \u00b7 x' + comboMultiplier(combo) + ' points';
    el.classList.remove('hidden');
  } else {
    el.classList.add('hidden');
  }
}

function updateRelicDisplay() {
  const el = document.getElementById('relic-display');
  if (!el) return;
  const st = charGameStates[currentChar];
  const found = st ? st.relicsFound : 0;
  if (found > 0 && found < 5) {
    // Compact "icon count/5" on mobile (the HUD has no room for the word).
    el.textContent = isMobile ? '\u{1F3FA} ' + found + '/5' : '\u{1F3FA} Relics ' + found + '/5';
    el.classList.remove('hidden');
  } else {
    el.classList.add('hidden');
  }
}

function registerKill(state, basePoints) {
  state.stats.kills++;
  sfxKill();
  state.combo++;
  const mult = comboMultiplier(state.combo);
  scores[currentChar] += basePoints * mult;
  updateScoreDisplay();
  updateComboDisplay();
  if (state.combo >= 3 && state.combo % 3 === 0) {
    const p = state.player;
    spawnFloatText(p.x + p.w / 2, p.y - 26, 'COMBO x' + mult + '!', 1000, '#ff9f43');
  }
  return mult;
}

function updateHeartsDisplay() {
  const el = document.getElementById('hearts-value');
  if (!el) return;
  const st = charGameStates[currentChar];
  const p = st ? st.player : { hearts: 3, maxHearts: 3 };
  const full = '\u2665'.repeat(Math.max(0, p.hearts));
  const empty = '\u2661'.repeat(Math.max(0, (p.maxHearts || 3) - p.hearts));
  const shieldTag = p.shield > 0 ? ' <span class="hp-shield">\u{1F6E1}' + p.shield + '</span>' : '';
  el.innerHTML = '<span class="hp-full">' + full + '</span><span class="hp-empty">' + empty + '</span>' + shieldTag;
}

// --- Hint bar (rotating tips at the bottom of the screen) ---
// Control tips are split into short chunks: one giant string would take ~30s
// to fully scroll past on a phone, so each chunk stays a readable single pass.
// Desktop control hints (keyboard/mouse specific). The WASD/mouse/SHIFT text
// is irrelevant on a phone, so mobile gets its own list below instead.
const CONTROL_HINTS = [
  'Move: arrows/WASD, or hold LEFT mouse button to walk to the cursor. SHIFT = run!',
  'G = dodge roll. H = summon ally — she runs over enemies AND shoots them (long cooldown).',
  'Fire: SPACE or RIGHT mouse button. Snap the mouse while a shot flies in to auto-DODGE. Cornered? You jab at point-blank!',
  'At the end of every stage a BIG boss waits — wear down its energy bar!'
];
// Mobile control hints: touch-only wording (d-pad, FIRE, DODGE and HELP
// buttons). Shown instead of CONTROL_HINTS when isMobile.
const MOBILE_CONTROL_HINTS = [
  'Move: drag the round d-pad — diagonals work! Tap FIRE to shoot.',
  'Tap DODGE to roll out of danger. Tap HELP to summon your ally — she runs over enemies AND shoots them.',
  'At the end of every stage a BIG boss waits — wear down its energy bar!'
];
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

// Device-appropriate hint lists. The boss list only differs in one entry on
// touch devices (the SHIFT/mouse hint becomes a DODGE-button hint).
const MOBILE_BOSS_DODGE_HINT = 'The boss fires faster volleys than any minion. Keep moving and tap DODGE to roll away!';
let mobileBossHintsCache = null;

function controlHints() {
  return isMobile ? MOBILE_CONTROL_HINTS : CONTROL_HINTS;
}

function bossHints() {
  if (!isMobile) return BOSS_HINTS;
  if (!mobileBossHintsCache) {
    mobileBossHintsCache = BOSS_HINTS.map((h, i) => (i === 2 ? MOBILE_BOSS_DODGE_HINT : h));
  }
  return mobileBossHintsCache;
}

function hintPoolSize() {
  return bossFightActive() ? bossHints().length : controlHints().length + (CHAR_HINTS[currentChar] || []).length;
}

function hintText() {
  if (bossFightActive()) {
    const bh = bossHints();
    return bh[hintIdx % bh.length];
  }
  const ch = controlHints();
  if (hintIdx < ch.length) return ch[hintIdx];
  const list = CHAR_HINTS[currentChar] || [];
  return list[(hintIdx - ch.length) % list.length] || '';
}

function scheduleHint() {
  const el = document.getElementById('hint-bar');
  const scroll = document.getElementById('hint-scroll');
  if (!el || !scroll) return;
  scroll.textContent = hintText();
  el.classList.add('visible');
  let showMs = 3500; // desktop: fixed pill display time
  if (isMobile) {
    // Mobile: the hint is a thin ticker that must finish scrolling fully
    // across the strip before it fades — no more mid-screen cut-offs.
    // Longer hints scroll a little faster, but capped at ~95 px/s so the
    // text always stays readable.
    const speed = Math.min(95, 68 + scroll.textContent.length * 0.06);
    const spanW = el.clientWidth + scroll.textContent.length * 6.5;
    const dur = spanW / speed;
    scroll.style.animation = 'none';
    void scroll.offsetWidth; // force reflow so the restart takes effect
    scroll.style.animation = '';
    scroll.style.animationDuration = dur.toFixed(1) + 's';
    showMs = dur * 1000 + 800; // stay visible until the text has left the screen
  }
  clearTimeout(hintTimer);
  hintTimer = setTimeout(function () {
    el.classList.remove('visible');
    hintTimer = setTimeout(function () {
      hintIdx = (hintIdx + 1) % hintPoolSize();
      scheduleHint();
    }, 1600);
  }, showMs);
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
    if (gameState === 'charintro') {
      if (e.code === 'Space') { e.preventDefault(); finishCharIntro(); }
      return;
    }
    if (e.code === 'Escape' && (gameState === 'gameplay' || gameState === 'paused' || gameState === 'bonusminigame')) {
      if (bonusPopupFor >= 0) closeBonusSelector(); // ESC closes the bonus selector first
      else togglePause();
      e.preventDefault();
      return;
    }
    const fresh = !keys[e.code];
    keys[e.code] = true;
    if (fresh && e.code === 'KeyM') toggleMute(); // M = master mute: always works, even with the bonus popup open
    if (fresh && bonusPopupFor < 0) {
      const dirMap = { ArrowLeft:'left', KeyA:'left', ArrowRight:'right', KeyD:'right', ArrowUp:'up', KeyW:'up', ArrowDown:'down', KeyS:'down' };
      const dir = dirMap[e.code];
      if (e.code === 'KeyG') { // G = dodge roll (was D, originally Q)
        const st = charGameStates[currentChar];
        if (st && gameState === 'gameplay') st.dodgeQueued = true;
      }
      if (e.code === 'KeyH') {
        const st = charGameStates[currentChar];
        if (st && gameState === 'gameplay') summonAlly(st);
      }
      if (dir || e.code === 'Space' || e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyG' || e.code === 'KeyH') {
        // Keyboard control just used: hide the mouse indicators immediately.
        // They come back on the next mousemove.
        mouse.lastMoveClock = -1e9;
      }
      // Runtime theme switch: Ctrl+1 = cartoon, Ctrl+2 = rectangles, Ctrl+3 = vector.
      // Chrome/Firefox reserve Ctrl+1-8 for tab switching (the page never sees
      // those presses), so Alt+1/2/3 is wired as a fallback that always arrives.
      if ((e.ctrlKey || e.altKey) && (e.key === '1' || e.key === '2' || e.key === '3')) {
        switchThemeSkin(e.key === '1' ? 'cartoon' : (e.key === '2' ? 'rectangles' : 'vector'));
      } else if (!e.ctrlKey && !e.altKey && e.key >= '1' && e.key <= '6' && gameState === 'gameplay') {
        // Number keys 1-6 pick the matching character: unfinished ones switch,
        // completed ones with bonus missions open the selector popup.
        const idx = Number(e.key) - 1;
        selectCharacterEntry(idx);
      }
    }
    // Arcade continue: Enter or Space resumes after GAME OVER
    if (gameState === 'gameover' && (e.code === 'Enter' || e.code === 'Space')) continueGame();
    // Secret cheat during gameplay: typing "test" opens the bonus mission
    // selector for the current character, so bonus missions can be tested
    // without completing the main mission first. A character with no bonus
    // missions gets a runtime-only test mission injected (never persisted),
    // so the selector is never empty while cheating.
    if (fresh && gameState === 'gameplay' && bonusPopupFor < 0 && e.key && e.key.length === 1 && !e.ctrlKey && !e.altKey) {
      cheatBuffer = (cheatBuffer + e.key.toLowerCase()).slice(-6);
      if (cheatBuffer === 'test') {
        cheatBuffer = '';
        if (BONUS_MISSIONS[currentChar].length === 0) {
          BONUS_MISSIONS[currentChar].push({ name: 'Test bonus mission', desc: 'Cheat-injected test run - reach the goal!', skipBoss: true });
        }
        openBonusSelector(currentChar);
      }
    }
    // Secret cheats on the intro screen: typing "end" jumps to the end
    // sequence; "winter" cycles the seasons for testing (none -> christmas ->
    // newyear -> winter), and "xmas" / "ny" / "none" force one directly. All
    // go through refreshSeason so decorations, UI and fireworks stay in sync.
    if (gameState === 'intro' && e.key && e.key.length === 1) {
      cheatBuffer = (cheatBuffer + e.key.toLowerCase()).slice(-6);
      if (cheatBuffer === 'end') { cheatBuffer = ''; startEndGame(); }
      else if (cheatBuffer === 'winter') {
        cheatBuffer = '';
        const cycle = ['none', 'christmas', 'newyear', 'winter'];
        refreshSeason(cycle[(cycle.indexOf(SEASON) + 1) % cycle.length]);
      }
      else if (cheatBuffer === 'xmas') { cheatBuffer = ''; refreshSeason('christmas'); }
      else if (cheatBuffer === 'ny') { cheatBuffer = ''; refreshSeason('newyear'); }
      else if (cheatBuffer === 'none') { cheatBuffer = ''; refreshSeason('none'); }
    }
    e.preventDefault();
  });
  document.addEventListener('keyup', e => { keys[e.code] = false; });

  // Touch controls
  // Fire button: separate from the d-pad so two fingers work at once.
  const fireBtn = document.getElementById('btn-fire');
  if (fireBtn) {
    fireBtn.addEventListener('touchstart', e => { e.preventDefault(); touchState.fire = true; });
    fireBtn.addEventListener('touchend', e => { e.preventDefault(); touchState.fire = false; });
    fireBtn.addEventListener('mousedown', e => { touchState.fire = true; });
    fireBtn.addEventListener('mouseup', e => { touchState.fire = false; });
  }

  // D-pad: one circular pad split into eight 45° sectors. A finger anywhere on
  // the pad sets the matching direction flags (two flags together = diagonal);
  // sliding between sectors updates live thanks to pointer capture. A knob
  // follows the finger (clamped to the base radius) so the touch point is
  // always visible. Only a tiny dead-zone around the exact centre is ignored,
  // so a deliberate drag of a few px registers immediately.
  const dpad = document.getElementById('touch-dpad');
  if (dpad) {
    let dpadPointer = null;
    const glyphs = dpad.querySelectorAll('.dpad-glyph');
    const knob = dpad.querySelector('#dpad-knob');
    // PERF: touchscreens deliver pointermove at 120-240 Hz. The old handler
    // called getBoundingClientRect() on EVERY event -- right after a knob
    // style write, which forces a synchronous layout (classic thrash) -- and
    // toggled classes on all 8 glyphs per event. That is what made the game
    // stutter while the controls were held. Now the rect is cached (refreshed
    // on pointerdown and window resize) and every DOM write is guarded by
    // change detection, so holding the d-pad costs almost nothing per event.
    let dpadRect = null;
    let lastSector = -99, lastDx = 0, lastDy = 0, lastActive = false;
    const refreshDpadRect = () => { dpadRect = dpad.getBoundingClientRect(); };
    window.addEventListener('resize', refreshDpadRect);
    const setGlyph = sector => {
      glyphs.forEach(g => g.classList.toggle('active', Number(g.dataset.sector) === sector));
    };
    const moveKnob = (dx, dy) => {
      if (!knob || !dpadRect) return;
      const max = dpadRect.width / 2 - 26; // knob radius 23px + a little slack
      const len = Math.hypot(dx, dy);
      if (len > max && len > 0) { dx = dx / len * max; dy = dy / len * max; }
      knob.style.transform = 'translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px)';
    };
    const clearDpad = () => {
      touchState.left = false; touchState.right = false;
      touchState.up = false; touchState.down = false;
      if (!lastActive) return; // visuals already cleared -- skip the DOM writes
      lastActive = false; lastSector = -99; lastDx = 0; lastDy = 0;
      setGlyph(-99);
      if (knob) knob.style.transform = '';
      dpad.classList.remove('pressed');
    };
    dpadClearFn = clearDpad;
    const applyDpad = e => {
      if (!dpadRect) refreshDpadRect();
      const dx = e.clientX - (dpadRect.left + dpadRect.width / 2);
      const dy = e.clientY - (dpadRect.top + dpadRect.height / 2);
      // Small fixed dead-zone (8px) — just enough to ignore centre jitter.
      // The old 14%-of-width zone (~35px across) swallowed short drags and
      // made the knob feel dead until the finger moved well outside it.
      if (Math.hypot(dx, dy) < 8) { clearDpad(); return; }
      // Screen coordinates: angle 0 = right, +PI/2 = down. Round into 8 sectors.
      const s = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)); // -4..4
      const sector = ((s % 8) + 8) % 8;
      const sectorChanged = sector !== lastSector;
      const movedEnough = Math.abs(dx - lastDx) > 0.75 || Math.abs(dy - lastDy) > 0.75;
      // Nothing visible would change -> skip all DOM work for this event.
      if (!sectorChanged && !movedEnough && lastActive) return;
      lastSector = sector; lastDx = dx; lastDy = dy; lastActive = true;
      touchState.right = (s === 0 || s === 1 || s === -1);
      touchState.left  = (s === 3 || s === -3 || s === 4 || s === -4);
      touchState.down  = (s === 1 || s === 2 || s === 3);
      touchState.up    = (s === -1 || s === -2 || s === -3);
      if (sectorChanged) setGlyph(sector);
      if (!dpad.classList.contains('pressed')) dpad.classList.add('pressed');
      moveKnob(dx, dy);
    };
    dpad.addEventListener('pointerdown', e => {
      e.preventDefault();
      dpadPointer = e.pointerId;
      refreshDpadRect(); // the pad may have moved since the last touch
      try { dpad.setPointerCapture(e.pointerId); } catch (err) {}
      applyDpad(e);
    });
    dpad.addEventListener('pointermove', e => {
      if (e.pointerId === dpadPointer) applyDpad(e);
    });
    const endDpad = e => {
      if (e.pointerId === dpadPointer) { dpadPointer = null; clearDpad(); }
    };
    dpad.addEventListener('pointerup', endDpad);
    dpad.addEventListener('pointercancel', endDpad);
    dpad.addEventListener('touchstart', e => e.preventDefault(), { passive: false });
  }

  // Dodge button: one roll per press (never held/repeating)
  const dodgeBtn = document.getElementById('btn-dodge');
  if (dodgeBtn) {
    const queueDodge = e => {
      e.preventDefault();
      const st = charGameStates[currentChar];
      if (st && gameState === 'gameplay') st.dodgeQueued = true;
    };
    dodgeBtn.addEventListener('touchstart', queueDodge);
    dodgeBtn.addEventListener('mousedown', queueDodge);
  }

  // Ally button: summon the scene ally, one press per summon
  const allyBtn = document.getElementById('btn-ally');
  if (allyBtn) {
    const pressAlly = e => {
      e.preventDefault();
      const st = charGameStates[currentChar];
      if (st && gameState === 'gameplay') summonAlly(st);
    };
    allyBtn.addEventListener('touchstart', pressAlly);
    allyBtn.addEventListener('mousedown', pressAlly);
  }

  // Weapon swap button (winter only): flips the active character between
  // snowballs and their signature weapon. The icon always previews the weapon
  // you would switch to. preventDefault on touchstart suppresses the emulated
  // mouse event, so one tap flips exactly once.
  const weaponBtn = document.getElementById('btn-weapon');
  if (weaponBtn) {
    const pressWeapon = e => {
      e.preventDefault();
      weaponSwapped[currentChar] = !weaponSwapped[currentChar];
      sfxClick();
      updateWeaponBtn();
    };
    weaponBtn.addEventListener('touchstart', pressWeapon, { passive: false });
    weaponBtn.addEventListener('mousedown', pressWeapon);
  }
}

// Mobile detection: touch-device UA or a narrow window. Called at init (before
// the canvas is sized, so the 70% mobile zoom applies from the first frame)
// and again when gameplay starts.
function detectMobile() {
  // <= 768 matches the width test in the index.html head script. The CSS
  // mobile layout is driven by the html.mobile-view class synced here, so a
  // landscape phone (width > 768 but a mobile UA) gets the mobile look too —
  // CSS and JS can never disagree.
  isMobile = /Android|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) || window.innerWidth <= 768;
  document.documentElement.classList.toggle('mobile-view', isMobile);
}

function showTouchControls() {
  detectMobile();
  const tc = document.getElementById('touch-controls');
  if (isMobile) tc.classList.remove('hidden');
  else tc.classList.add('hidden');
}

// --- Fullscreen ---
// Mobile browsers park their address bar / toolbar over part of the page; in
// landscape that bottom strip can cover the d-pad and fire button. The 100dvh
// container keeps the game inside the visible area regardless, and these
// buttons let the player reclaim the whole screen with one tap where the
// browser allows it (iOS Safari has no element fullscreen — the buttons stay
// hidden there instead of doing nothing).
function setupFullscreen() {
  const el = document.documentElement;
  if (!(el.requestFullscreen || el.webkitRequestFullscreen)) return;
  const introBtn = document.getElementById('fullscreen-btn');
  const pauseBtn = document.getElementById('pause-fullscreen-btn');
  if (introBtn) introBtn.classList.remove('hidden');
  if (pauseBtn) pauseBtn.classList.remove('hidden');
  const toggle = () => {
    const d = document;
    if (d.fullscreenElement || d.webkitFullscreenElement) {
      (d.exitFullscreen || d.webkitExitFullscreen).call(d);
    } else {
      (el.requestFullscreen || el.webkitRequestFullscreen).call(el);
    }
  };
  if (introBtn) {
    introBtn.addEventListener('click', () => { sfxClick(); toggle(); });
    introBtn.addEventListener('mouseenter', sfxUiHover);
  }
  if (pauseBtn) pauseBtn.addEventListener('click', () => { sfxClick(); toggle(); });
  const onChange = () => {
    // The viewport just changed size: re-detect (the width may have crossed
    // the mobile threshold), resync the CSS class and touch controls. The
    // window 'resize' listener in setupCanvas re-sizes the canvas itself.
    detectMobile();
    showTouchControls();
  };
  document.addEventListener('fullscreenchange', onChange);
  document.addEventListener('webkitfullscreenchange', onChange);
}

// --- Game Loop ---
// Dodge readiness meter in the HUD: fills back up while the cooldown runs,
// red while a roll is active.
// Circular cooldown ring + one-shot ready-flash for an on-screen action button.
// pct = readiness (0 = just used / recharging, 1 = ready to fire again).
function updateActionBtn(btn, pct) {
  if (!btn) return;
  // PERF: this runs every frame. Writing a conic-gradient string makes the
  // browser re-parse and re-rasterise the ring, so cache the last angle and
  // only touch the DOM when the displayed value actually changed.
  const deg = Math.round(pct * 360);
  const ready = pct >= 1;
  if (deg === btn._lastDeg && ready === btn._wasReady) return;
  btn._lastDeg = deg;
  const ring = btn.querySelector('.cd-ring');
  if (ring) {
    ring.style.display = 'block';
    ring.style.background = ready
      ? 'conic-gradient(#4cd137 0deg, #4cd137 360deg)' // fully charged: solid green ring
      : 'conic-gradient(#4cd137 0deg, #4cd137 ' + deg + 'deg, rgba(255,255,255,0.12) ' + deg + 'deg, rgba(255,255,255,0.12) 360deg)';
  }
  btn.classList.toggle('cooling', !ready);
  btn.classList.toggle('ready', ready);
  if (ready && !btn._wasReady) {
    btn.classList.remove('ready-flash');
    void btn.offsetWidth; // force reflow so the one-shot animation can replay
    btn.classList.add('ready-flash');
  }
  btn._wasReady = ready;
}

function updateDodgeHud(state) {
  const fill = document.getElementById('dodge-meter-fill');
  if (!fill) return;
  const rolling = state.dodgeTimer > 0;
  const pct = rolling ? 0 : Math.max(0, Math.min(1, 1 - state.dodgeCooldown / DODGE_COOLDOWN));
  // PERF: same change-detection as updateActionBtn -- these style writes run
  // every frame and force style recalcs on weak devices.
  const pctStr = Math.round(pct * 100) + '%';
  const pctBg = rolling ? '#e94560' : (pct >= 1 ? '#4cd137' : '#ff9f43');
  if (fill._lastW !== pctStr) { fill._lastW = pctStr; fill.style.width = pctStr; }
  if (fill._lastBg !== pctBg) { fill._lastBg = pctBg; fill.style.background = pctBg; }
  updateActionBtn(document.getElementById('btn-dodge'), pct);
  // Ally readiness meter underneath + on-screen ally button ring
  const allyFill = document.getElementById('ally-meter-fill');
  const g = state.gyorgyi;
  if (g) {
    const apct = g.active ? 0 : Math.max(0, Math.min(1, 1 - g.cooldown / ALLY_COOLDOWN));
    if (allyFill) {
      const apctStr = Math.round(apct * 100) + '%';
      const apctBg = g.active ? '#e94560' : (apct >= 1 ? '#4cd137' : '#ff9f43');
      if (allyFill._lastW !== apctStr) { allyFill._lastW = apctStr; allyFill.style.width = apctStr; }
      if (allyFill._lastBg !== apctBg) { allyFill._lastBg = apctBg; allyFill.style.background = apctBg; }
    }
    updateActionBtn(document.getElementById('btn-ally'), apct);
  }
}

// --- Adriano's opening prank ---------------------------------------------
// Once per playthrough, right after Adriano's stage begins, a shopper sneaks
// up beside him and shoots him dead on the spot. The strike is forced through
// shields/dodge/invincibility so the joke always lands: the spinning death
// animation plays and he respawns — at the cost of one heart and one life.
// Fires ONLY at stage start, never when switching back to Adriano.
const ADRIANO_PRANK_AT_MS = 900;     // when into the stage the shot comes
const ADRIANO_PRANK_WINDOW_MS = 2400; // later than this, the stage no longer counts as "just started"
let adrianoPrankArmed = false;
let adrianoPrankDone = false;

function updateAdrianoPrank(state) {
  // Pending forced strike: lands when the prank projectile should have hit.
  // If the shot landed naturally, damagePlayer's dying guard makes it a no-op.
  if (state.prankStrikeAt > 0) {
    if (state.clock >= state.prankStrikeAt) {
      state.prankStrikeAt = 0;
      forceAdrianoStrike(state);
    }
    return;
  }
  if (!adrianoPrankArmed) return;
  if (adrianoPrankDone) { adrianoPrankArmed = false; return; }
  if (state.clock >= ADRIANO_PRANK_AT_MS) {
    adrianoPrankArmed = false;
    adrianoPrankDone = true;
    fireAdrianoPrank(state);
  } else if (state.clock > ADRIANO_PRANK_WINDOW_MS) {
    // The player switched away or the stage has moved on: skip the joke.
    adrianoPrankArmed = false;
  }
}

function fireAdrianoPrank(state) {
  const p = state.player;
  if (p.dying) return;
  const lvl = LEVELS[currentChar];
  // A shopper appears right next to Adriano, at his height, facing him
  const ex = Math.min(p.x + 170, lvl.width - ENEMY_W - 40);
  state.enemies.push({
    x: ex, y: p.y, w: ENEMY_W, h: ENEMY_H,
    type: lvl.enemyType, alive: true, dying: false, dieTimer: 0, respawnTimer: 0,
    shootTimer: 1500 + Math.random() * 2000, vx: 0, vy: 0, facing: -1,
    scared: 0, stunUntil: 0, blockAI: false, toHouse: false,
    frame: 0, seed: Math.random(), walkPhase: 0
  });
  // Point-blank shot at the player: muzzle flash + real projectile
  const sx = ex + ENEMY_W / 2, sy = p.y + ENEMY_H / 2;
  const tx = p.x + p.w / 2, ty = p.y + p.h / 2;
  const ang = Math.atan2(ty - sy, tx - sx);
  const spd = 520;
  state.enemyProjectiles.push({
    x: sx, y: sy,
    vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd,
    w: 10, h: 10
  });
  spawnBurst(sx, sy, '#ffd700', 6);
  sfxEnemyShoot();
  // One heart left: whatever lands first is the final one. The forced strike
  // scheduled below makes sure the joke lands even if Adriano moves out of
  // the shot or dodges.
  p.hearts = 1;
  const dist = Math.hypot(tx - sx, ty - sy);
  state.prankStrikeAt = state.clock + dist / spd + 20;
}

// Guaranteed landing: forced through shield/dodge/admin/invincibility, so the
// spinning death sequence always plays (one heart and one life are the price).
function forceAdrianoStrike(state) {
  const p = state.player;
  if (p.dying) return;
  p.shield = 0;
  p.invincible = false;
  p.invTimer = 0;
  state.dodgeInv = 0;
  if (p.adminUntil > state.clock) p.adminUntil = 0;
  p.hearts = 1;
  damagePlayer(state);
}

function gameLoop(time) {
  // Clamp dt to [0, 50]: rAF timestamps are monotonic in real browsers, but a
  // test harness can feed smaller/synthetic timestamps, which would otherwise
  // drive globalClock deeply negative and break every time-based spawn.
  const dt = Math.min(Math.max(time - lastTime, 0), 50);
  lastTime = time;
  globalClock += dt;
  updateMenuSnow(dt); // menu snowfall overlay (self-gating: winter + menu screens only)
  // The real date can cross a season boundary while the game runs (midnight on
  // Dec 26/27 or Jan 1): re-check every few seconds and refresh if it changed.
  seasonCheckAt -= dt;
  if (seasonCheckAt <= 0) {
    seasonCheckAt = 5000;
    const s = computeSeason(new Date());
    if (s !== SEASON) refreshSeason(s);
  }

  if (gameState === 'bonusminigame') {
    const mg = activeMiniGame;
    if (mg) {
      mg.update(dt, time);
      // finishMiniGame()/cleanupMiniGame() may dispose the engine from inside
      // update(); never render through a null engine (that throw used to kill
      // the rAF loop and freeze character switching).
      if (activeMiniGame === mg) {
        mg.render(time, false);
        drawSkinToast();
      }
    }
  } else if (gameState === 'charintro' && activeCharIntro) {
    activeCharIntro.elapsed += dt;
    if (activeCharIntro.elapsed >= activeCharIntro.duration) {
      finishCharIntro();
      render(time);
    } else {
      activeCharIntro.def.render(ctx, activeCharIntro.elapsed, activeCharIntro.duration, W, H);
      if (!isMobile) {
        ctx.save();
        ctx.fillStyle = 'rgba(255,255,255,0.75)';
        ctx.font = 'bold 13px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('Press SPACE to skip', W / 2, H - 18);
        ctx.restore();
      }
    }
  } else if (gameState === 'gameplay' && bonusPopupFor < 0) {
    const state = charGameStates[currentChar];
    state.clock += dt;
    updatePlayer(state, dt);
    updateAdrianoPrank(state); // one-shot opening joke on Adriano's stage
    updateEnemies(state, currentChar, dt, time);
    updateProjectiles(state, dt);
    updatePickup(state, dt);
    updatePowerups(state, dt);
    updateTokens(state, dt);
    updateRelics(state, dt);
    updateCarAttack(state, dt);
    updateBoss(state, currentChar, dt, time);
    updateCamera(state);
    updateDodgeHud(state);
    spawnAmbient(state);
    updateWorldFireworks(state.camera);
    updateParticles(dt);
    render(time);
    drawSkinToast();
  } else if (gameState === 'gameplay') {
    render(time); // bonus selector open: scene frozen behind the popup
    drawSkinToast();
  } else if (gameState === 'paused') {
    if (activeMiniGame) activeMiniGame.render(time, true); // frozen mini-game behind the overlay
    else { render(time); drawSkinToast(); }
  } else if (gameState === 'gameover') {
    gameOverCountdown -= dt;
    updateGameOverCountdown();
    if (gameOverCountdown <= 0) restartGame();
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
  // Enraged aura: pulsing red glow behind the boss while phase 2 runs
  if (boss.phase2 && !boss.dying) {
    const pulse = 0.5 + 0.5 * Math.sin(time * 0.008);
    const gcx = boss.x - cam.x + boss.w / 2, gcy = boss.y - cam.y + boss.h / 2;
    ctx.save();
    ctx.globalAlpha = 0.22 + 0.18 * pulse;
    const gg = ctx.createRadialGradient(gcx, gcy, 10, gcx, gcy, boss.w);
    gg.addColorStop(0, '#e94560');
    gg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gg;
    ctx.beginPath();
    ctx.arc(gcx, gcy, boss.w, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  // Charge wind-up tell: tightening red glow + trembling "!" overhead
  if (boss.chargeState === 'wind' && !boss.dying) {
    const wsx = boss.x - cam.x, wsy = boss.y - cam.y;
    const wcx = wsx + boss.w / 2, wcy = wsy + boss.h / 2;
    ctx.save();
    ctx.globalAlpha = 0.3 + 0.25 * Math.sin(time * 0.02);
    const wg = ctx.createRadialGradient(wcx, wcy, 8, wcx, wcy, boss.w + 24);
    wg.addColorStop(0, '#e94560');
    wg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = wg;
    ctx.beginPath();
    ctx.arc(wcx, wcy, boss.w + 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#e94560';
    ctx.font = 'bold 24px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('!', wcx + Math.sin(time * 0.06) * 3, wsy - 26);
    ctx.restore();
  }
  // Lunge speed trail: fading ghosts opposite the charge direction
  if (boss.chargeState === 'lunge' && !boss.dying) {
    const lsx = boss.x - cam.x, lsy = boss.y - cam.y;
    ctx.save();
    ctx.strokeStyle = '#e94560';
    ctx.lineWidth = 2;
    for (let i = 1; i <= 3; i++) {
      ctx.globalAlpha = 0.28 - i * 0.07;
      rr(lsx - boss.chargeDx * i * 16, lsy - boss.chargeDy * i * 16, boss.w, boss.h, 12);
      ctx.stroke();
    }
    ctx.restore();
  }
  const bsx = boss.x - cam.x;
  const bsy = boss.y - cam.y;
  if (bsx + boss.w > -60 && bsx < W + 60) {
    const skin = getCharacterSkin();
    ctx.save();
    if (boss.chargeState === 'wind' && !boss.dying) ctx.translate(Math.sin(time * 0.06) * 3, 0);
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
    // Menacing glow so the boss reads as special.
    // PERF: shadowBlur re-runs a blur pass for EVERY shape of the boss sprite
    // each frame -- the single most expensive draw in the boss scene. On
    // mobile it is skipped (aura, energy bar and label still mark the boss).
    if (!isMobile && !boss.dying) {
      ctx.shadowColor = '#e94560';
      ctx.shadowBlur = 18;
    }
    // Bosses always face the player (Pali's ant used to flip to the right).
    const bp = state.player;
    const bossFacing = (bp && (bp.x + bp.w / 2) < (boss.x + boss.w / 2)) ? -1 : 1;
    skin.drawEnemy(ctx, {
      x: bsx, y: bsy, w: boss.w, h: boss.h,
      type: boss.type, seed: boss.seed || 0, isBoss: true,
      walkPhase: boss.walkPhase || 0, facing: bossFacing, time: time
    });
    ctx.shadowBlur = 0;
    if (WINTER_MODE && enemyWearsGear(boss.type, boss.seed)) {
      drawWinterGear(bsx, bsy, boss.w, boss.h, {
        female: boss.type === 'bikini',
        walkPhase: boss.walkPhase || 0,
        moving: true,
        seed: boss.seed || 0
      });
    }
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

  // Grounding shadow under the car
  softShadow(ctx, gx + 48, gy + 2, 62 * CHAR_SCALE, 0.3);

  ctx.save();
  // 1.5x scale (times CHAR_SCALE) anchored at the wheel line so the car stays grounded
  ctx.translate(gx + 48, gy - 8);
  ctx.scale(1.5 * CHAR_SCALE, 1.5 * CHAR_SCALE);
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

  // Pulsing label (gold while the boost power-up window is running)
  const boosted = g.boostUntil > state.clock;
  const la = 0.6 + 0.4 * Math.sin(Date.now() * 0.006);
  ctx.globalAlpha = Math.max(0.4, la);
  ctx.fillStyle = boosted ? '#f1c40f' : '#fff';
  ctx.font = 'bold 12px Arial';
  ctx.textAlign = 'center';
  ctx.fillText(allyName() + (boosted ? ' BOOST!' : '!'), gx + 48, bodyY - 22);
  ctx.globalAlpha = 1;
  ctx.restore();
}

// Rare hidden 1-UP collectible: pulses in place, collected by touching it.
function updatePickup(state, dt) {
  const pu = state.pickup1up;
  if (!pu || pu.collected) return;
  pu.phase += dt * 0.004;
  const p = state.player;
  if (!p.dying && aabbCheck(pu, { x: p.x + 4, y: p.y + 4, w: p.w - 8, h: p.h - 8 })) {
    pu.collected = true;
    lives++;
    updateLivesDisplay();
    spawnFloatText(pu.x + pu.w / 2, pu.y - 12, '1UP! EXTRA LIFE', 1500, '#ffd700');
    spawnBurst(pu.x + pu.w / 2, pu.y + pu.h / 2, '#ffd700', 16);
    if (!playSfx('pickup_life')) playTone(880, 0.10, 'sine', 0.35);
  }
}

// Themed 1-UP: golden csiga for Adriano, Jägermeister bottle for Pali,
// golden medallion for everyone else. Pulsing glow makes it findable.
function drawPickup(cam, time) {
  const state = charGameStates[currentChar];
  const pu = state.pickup1up;
  if (!pu || pu.collected) return;
  const sx = pu.x - cam.x, sy = pu.y - cam.y;
  if (sx + pu.w < -60 || sx > W + 60) return;
  const pulse = 1 + 0.12 * Math.sin(pu.phase);
  ctx.save();
  ctx.translate(sx + pu.w / 2, sy + pu.h / 2);
  ctx.scale(pulse, pulse);
  ctx.scale(PICKUP_SCALE, PICKUP_SCALE);
  const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 26);
  glow.addColorStop(0, 'rgba(255,215,0,0.5)');
  glow.addColorStop(1, 'rgba(255,215,0,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, 26, 0, Math.PI * 2);
  ctx.fill();
  if (currentChar === 0) {
    // Golden csiga: spiral shell plus a little body
    ctx.strokeStyle = '#ffd700';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let a = 0; a < Math.PI * 4.5; a += 0.25) {
      const r = 1.5 + a * 0.85;
      const px = Math.cos(a) * r, py = Math.sin(a) * r * 0.8;
      if (a === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.fillStyle = '#e8b923';
    ctx.beginPath();
    ctx.ellipse(-9, 8, 7, 4, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (currentChar === 1) {
    // Jägermeister bottle: dark green glass with a gold label
    ctx.fillStyle = '#1e5f2e';
    ctx.fillRect(-6, -12, 12, 22);
    ctx.fillRect(-3, -17, 6, 6);
    ctx.fillStyle = '#ffd700';
    ctx.fillRect(-6, -4, 12, 8);
    ctx.fillStyle = '#1e5f2e';
    ctx.font = 'bold 6px Arial';
    ctx.textAlign = 'center';
    ctx.fillText('J', 0, 2);
  } else {
    // Golden 1UP medallion
    ctx.fillStyle = '#ffd700';
    ctx.beginPath();
    ctx.arc(0, 0, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#b8860b';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#7a5c00';
    ctx.font = 'bold 8px Arial';
    ctx.textAlign = 'center';
    ctx.fillText('1UP', 0, 3);
  }
  ctx.restore();
}

// Power-up collection: touching a power-up activates it immediately.
function updatePowerups(state, dt) {
  if (!state.powerups) return;
  const p = state.player;
  for (const pu of state.powerups) {
    if (pu.collected) continue;
    pu.phase += dt * 0.005;
    if (!p.dying && aabbCheck(pu, { x: p.x + 4, y: p.y + 4, w: p.w - 8, h: p.h - 8 })) {
      pu.collected = true;
      applyPowerup(state, pu);
    }
  }
}

function updateTokens(state, dt) {
  if (!state.tokens) return;
  const p = state.player;
  for (const tk of state.tokens) {
    if (tk.collected) continue;
    tk.phase += dt * 0.004;
    if (!p.dying && aabbCheck(tk, { x: p.x + 4, y: p.y + 4, w: p.w - 8, h: p.h - 8 })) {
      tk.collected = true;
      state.tokensCollected++;
      scores[currentChar] += 25;
      updateScoreDisplay();
      spawnBurst(tk.x + tk.w / 2, tk.y + tk.h / 2, '#ffd700', 8);
      spawnFloatText(tk.x + tk.w / 2, tk.y - 12, '+25', 800, '#ffd700');
      sfxCoin();
    }
  }
}

function updateRelics(state, dt) {
  if (!state.relics) return;
  const p = state.player;
  for (const rc of state.relics) {
    if (rc.collected) continue;
    rc.phase += dt * 0.004;
    if (!p.dying && aabbCheck(rc, { x: p.x + 4, y: p.y + 4, w: p.w - 8, h: p.h - 8 })) {
      rc.collected = true;
      state.relicsFound++;
      scores[currentChar] += 50;
      updateScoreDisplay();
      spawnBurst(rc.x + rc.w / 2, rc.y + rc.h / 2, '#ffd700', 10);
      spawnFloatText(rc.x + rc.w / 2, rc.y - 12, '+50', 800, '#ffd700');
      sfxPickup();
      updateRelicDisplay();
      if (state.relicsFound >= 5 && !relicUnlocked[currentChar]) {
        relicUnlocked[currentChar] = true;
        scores[currentChar] += 300;
        updateScoreDisplay();
        if (!playSfx('pickup_life')) playTone(880, 0.10, 'sine', 0.35);
        spawnFloatText(p.x + p.w / 2, p.y - 40, 'RELIC SET COMPLETE! GOLDEN PORTRAIT UNLOCKED! +300', 2400, '#ffd700');
        spawnBurst(p.x + p.w / 2, p.y + p.h / 2, '#ffd700', 24);
        updateCharacterBar();
      }
    }
  }
}

function applyPowerup(state, pu) {
  const p = state.player;
  spawnFloatText(p.x + p.w / 2, p.y - 18, pu.desc, 1300, '#ffd700');
  spawnBurst(pu.x + pu.w / 2, pu.y + pu.h / 2, pu.color, 14);
  sfxPowerup(pu.type);
  switch (pu.type) {
    case 'allyboost': {
      const g = state.gyorgyi;
      if (g) g.boostUntil = state.clock + ALLY_BOOST_MS;
      break;
    }
    case 'allycharge': {
      const g = state.gyorgyi;
      if (g && g.cooldown > 0) g.cooldown = Math.max(0, g.cooldown - ALLY_CHARGE_BOOST_MS);
      break;
    }
    case 'espresso':
      p.speedUntil = state.clock + 6000;
      break;
    case 'shell':
      p.shield = Math.min(2, p.shield + 1);
      updateHeartsDisplay();
      break;
    case 'garlic':
      garlicBlast(state);
      break;
    case 'spread':
      p.spreadUntil = state.clock + 8000;
      break;
    case 'rapid':
      p.rapidUntil = state.clock + 8000;
      break;
    case 'bait':
      state.baitUntil = state.clock + 5000;
      break;
    case 'glasses':
      state.freezeUntil = state.clock + 4000;
      break;
    case 'shake':
      p.powerShotUntil = state.clock + 8000;
      break;
    case 'hardhat':
      p.shield = Math.min(2, p.shield + 1);
      updateHeartsDisplay();
      break;
    case 'multitool':
      p.rapidUntil = state.clock + 8000;
      break;
    case 'mercedes':
      triggerCarAttack(state);
      break;
    case 'goldbar':
      p.pierceUntil = state.clock + 8000;
      break;
    case 'toblerone':
      p.shield = Math.min(2, p.shield + 1);
      updateHeartsDisplay();
      break;
    case 'fondue':
      if (p.hearts < p.maxHearts) p.hearts = Math.min(p.maxHearts, p.hearts + 1);
      else p.shield = Math.min(2, p.shield + 1);
      updateHeartsDisplay();
      break;
    case 'firewall':
      p.shield = Math.max(p.shield, 3);
      updateHeartsDisplay();
      break;
    case 'admin':
      p.adminUntil = state.clock + 5000;
      break;
    case 'ddos':
      ddoSAttack(state);
      break;
    case 'double':
      p.doubleUntil = state.clock + 8000;
      break;
    default:
      break; // other characters' effects arrive with their own ideas
  }
}

// Garlic bomb: a pungent wave instantly repels every nearby enemy (score counts).
function garlicBlast(state) {
  const p = state.player;
  const cx = p.x + p.w / 2, cy = p.y + p.h / 2;
  const R = 320;
  let killed = 0;
  for (const e of state.enemies) {
    if (!e.alive || e.dying) continue;
    const dx = e.x + e.w / 2 - cx, dy = e.y + e.h / 2 - cy;
    if (dx * dx + dy * dy <= R * R) {
      e.dying = true;
      e.dieTimer = 0;
      killed++;
      registerKill(state, 1);
      spawnBurst(e.x + e.w / 2, e.y + e.h / 2, '#f0f0e0', 10);
    }
  }
  if (killed) updateScoreDisplay();
  spawnBurst(cx, cy, '#f0f0e0', 26);
  spawnFloatText(cx, cy - 46, 'GARLIC BLAST! x' + killed, 1300, '#ffffff');
}

// --- Gyurka: Mercedes key. A silver Mercedes roars across the screen and
// crushes every worker in its lane. It is purely a player-side weapon: it
// never hurts Gyurka, and it is removed once it leaves the viewport.
function triggerCarAttack(state) {
  const p = state.player;
  const cam = state.camera;
  const ca = state.carAttack;
  ca.active = true;
  ca.w = 130; ca.h = 54;
  ca.x = cam.x - ca.w - 40;   // just off the left edge of the viewport
  ca.y = p.y;                 // sweep in the player's current lane
  ca.vx = 0.6;                // px per ms — a fast, satisfying sweep
  ca.wheel = 0;
  spawnFloatText(p.x + p.w / 2, p.y - 30, 'MERCEDES KEY! VROOM!', 1500, '#d8d8d8');
}

function updateCarAttack(state, dt) {
  const ca = state.carAttack;
  if (!ca || !ca.active) return;
  ca.x += ca.vx * dt;
  ca.wheel += ca.vx * dt * 0.08;
  if (Math.random() < 0.5) spawnDust(ca.x + 6, ca.y + ca.h);
  // Crush every enemy in the car's lane (slightly generous vertically).
  const crushRect = { x: ca.x, y: ca.y - 8, w: ca.w, h: ca.h + 16 };
  let crushed = 0;
  for (const e of state.enemies) {
    if (!e.alive || e.dying) continue;
    if (aabbCheck(crushRect, { x: e.x, y: e.y, w: e.w, h: e.h })) {
      e.dying = true;
      e.dieTimer = 0;
      registerKill(state, 1);
      crushed++;
      spawnBurst(e.x + e.w / 2, e.y + e.h / 2, '#c0c0c0', 12);
    }
  }
  if (crushed) {
    updateScoreDisplay();
    spawnFloatText(ca.x + ca.w / 2, ca.y - 16, 'CRUSHED x' + crushed, 900, '#ffffff');
  }
  // Remove once it has left the viewport (either side).
  if (ca.x > state.camera.x + W + 80 || ca.x + ca.w < state.camera.x - 100) {
    ca.active = false;
  }
}

function drawCarAttack(cam) {
  const state = charGameStates[currentChar];
  const ca = state.carAttack;
  if (!ca || !ca.active) return;
  const cx = ca.x - cam.x;
  const cy = ca.y - cam.y;
  const w = ca.w, h = ca.h;
  const bounce = Math.sin(Date.now() * 0.03) * 1.2;
  const bodyY = cy + bounce;

  softShadow(ctx, cx + w / 2, cy + h + 2, w * 0.5, 0.3);

  ctx.save();
  // Headlight beam (driving to the right)
  ctx.fillStyle = 'rgba(255, 235, 130, 0.25)';
  ctx.beginPath();
  ctx.moveTo(cx + w, bodyY + h * 0.55);
  ctx.lineTo(cx + w + 130, bodyY + h * 0.25);
  ctx.lineTo(cx + w + 130, bodyY + h * 0.85);
  ctx.closePath();
  ctx.fill();

  // Silver body + cabin
  ctx.fillStyle = '#d8d8d8';
  rr(cx, bodyY + h * 0.35, w, h * 0.5, 8);
  ctx.fill();
  ctx.fillStyle = '#a8a8a8';
  rr(cx + w * 0.22, bodyY, w * 0.5, h * 0.42, 7);
  ctx.fill();
  ctx.fillStyle = '#2d3436';
  rr(cx + w * 0.28, bodyY + h * 0.08, w * 0.36, h * 0.24, 4);
  ctx.fill();

  // Three-pointed star on the hood (Mercedes emblem)
  const starX = cx + w * 0.82, starY = bodyY + h * 0.52;
  ctx.strokeStyle = '#555';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(starX, starY, 7, 0, Math.PI * 2); ctx.stroke();
  for (let s = 0; s < 3; s++) {
    const a = -Math.PI / 2 + s * (2 * Math.PI / 3);
    ctx.beginPath();
    ctx.moveTo(starX, starY);
    ctx.lineTo(starX + Math.cos(a) * 7, starY + Math.sin(a) * 7);
    ctx.stroke();
  }

  // Wheels with spinning spokes
  for (const wx of [cx + w * 0.22, cx + w * 0.78]) {
    ctx.fillStyle = '#2d3436';
    ctx.beginPath(); ctx.arc(wx, cy + h - 4, 10, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#b2bec3';
    ctx.lineWidth = 1.5;
    for (let s = 0; s < 3; s++) {
      const a = ca.wheel + s * Math.PI / 3;
      ctx.beginPath();
      ctx.moveTo(wx, cy + h - 4);
      ctx.lineTo(wx + Math.cos(a) * 8, cy + h - 4 + Math.sin(a) * 8);
      ctx.stroke();
    }
  }
  ctx.restore();
}

// DDoS: a screen-wide flood of packets wipes every enemy currently on screen.
function ddoSAttack(state) {
  const cam = state.camera;
  let wiped = 0;
  for (const e of state.enemies) {
    if (!e.alive || e.dying) continue;
    if (e.x + e.w < cam.x - 40 || e.x > cam.x + W + 40) continue; // off-screen survive
    e.dying = true;
    e.dieTimer = 0;
    registerKill(state, 1);
    wiped++;
    spawnBurst(e.x + e.w / 2, e.y + e.h / 2, '#3498db', 12);
  }
  spawnBurst(cam.x + W / 2, cam.y + H / 2, '#3498db', 30);
  if (wiped) {
    updateScoreDisplay();
    spawnFloatText(cam.x + W / 2, cam.y + H / 2 - 40, 'DDOS! ' + wiped + ' wiped!', 1500, '#3498db');
  } else {
    spawnFloatText(cam.x + W / 2, cam.y + H / 2 - 40, 'DDOS! No targets...', 1200, '#3498db');
  }
}

// Admin rights: a pulsing golden aura + crown marks the untouchable player.
function drawAdminAura(cam) {
  const state = charGameStates[currentChar];
  const p = state.player;
  if (p.adminUntil <= state.clock || p.dying) return;
  const sx = p.x + p.w / 2 - cam.x;
  const sy = p.y + p.h / 2 - cam.y;
  const pulse = 1 + 0.08 * Math.sin(Date.now() * 0.01);
  ctx.save();
  ctx.globalAlpha = 0.30 + 0.15 * Math.sin(Date.now() * 0.012);
  ctx.strokeStyle = '#ffd700';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(sx, sy + p.h * 0.08, p.w * 0.95 * pulse, p.h * 0.72 * pulse, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 0.95;
  ctx.font = '16px Arial';
  ctx.textAlign = 'center';
  ctx.fillText('\u{1F451}', sx, p.y - cam.y - 8);
  ctx.restore();
}

// Draw one pulsing power-up medallion (emoji icon on a dark disc with colored glow).
function drawPowerup(cam, pu) {
  const sx = pu.x - cam.x, sy = pu.y - cam.y;
  if (sx + pu.w < -60 || sx > W + 60) return;
  const pulse = 1 + 0.14 * Math.sin(pu.phase);
  const cx = sx + pu.w / 2;
  const cy = sy + pu.h / 2 + Math.sin(pu.phase) * 3; // gentle hover
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(pulse, pulse);
  ctx.scale(PICKUP_SCALE, PICKUP_SCALE);
  const glow = ctx.createRadialGradient(0, 0, 3, 0, 0, 24);
  glow.addColorStop(0, pu.color);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalAlpha = 0.55;
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, 24, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = 'rgba(20,20,35,0.75)';
  ctx.beginPath();
  ctx.arc(0, 0, 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = pu.color;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.font = '16px serif';
  ctx.textAlign = 'center';
  ctx.fillText(pu.icon, 0, 6);
  ctx.restore();
}

function drawToken(cam, tk) {
  const sx = tk.x - cam.x, sy = tk.y - cam.y;
  if (sx + tk.w < -40 || sx > W + 40) return;
  const pulse = 1 + 0.12 * Math.sin(tk.phase);
  const cx = sx + tk.w / 2;
  const cy = sy + tk.h / 2 + Math.sin(tk.phase * 1.3) * 2.5; // gentle hover
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(pulse, pulse);
  ctx.scale(PICKUP_SCALE, PICKUP_SCALE);
  const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 16);
  glow.addColorStop(0, tk.color);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalAlpha = 0.5;
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.font = '15px serif';
  ctx.textAlign = 'center';
  ctx.fillText(tk.icon, 0, 5);
  ctx.restore();
}

function drawRelic(cam, rc) {
  const sx = rc.x - cam.x, sy = rc.y - cam.y;
  if (sx + rc.w < -40 || sx > W + 40) return;
  const pulse = 1 + 0.1 * Math.sin(rc.phase);
  const shimmer = 0.6 + 0.25 * Math.sin(rc.phase * 2.1);
  const cx = sx + rc.w / 2;
  const cy = sy + rc.h / 2 + Math.sin(rc.phase * 1.2) * 2;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(pulse, pulse);
  ctx.scale(PICKUP_SCALE, PICKUP_SCALE);
  const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 18);
  glow.addColorStop(0, '#ffd700');
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalAlpha = 0.25 + 0.45 * shimmer;
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, 18, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 0.92;
  ctx.font = '17px serif';
  ctx.textAlign = 'center';
  ctx.fillText('\u{1F3FA}', 0, 6);
  ctx.restore();
}

// Pre-rendered vignette overlay, rebuilt whenever the canvas size changes.
// Blitting a cached bitmap is far cheaper than evaluating a full-screen
// radial gradient every frame (a real cost on mobile devices).
let vignetteCanvas = null;
let vignetteKey = '';
function getVignette() {
  const key = W + 'x' + H;
  if (vignetteCanvas && vignetteKey === key) return vignetteCanvas;
  vignetteKey = key;
  vignetteCanvas = document.createElement('canvas');
  vignetteCanvas.width = W;
  vignetteCanvas.height = H;
  const g = vignetteCanvas.getContext('2d');
  const grad = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.38, W / 2, H / 2, Math.max(W, H) * 0.75);
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(1, 'rgba(0,0,0,0.22)');
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);
  return vignetteCanvas;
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
  if (screenShakeOn && boss && boss.spawned && boss.active && boss.entering && !boss.dying) {
    const step = Math.abs(Math.sin(boss.walkPhase));
    const amp = 1.5 + 4 * Math.pow(step, 8);
    shakeX = (Math.random() - 0.5) * 2 * amp;
    shakeY = (Math.random() - 0.5) * 1.3 * amp;
  }
  if (screenShakeOn && state.carAttack && state.carAttack.active) {
    shakeX += (Math.random() - 0.5) * 3;
    shakeY += (Math.random() - 0.5) * 2;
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
  if (state.pickup1up && !state.pickup1up.collected) {
    drawItems.push({ base: state.pickup1up.y + state.pickup1up.h, draw: () => drawPickup(cam, time) });
  }
  if (state.powerups) {
    for (const pu of state.powerups) {
      if (pu.collected) continue;
      drawItems.push({ base: pu.y + pu.h, draw: () => drawPowerup(cam, pu) });
    }
  }
  if (state.tokens) {
    for (const tk of state.tokens) {
      if (tk.collected) continue;
      drawItems.push({ base: tk.y + tk.h, draw: () => drawToken(cam, tk) });
    }
  }
  if (state.relics) {
    for (const rc of state.relics) {
      if (rc.collected) continue;
      drawItems.push({ base: rc.y + rc.h, draw: () => drawRelic(cam, rc) });
    }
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
      if (e.alive && !e.dying && (e.scared > 0 || state.freezeUntil > state.clock || (e.stunUntil > 0 && e.stunUntil > state.clock))) {
        ctx.fillStyle = e.scared > 0 ? '#fff' : '#ffd700';
        ctx.font = 'bold 14px Arial';
        ctx.textAlign = 'center';
        ctx.fillText(e.scared > 0 ? '!' : '★', e.x + e.w / 2 - cam.x, e.y - cam.y - 6);
      }
    } });
  }
  if (boss && boss.spawned && (boss.active || boss.dying) && !boss.defeated) {
    drawItems.push({ base: boss.y + boss.h, draw: () => drawBossBody(cam, time) });
  }
  if (state.gyorgyi.active) {
    drawItems.push({ base: groundY(), draw: () => drawGyorgyiCar(cam) });
  }
  if (state.carAttack && state.carAttack.active) {
    drawItems.push({ base: state.carAttack.y + state.carAttack.h, draw: () => drawCarAttack(cam) });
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

  drawAdminAura(cam);
  drawParticles(cam);
  ctx.restore(); // end the scene pass (and any boss stomp shake)

  // Soft vignette: gently darkens the screen edges to focus the eye on the action.
  // PERF: the gradient is pre-rendered once per canvas size and blitted each
  // frame -- evaluating a full-screen radial gradient per frame is expensive
  // on mobile GPUs.
  const vig = getVignette();
  if (vig) ctx.drawImage(vig, 0, 0);

  // Bullet-time wash: a cool tint signals the slow-motion during boss fights.
  if (bossSlowFactor(state) < 1) {
    ctx.fillStyle = 'rgba(90, 150, 255, 0.08)';
    ctx.fillRect(0, 0, W, H);
  }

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
      const cyc = Math.floor(Date.now() / 900);
      if (cyc !== goBeepCycle) { goBeepCycle = cyc; sfxBeep(); }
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
  playEndMusic(); // the pub scene has its own celebratory track
  resetControlState(); // clear run/dodge state; restore the OS cursor for the pub scene
  document.getElementById('game-hud').classList.add('hidden');
  document.getElementById('touch-controls').classList.add('hidden');
  document.getElementById('action-buttons').classList.add('hidden');
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById('endgame-screen').classList.add('active');
  const rb = document.getElementById('restart-btn');
  if (rb) rb.classList.add('hidden');
  endFw.rockets = []; endFw.bursts = []; endFw.nextAt = 0;
  endState = { start: Date.now(), phase: 'exterior', exteriorDur: 5 * 900 + 3200 + 1400 };
}

// New Year end-scene fireworks: shared by the exterior and the outdoor party
// phases (screen coordinates, no camera). Rockets launch from street level.
const endFw = { rockets: [], bursts: [], nextAt: 0 };
function updateEndFireworks(now) {
  if (!NY_MODE) return;
  if (endFw.nextAt <= 0) endFw.nextAt = now + 600 + Math.random() * 1200;
  if (now >= endFw.nextAt && endFw.rockets.length < 2) {
    endFw.nextAt = now + 1100 + Math.random() * 1700;
    const streetY = H * 0.78;
    fwSpawnRocket(endFw.rockets, now, 30 + Math.random() * (W - 60), streetY - 4,
      H * (0.06 + Math.random() * 0.22), (Math.random() - 0.5) * 40);
  }
  fwStep(endFw.rockets, endFw.bursts, now);
}

function renderEndgame(time) {
  if (!endState) return;
  const elapsed = Date.now() - endState.start;
  if (endState.phase === 'exterior' && elapsed > endState.exteriorDur) {
    endState.phase = 'interior';
    const rb = document.getElementById('restart-btn');
    if (rb) rb.classList.remove('hidden');
  }
  // New Year: after a short toast inside the pub, the party moves outside
  // under the fireworks (the big BÚÉK! scene).
  if (endState.phase === 'interior' && NY_MODE && elapsed > endState.exteriorDur + 5000) {
    endState.phase = 'outside';
    endState.outsideStart = elapsed;
  }
  if (NY_MODE) updateEndFireworks(globalClock);
  if (endState.phase === 'exterior') renderPubExterior(time, elapsed);
  else if (endState.phase === 'interior') renderPubInterior(time, elapsed - endState.exteriorDur);
  else renderPubOutsideParty(time, elapsed - endState.outsideStart);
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
  // New Year: fireworks over the pub street
  if (NY_MODE) fwDraw(ctx, endFw.rockets, endFw.bursts, globalClock, 0, 0);

  // Winter: gentle snowfall over the pub street (deterministic flakes driven
  // by the global clock, so the end scene stays stable under headless stepping)
  if (WINTER_MODE) {
    ctx.fillStyle = '#fff';
    for (let i = 0; i < 36; i++) {
      const fx = (i * 173.3 + Math.sin(globalClock * 0.0004 + i * 1.7) * 34 + W) % W;
      const fy = (i * 97.7 + globalClock * (0.02 + (i % 5) * 0.006)) % streetY;
      ctx.globalAlpha = 0.4 + 0.5 * ((i % 4) / 3);
      ctx.fillRect(fx, fy, 2.5, 2.5);
    }
    ctx.globalAlpha = 1;
  }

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
  if (WINTER_MODE) {
    // Snow settled along the pub roof
    ctx.strokeStyle = '#f4f8fb';
    ctx.lineWidth = 7;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(bx - 10, bTop - 2);
    ctx.lineTo(px, bTop - 33);
    ctx.lineTo(bx + bw + 10, bTop - 2);
    ctx.stroke();
  }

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
    drawCharBody(x, streetY - chH, chW, chH, c, { walkPhase: t * 0.012, moving: prog < 1, facing: 1, time: time, coat: true });
    ctx.restore();
  });

  // Caption
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = '16px Arial';
  ctx.textAlign = 'center';
  ctx.fillText('All six friends head to the Trabant pub…', W / 2, H * 0.10);
}

// --- Trabant pub Christmas surprise (end scene, interior phase) -------------
// Timeline (ms after the interior phase starts):
//   3000  a gift under the tree starts rumbling; everyone turns to look
//   5500  the box rocks its way across the floor toward the table
//   8300  it stops next to the table
//   8800  the lid pops off and a woman in a Santa costume jumps out
//   +3000 her "Merry Christmas!" bubble fades; she stays by the table
const XMAS_T = { RUMBLE: 3000, MOVE: 5500, ARRIVE: 8300, POP: 8800, SPEECH: 3000 };

function drawChristmasTree(g, cx, baseY, th, time) {
  const tw = th * 0.62;
  g.fillStyle = '#5c2d0e';
  g.fillRect(cx - th * 0.05, baseY - th * 0.12, th * 0.10, th * 0.12);
  const grad = g.createLinearGradient(cx - tw / 2, baseY - th, cx + tw / 2, baseY);
  grad.addColorStop(0, '#2e8b57');
  grad.addColorStop(1, '#14532d');
  g.fillStyle = grad;
  for (let i = 0; i < 3; i++) {
    const topY = baseY - th + i * th * 0.26;
    const halfW = tw * (0.32 + i * 0.20);
    const botY = topY + th * 0.42;
    g.beginPath();
    g.moveTo(cx, topY);
    g.lineTo(cx - halfW, botY);
    g.lineTo(cx + halfW, botY);
    g.closePath();
    g.fill();
  }
  const starY = baseY - th - 4;
  const starA = 0.7 + 0.3 * Math.sin(time * 0.004);
  g.save();
  g.globalAlpha = starA;
  g.fillStyle = '#ffd700';
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 9 : 4;
    const a = -Math.PI / 2 + i * Math.PI / 5;
    const px = cx + Math.cos(a) * r, py = starY + Math.sin(a) * r;
    if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
  }
  g.closePath();
  g.fill();
  g.restore();
  const ornCols = ['#e94560', '#ffd700', '#6cb4ee', '#ffffff'];
  for (let i = 0; i < 14; i++) {
    const ly = baseY - th * 0.18 - (i / 14) * th * 0.68;
    const spread = tw * 0.42 * ((baseY - ly) / th) + 4;
    const lx = cx + Math.sin(i * 2.7) * spread;
    g.globalAlpha = 0.55 + 0.45 * Math.sin(time * 0.003 + i * 1.9);
    g.fillStyle = ornCols[i % ornCols.length];
    g.beginPath();
    g.arc(lx, ly, 3, 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;
}

function drawGiftBox(g, x, y, w, h, col, ribbon) {
  g.fillStyle = col;
  rr(x, y, w, h, 3);
  g.fillStyle = ribbon;
  g.fillRect(x + w / 2 - 2.5, y, 5, h);
  g.fillRect(x, y + h / 2 - 2.5, w, 5);
  g.beginPath();
  g.arc(x + w / 2 - 5, y - 3, 4, 0, Math.PI * 2);
  g.arc(x + w / 2 + 5, y - 3, 4, 0, Math.PI * 2);
  g.fill();
}

function drawSantaHat(g, cx, headY, headR) {
  g.fillStyle = '#ffffff';
  rr(cx - headR * 1.15, headY - headR * 1.05, headR * 2.3, headR * 0.5, headR * 0.25);
  g.fillStyle = '#d63031';
  g.beginPath();
  g.moveTo(cx - headR * 0.95, headY - headR * 0.95);
  g.quadraticCurveTo(cx - headR * 0.2, headY - headR * 2.5, cx + headR * 1.1, headY - headR * 2.0);
  g.lineTo(cx + headR * 0.95, headY - headR * 0.95);
  g.closePath();
  g.fill();
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.arc(cx + headR * 1.15, headY - headR * 2.0, headR * 0.38, 0, Math.PI * 2);
  g.fill();
}

function drawEndBubble(g, cx, aboveY, text, alpha) {
  g.save();
  g.globalAlpha = Math.max(0, Math.min(1, alpha));
  g.font = 'bold 15px Arial';
  const tw = g.measureText(text).width;
  const pw = tw + 26, ph = 30;
  let bx = cx - pw / 2;
  bx = Math.max(6, Math.min(W - pw - 6, bx));
  const by = aboveY - ph;
  g.fillStyle = '#ffffff';
  rr(bx, by, pw, ph, 10);
  g.beginPath();
  g.moveTo(cx - 7, by + ph - 1);
  g.lineTo(cx + 7, by + ph - 1);
  g.lineTo(cx, by + ph + 9);
  g.closePath();
  g.fill();
  g.fillStyle = '#1d1d24';
  g.textAlign = 'center';
  g.fillText(text, bx + pw / 2, by + ph - 9);
  g.restore();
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

  // --- Christmas event timeline: the rumbling gift box -----------------------
  // Christmas season only: in the winter and New Year seasons the tree, the
  // gifts and the Santa-costume surprise are skipped entirely.
  const showXmas = XMAS_MODE;
  const xmas = endState.xmas || (endState.xmas = { rumbleSfx: false, arriveSfx: false, popSfx: false });
  const treeX = W * 0.60;
  const treeBaseY = H * 0.755;
  const boxW = 46, boxH = 38;
  const boxHomeX = treeX - boxW / 2 - 16;
  const boxHomeY = treeBaseY - boxH;
  // Stops on the floor in front of the table, near the seated characters
  const boxFinalX = Math.max(10, W * 0.40 - boxW / 2);
  const boxFinalY = H * 0.865 - boxH;
  const lookOn = showXmas && elapsedIn >= XMAS_T.RUMBLE && elapsedIn < XMAS_T.POP + 2200;

  let boxX = boxHomeX, boxY = boxHomeY, boxRot = 0;
  const opened = showXmas && elapsedIn >= XMAS_T.POP;
  if (showXmas && elapsedIn >= XMAS_T.RUMBLE && elapsedIn < XMAS_T.MOVE) {
    const k = (elapsedIn - XMAS_T.RUMBLE) / (XMAS_T.MOVE - XMAS_T.RUMBLE);
    boxX += Math.sin(time * 0.045) * 3.5 * k;
    boxRot = Math.sin(time * 0.05) * 0.07 * k;
    if (!xmas.rumbleSfx) { xmas.rumbleSfx = true; playSfx('boss_rumble', 0.45); }
  } else if (showXmas && elapsedIn >= XMAS_T.MOVE && elapsedIn < XMAS_T.ARRIVE) {
    const k = (elapsedIn - XMAS_T.MOVE) / (XMAS_T.ARRIVE - XMAS_T.MOVE);
    const e = k * k * (3 - 2 * k); // smoothstep
    boxX = boxHomeX + (boxFinalX - boxHomeX) * e;
    boxY = boxHomeY + (boxFinalY - boxHomeY) * e - Math.abs(Math.sin(time * 0.018)) * 4;
    boxRot = Math.sin(time * 0.03) * 0.13;
    if (!xmas.arriveSfx) { xmas.arriveSfx = true; playSfx('boss_rumble', 0.45); }
  } else if (opened) {
    boxX = boxFinalX;
    boxY = boxFinalY;
  }

  // Christmas tree + quiet gifts in the background (behind everyone;
  // Christmas season only)
  if (showXmas) {
  softShadow(ctx, treeX, treeBaseY + 3, 46, 0.3);
  drawChristmasTree(ctx, treeX, treeBaseY, H * 0.34, time);
  drawGiftBox(ctx, treeX - 66, treeBaseY - 24, 30, 24, '#0984e3', '#ffd700');
  drawGiftBox(ctx, treeX + 42, treeBaseY - 20, 26, 20, '#6c5ce7', '#ffffff');
  drawGiftBox(ctx, treeX + 10, treeBaseY - 15, 20, 15, '#00b894', '#e94560');
  }

  // --- Crowd: dancers on the left, bar crew and patrons on the right --------
  // Disco ball swaying gently above the dance floor
  const dbX = W * 0.18, dbY = H * 0.09 + Math.sin(time * 0.001) * 3;
  ctx.strokeStyle = 'rgba(255,255,255,0.20)';
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(dbX, 0); ctx.lineTo(dbX, dbY - 10); ctx.stroke();
  const dbGrad = ctx.createRadialGradient(dbX - 4, dbY - 4, 2, dbX, dbY, 12);
  dbGrad.addColorStop(0, '#fdfdfd');
  dbGrad.addColorStop(1, '#8e9bab');
  ctx.fillStyle = dbGrad;
  ctx.beginPath(); ctx.arc(dbX, dbY, 11, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  for (let i = 0; i < 5; i++) {
    const a = time * 0.002 + i * 1.3;
    ctx.fillRect(dbX + Math.cos(a) * 6 - 1, dbY + Math.sin(a) * 6 - 1, 2, 2);
  }

  // Dancers (mixed men and women) bouncing and swaying on the dance floor;
  // moving:true drives the limb-swing walk cycle, the bounce adds the hop.
  const dancers = [
    { x: 0.05, build: 'female', top: '#e84393', hair: '#2b1d12', hairLen: 12, skin: '#f5cba7', phase: 0.0 },
    { x: 0.14, build: 'male', shirt: '#00b894', pants: '#2d3436', hair: '#111111', skin: '#8d5524', phase: 1.6 },
    { x: 0.23, build: 'female', top: '#9b59b6', hair: '#d4af37', hairLen: 8, skin: '#e0ac69', phase: 3.1 },
    { x: 0.31, build: 'male', shirt: '#e67e22', pants: '#2c3e50', hair: '#6b4226', skin: '#c68642', phase: 4.7 }
  ];
  dancers.forEach((d, i) => {
    // During the rumble the dancers slow down and stare at the box
    const bounce = Math.abs(Math.sin(time * 0.0045 + d.phase)) * (lookOn ? 2 : 7);
    const sway = Math.sin(time * 0.0028 + d.phase) * 7;
    const dh = 64;
    const dy = H * 0.71 - dh - bounce;
    softShadow(ctx, W * d.x + sway + 18, H * 0.715, 16, 0.25);
    const pal = d.build === 'female'
      ? { skin: d.skin, shirt: d.top, pants: d.top, hair: d.hair }
      : { skin: d.skin, shirt: d.shirt, pants: d.pants, hair: d.hair };
    drawCharBody(W * d.x + sway, dy, 36, dh, pal, {
      walkPhase: time * 0.009 + d.phase, moving: true,
      facing: lookOn ? (boxX + boxW / 2 < W * d.x + 18 ? -1 : 1)
                     : (Math.sin(time * 0.0012 + i * 1.7) > 0 ? 1 : -1),
      time: time, build: d.build, hairLen: d.hairLen || 0
    });
  });

  // Bar in the back right: shelf of bottles, bartenders behind the counter,
  // patrons standing at the counter with drinks in hand.
  const barX = W * 0.68, barW = W * 0.29;
  const barTop = H * 0.60;
  // Back shelf plank + a row of bottles
  ctx.fillStyle = '#4a2c17';
  rr(barX + barW * 0.04, H * 0.36, barW * 0.92, 7, 3);
  const shelfCols = ['#1e6b3a', '#8e44ad', '#c0392b', '#d4af37', '#16a085', '#7a9b2e'];
  for (let i = 0; i < 6; i++) {
    const bx = barX + barW * 0.10 + i * (barW * 0.80 / 5);
    ctx.fillStyle = shelfCols[i];
    rr(bx - 4, H * 0.36 - 22, 8, 22, 3);
    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    ctx.fillRect(bx - 3, H * 0.36 - 17, 6, 5);
  }
  // Bartenders behind the counter (the counter drawn next hides their legs)
  const bartenders = [
    { x: barX + barW * 0.25, shirt: '#f5f6fa', pants: '#2d3436', hair: '#2b1d12', skin: '#e0ac69' },
    { x: barX + barW * 0.65, shirt: '#f5f6fa', pants: '#2d3436', hair: '#d4af37', skin: '#f5cba7' }
  ];
  bartenders.forEach(b => {
    drawCharBody(b.x, barTop - 50, 34, 64, b, {
      walkPhase: 0, moving: false,
      facing: lookOn ? (boxX + boxW / 2 < b.x ? -1 : 1) : -1,
      time: time
    });
  });
  // Counter front + polished top edge
  ctx.fillStyle = '#5d3a1f';
  rr(barX, barTop, barW, H * 0.80 - barTop, 6);
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  rr(barX, barTop, barW, 7, 6);
  // Glasses of Jägermeister on the counter
  for (let i = 0; i < 3; i++) {
    const gx = barX + barW * 0.15 + i * (barW * 0.70 / 2);
    ctx.fillStyle = 'rgba(200,230,200,0.5)';
    rr(gx, barTop - 12, 8, 12, 2);
    ctx.fillStyle = '#7a9b2e';
    rr(gx + 1, barTop - 8, 6, 7, 2);
  }
  // Patrons standing at the bar, drinks in hand (drawn in front of counter)
  const patrons = [
    { x: barX + barW * 0.14, shirt: '#00cec9', pants: '#2d3436', hair: '#5a3821', skin: '#f5cba7', female: false },
    { x: barX + barW * 0.50, shirt: '#fd79a8', pants: '#fd79a8', hair: '#2b1d12', skin: '#e0ac69', female: true },
    { x: barX + barW * 0.82, shirt: '#6c5ce7', pants: '#2d3436', hair: '#7f8c8d', skin: '#c68642', female: false }
  ];
  patrons.forEach((p, i) => {
    const ph = 66;
    const py = H * 0.84 - ph + Math.sin(time * 0.0016 + i * 2.4) * 2;
    softShadow(ctx, p.x + 18, H * 0.845, 17, 0.28);
    drawCharBody(p.x, py, 36, ph, p, {
      walkPhase: 0, moving: false,
      facing: lookOn ? (boxX + boxW / 2 < p.x ? -1 : 1) : -1,
      time: time,
      build: p.female ? 'female' : 'male', hairLen: p.female ? 10 : 0
    });
    // drink in hand
    ctx.fillStyle = 'rgba(200,230,200,0.5)';
    rr(p.x + 27, py + ph * 0.44, 7, 10, 2);
    ctx.fillStyle = '#7a9b2e';
    rr(p.x + 28, py + ph * 0.44 + 4, 5, 5, 2);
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
    drawCharBody(sx, sy, chH, chH, c, {
      walkPhase: 0, moving: false,
      facing: lookOn ? (boxX + boxW / 2 < sx ? -1 : 1) : 1,
      time: time,
      coat: true
    });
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

  // --- The special gift box: rumbling at the tree, rocking over to the table,
  // then popping open with a woman in a Santa costume jumping out ------------
  // (drawn in the foreground, after the table, so the journey reads clearly;
  // Christmas season only)
  if (showXmas) {
  softShadow(ctx, boxX + boxW / 2, boxY + boxH + 3, boxW * 0.55, 0.32);
  ctx.save();
  ctx.translate(boxX + boxW / 2, boxY + boxH);
  ctx.rotate(boxRot);
  const gbX = -boxW / 2, gbY = -boxH;
  ctx.fillStyle = '#f6b93b';
  rr(gbX, gbY, boxW, boxH, 4);
  ctx.fillStyle = '#e94560';
  ctx.fillRect(-3, gbY, 6, boxH);
  ctx.fillRect(gbX, gbY + boxH / 2 - 3, boxW, 6);
  // Lid: sits on the box until the pop, then flies off to the left and lands
  const lidT = opened ? Math.min(1, (elapsedIn - XMAS_T.POP) / 700) : 0;
  ctx.save();
  ctx.translate(-lidT * 78, -Math.sin(lidT * Math.PI) * 70);
  ctx.rotate(-lidT * 2.2);
  ctx.fillStyle = '#f6b93b';
  rr(gbX - 4, gbY - 9, boxW + 8, 11, 3);
  ctx.fillStyle = '#e94560';
  ctx.fillRect(-3, gbY - 9, 6, 11);
  ctx.beginPath();
  ctx.arc(-8, gbY - 11, 4, 0, Math.PI * 2);
  ctx.arc(8, gbY - 11, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.restore();

  // Santa-costume woman: jumps out of the box in an arc, then stands by it
  if (opened) {
    if (!xmas.popSfx) { xmas.popSfx = true; playSfx('beep'); playSfx('mission', 0.6); }
    const jumpT = Math.max(0, Math.min(1, (elapsedIn - XMAS_T.POP) / 800));
    const wW = 52, wH = 86;
    const floorY = boxY + boxH;
    const cxFrom = boxX + boxW / 2;
    const cxTo = boxX - wW / 2 - 6;
    const arcY = -Math.sin(jumpT * Math.PI) * 95;
    const wxC = cxFrom + (cxTo - cxFrom) * jumpT;
    const wyBottom = floorY + arcY - (jumpT >= 1 ? Math.abs(Math.sin(time * 0.004)) * 2 : 0);
    softShadow(ctx, wxC, floorY + 3, wW * 0.45, 0.3);
    drawCharBody(wxC - wW / 2, wyBottom - wH, wW, wH,
      { skin: '#f5cba7', shirt: '#d63031', pants: '#d63031', hair: '#6b4226' },
      { walkPhase: 0, moving: false, facing: 1, time: time, build: 'female', hairLen: 12, noWinter: true });
    // Santa hat on her head (female skin: head at y + h*0.145, r = h*0.14)
    drawSantaHat(ctx, wxC, wyBottom - wH + wH * 0.145, wH * 0.14);
    // "Merry Christmas!" speech bubble, fading in and out
    const bStart = XMAS_T.POP + 300, bEnd = bStart + XMAS_T.SPEECH;
    if (elapsedIn > bStart && elapsedIn < bEnd) {
      const aIn = Math.min(1, (elapsedIn - bStart) / 250);
      const aOut = Math.min(1, (bEnd - elapsedIn) / 500);
      drawEndBubble(ctx, wxC, wyBottom - wH - 14, 'Merry Christmas!', Math.min(aIn, aOut));
    }
  }
  }

  // Congratulations message (New Year moves the celebration to the outdoor
  // party scene, which carries its own BÚÉK! message instead)
  if (!NY_MODE) {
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
}

// --- New Year outdoor party (end scene, final phase) -------------------------
// The six friends step back outside with their drinks, the party continues on
// the street under the fireworks, and a big golden BÚÉK! pulses above them.
function renderPubOutsideParty(time, elapsedOut) {
  const streetY = H * 0.78;

  // Night sky with twinkling stars and a crescent moon
  const sky = ctx.createLinearGradient(0, 0, 0, streetY);
  sky.addColorStop(0, '#0d1533');
  sky.addColorStop(1, '#1a2547');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, streetY);

  ctx.fillStyle = '#fff';
  for (let i = 0; i < 42; i++) {
    const sx = (i * 137.5) % W;
    const sy = (i * 61.8) % (streetY * 0.7);
    ctx.globalAlpha = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(time * 0.002 + i));
    ctx.fillRect(sx, sy, 2, 2);
  }
  ctx.globalAlpha = 1;

  ctx.fillStyle = '#f5f3ce';
  ctx.beginPath(); ctx.arc(W * 0.86, H * 0.16, 24, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#0d1533';
  ctx.beginPath(); ctx.arc(W * 0.86 + 9, H * 0.16 - 4, 21, 0, Math.PI * 2); ctx.fill();

  // Fireworks lighting up the New Year sky
  fwDraw(ctx, endFw.rockets, endFw.bursts, globalClock, 0, 0);

  // Winter: gentle snowfall over the street
  if (WINTER_MODE) {
    ctx.fillStyle = '#fff';
    for (let i = 0; i < 36; i++) {
      const fx = (i * 173.3 + Math.sin(globalClock * 0.0004 + i * 1.7) * 34 + W) % W;
      const fy = (i * 97.7 + globalClock * (0.02 + (i % 5) * 0.006)) % streetY;
      ctx.globalAlpha = 0.4 + 0.5 * ((i % 4) / 3);
      ctx.fillRect(fx, fy, 2.5, 2.5);
    }
    ctx.globalAlpha = 1;
  }

  // Street
  ctx.fillStyle = '#2d2d3a';
  ctx.fillRect(0, streetY, W, H - streetY);
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(0, streetY, W, 3);

  // The Trabant pub behind the party (same recipe as the exterior scene)
  const px = W * 0.72;
  const bw = Math.min(340, W * 0.42);
  const bx = px - bw / 2;
  const bTop = streetY - Math.min(250, H * 0.42);
  const bBottom = streetY + 30;

  const glow = ctx.createRadialGradient(px, streetY - 60, 20, px, streetY - 60, bw);
  glow.addColorStop(0, 'rgba(255,200,80,0.20)');
  glow.addColorStop(1, 'rgba(255,200,80,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(bx - bw / 2, bTop - 40, bw * 2, (bBottom - bTop) + 80);

  ctx.fillStyle = '#8B4513';
  rr(bx, bTop, bw, bBottom - bTop, 8);
  ctx.fillStyle = '#5c2d0e';
  ctx.beginPath();
  ctx.moveTo(bx - 14, bTop);
  ctx.lineTo(px, bTop - 34);
  ctx.lineTo(bx + bw + 14, bTop);
  ctx.closePath();
  ctx.fill();
  if (WINTER_MODE) {
    ctx.strokeStyle = '#f4f8fb';
    ctx.lineWidth = 7;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(bx - 10, bTop - 2);
    ctx.lineTo(px, bTop - 33);
    ctx.lineTo(bx + bw + 10, bTop - 2);
    ctx.stroke();
  }

  const signW = Math.min(200, bw - 40);
  ctx.fillStyle = '#e94560';
  rr(px - signW / 2, bTop + 16, signW, 34, 6);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 20px Arial';
  ctx.textAlign = 'center';
  ctx.fillText('TRABANT', px, bTop + 40);

  const winY = bTop + 66;
  const winGlow = 0.65 + 0.35 * Math.sin(time * 0.003);
  ctx.fillStyle = `rgba(255,215,0,${winGlow.toFixed(3)})`;
  rr(bx + 24, winY, 54, 44, 5);
  rr(bx + bw - 78, winY, 54, 44, 5);
  const dw = 64, dx = px - dw / 2, dTop = streetY - 92;
  ctx.fillStyle = '#5c2d0e';
  rr(dx, dTop, dw, bBottom - dTop, 6);

  // The six friends step outside with their drinks, one by one, then toast
  const partyXs = [0.06, 0.14, 0.22, 0.30, 0.38, 0.46];
  CHARACTERS.forEach((c, i) => {
    const delay = i * 300;
    const t = elapsedOut - delay;
    if (t < 0) return;
    const chH = 78, chW = 45;
    const targetX = W * partyXs[i];
    const walkDur = 1600;
    const prog = Math.min(1, t / walkDur);
    const x = px + (targetX - px) * prog;
    const moving = prog < 1;
    const sway = moving ? 0 : Math.sin(time * 0.003 + i * 1.4) * 3;
    const cy = streetY - chH;
    softShadow(ctx, x + chW / 2 + sway, streetY + 3, chW * 0.4, 0.28);
    drawCharBody(x + sway, cy, chW, chH, c, {
      walkPhase: moving ? t * 0.012 : 0, moving,
      facing: moving ? -1 : (i % 2 === 0 ? 1 : -1),
      time: time, coat: true
    });
    if (!moving) {
      if (NY_MODE) {
        // A champagne flute while toasting
        ctx.fillStyle = 'rgba(255,255,255,0.5)';
        rr(x + chW - 6, cy + chH * 0.42, 6, 9, 2);
        ctx.fillStyle = '#ffd166';
        rr(x + chW - 5, cy + chH * 0.42 + 3, 4, 5, 1);
      } else {
        // A little drink in hand while toasting
        ctx.fillStyle = 'rgba(200,230,200,0.5)';
        rr(x + chW - 6, cy + chH * 0.44, 7, 10, 2);
        ctx.fillStyle = '#7a9b2e';
        rr(x + chW - 5, cy + chH * 0.44 + 4, 5, 5, 2);
      }
    }
  });

  // Two dancers joining the party
  const partyDancers = [
    { x: 0.03, build: 'female', top: '#e84393', hair: '#2b1d12', hairLen: 12, skin: '#f5cba7', phase: 0.7 },
    { x: 0.52, build: 'male', shirt: '#00b894', pants: '#2d3436', hair: '#111111', skin: '#8d5524', phase: 2.9 }
  ];
  partyDancers.forEach(d => {
    const bounce = Math.abs(Math.sin(time * 0.0045 + d.phase)) * 6;
    const sway = Math.sin(time * 0.0028 + d.phase) * 6;
    const dh = 64;
    const dy = streetY - dh - bounce;
    softShadow(ctx, W * d.x + sway + 18, streetY + 3, 16, 0.25);
    const pal = d.build === 'female'
      ? { skin: d.skin, shirt: d.top, pants: d.top, hair: d.hair }
      : { skin: d.skin, shirt: d.shirt, pants: d.pants, hair: d.hair };
    drawCharBody(W * d.x + sway, dy, 36, dh, pal, {
      walkPhase: time * 0.009 + d.phase, moving: true,
      facing: Math.sin(time * 0.0012 + d.phase) > 0 ? 1 : -1,
      time: time, build: d.build, hairLen: d.hairLen || 0
    });
  });

  // A little party table with a champagne set, between the dancers and the pub
  const tabX = W * 0.585, tabY = streetY;
  softShadow(ctx, tabX + 28, tabY + 2, 30, 0.22);
  ctx.fillStyle = '#5d3a1f';
  rr(tabX - 4, tabY - 34, 64, 8, 3);
  ctx.fillRect(tabX + 24, tabY - 26, 8, 26);
  drawChampagneSet(ctx, tabX, tabY - 34, 0.72);

  // Big golden BÚÉK! with glow and pulse
  const pulse = 0.85 + 0.15 * Math.sin(time * 0.0035);
  ctx.save();
  ctx.globalAlpha = pulse;
  ctx.textAlign = 'center';
  ctx.font = `bold ${Math.min(72, W * 0.10)}px Arial`;
  ctx.shadowColor = 'rgba(255,215,0,0.8)';
  ctx.shadowBlur = 24;
  ctx.fillStyle = '#ffd700';
  ctx.fillText('BÚÉK!', W / 2, H * 0.20);
  ctx.restore();
  ctx.fillStyle = '#e94560';
  ctx.font = `bold ${Math.min(30, W * 0.04)}px Arial`;
  ctx.textAlign = 'center';
  ctx.fillText('Congratulations! You completed the game!', W / 2, H * 0.28);
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.font = '15px Arial';
  ctx.fillText('The party continues outside — fireworks light up the New Year sky.', W / 2, H * 0.28 + 28);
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

function startGame(resume) {
  resumeSave = !!resume;
  showScreen('difficulty');
}

// --- Pause (ESC) ---
// Freezes all simulation (clock, timers, physics) while the scene keeps
// rendering behind a translucent overlay with volume + screen-shake toggles.
function togglePause() {
  const ov = document.getElementById('pause-overlay');
  if (!ov) return;
  if (gameState === 'gameplay' || gameState === 'bonusminigame') {
    gameState = 'paused';
    ov.classList.remove('hidden');
    stopHints();
  } else if (gameState === 'paused') {
    gameState = activeMiniGame ? 'bonusminigame' : 'gameplay';
    ov.classList.add('hidden');
    if (!activeMiniGame) startHints();
  }
}

// Pause menu -> Main Menu: back to the intro screen WITHOUT wiping progress.
// Unlike restartGame (which clears the save), the save file and in-memory
// mission progress stay intact, so "Continue" resumes exactly where we left.
function quitToMainMenu() {
  gameState = 'intro';
  bonusAutoSwitchPending = false; // leaving to menus cancels any deferred auto-switch
  cancelCharIntro();
  closeBonusSelector(); // never leave the bonus popup open into the menus
  cleanupMiniGame(); // tear down any running mini-game engine
  stopHints();
  stopMusic();
  resetControlState(); // clear run/dodge/pointer state for the next session
  saveProgress(); // flush progress so the intro indicators are current
  const ov = document.getElementById('pause-overlay');
  if (ov) ov.classList.add('hidden');
  document.getElementById('endgame-screen').classList.remove('active');
  document.getElementById('game-hud').classList.add('hidden');
  document.getElementById('touch-controls').classList.add('hidden');
  document.getElementById('action-buttons').classList.add('hidden');
  refreshSaveNote();
  showScreen('intro');
}

function selectDifficulty(diff) {
  difficulty = diff;
  gameState = 'gameplay';
  initAudio(); // first user gesture: safe to create the AudioContext
  completed = [false,false,false,false,false,false];
  scores = [0,0,0,0,0,0];
  relicUnlocked = [false,false,false,false,false,false];
  missionStats = [null,null,null,null,null,null];
  weaponSwapped = [false,false,false,false,false,false];
  bonusDone = BONUS_MISSIONS.map(list => list.map(() => false));
  activeBonus = [-1,-1,-1,-1,-1,-1];
  bonusAutoSwitchPending = false; // fresh difficulty: no deferred auto-switch
  charIntroPlayed = [false,false,false,false,false,false];
  cancelCharIntro();
  closeBonusSelector();
  cleanupMiniGame(); // a difficulty switch abandons any running mini-game
  if (resumeSave) loadProgress(); // continue: resume saved mission progress
  else clearProgress();           // start from beginning: wipe any stale save
  charGameStates = [];
  particles = [];
  for (let i = 0; i < 6; i++) {
    charGameStates.push(createCharGameState(i));
  }
  currentChar = 0;
  if (completed[currentChar]) {
    for (let i = 0; i < 6; i++) if (!completed[i]) { currentChar = i; break; }
  }
  // Adriano's opening prank: armed once per playthrough, only when the game
  // starts (or continues) on Adriano's stage. Never re-armed on a switch.
  adrianoPrankDone = false;
  adrianoPrankArmed = currentChar === 0;
  lives = 3; // fresh arcade life pool for every new game
  resetControlState(); // fresh keys/mouse/pointer state for the new game

  showScreen('gameplay');
  document.getElementById('game-hud').classList.remove('hidden');
  showTouchControls();
  document.getElementById('action-buttons').classList.remove('hidden');
  updateWeaponBtn();
  updateCharacterBar();
  updateScoreDisplay();
  updateHeartsDisplay();
  updateComboDisplay();
  updateRelicDisplay();
  playMusicForChar(currentChar); // stage music starts with the difficulty click
  if (!maybeStartCharIntro(currentChar)) {
    startHints();
  }
}

function updateLivesDisplay() {
  const el = document.getElementById('lives-value');
  if (!el) return;
  el.textContent = lives;
}

function updateGameOverCountdown() {
  const el = document.getElementById('gameover-countdown');
  if (el) el.textContent = 'CONTINUE IN ' + Math.max(0, Math.ceil(gameOverCountdown / 1000));
}

function triggerGameOver(state) {
  gameState = 'gameover';
  sfxGameOver();
  stopHints();
  stopMusic();
  gameOverCountdown = 10000;
  updateGameOverCountdown();
  showScreen('gameover');
}

// Arcade continue: refill the life pool and resume the current stage where the
// player died (boss keeps its remaining HP so stage progress is preserved).
function continueGame() {
  const state = charGameStates[currentChar];
  if (!state) { restartGame(); return; }
  lives = 3;
  updateLivesDisplay();
  const p = state.player;
  const boss = state.boss;
  if (boss && boss.spawned && !boss.defeated) {
    p.x = state.camera.x + 60;
    p.y = p.startY || (groundY() - p.h);
    boss.entering = false;
    boss.wpIndex = 3;
    boss.pauseUntil = 0;
  } else {
    p.x = stageStartX();
    p.y = p.startY || (groundY() - p.h);
  }
  p.dying = false;
  p.dieTimer = 0;
  p.blinking = false;
  p.blinkTimer = 0;
  p.hearts = p.maxHearts;
  p.invincible = true;
  p.invTimer = 3000;
  state.noEnemyFireTimer = 3000;
  state.enemyProjectiles = [];
  resetCharacterControl(state);
  updateHeartsDisplay();
  gameState = 'gameplay';
  showScreen('gameplay');
  stopHints();
  startHints();
  playMusicForChar(currentChar);
}

function restartGame() {
  gameState = 'intro';
  stopHints();
  stopMusic();
  resetControlState(); // clear run/dodge state; restore the OS cursor
  completed = [false,false,false,false,false,false];
  scores = [0,0,0,0,0,0];
  relicUnlocked = [false,false,false,false,false,false];
  missionStats = [null,null,null,null,null,null];
  weaponSwapped = [false,false,false,false,false,false];
  bonusDone = BONUS_MISSIONS.map(list => list.map(() => false));
  activeBonus = [-1,-1,-1,-1,-1,-1];
  bonusAutoSwitchPending = false; // fresh restart: no deferred auto-switch
  closeBonusSelector();
  cleanupMiniGame(); // a restart abandons any running mini-game
  clearProgress();
  refreshSaveNote();
  charGameStates = [];
  lives = 3;
  updateLivesDisplay();
  difficulty = null;
  currentChar = 0;
  document.getElementById('endgame-screen').classList.remove('active');
  document.getElementById('game-hud').classList.add('hidden');
  document.getElementById('touch-controls').classList.add('hidden');
  document.getElementById('action-buttons').classList.add('hidden');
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
    // Mobile view: render the world into a virtual viewport 1/ZOOM the size of
    // the physical screen, then CSS-stretch the canvas back to full size. The
    // browser scales it down, so everything (characters, enemies, scenery, HUD
    // canvas text) appears at 70% and ~43% more of each level fits on screen.
    // All game logic keeps working in virtual pixels — no gameplay changes.
    const physW = window.innerWidth;
    const physH = window.innerHeight;
    const zoom = isMobile ? MOBILE_VIEW_ZOOM : 1;
    W = Math.round(physW / zoom);
    H = Math.round(physH / zoom);
    canvas.width = W;
    canvas.height = H;
    canvas.style.width = physW + 'px';
    canvas.style.height = physH + 'px';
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
  if (WINTER_MODE) {
    // Split scenes: snowy outdoor half + indoor half. The indoor half keeps
    // only the items at/after the boundary (no snow decorations indoors),
    // plus indoor festive decoration for the season: Christmas trees during
    // the Christmas season, party balloons for New Year.
    const indoorFestive = [];
    if (XMAS_MODE) {
      for (let cx = SPLIT_X + 300; cx < 4700; cx += 700 + Math.random() * 500) {
        const th = 56 + Math.random() * 26;
        indoorFestive.push({ type: 'xmastree', x: cx, w: Math.round(th * 0.62), h: th,
                             bandOff: 0.1 + Math.random() * 0.5 });
      }
    }
    if (NY_MODE) {
      for (let cx = SPLIT_X + 300; cx < 4700; cx += 640 + Math.random() * 460) {
        const bh = 44 + Math.random() * 24;
        indoorFestive.push({ type: 'balloon', x: cx, w: Math.round(bh * 0.55), h: bh,
                             bandOff: 0.1 + Math.random() * 0.55 });
      }
    }
    LEVELS[3].decorations = generateWinterOutdoorDecorations()
      .concat(generateFactoryDecorations().filter(d => d.x >= SPLIT_X + 80), indoorFestive);
    LEVELS[5].decorations = generateWinterOutdoorDecorations()
      .concat(generateServerDecorations().filter(d => d.x >= SPLIT_X + 80), indoorFestive);
  }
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

// --- Loading screen ---------------------------------------------------------
// The page boots behind a loading screen: every sound, music track and target
// image is fetched and buffered before the intro screen appears, so the first
// stage never stalls on a cold multi-megabyte download. Files that fail (or
// stall) still count as done, and a hard time cap guarantees the intro screen
// always shows even if something goes wrong.
const LOADING_DEADLINE_MS = 30000;

// Pre-create every music element up front (instead of lazily on first stage
// entry) so the download happens during the loading screen. Playback still
// only starts inside a user gesture, as the autoplay rules require.
function preloadMusicElements() {
  for (let i = 0; i < MUSIC_FILES.length; i++) {
    if (!musicEls[i]) {
      const el = new Audio(MUSIC_FILES[i]);
      el.loop = true;
      el.preload = 'auto';
      try { el.load(); } catch (e) {}
      musicEls[i] = el;
    }
  }
  if (!musicEls['end']) {
    const el = new Audio(MUSIC_END_FILE);
    el.loop = true;
    el.preload = 'auto';
    try { el.load(); } catch (e) {}
    musicEls['end'] = el;
  }
  if (!musicEls['endXmas']) {
    const el = new Audio(MUSIC_END_XMAS_FILE);
    el.loop = true;
    el.preload = 'auto';
    try { el.load(); } catch (e) {}
    musicEls['endXmas'] = el;
  }
  if (!musicEls['wimbledon']) {
    const el = new Audio(MUSIC_WIMBLEDON_FILE);
    el.loop = true;
    el.preload = 'auto';
    try { el.load(); } catch (e) {}
    musicEls['wimbledon'] = el;
  }
}

function runLoadingScreen() {
  const ls = document.getElementById('loading-screen');
  const fillEl = document.getElementById('loading-bar-fill');
  const statusEl = document.getElementById('loading-status');
  preloadMusicElements();
  const els = [];
  for (const name in SFX_FILES) {
    const pool = sfxHtmlPool[name];
    if (pool && pool[0]) els.push(pool[0]);
  }
  for (const k in musicEls) els.push(musicEls[k]);
  for (let i = 0; i < targetImgs.length; i++) els.push(targetImgs[i]);
  const total = els.length;
  const errored = els.map(() => false);
  els.forEach((a, i) => {
    if (a instanceof Audio) a.addEventListener('error', () => { errored[i] = true; }, { once: true });
  });
  const start = Date.now();
  let finished = false;
  function finish() {
    if (finished) return;
    finished = true;
    if (ls) ls.classList.remove('active');
    const intro = document.getElementById('intro-screen');
    if (intro) intro.classList.add('active');
  }
  const timer = setInterval(() => {
    let done = 0;
    for (let i = 0; i < els.length; i++) {
      const a = els[i];
      const ok = (a instanceof Image) ? a.complete : (errored[i] || a.readyState >= 3);
      if (ok) done++;
    }
    const pct = total ? Math.round(done / total * 100) : 100;
    if (fillEl) fillEl.style.width = pct + '%';
    if (statusEl) statusEl.textContent = 'Loading sounds & music… ' + pct + '%';
    if (done >= total || Date.now() - start > LOADING_DEADLINE_MS) {
      clearInterval(timer);
      finish();
    }
  }, 150);
  setTimeout(finish, LOADING_DEADLINE_MS + 2000); // never trap the player on the screen
}

// --- Initialization ---
function init() {
  detectMobile(); // before the canvas is sized: mobile zoom applies from frame one
  updateWinterUI(); // apply the winter snow caps to the menu screens (winter months)
  updateWeaponBtn(); // swap-weapon button visibility follows the winter theme
  setupCanvas();
  setupInput();
  setupMouse();
  setupFullscreen();
  loadAssets();

  document.getElementById('start-btn').addEventListener('click', () => { sfxClick(); startGame(false); });
  document.getElementById('intro-continue-btn').addEventListener('click', () => { sfxClick(); startGame(true); });
  document.querySelectorAll('.btn-difficulty').forEach(btn => {
    btn.addEventListener('click', () => { sfxClick(); selectDifficulty(btn.dataset.diff); });
  });
  // Soft hover tick on the main-screen and difficulty buttons (clicks use the
  // full sfxClick above). The click sound's minimum retrigger gap doubles as
  // the hover throttle, so pointer sweeps never machine-gun.
  document.querySelectorAll('#start-btn, #intro-continue-btn, .btn-difficulty').forEach(btn => {
    btn.addEventListener('mouseenter', sfxUiHover);
  });
  document.getElementById('restart-btn').addEventListener('click', () => { sfxClick(); restartGame(); });
  document.getElementById('continue-btn').addEventListener('click', () => { sfxClick(); continueGame(); });
  document.getElementById('quit-btn').addEventListener('click', () => { sfxClick(); restartGame(); });
  document.getElementById('resume-btn').addEventListener('click', () => { sfxClick(); togglePause(); });
  document.getElementById('pause-btn').addEventListener('click', () => { sfxClick(); togglePause(); });
  document.getElementById('bonus-close-btn').addEventListener('click', () => { sfxClick(); closeBonusSelector(); });
  const introSkipBtn = document.getElementById('intro-skip-btn');
  if (introSkipBtn) introSkipBtn.addEventListener('click', () => { sfxClick(); finishCharIntro(); });
  document.getElementById('mute-btn').addEventListener('click', () => toggleMute());
  updateMuteBtn();
  document.getElementById('pause-mainmenu-btn').addEventListener('click', () => { sfxClick(); quitToMainMenu(); });

  // Pause-menu settings: volume slider (session only) + screen-shake toggle
  const volEl = document.getElementById('pause-volume');
  if (volEl) {
    volEl.value = volumePct;
    volEl.addEventListener('input', () => {
      volumePct = Number(volEl.value);
      if (volumePct > 0) lastVolumePct = volumePct;
      applyVolume();
    });
  }
  const musEl = document.getElementById('pause-music-volume');
  if (musEl) {
    musEl.value = musicPct;
    musEl.addEventListener('input', () => {
      musicPct = Number(musEl.value);
      if (musicPct > 0) lastMusicPct = musicPct;
      applyMusicVolume();
      // Dragging the slider up during a stage starts (or keeps) that stage's
      // track; dragging to zero stops it. playMusicForChar no-ops when the
      // track is already playing, so scrubbing the slider never restarts it.
      if (musicPct > 0) playMusicForChar(currentChar);
      else stopMusic();
    });
  }
  const shakeEl = document.getElementById('pause-shake');
  if (shakeEl) {
    shakeEl.checked = screenShakeOn;
    shakeEl.addEventListener('change', () => {
      screenShakeOn = shakeEl.checked;
      try { localStorage.setItem('csiga_shake', screenShakeOn ? '1' : '0'); } catch (e) {}
    });
  }

  window.addEventListener('beforeunload', () => { if (gameState === 'gameplay') saveProgress(); });
  // Preload everything at page load behind the loading screen: all sound
  // files, all music tracks and the target images. runLoadingScreen() waits
  // until they are buffered (or the deadline passes) before revealing the
  // intro, so no stage ever stalls on a cold multi-megabyte download. The
  // AudioContext itself must be created inside a user gesture (browser rule),
  // so the one-shot listeners below create it on the first click or keypress
  // and unlock output with an inaudible silent ping through the whole graph.
  preloadAllSounds();
  runLoadingScreen();
  const unlockAudio = () => { initAudio(); warmUpAudio(); };
  window.addEventListener('pointerdown', unlockAudio, { once: true });
  window.addEventListener('keydown', unlockAudio, { once: true });
  // Any later gesture revives a context the browser suspended (tab sleep,
  // autoplay policy...), so sound never waits for the next unmute click.
  const reviveAudio = () => {
    if (audioCtx && audioCtx.state !== 'running') {
      try { audioCtx.resume().catch(() => {}); } catch (e) {}
    }
  };
  window.addEventListener('pointerdown', reviveAudio);
  window.addEventListener('keydown', reviveAudio);
  refreshSaveNote();

  lastTime = performance.now();
  animFrame = requestAnimationFrame(gameLoop);
}

init();
