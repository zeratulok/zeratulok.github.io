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
// NOTE: the border control cinematic (French exit checks + UK immigration,
// where the family learns they need an ETA) plays before the Channel crossing
// on BOTH routes - Calais (right after the ferry/Le Shuttle choice) and the
// Dunkirk reroute (before the ferry). The skeleton ETA screen follows it; the
// future real visa mini-game will hook into the 'eta' phase.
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

  // ---------------- Border control cinematic (EU -> UK) ----------------
  // Fires when the family reaches Calais (right after the train/ferry choice)
  // or Dunkirk (before the ferry): a scripted side-view scene - the Duster
  // with the family inside is stopped first at French border control, then at
  // UK immigration, where the officer discovers they have no ETA (Electronic
  // Travel Authorisation, required since 2 April 2025) and sends them to the
  // waiting area - where the ETA mini-game starts (currently a skeleton).
  const BORDER_STEPS = [
    { id: 'approach',  dur: 2.4 },  // drive in from the left, stop at the FR post
    { id: 'fr_ask',    dur: 2.0 },  // FR officer asks for the passports
    { id: 'fr_pass',   dur: 3.4 },  // 4 passports fly to the officer
    { id: 'fr_check',  dur: 1.6 },  // officer checks them (green tick)
    { id: 'fr_return', dur: 1.8 },  // passports back + "Merci ! Bon voyage !"
    { id: 'drive_uk',  dur: 2.6 },  // world scrolls right, stop at the UK post
    { id: 'uk_ask',    dur: 1.8 },  // UK officer: "Passports, please."
    { id: 'uk_pass',   dur: 3.4 },  // 4 passports again
    { id: 'uk_check',  dur: 2.2 },  // no ETA on file - red alert
    { id: 'uk_adi',    dur: 1.6 },  // Adriano: "ETA? What's that?"
    { id: 'uk_info',   dur: 3.0 },  // officer explains the ETA rule
    { id: 'uk_wait',   dur: 3.6 },  // waiting area / download / pay / approved
    { id: 'uk_return', dur: 1.6 },  // passports handed back
    { id: 'exit',      dur: 2.2 },  // the car turns right and leaves the screen
    { id: 'fade',      dur: 1.2 }   // fade to black, then the ETA mini-game
  ];
  const BORDER_FR_ASK   = 'Vos passeports, s\'il vous pla\u00eet !';
  const BORDER_FR_OK    = 'Merci ! Bon voyage !';
  const BORDER_UK_ASK   = 'Passports, please.';
  const BORDER_UK_NOETA = 'Hmm... you have no ETA on file!';
  const BORDER_ADI_ETA  = 'ETA? What\'s that?';
  const BORDER_UK_INFO  = 'Since 2 April 2025, you need an ETA to travel to the UK.';
  const BORDER_UK_WAIT1 = 'Go to the waiting area and download the application.';
  const BORDER_UK_WAIT2 = 'Pay the fee - you can enter once it\'s approved.';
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

  // Dec 27 - Jan 1 (or the 'ny' cheat) turns the road trip into a New Year's
  // Eve night drive: dark sky, stars, moon and fireworks over every scene.
  function nyOn() { return typeof NY_MODE !== 'undefined' && !!NY_MODE; }

  // New Year fireworks for the road trip. Rockets launch from below the screen
  // and burst in the night sky. Denser and faster during the finish celebration.
  function stepNFFireworks(st) {
    if (!nyOn()) return;
    if (typeof fwSpawnRocket === 'undefined' || typeof fwStep === 'undefined') return;
    const fw = st.fw;
    const now = st.clockMs;
    const finish = st.phase === 'finish';
    const maxRockets = finish ? 4 : 3;
    const gapMin = finish ? 350 : 1100;
    const gapMax = finish ? 850 : 2700;
    if (fw.nextAt <= 0) fw.nextAt = now + 300;
    if (now >= fw.nextAt && fw.rockets.length < maxRockets) {
      fw.nextAt = now + gapMin + Math.random() * (gapMax - gapMin);
      fwSpawnRocket(fw.rockets, now, 40 + Math.random() * (W - 80), H + 4,
        H * (0.08 + Math.random() * 0.27), (Math.random() - 0.5) * 60);
    }
    fwStep(fw.rockets, fw.bursts, now);
  }
  function drawNYFireworks(g, st) {
    if (!nyOn()) return;
    if (typeof fwDraw === 'undefined') return;
    fwDraw(g, st.fw.rockets, st.fw.bursts, st.clockMs, 0, 0);
  }

  // New Year night sky: deep gradient, ~34 twinkling stars, crescent moon.
  function drawNYSky(g, st, groundLine) {
    const gl = Math.max(40, groundLine);
    const sky = g.createLinearGradient(0, 0, 0, gl);
    sky.addColorStop(0, '#0d1533');
    sky.addColorStop(1, '#24335c');
    g.fillStyle = sky;
    g.fillRect(0, 0, W, gl);
    for (let i = 0; i < 34; i++) {
      const sx = hash01(i * 7 + 3) * W;
      const sy = hash01(i * 13 + 11) * gl * 0.8;
      g.globalAlpha = 0.30 + 0.55 * (0.5 + 0.5 * Math.sin(st.clockMs * 0.002 + i * 1.7));
      g.fillStyle = '#ffffff';
      g.fillRect(sx, sy, 2, 2);
    }
    g.globalAlpha = 1;
    const mx = W * 0.85, my = Math.max(28, gl * 0.16);
    g.fillStyle = '#f5f3ce';
    g.beginPath(); g.arc(mx, my, 20, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#0d1533';
    g.beginPath(); g.arc(mx + 8, my - 4, 17, 0, Math.PI * 2); g.fill();
  }

  // Pulsing golden BÚÉK! for the Wimbledon finish celebration.
  function drawNYBUEK(g, st) {
    const pulse = 0.85 + 0.15 * Math.sin(st.clockMs * 0.0035);
    g.save();
    g.globalAlpha = pulse;
    g.textAlign = 'center';
    g.font = 'bold ' + Math.round(Math.min(64, H * 0.12)) + 'px sans-serif';
    g.shadowColor = 'rgba(255,215,0,0.8)';
    g.shadowBlur = 22;
    g.fillStyle = '#ffd700';
    g.fillText('BÚÉK!', W / 2, H * 0.09);
    g.restore();
  }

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
      // Roadside delineator posts every 8 segments (white with a reflector dot)
      if (i % 8 === 0) {
        const ps = s * (W / 2) * 30; // same world-unit -> px formula as the k-loop
        if (ps >= 2) {
          const pw = Math.max(1, ps * 0.055);
          const ph = ps * 0.50;
          for (const side of [-1, 1]) {
            const ppx = x1 + side * 1.12 * w1;
            if (ppx < -20 || ppx > W + 20) continue;
            g.fillStyle = winter ? '#cfd8e3' : '#e8edf2';
            g.fillRect(ppx - pw / 2, y1 - ph, pw, ph);
            g.fillStyle = side > 0 ? 'rgba(231,76,60,0.9)' : 'rgba(241,196,15,0.9)';
            g.fillRect(ppx - pw / 2, y1 - ph, pw, Math.max(1, pw));
          }
        }
      }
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
    // Ground shadow: wide faint base + darker core for a soft grounded look
    g.fillStyle = 'rgba(0,0,0,0.18)';
    g.beginPath(); g.ellipse(0, 27, 70, 11, 0, 0, Math.PI * 2); g.fill();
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
    // Subtle light-from-above shading over the body for depth
    const bodyShade = g.createLinearGradient(0, -h, 0, 0);
    bodyShade.addColorStop(0, 'rgba(255,255,255,0.10)');
    bodyShade.addColorStop(0.5, 'rgba(255,255,255,0)');
    bodyShade.addColorStop(1, 'rgba(0,0,0,0.22)');
    g.fillStyle = bodyShade;
    if (g.roundRect) { g.beginPath(); g.roundRect(-w / 2, -h, w, h, 6); g.fill(); }
    else g.fillRect(-w / 2, -h, w, h);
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
    const ny = nyOn();
    const winter = winterOn();
    const theme = LEG_THEMES[Math.min(st.leg, LEG_THEMES.length - 1)];
    const grass = ny ? '#b8c4d0' : (winter ? '#e9eef4' : theme.grass);
    if (ny) {
      drawNYSky(g, st, Math.round(H * 0.62));
    } else {
      // Sky (winter: cold grey-blue)
      const sky = g.createLinearGradient(0, 0, 0, Math.round(H * 0.62));
      sky.addColorStop(0, winter ? '#a7bdd2' : theme.skyTop);
      sky.addColorStop(1, winter ? '#e2eaf1' : theme.skyBot);
      g.fillStyle = sky;
      g.fillRect(0, 0, W, H);
      drawSunGlow(g, winter);
      drawClouds(g, st);
    }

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
    if (ny) drawNYFireworks(g, st);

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

    // Non-winter: sparse darker grass patches for texture (stable per segment)
    if (!winter) {
      g.fillStyle = 'rgba(38,66,24,0.16)';
      for (let n = 0; n < DRAW_DIST; n++) {
        if (!drawn[n]) continue;
        const i = base + n;
        const h = hash01(i * 23 + 5);
        if (h > 0.14) continue; // ~14% of the bands carry a patch
        const side = h < 0.07 ? -1 : 1;
        const px = st._segX[n] + side * (1.35 + h * 2.2) * st._segW[n];
        const py = st._segY[n] - (st._segY[n] - st._segY2[n]) * 0.5;
        const rw = Math.max(2, st._segW[n] * (0.4 + h * 1.4));
        g.beginPath();
        g.ellipse(px, py, rw, Math.max(1, rw * 0.15), 0, 0, Math.PI * 2);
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
      const edgeC = winter ? '#dfe7ee' : '#f2f5f7';                  // solid white edge lines
      laneDash(g, p1, -p1.w * 0.90, p2, -p2.w * 0.90, edgeC);
      laneDash(g, p1, p1.w * 0.90, p2, p2.w * 0.90, edgeC);
      if (Math.floor(i / 4) % 2 === 0) {                             // dashed lane lines
        const lc = winter ? '#eef3f8' : '#f7f9f9';
        laneDash(g, p1, -p1.w / 3, p2, -p2.w / 3, lc);
        laneDash(g, p1, p1.w / 3, p2, p2.w / 3, lc);
      }
    }

    // Distance haze: softens the far road and ground near the horizon for depth
    const haze = g.createLinearGradient(0, horizon, 0, horizon + H * 0.14);
    haze.addColorStop(0, winter ? 'rgba(226,234,241,0.35)' : 'rgba(226,238,246,0.35)');
    haze.addColorStop(1, 'rgba(226,238,246,0)');
    g.fillStyle = haze;
    g.fillRect(0, horizon, W, H * 0.14);

    // Roadside scenery (trees, animals, flowers, reindeer) - after the road so
    // nothing covers it, before traffic/player so cars drive in front of it.
    drawRoadScenery(g, st, base, winter);
    // Soft vignette: gently darkens the screen edges for a cinematic feel
    const vig = g.createRadialGradient(W / 2, H * 0.52, Math.min(W, H) * 0.42,
      W / 2, H * 0.52, Math.max(W, H) * 0.78);
    vig.addColorStop(0, 'rgba(10,16,28,0)');
    vig.addColorStop(1, 'rgba(10,16,28,0.16)');
    g.fillStyle = vig;
    g.fillRect(0, 0, W, H);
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

  // Soft radial sun glow in the upper sky. Cheap single gradient shared by
  // the driving and border scenes for a warmer, richer sky.
  function drawSunGlow(g, winter) {
    const sx = W * 0.76, sy = H * 0.14;
    const r = Math.min(W, H) * 0.22;
    const glow = g.createRadialGradient(sx, sy, 0, sx, sy, r);
    glow.addColorStop(0, winter ? 'rgba(255,250,235,0.50)' : 'rgba(255,244,194,0.60)');
    glow.addColorStop(0.45, winter ? 'rgba(255,250,235,0.16)' : 'rgba(255,238,160,0.20)');
    glow.addColorStop(1, 'rgba(255,244,194,0)');
    g.fillStyle = glow;
    g.beginPath(); g.arc(sx, sy, r, 0, Math.PI * 2); g.fill();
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
    const ny = nyOn();
    const winter = winterOn();
    const groundY = Math.round(H * 0.70);
    if (ny) {
      drawNYSky(g, st, groundY);
    } else {
      const sky = g.createLinearGradient(0, 0, 0, groundY);
      sky.addColorStop(0, winter ? '#a7bdd2' : '#6db3f2');
      sky.addColorStop(1, winter ? '#e2eaf1' : '#d9eef7');
      g.fillStyle = sky;
      g.fillRect(0, 0, W, groundY);
      drawClouds(g, st);
    }
    drawSkylineStrip(g, groundY, H * 0.07, ny ? 'rgba(24,34,58,0.7)' : (winter ? 'rgba(122,138,163,0.5)' : 'rgba(90,105,130,0.5)'), st.clockMs * 0.003, Math.max(40, W / 16), winter);
    if (ny) drawNYFireworks(g, st);
    // grass + street (winter: snow-covered)
    g.fillStyle = ny ? '#b8c4d0' : (winter ? '#e9eef4' : '#79b34a');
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

    // ETA mini-game timings scale with difficulty (download 5-10s per spec)
    const etaDur = {
      beginner:     { download: 5.0, upload: 4.0, connect: 3.0 },
      intermediate: { download: 7.0, upload: 5.5, connect: 3.5 },
      expert:       { download: 9.5, upload: 6.5, connect: 4.0 }
    }[diff] || { download: 7.0, upload: 5.5, connect: 3.5 };

    // ETA mini-game difficulty: faster NPC competition on higher levels, but
    // Adriano's shove recharges quicker too so he can fight back.
    const etaDiff = {
      beginner:     { npcSpeed: 0.10, pushCd: 3.0 },
      intermediate: { npcSpeed: 0.125, pushCd: 2.4 },
      expert:       { npcSpeed: 0.15, pushCd: 1.8 }
    }[diff] || { npcSpeed: 0.125, pushCd: 2.4 };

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

    const etaHints = isMobile ? [
      'Move with the d-pad to find the blinking signal spots',
      'Stay inside a spot to download the ETA app',
      'Watch out - other travellers shove each other!',
      'Tap the PUSH button to shove nearby travellers away (it recharges)',
      'A hard push resets your download to 0%',
      'After the download, find signal again to upload'
    ] : [
      'Move with WASD or the arrows to find the blinking signal spots',
      'Stay inside a spot to download the ETA app',
      'Watch out - other travellers shove each other!',
      'Press SPACE to shove nearby travellers away (it recharges)',
      'A hard push resets your download to 0%',
      'After the download, find signal again to upload'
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
      // New Year fireworks (only stepped/drawn while nyOn())
      fw: { rockets: [], bursts: [], nextAt: 0 },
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
      // The border control cinematic + the (skeleton) ETA mini-game
      borderStep: 0,       // index into BORDER_STEPS
      borderT: 0,          // seconds in the current border step
      borderScroll: 0,     // world px scrolled while driving to the UK post
      borderPassSent: 0,   // passports launched so far in a hand-over step
      borderPassBack: 0,   // passports returned so far in a return step
      etaT: 0,             // seconds on the ETA waiting-area screen
      etaPick: false,      // the ETA button was clicked
      _etaPanel: null,     // the button rect (filled by renderEta)
      _etaHover: false,    // hover state for the button fx
      // ETA mini-game state (waiting-room signal hunt)
      etaStep: '',          // sub-step machine inside the mini-game
      etaT2: 0,             // seconds in the current eta sub-step
      etaProgress: 0,       // 0..1 download/upload/connect progress
      etaPlayer: null,      // Adriano's avatar state
      etaNpcs: [],          // civilian signal-hunters
      etaZones: [],         // strong-signal areas
      etaPopup: null,       // {title, sub, t, dur, next}
      etaMsg: '', etaMsgT: 0,
      etaScanN: 0,          // passports scanned so far (0..4)
      etaFlights: [],       // passports in flight during scan
      etaAuto: null,        // {x,y} auto-walk target for scripted steps
      etaFade: 0,           // outro fade-out timer
      etaOutroT: 0,         // seconds in the outro car scene
      etaScanT: 0,          // scan-animation timer inside the scanwalk step
      etaWaitT: 0,        // corner-wait timer inside the waitwalk step
      etaScanFlash: 0,      // scanner beam flash timer
      etaPushCd: 0,         // recharge timer for Adriano's shove attack
      etaPushFlash: 0,      // glow timer when the shove recharges
      etaPushFx: 0,         // expanding ring effect after a shove
      etaPushPrevCd: false, // previous recharge state (flash when ready)
      _etaPushRect: null,   // the on-screen shove-button rect (hit test)
      etaCine: 0,          // 0..1 cinematic letterbox fade level
      etaOutroPass: 0,      // passports launched to the officer in the outro
      etaOutroBack: 0,      // passports launched back in the outro
      etaOutroSaid: false,  // farewell bubble shown once
      _mx: 0, _my: 0,     // last pointer position, in canvas coords (for hover)
      _mouseIn: false,    // pointer currently over the canvas
      skipRequested: false,
      _skipPrev: false,    // edge tracking for the Space/Enter skip key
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
      if (st.phase === 'border') { st.skipRequested = true; return; }
      if (st.phase === 'eta') {
        const rect = canvasEl && canvasEl.getBoundingClientRect ? canvasEl.getBoundingClientRect() : null;
        const px = rect && rect.width ? (e.clientX - rect.left) * (W / rect.width) : (e.clientX || 0);
        const py = rect && rect.height ? (e.clientY - rect.top) * (H / rect.height) : (e.clientY || 0);
        const p = st._etaPanel;
        if (p && px >= p.x && px <= p.x + p.w && py >= p.y && py <= p.y + p.h) st.etaPick = true;
        return;
      }
      if (st.phase === 'etagame') {
        // a tap advances a popup (short guard so it cannot be skipped instantly)
        if (st.etaPopup && st.etaPopup.t > 0.4) { st.etaPopup.t = st.etaPopup.dur; return; }
        // a tap on the PUSH button shoves nearby travellers away
        const rect = canvasEl && canvasEl.getBoundingClientRect ? canvasEl.getBoundingClientRect() : null;
        const px = rect && rect.width ? (e.clientX - rect.left) * (W / rect.width) : (e.clientX || 0);
        const py = rect && rect.height ? (e.clientY - rect.top) * (H / rect.height) : (e.clientY || 0);
        const r = st._etaPushRect;
        if (r && px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h) tryEtaPush();
        return;
      }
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
      // test cheat: jump straight to the border control cinematic
      if (cheatBuf.endsWith('border')) {
        cheatBuf = '';
        if (!st.choice) st.choice = 'ferry';
        startBorder();
        return;
      }
      // Dunkirk is not a CITIES entry - it is the brilliant-idea reroute that
      // reaches checkpoint 5 by road. Jump there with the reroute already
      // decided so the Dunkirk arrival + border + ferry flow can be tested.
      if (cheatBuf.endsWith('dunkirk')) {
        cheatBuf = '';
        cheatJumpToCity(5);
        st.ideaShown = true;      // the idea scene already happened
        st.ideaRoute = 'dunkirk'; // arrival becomes Dunkirk -> ferry to Dover
        return;
      }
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
      // NOTE: both routes already passed the border control cinematic (FR
      // exit checks + UK immigration / ETA) before crossing, so Dover is
      // reached cleared. The future visa mini-game hooks into the 'eta' phase.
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
          // train/ferry choice - border control first, then the ferry to Dover.
          st.choice = 'ferry';
          startBorder();
          return;
        }
        // Calais: choose train or ferry for the Channel crossing; the border
        // control cinematic plays right after the choice.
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
      stepNFFireworks(st);

      // rotating hints: 3.5s visible, 1s gap, only while driving
      st.hintT += dts;
      if (st.hintT >= 4.5) { st.hintT -= 4.5; st.hintIdx = (st.hintIdx + 1) % hints.length; }
      st.hintText = (st.phase === 'drive' && st.hintT < 3.5) ? hints[st.hintIdx]
        : (st.phase === 'etagame' && st.hintT < 3.5) ? etaHints[st.hintIdx % etaHints.length] : '';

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

      if (st.skipRequested) {
        st.skipRequested = false;
        if (st.phase === 'intro') beginDrive();
        else if (st.phase === 'border') startEta();
      }
      if (st.choicePick) {
        st.choice = st.choicePick;
        st.choicePick = null;
        // the border control cinematic plays before the Channel crossing
        startBorder();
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
        case 'border':
          updateBorder(dts);
          if ((keys.Space || keys.Enter) && !st._skipPrev) startEta();
          st._skipPrev = !!(keys.Space || keys.Enter);
          break;
        case 'eta':
          st.etaT += dts;
          const etaKey = !!(keys.Space || keys.Enter || touchState.fire);
          if (st.etaPick || (etaKey && !st._skipPrev)) startEtaGame();
          st._skipPrev = etaKey;
          break;
        case 'etagame':
          updateEtaGame(dts);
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

    // ---------------- Border control cinematic + ETA skeleton mini-game ----
    // Both routes (the Calais ferry/Le Shuttle choice and the Dunkirk ferry
    // reroute) pass through this scripted border scene before the Channel
    // crossing: French exit checks first, then UK immigration - where the
    // family learns they need an ETA (Electronic Travel Authorisation,
    // mandatory since 2 April 2025). The ETA screen is a placeholder until
    // the real mini-game instructions arrive.
    function startBorder() {
      st.phase = 'border';
      st.phaseT = 0;
      st.borderStep = 0;
      st.borderT = 0;
      st.borderScroll = 0;
      st.borderPassSent = 0;
      st.borderPassBack = 0;
      st.traffic = [];
      st.speed = 0;
      sfxBeep();
    }

    function startEta() {
      st.phase = 'eta';
      st.phaseT = 0;
      st.etaT = 0;
      st.etaPick = false;
      st._etaPanel = null;
      st._etaHover = false;
      sfxPickup();
    }

    function completeEta() {
      st.etaPick = false;
      sfxClick();
      sfxMission();
      st.phase = 'cinematic';
      st.phaseT = 0;
    }

    // ---------------- ETA mini-game: the waiting-room signal hunt ----------------
    // Reception is terrible at the border waiting area. Adriano must reach the
    // blinking strong-signal spots while other travellers shove each other away:
    //   enter -> seek -> downloading -> (popup) -> scanwalk -> toUpload ->
    //   uploading -> (popup) -> waitwalk -> toConnect -> connecting ->
    //   (popup) -> outro -> the Channel crossing cinematic (as before).
    // Download/upload/connect progress only advances while Adriano stands
    // inside a signal zone in a stable state; any shove resets it to 0%.

    function etaFloorBand() {
      return { top: H * 0.60, bot: H * 0.93 };
    }

    function etaZoneAt(x, y) {
      const zs = st.etaZones;
      for (let i = 0; i < zs.length; i++) {
        const z = zs[i];
        const dx = (x - z.x) / z.rx, dy = (y - z.y) / z.ry;
        if (dx * dx + dy * dy <= 1) return i;
      }
      return -1;
    }

    function etaNearestZoneDist(x, y) {
      let best = 1e9;
      for (const z of st.etaZones) {
        const d = Math.hypot((x - z.x) / z.rx, (y - z.y) / z.ry);
        if (d < best) best = d;
      }
      return best; // ~1.0 at a zone edge, 0 inside
    }

    function etaSignalBars(x, y) {
      if (etaZoneAt(x, y) >= 0) return 4;
      const d = etaNearestZoneDist(x, y);
      const range = 2.6; // zone-radius multiples where the signal dies
      if (d >= range) return 0;
      return Math.max(1, Math.round(3 * (1 - d / range)));
    }

    function etaStepDur() {
      if (st.etaStep === 'downloading') return etaDur.download;
      if (st.etaStep === 'uploading') return etaDur.upload;
      return etaDur.connect;
    }

    function etaStepLabel() {
      if (st.etaStep === 'downloading') return 'Downloading the ETA app';
      if (st.etaStep === 'uploading') return 'Uploading the passports';
      return 'Connecting - refreshing status';
    }

    function setEtaStep(name) {
      st.etaStep = name;
      st.etaT2 = 0;
    }

    function showEtaPopup(title, sub, next, dur) {
      st.etaPopup = { title: title, sub: sub, t: 0, dur: dur || 2.6, next: next };
      sfxMission();
    }

    function etaToast(text, dur) {
      st.etaMsg = text;
      st.etaMsgT = dur || 2.2;
    }

    const ETA_PUSH_CD = etaDiff.pushCd; // seconds for Adriano's shove to recharge (difficulty-scaled)

    // Adriano's shove attack: a wide burst that throws every traveller within
    // reach away from him - randomly they either stumble back on their feet
    // or tumble on their bottom. Only while he is controllable, and it recharges.
    function tryEtaPush() {
      const p = st.etaPlayer;
      if (!p || st.etaPushCd > 0 || p.state !== 'walk') return;
      const pushable = st.etaStep === 'seek' || st.etaStep === 'toUpload' ||
        st.etaStep === 'toConnect' || st.etaStep === 'downloading' ||
        st.etaStep === 'uploading' || st.etaStep === 'connecting';
      if (!pushable) return;
      st.etaPushCd = ETA_PUSH_CD;
      st.etaPushFx = 0.35;
      playSfx('hit', 0.5);
      for (const n of st.etaNpcs) {
        if (n.state !== 'walk') continue;
        const dx = n.x - p.x, dy = n.y - p.y;
        const d = Math.hypot(dx, dy);
        if (d >= (n.w + p.w) * 0.5 + 85) continue; // wide reach around Adriano
        const len = d || 1;
        const hard = Math.random() < 0.45; // random per traveller: tumble or stumble
        const spBase = hard ? W * 0.45 : W * 0.6;
        const sp = spBase * (0.85 + Math.random() * 0.3); // varied strength per push
        n.vx = (dx / len) * sp + (Math.random() - 0.5) * W * 0.04;
        n.vy = (dy / len) * sp * 0.5 + (Math.random() - 0.5) * W * 0.025;
        n.faceDir = n.vx >= 0 ? 1 : -1;
        if (hard) { n.state = 'falling'; n.stateT = 0; n.lieDur = 0.8 + Math.random() * 0.4; }
        else { n.state = 'shoved'; n.stateT = 0.65; }
        n.pushCd = 1.0;
      }
    }

    function startEtaGame() {
      st.etaPick = false;
      sfxClick();
      st.phase = 'etagame';
      st.phaseT = 0;
      setEtaStep('enter');
      st.etaProgress = 0;
      st.etaPopup = null;
      st.etaMsg = '';
      st.etaMsgT = 0;
      st.etaScanN = 0;
      st.etaScanT = 0;
      st.etaWaitT = 0;
      st.etaFlights = [];
      st.etaAuto = null;
      st.etaPushCd = 0;
      st.etaPushFlash = 0;
      st.etaPushFx = 0;
      st.etaPushPrevCd = false;
      st._etaPushRect = null;
      st.etaFade = 0;
      st.etaOutroT = 0;
      st.etaOutroPass = 0;
      st.etaOutroBack = 0;
      st.etaOutroSaid = false;
      st._skipPrev = false;
      st.hintT = 0;
      const band = etaFloorBand();
      const r = Math.min(W, H) * 0.095;
      st.etaZones = [
        { x: W * 0.18, y: band.top + (band.bot - band.top) * 0.32, rx: r, ry: r * 0.5 },
        { x: W * 0.50, y: band.top + (band.bot - band.top) * 0.78, rx: r, ry: r * 0.5 },
        { x: W * 0.82, y: band.top + (band.bot - band.top) * 0.30, rx: r, ry: r * 0.5 }
      ];
      const a = CHARACTERS[0];
      st.etaPlayer = {
        x: W * 0.05, y: band.bot - 4, w: 45, h: 78,
        pal: { skin: a.skin, shirt: a.shirt, pants: a.pants, hair: a.hair },
        female: false, hairLen: 0,
        state: 'walk', stateT: 0, vx: 0, vy: 0,
        walkPhase: 0, moving: false, faceDir: 1, pushCd: 0, lieDur: 0
      };
      st.etaNpcs = makeEtaNpcs(band);
    }

    function makeEtaNpcs(band) {
      const defs = [
        { pal: { skin: '#edbb99', shirt: '#9b59b6', pants: '#34495e', hair: '#f1c40f' }, female: true, hairLen: 18 },
        { pal: { skin: '#f5cba7', shirt: '#e67e22', pants: '#2c3e50', hair: '#6b4226' }, female: false, hairLen: 0 },
        { pal: { skin: '#edbb99', shirt: '#e74c3c', pants: '#2c3e50', hair: '#8e44ad' }, female: true, hairLen: 22 },
        { pal: { skin: '#f5cba7', shirt: '#16a085', pants: '#7f8c8d', hair: '#2b1d12' }, female: false, hairLen: 0 },
        { pal: { skin: '#edbb99', shirt: '#2980b9', pants: '#34495e', hair: '#d35400' }, female: true, hairLen: 15 }
      ];
      const npcs = [];
      for (let i = 0; i < defs.length; i++) {
        const d = defs[i];
        npcs.push({
          x: W * (0.14 + 0.18 * i),
          y: band.top + (band.bot - band.top) * (0.2 + 0.6 * ((i * 37 % 10) / 10)),
          w: 39, h: 66 + (i % 2) * 6,
          pal: d.pal, female: d.female, hairLen: d.hairLen,
          zone: (i + 1) % 3,
          state: 'walk', stateT: 0, vx: 0, vy: 0,
          walkPhase: Math.random() * 6, moving: false, faceDir: 1,
          pushCd: 0.8 + Math.random(), lingerT: 0, lieDur: 0
        });
      }
      return npcs;
    }

    // Advance a shoved/fallen entity through shove -> fall -> lie -> get-up.
    // Returns true once the entity is back on its feet.
    function updateEtaPushState(e, dts) {
      if (e.state === 'shoved') {
        e.x += e.vx * dts;
        e.y += e.vy * dts;
        e.vx *= Math.max(0, 1 - 6 * dts);
        e.vy *= Math.max(0, 1 - 6 * dts);
        e.stateT -= dts;
        if (e.stateT <= 0) { e.state = 'walk'; e.vx = 0; e.vy = 0; }
        return false;
      }
      if (e.state === 'falling') {
        e.stateT += dts;
        e.x += e.vx * dts * 0.4;
        if (e.stateT >= 0.35) { e.state = 'lying'; e.stateT = 0; }
        return false;
      }
      if (e.state === 'lying') {
        e.stateT += dts;
        if (e.stateT >= e.lieDur) { e.state = 'getup'; e.stateT = 0; }
        return false;
      }
      if (e.state === 'getup') {
        e.stateT += dts;
        if (e.stateT >= 0.5) { e.state = 'walk'; e.stateT = 0; }
        return false;
      }
      return true;
    }

    // A shove between two travellers competing for the same signal spot:
    // 70% light (knockback, then resume walking), 30% hard (fall on their
    // bottom, lie for a moment, get up and walk back).
    function etaTryPush(a, b) {
      if (a.pushCd > 0 || b.pushCd > 0) return;
      if (a.state !== 'walk' || b.state !== 'walk') return;
      const da = etaNearestZoneDist(a.x, a.y);
      const db = etaNearestZoneDist(b.x, b.y);
      let pusher = a, pushed = b;
      const aIsPlayer = a === st.etaPlayer;
      if (aIsPlayer || b === st.etaPlayer) {
        // Desperation rule: signal-hunters shove Adriano out aggressively.
        // If he is standing inside a signal zone, an NPC always wins the
        // shove no matter who is closer - he can never camp there safely.
        const npc = aIsPlayer ? b : a;
        const adri = aIsPlayer ? a : b;
        if (etaNearestZoneDist(adri.x, adri.y) < 1.0) { pusher = npc; pushed = adri; }
        else if (db < da - 0.05) { pusher = b; pushed = a; }
        else if (Math.abs(da - db) <= 0.05 && Math.random() < 0.5) { pusher = b; pushed = a; }
      } else {
        if (db < da - 0.05) { pusher = b; pushed = a; }
        else if (Math.abs(da - db) <= 0.05 && Math.random() < 0.5) { pusher = b; pushed = a; }
      }
      const dx = pushed.x - pusher.x;
      const dy = pushed.y - pusher.y;
      const len = Math.hypot(dx, dy) || 1;
      // Shoves aimed at Adriano inside a zone are meaner: higher hard-push
      // chance and stronger knockback, so he really gets thrown out.
      const desperate = pushed === st.etaPlayer && etaNearestZoneDist(pushed.x, pushed.y) < 1.0;
      const hard = Math.random() < (desperate ? 0.5 : 0.3);
      const sp = hard ? (desperate ? W * 0.13 : W * 0.09) : (desperate ? W * 0.26 : W * 0.20);
      pushed.vx = (dx / len) * sp + (Math.random() - 0.5) * W * 0.03;
      pushed.vy = (dy / len) * sp * 0.5 + (Math.random() - 0.5) * W * 0.02;
      pushed.faceDir = pushed.vx >= 0 ? 1 : -1; // fall away from the pusher
      if (hard) {
        pushed.state = 'falling';
        pushed.stateT = 0;
        pushed.lieDur = 1.0 + Math.random() * 0.4;
      } else {
        pushed.state = 'shoved';
        pushed.stateT = 0.45;
      }
      pusher.pushCd = 1.6 + Math.random() * 1.4;
      pushed.pushCd = 0.9;
      playSfx('hit', 0.4);
    }

    function updateEtaNpcs(dts) {
      const band = etaFloorBand();
      for (const e of st.etaNpcs) {
        e.pushCd = Math.max(0, e.pushCd - dts);
        if (!updateEtaPushState(e, dts)) {
          e.x = Math.max(W * 0.04, Math.min(W * 0.96, e.x));
          e.y = Math.max(band.top + 6, Math.min(band.bot, e.y));
          e.moving = e.state === 'shoved';
          if (e.state === 'shoved') e.walkPhase += dts * 14;
          continue;
        }
        if (e.state === 'linger') {
          e.lingerT -= dts;
          e.moving = false;
          if (e.lingerT <= 0) {
            let z = e.zone;
            while (z === e.zone) z = Math.floor(Math.random() * st.etaZones.length);
            e.zone = z;
            e.state = 'walk';
          }
          continue;
        }
        const z = st.etaZones[e.zone % st.etaZones.length];
        const dx = z.x - e.x, dy = z.y - e.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 16) {
          e.state = 'linger';
          e.lingerT = 1.1 + Math.random() * 1.5;
          e.moving = false;
        } else {
          const sp = W * etaDiff.npcSpeed;
          e.x += (dx / dist) * sp * dts;
          e.y += (dy / dist) * sp * dts;
          e.faceDir = dx >= 0 ? 1 : -1;
          e.moving = true;
          e.walkPhase += dts * 10;
        }
        e.x = Math.max(W * 0.04, Math.min(W * 0.96, e.x));
        e.y = Math.max(band.top + 6, Math.min(band.bot, e.y));
      }
      // shove checks: NPC vs NPC (same-spot competition) and NPC vs Adriano
      const interactive = st.etaStep === 'seek' || st.etaStep === 'toUpload' ||
        st.etaStep === 'toConnect' || st.etaStep === 'downloading' ||
        st.etaStep === 'uploading' || st.etaStep === 'connecting';
      const p = st.etaPlayer;
      for (let i = 0; i < st.etaNpcs.length; i++) {
        for (let j = i + 1; j < st.etaNpcs.length; j++) {
          const a = st.etaNpcs[i], b = st.etaNpcs[j];
          if (a.zone !== b.zone) continue;
          if (Math.hypot(a.x - b.x, a.y - b.y) < (a.w + b.w) * 0.5 + 6) etaTryPush(a, b);
        }
        const n = st.etaNpcs[i];
        if (interactive && p.state === 'walk' &&
            Math.hypot(n.x - p.x, n.y - p.y) < (n.w + p.w) * 0.5 + 6) {
          etaTryPush(n, p);
        }
      }
    }

    function moveEtaPlayer(p, dts) {
      p.pushCd = Math.max(0, p.pushCd - dts);
      if (!updateEtaPushState(p, dts)) {
        const band = etaFloorBand();
        p.x = Math.max(W * 0.04, Math.min(W * 0.96, p.x));
        p.y = Math.max(band.top + 6, Math.min(band.bot, p.y));
        p.moving = p.state === 'shoved';
        if (p.state === 'shoved') p.walkPhase += dts * 14;
        return;
      }
      let mx = 0, my = 0;
      if (keys.ArrowLeft || keys.KeyA || touchState.left) mx -= 1;
      if (keys.ArrowRight || keys.KeyD || touchState.right) mx += 1;
      if (keys.ArrowUp || keys.KeyW || touchState.up) my -= 1;
      if (keys.ArrowDown || keys.KeyS || touchState.down) my += 1;
      const band = etaFloorBand();
      if (mx !== 0 || my !== 0) {
        const len = Math.hypot(mx, my);
        const sp = W * 0.13;
        p.x += (mx / len) * sp * dts;
        p.y += (my / len) * sp * dts;
        p.faceDir = mx !== 0 ? (mx > 0 ? 1 : -1) : p.faceDir;
        p.moving = true;
        p.walkPhase += dts * 10;
      } else {
        p.moving = false;
      }
      p.x = Math.max(W * 0.04, Math.min(W * 0.96, p.x));
      p.y = Math.max(band.top + 6, Math.min(band.bot, p.y));
    }

    function launchEtaFlight(kind) {
      const p = st.etaPlayer;
      const band = etaFloorBand();
      const pw = Math.max(40, W * 0.055), ph = pw * 1.7;
      const phoneC = { x: 16 + pw / 2, y: 14 + ph / 2 };
      const os = H * 0.0016;
      const hand = { x: W * 0.57 - 34 * os, y: H * 0.80 - 2 - 52 * os };
      let p0, p1;
      if (kind === 'scan') {
        p0 = { x: W * 0.12 + 30, y: band.bot - 16 };
        p1 = phoneC;
      } else if (kind === 'outro_in') {
        p0 = { x: W * 0.46 - 10, y: H * 0.80 - 40 };
        p1 = hand;
      } else {
        p0 = hand;
        p1 = { x: W * 0.46 - 10, y: H * 0.80 - 40 };
      }
      st.etaFlights.push({ kind: kind, p0: p0, p1: p1, t: 0, dur: kind === 'scan' ? 0.6 : 0.5 });
    }

    function updateEtaFlights(dts) {
      for (let i = st.etaFlights.length - 1; i >= 0; i--) {
        const f = st.etaFlights[i];
        f.t += dts;
        if (f.t >= f.dur) {
          st.etaFlights.splice(i, 1);
          if (f.kind === 'scan') { st.etaScanN++; st.etaScanFlash = 0.3; sfxBeep(); }
        }
      }
    }

    function onEtaProgressDone() {
      if (st.etaStep === 'downloading') {
        showEtaPopup('ETA app downloaded!', 'Now scan all 4 passports with the app.', 'scanwalk', 2.6);
        sfxPickup();
      } else if (st.etaStep === 'uploading') {
        showEtaPopup('All passports uploaded!', 'Sent for validation - now wait for the approval.', 'waitwalk', 2.6);
        sfxPickup();
      } else {
        showEtaPopup('ETA APPROVED!', 'Verification successful - back to the car!', 'outro', 2.8);
        sfxCoin();
      }
    }

    function updateEtaGame(dts) {
      const p = st.etaPlayer;
      st.etaT2 += dts;
      // shove-attack recharge bookkeeping (flash + beep the moment it is ready)
      if (st.etaPushCd > 0) st.etaPushCd = Math.max(0, st.etaPushCd - dts);
      if (st.etaPushFx > 0) st.etaPushFx = Math.max(0, st.etaPushFx - dts);
      if (st.etaPushFlash > 0) st.etaPushFlash = Math.max(0, st.etaPushFlash - dts);
      const cdNow = st.etaPushCd > 0;
      if (st.etaPushPrevCd && !cdNow) { st.etaPushFlash = 0.5; sfxBeep(); }
      st.etaPushPrevCd = cdNow;
      // Cinematic letterbox: bars fade in while Adriano is uncontrollable
      // during the scripted ETA gameplay beats (walk-in, scan walk, wait
      // walk) and fade out when he is back under control. The outro plays
      // WITHOUT the letterbox.
      const cineStep = st.etaStep === 'enter' || st.etaStep === 'scanwalk' ||
        st.etaStep === 'waitwalk';
      st.etaCine += ((cineStep ? 1 : 0) - st.etaCine) * Math.min(1, 3 * dts);
      if (st.etaMsgT > 0) st.etaMsgT = Math.max(0, st.etaMsgT - dts);
      if (st.etaScanFlash > 0) st.etaScanFlash = Math.max(0, st.etaScanFlash - dts);

      // popups freeze the world; Space/tap or the timer advances them.
      // The skip rising-edge is tracked every frame (not only while a popup
      // is up), so a stale held key from a previous popup cannot swallow the
      // next Space/tap press.
      const skip = !!(keys.Space || keys.Enter || touchState.fire);
      const skipEdge = skip && !st._skipPrev;
      st._skipPrev = skip;
      if (st.etaPopup) {
        st.etaPopup.t += dts;
        if (st.etaPopup.t >= st.etaPopup.dur || skipEdge) {
          const next = st.etaPopup.next;
          st.etaPopup = null;
          setEtaStep(next);
        }
        return;
      }

      // Space (rising edge) shoves nearby travellers away - the popup branch
      // above freezes the world, so the two can never fight over one press.
      const pushable = st.etaStep === 'seek' || st.etaStep === 'toUpload' ||
        st.etaStep === 'toConnect' || st.etaStep === 'downloading' ||
        st.etaStep === 'uploading' || st.etaStep === 'connecting';
      if (skipEdge && pushable) tryEtaPush();

      updateEtaNpcs(dts);
      updateEtaFlights(dts);

      switch (st.etaStep) {
        case 'enter': {
          // establishing shot: Adriano walks in from the left edge
          p.moving = p.x < W * 0.13;
          if (p.moving) {
            p.x += W * 0.10 * dts;
            p.faceDir = 1;
            p.walkPhase += dts * 10;
          }
          if (st.etaT2 >= 2.6) {
            etaToast('No signal here... I need to find a spot!', 2.4);
            setEtaStep('seek');
          }
          break;
        }
        case 'seek': case 'toUpload': case 'toConnect': {
          moveEtaPlayer(p, dts);
          if (p.state === 'walk' && etaZoneAt(p.x, p.y) >= 0) {
            if (st.etaStep === 'seek') {
              etaToast('Strong signal! Downloading the ETA app...', 2.2);
              sfxBeep();
              st.etaProgress = 0;
              setEtaStep('downloading');
            } else if (st.etaStep === 'toUpload') {
              etaToast('Reception found! Uploading the passports...', 2.2);
              sfxBeep();
              st.etaProgress = 0;
              setEtaStep('uploading');
            } else {
              etaToast('Connecting to UKVI to check the status...', 2.2);
              sfxBeep();
              st.etaProgress = 0;
              setEtaStep('connecting');
            }
          }
          break;
        }
        case 'downloading': case 'uploading': case 'connecting': {
          moveEtaPlayer(p, dts);
          const stable = p.state === 'walk';
          const inZone = etaZoneAt(p.x, p.y) >= 0;
          if (!stable && st.etaProgress > 0.02) {
            st.etaProgress = 0;
            etaToast('Pushed out of the signal! Back to 0%...', 2.4);
            playSfx('hurt', 0.7);
          } else if (stable && !inZone && st.etaProgress > 0.02) {
            st.etaProgress = 0;
            etaToast('Signal lost! Back to 0% - find a spot again!', 2.4);
            playSfx('hurt', 0.7);
          } else if (stable && inZone) {
            st.etaProgress += dts / etaStepDur();
            if (st.etaProgress >= 1) {
              st.etaProgress = 0;
              onEtaProgressDone();
            }
          }
          break;
        }
        case 'scanwalk': {
          // scripted: walk to the corner, then scan the 4 passports
          if (!st.etaAuto) {
            const band = etaFloorBand();
            st.etaAuto = { x: W * 0.12, y: band.top + (band.bot - band.top) * 0.35 };
          }
          const dx = st.etaAuto.x - p.x, dy = st.etaAuto.y - p.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 6 && p.state === 'walk') {
            const sp = W * 0.12;
            p.x += (dx / dist) * sp * dts;
            p.y += (dy / dist) * sp * dts;
            p.faceDir = dx >= 0 ? 1 : -1;
            p.moving = true;
            p.walkPhase += dts * 10;
            st.etaScanT = 0;
          } else {
            p.moving = false;
            st.etaScanT += dts;
            const n = Math.min(4, Math.floor(st.etaScanT / 0.55) + 1);
            while (st.etaScanN + st.etaFlights.length < n && st.etaScanN + st.etaFlights.length < 4) {
              launchEtaFlight('scan');
              sfxClick();
            }
            if (st.etaScanN >= 4 && st.etaFlights.length === 0 && st.etaScanT > 2.6) {
              etaToast('All 4 passports scanned! Now find signal to upload.', 2.6);
              setEtaStep('toUpload');
            }
          }
          break;
        }
        case 'waitwalk': {
          // scripted: walk back to the corner and wait for the approval
          if (!st.etaAuto) {
            const band = etaFloorBand();
            st.etaAuto = { x: W * 0.12, y: band.top + (band.bot - band.top) * 0.35 };
          }
          const dx = st.etaAuto.x - p.x, dy = st.etaAuto.y - p.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 6 && p.state === 'walk') {
            const sp = W * 0.12;
            p.x += (dx / dist) * sp * dts;
            p.y += (dy / dist) * sp * dts;
            p.faceDir = dx >= 0 ? 1 : -1;
            p.moving = true;
            p.walkPhase += dts * 10;
            st.etaWaitT = 0;
          } else {
            p.moving = false;
            st.etaWaitT += dts;
            if (st.etaWaitT >= 2.4) {
              etaToast('Find a reception spot to check the status!', 2.6);
              setEtaStep('toConnect');
            }
          }
          break;
        }
        case 'outro': {
          updateEtaOutro(dts);
          break;
        }
      }
    }

    function updateEtaOutro(dts) {
      st.etaOutroT += dts;
      const t = st.etaOutroT;
      // the officer takes the 4 passports again: launches from 1.8s, 0.45s apart
      if (t >= 1.8) {
        const n = Math.min(4, Math.floor((t - 1.8) / 0.45) + 1);
        while (st.etaOutroPass < n) {
          st.etaOutroPass++;
          launchEtaFlight('outro_in');
          sfxClick();
        }
      }
      // he hands them back: from 7.0s, staggered 0.25s apart
      if (t >= 7.0) {
        const n = Math.min(4, Math.floor((t - 7.0) / 0.25) + 1);
        while (st.etaOutroBack < n) {
          st.etaOutroBack++;
          launchEtaFlight('outro_out');
        }
      }
      if (t >= 5.0 && !st.etaOutroSaid) { st.etaOutroSaid = true; sfxMission(); }
      if (t >= 10.2) completeEta();
    }

    // ---- rendering ----

    function drawEtaRoom(g, st) {
      const band = etaFloorBand();
      // wall with a soft gradient + wainscot line
      const wall = g.createLinearGradient(0, 0, 0, band.top);
      wall.addColorStop(0, '#e7edf3');
      wall.addColorStop(1, '#c2ccd6');
      g.fillStyle = wall;
      g.fillRect(0, 0, W, band.top);
      g.fillStyle = 'rgba(90,102,116,0.35)';
      g.fillRect(0, band.top - 6, W, 6);
      // high windows with a hint of sky outside
      const winW = Math.min(W * 0.13, 120), winH = H * 0.13;
      for (let i = 0; i < 3; i++) {
        const wx = W * (0.16 + 0.30 * i) - winW / 2;
        const wy = H * 0.10;
        const sky = g.createLinearGradient(0, wy, 0, wy + winH);
        sky.addColorStop(0, '#9cc7ee');
        sky.addColorStop(1, '#dcebf7');
        g.fillStyle = sky;
        if (g.roundRect) { g.beginPath(); g.roundRect(wx, wy, winW, winH, 6); g.fill(); }
        else g.fillRect(wx, wy, winW, winH);
        g.strokeStyle = '#8fa3b0';
        g.lineWidth = 3;
        if (g.roundRect) { g.beginPath(); g.roundRect(wx, wy, winW, winH, 6); g.stroke(); }
        else g.strokeRect(wx, wy, winW, winH);
        g.beginPath(); g.moveTo(wx + winW / 2, wy); g.lineTo(wx + winW / 2, wy + winH); g.stroke();
      }
      // "WAITING AREA" sign
      const sgw = Math.min(W * 0.36, 280), sgh = Math.max(24, H * 0.055);
      g.fillStyle = '#1f3a5f';
      if (g.roundRect) { g.beginPath(); g.roundRect((W - sgw) / 2, H * 0.27, sgw, sgh, 6); g.fill(); }
      else g.fillRect((W - sgw) / 2, H * 0.27, sgw, sgh);
      g.strokeStyle = '#ffd166';
      g.lineWidth = 2;
      if (g.roundRect) { g.beginPath(); g.roundRect((W - sgw) / 2, H * 0.27, sgw, sgh, 6); g.stroke(); }
      else g.strokeRect((W - sgw) / 2, H * 0.27, sgw, sgh);
      g.fillStyle = '#ffffff';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = 'bold ' + Math.round(sgh * 0.44) + 'px sans-serif';
      g.fillText('WAITING AREA', W / 2, H * 0.27 + sgh / 2 + 1);
      // floor with a gradient + tile seams
      const floor = g.createLinearGradient(0, band.top, 0, H);
      floor.addColorStop(0, '#98a5b2');
      floor.addColorStop(1, '#7c8996');
      g.fillStyle = floor;
      g.fillRect(0, band.top, W, H - band.top);
      g.strokeStyle = 'rgba(60,70,84,0.30)';
      g.lineWidth = 1.5;
      for (let i = 1; i < 6; i++) {
        const ty = band.top + (H - band.top) * (i / 6);
        g.beginPath(); g.moveTo(0, ty); g.lineTo(W, ty); g.stroke();
      }
      // benches along the wall + a potted plant in the corner
      const benchY = band.top + (band.bot - band.top) * 0.10;
      for (const bx of [W * 0.10, W * 0.90]) {
        g.fillStyle = 'rgba(52,62,76,0.8)';
        g.fillRect(bx - 44, benchY - 24, 88, 7);
        g.fillRect(bx - 44, benchY - 48, 88, 6);
        g.fillRect(bx - 40, benchY - 17, 6, 17);
        g.fillRect(bx + 34, benchY - 17, 6, 17);
      }
      const px = W * 0.045, py = band.top + (band.bot - band.top) * 0.55;
      g.fillStyle = '#8d5524';
      g.fillRect(px - 10, py - 16, 20, 16);
      g.fillStyle = winterOn() ? '#4e6b52' : '#2e7d32';
      g.beginPath(); g.ellipse(px, py - 30, 16, 18, 0, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.ellipse(px - 10, py - 22, 10, 9, 0, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.ellipse(px + 10, py - 22, 10, 9, 0, 0, Math.PI * 2); g.fill();
    }

    function drawEtaZones(g, st) {
      const t = st.clockMs * 0.001;
      for (const z of st.etaZones) {
        // soft floor glow
        const grad = g.createRadialGradient(z.x, z.y, 4, z.x, z.y, z.rx);
        grad.addColorStop(0, 'rgba(46,204,113,0.30)');
        grad.addColorStop(1, 'rgba(46,204,113,0)');
        g.fillStyle = grad;
        g.beginPath(); g.ellipse(z.x, z.y, z.rx, z.ry, 0, 0, Math.PI * 2); g.fill();
        // three expanding, fading rings (blinking pulse)
        for (let k = 0; k < 3; k++) {
          const kk = ((t / 1.6) + k / 3) % 1;
          const rr = z.rx * (0.30 + 0.70 * kk);
          const alpha = 0.55 * (1 - kk);
          g.strokeStyle = 'rgba(46,204,113,' + alpha.toFixed(3) + ')';
          g.lineWidth = 3;
          g.beginPath(); g.ellipse(z.x, z.y, rr, rr * 0.5, 0, 0, Math.PI * 2); g.stroke();
        }
        // 4G badge floating above the spot
        const bw = 34, bh = 18;
        const bxx = z.x - bw / 2, byy = z.y - z.ry - 26 + Math.sin(t * 2.2) * 3;
        g.fillStyle = 'rgba(31,58,95,0.9)';
        if (g.roundRect) { g.beginPath(); g.roundRect(bxx, byy, bw, bh, 5); g.fill(); }
        else g.fillRect(bxx, byy, bw, bh);
        g.strokeStyle = '#2ecc71';
        g.lineWidth = 1.5;
        if (g.roundRect) { g.beginPath(); g.roundRect(bxx, byy, bw, bh, 5); g.stroke(); }
        else g.strokeRect(bxx, byy, bw, bh);
        g.fillStyle = '#2ecc71';
        g.font = 'bold 11px sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText('4G', z.x, byy + bh / 2 + 1);
      }
    }

    function drawEtaPerson(g, e, st) {
      const skin = getCharacterSkin();
      // ground shadow
      g.fillStyle = 'rgba(0,0,0,0.22)';
      g.beginPath(); g.ellipse(e.x, e.y + 2, e.w * 0.55, e.w * 0.2, 0, 0, Math.PI * 2); g.fill();
      g.save();
      if (e.state === 'falling' || e.state === 'lying' || e.state === 'getup') {
        // rotate around the feet toward lying, away from the pusher
        let ang = 0;
        const dir = e.faceDir || 1;
        if (e.state === 'falling') ang = Math.min(1, e.stateT / 0.35) * (Math.PI / 2) * dir;
        else if (e.state === 'lying') ang = (Math.PI / 2) * dir;
        else ang = (1 - Math.min(1, e.stateT / 0.5)) * (Math.PI / 2) * dir;
        g.translate(e.x, e.y);
        g.rotate(ang);
        g.translate(-e.x, -e.y);
      }
      skin.drawCharacter(g, {
        x: e.x - e.w / 2, y: e.y - e.h, w: e.w, h: e.h,
        palette: e.pal, facing: e.faceDir || 1,
        walkPhase: e.walkPhase, moving: e.moving, time: st.clockMs,
        build: e.female ? 'female' : undefined, hairLen: e.hairLen
      });
      g.restore();
    }

    function drawEtaPhoneHud(g, st) {
      const p = st.etaPlayer;
      const px = 16, py = 14;
      const pw = Math.max(40, W * 0.055), ph = pw * 1.7;
      // phone body + screen
      g.fillStyle = '#22303f';
      if (g.roundRect) { g.beginPath(); g.roundRect(px, py, pw, ph, 7); g.fill(); }
      else g.fillRect(px, py, pw, ph);
      g.fillStyle = '#0e1621';
      if (g.roundRect) { g.beginPath(); g.roundRect(px + 4, py + 4, pw - 8, ph - 8, 4); g.fill(); }
      else g.fillRect(px + 4, py + 4, pw - 8, ph - 8);
      // signal bars (ascending)
      const bars = etaSignalBars(p.x, p.y);
      const barCol = bars === 4 ? '#2ecc71' : (bars > 0 ? '#f1c40f' : 'rgba(255,255,255,0.16)');
      for (let i = 0; i < 4; i++) {
        g.fillStyle = i < bars ? barCol : 'rgba(255,255,255,0.14)';
        const bh = 6 + i * 4;
        g.fillRect(px + 7 + i * 7, py + ph - 10 - bh, 5, bh);
      }
      // app icon glows on the screen once the app is downloaded
      if (st.etaStep !== 'enter' && st.etaStep !== 'seek' && st.etaStep !== 'downloading') {
        g.fillStyle = '#2ecc71';
        if (g.roundRect) { g.beginPath(); g.roundRect(px + pw / 2 - 8, py + 10, 16, 16, 4); g.fill(); }
        else g.fillRect(px + pw / 2 - 8, py + 10, 16, 16);
      }
      // label under the phone
      const label = bars === 4 ? '4G' : (bars > 0 ? 'weak signal' : 'no signal');
      g.fillStyle = 'rgba(20,26,40,0.75)';
      const lw = Math.max(64, pw + 24);
      if (g.roundRect) { g.beginPath(); g.roundRect(px - 4, py + ph + 6, lw, 20, 6); g.fill(); }
      else g.fillRect(px - 4, py + ph + 6, lw, 20);
      g.fillStyle = bars === 4 ? '#2ecc71' : (bars > 0 ? '#f1c40f' : '#e74c3c');
      g.font = 'bold 12px sans-serif';
      g.textAlign = 'left';
      g.textBaseline = 'middle';
      g.fillText(label, px + 4, py + ph + 16);
    }

    function drawEtaProgress(g, st) {
      const bw = Math.min(W * 0.42, 330), bh = 20;
      const bx = (W - bw) / 2, by = 18;
      g.fillStyle = 'rgba(20,26,40,0.78)';
      if (g.roundRect) { g.beginPath(); g.roundRect(bx - 8, by - 6, bw + 16, bh + 30, 9); g.fill(); }
      else g.fillRect(bx - 8, by - 6, bw + 16, bh + 30);
      g.fillStyle = 'rgba(255,255,255,0.14)';
      if (g.roundRect) { g.beginPath(); g.roundRect(bx, by, bw, bh, 6); g.fill(); }
      else g.fillRect(bx, by, bw, bh);
      const pct = Math.max(0, Math.min(1, st.etaProgress));
      if (pct > 0) {
        g.fillStyle = '#2ecc71';
        if (g.roundRect) { g.beginPath(); g.roundRect(bx, by, bw * pct, bh, 6); g.fill(); }
        else g.fillRect(bx, by, bw * pct, bh);
      }
      g.fillStyle = '#ffeaa7';
      g.font = 'bold 13px sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(etaStepLabel() + '... ' + Math.round(pct * 100) + '%', W / 2, by + bh + 12);
    }

    function drawEtaPushButton(g, st) {
      const pushable = st.etaStep === 'seek' || st.etaStep === 'toUpload' ||
        st.etaStep === 'toConnect' || st.etaStep === 'downloading' ||
        st.etaStep === 'uploading' || st.etaStep === 'connecting';
      if (!pushable || st.etaPopup) { st._etaPushRect = null; return; }
      const cx = W - 52, cy = H - 108, r = 26;
      st._etaPushRect = { x: cx - r - 8, y: cy - r - 8, w: (r + 8) * 2, h: (r + 8) * 2 + 22 };
      const pct = Math.max(0, Math.min(1, 1 - st.etaPushCd / ETA_PUSH_CD));
      const ready = pct >= 1;
      g.save();
      // pulse glow while ready, bright flash the moment it recharges
      if (st.etaPushFlash > 0 || (ready && Math.sin(st.clockMs * 0.006) > 0)) {
        g.beginPath(); g.arc(cx, cy, r + 6, 0, Math.PI * 2);
        g.fillStyle = 'rgba(76,209,54,' + (0.22 + 0.14 * Math.sin(st.clockMs * 0.006)).toFixed(2) + ')';
        g.fill();
      }
      g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2);
      g.fillStyle = 'rgba(20,26,40,0.55)';
      g.fill();
      // charge ring
      g.lineWidth = 5;
      g.strokeStyle = 'rgba(255,255,255,0.14)';
      g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke();
      if (ready) {
        g.strokeStyle = '#4cd137';
        g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke();
      } else if (pct > 0) {
        g.strokeStyle = '#ff9f43';
        g.beginPath();
        g.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pct);
        g.stroke();
      }
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = ready ? '#ffffff' : 'rgba(255,255,255,0.55)';
      g.font = 'bold ' + Math.round(r * 0.8) + 'px sans-serif';
      g.fillText('P', cx, cy + 1);
      g.textBaseline = 'alphabetic';
      g.font = 'bold ' + Math.max(10, Math.round(H * 0.018)) + 'px sans-serif';
      g.fillStyle = '#dfe6e9';
      g.fillText(isMobile ? 'TAP' : 'SPACE', cx, cy + r + 14);
      g.restore();
    }

    function drawEtaLetterbox(g, st) {
      if (st.etaCine <= 0.01) return;
      const bh = H * 0.085 * st.etaCine;
      g.fillStyle = '#000000';
      g.fillRect(0, 0, W, bh);
      g.fillRect(0, H - bh, W, bh);
    }

    function drawEtaPopup(g, st) {
      const pu = st.etaPopup;
      if (!pu) return;
      const a = Math.min(1, pu.t / 0.25);
      g.fillStyle = 'rgba(10,14,22,' + (0.55 * a).toFixed(3) + ')';
      g.fillRect(0, 0, W, H);
      const pw = Math.min(W * 0.7, 460), ph = Math.min(H * 0.30, 170);
      const px = (W - pw) / 2, py = (H - ph) / 2;
      const grow = 0.9 + 0.1 * Math.min(1, pu.t / 0.3);
      g.save();
      g.translate(W / 2, H / 2);
      g.scale(grow, grow);
      g.translate(-W / 2, -H / 2);
      g.globalAlpha = a;
      g.fillStyle = '#f4f8fb';
      if (g.roundRect) { g.beginPath(); g.roundRect(px, py, pw, ph, 14); g.fill(); }
      else g.fillRect(px, py, pw, ph);
      g.strokeStyle = '#2ecc71';
      g.lineWidth = 3;
      if (g.roundRect) { g.beginPath(); g.roundRect(px, py, pw, ph, 14); g.stroke(); }
      else g.strokeRect(px, py, pw, ph);
      g.fillStyle = '#1e8449';
      g.font = 'bold ' + Math.round(Math.min(30, H * 0.05)) + 'px sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(pu.title, W / 2, py + ph * 0.34);
      g.fillStyle = 'rgba(44,62,80,0.85)';
      g.font = Math.round(Math.min(17, H * 0.030)) + 'px sans-serif';
      g.fillText(pu.sub, W / 2, py + ph * 0.60);
      g.fillStyle = 'rgba(44,62,80,0.55)';
      g.font = Math.round(Math.min(13, H * 0.022)) + 'px sans-serif';
      g.fillText('(tap or press Space)', W / 2, py + ph * 0.82);
      g.restore();
    }

    function drawEtaMsg(g, st) {
      if (st.etaMsgT <= 0 || !st.etaMsg) return;
      const a = Math.min(1, st.etaMsgT / 0.4);
      g.save();
      g.globalAlpha = a;
      g.font = 'bold ' + Math.round(Math.min(16, H * 0.028)) + 'px sans-serif';
      const tw = g.measureText ? g.measureText(st.etaMsg).width : st.etaMsg.length * 8;
      const hw = Math.min(tw + 30, W - 24);
      g.fillStyle = 'rgba(20,26,40,0.8)';
      if (g.roundRect) { g.beginPath(); g.roundRect((W - hw) / 2, H * 0.40, hw, 34, 10); g.fill(); }
      else g.fillRect((W - hw) / 2, H * 0.40, hw, 34);
      g.fillStyle = '#ffeaa7';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(st.etaMsg, W / 2, H * 0.40 + 17);
      g.restore();
    }

    function renderEtaGame(g, st) {
      const band = etaFloorBand();
      const sc = Math.max(0.85, Math.min(1.25, H / 600));
      if (st.etaStep === 'outro') {
        renderEtaOutro(g, st);
        return;
      }
      drawEtaRoom(g, st);
      drawEtaZones(g, st);
      // passport stack at the corner (the family's documents waiting to be scanned)
      if (st.etaStep === 'scanwalk' || st.etaStep === 'waitwalk') {
        const sx = W * 0.12 + 30, sy = band.bot - 16;
        const left = 4 - st.etaScanN - st.etaFlights.length;
        for (let i = 0; i < Math.max(0, left); i++) {
          drawPassport(g, sx, sy - i * 5, -0.15 + i * 0.05, 0.9);
        }
      }
      // entities sorted by feet y so nearer ones overlap farther ones
      const ents = st.etaNpcs.concat([st.etaPlayer]);
      ents.sort(function (a, b) { return a.y - b.y; });
      for (const e of ents) drawEtaPerson(g, e, st);
      // passports in flight + the scanner beam during the scan step
      for (const f of st.etaFlights) {
        const pos = borderFlightPos(f.p0, f.p1, Math.min(1, f.t / f.dur));
        if (f.kind === 'scan' && st.etaScanFlash > 0) {
          const pw = Math.max(40, W * 0.055), ph = pw * 1.7;
          g.strokeStyle = 'rgba(46,204,113,' + (st.etaScanFlash * 2).toFixed(3) + ')';
          g.lineWidth = 2;
          g.beginPath(); g.moveTo(16 + pw / 2, 14 + ph / 2); g.lineTo(pos.x, pos.y); g.stroke();
        }
        drawPassport(g, pos.x, pos.y, f.t * 6, 0.9);
      }
      drawEtaPhoneHud(g, st);
      const progStep = st.etaStep === 'downloading' || st.etaStep === 'uploading' || st.etaStep === 'connecting';
      if (progStep) drawEtaProgress(g, st);
      // expanding shove ring right after Adriano's push
      if (st.etaPushFx > 0) {
        const k = 1 - st.etaPushFx / 0.35;
        g.strokeStyle = 'rgba(255,255,255,' + Math.min(0.8, st.etaPushFx * 2).toFixed(3) + ')';
        g.lineWidth = 3;
        g.beginPath();
        g.arc(st.etaPlayer.x, st.etaPlayer.y - st.etaPlayer.h * 0.5,
          (st.etaPlayer.w * 0.5 + 85) * (0.5 + k * 0.9), 0, Math.PI * 2);
        g.stroke();
      }
      // Adriano's speech bubbles during the scripted beats
      const p = st.etaPlayer;
      if (st.etaStep === 'enter' && st.etaT2 < 2.4) {
        drawSpeechBubble(g, p.x, p.y - p.h - 6, 'No signal! I must find a spot!', sc, '#ffffff', 1, 'down');
      } else if (st.etaStep === 'scanwalk' && !p.moving) {
        drawSpeechBubble(g, p.x, p.y - p.h - 6, 'Scanning the passports...', sc, '#ffffff', 1, 'down');
      } else if (st.etaStep === 'waitwalk' && !p.moving) {
        drawSpeechBubble(g, p.x, p.y - p.h - 6, 'Waiting for approval... need signal!', sc, '#ffffff', 1, 'down');
      }
      // bottom rotating hint (same style as the driving hints; hidden while
      // the letterbox bars would cover it)
      if (st.hintText && st.etaCine < 0.25) {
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
      drawEtaPushButton(g, st);
      drawEtaPopup(g, st);
      drawEtaMsg(g, st);
      // fade in from the waiting-area screen
      const fa = 1 - Math.min(1, st.phaseT / 0.6);
      if (fa > 0) {
        g.fillStyle = 'rgba(0,0,0,' + fa.toFixed(3) + ')';
        g.fillRect(0, 0, W, H);
      }
      drawEtaLetterbox(g, st);
    }

    function renderEtaOutro(g, st) {
      // roadside scene mirroring the border cinematic: sky, grass, road,
      // UK booth on the right, the Duster at the window, officer re-checks.
      const winter = winterOn();
      const t = st.etaOutroT;
      const groundY = Math.round(H * 0.70);
      const roadY = Math.round(H * 0.80);
      const sc = Math.max(0.85, Math.min(1.25, H / 600));
      const sky = g.createLinearGradient(0, 0, 0, groundY);
      sky.addColorStop(0, winter ? '#a7bdd2' : '#6db3f2');
      sky.addColorStop(1, winter ? '#e2eaf1' : '#d9eef7');
      g.fillStyle = sky;
      g.fillRect(0, 0, W, groundY);
      drawClouds(g, st);
      g.fillStyle = winter ? '#e9eef4' : '#79b34a';
      g.fillRect(0, groundY, W, H - groundY);
      g.fillStyle = winter ? '#93a1b0' : '#6f6f6f';
      g.fillRect(0, roadY, W, H - roadY);
      // Dashes are world-fixed: the camera is locked on the booth, so the
      // markings must not scroll while the car is stopped at the window.
      const dashOff = 0;
      g.fillStyle = '#f7f9f9';
      for (let x = -dashOff; x < W; x += 64) g.fillRect(x, roadY + (H - roadY) / 2 - 2, 32, 4);
      // UK booth + officer (same placement as the border cinematic)
      const boothX = W * 0.66;
      drawBorderBooth(g, boothX, roadY, 'BORDER FORCE', true, winter);
      const officerFeetY = roadY - 2;
      const ukOffX = W * 0.57;
      const bob = Math.sin(st.clockMs * 0.003) * 2;
      const ukO = { uk: true, bob: bob, arm: 0, headDown: false, holdStack: false };
      if (t >= 1.6 && t < 3.4) ukO.arm = 1;                    // reaching for the passports
      else if (t >= 3.4 && t < 5.0) { ukO.headDown = true; ukO.holdStack = true; }  // checking
      else if (t >= 5.0 && t < 7.0) ukO.arm = 0.6;             // handing them back
      drawBorderOfficer(g, ukOffX, officerFeetY, ukO);
      // the Duster: drives in, stops at the window, then leaves to the right
      let carX, carSpin = 0;
      if (t < 1.6) {
        const k = Math.min(1, t / 1.6);
        const e = k * k * (3 - 2 * k);
        carX = -180 + (W * 0.46 + 180) * e;
      } else if (t >= 7.6) {
        const k = Math.min(1, (t - 7.6) / 1.6);
        carX = W * 0.46 + W * 0.95 * k * k;
        carSpin = 0.10 * k;
      } else {
        carX = W * 0.46;
      }
      drawDuster(g, carX, roadY - 24, 1.15, carSpin, st.clockMs * 0.001);
      // passports in flight (to the officer and back)
      for (const f of st.etaFlights) {
        const pos = borderFlightPos(f.p0, f.p1, Math.min(1, f.t / f.dur));
        drawPassport(g, pos.x, pos.y, f.t * 6, 0.9);
      }
      // thinking dots while the officer checks
      if (t >= 3.4 && t < 5.0) {
        const dt = t - 3.4;
        g.fillStyle = 'rgba(255,255,255,0.9)';
        for (let i = 0; i < 3; i++) {
          const on = ((dt * 2) | 0) % 3 >= i;
          if (!on) continue;
          g.beginPath();
          g.arc(ukOffX + 18 + i * 9, officerFeetY - 78 * H * 0.0016 - 8, 3, 0, Math.PI * 2);
          g.fill();
        }
      }
      // green tick + the officer's farewell once the ETA is confirmed
      if (t >= 5.0) {
        const tk = Math.min(1, (t - 5.0) / 0.4);
        const tx = boothX, ty = roadY - H * 0.21 - 26;
        g.save();
        g.globalAlpha = tk;
        g.strokeStyle = '#2ecc71';
        g.lineWidth = 6;
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(tx - 14, ty);
        g.lineTo(tx - 4, ty + 10);
        g.lineTo(tx + 16, ty - 12);
        g.stroke();
        g.restore();
        if (t < 7.4) {
          drawSpeechBubble(g, ukOffX, officerFeetY - 92 * H * 0.0016, 'ETA confirmed! Have a good journey!', sc, '#ffffff', 1, 'down');
        }
      }
      // fade to black, then the crossing cinematic takes over
      if (t >= 9.2) {
        const fa = Math.min(1, (t - 9.2) / 1.0);
        g.fillStyle = 'rgba(0,0,0,' + fa.toFixed(3) + ')';
        g.fillRect(0, 0, W, H);
      }
    }

    function updateBorder(dts) {
      const steps = BORDER_STEPS;
      const step = steps[st.borderStep];
      st.borderT += dts;
      const t = st.borderT;
      if (step.id === 'fr_pass' || step.id === 'uk_pass') {
        // one passport launched every 0.7s, up to four
        const n = Math.min(4, Math.floor(t / 0.7) + 1);
        while (st.borderPassSent < n) { st.borderPassSent++; sfxClick(); }
      } else if (step.id === 'fr_return' || step.id === 'uk_return') {
        // passports handed back, staggered 0.25s apart
        const n = Math.min(4, Math.floor(t / 0.25) + 1);
        while (st.borderPassBack < n) { st.borderPassBack++; sfxClick(); }
      } else if (step.id === 'drive_uk') {
        // smoothstep world scroll while driving to the UK post
        const k = Math.min(1, t / step.dur);
        st.borderScroll = k * k * (3 - 2 * k) * W * 1.5;
      }
      if (t >= step.dur) {
        st.borderStep++;
        st.borderT = 0;
        st.borderPassSent = 0;
        st.borderPassBack = 0;
        if (st.borderStep >= steps.length) { startEta(); return; }
        const nid = steps[st.borderStep].id;
        if (nid === 'fr_ask' || nid === 'uk_ask') sfxBeep();
        else if (nid === 'uk_check') sfxHurt();
      }
    }

    function drawPassport(g, x, y, rot, s) {
      g.save();
      g.translate(x, y);
      g.rotate(rot || 0);
      g.scale(s, s);
      g.fillStyle = '#7b241c';
      if (g.roundRect) { g.beginPath(); g.roundRect(-9, -6, 18, 12, 2); g.fill(); }
      else g.fillRect(-9, -6, 18, 12);
      g.fillStyle = '#f0e6d2';
      g.fillRect(-9, -6, 2.5, 12);                        // cream page edge
      g.fillStyle = '#d4af37';
      g.beginPath(); g.arc(2, 0, 2.6, 0, Math.PI * 2); g.fill();  // gold emblem
      g.restore();
    }

    // quadratic bezier flight path with the control point above the chord
    function borderFlightPos(p0, p1, t) {
      const cx = (p0.x + p1.x) / 2;
      const cy = Math.min(p0.y, p1.y) - H * 0.10;
      const u = 1 - t;
      return {
        x: u * u * p0.x + 2 * u * t * cx + t * t * p1.x,
        y: u * u * p0.y + 2 * u * t * cy + t * t * p1.y
      };
    }

    function drawBorderBooth(g, x, roadY, label, uk, winter) {
      const bw = Math.min(W * 0.115, 120), bh = H * 0.21;
      const topY = roadY - bh;
      g.save();
      const wall = g.createLinearGradient(0, topY, 0, roadY);
      wall.addColorStop(0, '#e8eef2');
      wall.addColorStop(1, '#c3ced6');
      g.fillStyle = wall;
      g.fillRect(x - bw / 2, topY, bw, bh);
      // Base shadow on the road + darker right side strip for depth
      g.fillStyle = 'rgba(0,0,0,0.18)';
      g.beginPath(); g.ellipse(x, roadY + 3, bw * 0.62, 6, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(0,0,0,0.10)';
      g.fillRect(x + bw / 2 - bw * 0.18, topY, bw * 0.18, bh);
      // roof (+ snow cap in winter)
      g.fillStyle = '#3b4a5a';
      g.fillRect(x - bw / 2 - 8, topY - 10, bw + 16, 12);
      if (winter) {
        g.fillStyle = '#ffffff';
        g.fillRect(x - bw / 2 - 8, topY - 13, bw + 16, 5);
      }
      // serving window on the car (left) side + counter shelf
      g.fillStyle = '#26313c';
      g.fillRect(x - bw / 2 + 8, topY + bh * 0.22, bw * 0.42, bh * 0.30);
      g.fillStyle = '#8fa3b0';
      g.fillRect(x - bw / 2 + 4, topY + bh * 0.52, bw * 0.5, 5);
      // sign board
      const sgw = bw + 26, sgh = Math.max(20, H * 0.045);
      const sgy = topY - 12 - sgh - (winter ? 3 : 0);
      g.fillStyle = '#1f3a5f';
      if (g.roundRect) { g.beginPath(); g.roundRect(x - sgw / 2, sgy, sgw, sgh, 5); g.fill(); }
      else g.fillRect(x - sgw / 2, sgy, sgw, sgh);
      g.strokeStyle = '#ffd166';
      g.lineWidth = 2;
      if (g.roundRect) { g.beginPath(); g.roundRect(x - sgw / 2, sgy, sgw, sgh, 5); g.stroke(); }
      else g.strokeRect(x - sgw / 2, sgy, sgw, sgh);
      g.fillStyle = '#ffffff';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = 'bold ' + Math.round(sgh * 0.44) + 'px sans-serif';
      g.fillText(label, x, sgy + sgh / 2 + 1);
      // flag pole on the right side of the booth
      const px = x + bw / 2 + 14;
      const poleTop = topY - sgh - 26;
      g.strokeStyle = '#7f8c9b';
      g.lineWidth = 3;
      g.beginPath(); g.moveTo(px, roadY); g.lineTo(px, poleTop); g.stroke();
      const fw = 26, fh = 16, fy = poleTop;
      if (uk) {
        g.fillStyle = '#1f3a8f';
        g.fillRect(px, fy, fw, fh);
        g.fillStyle = '#ffffff';
        g.fillRect(px + fw / 2 - 2.5, fy, 5, fh);
        g.fillRect(px, fy + fh / 2 - 2.5, fw, 5);
        g.fillStyle = '#e74c3c';
        g.fillRect(px + fw / 2 - 1.5, fy, 3, fh);
        g.fillRect(px, fy + fh / 2 - 1.5, fw, 3);
      } else {
        g.fillStyle = '#2c3e8f'; g.fillRect(px, fy, fw / 3, fh);
        g.fillStyle = '#ffffff'; g.fillRect(px + fw / 3, fy, fw / 3, fh);
        g.fillStyle = '#e74c3c'; g.fillRect(px + 2 * fw / 3, fy, fw / 3, fh);
      }
      g.restore();
    }

    // Side-view officer facing LEFT; origin at the feet, ~100 design units tall.
    function drawBorderOfficer(g, x, feetY, o) {
      const s = H * 0.0016;
      g.save();
      g.translate(x, feetY + (o.bob || 0));
      g.scale(s, s);
      g.fillStyle = 'rgba(0,0,0,0.25)';
      g.beginPath(); g.ellipse(0, 2, 20, 5, 0, 0, Math.PI * 2); g.fill();
      // legs + shoes
      g.fillStyle = '#22303f';
      g.fillRect(-11, -32, 8, 32);
      g.fillRect(3, -32, 8, 32);
      g.fillStyle = '#111820';
      g.fillRect(-13, -4, 11, 4);
      g.fillRect(2, -4, 11, 4);
      // torso
      g.fillStyle = '#2c3e50';
      if (g.roundRect) { g.beginPath(); g.roundRect(-13, -70, 26, 40, 6); g.fill(); }
      else g.fillRect(-13, -70, 26, 40);
      if (o.uk) {
        // hi-vis vest + reflective stripes
        g.fillStyle = '#f1c40f';
        g.fillRect(-13, -68, 26, 30);
        g.fillStyle = '#bdc3c7';
        g.fillRect(-13, -60, 26, 4);
        g.fillRect(-13, -50, 26, 4);
      }
      // back arm (hangs on the right side)
      g.fillStyle = o.uk ? '#f1c40f' : '#2c3e50';
      g.fillRect(9, -66, 7, 26);
      g.fillStyle = '#eab892';
      g.beginPath(); g.arc(12.5, -38, 4, 0, Math.PI * 2); g.fill();
      // front arm reaches left when handing over / checking
      const arm = o.arm || 0;
      const hx = -10 - 24 * arm, hy = -58 + 6 * arm;
      g.strokeStyle = o.uk ? '#f1c40f' : '#2c3e50';
      g.lineWidth = 7;
      g.lineCap = 'round';
      g.beginPath(); g.moveTo(-9, -62); g.lineTo(hx, hy); g.stroke();
      g.fillStyle = '#eab892';
      g.beginPath(); g.arc(hx, hy, 4.5, 0, Math.PI * 2); g.fill();
      // head (tilts down while checking), eyes/nose on the left side
      g.save();
      g.translate(0, -78);
      if (o.headDown) g.rotate(0.16);
      g.fillStyle = '#eab892';
      g.beginPath(); g.arc(0, -6, 11, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#2c3e50';
      g.beginPath(); g.arc(-5, -8, 1.6, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(-9.5, -7.5, 1.6, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#d9a878';
      g.beginPath(); g.arc(-11, -4.5, 2, 0, Math.PI * 2); g.fill();
      // caps: FR kepi vs UK peaked cap
      if (o.uk) {
        g.fillStyle = '#22303f';
        g.fillRect(-10, -19, 20, 7);
        g.fillStyle = '#111820';
        g.fillRect(-16, -13, 12, 3);
        g.fillStyle = '#d4af37';
        g.beginPath(); g.arc(0, -16, 2, 0, Math.PI * 2); g.fill();
      } else {
        g.fillStyle = '#1a2a4a';
        g.fillRect(-10, -19, 20, 8);
        g.fillStyle = '#111820';
        g.fillRect(-15, -12.5, 10, 3);
      }
      g.restore();
      // passport stack in the hand while checking
      if (o.holdStack) drawPassport(g, hx - 2, hy - 3, -0.2, 0.75);
      g.restore();
    }

    function renderBorder(g, st) {
      const winter = winterOn();
      const ny = nyOn();
      const groundY = Math.round(H * 0.70);
      const roadY = Math.round(H * 0.80);
      const step = BORDER_STEPS[st.borderStep] || { id: 'fade', dur: 1.2 };
      const id = step.id;
      const t = st.borderT;
      const sc = Math.max(0.85, Math.min(1.25, H / 600));   // speech-bubble scale

      // sky (NY: starry night sky; else daytime gradient + sun glow)
      if (ny) {
        drawNYSky(g, st, groundY);
      } else {
        const sky = g.createLinearGradient(0, 0, 0, groundY);
        sky.addColorStop(0, winter ? '#a7bdd2' : '#6db3f2');
        sky.addColorStop(1, winter ? '#e2eaf1' : '#d9eef7');
        g.fillStyle = sky;
        g.fillRect(0, 0, W, groundY);
        drawSunGlow(g, winter);
      }
      // Distant hills behind the skyline (slow parallax, world-fixed)
      g.fillStyle = ny ? 'rgba(30,42,66,0.6)' : (winter ? 'rgba(150,166,186,0.45)' : 'rgba(122,150,120,0.40)');
      g.beginPath();
      g.moveTo(0, groundY);
      for (let px = 0; px <= W; px += 8) {
        const wx = px + st.borderScroll * 0.12;
        const hy = groundY - H * 0.05 * (0.6 + 0.4 * Math.sin(wx * 0.004) + 0.25 * Math.sin(wx * 0.011 + 2));
        g.lineTo(px, hy);
      }
      g.lineTo(W, groundY);
      g.closePath();
      g.fill();
      if (!ny) drawClouds(g, st);
      drawSkylineStrip(g, groundY, H * 0.07, ny ? 'rgba(24,34,58,0.7)' : (winter ? 'rgba(122,138,163,0.5)' : 'rgba(90,105,130,0.5)'),
        st.borderScroll * 0.3, Math.max(40, W / 16), winter);
      if (ny) drawNYFireworks(g, st);
      if (!ny) {
        // A few birds drifting in the sky (ambient, clock-driven like the clouds)
        g.strokeStyle = winter ? 'rgba(90,100,115,0.55)' : 'rgba(60,70,85,0.6)';
        g.lineWidth = 1.5;
        for (let i = 0; i < 3; i++) {
          const bh = hash01(i * 41 + 9);
          const bx = ((bh * W + st.clockMs * 0.02 * (0.5 + bh)) % (W + 60)) - 30;
          const by = H * (0.10 + bh * 0.22);
          const bs = 4 + bh * 3;
          g.beginPath();
          g.moveTo(bx - bs, by);
          g.quadraticCurveTo(bx - bs / 2, by - bs * 0.7, bx, by);
          g.quadraticCurveTo(bx + bs / 2, by - bs * 0.7, bx + bs, by);
          g.stroke();
        }
      }

      // grass + road with scrolling centre dashes
      g.fillStyle = ny ? '#b8c4d0' : (winter ? '#e9eef4' : '#79b34a');
      g.fillRect(0, groundY, W, H - groundY);
      g.fillStyle = winter ? '#93a1b0' : '#6f6f6f';
      g.fillRect(0, roadY, W, H - roadY);
      // Dashes are world-fixed: phase must track +scroll so they flow LEFT
      // with the trees/posts during drive_uk (negative sign reversed them).
      const dashOff = ((st.borderScroll % 64) + 64) % 64;
      g.fillStyle = '#f7f9f9';
      for (let x = -dashOff; x < W; x += 64) g.fillRect(x, roadY + (H - roadY) / 2 - 2, 32, 4);
      // White shoulder line at the top edge of the road
      g.fillStyle = 'rgba(247,249,249,0.85)';
      g.fillRect(0, roadY, W, 2);
      // Stop lines just before each border post (world-fixed)
      g.fillStyle = 'rgba(247,249,249,0.8)';
      const slFr = 0.60 * W - st.borderScroll;
      const slUk = 2.10 * W - st.borderScroll;
      if (slFr > -12 && slFr < W + 12) g.fillRect(slFr, roadY + 4, 5, H - roadY - 8);
      if (slUk > -12 && slUk < W + 12) g.fillRect(slUk, roadY + 4, 5, H - roadY - 8);

      // roadside scenery (world coords shifted by the scroll)
      const scroll = st.borderScroll;
      // Rustic fence along the grass verge: world-fixed posts; the rails are
      // uniform horizontally so they need no scroll phase
      const fenceBaseY = groundY + (roadY - groundY) * 0.4;
      const fenceH = H * 0.030;
      g.fillStyle = winter ? 'rgba(160,170,182,0.85)' : 'rgba(122,101,74,0.85)';
      const fenceStart = Math.floor(scroll / 46) * 46;
      for (let wx = fenceStart; wx < scroll + W + 46; wx += 46) {
        const sx = wx - scroll;
        if (sx < -4 || sx > W + 4) continue;
        g.fillRect(sx - 1.5, fenceBaseY - fenceH, 3, fenceH);
      }
      g.fillRect(0, fenceBaseY - fenceH * 0.75, W, 2);
      g.fillRect(0, fenceBaseY - fenceH * 0.35, W, 2);
      // Flowers scattered on the grass (summer) or soft snow mounds (winter)
      if (!winter) {
        const flowerColors = ['#e74c3c', '#f1c40f', '#ffffff', '#af7ac5'];
        const fStart = Math.floor(scroll / 90) * 90;
        for (let wx = fStart; wx < scroll + W + 90; wx += 90) {
          const h = hash01(Math.floor(wx / 90) * 31 + 7);
          const sx = wx - scroll + h * 40;
          if (sx < -4 || sx > W + 4) continue;
          const fy = groundY + (roadY - groundY) * (0.15 + h * 0.7);
          g.fillStyle = flowerColors[Math.floor(h * 4) % 4];
          g.beginPath(); g.arc(sx, fy, 2.2, 0, Math.PI * 2); g.fill();
        }
      } else {
        g.fillStyle = 'rgba(255,255,255,0.5)';
        const sStart = Math.floor(scroll / 120) * 120;
        for (let wx = sStart; wx < scroll + W + 120; wx += 120) {
          const h = hash01(Math.floor(wx / 120) * 13 + 3);
          const sx = wx - scroll + h * 50;
          if (sx < -20 || sx > W + 20) continue;
          const fy = groundY + (roadY - groundY) * (0.2 + h * 0.6);
          g.beginPath(); g.ellipse(sx, fy, 14 + h * 10, 3.5, 0, 0, Math.PI * 2); g.fill();
        }
      }
      const treeAt = function (wx, sz) {
        const sx = wx - scroll;
        if (sx < -90 || sx > W + 90) return;
        const baseY = groundY + (roadY - groundY) * 0.4;
        g.fillStyle = '#6d4c2f';
        g.fillRect(sx - 4 * sz, baseY - 34 * sz, 8 * sz, 34 * sz);
        g.fillStyle = winter ? '#5d7d63' : '#3e8e41';
        g.beginPath(); g.ellipse(sx, baseY - 44 * sz, 26 * sz, 20 * sz, 0, 0, Math.PI * 2); g.fill();
        g.beginPath(); g.ellipse(sx - 16 * sz, baseY - 34 * sz, 16 * sz, 13 * sz, 0, 0, Math.PI * 2); g.fill();
        g.beginPath(); g.ellipse(sx + 16 * sz, baseY - 34 * sz, 16 * sz, 13 * sz, 0, 0, Math.PI * 2); g.fill();
        if (winter) {
          g.fillStyle = 'rgba(255,255,255,0.85)';
          g.beginPath(); g.ellipse(sx, baseY - 52 * sz, 18 * sz, 8 * sz, 0, 0, Math.PI * 2); g.fill();
        }
      };
      treeAt(-0.42 * W, 1.0);
      treeAt(1.78 * W, 1.25);
      // lamp post
      const lx = 0.40 * W - scroll;
      if (lx > -40 && lx < W + 40) {
        const ltop = groundY - H * 0.10;
        g.strokeStyle = '#5d6d7e';
        g.lineWidth = 4;
        g.beginPath(); g.moveTo(lx, groundY + (roadY - groundY) * 0.35); g.lineTo(lx, ltop); g.stroke();
        g.beginPath(); g.moveTo(lx, ltop); g.quadraticCurveTo(lx + 18, ltop, lx + 22, ltop + H * 0.015); g.stroke();
        // soft warm glow around the lamp
        const lampGlow = g.createRadialGradient(lx + 23, ltop + H * 0.022, 2,
          lx + 23, ltop + H * 0.022, 26);
        lampGlow.addColorStop(0, 'rgba(247,220,111,0.25)');
        lampGlow.addColorStop(1, 'rgba(247,220,111,0)');
        g.fillStyle = lampGlow;
        g.beginPath(); g.arc(lx + 23, ltop + H * 0.022, 26, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#f7dc6f';
        g.beginPath(); g.ellipse(lx + 23, ltop + H * 0.022, 7, 5, 0, 0, Math.PI * 2); g.fill();
      }
      // "Dover" signpost ahead of the UK post
      const dgx = 1.30 * W - scroll;
      if (dgx > -120 && dgx < W + 120) {
        const py = groundY + (roadY - groundY) * 0.3;
        g.strokeStyle = '#7f8c9b';
        g.lineWidth = 4;
        g.beginPath(); g.moveTo(dgx, py); g.lineTo(dgx, py - H * 0.11); g.stroke();
        const sw = Math.min(90, W * 0.12), sh = H * 0.05;
        g.fillStyle = '#1e8449';
        if (g.roundRect) { g.beginPath(); g.roundRect(dgx - sw / 2, py - H * 0.11 - sh, sw, sh, 5); g.fill(); }
        else g.fillRect(dgx - sw / 2, py - H * 0.11 - sh, sw, sh);
        g.fillStyle = '#ffffff';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.font = 'bold ' + Math.round(sh * 0.5) + 'px sans-serif';
        g.fillText('Dover', dgx, py - H * 0.11 - sh / 2 + 1);
      }

      // border posts: FR at world 0.66W, UK at world 2.16W, so the UK post
      // lands at screen 0.66W once the drive_uk scroll (1.5W) completes
      const frX = 0.66 * W - scroll;
      const ukX = 2.16 * W - scroll;
      if (frX > -220 && frX < W + 220) drawBorderBooth(g, frX, roadY, 'FRONTIÈRE', false, winter);
      if (ukX > -220 && ukX < W + 220) drawBorderBooth(g, ukX, roadY, 'BORDER FORCE', true, winter);

      const officerFeetY = roadY - 2;
      const os = H * 0.0016;
      const frOffX = 0.57 * W - scroll;   // world 0.66W - 0.09W
      const ukOffX = 2.07 * W - scroll;   // world 2.16W - 0.09W
      const bob = Math.sin(st.clockMs * 0.003) * 2;
      // officer hand position when the arm is fully extended left
      const handXY = function (ox) { return { x: ox - 34 * os, y: officerFeetY - 52 * os }; };

      // officer poses per step
      if (frX > -220 && frX < W + 220) {
        const frO = { uk: false, bob: bob, arm: 0, headDown: false, holdStack: false };
        if (id === 'fr_ask') frO.arm = 0.3;
        else if (id === 'fr_pass') frO.arm = 1;
        else if (id === 'fr_check') { frO.headDown = true; frO.holdStack = true; }
        else if (id === 'fr_return') frO.arm = 0.6;
        drawBorderOfficer(g, frOffX, officerFeetY, frO);
      }
      if (ukX > -220 && ukX < W + 220) {
        const ukO = { uk: true, bob: bob, arm: 0, headDown: false, holdStack: false };
        if (id === 'uk_ask') ukO.arm = 0.3;
        else if (id === 'uk_pass') ukO.arm = 1;
        else if (id === 'uk_check') { ukO.headDown = true; ukO.holdStack = true; }
        else if (id === 'uk_info') ukO.arm = 0.4;
        else if (id === 'uk_wait') ukO.arm = 0.25;
        else if (id === 'uk_return') ukO.arm = 0.6;
        drawBorderOfficer(g, ukOffX, officerFeetY, ukO);
      }

      // the Duster: drives in, stops at each post, then turns right and leaves
      let carX, carSpin = 0;
      if (id === 'approach') {
        const k = Math.min(1, t / 1.5);
        const e = k * k * (3 - 2 * k);
        carX = -180 + (W * 0.46 + 180) * e;
      } else if (id === 'exit') {
        const k = Math.min(1, t / step.dur);
        carX = W * 0.46 + W * 0.95 * k * k;
        carSpin = 0.10 * k;
      } else if (id === 'fade') {
        carX = W * 1.5;
      } else {
        carX = W * 0.46;
      }
      drawDuster(g, carX, roadY - 24, 1.15, carSpin, st.clockMs * 0.001);

      // family heads visible through the cabin window
      if (id !== 'exit' && id !== 'fade') {
        const heads = [
          { dx: -26, hair: CHARACTERS[0].hair, skin: CHARACTERS[0].skin },
          { dx: -10, hair: '#2b1d12', skin: '#f5cba7' },
          { dx: 6, hair: '#2b1d12', skin: '#f5cba7' },
          { dx: 20, hair: '#6b4226', skin: '#f5cba7' }
        ];
        for (const h of heads) {
          const hxp = carX + h.dx * 1.15;
          const hyp = roadY - 24 - 30 * 1.15;
          g.fillStyle = h.hair;
          g.beginPath(); g.arc(hxp, hyp - 1.5, 6, 0, Math.PI * 2); g.fill();
          g.fillStyle = h.skin;
          g.beginPath(); g.arc(hxp, hyp + 1.5, 5, 0, Math.PI * 2); g.fill();
        }
      }
      // ---- passports flying between the car window and the officers ----
      const winP = { x: carX + 24, y: roadY - 62 };       // launch point: car window
      if (id === 'fr_pass' || id === 'uk_pass') {
        const off = handXY(id === 'fr_pass' ? frOffX : ukOffX);
        let arrived = 0;
        for (let i = 0; i < 4; i++) {
          const ti = (t - i * 0.7) / 0.8;
          if (ti <= 0) continue;
          if (ti < 1) {
            const p = borderFlightPos(winP, off, ti);
            drawPassport(g, p.x, p.y, ti * Math.PI, 1.25);
          } else arrived++;
        }
        // landed passports rest as a stack in the officer's hand
        if (arrived >= 1) drawPassport(g, off.x - 2, off.y - 3, -0.15, 1.1);
      } else if (id === 'fr_return' || id === 'uk_return') {
        const off = handXY(id === 'fr_return' ? frOffX : ukOffX);
        for (let i = 0; i < 4; i++) {
          const ti = (t - i * 0.25) / 0.5;
          if (ti <= 0 || ti >= 1) continue;
          const p = borderFlightPos(off, winP, ti);
          drawPassport(g, p.x, p.y, -ti * Math.PI, 1.25);
        }
      }

      // ---- speech bubbles ----
      const bubbleAlpha = function (dur) {
        return Math.max(0, Math.min(1, t / 0.25, (dur - t) / 0.4));
      };
      const headY = officerFeetY - 104 * os;
      if (id === 'fr_ask' && frX > -220 && frX < W + 220) {
        drawSpeechBubble(g, frOffX, headY, BORDER_FR_ASK, sc, '#d6eaf8', bubbleAlpha(step.dur));
      } else if (id === 'fr_return' && frX > -220 && frX < W + 220) {
        drawSpeechBubble(g, frOffX, headY, BORDER_FR_OK, sc, '#d6eaf8', bubbleAlpha(step.dur));
      } else if (id === 'uk_ask' && ukX > -220 && ukX < W + 220) {
        drawSpeechBubble(g, ukOffX, headY, BORDER_UK_ASK, sc, '#fdebd0', bubbleAlpha(step.dur));
      } else if (id === 'uk_check' && ukX > -220 && ukX < W + 220) {
        // pulsing red "NO ETA!" alert above the officer, then his line
        const pulse = 1 + 0.08 * Math.sin(st.clockMs * 0.012);
        g.save();
        g.translate(ukOffX, officerFeetY - 132 * os);
        g.scale(pulse, pulse);
        g.font = 'bold ' + Math.round(H * 0.030) + 'px sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.lineWidth = 4;
        g.strokeStyle = 'rgba(255,255,255,0.9)';
        g.strokeText('NO ETA!', 0, 0);
        g.fillStyle = '#e74c3c';
        g.fillText('NO ETA!', 0, 0);
        g.restore();
        drawSpeechBubble(g, ukOffX, headY - 26 * os, BORDER_UK_NOETA, sc, '#fdebd0', bubbleAlpha(step.dur));
      } else if (id === 'uk_adi') {
        drawSpeechBubble(g, carX + 30, roadY - 92, BORDER_ADI_ETA, sc, '#ffe9a8', bubbleAlpha(step.dur));
      } else if (id === 'uk_info' && ukX > -220 && ukX < W + 220) {
        drawSpeechBubble(g, ukOffX, headY, BORDER_UK_INFO, sc, '#fdebd0', bubbleAlpha(step.dur));
      } else if (id === 'uk_wait' && ukX > -220 && ukX < W + 220) {
        // two sequential instructions: waiting area / download, then pay
        const half = step.dur / 2;
        if (t < half) {
          drawSpeechBubble(g, ukOffX, headY, BORDER_UK_WAIT1, sc, '#fdebd0',
            Math.max(0, Math.min(1, t / 0.25, (half - t) / 0.3)));
        } else {
          const lt = t - half;
          drawSpeechBubble(g, ukOffX, headY, BORDER_UK_WAIT2, sc, '#fdebd0',
            Math.max(0, Math.min(1, lt / 0.25, (step.dur - t) / 0.3)));
        }
      }

      // green tick over the FR officer while he checks the passports
      if (id === 'fr_check' && frX > -220 && frX < W + 220) {
        const pop = Math.min(1, t / 0.3);
        g.save();
        g.translate(frOffX, officerFeetY - 128 * os);
        g.scale(pop, pop);
        g.strokeStyle = '#2ecc71';
        g.lineWidth = 7;
        g.lineCap = 'round';
        g.lineJoin = 'round';
        g.beginPath();
        g.moveTo(-14, 0);
        g.lineTo(-4, 10);
        g.lineTo(16, -12);
        g.stroke();
        g.restore();
      }

      // Soft vignette for a cinematic feel (drawn before the fade so the
      // fade stays on top)
      const vigB = g.createRadialGradient(W / 2, H * 0.52, Math.min(W, H) * 0.42,
        W / 2, H * 0.52, Math.max(W, H) * 0.78);
      vigB.addColorStop(0, 'rgba(10,16,28,0)');
      vigB.addColorStop(1, 'rgba(10,16,28,0.16)');
      g.fillStyle = vigB;
      g.fillRect(0, 0, W, H);
      // fade to black, then the ETA screen takes over
      if (id === 'fade') {
        g.fillStyle = 'rgba(0,0,0,' + Math.min(1, t / step.dur).toFixed(3) + ')';
        g.fillRect(0, 0, W, H);
      }

      // winter snow + skip hint
      if (winter) drawSnowfall(g, st);
      if (id !== 'fade') {
        g.save();
        g.textAlign = 'center';
        g.font = Math.round(H * 0.024) + 'px sans-serif';
        g.fillStyle = 'rgba(255,255,255,0.85)';
        g.fillText(isMobile ? 'tap to skip' : 'press Space to skip', W / 2, H * 0.95);
        g.restore();
      }
    }
    // ---------------- ETA skeleton mini-game (placeholder screen) ----------
    // The waiting-area screen shown after the border cinematic. For now it
    // only carries one button - clicking it completes the "application" and
    // the journey continues with the ferry/Le Shuttle crossing cinematic.
    // The real mini-game will replace this placeholder later.
    function renderEta(g, st) {
      const t = st.etaT;
      // waiting-area backdrop: wall + floor
      const wall = g.createLinearGradient(0, 0, 0, H * 0.72);
      wall.addColorStop(0, '#dfe6ee');
      wall.addColorStop(1, '#b8c4cf');
      g.fillStyle = wall;
      g.fillRect(0, 0, W, H);
      const floorY = H * 0.72;
      g.fillStyle = '#8a97a5';
      g.fillRect(0, floorY, W, H - floorY);
      g.strokeStyle = 'rgba(60,70,84,0.5)';
      g.lineWidth = 2;
      g.beginPath(); g.moveTo(0, floorY); g.lineTo(W, floorY); g.stroke();
      // "WAITING AREA" sign
      const sgw = Math.min(W * 0.42, 300), sgh = Math.max(26, H * 0.06);
      g.fillStyle = '#1f3a5f';
      if (g.roundRect) { g.beginPath(); g.roundRect((W - sgw) / 2, H * 0.10, sgw, sgh, 6); g.fill(); }
      else g.fillRect((W - sgw) / 2, H * 0.10, sgw, sgh);
      g.strokeStyle = '#ffd166';
      g.lineWidth = 2;
      if (g.roundRect) { g.beginPath(); g.roundRect((W - sgw) / 2, H * 0.10, sgw, sgh, 6); g.stroke(); }
      else g.strokeRect((W - sgw) / 2, H * 0.10, sgw, sgh);
      g.fillStyle = '#ffffff';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = 'bold ' + Math.round(sgh * 0.46) + 'px sans-serif';
      g.fillText('WAITING AREA', W / 2, H * 0.10 + sgh / 2 + 1);
      if (nyOn()) {
        g.fillStyle = '#ffd166';
        g.font = 'bold ' + Math.round(H * 0.035) + 'px sans-serif';
        g.fillText('Happy New Year!', W / 2, H * 0.10 - Math.max(18, H * 0.045));
      }
      // bench silhouette on the right
      const bx = W * 0.84, by = floorY;
      g.fillStyle = 'rgba(52,62,76,0.75)';
      g.fillRect(bx - 46, by - 26, 92, 8);
      g.fillRect(bx - 46, by - 52, 92, 6);
      g.fillRect(bx - 42, by - 18, 6, 18);
      g.fillRect(bx + 36, by - 18, 6, 18);
      // title + subtitle
      g.fillStyle = '#2c3e50';
      g.font = 'bold ' + Math.round(H * 0.05) + 'px sans-serif';
      g.fillText('UK ETA application', W / 2, H * 0.26);
      g.font = Math.round(H * 0.026) + 'px sans-serif';
      g.fillStyle = 'rgba(44,62,80,0.8)';
      g.fillText('Electronic Travel Authorisation - required since 2 April 2025', W / 2, H * 0.315);
      // pulsing "Apply for ETA" button
      const pulse = 1 + 0.03 * Math.sin(st.clockMs * 0.006);
      const bw = Math.min(W * 0.44, 260) * pulse, bh = Math.max(44, H * 0.09) * pulse;
      const bxx = W / 2 - bw / 2, byy = H * 0.48;
      // hover detection (pointer position is tracked in all phases)
      const hover = st._mouseIn && st._mx >= bxx && st._mx <= bxx + bw && st._my >= byy && st._my <= byy + bh;
      if (hover && !st._etaHover) sfxClick();
      st._etaHover = hover;
      st._etaPanel = { x: bxx, y: byy, w: bw, h: bh };
      if (hover) {
        g.save();
        g.shadowColor = 'rgba(255,209,102,0.8)';
        g.shadowBlur = 18;
      }
      g.fillStyle = hover ? '#27ae60' : '#2ecc71';
      if (g.roundRect) { g.beginPath(); g.roundRect(bxx, byy, bw, bh, bh / 2.6); g.fill(); }
      else g.fillRect(bxx, byy, bw, bh);
      g.strokeStyle = hover ? '#ffd166' : 'rgba(255,255,255,0.7)';
      g.lineWidth = hover ? 3 : 2;
      if (g.roundRect) { g.beginPath(); g.roundRect(bxx, byy, bw, bh, bh / 2.6); g.stroke(); }
      else g.strokeRect(bxx, byy, bw, bh);
      if (hover) g.restore();
      g.fillStyle = '#ffffff';
      g.font = 'bold ' + Math.round(bh * 0.34) + 'px sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('Apply for ETA', W / 2, byy + bh / 2 + 1);
      // caption: the crossing that follows once the ETA is approved
      const next = st.ideaRoute === 'dunkirk' ? 'Ferry - Dunkirk to Dover'
        : (st.choice === 'train' ? 'Le Shuttle - Calais to Folkestone' : 'Ferry - Calais to Dover');
      g.font = Math.round(H * 0.024) + 'px sans-serif';
      g.fillStyle = 'rgba(44,62,80,0.75)';
      g.fillText('Once approved, the journey continues: ' + next, W / 2, H * 0.66);
      // fade in from the border scene's fade-out
      const fa = 1 - Math.min(1, t / 0.6);
      if (fa > 0) {
        g.fillStyle = 'rgba(0,0,0,' + fa.toFixed(3) + ')';
        g.fillRect(0, 0, W, H);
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
      const ny = nyOn();
      if (ny) {
        drawNYSky(g, st, Math.round(H * 0.6));
        g.fillStyle = '#0d1533';
        g.fillRect(0, Math.round(H * 0.6), W, H - Math.round(H * 0.6));
      } else {
        const sky = g.createLinearGradient(0, 0, 0, H * 0.6);
        sky.addColorStop(0, winter ? '#a7bdd2' : '#6fb1e8');
        sky.addColorStop(1, winter ? '#e2eaf1' : '#e9f2e6');
        g.fillStyle = sky;
        g.fillRect(0, 0, W, H);
      }
      // grass surround (winter: snow, NY: pale frost) - the court stays green
      g.fillStyle = ny ? '#b8c4d0' : (winter ? '#e9eef4' : '#79b34a');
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
      if (ny) {
        drawNYFireworks(g, st);
        drawNYBUEK(g, st);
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
      if (st.phase === 'border') { renderBorder(g, st); return; }
      if (st.phase === 'eta') { renderEta(g, st); return; }
      if (st.phase === 'etagame') { renderEtaGame(g, st); return; }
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
      destroy: destroy,
      _debugState: function () { return st; }  // test hook: read-only view of engine state
    };
  }

  // ---------------- Registration ----------------
  BONUS_ENGINES.wimbledon = {
    start: function (charIdx, bonusIdx, def) {
      return createWimbledonGame(charIdx, bonusIdx);
    }
  };
})();
