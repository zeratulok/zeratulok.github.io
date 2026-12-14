'use strict';

/* =========================================================================
 * CSIGA - levels, characters and end-game scenes
 * ========================================================================= */

/* VIEW_WIDTH, VIEW_HEIGHT, FLOOR_TOP, FLOOR_BOTTOM, clamp, rand and roundRect
 * are declared by gameengine.js, which is loaded before this file, so they are
 * already available here. Re-declaring them would collide in the global scope. */

/* ------------------------- shared drawing helpers ------------------------- */

function ground(ctx, camX, worldWidth, top, colorTop, colorBottom) {
  const g = ctx.createLinearGradient(0, top, 0, VIEW_HEIGHT);
  g.addColorStop(0, colorTop);
  g.addColorStop(1, colorBottom);
  ctx.fillStyle = g;
  ctx.fillRect(0, top, VIEW_WIDTH, VIEW_HEIGHT - top);
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 2;
  for (let x = -((camX * 1) % 80); x < VIEW_WIDTH; x += 80) {
    ctx.beginPath();
    ctx.moveTo(x, top);
    ctx.lineTo(x - 40, VIEW_HEIGHT);
    ctx.stroke();
  }
}

function skyGradient(ctx, stops) {
  const g = ctx.createLinearGradient(0, 0, 0, FLOOR_TOP + 40);
  stops.forEach(([o, c]) => g.addColorStop(o, c));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW_WIDTH, FLOOR_TOP + 40);
}

function parallaxBuildings(ctx, camX, factor, baseY, color, minH, maxH, seed) {
  ctx.fillStyle = color;
  const spacing = 120;
  const offset = (camX * factor) % spacing;
  for (let i = -1; i < VIEW_WIDTH / spacing + 2; i++) {
    const idx = Math.floor((camX * factor) / spacing) + i;
    const h = minH + ((Math.sin(idx * 12.9898 + seed) + 1) / 2) * (maxH - minH);
    const x = i * spacing - offset;
    ctx.fillRect(x, baseY - h, spacing - 12, h);
    ctx.fillStyle = 'rgba(255,235,150,0.35)';
    for (let wy = baseY - h + 12; wy < baseY - 12; wy += 22) {
      for (let wx = x + 10; wx < x + spacing - 22; wx += 20) {
        if ((Math.sin(wx * 3.1 + wy * 1.7 + seed) > 0.1)) ctx.fillRect(wx, wy, 8, 10);
      }
    }
    ctx.fillStyle = color;
  }
}

function tree(ctx, x, y, scale, trunk, leaves) {
  ctx.fillStyle = trunk;
  ctx.fillRect(x - 6 * scale, y - 60 * scale, 12 * scale, 60 * scale);
  ctx.fillStyle = leaves;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.arc(x + (i - 1) * 22 * scale, y - 70 * scale - (i === 1 ? 18 * scale : 0), 30 * scale, 0, Math.PI * 2);
    ctx.fill();
  }
}

