// bonus_mission_wimbledon.js - ideas2 #9: Adriano's "Wimbledon" bonus mission.
//
// A standalone pseudo-3d (OutRun-style) road-trip engine, registered into
// BONUS_ENGINES (game.js). Engine missions bypass the side-scrolling pipeline
// completely: game.js routes them through startBonusMiniGame() and drives them
// under the 'bonusminigame' game state via update(dt, time) / render(time, frozen).
//
// Route: Szeged -> Budapest -> Vienna -> Berlin -> Paris -> Calais
//        (choice, cinematic only): Le Shuttle train Calais -> Folkestone,
//        or ferry Calais -> Dover. Then -> London -> Wimbledon.
// Every driven leg lasts ~15-20 s. Traffic cars are the enemies; a collision
// spins the Duster and restarts the current leg from the last city reached.
// The opening is a side-view cinematic: the family walks out of the Szeged
// house into the parked Dacia Duster and drives off.
//
// NOTE for a future mission: the EU->UK visa/passport check mini-game depends
// on the Channel choice:
//  - Le Shuttle (train, carries the car): the check happens in FRANCE at
//    Calais before boarding - the player arrives in Folkestone already cleared.
//  - Ferry: UK Border Force checks happen on arrival at Dover.
(function () {
  'use strict';
  if (typeof BONUS_ENGINES === 'undefined' || typeof CHARACTERS === 'undefined') return;

  // ---------------- Route ----------------
  const CITIES = [
    { name: 'Szeged',    land: 'szeged' },
    { name: 'Budapest',  land: 'budapest' },
    { name: 'Vienna',    land: 'vienna' },
    { name: 'Berlin',    land: 'berlin' },
    { name: 'Paris',     land: 'paris' },
    { name: 'Calais',    land: 'calais' },
    { name: 'Dover',     land: 'dover' },
    { name: 'London',    land: 'london' },
    { name: 'Wimbledon', land: 'wimbledon' }
  ];
  const LEG_COUNT = CITIES.length - 1; // 8 boundaries; leg 5 (Calais->Dover/Folkestone) is a cinematic

  // ---------------- Road constants ----------------
  const SEG_LEN = 200;
  const LEG_SEGS = 760;              // ~152k units per leg: ~17 s at cruise speed
  const ROAD_W = 1000;               // half-width in world units
  const CAM_H = 1000;                // camera height above the road
  const CAM_DEPTH = 0.84;            // 1 / tan(fov/2), fov = 100 deg
  const DRAW_DIST = 130;             // segments drawn ahead
  const CRUISE = 9000;               // base auto-throttle speed (units/s), scaled by difficulty
  const BOOST_MULT = 1.75;           // boost speed = cruise x this while a burst is active
  const BOOST_DURATION = 2.5;        // seconds of boost per activation
  const BOOST_COOLDOWN = 8;          // seconds to recharge after a boost ends
  const OFFROAD_MAX = 5200;          // speed cap off the tarmac
  const CRASH_BACKOFF = 0.07;        // fraction of the leg lost on a crash
  const CRASH_GRACE = 1.5;           // seconds without collisions after a crash
  const LANES = [-0.62, -0.21, 0.21, 0.62];
  // Monique's mood-o-meter: a continuous value from -1 (angry) to +1 (happy).
  // Clean kilometres and near misses lift it, a crash slams it down, and it
  // slowly relaxes toward neutral between events so the meter keeps breathing.
  const MOOD_CRASH_DROP = 0.8;
  const MOOD_CLEAN_RISE = 0.035;      // per second while driving clean
  const MOOD_NEAR_MISS_RISE = 0.12;   // per near miss
  const MOOD_DECAY = 0.02;            // per second, proportional pull to neutral
  const NEAR_MISS_NEAR = 0.30;        // the collision threshold - inside is a crash
  const NEAR_MISS_FAR = 0.62;         // just outside a collision counts as a near miss
  const MOOD_BUBBLE_THRESHOLD = -0.35; // below this she starts grumbling at Adriano
  // Grievances Monique mutters in a speech bubble while her mood is in the red.
  const MOOD_INSULTS = [
    'My mum drives better!',
    "I shouldn't have let you drive!",
    'Are you even trying, Adriano?',
    'One more scrape and I am walking home!',
    'Your licence owes me an apology!',
    'Slow down, or I take the wheel!',
    'This better not scratch the paint!',
    "I've seen better drivers on tram 1!"
  ];
  // The "brilliant idea" scene: fires once, partway through the Paris -> Calais
  // leg; Monique's retorts when Adriano suggests rerouting via Dunkirk.
  const IDEA_TRIGGER_PROG = 0.62;
  const MONIQUE_IDIOT_INSULTS = [
    'What kind of idiot comes up with these plans?!',
    'Only you would think of that, Adriano!',
    'You drive like a drunk duck, my love!',
    'A brilliant idea? More like a brilliant disaster!',
    'If I wanted bad decisions I would date your cousin!',
    'Three krajcár and my nerves are gone!'
  ];
  // Monique's face palette (the wife in the Duster - see the intro family).
  const MONIQUE_SKIN = '#f5cba7';
  const MONIQUE_HAIR = '#2b1d12';
  // Per-leg traffic temperament: leg 1 (Budapest->Vienna) is chaotic - angry
  // drivers overtake, lean out and shout insults, then speed off; legs 2-4 are
  // mostly normal with the occasional overtake; the UK legs (6-7) are very
  // polite - nearby cars yield with apologies. Leg 0 stays neutral.
  function trafficProfile(leg) {
    if (leg === 1) return { rage: 0.65, yield: 0 };
    if (leg >= 6) return { rage: 0, yield: 0.6 };
    if (leg === 0) return { rage: 0, yield: 0 };
    return { rage: 0.18, yield: 0 };
  }
  const RAGE_LINES = [
    'Get out of my lane!',
    'Learn to drive!',
    'Use your blinker!',
    'Grandma drives better!',
    'Pick a lane, hero!',
    'Move it, move it!',
    'What are you doing?!',
    'Zoom zoom, genius!'
  ];
  const YIELD_LINES = [
    'Sorry!',
    'Sorry sorry sorry!',
    'My bad, old chap!',
    'Apologies!',
    'Pardon me!',
    'Sorry - you go ahead!',
    'Quite sorry, that!'
  ];
  const SNOW_COUNT = 90;             // winter snowflakes on the driving view

  function legStartSeg(i) { return i * LEG_SEGS; }

  function buildTrack() {
    const segs = [];
    let seed = 1337;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    for (let leg = 0; leg < LEG_COUNT; leg++) {
      // 3-4 curve sections per leg, gentle hills throughout
      const curves = [];
      const nCurves = 3 + Math.floor(rnd() * 2);
      let pos = 60 + Math.floor(rnd() * 80);
      for (let c = 0; c < nCurves && pos < LEG_SEGS - 120; c++) {
        const len = 90 + Math.floor(rnd() * 110);
        const strength = (rnd() < 0.5 ? -1 : 1) * (1.2 + rnd() * 2.6);
        curves.push({ start: pos, len: len, strength: strength });
        pos += len + 70 + Math.floor(rnd() * 90);
      }
      const hillPhase = rnd() * Math.PI * 2;
      const hillAmp = 900 + rnd() * 900;
      for (let i = 0; i < LEG_SEGS; i++) {
        const gi = leg * LEG_SEGS + i;
        let curve = 0;
        for (const c of curves) {
          if (gi >= c.start && gi < c.start + c.len) {
            const t = (gi - c.start) / c.len;
            curve = c.strength * Math.sin(Math.PI * Math.min(1, Math.max(0, t)));
          }
        }
        const y = Math.sin(gi * 0.011 + hillPhase) * hillAmp * 0.5
                + Math.sin(gi * 0.003) * hillAmp * 0.5;
        segs.push({ curve: curve, y: y });
      }
    }
    return segs;
  }

  // ---------------- Landmark silhouettes (drawn on the horizon) ----------------
  // Each landmark draws inside a unit box (0,0)-(1,1) anchored at its base;
  // the caller scales it. Simple dark silhouettes keep them recognisable but
  // never distracting.
  function drawLandmark(g, kind, cx, baseY, s, color) {
    g.save();
    g.fillStyle = color;
    g.strokeStyle = color;
    const X = u => cx + (u - 0.5) * s;      // unit x -> screen
    const Y = v => baseY - v * s;           // unit y (0=base, 1=top) -> screen
    if (kind === 'szeged') {
      // Votive Church: twin neo-gothic spires + nave
      g.fillRect(X(0.18), Y(0.55), s * 0.10, s * 0.55);
      g.beginPath(); g.moveTo(X(0.18), Y(0.55)); g.lineTo(X(0.23), Y(0.95)); g.lineTo(X(0.28), Y(0.55)); g.closePath(); g.fill();
      g.fillRect(X(0.72), Y(0.55), s * 0.10, s * 0.55);
      g.beginPath(); g.moveTo(X(0.72), Y(0.55)); g.lineTo(X(0.77), Y(0.95)); g.lineTo(X(0.82), Y(0.55)); g.closePath(); g.fill();
      g.fillRect(X(0.30), Y(0.38), s * 0.40, s * 0.38);
      g.beginPath(); g.moveTo(X(0.30), Y(0.38)); g.lineTo(X(0.50), Y(0.55)); g.lineTo(X(0.70), Y(0.38)); g.closePath(); g.fill();
    } else if (kind === 'budapest') {
      // Parliament: long block + central dome + spire
      g.fillRect(X(0.05), Y(0.42), s * 0.90, s * 0.42);
      g.fillRect(X(0.40), Y(0.55), s * 0.20, s * 0.25);
      g.beginPath(); g.arc(X(0.50), Y(0.55), s * 0.10, Math.PI, 0); g.fill();
      g.beginPath(); g.moveTo(X(0.485), Y(0.62)); g.lineTo(X(0.50), Y(0.85)); g.lineTo(X(0.515), Y(0.62)); g.closePath(); g.fill();
      for (let i = 0; i < 9; i++) g.fillRect(X(0.08 + i * 0.10), Y(0.50), s * 0.02, s * 0.08);
    } else if (kind === 'vienna') {
      // St. Stephen's cathedral south tower + prism roof, plus a ferris wheel
      g.fillRect(X(0.10), Y(0.50), s * 0.14, s * 0.50);
      g.beginPath(); g.moveTo(X(0.10), Y(0.50)); g.lineTo(X(0.17), Y(0.92)); g.lineTo(X(0.24), Y(0.50)); g.closePath(); g.fill();
      g.fillRect(X(0.26), Y(0.30), s * 0.30, s * 0.30);
      g.beginPath(); g.moveTo(X(0.26), Y(0.30)); g.lineTo(X(0.41), Y(0.52)); g.lineTo(X(0.56), Y(0.30)); g.closePath(); g.fill();
      const wx = X(0.78), wy = Y(0.30), wr = s * 0.22;
      g.lineWidth = Math.max(1.5, s * 0.015);
      g.beginPath(); g.arc(wx, wy, wr, 0, Math.PI * 2); g.stroke();
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4;
        g.beginPath(); g.moveTo(wx, wy); g.lineTo(wx + Math.cos(a) * wr, wy + Math.sin(a) * wr); g.stroke();
      }
      g.beginPath(); g.moveTo(wx - wr * 0.7, baseY); g.lineTo(wx, wy); g.lineTo(wx + wr * 0.7, baseY); g.stroke();
    } else if (kind === 'berlin') {
      // Brandenburg Gate + TV tower sphere
      g.fillRect(X(0.08), Y(0.40), s * 0.50, s * 0.40);
      for (let i = 0; i < 5; i++) g.fillRect(X(0.11 + i * 0.095), Y(0.40), s * 0.05, s * 0.30);
      g.fillRect(X(0.08), Y(0.46), s * 0.50, s * 0.04);
      g.fillRect(X(0.80), Y(0.10), s * 0.03, s * 0.90);
      g.beginPath(); g.arc(X(0.815), Y(0.62), s * 0.09, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(X(0.815), Y(0.86), s * 0.05, 0, Math.PI * 2); g.fill();
    } else if (kind === 'paris') {
      // Eiffel Tower
      g.lineWidth = Math.max(2, s * 0.03);
      g.beginPath();
      g.moveTo(X(0.30), Y(0)); g.quadraticCurveTo(X(0.46), Y(0.45), X(0.485), Y(0.95));
      g.moveTo(X(0.70), Y(0)); g.quadraticCurveTo(X(0.54), Y(0.45), X(0.515), Y(0.95));
      g.stroke();
      g.fillRect(X(0.34), Y(0.30), s * 0.32, s * 0.03);
      g.fillRect(X(0.42), Y(0.58), s * 0.16, s * 0.03);
      g.beginPath(); g.moveTo(X(0.36), Y(0.30)); g.quadraticCurveTo(X(0.50), Y(0.10), X(0.64), Y(0.30)); g.stroke();
      g.fillRect(X(0.49), Y(0.95), s * 0.02, s * 0.05);
    } else if (kind === 'calais') {
      // Port: ferry hull + crane legs
      g.fillRect(X(0.10), Y(0.22), s * 0.55, s * 0.16);
      g.fillRect(X(0.16), Y(0.34), s * 0.40, s * 0.08);
      g.fillRect(X(0.30), Y(0.44), s * 0.12, s * 0.06);
      g.lineWidth = Math.max(1.5, s * 0.02);
      g.beginPath();
      g.moveTo(X(0.72), Y(0)); g.lineTo(X(0.78), Y(0.55)); g.lineTo(X(0.92), Y(0.55));
      g.moveTo(X(0.85), Y(0)); g.lineTo(X(0.85), Y(0.55));
      g.moveTo(X(0.78), Y(0.50)); g.lineTo(X(0.70), Y(0.30));
      g.stroke();
    } else if (kind === 'dover') {
      // White cliffs + castle towers
      g.beginPath();
      g.moveTo(X(0.05), Y(0)); g.lineTo(X(0.15), Y(0.55)); g.lineTo(X(0.30), Y(0.62));
      g.lineTo(X(0.45), Y(0.40)); g.lineTo(X(0.60), Y(0.30)); g.lineTo(X(0.80), Y(0.18)); g.lineTo(X(0.95), Y(0));
      g.closePath(); g.fill();
      g.fillRect(X(0.30), Y(0.62), s * 0.06, s * 0.14);
      g.fillRect(X(0.40), Y(0.58), s * 0.06, s * 0.18);
      g.beginPath(); g.moveTo(X(0.30), Y(0.76)); g.lineTo(X(0.33), Y(0.86)); g.lineTo(X(0.36), Y(0.76)); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(X(0.40), Y(0.76)); g.lineTo(X(0.43), Y(0.88)); g.lineTo(X(0.46), Y(0.76)); g.closePath(); g.fill();
    } else if (kind === 'london') {
      // Big Ben + London Eye
      g.fillRect(X(0.14), Y(0.62), s * 0.09, s * 0.62);
      g.beginPath(); g.moveTo(X(0.14), Y(0.62)); g.lineTo(X(0.185), Y(0.82)); g.lineTo(X(0.23), Y(0.62)); g.closePath(); g.fill();
      g.beginPath(); g.arc(X(0.185), Y(0.52), s * 0.035, 0, Math.PI * 2); g.fill();
      const wx = X(0.62), wy = Y(0.34), wr = s * 0.26;
      g.lineWidth = Math.max(1.5, s * 0.015);
      g.beginPath(); g.arc(wx, wy, wr, 0, Math.PI * 2); g.stroke();
      for (let i = 0; i < 10; i++) {
        const a = i * Math.PI / 5;
        g.beginPath(); g.moveTo(wx, wy); g.lineTo(wx + Math.cos(a) * wr, wy + Math.sin(a) * wr); g.stroke();
      }
      g.beginPath(); g.moveTo(wx - wr * 0.6, baseY); g.lineTo(wx, wy); g.lineTo(wx + wr * 0.6, baseY); g.stroke();
    } else if (kind === 'wimbledon') {
      // Tennis centre: net + trophy on a pedestal
      g.fillRect(X(0.42), Y(0.10), s * 0.16, s * 0.10);
      g.beginPath(); g.moveTo(X(0.38), Y(0.42)); g.quadraticCurveTo(X(0.38), Y(0.20), X(0.46), Y(0.20));
      g.lineTo(X(0.54), Y(0.20)); g.quadraticCurveTo(X(0.62), Y(0.20), X(0.62), Y(0.42));
      g.closePath(); g.fill();
      g.fillRect(X(0.485), Y(0.42), s * 0.03, s * 0.08);
      g.fillRect(X(0.44), Y(0.50), s * 0.12, s * 0.03);
      g.lineWidth = Math.max(1.5, s * 0.012);
      for (let i = 0; i <= 8; i++) {
        const nx = X(0.08 + i * 0.105);
        g.beginPath(); g.moveTo(nx, Y(0)); g.lineTo(nx, Y(0.14)); g.stroke();
      }
      g.beginPath(); g.moveTo(X(0.08), Y(0.14)); g.lineTo(X(0.92), Y(0.14)); g.stroke();
    }
    g.restore();
  }

  // Deterministic 0..1 hash from an integer. Building heights/widths come from
  // the building's INDEX, never from its screen x - that was the old skyline
  // vibration bug (scrolling re-rolled every height through sin(screenX)).
  function hash01(n) {
    let h = (n * 374761393 + 668265263) | 0;
    h = (h ^ (h >>> 13)) | 0;
    h = (h * 1274126177) | 0;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  // December (or the 'winter' cheat) puts the whole road trip under snow.
  function winterOn() { return typeof WINTER_MODE !== 'undefined' && !!WINTER_MODE; }

  // Generic city skyline strip behind the landmarks. Building i sits at
  // x = i*spacing - offset and keeps a stable height, width and roof shape
  // from its index hash, so scrolling never makes the skyline vibrate.
  // Widths, heights and roofs vary per building; winter adds snow caps.
  function drawSkylineStrip(g, y, hgt, color, offset, spacing, winter) {
    const first = Math.floor(offset / spacing);
    const count = Math.ceil(W / spacing) + 2;
    for (let k = 0; k <= count; k++) {
      const i = first + k;
      const x = i * spacing - offset;
      if (x > W + spacing) break;
      const h1 = hash01(i), h2 = hash01(i * 7 + 13), h3 = hash01(i * 31 + 7);
      const bw = spacing * (0.42 + 0.38 * h2);
      const bh = hgt * (0.30 + 0.70 * h1);
      const top = y - bh;
      g.fillStyle = color;
      g.fillRect(x, top, bw, bh);
      // rooftop variety: antenna, water tank or a stepped crown
      if (h3 < 0.30) {
        g.fillRect(x + bw * 0.5 - 1, top - bh * 0.20, 2, bh * 0.20);
      } else if (h3 < 0.55) {
        g.fillRect(x + bw * 0.18, top - 4, bw * 0.26, 4);
      } else if (h3 < 0.75) {
        g.fillRect(x + bw * 0.12, top - 3, bw * 0.76, 3);
      }
      if (winter) {
        g.fillStyle = 'rgba(244,248,252,0.95)';
        g.fillRect(x - 1, top - 2, bw + 2, 3);
      }
    }
  }

  // ---------------- Roadside scenery (trees, animals, flowers, snow) --------
  // Items live on the grass beside the road, are drawn far-to-near, clipped
  // behind hill crests via the drawn[] flags, and get a minimum-size gate so
  // nothing tiny is drawn over the horizon landmark.
  function drawSceneryTree(g, px, py, h, kind, winter) {
    if (h < 2.5) return;
    const trunkW = Math.max(1, h * 0.13);
    g.fillStyle = winter ? '#5d4a37' : '#6d4c2f';
    g.fillRect(px - trunkW / 2, py - h * 0.42, trunkW, h * 0.42);
    if (kind === 1) {
      // pine: three stacked triangles
      g.fillStyle = winter ? '#2f5d3a' : '#2e7d32';
      for (let t = 0; t < 3; t++) {
        const ty = py - h * (0.34 + t * 0.24);
        const tw = h * (0.44 - t * 0.11);
        g.beginPath();
        g.moveTo(px - tw, ty); g.lineTo(px + tw, ty); g.lineTo(px, ty - h * 0.32);
        g.closePath(); g.fill();
        if (winter) {
          g.fillStyle = 'rgba(255,255,255,0.85)';
          g.fillRect(px - tw * 0.65, ty - 2, tw * 1.3, 2);
          g.fillStyle = '#2f5d3a';
        }
      }
    } else if (kind === 2) {
      // bush: one low blob
      g.fillStyle = winter ? '#5d7a5f' : '#43a047';
      g.beginPath(); g.ellipse(px, py - h * 0.32, h * 0.52, h * 0.32, 0, 0, Math.PI * 2); g.fill();
      if (winter) {
        g.fillStyle = 'rgba(255,255,255,0.8)';
        g.beginPath(); g.ellipse(px, py - h * 0.50, h * 0.36, h * 0.14, 0, 0, Math.PI * 2); g.fill();
      }
    } else {
      // round crown: three overlapping blobs
      g.fillStyle = winter ? '#6d8a6f' : '#388e3c';
      g.beginPath(); g.arc(px - h * 0.15, py - h * 0.60, h * 0.30, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(px + h * 0.17, py - h * 0.54, h * 0.26, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(px, py - h * 0.78, h * 0.24, 0, Math.PI * 2); g.fill();
      if (winter) {
        g.fillStyle = 'rgba(255,255,255,0.8)';
        g.beginPath(); g.arc(px - h * 0.05, py - h * 0.92, h * 0.13, 0, Math.PI * 2); g.fill();
      }
    }
  }

  function drawSceneryFlowers(g, px, py, s, seed, winter) {
    if (s < 1.5) return;
    const cols = ['#e74c3c', '#f1c40f', '#e84393', '#fd79a8'];
    for (let f = 0; f < 3; f++) {
      const fx = px + (f - 1) * s * 0.55;
      const fh = s * (0.55 + 0.25 * hash01(seed + f));
      g.strokeStyle = winter ? '#4e6b52' : '#2e7d32';
      g.lineWidth = Math.max(1, s * 0.09);
      g.beginPath(); g.moveTo(fx, py); g.lineTo(fx, py - fh); g.stroke();
      g.fillStyle = winter ? 'rgba(255,255,255,0.9)' : cols[(seed + f) % cols.length];
      g.beginPath(); g.arc(fx, py - fh, Math.max(1, s * 0.14), 0, Math.PI * 2); g.fill();
    }
  }

  function drawSceneryAnimal(g, px, py, s, kind, t) {
    if (s < 1.5) return;
    if (kind === 2) {
      // bird: bobbing V wings
      const bob = Math.sin(t * 3 + px * 0.05) * s * 0.3;
      g.strokeStyle = '#37474f';
      g.lineWidth = Math.max(1, s * 0.10);
      g.beginPath();
      g.moveTo(px - s * 0.5, py - s * 0.7 + bob);
      g.quadraticCurveTo(px, py - s * 0.25 + bob, px + s * 0.5, py - s * 0.7 + bob);
      g.stroke();
      return;
    }
    if (kind === 0) {
      // sheep: fluffy body, dark head and legs
      g.fillStyle = '#f5f6fa';
      g.beginPath(); g.ellipse(px, py - s * 0.55, s * 0.55, s * 0.40, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#2d3436';
      g.beginPath(); g.arc(px + s * 0.50, py - s * 0.78, s * 0.17, 0, Math.PI * 2); g.fill();
      g.fillRect(px - s * 0.32, py - s * 0.22, s * 0.09, s * 0.22);
      g.fillRect(px + s * 0.20, py - s * 0.22, s * 0.09, s * 0.22);
    } else {
      // rabbit: body, head, two ears
      g.fillStyle = '#cbb79a';
      g.beginPath(); g.ellipse(px, py - s * 0.34, s * 0.40, s * 0.30, 0, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(px + s * 0.34, py - s * 0.56, s * 0.16, 0, Math.PI * 2); g.fill();
      g.fillRect(px + s * 0.26, py - s * 0.98, s * 0.08, s * 0.38);
      g.fillRect(px + s * 0.40, py - s * 0.98, s * 0.08, s * 0.38);
    }
  }

  function drawSceneryReindeer(g, px, py, s) {
    if (s < 1.5) return;
    g.fillStyle = '#7a5230';
    g.beginPath(); g.ellipse(px, py - s * 0.60, s * 0.50, s * 0.32, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#5d4022';
    g.beginPath(); g.arc(px + s * 0.46, py - s * 0.86, s * 0.17, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#3e2723';
    g.lineWidth = Math.max(1, s * 0.07);
    g.beginPath();
    g.moveTo(px + s * 0.40, py - s * 1.00); g.lineTo(px + s * 0.24, py - s * 1.36);
    g.moveTo(px + s * 0.32, py - s * 1.18); g.lineTo(px + s * 0.14, py - s * 1.26);
    g.moveTo(px + s * 0.52, py - s * 1.00); g.lineTo(px + s * 0.64, py - s * 1.36);
    g.moveTo(px + s * 0.58, py - s * 1.18); g.lineTo(px + s * 0.74, py - s * 1.26);
    g.stroke();
    g.strokeStyle = '#5d4022';
    g.lineWidth = Math.max(1, s * 0.09);
    g.beginPath();
    g.moveTo(px - s * 0.30, py - s * 0.30); g.lineTo(px - s * 0.30, py);
    g.moveTo(px + s * 0.26, py - s * 0.30); g.lineTo(px + s * 0.26, py);
    g.stroke();
  }

  // Per-leg roadside flavour: [treeKind, animalKind, flowers?]. Trees are wide
  // and chunky (the old thin-sprite complaint), kinds/spacing vary per leg and
  // per slot so nothing looks stamped from the same mould.
  const LEG_SCENERY = [
    { tree: 0, animal: 0, flowers: true },   // Szeged -> Budapest: pines + sheep
    { tree: 1, animal: 1, flowers: true },   // Budapest -> Vienna: round + rabbits
    { tree: 0, animal: 2, flowers: false },  // Vienna -> Berlin: pines + birds
    { tree: 1, animal: 0, flowers: true },   // Berlin -> Paris: round + sheep
    { tree: 0, animal: 1, flowers: false },  // Paris -> Calais: pines + rabbits
    { tree: 1, animal: 2, flowers: false },  // the Channel (unused, cinematic)
    { tree: 0, animal: 0, flowers: true },   // Dover -> London: pines + sheep
    { tree: 1, animal: 1, flowers: true }    // London -> Wimbledon: round + rabbits
  ];

  // Draw every roadside item for the current view, far to near. base is the
  // camera segment index; items clip behind hill crests through drawn[].
  function drawRoadScenery(g, st, base, winter) {
    const t = st.clockMs * 0.001;
    for (let n = DRAW_DIST - 1; n >= 0; n--) {
      if (!st._drawn[n]) continue;
      const i = base + n;
      const y1 = st._segY[n], w1 = st._segW[n], x1 = st._segX[n], s = st._segS[n];
      if (y1 > H + 30 || y1 < -20) continue;
      const flavour = LEG_SCENERY[Math.min(st.leg, LEG_SCENERY.length - 1)];
      for (let k = 0; k < 3; k++) {
        const h1 = hash01(i * 91 + k * 37 + 11);
        const h2 = hash01(i * 57 + k * 131 + 29);
        if (h1 > 0.40) continue; // ~40% of the slots carry something
        const side = h2 < 0.5 ? -1 : 1;
        const off = 1.30 + h1 * 1.7;               // just outside the rumble strip
        const px = x1 + side * off * w1;
        if (px < -80 || px > W + 80) continue;
        const scale = s * (W / 2) * 30;            // world unit -> px at this depth
        if (scale < 2) continue;                   // too small: skip (keeps the landmark clear)
        const pick = hash01(i * 13 + k * 71 + 5);
        if (winter) {
          // winter: mostly snow-capped pines, a few reindeer on the grass
          if (pick < 0.72) drawSceneryTree(g, px, y1, scale * (1.6 + h2 * 1.4), 1, true);
          else if (pick < 0.88) drawSceneryReindeer(g, px, y1, scale * 0.9);
          else drawSceneryFlowers(g, px, y1, scale * 0.5, i * 3 + k, true);
        } else if (flavour.flowers && pick < 0.22) {
          drawSceneryFlowers(g, px, y1, scale * 0.5, i * 3 + k, false);
        } else if (pick < 0.55) {
          drawSceneryTree(g, px, y1, scale * (1.5 + h2 * 1.5), flavour.tree, false);
          // a second, smaller tree of the other kind nearby for variety
          if (h1 < 0.18) drawSceneryTree(g, px + side * scale * 0.9, y1, scale * (0.9 + h2), 1 - flavour.tree, false);
        } else if (pick < 0.75) {
          drawSceneryTree(g, px, y1, scale * (1.5 + h2 * 1.5), flavour.tree, false);
        } else {
          drawSceneryAnimal(g, px, y1, scale * 0.8, flavour.animal, t);
        }
      }
    }
  }

  // Boost feedback: white speed streaks rushing past the camera edges.
  function drawSpeedLines(g, st) {
    g.save();
    g.strokeStyle = 'rgba(255,255,255,0.55)';
    g.lineWidth = 2;
    const cx = W / 2, cy = H * 0.55;
    for (let i = 0; i < 22; i++) {
      const a = hash01(i * 17 + 3) * Math.PI * 2;
      const ph = ((st.clockMs * 0.004 + hash01(i * 31 + 7)) % 1);
      const r0 = (0.25 + ph * 0.85) * Math.max(W, H) * 0.6;
      const r1 = r0 + 30 + ph * 90;
      g.globalAlpha = 0.5 * (1 - ph);
      g.beginPath();
      g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      g.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      g.stroke();
    }
    g.restore();
  }

  // ---------------- The Dacia Duster (rear view) ----------------
  // Exhaust flame: a flickering teardrop trailing down-screen from a rear
  // tyre position while the boost burst is active (drawn in car space).
  function drawBoostFlame(g, x, y, w, len) {
    const grad = g.createLinearGradient(x, y, x, y + len);
    grad.addColorStop(0, 'rgba(255,255,255,0.95)');
    grad.addColorStop(0.35, 'rgba(255,214,110,0.9)');
    grad.addColorStop(0.75, 'rgba(255,138,40,0.7)');
    grad.addColorStop(1, 'rgba(255,80,20,0)');
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(x - w, y);
    g.quadraticCurveTo(x - w * 0.6, y + len * 0.55, x, y + len);
    g.quadraticCurveTo(x + w * 0.6, y + len * 0.55, x + w, y);
    g.closePath();
    g.fill();
  }

  function drawDuster(g, cx, cy, scale, spin, t, boost) {
    g.save();
    g.translate(cx, cy);
    if (spin) g.rotate(spin);
    g.scale(scale, scale);
    // ground shadow
    g.fillStyle = 'rgba(0,0,0,0.30)';
    g.beginPath(); g.ellipse(0, 26, 62, 9, 0, 0, Math.PI * 2); g.fill();
    // wheels
    g.fillStyle = '#1a1a1a';
    g.fillRect(-52, 8, 14, 20); g.fillRect(38, 8, 14, 20);
    // body
    const grad = g.createLinearGradient(0, -30, 0, 26);
    grad.addColorStop(0, '#8e9aaf'); grad.addColorStop(0.5, '#5c6b80'); grad.addColorStop(1, '#41506b');
    g.fillStyle = grad;
    if (g.roundRect) { g.beginPath(); g.roundRect(-56, -18, 112, 44, 8); g.fill(); }
    else g.fillRect(-56, -18, 112, 44);
    // cabin + rear window
    g.fillStyle = '#41506b';
    if (g.roundRect) { g.beginPath(); g.roundRect(-44, -44, 88, 30, 7); g.fill(); }
    else g.fillRect(-44, -44, 88, 30);
    g.fillStyle = '#aed6f1';
    if (g.roundRect) { g.beginPath(); g.roundRect(-36, -40, 72, 20, 5); g.fill(); }
    else g.fillRect(-36, -40, 72, 20);
    // roof rails
    g.fillStyle = '#2f3a4d';
    g.fillRect(-42, -48, 84, 4);
    // tail lights
    const blink = 0.75 + 0.25 * Math.sin(t * 0.01);
    g.fillStyle = 'rgba(231,76,60,' + blink.toFixed(2) + ')';
    g.fillRect(-54, -8, 10, 12); g.fillRect(44, -8, 10, 12);
    // bumper + plate
    g.fillStyle = '#2f3a4d';
    g.fillRect(-56, 16, 112, 8);
    g.fillStyle = '#f5f6fa';
    g.fillRect(-16, 4, 32, 10);
    g.fillStyle = '#2f3a4d';
    g.font = 'bold 8px sans-serif';
    g.textAlign = 'center';
    g.fillText('CSIGA', 0, 12);
    // Boost burst: exhaust flames under the two rear wheels + ground glow.
    if (boost) {
      const flick = 0.7 + 0.3 * Math.abs(Math.sin(t * 47) * Math.sin(t * 63));
      g.globalCompositeOperation = 'lighter';
      const glow = g.createRadialGradient(0, 26, 2, 0, 26, 48);
      glow.addColorStop(0, 'rgba(255,190,80,0.5)');
      glow.addColorStop(1, 'rgba(255,120,30,0)');
      g.fillStyle = glow;
      g.beginPath(); g.ellipse(0, 26, 48, 16, 0, 0, Math.PI * 2); g.fill();
      drawBoostFlame(g, -45, 26, 7, (36 + 10 * Math.sin(t * 51)) * flick);
      drawBoostFlame(g, 45, 26, 7, (32 + 12 * Math.sin(t * 59)) * flick);
      g.globalCompositeOperation = 'source-over';
    }
    g.restore();
    // 'duster' label above the car so players know what it is
    g.save();
    g.fillStyle = 'rgba(255,255,255,0.92)';
    g.font = 'bold 13px sans-serif';
    g.textAlign = 'center';
    g.fillText('duster', cx, cy - 58 * scale);
    g.restore();
  }

  // ---------------- Traffic cars ----------------
  function makeTrafficCar(rng) {
    const type = rng() < 0.15 ? 'truck' : (rng() < 0.35 ? 'van' : 'sedan');
    const colors = ['#e74c3c', '#3498db', '#f1c40f', '#9b59b6', '#1abc9c', '#e67e22', '#dfe6e9', '#2d3436'];
    return {
      type: type,
      color: colors[Math.floor(rng() * colors.length)],
      lane: LANES[Math.floor(rng() * LANES.length)],
      speed: type === 'truck' ? 3200 + rng() * 1200 : 4200 + rng() * 2600,
      wobble: rng() * Math.PI * 2,
      dead: false
    };
  }

  // Rounded speech bubble with a tail pointing down at the car, drawn in
  // screen space so the text stays readable regardless of the car's scale.
  function drawSpeechBubble(g, x, y, text, scale, tint, alpha, tailDir) {
    g.save();
    g.globalAlpha = Math.max(0, Math.min(1, alpha));
    const fs = Math.max(11, Math.min(20, Math.round(11 * scale + 6)));
    g.font = 'bold ' + fs + 'px sans-serif';
    const tw = g.measureText(text).width;
    const pw = tw + fs * 1.3, ph = fs * 1.85;
    const bx = Math.max(pw / 2 + 6, Math.min(W - pw / 2 - 6, x));
    const by = Math.max(ph + 26, y);
    // tail first; the bubble fill then covers its top edge
    g.fillStyle = tint;
    g.strokeStyle = 'rgba(40,50,70,0.85)';
    g.lineWidth = 1.5;
    g.beginPath();
    if (tailDir === 'left') {
      // tail aims down-left, back at the speaker (used by Monique's grumbles)
      g.moveTo(bx - pw / 2 + 4, by - 5); g.lineTo(bx - pw / 2 + 16, by - 5); g.lineTo(bx - pw / 2 - 8, by + 8);
    } else {
      g.moveTo(bx - 6, by - 3); g.lineTo(bx + 6, by - 3); g.lineTo(bx - 2, by + 9);
    }
    g.closePath(); g.fill(); g.stroke();
    if (g.roundRect) { g.beginPath(); g.roundRect(bx - pw / 2, by - ph, pw, ph, ph / 2.6); g.fill(); g.stroke(); }
    else { g.fillRect(bx - pw / 2, by - ph, pw, ph); g.strokeRect(bx - pw / 2, by - ph, pw, ph); }
    g.fillStyle = '#2c3e50';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, bx, by - ph / 2 + 1);
    g.restore();
  }

  // ---------------- Monique's mood-o-meter ----------------
  // A half-circle gauge (red = angry at the left, yellow = neutral at the top,
  // green = happy at the right) wrapped around Monique's face. The knob angle
  // and every facial feature are interpolated continuously from st.mood
  // (-1..+1), never stepped.
  function moodArcColor(t) {
    const red = [231, 76, 60], yellow = [241, 196, 15], green = [46, 204, 113];
    let a, b, k;
    if (t < 0.5) { a = red; b = yellow; k = t / 0.5; }
    else { a = yellow; b = green; k = (t - 0.5) / 0.5; }
    return 'rgb(' + Math.round(a[0] + (b[0] - a[0]) * k) + ',' +
      Math.round(a[1] + (b[1] - a[1]) * k) + ',' +
      Math.round(a[2] + (b[2] - a[2]) * k) + ')';
  }

  function moodMeterLayout() {
    const R = Math.max(20, Math.min(32, H * 0.05));  // gauge radius
    const fR = R * 0.62;                             // face radius
    const pw = 2 * R + 16;
    const arcCy = 15 + R;                            // gauge baseline y
    const ph = arcCy + fR * 1.7;
    return { R: R, fR: fR, pw: pw, ph: ph, cx: 8 + pw / 2, arcCy: arcCy };
  }

  function drawMoodMeter(g, st) {
    const L = moodMeterLayout();
    const mood = Math.max(-1, Math.min(1, st.mood));
    const flash = st.moodFlash > 0;
    g.save();
    // panel background - reddens briefly after a crash
    g.fillStyle = flash ? 'rgba(120,32,26,0.72)' : 'rgba(20,26,40,0.65)';
    if (g.roundRect) { g.beginPath(); g.roundRect(8, 8, L.pw, L.ph, 8); g.fill(); }
    else g.fillRect(8, 8, L.pw, L.ph);

    // half-circle gauge: gradient segments red -> yellow -> green
    const segs = 24;
    g.lineWidth = Math.max(5, L.R * 0.24);
    g.lineCap = 'butt';
    for (let i = 0; i < segs; i++) {
      const t0 = i / segs, t1 = (i + 1) / segs;
      g.strokeStyle = moodArcColor((t0 + t1) / 2);
      g.beginPath();
      g.arc(L.cx, L.arcCy, L.R, Math.PI * (1 + t0), Math.PI * (1 + t1) + 0.03);
      g.stroke();
    }

    // mood knob sliding on the arc: left = angry, top = neutral, right = happy
    const ka = Math.PI * (1.5 + mood / 2);
    const kx = L.cx + L.R * Math.cos(ka), ky = L.arcCy + L.R * Math.sin(ka);
    g.beginPath(); g.arc(kx, ky, Math.max(4.5, L.R * 0.17), 0, Math.PI * 2);
    g.fillStyle = '#ffffff'; g.fill();
    g.lineWidth = 2; g.strokeStyle = 'rgba(20,26,40,0.8)'; g.stroke();

    // Monique's face - expression interpolated continuously from the mood
    const jx = flash ? Math.sin(st.clockMs * 0.09) * 2 : 0;
    const fx = L.cx + jx, fy = L.arcCy + L.fR * 0.35, fR = L.fR;
    // long hair behind the face, plus side locks
    g.fillStyle = MONIQUE_HAIR;
    g.beginPath(); g.ellipse(fx, fy - fR * 0.12, fR * 1.14, fR * 1.18, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.ellipse(fx - fR * 0.92, fy + fR * 0.55, fR * 0.34, fR * 0.75, 0.15, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.ellipse(fx + fR * 0.92, fy + fR * 0.55, fR * 0.34, fR * 0.75, -0.15, 0, Math.PI * 2); g.fill();
    // face
    g.beginPath(); g.arc(fx, fy, fR, 0, Math.PI * 2);
    g.fillStyle = MONIQUE_SKIN; g.fill();
    // fringe: upper half-ellipse hair cap over the forehead
    g.beginPath(); g.ellipse(fx, fy - fR * 0.42, fR * 1.0, fR * 0.6, 0, Math.PI, Math.PI * 2); g.fill();
    // eyes: happy squints them, angry widens them (continuous squish)
    const squish = 1 - 0.3 * Math.max(0, mood) + 0.2 * Math.max(0, -mood);
    const ex = fR * 0.38, ey = fy - fR * 0.02;
    for (const s of [-1, 1]) {
      g.beginPath();
      g.ellipse(fx + s * ex, ey, fR * 0.19, fR * 0.19 * squish, 0, 0, Math.PI * 2);
      g.fillStyle = '#ffffff'; g.fill();
      g.beginPath();
      g.arc(fx + s * ex, ey + fR * 0.02, fR * 0.09, 0, Math.PI * 2);
      g.fillStyle = '#2b1d12'; g.fill();
    }
    // eyebrows: inner ends drop when angry, lift when happy
    const browY = fy - fR * 0.30;
    const innerDy = -mood * fR * 0.16, outerDy = -mood * fR * 0.03;
    g.strokeStyle = MONIQUE_HAIR;
    g.lineWidth = Math.max(2, fR * 0.12);
    g.lineCap = 'round';
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(fx + s * fR * 0.58, browY + outerDy);
      g.quadraticCurveTo(fx + s * fR * 0.37, browY + (innerDy + outerDy) / 2 - fR * 0.05, fx + s * fR * 0.16, browY + innerDy);
      g.stroke();
    }
    // mouth: bowl-shaped smile when happy, inverted bowl when angry
    const mouthY = fy + fR * 0.44;
    const cornerDy = -mood * fR * 0.06;
    g.strokeStyle = '#a04030';
    g.lineWidth = Math.max(2, fR * 0.11);
    g.beginPath();
    g.moveTo(fx - fR * 0.30, mouthY + cornerDy);
    g.quadraticCurveTo(fx, mouthY + mood * fR * 0.30, fx + fR * 0.30, mouthY + cornerDy);
    g.stroke();
    // happy blush fades in with the mood
    const blush = Math.max(0, mood) * 0.45;
    if (blush > 0.02) {
      g.fillStyle = 'rgba(232,110,110,' + blush.toFixed(3) + ')';
      for (const s of [-1, 1]) {
        g.beginPath(); g.arc(fx + s * fR * 0.55, fy + fR * 0.20, fR * 0.16, 0, Math.PI * 2); g.fill();
      }
    }
    g.restore();
  }

  // Monique's grumbling speech bubble: appears beside the mood-o-meter while
  // she is in a bad mood, tail pointing back at her portrait in the panel.
  function drawMoodBubble(g, st) {
    if (st.moodBubbleT <= 0 || !st.moodBubbleText) return;
    // fade in over 0.3s, fade out over the last 0.6s of the episode
    const alpha = Math.min(1, (st.moodBubbleDur - st.moodBubbleT) / 0.3, st.moodBubbleT / 0.6);
    if (alpha <= 0) return;
    const L = moodMeterLayout();
    const scale = Math.max(0.9, Math.min(1.3, H / 600));
    const fs = Math.max(11, Math.min(20, Math.round(11 * scale + 6)));
    g.save();
    g.font = 'bold ' + fs + 'px sans-serif';
    const bw = g.measureText(st.moodBubbleText).width + fs * 1.3;
    g.restore();
    // bubble sits just right of the meter panel; the left-pointing tail
    // aims back at her face inside the panel
    const bx = 8 + L.pw + 10 + bw / 2;
    const by = 8 + L.ph * 0.62 + 8;
    drawSpeechBubble(g, bx, by, st.moodBubbleText, scale, 'rgba(255,235,238,0.95)', alpha, 'left');
  }

  function drawTrafficCarRear(g, cx, cy, scale, car, t) {
    g.save();
    g.translate(cx, cy);
    g.scale(scale, scale);
    const w = car.type === 'truck' ? 60 : (car.type === 'van' ? 52 : 48);
    const h = car.type === 'truck' ? 66 : (car.type === 'van' ? 46 : 34);
    g.fillStyle = 'rgba(0,0,0,0.28)';
    g.beginPath(); g.ellipse(0, 4, w * 0.62, 7, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#1a1a1a';
    g.fillRect(-w / 2 - 3, -6, 8, 12); g.fillRect(w / 2 - 5, -6, 8, 12);
    g.fillStyle = car.color;
    if (g.roundRect) { g.beginPath(); g.roundRect(-w / 2, -h, w, h, 6); g.fill(); }
    else g.fillRect(-w / 2, -h, w, h);
    if (car.type !== 'truck') {
      g.fillStyle = '#aed6f1';
      if (g.roundRect) { g.beginPath(); g.roundRect(-w / 2 + 7, -h + 5, w - 14, h * 0.36, 4); g.fill(); }
      else g.fillRect(-w / 2 + 7, -h + 5, w - 14, h * 0.36);
    } else {
      g.fillStyle = 'rgba(255,255,255,0.25)';
      g.fillRect(-w / 2 + 4, -h + 6, w - 8, h - 12);
    }
    g.fillStyle = '#c0392b';
    g.fillRect(-w / 2 + 3, -10, 7, 6); g.fillRect(w / 2 - 10, -10, 7, 6);
    // Event extras: an angry driver leaning out (rage) or a polite wave (yield)
    if (car.event === 'rage' && car.shoutT > 0) {
      const dir = car.leanDir || 1;
      g.save();
      g.translate(dir * (w / 2 - 5), -h + 8);
      g.rotate(dir * 0.45);
      g.fillStyle = car.color;
      g.fillRect(-4, -2, 8, 12);
      g.fillStyle = '#f1c27d';
      g.beginPath(); g.arc(0, -7, 5, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#6d4a2f';
      g.lineWidth = 1.4;
      g.beginPath(); g.moveTo(-4.5, -10.5); g.lineTo(-1, -9); g.moveTo(4.5, -10.5); g.lineTo(1, -9); g.stroke();
      g.fillStyle = '#7a1f1f';
      g.beginPath(); g.ellipse(0, -4.5, 2, 2.6, 0, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#f1c27d';
      g.lineWidth = 3;
      g.beginPath(); g.moveTo(0, 0); g.lineTo(dir * 9, -7 + Math.sin(t * 14) * 2.5); g.stroke();
      g.restore();
    } else if (car.event === 'yield' && car.yieldT > 0) {
      const dir = car.waveDir || 1;
      g.save();
      g.translate(dir * (w / 2 - 5), -h + 8);
      g.fillStyle = '#f1c27d';
      g.beginPath(); g.arc(0, -6, 4.5, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#f1c27d';
      g.lineWidth = 3;
      g.beginPath(); g.moveTo(0, -1); g.lineTo(dir * 8, -9 + Math.sin(t * 10) * 3); g.stroke();
      g.restore();
    }
    g.restore();
    // Speech bubbles are drawn in screen space so the text size is
    // independent of the car's projected scale.
    const shoutT = car.event === 'rage' ? car.shoutT : (car.event === 'yield' ? car.yieldT : 0);
    if (shoutT > 0 && scale > 0.45) {
      const text = car.event === 'rage' ? car.shoutText : car.yieldText;
      const tint = car.event === 'rage' ? '#ffe9a8' : '#e3f6ff';
      const fade = Math.min(1, shoutT / 0.4);
      drawSpeechBubble(g, cx, cy - h * scale - 10, text, scale, tint, fade);
    }
  }

  // ---------------- Pseudo-3D projection (OutRun style) ----------------
  // scale = depth / z; screen pos = centre + scale * (world - camera) * half.
  function projectPoint(worldX, worldY, worldZ, camX, camY, camZ) {
    const dz = worldZ - camZ;
    const scale = CAM_DEPTH / Math.max(0.0001, Math.abs(dz));
    return {
      x: W / 2 + scale * (worldX - camX) * (W / 2),
      y: H / 2 - scale * (worldY - camY) * (H / 2),
      w: scale * ROAD_W * (W / 2),
      scale: scale,
      z: dz
    };
  }

  function hillY(track, i) {
    if (i < 0) return track[0].y;
    if (i >= track.length) return track[track.length - 1].y;
    return track[i].y;
  }

  function roadQuad(g, p1, p2, wScale, color) {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(p1.x - p1.w * wScale, p1.y);
    g.lineTo(p1.x + p1.w * wScale, p1.y);
    g.lineTo(p2.x + p2.w * wScale, p2.y);
    g.lineTo(p2.x - p2.w * wScale, p2.y);
    g.closePath();
    g.fill();
  }

  // Thin dashed lane marking quad centred on an offset from the road centre
  function laneDash(g, p1, off1, p2, off2, color) {
    const w1 = Math.max(1, p1.w * 0.022);
    const w2 = Math.max(1, p2.w * 0.022);
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(p1.x + off1 - w1, p1.y);
    g.lineTo(p1.x + off1 + w1, p1.y);
    g.lineTo(p2.x + off2 + w2, p2.y);
    g.lineTo(p2.x + off2 - w2, p2.y);
    g.closePath();
    g.fill();
  }

  // Per-leg scenery palettes: grass, two road tones, sky gradient
  const LEG_THEMES = [
    { grass: '#79b34a', roadA: '#6f6f6f', roadB: '#676767', skyTop: '#6db3f2', skyBot: '#d9eef7' }, // Szeged -> Budapest
    { grass: '#5f9e3e', roadA: '#6f6f6f', roadB: '#676767', skyTop: '#5fa8e8', skyBot: '#e4f1e0' }, // Budapest -> Vienna
    { grass: '#8aa64f', roadA: '#6f6f6f', roadB: '#676767', skyTop: '#79b7ec', skyBot: '#f2ecd9' }, // Vienna -> Berlin
    { grass: '#4f8f3a', roadA: '#6f6f6f', roadB: '#676767', skyTop: '#4f9fe0', skyBot: '#dce9f2' }, // Berlin -> Paris
    { grass: '#77a24d', roadA: '#6f6f6f', roadB: '#676767', skyTop: '#68aee6', skyBot: '#efe9dc' }, // Paris -> Calais
    { grass: '#5c8f45', roadA: '#6f6f6f', roadB: '#676767', skyTop: '#5c9fd8', skyBot: '#dfe9ef' }, // the Channel (cinematic only)
    { grass: '#6da24a', roadA: '#6f6f6f', roadB: '#676767', skyTop: '#64a9e4', skyBot: '#e6eef2' }, // Dover -> London
    { grass: '#74ab4c', roadA: '#6f6f6f', roadB: '#676767', skyTop: '#6fb1e8', skyBot: '#e9f2e6' }  // London -> Wimbledon
  ];

  // Road + horizon rendering. Fills st._camY/_clips/_drawn and the _seg*
  // scratch buffers for sprite occlusion.
  //
  // Two passes: FIRST every ground band, THEN every road quad on top. The old
  // one-pass version rounded the grass-band edges (Math.round) while the road
  // quads used exact floats - a far band could shave half a pixel off the near
  // band's road top edge, which read as flickering green lines across the
  // distant road. Exact float edges shared between consecutive bands + the
  // pass split remove both the green bleed and the vibration.
  function renderRoad(g, track, st) {
    const winter = winterOn();
    const theme = LEG_THEMES[Math.min(st.leg, LEG_THEMES.length - 1)];
    const grass = winter ? '#e9eef4' : theme.grass;
    // Sky (winter: cold grey-blue)
    const sky = g.createLinearGradient(0, 0, 0, Math.round(H * 0.62));
    sky.addColorStop(0, winter ? '#a7bdd2' : theme.skyTop);
    sky.addColorStop(1, winter ? '#e2eaf1' : theme.skyBot);
    g.fillStyle = sky;
    g.fillRect(0, 0, W, H);
    drawClouds(g, st);

    const base = Math.floor(st.position / SEG_LEN);
    const basePct = (st.position - base * SEG_LEN) / SEG_LEN;
    const camY = hillY(track, base) * (1 - basePct) + hillY(track, base + 1) * basePct + CAM_H;
    const camX = st.playerX * ROAD_W;
    st._camY = camY;

    // Two skyline layers at the horizon: a far hazy strip and a near darker
    // one, drifting with distance + curves at different speeds (parallax).
    const horizon = Math.round(H / 2);
    const curveNow = track[Math.min(base, track.length - 1)].curve;
    drawSkylineStrip(g, horizon + 2, H * 0.070, 'rgba(122,138,163,0.35)',
      st.position * 0.012 + curveNow * 30, Math.max(34, W / 18), winter);
    drawSkylineStrip(g, horizon + 2, H * 0.105, winter ? 'rgba(88,104,128,0.55)' : 'rgba(70,85,110,0.55)',
      st.position * 0.02 + curveNow * 60, Math.max(40, W / 14), winter);

    // Destination landmark grows as the leg nears its end
    const legStart = legStartSeg(st.leg) * SEG_LEN;
    const legLen = LEG_SEGS * SEG_LEN;
    const progress = Math.min(1, Math.max(0, (st.position - legStart) / legLen));
    if (progress > 0.78) {
      const t = (progress - 0.78) / 0.22;
      const s = H * (0.10 + 0.26 * t);
      const cx = W / 2 - curveNow * 40 * (1 - t);
      drawLandmark(g, CITIES[Math.min(st.leg + 1, CITIES.length - 1)].land, cx, horizon + 2, s, 'rgba(45,55,75,0.9)');
    }

    // --- Pass 1: project every segment (near to far, hill-clipped by maxy) ---
    const clips = st._clips;
    const drawn = st._drawn;
    let maxy = H;
    let x = 0;
    let dx = -track[Math.min(base, track.length - 1)].curve * basePct;
    for (let n = 0; n < DRAW_DIST; n++) {
      const i = base + n;
      if (i >= track.length) { drawn[n] = false; continue; }
      const seg = track[i];
      clips[n] = maxy;
      const p1 = projectPoint(0, hillY(track, i - 1), i * SEG_LEN, camX - x, camY, st.position);
      const p2 = projectPoint(0, seg.y, (i + 1) * SEG_LEN, camX - x - dx, camY, st.position);
      st._segX[n] = p1.x; st._segW[n] = p1.w; st._segY[n] = p1.y; st._segS[n] = p1.scale;
      st._segX2[n] = p2.x; st._segW2[n] = p2.w; st._segY2[n] = p2.y; st._segS2[n] = p2.scale;
      x += dx;
      dx += seg.curve;
      drawn[n] = !(p1.z <= CAM_DEPTH || p2.y >= p1.y || p2.y >= maxy);
      if (drawn[n]) maxy = p2.y;
    }

    // --- Pass 2a: ground bands, exact float edges, near to far ---
    for (let n = 0; n < DRAW_DIST; n++) {
      if (!drawn[n]) continue;
      const y1 = st._segY[n], y2 = st._segY2[n];
      g.fillStyle = grass;
      g.fillRect(0, y2, W, y1 - y2);
    }
    // Winter: soft snow patches on the roadside grass (stable per segment)
    if (winter) {
      g.fillStyle = 'rgba(255,255,255,0.55)';
      for (let n = 0; n < DRAW_DIST; n++) {
        if (!drawn[n]) continue;
        const i = base + n;
        const h = hash01(i * 17 + 3);
        if (h > 0.22) continue; // ~22% of the bands carry a patch
        const side = h < 0.11 ? -1 : 1;
        const px = st._segX[n] + side * (1.3 + h * 2.0) * st._segW[n];
        const py = st._segY[n] - (st._segY[n] - st._segY2[n]) * 0.5;
        const rw = Math.max(2, st._segW[n] * (0.45 + h * 1.2));
        g.beginPath();
        g.ellipse(px, py, rw, Math.max(1, rw * 0.16), 0, 0, Math.PI * 2);
        g.fill();
      }
    }

    // --- Pass 2b: road on top of the ground, never cut by grass ---
    for (let n = 0; n < DRAW_DIST; n++) {
      if (!drawn[n]) continue;
      const i = base + n;
      const p1 = { x: st._segX[n], y: st._segY[n], w: st._segW[n] };
      const p2 = { x: st._segX2[n], y: st._segY2[n], w: st._segW2[n] };
      const alt = Math.floor(i / 3) % 2 === 0;
      roadQuad(g, p1, p2, 1.14, alt ? '#c0392b' : '#f5f6fa');       // rumble strips
      roadQuad(g, p1, p2, 1.0, winter
        ? (alt ? '#aebccc' : '#a6b6c8')                              // icy tarmac
        : (alt ? theme.roadA : theme.roadB));                        // tarmac
      if (Math.floor(i / 4) % 2 === 0) {                             // dashed lane lines
        const lc = winter ? '#eef3f8' : '#f7f9f9';
        laneDash(g, p1, -p1.w / 3, p2, -p2.w / 3, lc);
        laneDash(g, p1, p1.w / 3, p2, p2.w / 3, lc);
      }
    }

    // Roadside scenery (trees, animals, flowers, reindeer) - after the road so
    // nothing covers it, before traffic/player so cars drive in front of it.
    drawRoadScenery(g, st, base, winter);
    // Boost streaks + winter snowfall on top of the world
    if (st.boostActive > 0) drawSpeedLines(g, st);
    if (winter) drawSnowfall(g, st);
  }

  // ---------------- Clouds ----------------
  // Deterministic drifting clouds: a pure function of drive position + clock,
  // so they parallax with the road and freeze on pause like everything else.
  function drawClouds(g, st) {
    const winter = winterOn();
    const drift = st.position * 0.005 + st.clockMs * 0.002;
    const span = W + 400;
    for (let i = 0; i < 5; i++) {
      const h1 = hash01(i * 17 + 3), h2 = hash01(i * 29 + 11);
      const cx = ((h1 * span + drift * (0.6 + h2 * 0.8)) % span) - 200;
      const cy = H * (0.07 + h2 * 0.20);
      const s = 24 + h1 * 28;
      g.fillStyle = winter ? 'rgba(242,246,250,0.9)' : 'rgba(255,255,255,0.82)';
      g.beginPath(); g.ellipse(cx, cy, s * 1.6, s * 0.6, 0, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.ellipse(cx - s * 0.9, cy + s * 0.2, s * 0.85, s * 0.48, 0, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.ellipse(cx + s * 0.95, cy + s * 0.18, s * 0.95, s * 0.52, 0, 0, Math.PI * 2); g.fill();
    }
  }

  // ---------------- Winter snowfall (driving view) ----------------
  // Deterministic flakes: position is a pure function of the engine clock, so
  // the fall freezes automatically while paused and needs no per-frame state.
  function drawSnowfall(g, st) {
    const t = st.clockMs * 0.001;
    g.save();
    g.fillStyle = 'rgba(255,255,255,0.85)';
    for (let f = 0; f < SNOW_COUNT; f++) {
      const h1 = hash01(f * 3 + 1), h2 = hash01(f * 11 + 5), h3 = hash01(f * 29 + 9);
      const vy = 40 + h2 * 70;                       // px per second
      const y = (h1 * H + t * vy) % (H + 20);
      const x = (h3 * W + Math.sin(t * (0.6 + h2) + f) * 22 + W) % W;
      const r = 1 + h2 * 2.2;
      g.globalAlpha = 0.5 + h3 * 0.4;
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
    g.restore();
  }

  // Traffic cars drawn on the road, far to near, clipped behind hill crests
  function drawTrafficCars(g, st, t) {
    const base = Math.floor(st.position / SEG_LEN);
    const list = st.traffic.slice().sort((a, b) => b.z - a.z);
    for (const car of list) {
      const n = Math.floor(car.z / SEG_LEN) - base;
      if (n < 0 || n >= DRAW_DIST || !st._drawn[n]) continue;
      const ft2 = ((car.z % SEG_LEN) / SEG_LEN);
      const p1x = st._segX[n], p1y = st._segY[n], p1s = st._segS[n];
      const p2x = st._segX2[n], p2y = st._segY2[n], p2s = st._segS2[n];
      const sx = p1x + (p2x - p1x) * ft2 + car.x * ROAD_W * (p1s + (p2s - p1s) * ft2) * (W / 2);
      const sy = p1y + (p2y - p1y) * ft2;
      const s = (p1s + (p2s - p1s) * ft2) * 460 * (W / 2) / 56;
      if (sy > st._clips[n] + 4) continue; // hidden behind the crest ahead
      if (s < 0.04 || sx < -200 || sx > W + 200) continue;
      drawTrafficCarRear(g, sx, sy, Math.min(s, 3.2), car, t);
    }
  }

  // ---------------- Opening cinematic (side view, Szeged) ----------------
  function renderIntro(g, st) {
    const winter = winterOn();
    const groundY = Math.round(H * 0.70);
    const sky = g.createLinearGradient(0, 0, 0, groundY);
    sky.addColorStop(0, winter ? '#a7bdd2' : '#6db3f2');
    sky.addColorStop(1, winter ? '#e2eaf1' : '#d9eef7');
    g.fillStyle = sky;
    g.fillRect(0, 0, W, groundY);
    drawClouds(g, st);
    drawSkylineStrip(g, groundY, H * 0.07, winter ? 'rgba(122,138,163,0.5)' : 'rgba(90,105,130,0.5)', st.clockMs * 0.003, Math.max(40, W / 16), winter);
    // grass + street (winter: snow-covered)
    g.fillStyle = winter ? '#e9eef4' : '#79b34a';
    g.fillRect(0, groundY, W, H - groundY);
    const roadY = Math.round(H * 0.80);
    g.fillStyle = winter ? '#93a1b0' : '#6f6f6f';
    g.fillRect(0, roadY, W, H - roadY);
    g.fillStyle = '#f7f9f9';
    const dashOff = (st.clockMs * 0.06) % 64;
    for (let x = -dashOff; x < W; x += 64) g.fillRect(x, roadY + (H - roadY) / 2 - 2, 32, 4);

    // the Szeged house (left)
    const hx = W * 0.05, hw = Math.min(W * 0.22, 260), hh = H * 0.26;
    const hy = groundY - hh;
    g.fillStyle = '#f5e6ca';
    g.fillRect(hx, hy, hw, hh);
    g.fillStyle = '#c0392b';
    g.beginPath();
    g.moveTo(hx - hw * 0.08, hy);
    g.lineTo(hx + hw / 2, hy - hh * 0.55);
    g.lineTo(hx + hw * 1.08, hy);
    g.closePath();
    g.fill();
    if (winter) {
      // snow cap along the roof slopes
      g.strokeStyle = '#ffffff';
      g.lineWidth = Math.max(3, H * 0.009);
      g.lineJoin = 'round';
      g.beginPath();
      g.moveTo(hx - hw * 0.08, hy);
      g.lineTo(hx + hw / 2, hy - hh * 0.55);
      g.lineTo(hx + hw * 1.08, hy);
      g.stroke();
    }
    g.fillStyle = '#8e5a2b';
    g.fillRect(hx + hw * 0.42, groundY - hh * 0.52, hw * 0.18, hh * 0.52);
    g.fillStyle = '#aed6f1';
    g.fillRect(hx + hw * 0.12, hy + hh * 0.22, hw * 0.20, hh * 0.24);
    g.fillRect(hx + hw * 0.70, hy + hh * 0.22, hw * 0.20, hh * 0.24);

    if (winter) {
      // a little snowman on the grass strip between house and road
      const smx = W * 0.50, smy = groundY + (roadY - groundY) * 0.55;
      g.fillStyle = '#ffffff';
      g.beginPath(); g.arc(smx, smy, 11, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(smx, smy - 16, 8, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(smx, smy - 28, 6, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#e67e22';
      g.beginPath(); g.moveTo(smx + 2, smy - 29); g.lineTo(smx + 10, smy - 27); g.lineTo(smx + 2, smy - 26); g.closePath(); g.fill();
      g.strokeStyle = '#8e5a2b';
      g.lineWidth = 2;
      g.beginPath(); g.moveTo(smx - 7, smy - 14); g.lineTo(smx - 17, smy - 22); g.stroke();
      g.beginPath(); g.moveTo(smx + 7, smy - 14); g.lineTo(smx + 17, smy - 20); g.stroke();
    }

    // the family walks from the door to the parked Duster
    const carX = W * 0.72;
    const startX = hx + hw * 0.51;
    const endX = carX - W * 0.09;
    const prog = Math.min(1, Math.max(0, (st.phaseT - 1.0) / 3.6));
    const eased = prog * prog * (3 - 2 * prog);
    if (st.phaseT < 5.0 && prog > 0) {
      const fx = startX + (endX - startX) * eased;
      const skin = getCharacterSkin();
      const c0 = CHARACTERS[0];
      const members = [
        { dx: 0,  w: 34, h: 58, pal: { skin: c0.skin, shirt: c0.shirt, pants: c0.pants, hair: c0.hair }, ph: 0.0, female: false },
        { dx: 36, w: 31, h: 54, pal: { skin: '#f5cba7', shirt: '#e84393', pants: '#e84393', hair: '#2b1d12' }, ph: 1.7, female: true, hairLen: 20 },
        { dx: 64, w: 22, h: 38, pal: { skin: '#f5cba7', shirt: '#f1c40f', pants: '#2c3e50', hair: '#2b1d12' }, ph: 3.1, female: false },
        { dx: 86, w: 20, h: 35, pal: { skin: '#f5cba7', shirt: '#27ae60', pants: '#34495e', hair: '#6b4226' }, ph: 4.4, female: false }
      ];
      for (const m of members) {
        skin.drawCharacter(g, {
          x: fx + m.dx - m.w / 2, y: roadY - m.h + 8, w: m.w, h: m.h,
          palette: m.pal, facing: 1,
          walkPhase: st.clockMs * 0.012 + m.ph,
          moving: prog < 1, time: st.clockMs,
          build: m.female ? 'female' : undefined, hairLen: m.hairLen
        });
      }
    }

    // the Duster: parked, then engine shake, then drives off to the right
    let cx = carX;
    if (st.phaseT >= 5.0 && st.phaseT < 6.2) {
      cx += Math.sin(st.clockMs * 0.09) * 1.6; // idling shake when the engine starts
    } else if (st.phaseT >= 6.2) {
      const k = st.phaseT - 6.2;
      cx += k * k * 500 + Math.sin(st.clockMs * 0.05) * 2;
    }
    if (cx < W + 160) drawDuster(g, cx, roadY - 24, 1.15, 0, st.clockMs * 0.001);

    // title + skip hint
    g.save();
    g.textAlign = 'center';
    g.fillStyle = 'rgba(20,26,40,0.85)';
    g.font = 'bold ' + Math.round(H * 0.09) + 'px sans-serif';
    g.fillText('WIMBLEDON', W / 2, H * 0.16);
    g.font = Math.round(H * 0.032) + 'px sans-serif';
    g.fillStyle = 'rgba(30,40,60,0.8)';
    g.fillText("Adriano's bonus mission - the road trip of a lifetime", W / 2, H * 0.215);
    g.font = Math.round(H * 0.024) + 'px sans-serif';
    g.fillStyle = 'rgba(255,255,255,0.85)';
    g.fillText(isMobile ? 'tap to skip' : 'press Space to skip', W / 2, H * 0.95);
    g.restore();
    if (winter) drawSnowfall(g, st);
    // fade in from black
    if (st.phaseT < 0.8) {
      g.fillStyle = 'rgba(0,0,0,' + (1 - st.phaseT / 0.8).toFixed(3) + ')';
      g.fillRect(0, 0, W, H);
    }
  }

  // ---------------- The mini-game instance ----------------
  function createWimbledonGame(charIdx, bonusIdx) {
    const track = buildTrack();
    const diff = (typeof difficulty === 'string' && difficulty) ? difficulty : 'beginner';
    // cruiseMul scales the car's own speed with the chosen difficulty:
    // beginner keeps the base cruise, intermediate +40%, expert +80%.
    const diffCfg = {
      beginner:     { spawnEvery: 2.3, maxCars: 5, trafficSpeed: 0.75, cruiseMul: 1.0 },
      intermediate: { spawnEvery: 1.6, maxCars: 7, trafficSpeed: 1.0, cruiseMul: 1.4 },
      expert:       { spawnEvery: 1.1, maxCars: 9, trafficSpeed: 1.25, cruiseMul: 1.8 }
    }[diff] || { spawnEvery: 1.6, maxCars: 7, trafficSpeed: 1.0, cruiseMul: 1.4 };

    const hints = isMobile ? [
      'Steer with the d-pad on the left',
      'Tap the BOOST icon (or FIRE) for a speed burst',
      'Dodge the traffic - a crash costs a little ground',
      'The next city grows on the horizon',
      'Off-road? You slow right down - stay on the tarmac'
    ] : [
      'Steer with A/D or the arrow keys',
      'Press SPACE for a boost burst - it recharges',
      'Dodge the traffic - a crash costs a little ground',
      'Watch the horizon: the next city grows as you approach',
      'Off-road? You slow right down - stay on the tarmac'
    ];

    const st = {
      charIdx: charIdx, bonusIdx: bonusIdx,
      phase: 'intro',
      phaseT: 0,          // seconds in the current phase
      clockMs: 0,         // ms since start (animation clock)
      elapsed: 0,         // driving seconds shown in the HUD
      leg: 0,             // current leg index (0..7)
      checkpoint: 0,      // leg index to restart from after a crash
      position: 0,        // world z along the route
      playerX: 0,         // -1..1 across the road (can exceed 1 off-road)
      steerLean: 0,       // smoothed steering for the car lean
      speed: 0,
      spin: 0,            // crash spin angle (radians)
      spinDir: 1,
      traffic: [],
      spawnT: 1.0,
      yieldT: 0,           // cooldown for the UK "polite yield" checks
      crashCount: 0,
      crashPos: 0,         // world position where the last crash happened
      graceT: 0,           // collision-immunity seconds after a crash respawn
      mood: 0,             // Monique's mood: -1 angry .. 0 neutral .. +1 happy
      moodFlash: 0,        // red shake feedback timer after a crash
      moodBubbleT: 0,      // seconds remaining of the grumble speech bubble
      moodBubbleDur: 0,    // total length of the current bubble episode
      moodBubbleText: '',  // the insult currently on display
      moodBubbleCd: 0,     // cooldown between bubble episodes
      boostReady: 1,       // 0..1 boost recharge progress
      boostActive: 0,      // seconds of boost burst remaining
      boostFlash: 0,       // glow timer when the boost recharges
      boostPrev: false,    // previous boost-key state (rising-edge detection)
      // Difficulty-scaled speeds: cruise, boost and off-road all follow the tier.
      cruiseSpeed: CRUISE * diffCfg.cruiseMul,
      boostSpeed: CRUISE * diffCfg.cruiseMul * BOOST_MULT,
      offroadMax: OFFROAD_MAX * diffCfg.cruiseMul,
      arrivalCity: -1,
      choice: null,       // 'train' | 'ferry'
      choicePick: null,
      // The Calais-area "brilliant idea" scene (in-car conversation)
      ideaShown: false,   // the scene fires only once per playthrough
      ideaRoute: null,    // 'dunkirk' when the family reroutes via Dunkirk
      ideaStep: '',       // step machine inside the scene
      ideaT: 0,           // seconds spent on the current step
      ideaPick: null,     // pending choice pick (keyboard or pointer)
      ideaInsultText: '', // Monique's random idiot insult for the save-3 reply
      _ideaPanels: [],    // clickable option rects, filled by drawIdeaPopup
      _ideaHoverId: '',   // option currently hovered in the popup (hover fx + tick)
      _mx: 0, _my: 0,     // last pointer position, in canvas coords (for hover)
      _mouseIn: false,    // pointer currently over the canvas
      skipRequested: false,
      engineStarted: false,
      hintIdx: 0, hintT: 0, hintText: '',
      // render scratch buffers, filled by renderRoad every frame
      _clips: new Array(DRAW_DIST).fill(0),
      _drawn: new Array(DRAW_DIST).fill(false),
      _segX: new Array(DRAW_DIST).fill(0),  _segW: new Array(DRAW_DIST).fill(0),
      _segY: new Array(DRAW_DIST).fill(0),  _segS: new Array(DRAW_DIST).fill(0),
      _segX2: new Array(DRAW_DIST).fill(0), _segW2: new Array(DRAW_DIST).fill(0),
      _segY2: new Array(DRAW_DIST).fill(0), _segS2: new Array(DRAW_DIST).fill(0),
      _panels: []
    };

    const canvasEl = (typeof document !== 'undefined') ? document.getElementById('gameCanvas') : null;

    function onPointerDown(e) {
      if (gameState !== 'bonusminigame') return;
      if (st.phase === 'intro') { st.skipRequested = true; return; }
      if (st.phase === 'choice') {
        const rect = canvasEl && canvasEl.getBoundingClientRect ? canvasEl.getBoundingClientRect() : null;
        const px = rect && rect.width ? (e.clientX - rect.left) * (W / rect.width) : (e.clientX || 0);
        const py = rect && rect.height ? (e.clientY - rect.top) * (H / rect.height) : (e.clientY || 0);
        for (const p of st._panels) {
          if (px >= p.x && px <= p.x + p.w && py >= p.y && py <= p.y + p.h) {
            st.choicePick = p.id;
            return;
          }
        }
      }
      if (st.phase === 'idea' && (st.ideaStep === 'pop1' || st.ideaStep === 'pop2')) {
        const rect = canvasEl && canvasEl.getBoundingClientRect ? canvasEl.getBoundingClientRect() : null;
        const px = rect && rect.width ? (e.clientX - rect.left) * (W / rect.width) : (e.clientX || 0);
        const py = rect && rect.height ? (e.clientY - rect.top) * (H / rect.height) : (e.clientY || 0);
        for (const p of st._ideaPanels) {
          if (px >= p.x && px <= p.x + p.w && py >= p.y && py <= p.y + p.h) {
            st.ideaPick = p.id;
            return;
          }
        }
      }
      if (st.phase === 'drive') {
        const rect = canvasEl && canvasEl.getBoundingClientRect ? canvasEl.getBoundingClientRect() : null;
        const px = rect && rect.width ? (e.clientX - rect.left) * (W / rect.width) : (e.clientX || 0);
        const py = rect && rect.height ? (e.clientY - rect.top) * (H / rect.height) : (e.clientY || 0);
        const r = boostIconRect();
        if (px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h) tryBoost();
      }
    }
    if (canvasEl && canvasEl.addEventListener) canvasEl.addEventListener('pointerdown', onPointerDown);

    // Hover tracking for the popup options (same feel as the difficulty
    // selector: highlighted edge + slight grow). Pointer coords are scaled
    // into the canvas's logical W/H space.
    function onPointerMove(e) {
      if (gameState !== 'bonusminigame') { st._mouseIn = false; return; }
      const rect = canvasEl && canvasEl.getBoundingClientRect ? canvasEl.getBoundingClientRect() : null;
      st._mx = rect && rect.width ? (e.clientX - rect.left) * (W / rect.width) : (e.clientX || 0);
      st._my = rect && rect.height ? (e.clientY - rect.top) * (H / rect.height) : (e.clientY || 0);
      st._mouseIn = true;
    }
    function onPointerLeave() { st._mouseIn = false; }
    if (canvasEl && canvasEl.addEventListener) {
      canvasEl.addEventListener('pointermove', onPointerMove);
      canvasEl.addEventListener('pointerleave', onPointerLeave);
    }

    // ---------------- Testing cheats ----------------
    // Typing a city name while driving jumps straight to that city's
    // checkpoint, so every leg and scene can be tested without driving the
    // whole route. The brilliant-idea state is reset on every jump, so leg 4
    // can be re-tested from Paris onwards.
    let cheatBuf = '';
    let cheatLastMs = -1e9;
    function cheatJumpToCity(i) {
      st.ideaShown = false;
      st.ideaRoute = null;
      st.ideaStep = '';
      st.ideaT = 0;
      st.ideaPick = null;
      st.ideaInsultText = '';
      st._ideaPanels = [];
      st._ideaHoverId = '';
      st.traffic = [];
      st.spawnT = 1.2;
      st.playerX = 0;
      st.steerLean = 0;
      st.spin = 0;
      st.graceT = CRASH_GRACE;
      if (i <= 0) {
        st.leg = 0;
        st.checkpoint = 0;
        st.position = 0;
        st.speed = 0;
        st.phase = 'drive';
        st.phaseT = 0;
        return;
      }
      st.leg = i - 1;
      st.checkpoint = i;
      st.position = legStartSeg(i) * SEG_LEN;
      st.speed = st.cruiseSpeed * 0.35;
      st.arrivalCity = i;
      st.phase = 'arrival';
      st.phaseT = 0;
      sfxPickup();
    }
    function onKeyDownCheat(e) {
      if (gameState !== 'bonusminigame') return;
      if (st.phase !== 'drive' && st.phase !== 'crash') return;
      if (!e.key || e.key.length !== 1 || e.ctrlKey || e.altKey || e.metaKey) return;
      if (st.clockMs - cheatLastMs > 1500) cheatBuf = '';
      cheatLastMs = st.clockMs;
      cheatBuf = (cheatBuf + e.key.toLowerCase()).slice(-9);
      for (let i = 0; i < CITIES.length; i++) {
        if (cheatBuf.endsWith(CITIES[i].name.toLowerCase())) {
          cheatBuf = '';
          cheatJumpToCity(i);
          return;
        }
      }
    }
    if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('keydown', onKeyDownCheat);

    function beginDrive() {
      st.phase = 'drive';
      st.phaseT = 0;
      if (!st.engineStarted) { st.engineStarted = true; startCarEngine(); }
    }

    function boostIconRect() {
      const cx = W - 52, cy = H - 78;
      return { x: cx - 36, y: cy - 36, w: 72, h: 88 }; // circle + label below
    }

    function tryBoost() {
      if (st.phase !== 'drive') return;
      if (st.boostReady < 1 || st.boostActive > 0) return;
      st.boostActive = BOOST_DURATION;
      st.boostReady = 0;
      playSfx('boost', 0.9);
    }

    function crash() {
      st.phase = 'crash';
      st.phaseT = 0;
      st.crashPos = st.position;
      st.spinDir = Math.random() < 0.5 ? -1 : 1;
      st.crashCount++;
      st.mood = Math.max(-1, st.mood - MOOD_CRASH_DROP);
      st.moodFlash = 1.2;
      // a crash makes her mutter at Adriano straight away
      st.moodBubbleT = st.moodBubbleDur = 3.5;
      st.moodBubbleText = MOOD_INSULTS[Math.floor(Math.random() * MOOD_INSULTS.length)];
      st.moodBubbleCd = 8;
      sfxHurt();
    }

    function arrive() {
      st.checkpoint = st.leg + 1;
      st.arrivalCity = st.leg + 1;
      st.phase = 'arrival';
      st.phaseT = 0;
      sfxPickup();
    }

    function afterCrossing() {
      // The Channel is not a driven leg: jump straight to Dover (leg 6).
      st.leg = 6;
      st.checkpoint = 6;
      st.position = legStartSeg(6) * SEG_LEN;
      st.playerX = 0;
      st.steerLean = 0;
      st.speed = 0;
      st.traffic = [];
      st.spawnT = 1.2;
      st.arrivalCity = 6;
      st.phase = 'arrival';
      st.phaseT = 0;
      sfxPickup();
      // NOTE: ferry players face UK Border Force here at Dover; Le Shuttle
      // (train) players were already passport-checked in Calais (FR) before
      // boarding - hook the future visa mini-game accordingly.
    }

    function updateDrive(dts) {
      st.elapsed += dts;
      // Monique's mood: clean kilometres lift her, and the meter slowly
      // relaxes toward neutral between events so it keeps breathing.
      st.mood += MOOD_CLEAN_RISE * dts;
      st.mood -= st.mood * MOOD_DECAY * dts;
      st.mood = Math.max(-1, Math.min(1, st.mood));
      let steer = 0;
      if (keys.ArrowLeft || keys.KeyA || touchState.left) steer -= 1;
      if (keys.ArrowRight || keys.KeyD || touchState.right) steer += 1;
      const boost = st.boostActive > 0;
      const segIdx = Math.min(Math.floor(st.position / SEG_LEN), track.length - 1);
      const curve = track[segIdx].curve;
      const speedRatio = st.speed / st.cruiseSpeed;

      // auto-throttle toward cruise / boost speed
      const target = boost ? st.boostSpeed : st.cruiseSpeed;
      st.speed += (target - st.speed) * Math.min(1, dts * 1.4);
      // off-road: the gravel drags the car down to a crawl
      if (Math.abs(st.playerX) > 1 && st.speed > st.offroadMax) {
        st.speed -= (st.speed - st.offroadMax) * Math.min(1, dts * 3);
      }
      // steering + centrifugal push through curves
      st.playerX += steer * dts * 1.7 * Math.min(1.4, speedRatio + 0.25);
      st.playerX -= curve * speedRatio * speedRatio * dts * 0.06;
      st.playerX = Math.max(-1.6, Math.min(1.6, st.playerX));
      st.steerLean += (steer - st.steerLean) * Math.min(1, dts * 8);
      st.position += st.speed * dts;

      // Traffic spawning: ahead by default. On chaotic legs an angry driver
      // spawns BEHIND at overtake speed; cars behind are never rendered until
      // they cross into the player's own segment, so that pop-in IS the
      // overtake moment.
      const profile = trafficProfile(st.leg);
      st.spawnT -= dts;
      if (st.spawnT <= 0 && st.traffic.length < diffCfg.maxCars) {
        st.spawnT = diffCfg.spawnEvery * (0.7 + Math.random() * 0.6);
        if (profile.rage > 0 && Math.random() < profile.rage) {
          const car = makeTrafficCar(Math.random);
          let nearLane = LANES[0], nearD = 9;
          for (const L of LANES) {
            const d = Math.abs(L - st.playerX);
            if (d < nearD) { nearD = d; nearLane = L; }
          }
          if (nearD <= 0.9) {
            car.event = 'rage';
            car.lane = nearLane;
            car.x = nearLane;
            car.z = st.position - 2600; // behind; the cull line is -3000
            // divided by trafficSpeed so the EFFECTIVE overtake speed is
            // ~1.45x the player's cruise on every difficulty
            car.speed = st.cruiseSpeed * 1.45 / diffCfg.trafficSpeed;
            car.wobble = 0;
            st.traffic.push(car);
          }
        } else {
          const car = makeTrafficCar(Math.random);
          car.z = st.position + SEG_LEN * (DRAW_DIST - 8 - Math.random() * 12);
          car.x = car.lane;
          st.traffic.push(car);
        }
      }
      for (const car of st.traffic) {
        if (car.event === 'rage') {
          car.z += car.speed * diffCfg.trafficSpeed * dts;
          const segStart = Math.floor(st.position / SEG_LEN) * SEG_LEN;
          if (!car.shouted && car.z >= segStart && car.z - st.position < 1500) {
            // pulled alongside: shout an insult and lean out of the window
            car.shouted = true;
            car.shoutT = 1.6;
            car.shoutText = RAGE_LINES[Math.floor(Math.random() * RAGE_LINES.length)];
            car.leanDir = st.playerX >= car.x ? 1 : -1;
            playSfx('beep', 0.5);
          }
          if (car.shoutT > 0) {
            car.shoutT -= dts;
            // hold beside the player's line while shouting
            const tx = Math.max(-1, Math.min(1, st.playerX));
            car.x += (tx - car.x) * Math.min(1, dts * 3);
          } else if (car.shouted && !car.escaped) {
            // done shouting: peel away and speed off into the distance
            car.escaped = true;
            car.speed *= 1.5;
          }
          if (car.escaped) car.x += (car.lane - car.x) * Math.min(1, dts * 2);
          continue;
        }
        if (car.event === 'yield') {
          car.z += car.speed * diffCfg.trafficSpeed * dts;
          car.yieldT -= dts;
          // drift politely out of the player's way
          const away = car.x >= st.playerX ? 1 : -1;
          car.x = Math.max(-1.35, Math.min(1.35, car.x + away * 0.7 * dts));
          continue;
        }
        car.z += car.speed * diffCfg.trafficSpeed * dts;
        car.x += Math.sin(st.clockMs * 0.001 + car.wobble) * 0.03 * dts;
        // Near miss: the car just slid past the player's nose without hitting
        // (lateral distance just outside the collision band) - Monique gets a
        // little thrill. Counted once per car, detected on the exact crossing
        // frame so slow frame rates cannot skip it.
        const dz = car.z - st.position;
        if (!car.nearMissed && car.prevDz > 0 && dz <= 0) {
          const dx = Math.abs(car.x - st.playerX);
          if (dx >= NEAR_MISS_NEAR && dx <= NEAR_MISS_FAR) {
            car.nearMissed = true;
            st.mood = Math.min(1, st.mood + MOOD_NEAR_MISS_RISE);
          }
        }
        car.prevDz = dz;
      }
      st.traffic = st.traffic.filter(c => c.z > st.position - 3000 && c.z < st.position + SEG_LEN * (DRAW_DIST + 24));

      // UK manners (legs 6-7): nearby cars in the player's path politely pull
      // aside with an apology bubble instead of forcing an overtake.
      if (profile.yield > 0) {
        st.yieldT -= dts;
        if (st.yieldT <= 0) {
          st.yieldT = 0.7;
          for (const car of st.traffic) {
            if (car.event) continue;
            const dz = car.z - st.position;
            if (dz > 0 && dz < 5200 && Math.abs(car.x - st.playerX) < 0.5 && Math.random() < profile.yield) {
              car.event = 'yield';
              car.yieldT = 1.6;
              car.yieldText = YIELD_LINES[Math.floor(Math.random() * YIELD_LINES.length)];
              car.waveDir = st.playerX >= car.x ? -1 : 1;
              car.speed *= 0.85;
              break; // at most one yielding car at a time
            }
          }
        }
      }

      // collision: only cars AHEAD inside the draw window can hit. Cars already
      // passed (behind the player, or culled while off-screen) must never crash
      // the player when changing lanes - that was the invisible ghost-car bug.
      // Event cars (rage overtake / polite yield) are collision-immune: the
      // rage car deliberately drives alongside the player while it shouts.
      if (st.graceT <= 0) {
        for (const car of st.traffic) {
          if (car.event) continue;
          if (car.z > st.position && car.z - st.position < 1400 && Math.abs(car.x - st.playerX) < 0.30) {
            crash();
            return;
          }
        }
      }

      // The "brilliant idea" scene fires once, partway through the
      // Paris -> Calais leg (leg 4): the driving pauses for the in-car
      // conversation on the way to Calais.
      if (!st.ideaShown && st.leg === 4) {
        const legStart4 = legStartSeg(4) * SEG_LEN;
        if ((st.position - legStart4) / (LEG_SEGS * SEG_LEN) >= IDEA_TRIGGER_PROG) {
          st.ideaShown = true;
          st.phase = 'idea';
          st.phaseT = 0;
          st.ideaT = 0;
          st.ideaStep = 'adi';
          st._ideaPanels = [];
          sfxBeep();
          return;
        }
      }

      // reaching the next city
      if (st.leg + 1 < CITIES.length) {
        const legEnd = legStartSeg(st.leg + 1) * SEG_LEN;
        if (st.position >= legEnd) {
          st.position = legEnd;
          arrive();
        }
      }
    }

    function updateCrash(dts) {
      st.spin += st.spinDir * dts * 9;
      st.speed *= Math.max(0, 1 - dts * 2.2);
      st.position += st.speed * dts;
      if (st.phaseT >= 2.0) {
        // a crash costs a little ground (~7% of the leg) but never pushes the
        // car further back than the last city reached
        const legStart = legStartSeg(st.checkpoint) * SEG_LEN;
        st.position = Math.max(legStart, st.crashPos - LEG_SEGS * SEG_LEN * CRASH_BACKOFF);
        st.playerX = 0;
        st.steerLean = 0;
        st.speed = st.cruiseSpeed * 0.35;
        st.spin = 0;
        // clear cars around the respawn spot so the player never wakes up inside one
        st.traffic = st.traffic.filter(c => c.z < st.position - 400 || c.z > st.position + 3000);
        st.spawnT = 1.0;
        st.graceT = CRASH_GRACE;
        st.phase = 'drive';
        st.phaseT = 0;
      }
    }

    function updateArrival(dts) {
      if (st.phaseT < 2.2) return;
      if (st.arrivalCity === CITIES.length - 1) {
        // Wimbledon: the road trip is over
        st.phase = 'finish';
        st.phaseT = 0;
        return;
      }
      if (st.arrivalCity === 5) {
        if (st.ideaRoute === 'dunkirk') {
          // The brilliant-idea reroute: Dunkirk has no tunnel, so there is no
          // train/ferry choice - straight onto the ferry to Dover.
          st.choice = 'ferry';
          st.phase = 'cinematic';
          st.phaseT = 0;
          return;
        }
        // Calais: choose train or ferry for the Channel crossing
        st.phase = 'choice';
        st.phaseT = 0;
        st._panels = [];
        return;
      }
      // The Dover arrival (after the crossing) keeps leg 6; driven arrivals
      // advance to the next leg.
      if (st.arrivalCity === st.leg + 1) st.leg = Math.min(st.leg + 1, 7);
      st.playerX = 0;
      st.steerLean = 0;
      st.speed *= 0.4;
      st.traffic = [];
      st.spawnT = 1.0;
      st.phase = 'drive';
      st.phaseT = 0;
    }

    // ---------------- The "brilliant idea" scene ----------------
    // A short in-car conversation near Calais. Steps:
    //   adi    - Adriano: "I have a brilliant idea!"
    //   mon1   - Monique: "What's that, my love?"
    //   pop1   - choice: 1 nothing / 2 Dunkirk + ferry
    //   why    - Monique: "Why should we do that?!"
    //   pop2   - choice: 1 save 3 krajcár / 2 maybe we shouldn't
    //   insult - Monique's random idiot insult (after saving the 3 krajcár)
    //   cong   - "Congratulations! You saved 3 krajcár! ...but made Monique angry."
    //   bye    - wind-down after backing down, before driving resumes
    const IDEA_DUR = { adi: 1.9, mon1: 1.5, why: 1.7, insult: 2.4, cong: 3.0, bye: 0.7 };

    function endIdea() {
      st.phase = 'drive';
      st.phaseT = 0;
      st.ideaStep = '';
      st.ideaT = 0;
      st._ideaPanels = [];
      st._ideaHoverId = '';
      st.speed = st.cruiseSpeed * 0.5;
    }

    function updateIdea(dts) {
      st.ideaT += dts;
      const step = st.ideaStep;
      if (step === 'pop1' || step === 'pop2') {
        if (st.ideaPick) {
          const pick = st.ideaPick;
          st.ideaPick = null;
          sfxClick();
          if (step === 'pop1') {
            if (pick === 'nothing') { endIdea(); return; }
            // the Dunkirk suggestion dips her mood straight into the angry range
            st.mood = Math.max(-1, st.mood - 0.05);
            st.ideaStep = 'why';
            st.ideaT = 0;
          } else {
            if (pick === 'save3') {
              // saving the 3 krajcár slams her mood down 50%, plus an insult
              st.mood = Math.max(-1, st.mood - 0.50);
              st.ideaInsultText = MONIQUE_IDIOT_INSULTS[Math.floor(Math.random() * MONIQUE_IDIOT_INSULTS.length)];
              st.ideaStep = 'insult';
              st.ideaT = 0;
            } else {
              // backing down charms her back toward happy
              st.mood = Math.min(1, st.mood + 0.25);
              st.ideaStep = 'bye';
              st.ideaT = 0;
            }
          }
        }
        return;
      }
      if (st.ideaT >= (IDEA_DUR[step] || 0)) {
        if (step === 'adi') { st.ideaStep = 'mon1'; st.ideaT = 0; }
        else if (step === 'mon1') { st.ideaStep = 'pop1'; st.ideaT = 0; st._ideaPanels = []; }
        else if (step === 'why') { st.ideaStep = 'pop2'; st.ideaT = 0; st._ideaPanels = []; }
        else if (step === 'insult') { st.ideaStep = 'cong'; st.ideaT = 0; }
        else if (step === 'cong') { st.ideaRoute = 'dunkirk'; endIdea(); }
        else if (step === 'bye') { endIdea(); }
      }
    }

    function update(dt, time) {
      const dts = Math.min(dt, 50) / 1000;
      st.clockMs += dt;
      st.phaseT += dts;

      // rotating hints: 3.5s visible, 1s gap, only while driving
      st.hintT += dts;
      if (st.hintT >= 4.5) { st.hintT -= 4.5; st.hintIdx = (st.hintIdx + 1) % hints.length; }
      st.hintText = (st.phase === 'drive' && st.hintT < 3.5) ? hints[st.hintIdx] : '';

      // Boost: Space / Shift / FIRE on a rising edge triggers a timed burst;
      // the burst recharges over BOOST_COOLDOWN seconds.
      const wantBoost = !!(keys.Space || keys.ShiftLeft || keys.ShiftRight || touchState.fire);
      if (wantBoost && !st.boostPrev) tryBoost();
      st.boostPrev = wantBoost;
      if (st.boostActive > 0) st.boostActive = Math.max(0, st.boostActive - dts);
      if (st.boostReady < 1) {
        st.boostReady = Math.min(1, st.boostReady + dts / BOOST_COOLDOWN);
        if (st.boostReady >= 1) { st.boostFlash = 0.6; sfxBeep(); }
      }
      if (st.boostFlash > 0) st.boostFlash = Math.max(0, st.boostFlash - dts);
      if (st.graceT > 0) st.graceT = Math.max(0, st.graceT - dts);
      if (st.moodFlash > 0) st.moodFlash = Math.max(0, st.moodFlash - dts);
      if (st.moodBubbleCd > 0) st.moodBubbleCd = Math.max(0, st.moodBubbleCd - dts);
      if (st.moodBubbleT > 0) st.moodBubbleT = Math.max(0, st.moodBubbleT - dts);
      // while the mood stays in the red she keeps grumbling about the driving
      if (st.mood < MOOD_BUBBLE_THRESHOLD && st.moodBubbleT <= 0 && st.moodBubbleCd <= 0 && st.phase === 'drive') {
        st.moodBubbleT = st.moodBubbleDur = 3.0;
        st.moodBubbleText = MOOD_INSULTS[Math.floor(Math.random() * MOOD_INSULTS.length)];
        st.moodBubbleCd = 7;
      }

      if (st.skipRequested) { st.skipRequested = false; if (st.phase === 'intro') beginDrive(); }
      if (st.choicePick) {
        st.choice = st.choicePick;
        st.choicePick = null;
        st.phase = 'cinematic';
        st.phaseT = 0;
        sfxClick();
      }

      switch (st.phase) {
        case 'intro':
          if (keys.Space || keys.Enter || touchState.fire) beginDrive();
          else if (st.phaseT >= 8) beginDrive();
          break;
        case 'drive':
          updateDrive(dts);
          break;
        case 'crash':
          updateCrash(dts);
          break;
        case 'arrival':
          updateArrival(dts);
          break;
        case 'choice':
          if (keys.Digit1 || keys.Numpad1) st.choicePick = 'train';
          else if (keys.Digit2 || keys.Numpad2) st.choicePick = 'ferry';
          break;
        case 'idea':
          if (st.ideaStep === 'pop1') {
            if (keys.Digit1 || keys.Numpad1) st.ideaPick = 'nothing';
            else if (keys.Digit2 || keys.Numpad2) st.ideaPick = 'dunkirk';
          } else if (st.ideaStep === 'pop2') {
            if (keys.Digit1 || keys.Numpad1) st.ideaPick = 'save3';
            else if (keys.Digit2 || keys.Numpad2) st.ideaPick = 'maybe';
          }
          updateIdea(dts);
          break;
        case 'cinematic':
          if (st.phaseT >= 5) afterCrossing();
          break;
        case 'finish':
          if (st.phaseT >= 4.5 && st.phase === 'finish') {
            st.phase = 'done';
            finishMiniGame(charIdx, bonusIdx);
          }
          break;
        default:
          break;
      }
    }

    function drawPlayerCar(g, st) {
      const boost = st.boostActive > 0;
      // bounce scales with the difficulty-scaled cruise; boost adds a shudder
      const bounce = Math.sin(st.clockMs * 0.02) * (st.speed / st.cruiseSpeed) * 2.2
        + (boost ? (Math.random() - 0.5) * 3 : 0);
      drawDuster(g, W / 2, H - 66 + bounce, 1.5, st.spin + st.steerLean * 0.10, st.clockMs * 0.001, boost);
    }

    function drawArrivalBanner(g, st) {
      const city = CITIES[Math.min(st.arrivalCity, CITIES.length - 1)];
      const bw = Math.min(W * 0.72, 560);
      const bh = H * 0.17;
      const bx = (W - bw) / 2;
      const by = H * 0.20;
      g.fillStyle = 'rgba(20,26,40,0.82)';
      if (g.roundRect) { g.beginPath(); g.roundRect(bx, by, bw, bh, 14); g.fill(); }
      else g.fillRect(bx, by, bw, bh);
      g.save();
      g.textAlign = 'center';
      g.fillStyle = '#ffd166';
      g.font = 'bold ' + Math.round(H * 0.055) + 'px sans-serif';
      const atChannel = st.arrivalCity === 6;
      const onTrain = atChannel && st.choice === 'train';
      const atDunkirk = st.arrivalCity === 5 && st.ideaRoute === 'dunkirk';
      const cityName = atDunkirk ? 'Dunkirk' : city.name;
      g.fillText(atChannel ? (onTrain ? 'Arrived at Folkestone!' : 'Arrived at Dover!') : 'Welcome to ' + cityName + '!', W / 2, by + bh * 0.46);
      g.fillStyle = '#dfe6e9';
      g.font = Math.round(H * 0.030) + 'px sans-serif';
      g.fillText(atChannel ? (onTrain ? 'Passport checked in Calais - next leg: London' : 'UK border control ahead - next leg: London')
        : atDunkirk ? 'Ferry to Dover ahead - no tunnel from here'
        : 'Checkpoint reached - the road goes on', W / 2, by + bh * 0.80);
      g.restore();
    }

    function drawChoice(g, st) {
      g.fillStyle = 'rgba(15,20,30,0.55)';
      g.fillRect(0, 0, W, H);
      g.save();
      g.textAlign = 'center';
      g.fillStyle = '#ffffff';
      g.font = 'bold ' + Math.round(H * 0.048) + 'px sans-serif';
      g.fillText('Calais - how do you cross the Channel?', W / 2, H * 0.17);
      const pw = Math.min(W * 0.34, 300);
      const ph = H * 0.38;
      const gap = Math.min(W * 0.06, 44);
      const y = H * 0.26;
      st._panels = [
        { id: 'train', x: W / 2 - pw - gap / 2, y: y, w: pw, h: ph },
        { id: 'ferry', x: W / 2 + gap / 2, y: y, w: pw, h: ph }
      ];
      for (let i = 0; i < 2; i++) {
        const p = st._panels[i];
        g.fillStyle = i === 0 ? '#3d5a80' : '#2a9d8f';
        if (g.roundRect) { g.beginPath(); g.roundRect(p.x, p.y, p.w, p.h, 12); g.fill(); }
        else g.fillRect(p.x, p.y, p.w, p.h);
        g.strokeStyle = '#ffffff';
        g.lineWidth = 2;
        if (g.roundRect) { g.beginPath(); g.roundRect(p.x, p.y, p.w, p.h, 12); g.stroke(); }
        else g.strokeRect(p.x, p.y, p.w, p.h);
      }
      // train icon (left panel)
      let p = st._panels[0];
      let ix = p.x + p.w / 2, iy = p.y + p.h * 0.34;
      g.fillStyle = '#dfe6e9';
      if (g.roundRect) { g.beginPath(); g.roundRect(ix - 60, iy - 26, 120, 40, 8); g.fill(); }
      else g.fillRect(ix - 60, iy - 26, 120, 40);
      g.fillStyle = '#3d5a80';
      g.fillRect(ix - 48, iy - 18, 26, 16);
      g.fillRect(ix - 8, iy - 18, 26, 16);
      g.fillRect(ix + 32, iy - 18, 20, 16);
      g.fillStyle = '#2d3436';
      g.beginPath(); g.arc(ix - 36, iy + 18, 9, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(ix + 36, iy + 18, 9, 0, Math.PI * 2); g.fill();
      // ferry icon (right panel)
      p = st._panels[1];
      ix = p.x + p.w / 2; iy = p.y + p.h * 0.34;
      g.fillStyle = '#e74c3c';
      g.beginPath();
      g.moveTo(ix - 64, iy + 6); g.lineTo(ix + 56, iy + 6); g.lineTo(ix + 40, iy + 26); g.lineTo(ix - 52, iy + 26);
      g.closePath(); g.fill();
      g.fillStyle = '#ffffff';
      if (g.roundRect) { g.beginPath(); g.roundRect(ix - 40, iy - 18, 76, 24, 5); g.fill(); }
      else g.fillRect(ix - 40, iy - 18, 76, 24);
      g.fillStyle = '#2d3436';
      g.fillRect(ix - 6, iy - 34, 12, 16);
      g.fillStyle = 'rgba(255,255,255,0.8)';
      g.beginPath(); g.arc(ix, iy - 42, 6, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(ix + 12, iy - 50, 4, 0, Math.PI * 2); g.fill();
      // labels
      g.fillStyle = '#ffffff';
      g.font = 'bold ' + Math.round(H * 0.036) + 'px sans-serif';
      g.fillText('TRAIN', st._panels[0].x + pw / 2, p.y + p.h * 0.62);
      g.fillText('FERRY', st._panels[1].x + pw / 2, st._panels[1].y + p.h * 0.62);
      g.font = Math.round(H * 0.026) + 'px sans-serif';
      g.fillStyle = '#dfe6e9';
      g.fillText('Le Shuttle - Calais to Folkestone', st._panels[0].x + pw / 2, st._panels[0].y + p.h * 0.76);
      g.fillText('Ferry - Calais to Dover', st._panels[1].x + pw / 2, st._panels[1].y + p.h * 0.76);
      g.font = Math.round(H * 0.020) + 'px sans-serif';
      g.fillStyle = '#ffd166';
      g.fillText('passport check in Calais (FR)', st._panels[0].x + pw / 2, st._panels[0].y + p.h * 0.88);
      g.fillText('UK checks on arrival at Dover', st._panels[1].x + pw / 2, st._panels[1].y + p.h * 0.88);
      g.font = Math.round(H * 0.024) + 'px sans-serif';
      g.fillText(isMobile ? 'tap a panel' : 'press 1 or 2 - or tap a panel', W / 2, H * 0.72);
      g.restore();
    }

    // ---------------- The "brilliant idea" in-car scene ----------------
    // The camera sits at the windscreen looking INTO the cabin: Adriano
    // drives (viewer's left - the Duster is right-hand drive), Monique is
    // beside him, and the two kids ride in the back. Scenery scrolls behind
    // them so the family still feels like they are driving.
    function wrapText(g, text, maxW) {
      const words = String(text).split(' ');
      const lines = [];
      let line = '';
      for (const w of words) {
        const test = line ? line + ' ' + w : w;
        if (line && g.measureText && g.measureText(test).width > maxW) {
          lines.push(line);
          line = w;
        } else {
          line = test;
        }
      }
      if (line) lines.push(line);
      return lines;
    }

    // A front-facing cabin occupant bust, drawn around a head centre.
    // o = { skin, hair, shirt, hairLong, mouth, bob }
    function drawIdeaPerson(g, x, y, s, o) {
      g.save();
      g.translate(x, y + (o.bob || 0));
      g.scale(s, s);
      const hr = 26;
      // long hair falls behind the head and shoulders
      if (o.hairLong) {
        g.fillStyle = o.hair;
        g.beginPath(); g.ellipse(0, -2, hr * 1.30, hr * 1.34, 0, 0, Math.PI * 2); g.fill();
        g.beginPath(); g.ellipse(-hr * 1.04, hr * 0.62, hr * 0.36, hr * 1.00, 0.10, 0, Math.PI * 2); g.fill();
        g.beginPath(); g.ellipse(hr * 1.04, hr * 0.62, hr * 0.36, hr * 1.00, -0.10, 0, Math.PI * 2); g.fill();
      }
      // torso
      g.fillStyle = o.shirt;
      if (g.roundRect) { g.beginPath(); g.roundRect(-36, hr - 8, 72, 66, 16); g.fill(); }
      else g.fillRect(-36, hr - 8, 72, 66);
      g.fillStyle = 'rgba(0,0,0,0.13)';
      g.fillRect(-33, hr + 30, 66, 24);
      // neck, ears, head
      g.fillStyle = o.skin;
      g.fillRect(-9, hr - 18, 18, 16);
      g.beginPath(); g.arc(-hr * 0.96, 0, 5, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(hr * 0.96, 0, 5, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(0, 0, hr, 0, Math.PI * 2); g.fill();
      // hair cap
      g.fillStyle = o.hair;
      g.beginPath(); g.ellipse(0, -hr * 0.42, hr * 1.05, hr * 0.66, 0, Math.PI, Math.PI * 2); g.fill();
      // eyes
      g.fillStyle = '#ffffff';
      g.beginPath(); g.ellipse(-hr * 0.38, -hr * 0.05, 6.2, 7.0, 0, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.ellipse(hr * 0.38, -hr * 0.05, 6.2, 7.0, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#2b1d12';
      g.beginPath(); g.arc(-hr * 0.38, -hr * 0.03, 2.8, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(hr * 0.38, -hr * 0.03, 2.8, 0, Math.PI * 2); g.fill();
      // brows
      g.strokeStyle = o.hair;
      g.lineWidth = 2.4;
      if (o.brows === 'angry') {
        // angry: slanted down towards the nose
        g.beginPath(); g.moveTo(-hr * 0.56, -hr * 0.44); g.lineTo(-hr * 0.20, -hr * 0.26); g.stroke();
        g.beginPath(); g.moveTo(hr * 0.20, -hr * 0.26); g.lineTo(hr * 0.56, -hr * 0.44); g.stroke();
      } else {
        g.beginPath(); g.moveTo(-hr * 0.56, -hr * 0.34); g.lineTo(-hr * 0.20, -hr * 0.38); g.stroke();
        g.beginPath(); g.moveTo(hr * 0.20, -hr * 0.38); g.lineTo(hr * 0.56, -hr * 0.34); g.stroke();
      }
      // mouth
      const my = hr * 0.50;
      g.lineWidth = 2.2;
      if (o.mouth === 'open') {
        g.fillStyle = '#8d3b2f';
        g.beginPath(); g.ellipse(0, my + 2, 6.5, 7.5, 0, 0, Math.PI * 2); g.fill();
      } else {
        g.strokeStyle = '#8d3b2f';
        g.beginPath();
        if (o.mouth === 'frown') g.arc(0, my + 8, 8, Math.PI * 1.15, Math.PI * 1.85);
        else if (o.mouth === 'grin') g.arc(0, my - 2, 9, Math.PI * 0.15, Math.PI * 0.85);
        else g.arc(0, my - 2, 8, Math.PI * 0.2, Math.PI * 0.8);
        g.stroke();
      }
      g.restore();
    }

    // Stacked choice popup, drawn from Adriano's point of view.
    function drawIdeaPopup(g, st, title, opts) {
      g.fillStyle = 'rgba(15,20,30,0.40)';
      g.fillRect(0, 0, W, H);
      g.save();
      g.textAlign = 'center';
      g.fillStyle = '#ffd166';
      g.font = 'bold ' + Math.round(H * 0.042) + 'px sans-serif';
      g.fillText(title, W / 2, H * 0.455);
      const pw = Math.min(W * 0.62, 560);
      const ph = H * 0.115;
      const gap = 14;
      let y = H * 0.50;
      st._ideaPanels = [];
      let hoveredId = '';
      for (let i = 0; i < opts.length; i++) {
        const o = opts[i];
        // hover: same feel as the difficulty selector - edge highlight + grow
        const hovered = st._mouseIn &&
          st._mx >= (W - pw) / 2 && st._mx <= (W + pw) / 2 &&
          st._my >= y && st._my <= y + ph;
        if (hovered) hoveredId = o.id;
        const hs = hovered ? 1.05 : 1;
        const dw = pw * hs, dh = ph * hs;
        const dx = (W - dw) / 2, dy = y - (dh - ph) / 2;
        g.save();
        g.fillStyle = o.color;
        if (g.roundRect) { g.beginPath(); g.roundRect(dx, dy, dw, dh, 12); g.fill(); }
        else g.fillRect(dx, dy, dw, dh);
        if (hovered) {
          g.fillStyle = 'rgba(255,255,255,0.14)';
          if (g.roundRect) { g.beginPath(); g.roundRect(dx, dy, dw, dh, 12); g.fill(); }
          else g.fillRect(dx, dy, dw, dh);
          g.shadowColor = '#ffd700';
          g.shadowBlur = 16;
          g.strokeStyle = '#ffd700';
          g.lineWidth = 3.5;
        } else {
          g.strokeStyle = '#ffffff';
          g.lineWidth = 2;
        }
        if (g.roundRect) { g.beginPath(); g.roundRect(dx, dy, dw, dh, 12); g.stroke(); }
        else g.strokeRect(dx, dy, dw, dh);
        g.restore();
        g.fillStyle = '#ffffff';
        g.font = 'bold ' + Math.round(H * 0.030) + 'px sans-serif';
        const lines = wrapText(g, o.text, dw - 36);
        const lh = Math.round(H * 0.036);
        let ty = dy + dh / 2 - ((lines.length - 1) * lh) / 2 + Math.round(H * 0.011);
        for (const ln of lines) { g.fillText(ln, W / 2, ty); ty += lh; }
        st._ideaPanels.push({ id: o.id, x: dx, y: dy, w: dw, h: dh });
        y += ph + gap;
      }
      if (hoveredId && hoveredId !== st._ideaHoverId && typeof sfxUiHover === 'function') sfxUiHover();
      st._ideaHoverId = hoveredId;
      g.font = Math.round(H * 0.024) + 'px sans-serif';
      g.fillStyle = '#ffd166';
      g.fillText(isMobile ? 'tap an option' : 'press 1 or 2 - or click an option', W / 2, Math.min(H - 22, y + 24));
      g.restore();
    }

    function renderIdeaScene(g, st) {
      const winter = winterOn();
      const c0 = CHARACTERS[0];
      // --- scenery seen through the rear window (scrolls: they are still driving) ---
      const sky = g.createLinearGradient(0, 0, 0, H * 0.62);
      sky.addColorStop(0, winter ? '#a7bdd2' : '#6db3f2');
      sky.addColorStop(1, winter ? '#e2eaf1' : '#d9eef7');
      g.fillStyle = sky;
      g.fillRect(0, 0, W, H * 0.62);
      drawClouds(g, st);
      // two scrolling hill/field layers (parallax)
      const scroll = st.clockMs * 0.05;
      g.fillStyle = winter ? '#cfd8e3' : '#9ccf68';
      g.beginPath();
      g.moveTo(0, H * 0.50);
      for (let x = 0; x <= W; x += 24) {
        g.lineTo(x, H * 0.50 + Math.sin((x + scroll * 0.6) * 0.008) * 14 + Math.sin((x + scroll * 0.6) * 0.021) * 7);
      }
      g.lineTo(W, H * 0.62); g.lineTo(0, H * 0.62);
      g.closePath(); g.fill();
      g.fillStyle = winter ? '#e9eef4' : '#79b34a';
      g.beginPath();
      g.moveTo(0, H * 0.565);
      for (let x = 0; x <= W; x += 20) {
        g.lineTo(x, H * 0.565 + Math.sin((x + scroll) * 0.012) * 10);
      }
      g.lineTo(W, H * 0.62); g.lineTo(0, H * 0.62);
      g.closePath(); g.fill();

      // --- cabin: roof band + rear-view mirror ---
      g.fillStyle = '#23282e';
      g.fillRect(0, 0, W, 52);
      g.fillStyle = '#1b2026';
      if (g.roundRect) { g.beginPath(); g.roundRect(W / 2 - 70, 10, 140, 30, 8); g.fill(); }
      else g.fillRect(W / 2 - 70, 10, 140, 30);
      g.fillStyle = 'rgba(160,190,210,0.35)';
      if (g.roundRect) { g.beginPath(); g.roundRect(W / 2 - 62, 14, 124, 22, 6); g.fill(); }
      else g.fillRect(W / 2 - 62, 14, 124, 22);

      const ax = W * 0.30, mx = W * 0.70, headY = H * 0.46, aS = 1.15;
      const bob = Math.sin(st.clockMs * 0.004) * 2;
      const bobK = Math.sin(st.clockMs * 0.005 + 1.3) * 2;

      // --- back-seat bench + the two kids (drawn first: they are farther back) ---
      g.fillStyle = '#3a444f';
      if (g.roundRect) { g.beginPath(); g.roundRect(W / 2 - 120, H * 0.44, 240, H * 0.34, 14); g.fill(); }
      else g.fillRect(W / 2 - 120, H * 0.44, 240, H * 0.34);
      const kS = 0.62, kY = H * 0.435;
      drawIdeaPerson(g, W / 2 - 40, kY, kS, { skin: '#f5cba7', hair: '#2b1d12', shirt: '#f1c40f', mouth: 'grin', bob: bob * 0.6 });
      drawIdeaPerson(g, W / 2 + 40, kY, kS, { skin: '#f5cba7', hair: '#6b4226', shirt: '#27ae60', mouth: 'smile', bob: bobK * 0.6 });

      // --- front seat backs + headrests (behind the adults) ---
      for (const sx of [ax, mx]) {
        g.fillStyle = '#4a5560';
        if (g.roundRect) { g.beginPath(); g.roundRect(sx - 75, H * 0.40, 150, H * 0.38, 16); g.fill(); }
        else g.fillRect(sx - 75, H * 0.40, 150, H * 0.38);
        g.fillStyle = '#3a444f';
        if (g.roundRect) { g.beginPath(); g.roundRect(sx - 45, H * 0.335, 90, 46, 12); g.fill(); }
        else g.fillRect(sx - 45, H * 0.335, 90, 46);
      }

      // --- Adriano (driver) and Monique ---
      const adriMouth = st.ideaStep === 'adi' ? 'grin' : (st.ideaStep === 'insult' || st.ideaStep === 'cong' ? 'frown' : 'smile');
      drawIdeaPerson(g, ax, headY, aS, { skin: c0.skin, hair: c0.hair, shirt: c0.shirt, mouth: adriMouth, bob: bob });
      // Monique's face: angry (frown + slanted brows) during the whole
      // Dunkirk argument and whenever her mood is in the red - never smiling
      // while she is cross with Adriano.
      const monAngry = (st.ideaStep === 'why' || st.ideaStep === 'insult' || st.ideaStep === 'cong') || st.mood < -0.15;
      const monMouth = monAngry ? 'frown' : (st.mood > 0.25 ? 'smile' : 'open');
      drawIdeaPerson(g, mx, headY, aS, { skin: MONIQUE_SKIN, hair: MONIQUE_HAIR, shirt: '#e84393', hairLong: true, mouth: monMouth, brows: monAngry ? 'angry' : null, bob: bobK });
      // Adriano's hands on the wheel rim
      g.fillStyle = c0.skin;
      g.beginPath(); g.arc(ax - 40, headY + 78, 8, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(ax + 40, headY + 78, 8, 0, Math.PI * 2); g.fill();

      // --- dashboard + steering wheel + A-pillars ---
      g.fillStyle = '#2d3436';
      g.fillRect(0, H * 0.78, W, H * 0.22);
      g.fillStyle = 'rgba(255,255,255,0.06)';
      g.fillRect(0, H * 0.78, W, 6);
      g.strokeStyle = '#1b2026';
      g.lineWidth = 10;
      g.beginPath(); g.arc(ax, headY + 92, 46, 0, Math.PI * 2); g.stroke();
      g.strokeStyle = '#3a444f';
      g.lineWidth = 5;
      g.beginPath(); g.moveTo(ax - 44, headY + 92); g.lineTo(ax + 44, headY + 92); g.stroke();
      g.beginPath(); g.moveTo(ax, headY + 92); g.lineTo(ax, headY + 136); g.stroke();
      g.fillStyle = '#23282e';
      g.beginPath();
      g.moveTo(0, 0); g.lineTo(64, 0); g.lineTo(20, H); g.lineTo(0, H);
      g.closePath(); g.fill();
      g.beginPath();
      g.moveTo(W, 0); g.lineTo(W - 64, 0); g.lineTo(W - 20, H); g.lineTo(W, H);
      g.closePath(); g.fill();

      // "on the way to Calais" caption on the roof band
      g.save();
      g.textAlign = 'center';
      g.fillStyle = 'rgba(255,255,255,0.75)';
      g.font = Math.round(H * 0.026) + 'px sans-serif';
      g.fillText('On the way to Calais...', W / 2, 34);
      g.restore();
      if (winter) drawSnowfall(g, st);

      // --- speech bubbles (drawn over the popup so the speaker stays visible) ---
      const sc = Math.max(0.85, Math.min(1.25, H / 600));
      const step = st.ideaStep;
      const dur = IDEA_DUR[step] || 1;
      const fade = Math.max(0, Math.min(1, Math.min(st.ideaT / 0.25, (dur - st.ideaT) / 0.4)));
      if (step === 'adi') {
        drawSpeechBubble(g, ax, headY - 40, 'I have a brilliant idea!', sc, '#ffe9a8', fade);
      } else if (step === 'mon1') {
        drawSpeechBubble(g, mx, headY - 40, "What's that, my love?", sc, '#e3f6ff', fade);
      } else if (step === 'why') {
        drawSpeechBubble(g, mx, headY - 40, 'Why should we do that?!', sc, '#ffe9a8', fade);
      } else if (step === 'insult' && st.ideaInsultText) {
        drawSpeechBubble(g, mx, headY - 40, st.ideaInsultText, sc, '#ffe9a8', fade);
      }

      // --- choice popups ---
      if (step === 'pop1') {
        drawIdeaPopup(g, st, 'What do you do?', [
          { id: 'nothing', text: '1. Nothing...', color: '#576574' },
          { id: 'dunkirk', text: '2. We should go to Dunkirk and take the ferry from there!', color: '#2a9d8f' }
        ]);
      } else if (step === 'pop2') {
        drawIdeaPopup(g, st, 'What do you say?', [
          { id: 'save3', text: '1. We can save 3 krajcár!', color: '#2a9d8f' },
          { id: 'maybe', text: "2. Okay, maybe we shouldn't...", color: '#3d5a80' }
        ]);
      }

      // --- the congratulations message after saving the 3 krajcár ---
      if (step === 'cong') {
        const fade2 = Math.max(0, Math.min(1, Math.min(st.ideaT / 0.25, (3.0 - st.ideaT) / 0.4)));
        g.save();
        g.globalAlpha = fade2;
        g.textAlign = 'center';
        g.font = 'bold ' + Math.round(H * 0.036) + 'px sans-serif';
        const l1 = 'Congratulations! You saved 3 krajcár!';
        const l2 = '...but made Monique angry.';
        const w1 = g.measureText ? g.measureText(l1).width : l1.length * 14;
        const w2 = g.measureText ? g.measureText(l2).width : l2.length * 14;
        const pw2 = Math.max(w1, w2) + 52;
        const ph2 = 86;
        g.fillStyle = 'rgba(20,26,40,0.88)';
        if (g.roundRect) { g.beginPath(); g.roundRect((W - pw2) / 2, H * 0.42, pw2, ph2, 12); g.fill(); }
        else g.fillRect((W - pw2) / 2, H * 0.42, pw2, ph2);
        g.strokeStyle = '#ffd166';
        g.lineWidth = 2;
        if (g.roundRect) { g.beginPath(); g.roundRect((W - pw2) / 2, H * 0.42, pw2, ph2, 12); g.stroke(); }
        else g.strokeRect((W - pw2) / 2, H * 0.42, pw2, ph2);
        g.fillStyle = '#ffd166';
        g.fillText(l1, W / 2, H * 0.42 + 34);
        g.fillStyle = '#ff7675';
        g.fillText(l2, W / 2, H * 0.42 + 64);
        g.restore();
      }
    }

    function renderCinematic(g, st) {
      if (st.choice === 'train') {
        g.fillStyle = '#241d18';
        g.fillRect(0, 0, W, H);
        // tunnel rings rushing past
        for (let i = 0; i < 12; i++) {
          const t = ((st.phaseT * 0.8 + i / 12) % 1);
          g.strokeStyle = 'rgba(140,115,90,' + (0.45 * (1 - t)).toFixed(2) + ')';
          g.lineWidth = 3;
          g.beginPath();
          g.ellipse(W / 2, H / 2, W * 0.75 * (0.15 + t), H * 0.75 * (0.15 + t), 0, 0, Math.PI * 2);
          g.stroke();
        }
        // speed lines
        g.strokeStyle = 'rgba(255,255,255,0.22)';
        g.lineWidth = 2;
        for (let i = 0; i < 18; i++) {
          const yy = (i * 97) % H;
          const len = 40 + (i * 53) % 130;
          const xx = W - ((st.phaseT * 950 + i * 173) % (W + len));
          g.beginPath(); g.moveTo(xx, yy); g.lineTo(xx + len, yy); g.stroke();
        }
      } else {
        // ferry: sky, sea, waves, boat (winter: colder palette)
        const fwinter = winterOn();
        g.fillStyle = fwinter ? '#cfdce8' : '#bde0fe';
        g.fillRect(0, 0, W, H * 0.45);
        const sea = g.createLinearGradient(0, H * 0.45, 0, H);
        sea.addColorStop(0, fwinter ? '#5b7d99' : '#3a7bd5');
        sea.addColorStop(1, fwinter ? '#2c4a63' : '#1b4f8a');
        g.fillStyle = sea;
        g.fillRect(0, H * 0.45, W, H * 0.55);
        g.strokeStyle = 'rgba(255,255,255,0.45)';
        g.lineWidth = 2;
        for (let r = 0; r < 5; r++) {
          const yy = H * (0.52 + r * 0.09);
          g.beginPath();
          for (let x = 0; x <= W; x += 10) {
            const y2 = yy + Math.sin(x * 0.02 + st.clockMs * 0.002 + r * 1.7) * 4;
            if (x === 0) g.moveTo(x, y2); else g.lineTo(x, y2);
          }
          g.stroke();
        }
        // the ferry: crosses left -> right over the 5 s cinematic
        const ck = Math.min(1, st.phaseT / 5);
        const ease = ck * ck * (3 - 2 * ck);
        const bx = -160 + (W + 320) * ease + Math.sin(st.clockMs * 0.0012) * 6;
        const by = H * 0.50 + Math.sin(st.clockMs * 0.002) * 4;
        // wake trail behind the stern
        g.strokeStyle = 'rgba(255,255,255,0.35)';
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(bx - 128, by + 30);
        g.quadraticCurveTo(bx - 240, by + 36, bx - 330, by + 30);
        g.stroke();
        // funnel smoke puffs drifting behind
        for (let i = 0; i < 4; i++) {
          const age = ((st.clockMs * 0.001 + i * 0.25) % 1);
          g.fillStyle = 'rgba(230,236,240,' + (0.5 * (1 - age)).toFixed(2) + ')';
          g.beginPath();
          g.arc(bx - 10 - age * 90, by - 58 - age * 26, 5 + age * 9, 0, Math.PI * 2);
          g.fill();
        }
        g.fillStyle = '#e74c3c';
        g.beginPath();
        g.moveTo(bx - 130, by + 14); g.lineTo(bx + 120, by + 14); g.lineTo(bx + 92, by + 44); g.lineTo(bx - 110, by + 44);
        g.closePath(); g.fill();
        g.fillStyle = '#ffffff';
        if (g.roundRect) { g.beginPath(); g.roundRect(bx - 84, by - 22, 150, 36, 6); g.fill(); }
        else g.fillRect(bx - 84, by - 22, 150, 36);
        g.fillStyle = '#3d5a80';
        for (let i = 0; i < 5; i++) g.fillRect(bx - 72 + i * 28, by - 14, 16, 12);
        g.fillStyle = '#2d3436';
        g.fillRect(bx - 10, by - 48, 20, 26);
        g.fillStyle = 'rgba(255,255,255,0.75)';
        g.beginPath(); g.arc(bx, by - 60, 8, 0, Math.PI * 2); g.fill();
        g.beginPath(); g.arc(bx + 16, by - 72, 5, 0, Math.PI * 2); g.fill();
        if (fwinter) drawSnowfall(g, st);
      }
      // caption + crossing progress
      g.save();
      g.textAlign = 'center';
      g.fillStyle = '#ffffff';
      g.font = 'bold ' + Math.round(H * 0.045) + 'px sans-serif';
      const ferryFrom = st.ideaRoute === 'dunkirk' ? 'Dunkirk' : 'Calais';
      g.fillText(st.choice === 'train' ? 'Le Shuttle - Calais to Folkestone' : 'Ferry - ' + ferryFrom + ' to Dover', W / 2, H * 0.12);
      const pw = Math.min(W * 0.5, 420);
      g.fillStyle = 'rgba(255,255,255,0.25)';
      g.fillRect((W - pw) / 2, H * 0.88, pw, 8);
      g.fillStyle = '#ffd166';
      g.fillRect((W - pw) / 2, H * 0.88, pw * Math.min(1, st.phaseT / 5), 8);
      g.restore();
    }

    function drawTrophy(g, cx, cy, s) {
      g.save();
      g.translate(cx, cy);
      g.scale(s, s);
      g.fillStyle = '#f1c40f';
      g.beginPath();
      g.moveTo(-22, -30);
      g.quadraticCurveTo(-22, 2, 0, 6);
      g.quadraticCurveTo(22, 2, 22, -30);
      g.closePath();
      g.fill();
      g.strokeStyle = '#f1c40f';
      g.lineWidth = 4;
      g.beginPath(); g.arc(-26, -20, 9, Math.PI * 0.5, Math.PI * 1.5); g.stroke();
      g.beginPath(); g.arc(26, -20, 9, Math.PI * 1.5, Math.PI * 0.5); g.stroke();
      g.fillRect(-4, 6, 8, 10);
      g.fillRect(-14, 16, 28, 6);
      g.fillRect(-18, 22, 36, 6);
      g.restore();
    }

    function renderFinish(g, st) {
      const winter = winterOn();
      const sky = g.createLinearGradient(0, 0, 0, H * 0.6);
      sky.addColorStop(0, winter ? '#a7bdd2' : '#6fb1e8');
      sky.addColorStop(1, winter ? '#e2eaf1' : '#e9f2e6');
      g.fillStyle = sky;
      g.fillRect(0, 0, W, H);
      // grass surround (winter: snow) - the court stays green
      g.fillStyle = winter ? '#e9eef4' : '#79b34a';
      g.fillRect(0, H * 0.52, W, H * 0.48);
      const courtTop = H * 0.56;
      g.fillStyle = '#2e8b57';
      g.beginPath();
      g.moveTo(W * 0.16, H);
      g.lineTo(W * 0.34, courtTop);
      g.lineTo(W * 0.66, courtTop);
      g.lineTo(W * 0.84, H);
      g.closePath();
      g.fill();
      g.strokeStyle = '#ffffff';
      g.lineWidth = 3;
      g.beginPath(); g.moveTo(W * 0.21, H); g.lineTo(W * 0.36, courtTop); g.stroke();
      g.beginPath(); g.moveTo(W * 0.79, H); g.lineTo(W * 0.64, courtTop); g.stroke();
      // net
      const netY = H * 0.74;
      g.fillStyle = 'rgba(255,255,255,0.92)';
      g.fillRect(W * 0.15, netY - 6, W * 0.70, 6);
      g.strokeStyle = 'rgba(255,255,255,0.5)';
      g.lineWidth = 1;
      for (let x = W * 0.15; x < W * 0.85; x += 14) {
        g.beginPath(); g.moveTo(x, netY); g.lineTo(x, netY + 24); g.stroke();
      }
      g.fillStyle = '#2d3436';
      g.fillRect(W * 0.14, netY - 16, 6, 46);
      g.fillRect(W * 0.85, netY - 16, 6, 46);
      // trophy on the right, gently pulsing
      drawTrophy(g, W * 0.90, H * 0.60, 1 + 0.08 * Math.sin(st.clockMs * 0.006));
      // the Duster parked at the left edge
      drawDuster(g, W * 0.08, H * 0.88, 1.2, 0, st.clockMs * 0.001);
      // the family steps out and walks toward the net
      const prog = Math.min(1, Math.max(0, (st.phaseT - 0.4) / 2.6));
      const eased = prog * prog * (3 - 2 * prog);
      if (prog > 0) {
        const skin = getCharacterSkin();
        const c0 = CHARACTERS[0];
        const startX = W * 0.14, endX = W * 0.44;
        const members = [
          { dx: 0,  w: 34, h: 58, pal: { skin: c0.skin, shirt: c0.shirt, pants: c0.pants, hair: c0.hair }, ph: 0.0, female: false },
          { dx: 36, w: 31, h: 54, pal: { skin: '#f5cba7', shirt: '#e84393', pants: '#e84393', hair: '#2b1d12' }, ph: 1.7, female: true, hairLen: 20 },
          { dx: 64, w: 22, h: 38, pal: { skin: '#f5cba7', shirt: '#f1c40f', pants: '#2c3e50', hair: '#2b1d12' }, ph: 3.1, female: false },
          { dx: 86, w: 20, h: 35, pal: { skin: '#f5cba7', shirt: '#27ae60', pants: '#34495e', hair: '#6b4226' }, ph: 4.4, female: false }
        ];
        for (const m of members) {
          const mx = startX + (endX - startX) * eased + m.dx;
          skin.drawCharacter(g, {
            x: mx - m.w / 2, y: H * 0.92 - m.h, w: m.w, h: m.h,
            palette: m.pal, facing: 1,
            walkPhase: st.clockMs * 0.012 + m.ph,
            moving: prog < 1, time: st.clockMs,
            build: m.female ? 'female' : undefined, hairLen: m.hairLen
          });
        }
      }
      g.save();
      g.textAlign = 'center';
      g.fillStyle = 'rgba(20,26,40,0.85)';
      g.font = 'bold ' + Math.round(H * 0.06) + 'px sans-serif';
      g.fillText('You made it to Wimbledon!', W / 2, H * 0.14);
      g.restore();
      if (winter) drawSnowfall(g, st);
    }

    function drawBoostIcon(g, st) {
      const cx = W - 52, cy = H - 78, r = 30;
      const ready = st.boostReady >= 1 && st.boostActive <= 0;
      const active = st.boostActive > 0;
      g.save();
      // pulse glow while ready, bright flash the moment it recharges
      if (st.boostFlash > 0 || (ready && Math.sin(st.clockMs * 0.006) > 0)) {
        g.beginPath(); g.arc(cx, cy, r + 6, 0, Math.PI * 2);
        g.fillStyle = 'rgba(76,209,54,' + (0.22 + 0.14 * Math.sin(st.clockMs * 0.006)).toFixed(2) + ')';
        g.fill();
      }
      g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2);
      g.fillStyle = active ? 'rgba(255,209,102,0.4)' : 'rgba(20,26,40,0.55)';
      g.fill();
      // charge ring
      g.lineWidth = 5;
      g.strokeStyle = 'rgba(255,255,255,0.14)';
      g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke();
      if (st.boostReady > 0 && !active) {
        g.strokeStyle = ready ? '#4cd137' : '#ffd166';
        g.beginPath();
        g.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * st.boostReady);
        g.stroke();
      }
      // double-chevron "fast" glyph
      g.strokeStyle = (ready || active) ? '#ffffff' : 'rgba(255,255,255,0.5)';
      g.lineWidth = 4;
      g.lineJoin = 'round';
      g.beginPath();
      g.moveTo(cx - 11, cy - 10); g.lineTo(cx + 1, cy); g.lineTo(cx - 11, cy + 10);
      g.moveTo(cx + 3, cy - 10); g.lineTo(cx + 15, cy); g.lineTo(cx + 3, cy + 10);
      g.stroke();
      g.textAlign = 'center';
      g.font = 'bold ' + Math.max(10, Math.round(H * 0.018)) + 'px sans-serif';
      g.fillStyle = '#dfe6e9';
      g.fillText(isMobile ? 'TAP' : 'SPACE', cx, cy + r + 13);
      g.restore();
    }

    function drawHud(g, st) {
      g.save();
      // top-left: Monique's mood-o-meter, with the leg panel below it
      drawMoodMeter(g, st);
      drawMoodBubble(g, st);
      const topOff = moodMeterLayout().ph + 16;
      // The Le Shuttle train crosses Calais -> Folkestone, so the London leg
      // starts from Folkestone when the train was chosen; ferry players start
      // from Dover.
      const from = (st.leg === 6 && st.choice === 'train') ? 'Folkestone'
        : CITIES[Math.min(st.leg, CITIES.length - 1)].name;
      // The brilliant-idea reroute changes the next stop from Calais to Dunkirk
      const to = (st.leg === 4 && st.ideaRoute === 'dunkirk') ? 'Dunkirk'
        : CITIES[Math.min(st.leg + 1, CITIES.length - 1)].name;
      const lw = Math.min(W * 0.44, 340);
      g.fillStyle = 'rgba(20,26,40,0.65)';
      if (g.roundRect) { g.beginPath(); g.roundRect(10, topOff, lw, 48, 8); g.fill(); }
      else g.fillRect(10, topOff, lw, 48);
      g.textAlign = 'left';
      g.fillStyle = '#ffffff';
      g.font = 'bold ' + Math.round(H * 0.028) + 'px sans-serif';
      g.fillText(from + '  ->  ' + to, 20, topOff + 21);
      const legStart = legStartSeg(st.leg) * SEG_LEN;
      const legLen = LEG_SEGS * SEG_LEN;
      const prog = Math.min(1, Math.max(0, (st.position - legStart) / legLen));
      g.fillStyle = 'rgba(255,255,255,0.25)';
      g.fillRect(20, topOff + 31, lw - 20, 8);
      g.fillStyle = '#ffd166';
      g.fillRect(20, topOff + 31, (lw - 20) * prog, 8);
      // top-right: elapsed time
      const secs = Math.floor(st.elapsed);
      const mm = String(Math.floor(secs / 60)).padStart(2, '0');
      const ss = String(secs % 60).padStart(2, '0');
      const tw = 96;
      g.fillStyle = 'rgba(20,26,40,0.65)';
      if (g.roundRect) { g.beginPath(); g.roundRect(W - tw - 10, 10, tw, 32, 8); g.fill(); }
      else g.fillRect(W - tw - 10, 10, tw, 32);
      g.textAlign = 'right';
      g.fillStyle = '#ffffff';
      g.font = 'bold ' + Math.round(H * 0.026) + 'px sans-serif';
      g.fillText(mm + ':' + ss, W - 22, 32);
      // bottom: rotating hint
      if (st.hintText) {
        g.textAlign = 'center';
        g.font = Math.round(H * 0.026) + 'px sans-serif';
        const half = (g.measureText ? g.measureText(st.hintText).width : st.hintText.length * 7) / 2;
        const hw = Math.min(half + 26, W - 20);
        g.fillStyle = 'rgba(20,26,40,0.72)';
        if (g.roundRect) { g.beginPath(); g.roundRect((W - hw) / 2, H - 48, hw, 34, 10); g.fill(); }
        else g.fillRect((W - hw) / 2, H - 48, hw, 34);
        g.fillStyle = '#ffeaa7';
        g.fillText(st.hintText, W / 2, H - 26);
      }
      g.restore();
    }

    function render(time, frozen) {
      const g = ctx;
      if (!g || st.phase === 'done') return;
      g.clearRect(0, 0, W, H);
      if (st.phase === 'intro') { renderIntro(g, st); return; }
      if (st.phase === 'idea') { renderIdeaScene(g, st); return; }
      if (st.phase === 'cinematic') { renderCinematic(g, st); return; }
      if (st.phase === 'finish') { renderFinish(g, st); return; }
      renderRoad(g, track, st);
      drawTrafficCars(g, st, st.clockMs * 0.001);
      drawPlayerCar(g, st);
      if (st.phase === 'drive') drawBoostIcon(g, st);
      drawHud(g, st);
      if (st.phase === 'arrival') drawArrivalBanner(g, st);
      else if (st.phase === 'choice') drawChoice(g, st);
      else if (st.phase === 'crash') {
        g.save();
        g.textAlign = 'center';
        g.fillStyle = 'rgba(192,57,43,0.9)';
        g.font = 'bold ' + Math.round(H * 0.06) + 'px sans-serif';
        g.fillText('Crashed!', W / 2, H * 0.34);
        g.fillStyle = '#ffffff';
        g.font = Math.round(H * 0.032) + 'px sans-serif';
        g.fillText('You lose a little ground - but not the whole leg', W / 2, H * 0.40);
        g.restore();
      }
    }

    function destroy() {
      stopCarEngine();
      if (canvasEl && canvasEl.removeEventListener) canvasEl.removeEventListener('pointerdown', onPointerDown);
      if (canvasEl && canvasEl.removeEventListener) {
        canvasEl.removeEventListener('pointermove', onPointerMove);
        canvasEl.removeEventListener('pointerleave', onPointerLeave);
      }
      if (typeof document !== 'undefined' && document.removeEventListener) document.removeEventListener('keydown', onKeyDownCheat);
    }

    return {
      charIdx: charIdx,
      bonusIdx: bonusIdx,
      update: update,
      render: render,
      destroy: destroy
    };
  }

  // ---------------- Registration ----------------
  BONUS_ENGINES.wimbledon = {
    start: function (charIdx, bonusIdx, def) {
      return createWimbledonGame(charIdx, bonusIdx);
    }
  };
})();