function sign(ctx, x, y, w, h, text, bg, fg, fontSize) {
  ctx.fillStyle = bg;
  roundRect(ctx, x, y, w, h, 8);
  ctx.fillStyle = fg;
  ctx.font = `bold ${fontSize || 18}px Segoe UI, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + w / 2, y + h / 2);
  ctx.textBaseline = 'alphabetic';
}

/** Generic humanoid used by most characters/enemies. */
function humanoid(ctx, x, y, w, h, colors, opts) {
  const o = opts || {};
  const cx = x + w / 2;
  const swing = Math.sin(o.walkPhase || 0) * (o.moving ? 8 : 0);

  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath();
  ctx.ellipse(cx, y + h, w * 0.5, 7, 0, 0, Math.PI * 2);
  ctx.fill();

  // legs
  ctx.strokeStyle = colors.legs;
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 6, y + h * 0.62);
  ctx.lineTo(cx - 6 + swing, y + h);
  ctx.moveTo(cx + 6, y + h * 0.62);
  ctx.lineTo(cx + 6 - swing, y + h);
  ctx.stroke();

  // torso
  ctx.fillStyle = colors.body;
  roundRect(ctx, cx - w * 0.34, y + h * 0.26, w * 0.68, h * 0.4, 8);

  // arms
  ctx.strokeStyle = colors.arms || colors.body;
  ctx.lineWidth = 7;
  const armSwing = o.facing ? -o.facing * 10 : 0;
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.32, y + h * 0.32);
  ctx.lineTo(cx - w * 0.5, y + h * 0.55 + swing * 0.4);
  ctx.moveTo(cx + w * 0.32, y + h * 0.32);
  ctx.lineTo(cx + w * 0.5, y + h * 0.55 - swing * 0.4 + armSwing * 0.2);
  ctx.stroke();

  // head
  ctx.fillStyle = colors.skin;
  ctx.beginPath();
  ctx.arc(cx, y + h * 0.16, w * 0.24, 0, Math.PI * 2);
  ctx.fill();

  if (colors.hat) {
    ctx.fillStyle = colors.hat;
    ctx.beginPath();
    ctx.arc(cx, y + h * 0.12, w * 0.26, Math.PI, 0);
    ctx.fill();
    ctx.fillRect(cx - w * 0.3, y + h * 0.11, w * 0.6, 4);
  }
  if (colors.hair) {
    ctx.fillStyle = colors.hair;
    ctx.beginPath();
    ctx.arc(cx, y + h * 0.13, w * 0.26, Math.PI * 1.05, Math.PI * 1.95);
    ctx.fill();
  }
}

function ant(ctx, x, y, w, h, color) {
  const cx = x + w / 2;
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath();
  ctx.ellipse(cx, y + h, w * 0.5, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(cx, y + h * 0.6, w * 0.34, h * 0.22, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(cx, y + h * 0.32, w * 0.2, h * 0.16, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, y + h * 0.14, w * 0.17, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  for (let i = -1; i <= 1; i++) {
    ctx.beginPath();
    ctx.moveTo(cx + i * 6, y + h * 0.55);
    ctx.lineTo(cx + i * 16, y + h);
    ctx.stroke();
  }
}

function woman(ctx, x, y, w, h, bikini) {
  const cx = x + w / 2;
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.beginPath();
  ctx.ellipse(cx, y + h, w * 0.45, 6, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#e8b48c';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 6, y + h * 0.58); ctx.lineTo(cx - 8, y + h);
  ctx.moveTo(cx + 6, y + h * 0.58); ctx.lineTo(cx + 8, y + h);
  ctx.moveTo(cx - w * 0.3, y + h * 0.34); ctx.lineTo(cx - w * 0.55, y + h * 0.5);
  ctx.moveTo(cx + w * 0.3, y + h * 0.34); ctx.lineTo(cx + w * 0.55, y + h * 0.5);
  ctx.stroke();

  ctx.fillStyle = bikini;
  roundRect(ctx, cx - w * 0.26, y + h * 0.3, w * 0.52, h * 0.14, 5);
  roundRect(ctx, cx - w * 0.24, y + h * 0.48, w * 0.48, h * 0.12, 5);

  ctx.fillStyle = '#e8b48c';
  roundRect(ctx, cx - w * 0.22, y + h * 0.24, w * 0.44, h * 0.26, 8);
  ctx.beginPath();
  ctx.arc(cx, y + h * 0.15, w * 0.22, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#5b3a1e';
  ctx.beginPath();
  ctx.arc(cx, y + h * 0.13, w * 0.26, Math.PI * 0.9, Math.PI * 2.1);
  ctx.fill();
}

function worker(ctx, x, y, w, h, shirt) {
  humanoid(ctx, x, y, w, h, { body: shirt, legs: '#2f3a52', skin: '#e8b48c', arms: shirt, hat: '#f2c14e' }, { walkPhase: 0 });
}

function robot(ctx, x, y, w, h) {
  ctx.fillStyle = '#8d99b5';
  roundRect(ctx, x + w * 0.2, y + h * 0.22, w * 0.6, h * 0.5, 6);
  roundRect(ctx, x + w * 0.28, y, w * 0.44, h * 0.22, 6);
  ctx.fillStyle = '#ff4d6d';
  ctx.fillRect(x + w * 0.34, y + h * 0.08, w * 0.1, 6);
  ctx.fillRect(x + w * 0.56, y + h * 0.08, w * 0.1, 6);
  ctx.strokeStyle = '#8d99b5';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(x + w * 0.25, y + h * 0.72); ctx.lineTo(x + w * 0.2, y + h);
  ctx.moveTo(x + w * 0.75, y + h * 0.72); ctx.lineTo(x + w * 0.8, y + h);
  ctx.stroke();
}

function chocolateBar(ctx, x, y, w, h, label) {
  ctx.fillStyle = '#4a2c17';
  roundRect(ctx, x, y, w, h, 4);
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 2;
  for (let i = 1; i < 3; i++) {
    ctx.beginPath();
    ctx.moveTo(x + (w / 3) * i, y); ctx.lineTo(x + (w / 3) * i, y + h);
    ctx.moveTo(x, y + (h / 2) * i); ctx.lineTo(x + w, y + (h / 2) * i);
    ctx.stroke();
  }
  ctx.fillStyle = '#d9b45b';
  ctx.font = 'bold 9px Segoe UI, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(label || 'TOBLERONE', x + w / 2, y + h + 12);
}

function bottle(ctx, x, y, w, h, color) {
  ctx.fillStyle = color;
  roundRect(ctx, x + w * 0.25, y + h * 0.25, w * 0.5, h * 0.75, 5);
  ctx.fillRect(x + w * 0.4, y, w * 0.2, h * 0.3);
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.fillRect(x + w * 0.3, y + h * 0.45, w * 0.12, h * 0.3);
}

function banknote(ctx, x, y, w, h, spin) {
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  ctx.rotate(spin);
  ctx.fillStyle = '#7bd389';
  roundRect(ctx, -w / 2, -h / 3, w, h * 0.66, 3);
  ctx.fillStyle = '#2f6b3d';
  ctx.font = 'bold 10px Segoe UI, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('CHF', 0, 4);
  ctx.restore();
}

function binaryShot(ctx, x, y, w, h, spin) {
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  ctx.rotate(spin * 0.2);
  ctx.fillStyle = '#0f2b1c';
  roundRect(ctx, -w / 2 - 2, -h / 2 - 2, w + 4, h + 4, 4);
  ctx.fillStyle = '#5ef2a0';
  ctx.font = 'bold 11px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('10', 0, 4);
  ctx.restore();
}

function snailShot(ctx, x, y, w, h, spin) {
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  ctx.rotate(spin * 0.3);
  ctx.fillStyle = '#d9c9a3';
  ctx.fillRect(-w / 2, 2, w, 5);
  ctx.strokeStyle = '#a5714a';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, 0, w * 0.32, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, w * 0.16, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function sprayShot(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(180,240,255,0.75)';
  for (let i = 0; i < 5; i++) {
    ctx.beginPath();
    ctx.arc(x + w / 2 + i * 3, y + h / 2 + Math.sin(i) * 4, 4 + i, 0, Math.PI * 2);
    ctx.fill();
  }
}

function clothingShot(ctx, x, y, w, h, spin) {
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  ctx.rotate(spin);
  ctx.fillStyle = '#4fa3f7';
  ctx.beginPath();
  ctx.moveTo(-w / 2, -h / 4);
  ctx.lineTo(0, -h / 2);
  ctx.lineTo(w / 2, -h / 4);
  ctx.lineTo(w / 3, h / 2);
  ctx.lineTo(-w / 3, h / 2);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function wrenchShot(ctx, x, y, w, h, spin) {
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  ctx.rotate(spin);
  ctx.strokeStyle = '#c9d3e6';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(-w / 2, 0); ctx.lineTo(w / 2, 0);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(w / 2, 0, 6, 0.6, Math.PI * 2 - 0.6);
  ctx.stroke();
  ctx.restore();
}

/* ------------------------------ characters ------------------------------ */

const CHARACTERS = [
  {
    id: 'adriano',
    name: 'Adriano',
    location: 'Szeged',
    objective: 'Reach the supermarket and buy a csiga.',
    weapon: 'Snails',
    targetLabel: 'CSIGA',
    colors: { body: '#2f6fb5', legs: '#22304a', skin: '#e8b48c', arms: '#2f6fb5', hair: '#3a2a1c' },
  },
  {
    id: 'pali',
    name: 'Pali',
    location: 'Forest',
    objective: 'Reach and defend your wooden house.',
    weapon: 'Anti-pesticide spray',
    targetLabel: 'HOUSE',
    colors: { body: '#3f7d3a', legs: '#3a2f22', skin: '#e0a97d', arms: '#3f7d3a', hat: '#6b4b2a' },
  },
  {
    id: 'attis',
    name: 'Attis',
    location: 'Residential area',
    objective: 'Reach your flat safely.',
    weapon: 'Clothing items',
    targetLabel: 'FLAT',
    colors: { body: '#8e44ad', legs: '#2c2340', skin: '#e8b48c', arms: '#8e44ad', hair: '#1d1d1d' },
  },
  {
    id: 'gyurka',
    name: 'Gyurka',
    location: 'Mercedes factory',
    objective: 'Reach your office.',
    weapon: 'Wrenches',
    targetLabel: 'OFFICE',
    colors: { body: '#d0d6e0', legs: '#39415a', skin: '#e8b48c', arms: '#d0d6e0', hat: '#f2c14e' },
  },
  {
    id: 'miki',
    name: 'Miki',
    location: 'Switzerland',
    objective: 'Reach your garage of expensive cars.',
    weapon: 'Banknotes',
    targetLabel: 'GARAGE',
    colors: { body: '#c0392b', legs: '#2b3245', skin: '#e8b48c', arms: '#c0392b', hair: '#5a4632' },
  },
  {
    id: 'sanyi',
    name: 'Sanyi',
    location: 'Server room',
    objective: 'Reach the mainframe.',
    weapon: 'Binary code',
    targetLabel: 'MAINFRAME',
    colors: { body: '#1f2a44', legs: '#141a2b', skin: '#e8b48c', arms: '#1f2a44', hair: '#2b2b2b' },
  },
];

/* ------------------------------ level builders ------------------------------ */

function makeLevel(def) {
  return Object.assign({
    worldWidth: 3600,
    startX: 90,
    startY: 430,
    decor: [],
    enemyTypes: [],
  }, def);
}

const LEVELS = {
  /* ------------------------------- Adriano ------------------------------- */
  adriano: makeLevel({
    id: 'adriano',
    character: CHARACTERS[0],
    weaponProjectile: 'snail',
    worldWidth: 3800,
    startX: 80,
    startY: 430,
    target: { x: 3620, y: 350, w: 130, h: 150, label: 'CSIGA', animated: true },
    enemyTypes: [
      { name: 'Shopper', w: 44, h: 70, projectile: 'cart', color: '#e07a5f' },
      { name: 'Queue blocker', w: 46, h: 72, projectile: 'baguette', color: '#81b29a' },
    ],
    decor: [
      { kind: 'lamp', x: 420, y: 300 }, { kind: 'lamp', x: 1180, y: 300 },
      { kind: 'lamp', x: 1980, y: 300 }, { kind: 'lamp', x: 2760, y: 300 },
      { kind: 'bench', x: 760, y: 470 }, { kind: 'bench', x: 2320, y: 470 },
      { kind: 'bin', x: 1560, y: 460 }, { kind: 'cart', x: 3050, y: 455 },
    ],
    drawBackground(ctx, camX, t) {
      skyGradient(ctx, [[0, '#1b2a4a'], [0.6, '#3d5a80'], [1, '#98c1d9']]);
      parallaxBuildings(ctx, camX, 0.25, FLOOR_TOP + 10, '#2b3a5c', 90, 200, 1.3);
      parallaxBuildings(ctx, camX, 0.55, FLOOR_TOP + 30, '#3c4f78', 60, 140, 4.7);
      // supermarket facade
      const sx = 3300 - camX;
      if (sx > -700 && sx < VIEW_WIDTH + 200) {
        ctx.fillStyle = '#e8eef5';
        ctx.fillRect(sx, 150, 620, FLOOR_TOP - 130);
        ctx.fillStyle = '#c8d3e0';
        ctx.fillRect(sx, 150, 620, 46);
        sign(ctx, sx + 40, 158, 240, 32, 'SZEGED MARKET', '#2f6fb5', '#ffffff', 18);
        ctx.fillStyle = '#9fb3c8';
        ctx.fillRect(sx + 330, 230, 120, FLOOR_TOP - 230);
        ctx.fillStyle = 'rgba(255,255,255,0.5)';
        ctx.fillRect(sx + 340, 240, 100, FLOOR_TOP - 250);
      }
      ground(ctx, camX, 0, FLOOR_TOP + 20, '#5a6478', '#39414f');
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      for (let x = -((camX) % 220); x < VIEW_WIDTH; x += 220) ctx.fillRect(x, FLOOR_TOP + 90, 110, 6);
    },
    drawDecor(ctx, d, camX, t) {
      const x = d.x - camX;
      if (x < -120 || x > VIEW_WIDTH + 120) return;
      if (d.kind === 'lamp') {
        ctx.fillStyle = '#4a5568';
        ctx.fillRect(x, d.y - 150, 8, 150);
        ctx.fillRect(x, d.y - 150, 40, 8);
        ctx.fillStyle = 'rgba(255,225,150,0.9)';
        ctx.beginPath(); ctx.arc(x + 40, d.y - 140, 10, 0, Math.PI * 2); ctx.fill();
      } else if (d.kind === 'bench') {
        ctx.fillStyle = '#7a5a3a';
        ctx.fillRect(x, d.y, 90, 10);
        ctx.fillRect(x + 6, d.y + 10, 8, 22);
        ctx.fillRect(x + 76, d.y + 10, 8, 22);
      } else if (d.kind === 'bin') {
        ctx.fillStyle = '#3f7d5a';
        roundRect(ctx, x, d.y, 34, 46, 6);
      } else if (d.kind === 'cart') {
        ctx.strokeStyle = '#9aa6b8'; ctx.lineWidth = 4;
        ctx.strokeRect(x, d.y, 60, 40);
        ctx.beginPath(); ctx.arc(x + 12, d.y + 48, 8, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.arc(x + 48, d.y + 48, 8, 0, Math.PI * 2); ctx.stroke();
      }
    },
    drawPlayer(ctx, p, camX, t) {
      humanoid(ctx, 0, 0, p.w, p.h, CHARACTERS[0].colors, { walkPhase: p.walkPhase, moving: p.moving, facing: p.facing });
    },
    drawEnemy(ctx, e, camX, t) {
      const x = e.x - camX;
      if (e.state === 'dying') {
        ctx.save();
        ctx.globalAlpha = 1 - e.deathTimer / 0.7;
        ctx.translate(x + e.w / 2, e.y + e.h / 2);
        ctx.rotate(e.deathTimer * 6);
        ctx.translate(-e.w / 2, -e.h / 2);
        humanoid(ctx, 0, 0, e.w, e.h, { body: e.def.color, legs: '#2f3a52', skin: '#e8b48c', arms: e.def.color }, {});
        ctx.restore();
        return;
      }
      humanoid(ctx, x, e.y, e.w, e.h, { body: e.def.color, legs: '#2f3a52', skin: '#e8b48c', arms: e.def.color, hair: '#4a3524' }, { walkPhase: e.walkPhase, moving: true, facing: e.patrolDir });
    },
    drawProjectile(ctx, pr, camX, t) {
      const x = pr.x - camX;
      if (pr.owner === 'player') snailShot(ctx, x, pr.y, pr.w, pr.h, pr.spin);
      else { ctx.fillStyle = '#f2c14e'; roundRect(ctx, x, pr.y + 4, pr.w, pr.h - 8, 6); }
    },
    drawTarget(ctx, tg, camX, t) {
      const x = tg.x - camX;
      if (x < -200 || x > VIEW_WIDTH + 200) return;
      const pulse = 1 + Math.sin(t * 3) * 0.08;
      ctx.save();
      ctx.globalAlpha = 0.85 + Math.sin(t * 3) * 0.15;
      ctx.translate(x + tg.w / 2, tg.y + tg.h);
      ctx.scale(pulse, pulse);
      ctx.fillStyle = 'rgba(255,204,51,0.25)';
      ctx.beginPath(); ctx.ellipse(0, -tg.h / 2, tg.w * 0.8, tg.h * 0.75, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#d9c9a3';
      ctx.fillRect(-tg.w / 2, -22, tg.w, 22);
      ctx.strokeStyle = '#a5714a';
      ctx.lineWidth = 10;
      ctx.beginPath(); ctx.arc(-6, -52, 34, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(-6, -52, 17, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#2f6fb5';
      ctx.font = 'bold 16px Segoe UI, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(tg.label, 0, -100);
      ctx.restore();
    },
  }),

  /* --------------------------------- Pali --------------------------------- */
  pali: makeLevel({
    id: 'pali',
    character: CHARACTERS[1],
    weaponProjectile: 'spray',
    worldWidth: 3400,
    startX: 80,
    startY: 440,
    target: { x: 3180, y: 320, w: 170, h: 180, label: 'HOUSE', animated: true },
    enemyTypes: [
      { name: 'Ant', w: 40, h: 44, projectile: 'bite', color: '#2b2119' },
      { name: 'Soldier ant', w: 44, h: 48, projectile: 'bite', color: '#7a2f2f' },
    ],
    decor: [
      { kind: 'tree', x: 300, y: 470, s: 1.2 }, { kind: 'tree', x: 900, y: 480, s: 1.4 },
      { kind: 'tree', x: 1500, y: 465, s: 1.1 }, { kind: 'tree', x: 2100, y: 480, s: 1.5 },
      { kind: 'tree', x: 2700, y: 470, s: 1.2 }, { kind: 'bush', x: 620, y: 490 },
      { kind: 'bush', x: 1800, y: 495 }, { kind: 'bush', x: 2450, y: 490 },
    ],
    drawBackground(ctx, camX, t) {
      skyGradient(ctx, [[0, '#87c7e8'], [0.7, '#bfe3f0'], [1, '#dff0d0']]);
      parallaxBuildings(ctx, camX, 0.2, FLOOR_TOP - 40, '#6b8f71', 60, 120, 2.1);
      // distant tree line
      ctx.fillStyle = '#3f6b45';
      for (let x = -((camX * 0.4) % 90); x < VIEW_WIDTH + 90; x += 90) {
        ctx.beginPath();
        ctx.arc(x, FLOOR_TOP + 10, 55, Math.PI, 0);
        ctx.fill();
      }
      ground(ctx, camX, 0, FLOOR_TOP + 40, '#4f7a3a', '#2f4a24');
      // wooden house at the end of the level
      const hx = 3120 - camX;
      if (hx > -400 && hx < VIEW_WIDTH + 200) {
        ctx.fillStyle = '#8b5a2b';
        ctx.fillRect(hx, 200, 260, FLOOR_TOP - 180);
        ctx.fillStyle = '#5c3a1a';
        ctx.beginPath();
        ctx.moveTo(hx - 30, 200); ctx.lineTo(hx + 130, 120); ctx.lineTo(hx + 290, 200);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#3a2412';
        ctx.fillRect(hx + 100, 250, 60, FLOOR_TOP - 250);
        ctx.fillStyle = '#f2d98c';
        ctx.fillRect(hx + 20, 230, 50, 45);
      }
    },
    drawDecor(ctx, d, camX, t) {
      const x = d.x - camX;
      if (x < -160 || x > VIEW_WIDTH + 160) return;
      if (d.kind === 'tree') tree(ctx, x, d.y, d.s || 1, '#5c3a1a', '#2f6b3a');
      else { ctx.fillStyle = '#2f6b3a'; ctx.beginPath(); ctx.ellipse(x, d.y, 46, 26, 0, Math.PI, 0); ctx.fill(); }
    },
    drawPlayer(ctx, p, camX, t) {
      humanoid(ctx, 0, 0, p.w, p.h, CHARACTERS[1].colors, { walkPhase: p.walkPhase, moving: p.moving, facing: p.facing });
      ctx.fillStyle = '#9be3ff';
      ctx.fillRect(p.facing > 0 ? p.w * 0.55 : -p.w * 0.2, p.h * 0.42, 14, 22);
    },
    drawEnemy(ctx, e, camX, t) {
      const x = e.x - camX;
      if (e.state === 'dying') {
        ctx.save();
        ctx.globalAlpha = 1 - e.deathTimer / 0.7;
        ctx.translate(x + e.w / 2, e.y + e.h);
        ctx.rotate(e.deathTimer * 8);
        ctx.translate(-e.w / 2, -e.h);
        ant(ctx, 0, 0, e.w, e.h, e.def.color);
        ctx.restore();
        return;
      }
      ant(ctx, x, e.y, e.w, e.h, e.def.color);
    },
    drawProjectile(ctx, pr, camX, t) {
      const x = pr.x - camX;
      if (pr.owner === 'player') sprayShot(ctx, x, pr.y, pr.w, pr.h);
      else { ctx.fillStyle = '#ff8fa3'; ctx.beginPath(); ctx.arc(x + pr.w / 2, pr.y + pr.h / 2, 7, 0, Math.PI * 2); ctx.fill(); }
    },
    drawTarget(ctx, tg, camX, t) {
      const x = tg.x - camX;
      if (x < -260 || x > VIEW_WIDTH + 260) return;
      const pulse = 1 + Math.sin(t * 3) * 0.06;
      ctx.save();
      ctx.globalAlpha = 0.85 + Math.sin(t * 3) * 0.15;
      ctx.translate(x + tg.w / 2, tg.y + tg.h);
      ctx.scale(pulse, pulse);
      ctx.fillStyle = 'rgba(79,209,197,0.25)';
      ctx.beginPath(); ctx.ellipse(0, -tg.h / 2, tg.w * 0.85, tg.h * 0.8, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#8b5a2b';
      ctx.fillRect(-tg.w / 2, -tg.h * 0.7, tg.w, tg.h * 0.7);
      ctx.fillStyle = '#5c3a1a';
      ctx.beginPath();
      ctx.moveTo(-tg.w / 2 - 18, -tg.h * 0.7);
      ctx.lineTo(0, -tg.h * 1.15);
      ctx.lineTo(tg.w / 2 + 18, -tg.h * 0.7);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#4fd1c5';
      ctx.font = 'bold 16px Segoe UI, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(tg.label, 0, -tg.h * 1.3);
      ctx.restore();
    },
  }),

  /* --------------------------------- Attis -------------------------------- */
  attis: makeLevel({
    id: 'attis',
    character: CHARACTERS[2],
    weaponProjectile: 'clothing',
    worldWidth: 3600,
    startX: 80,
    startY: 430,
    target: { x: 3400, y: 300, w: 150, h: 190, label: 'FLAT', animated: true },
    enemyTypes: [
      { name: 'Bikini woman', w: 42, h: 74, projectile: 'heart', color: '#ff7ab6' },
      { name: 'Beach visitor', w: 42, h: 72, projectile: 'heart', color: '#ffd166' },
    ],
    decor: [
      { kind: 'palm', x: 500, y: 480 }, { kind: 'palm', x: 1400, y: 480 }, { kind: 'palm', x: 2500, y: 480 },
      { kind: 'umbrella', x: 900, y: 470 }, { kind: 'umbrella', x: 2000, y: 470 },
      { kind: 'hedge', x: 1700, y: 470 }, { kind: 'hedge', x: 3000, y: 470 },
    ],
    drawBackground(ctx, camX, t) {
      skyGradient(ctx, [[0, '#2b5f8f'], [0.6, '#6fa8d0'], [1, '#f2d9a0']]);
      parallaxBuildings(ctx, camX, 0.3, FLOOR_TOP + 10, '#4a5f80', 80, 170, 3.4);
      // residential blocks with balconies
      const bx = 3250 - camX;
      if (bx > -600 && bx < VIEW_WIDTH + 200) {
        ctx.fillStyle = '#d8c9a8';
        ctx.fillRect(bx, 140, 420, FLOOR_TOP - 120);
        ctx.fillStyle = '#b9a887';
        for (let f = 0; f < 3; f++) ctx.fillRect(bx + 20, 170 + f * 55, 380, 8);
        ctx.fillStyle = '#4fd1c5';
        ctx.fillRect(bx + 150, 200, 90, 90);
        sign(ctx, bx + 120, 150, 150, 26, 'ATTIS - FLAT 7', '#2c2340', '#ffffff', 13);
      }
      ground(ctx, camX, 0, FLOOR_TOP + 30, '#e0cfa0', '#c2ad78');
    },
    drawDecor(ctx, d, camX, t) {
      const x = d.x - camX;
      if (x < -160 || x > VIEW_WIDTH + 160) return;
      if (d.kind === 'palm') {
        ctx.strokeStyle = '#8b6b3a'; ctx.lineWidth = 12;
        ctx.beginPath(); ctx.moveTo(x, d.y); ctx.quadraticCurveTo(x + 20, d.y - 90, x + 10, d.y - 150); ctx.stroke();
        ctx.fillStyle = '#2f8f5a';
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          ctx.beginPath();
          ctx.ellipse(x + 10 + Math.cos(a) * 34, d.y - 155 + Math.sin(a) * 18, 34, 10, a, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (d.kind === 'umbrella') {
        ctx.fillStyle = '#e63946';
        ctx.beginPath(); ctx.moveTo(x - 60, d.y - 60); ctx.lineTo(x, d.y - 110); ctx.lineTo(x + 60, d.y - 60); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = '#8b6b3a'; ctx.lineWidth = 6;
        ctx.beginPath(); ctx.moveTo(x, d.y - 110); ctx.lineTo(x, d.y); ctx.stroke();
      } else {
        ctx.fillStyle = '#2f6b3a';
        roundRect(ctx, x, d.y - 30, 120, 40, 12);
      }
    },
    drawPlayer(ctx, p, camX, t) {
      humanoid(ctx, 0, 0, p.w, p.h, CHARACTERS[2].colors, { walkPhase: p.walkPhase, moving: p.moving, facing: p.facing });
    },
    drawEnemy(ctx, e, camX, t) {
      const x = e.x - camX;
      if (e.state === 'dying') {
        ctx.save();
        ctx.globalAlpha = 1 - e.deathTimer / 0.7;
        ctx.translate(x + e.w / 2, e.y + e.h);
        ctx.rotate(e.deathTimer * 7);
        ctx.translate(-e.w / 2, -e.h);
        woman(ctx, 0, 0, e.w, e.h, e.def.color);
        ctx.restore();
        return;
      }
      woman(ctx, x, e.y, e.w, e.h, e.def.color);
    },
    drawProjectile(ctx, pr, camX, t) {
      const x = pr.x - camX;
      if (pr.owner === 'player') clothingShot(ctx, x, pr.y, pr.w, pr.h, pr.spin);
      else {
        ctx.fillStyle = '#ff4d6d';
        ctx.save();
        ctx.translate(x + pr.w / 2, pr.y + pr.h / 2);
        ctx.beginPath();
        ctx.moveTo(0, 6);
        ctx.bezierCurveTo(-12, -6, -6, -14, 0, -6);
        ctx.bezierCurveTo(6, -14, 12, -6, 0, 6);
        ctx.fill();
        ctx.restore();
      }
    },
    drawTarget(ctx, tg, camX, t) {
      const x = tg.x - camX;
      if (x < -240 || x > VIEW_WIDTH + 240) return;
      const pulse = 1 + Math.sin(t * 3) * 0.07;
      ctx.save();
      ctx.globalAlpha = 0.85 + Math.sin(t * 3) * 0.15;
      ctx.translate(x + tg.w / 2, tg.y + tg.h);
      ctx.scale(pulse, pulse);
      ctx.fillStyle = 'rgba(255,204,51,0.25)';
      ctx.beginPath(); ctx.ellipse(0, -tg.h / 2, tg.w * 0.85, tg.h * 0.8, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#d8c9a8';
      ctx.fillRect(-tg.w / 2, -tg.h, tg.w, tg.h);
      ctx.fillStyle = '#4fd1c5';
      ctx.fillRect(-tg.w / 3, -tg.h * 0.8, tg.w * 0.66, tg.h * 0.45);
      ctx.fillStyle = '#2c2340';
      ctx.font = 'bold 16px Segoe UI, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(tg.label, 0, -tg.h - 12);
      ctx.restore();
    },
  }),

  /* -------------------------------- Gyurka -------------------------------- */
  gyurka: makeLevel({
    id: 'gyurka',
    character: CHARACTERS[3],
    weaponProjectile: 'wrench',
    worldWidth: 3800,
    startX: 80,
    startY: 440,
    target: { x: 3600, y: 300, w: 160, h: 190, label: 'OFFICE', animated: true },
    enemyTypes: [
      { name: 'Factory worker', w: 46, h: 72, projectile: 'bolt', color: '#3d5a80' },
      { name: 'Team lead', w: 46, h: 74, projectile: 'bolt', color: '#98c1d9' },
    ],
    decor: [
      { kind: 'car', x: 600, y: 460 }, { kind: 'car', x: 1500, y: 460 }, { kind: 'car', x: 2400, y: 460 },
      { kind: 'crate', x: 1000, y: 470 }, { kind: 'crate', x: 2000, y: 470 }, { kind: 'crate', x: 3000, y: 470 },
      { kind: 'robotarm', x: 1250, y: 300 }, { kind: 'robotarm', x: 2700, y: 300 },
    ],
    drawBackground(ctx, camX, t) {
      ctx.fillStyle = '#1d2433';
      ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
      // ceiling + lights
      ctx.fillStyle = '#141a26';
      ctx.fillRect(0, 0, VIEW_WIDTH, 90);
      for (let x = -((camX * 0.6) % 200); x < VIEW_WIDTH; x += 200) {
        ctx.fillStyle = 'rgba(255,245,200,0.85)';
        ctx.fillRect(x, 60, 90, 12);
      }
      // factory wall
      ctx.fillStyle = '#2a3446';
      ctx.fillRect(0, 90, VIEW_WIDTH, FLOOR_TOP - 60);
      ctx.strokeStyle = 'rgba(255,255,255,0.06)';
      ctx.lineWidth = 2;
      for (let x = -((camX * 0.8) % 140); x < VIEW_WIDTH; x += 140) {
        ctx.beginPath(); ctx.moveTo(x, 90); ctx.lineTo(x, FLOOR_TOP + 30); ctx.stroke();
      }
      // conveyor belt
      ctx.fillStyle = '#39415a';
      ctx.fillRect(0, FLOOR_TOP - 40, VIEW_WIDTH, 26);
      ctx.fillStyle = '#4c5876';
      for (let x = -((camX * 1.2) % 60); x < VIEW_WIDTH; x += 60) ctx.fillRect(x, FLOOR_TOP - 36, 30, 18);
      ground(ctx, camX, 0, FLOOR_TOP + 30, '#4a5568', '#2b3245');
      // office at the end
      const ox = 3520 - camX;
      if (ox > -500 && ox < VIEW_WIDTH + 200) {
        ctx.fillStyle = '#c9d3e6';
        ctx.fillRect(ox, 150, 340, FLOOR_TOP - 130);
        ctx.fillStyle = '#7fb3d5';
        ctx.fillRect(ox + 30, 180, 120, 80);
        ctx.fillRect(ox + 190, 180, 120, 80);
        sign(ctx, ox + 60, 152, 220, 28, 'GYURKA - OFFICE', '#1d2433', '#ffcc33', 14);
      }
    },
    drawDecor(ctx, d, camX, t) {
      const x = d.x - camX;
      if (x < -200 || x > VIEW_WIDTH + 200) return;
      if (d.kind === 'car') {
        ctx.fillStyle = '#98c1d9';
        roundRect(ctx, x, d.y - 30, 150, 40, 12);
        ctx.fillStyle = '#1d2433';
        roundRect(ctx, x + 35, d.y - 55, 80, 30, 10);
        ctx.beginPath(); ctx.arc(x + 35, d.y + 12, 14, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(x + 115, d.y + 12, 14, 0, Math.PI * 2); ctx.fill();
      } else if (d.kind === 'crate') {
        ctx.fillStyle = '#8b6b3a';
        roundRect(ctx, x, d.y - 40, 60, 46, 4);
        ctx.strokeStyle = '#5c3a1a'; ctx.lineWidth = 3;
        ctx.strokeRect(x + 6, d.y - 34, 48, 34);
      } else if (d.kind === 'robotarm') {
        ctx.strokeStyle = '#f2c14e'; ctx.lineWidth = 10;
        const a = Math.sin(t * 2 + d.x) * 0.4;
        ctx.beginPath();
        ctx.moveTo(x, d.y);
        ctx.lineTo(x + Math.cos(a) * 70, d.y + 60);
        ctx.lineTo(x + Math.cos(a) * 70 + 40, d.y + 120);
        ctx.stroke();
      }
    },
    drawPlayer(ctx, p, camX, t) {
      humanoid(ctx, 0, 0, p.w, p.h, CHARACTERS[3].colors, { walkPhase: p.walkPhase, moving: p.moving, facing: p.facing });
    },
    drawEnemy(ctx, e, camX, t) {
      const x = e.x - camX;
      if (e.state === 'dying') {
        ctx.save();
        ctx.globalAlpha = 1 - e.deathTimer / 0.7;
        ctx.translate(x + e.w / 2, e.y + e.h);
        ctx.rotate(e.deathTimer * 6);
        ctx.translate(-e.w / 2, -e.h);
        worker(ctx, 0, 0, e.w, e.h, e.def.color);
        ctx.restore();
        return;
      }
      worker(ctx, x, e.y, e.w, e.h, e.def.color);
    },
    drawProjectile(ctx, pr, camX, t) {
      const x = pr.x - camX;
      if (pr.owner === 'player') wrenchShot(ctx, x, pr.y, pr.w, pr.h, pr.spin);
      else { ctx.fillStyle = '#c9d3e6'; ctx.beginPath(); ctx.arc(x + pr.w / 2, pr.y + pr.h / 2, 6, 0, Math.PI * 2); ctx.fill(); }
    },
    drawTarget(ctx, tg, camX, t) {
      const x = tg.x - camX;
      if (x < -240 || x > VIEW_WIDTH + 240) return;
      const pulse = 1 + Math.sin(t * 3) * 0.07;
      ctx.save();
      ctx.globalAlpha = 0.85 + Math.sin(t * 3) * 0.15;
      ctx.translate(x + tg.w / 2, tg.y + tg.h);
      ctx.scale(pulse, pulse);
      ctx.fillStyle = 'rgba(255,204,51,0.25)';
      ctx.beginPath(); ctx.ellipse(0, -tg.h / 2, tg.w * 0.85, tg.h * 0.8, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#c9d3e6';
      ctx.fillRect(-tg.w / 2, -tg.h, tg.w, tg.h);
      ctx.fillStyle = '#1d2433';
      ctx.fillRect(-tg.w / 4, -tg.h * 0.55, tg.w / 2, tg.h * 0.55);
      ctx.fillStyle = '#ffcc33';
      ctx.font = 'bold 16px Segoe UI, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(tg.label, 0, -tg.h - 12);
      ctx.restore();
    },
  }),

  /* --------------------------------- Miki --------------------------------- */
  miki: makeLevel({
    id: 'miki',
    character: CHARACTERS[4],
    weaponProjectile: 'banknote',
    worldWidth: 3600,
    startX: 80,
    startY: 440,
    target: { x: 3400, y: 320, w: 180, h: 170, label: 'GARAGE', animated: true },
    enemyTypes: [
      { name: 'Toblerone', w: 46, h: 54, projectile: 'chocolate', color: '#4a2c17', flying: true },
      { name: 'Whiskey bottle', w: 34, h: 56, projectile: 'whiskey', color: '#c98a3a', flying: true },
    ],
    decor: [
      { kind: 'pine', x: 400, y: 480 }, { kind: 'pine', x: 1100, y: 480 }, { kind: 'pine', x: 1900, y: 480 },
      { kind: 'pine', x: 2600, y: 480 }, { kind: 'chalet', x: 1500, y: 470 }, { kind: 'cow', x: 2900, y: 470 },
    ],
    drawBackground(ctx, camX, t) {
      skyGradient(ctx, [[0, '#5aa9e6'], [0.7, '#a9d6f5'], [1, '#e8f4fb']]);
      // alps
      ctx.fillStyle = '#6b7f99';
      for (let i = -1; i < 8; i++) {
        const x = i * 260 - ((camX * 0.15) % 260);
        ctx.beginPath();
        ctx.moveTo(x, FLOOR_TOP + 20);
        ctx.lineTo(x + 130, 90);
        ctx.lineTo(x + 260, FLOOR_TOP + 20);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(x + 95, 130); ctx.lineTo(x + 130, 90); ctx.lineTo(x + 165, 130);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#6b7f99';
      }
      ctx.fillStyle = '#4f7a3a';
      ctx.fillRect(0, FLOOR_TOP + 10, VIEW_WIDTH, 40);
      ground(ctx, camX, 0, FLOOR_TOP + 40, '#6aa04a', '#3f6b30');
      // garage at the end
      const gx = 3320 - camX;
      if (gx > -500 && gx < VIEW_WIDTH + 200) {
        ctx.fillStyle = '#8d99b5';
        ctx.fillRect(gx, 190, 300, FLOOR_TOP - 170);
        ctx.fillStyle = '#2b3245';
        ctx.fillRect(gx + 40, 240, 220, FLOOR_TOP - 240);
        ctx.fillStyle = '#c0392b';
        roundRect(ctx, gx + 70, 265, 160, 45, 12);
        sign(ctx, gx + 60, 196, 180, 28, 'LUXURY CARS', '#1d2433', '#ffcc33', 14);
      }
    },
    drawDecor(ctx, d, camX, t) {
      const x = d.x - camX;
      if (x < -200 || x > VIEW_WIDTH + 200) return;
      if (d.kind === 'pine') {
        ctx.fillStyle = '#5c3a1a';
        ctx.fillRect(x - 6, d.y - 40, 12, 40);
        ctx.fillStyle = '#1f5c3a';
        for (let i = 0; i < 3; i++) {
          ctx.beginPath();
          ctx.moveTo(x - 45 + i * 8, d.y - 40 - i * 40);
          ctx.lineTo(x, d.y - 100 - i * 40);
          ctx.lineTo(x + 45 - i * 8, d.y - 40 - i * 40);
          ctx.closePath(); ctx.fill();
        }
      } else if (d.kind === 'chalet') {
        ctx.fillStyle = '#8b5a2b';
        ctx.fillRect(x, d.y - 90, 160, 90);
        ctx.fillStyle = '#5c3a1a';
        ctx.beginPath();
        ctx.moveTo(x - 20, d.y - 90); ctx.lineTo(x + 80, d.y - 150); ctx.lineTo(x + 180, d.y - 90);
        ctx.closePath(); ctx.fill();
      } else {
        ctx.fillStyle = '#f2f2f2';
        roundRect(ctx, x, d.y - 40, 90, 40, 12);
        ctx.fillStyle = '#2b2119';
        ctx.fillRect(x + 10, d.y - 30, 18, 14);
        ctx.fillRect(x + 50, d.y - 12, 16, 12);
      }
    },
    drawPlayer(ctx, p, camX, t) {
      humanoid(ctx, 0, 0, p.w, p.h, CHARACTERS[4].colors, { walkPhase: p.walkPhase, moving: p.moving, facing: p.facing });
    },
    drawEnemy(ctx, e, camX, t) {
      const x = e.x - camX;
      if (e.state === 'dying') {
        ctx.save();
        ctx.globalAlpha = 1 - e.deathTimer / 0.7;
        ctx.translate(x + e.w / 2, e.y + e.h / 2);
        ctx.rotate(e.deathTimer * 9);
        ctx.translate(-e.w / 2, -e.h / 2);
        if (e.def.name === 'Toblerone') chocolateBar(ctx, 0, 0, e.w, e.h);
        else bottle(ctx, 0, 0, e.w, e.h, e.def.color);
        ctx.restore();
        return;
      }
      if (e.def.name === 'Toblerone') chocolateBar(ctx, x, e.y, e.w, e.h, 'TOBLERONE');
      else bottle(ctx, x, e.y, e.w, e.h, '#c98a3a');
    },
    drawProjectile(ctx, pr, camX, t) {
      const x = pr.x - camX;
      if (pr.owner === 'player') banknote(ctx, x, pr.y, pr.w, pr.h, pr.spin);
      else {
        ctx.fillStyle = pr.kind === 'chocolate' ? '#4a2c17' : '#c98a3a';
        ctx.beginPath(); ctx.arc(x + pr.w / 2, pr.y + pr.h / 2, 8, 0, Math.PI * 2); ctx.fill();
      }
    },
    drawTarget(ctx, tg, camX, t) {
      const x = tg.x - camX;
      if (x < -260 || x > VIEW_WIDTH + 260) return;
      const pulse = 1 + Math.sin(t * 3) * 0.07;
      ctx.save();
      ctx.globalAlpha = 0.85 + Math.sin(t * 3) * 0.15;
      ctx.translate(x + tg.w / 2, tg.y + tg.h);
      ctx.scale(pulse, pulse);
      ctx.fillStyle = 'rgba(255,204,51,0.25)';
      ctx.beginPath(); ctx.ellipse(0, -tg.h / 2, tg.w * 0.85, tg.h * 0.8, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#8d99b5';
      ctx.fillRect(-tg.w / 2, -tg.h, tg.w, tg.h);
      ctx.fillStyle = '#c0392b';
      roundRect(ctx, -tg.w / 3, -tg.h * 0.55, tg.w * 0.66, tg.h * 0.3, 10);
      ctx.fillStyle = '#ffcc33';
      ctx.font = 'bold 16px Segoe UI, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(tg.label, 0, -tg.h - 12);
      ctx.restore();
    },
  }),

  /* -------------------------------- Sanyi --------------------------------- */
  sanyi: makeLevel({
    id: 'sanyi',
    character: CHARACTERS[5],
    weaponProjectile: 'binary',
    worldWidth: 3400,
    startX: 80,
    startY: 440,
    target: { x: 3200, y: 280, w: 150, h: 210, label: 'MAINFRAME', animated: true },
    enemyTypes: [
      { name: 'Colleague', w: 44, h: 72, projectile: 'packet', color: '#4fa3f7' },
      { name: 'Robot', w: 46, h: 74, projectile: 'packet', color: '#8d99b5' },
    ],
    decor: [
      { kind: 'rack', x: 400, y: 470 }, { kind: 'rack', x: 900, y: 470 }, { kind: 'rack', x: 1400, y: 470 },
      { kind: 'rack', x: 1900, y: 470 }, { kind: 'rack', x: 2400, y: 470 }, { kind: 'cable', x: 1200, y: 300 },
    ],
    drawBackground(ctx, camX, t) {
      ctx.fillStyle = '#0d1424';
      ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
      ctx.fillStyle = '#111a2e';
      ctx.fillRect(0, 0, VIEW_WIDTH, 80);
      for (let x = -((camX * 0.7) % 160); x < VIEW_WIDTH; x += 160) {
        ctx.fillStyle = 'rgba(120,200,255,0.5)';
        ctx.fillRect(x, 50, 100, 8);
      }
      // server racks in the back
      for (let i = -1; i < VIEW_WIDTH / 120 + 2; i++) {
        const x = i * 120 - ((camX * 0.5) % 120);
        ctx.fillStyle = '#1a2438';
        ctx.fillRect(x, 120, 96, FLOOR_TOP - 90);
        for (let r = 0; r < 8; r++) {
          const on = Math.sin(t * 4 + i * 2 + r) > 0;
          ctx.fillStyle = on ? '#5ef2a0' : '#24304a';
          ctx.fillRect(x + 10, 132 + r * 20, 10, 6);
          ctx.fillStyle = Math.sin(t * 3 + r + i) > 0.4 ? '#4fa3f7' : '#24304a';
          ctx.fillRect(x + 26, 132 + r * 20, 10, 6);
        }
      }
      ground(ctx, camX, 0, FLOOR_TOP + 30, '#1b2740', '#0f1626');
      ctx.strokeStyle = 'rgba(94,242,160,0.25)';
      ctx.lineWidth = 2;
      for (let x = -((camX) % 100); x < VIEW_WIDTH; x += 100) {
        ctx.beginPath(); ctx.moveTo(x, FLOOR_TOP + 30); ctx.lineTo(x, VIEW_HEIGHT); ctx.stroke();
      }
      // mainframe
      const mx = 3140 - camX;
      if (mx > -500 && mx < VIEW_WIDTH + 200) {
        ctx.fillStyle = '#24304a';
        ctx.fillRect(mx, 150, 260, FLOOR_TOP - 130);
        ctx.fillStyle = '#5ef2a0';
        ctx.fillRect(mx + 30, 180, 200, 10);
        sign(ctx, mx + 40, 152, 180, 26, 'MAINFRAME', '#0d1424', '#5ef2a0', 14);
      }
    },
    drawDecor(ctx, d, camX, t) {
      const x = d.x - camX;
      if (x < -160 || x > VIEW_WIDTH + 160) return;
      if (d.kind === 'rack') {
        ctx.fillStyle = '#24304a';
        roundRect(ctx, x, d.y - 120, 70, 120, 6);
        for (let r = 0; r < 6; r++) {
          ctx.fillStyle = Math.sin(t * 5 + r + d.x) > 0 ? '#5ef2a0' : '#33425f';
          ctx.fillRect(x + 10, d.y - 110 + r * 18, 50, 6);
        }
      } else if (d.kind === 'cable') {
        ctx.strokeStyle = '#33425f';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(x, d.y);
        ctx.quadraticCurveTo(x + 120, d.y + 90, x + 240, d.y);
        ctx.stroke();
      }
    },
    drawPlayer(ctx, p, camX, t) {
      humanoid(ctx, 0, 0, p.w, p.h, CHARACTERS[5].colors, { walkPhase: p.walkPhase, moving: p.moving, facing: p.facing });
    },
    drawEnemy(ctx, e, camX, t) {
      const x = e.x - camX;
      ctx.save();
      if (e.state === 'dying') {
        ctx.globalAlpha = 1 - e.deathTimer / 0.7;
        ctx.translate(x + e.w / 2, e.y + e.h);
        ctx.rotate(e.deathTimer * 7);
        ctx.translate(-e.w / 2, -e.h);
      } else {
        ctx.translate(x, e.y);
      }
      if (e.def.name === 'Robot') robot(ctx, 0, 0, e.w, e.h);
      else worker(ctx, 0, 0, e.w, e.h, e.def.color);
      ctx.restore();
    },
    drawProjectile(ctx, pr, camX, t) {
      const x = pr.x - camX;
      if (pr.owner === 'player') binaryShot(ctx, x, pr.y, pr.w, pr.h, pr.spin);
      else {
        ctx.fillStyle = '#4fa3f7';
        ctx.font = 'bold 12px monospace';
        ctx.textAlign = 'center';
        ctx.fillText('01', x + pr.w / 2, pr.y + pr.h / 2 + 4);
      }
    },
    drawTarget(ctx, tg, camX, t) {
      const x = tg.x - camX;
      if (x < -240 || x > VIEW_WIDTH + 240) return;
      const pulse = 1 + Math.sin(t * 3) * 0.07;
      ctx.save();
      ctx.globalAlpha = 0.85 + Math.sin(t * 3) * 0.15;
      ctx.translate(x + tg.w / 2, tg.y + tg.h);
      ctx.scale(pulse, pulse);
      ctx.fillStyle = 'rgba(94,242,160,0.25)';
      ctx.beginPath(); ctx.ellipse(0, -tg.h / 2, tg.w * 0.85, tg.h * 0.85, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#24304a';
      ctx.fillRect(-tg.w / 2, -tg.h, tg.w, tg.h);
      for (let r = 0; r < 7; r++) {
        ctx.fillStyle = Math.sin(t * 6 + r) > 0 ? '#5ef2a0' : '#33425f';
        ctx.fillRect(-tg.w / 2 + 14, -tg.h + 16 + r * 26, tg.w - 28, 8);
      }
      ctx.fillStyle = '#5ef2a0';
      ctx.font = 'bold 15px Segoe UI, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(tg.label, 0, -tg.h - 12);
      ctx.restore();
    },
  }),
};

/* --------------------------- end game scenes --------------------------- */

const EndGame = {
  exteriorDuration: 14,

  exterior(ctx, t) {
    // Night sky
    const g = ctx.createLinearGradient(0, 0, 0, VIEW_HEIGHT);
    g.addColorStop(0, '#0b1020');
    g.addColorStop(1, '#243049');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);

    for (let i = 0; i < 60; i++) {
      const x = (i * 137) % VIEW_WIDTH;
      const y = (i * 71) % 220;
      ctx.fillStyle = `rgba(255,255,255,${0.3 + 0.5 * Math.abs(Math.sin(t + i))})`;
      ctx.fillRect(x, y, 2, 2);
    }

    // Pub building
    const px = 560, py = 150, pw = 340, ph = 250;
    ctx.fillStyle = '#3a2a1c';
    ctx.fillRect(px, py, pw, ph);
    ctx.fillStyle = '#2a1d13';
    ctx.beginPath();
    ctx.moveTo(px - 24, py); ctx.lineTo(px + pw / 2, py - 70); ctx.lineTo(px + pw + 24, py);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#f2c14e';
    roundRect(ctx, px + 60, py + 16, pw - 120, 44, 8);
    ctx.fillStyle = '#2a1d13';
    ctx.font = 'bold 26px Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('TRABANT', px + pw / 2, py + 47);
    ctx.fillStyle = 'rgba(255,220,140,0.85)';
    ctx.fillRect(px + 30, py + 90, 90, 70);
    ctx.fillRect(px + pw - 120, py + 90, 90, 70);
    ctx.fillStyle = '#1a120b';
    ctx.fillRect(px + pw / 2 - 40, py + ph - 110, 80, 110);

    // Street
    ctx.fillStyle = '#2b3245';
    ctx.fillRect(0, py + ph, VIEW_WIDTH, VIEW_HEIGHT - (py + ph));
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    for (let x = 20; x < VIEW_WIDTH; x += 120) ctx.fillRect(x, VIEW_HEIGHT - 60, 60, 6);

    // Characters arrive one by one and disappear inside
    const doorX = px + pw / 2;
    CHARACTERS.forEach((c, i) => {
      const start = 1 + i * 1.8;
      const local = t - start;
      if (local < 0) return;
      const travel = 7;
      const prog = clamp(local / travel, 0, 1);
      const x = -80 + (doorX - 40 + 80) * prog;
      const y = 400 + (i % 2) * 12;
      const alpha = prog >= 1 ? clamp(1 - (local - travel) / 1.2, 0, 1) : 1;
      if (alpha <= 0) return;
      ctx.save();
      ctx.globalAlpha = alpha;
      humanoid(ctx, x, y, 44, 76, c.colors, { walkPhase: t * 9, moving: prog < 1, facing: 1 });
      ctx.restore();
    });
  },

  interior(ctx, t) {
    const g = ctx.createLinearGradient(0, 0, 0, VIEW_HEIGHT);
    g.addColorStop(0, '#2a1d13');
    g.addColorStop(1, '#4a3524');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);

    // wall + shelves
    ctx.fillStyle = '#3a2a1c';
    ctx.fillRect(0, 0, VIEW_WIDTH, 260);
    ctx.fillStyle = '#5c3a1a';
    ctx.fillRect(40, 60, 300, 14);
    ctx.fillRect(620, 60, 300, 14);
    for (let i = 0; i < 10; i++) {
      bottle(ctx, 50 + i * 28, 20, 20, 40, i % 2 ? '#1f6b3a' : '#8b5a2b');
      bottle(ctx, 630 + i * 28, 20, 20, 40, i % 2 ? '#8b5a2b' : '#1f6b3a');
    }
    // hanging lamp
    ctx.strokeStyle = '#8b6b3a'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(VIEW_WIDTH / 2, 0); ctx.lineTo(VIEW_WIDTH / 2, 70); ctx.stroke();
    ctx.fillStyle = 'rgba(255,220,140,0.9)';
    ctx.beginPath(); ctx.arc(VIEW_WIDTH / 2, 80, 22, 0, Math.PI * 2); ctx.fill();

    // floor
    ctx.fillStyle = '#5c452e';
    ctx.fillRect(0, 260, VIEW_WIDTH, VIEW_HEIGHT - 260);

    // women chatting / drinking in the background
    const women = [
      { x: 120, c: '#ff7ab6' }, { x: 190, c: '#ffd166' },
      { x: 760, c: '#8be9fd' }, { x: 830, c: '#ff9f68' },
    ];
    women.forEach((w, i) => {
      const bob = Math.sin(t * 2 + i) * 4;
      woman(ctx, w.x, 250 + bob, 40, 70, w.c);
      if (i % 2 === 0) {
        ctx.fillStyle = 'rgba(255,255,255,0.6)';
        ctx.font = '13px Segoe UI, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('...', w.x + 20, 235 + bob);
      }
    });

    // table
    ctx.fillStyle = '#8b5a2b';
    roundRect(ctx, 330, 380, 300, 26, 10);
    ctx.fillStyle = '#5c3a1a';
    ctx.fillRect(360, 406, 18, 60);
    ctx.fillRect(582, 406, 18, 60);

    // Jägermeister bottles on the table
    for (let i = 0; i < 4; i++) {
      bottle(ctx, 380 + i * 60, 340, 26, 44, '#1f6b3a');
    }

    // the six characters around the table
    const seats = [
      { x: 300, y: 350 }, { x: 400, y: 330 }, { x: 500, y: 330 },
      { x: 600, y: 350 }, { x: 350, y: 430 }, { x: 560, y: 430 },
    ];
    CHARACTERS.forEach((c, i) => {
      const s = seats[i];
      const bob = Math.sin(t * 2 + i * 0.7) * 3;
      humanoid(ctx, s.x, s.y + bob, 44, 76, c.colors, {});
      // raised glass
      ctx.fillStyle = 'rgba(180,240,200,0.85)';
      ctx.fillRect(s.x + 34, s.y + bob + 18, 10, 18);
    });

    ctx.fillStyle = 'rgba(255,204,51,0.95)';
    ctx.font = 'bold 26px Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Trabant pub - everyone is home', VIEW_WIDTH / 2, 130);
  },
};

window.CSIGA.CHARACTERS = CHARACTERS;
window.CSIGA.LEVELS = LEVELS;
window.CSIGA.EndGame = EndGame;
