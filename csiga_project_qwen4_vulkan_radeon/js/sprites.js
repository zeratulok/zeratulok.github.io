/* sprites.js — every character, enemy, projectile, target and prop is drawn
   procedurally on the 2D canvas, so the game needs no external image assets. */
(function (global) {
  'use strict';

  const U = global.CSIGA.U;
  const TAU = Math.PI * 2;

  /* ---------- low level helpers ---------- */

  function rr(ctx, x, y, w, h, r) {
    const rad = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  }

  function fillRR(ctx, x, y, w, h, r, color) {
    rr(ctx, x, y, w, h, r);
    ctx.fillStyle = color;
    ctx.fill();
  }

  function disc(ctx, x, y, r, color) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fillStyle = color;
    ctx.fill();
  }

  function shadow(ctx, x, y, rx, ry, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function limb(ctx, x0, y0, x1, y1, width, color) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }

  /* ---------- character looks ---------- */

  const LOOKS = {
    adriano: { skin: '#e9b98c', hair: '#2a1c13', shirt: '#9a5c34', pants: '#2f3a52', shoes: '#171c27', beard: true },
    pali:    { skin: '#e0a97a', hair: '#5b4530', shirt: '#3f7d4a', pants: '#4a3a28', shoes: '#241c14', beard: true, hat: '#2f5c39' },
    attis:   { skin: '#f1c69d', hair: '#1c1714', shirt: '#eef3fb', pants: '#2b6cb0', shoes: '#f4f4f4', glasses: true },
    gyurka:  { skin: '#e6b58a', hair: '#8b9099', shirt: '#2f5fa8', pants: '#24304a', shoes: '#1a2030', helmet: '#f2c14e' },
    miki:    { skin: '#f2caa2', hair: '#3a2c22', shirt: '#1e2942', pants: '#141b2c', shoes: '#0e131f', suit: true },
    sanyi:   { skin: '#e9bd93', hair: '#231b15', shirt: '#3d4270', pants: '#22263f', shoes: '#14172a', glasses: true, hoodie: true }
  };

  const CHARACTER_META = {
    adriano: { name: 'Adriano', emoji: '🏙️', location: 'Szeged',        weapon: 'snail',    weaponName: 'Snails',            objective: 'Reach the supermarket and buy a csiga' },
    pali:    { name: 'Pali',    emoji: '🌲', location: 'Forest',        weapon: 'spray',    weaponName: 'Anti-pesticide',   objective: 'Reach and defend the wooden house' },
    attis:   { name: 'Attis',   emoji: '🏢', location: 'Residential',   weapon: 'clothing', weaponName: 'Clothing items',   objective: 'Reach his flat safely' },
    gyurka:  { name: 'Gyurka',  emoji: '🏭', location: 'Mercedes factory', weapon: 'wrench', weaponName: 'Wrenches',        objective: 'Reach his office' },
    miki:    { name: 'Miki',    emoji: '🏔️', location: 'Switzerland',   weapon: 'banknote', weaponName: 'Banknotes',       objective: 'Reach the luxury-car garage' },
    sanyi:   { name: 'Sanyi',   emoji: '🖥️', location: 'Server room',   weapon: 'binary',   weaponName: 'Binary code',     objective: 'Reach the mainframe' }
  };

  /* ---------- humanoid ---------- */

  /* Draws a person whose feet are at (x, y). Height h in pixels. */
  function drawPerson(ctx, o) {
    const look = o.look || LOOKS.adriano;
    const h = o.h || 96;
    const s = h / 96;
    const walk = o.walk || 0;
    const swing = Math.sin(walk) * 7;
    const bob = Math.abs(Math.sin(walk)) * 1.6;

    shadow(ctx, o.x, o.y, h * 0.30, h * 0.09, o.shadowAlpha == null ? 0.32 : o.shadowAlpha);

    ctx.save();
    ctx.globalAlpha = o.alpha == null ? 1 : o.alpha;
    ctx.translate(o.x, o.y);
    if (o.spin) ctx.rotate(o.spin);
    ctx.scale((o.facing || 1) * s, s);
    ctx.translate(0, -bob);

    // legs + shoes
    limb(ctx, -3, -42, -3 + swing, -3, 9, look.pants);
    limb(ctx, 3, -42, 3 - swing, -3, 9, look.pants);
    fillRR(ctx, -9 + swing, -6, 12, 6, 3, look.shoes);
    fillRR(ctx, -3 - swing, -6, 12, 6, 3, look.shoes);

    // torso
    fillRR(ctx, -12, -80, 24, 40, 9, look.shirt);
    if (look.suit) {
      ctx.fillStyle = '#f5f7fb';
      ctx.beginPath();
      ctx.moveTo(-4, -80); ctx.lineTo(4, -80); ctx.lineTo(0, -62); ctx.closePath();
      ctx.fill();
    }
    if (look.hoodie) {
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, -78, 11, Math.PI * 0.15, Math.PI * 0.85);
      ctx.stroke();
    }

    // arms
    limb(ctx, -10, -74, -11 - swing * 0.7, -52, 7, look.shirt);
    limb(ctx, 10, -74, 11 + swing * 0.7, -52, 7, look.shirt);
    disc(ctx, -11 - swing * 0.7, -50, 3.4, look.skin);
    disc(ctx, 11 + swing * 0.7, -50, 3.4, look.skin);

    // head
    disc(ctx, 0, -90, 11, look.skin);
    if (look.beard) {
      ctx.fillStyle = look.hair;
      ctx.beginPath();
      ctx.arc(0, -87, 11, Math.PI * 0.1, Math.PI * 0.9);
      ctx.fill();
    }
    ctx.fillStyle = look.hair;
    ctx.beginPath();
    ctx.arc(0, -92, 11.4, Math.PI, TAU);
    ctx.fill();
    if (look.hat) {
      fillRR(ctx, -12, -100, 24, 7, 3, look.hat);
      fillRR(ctx, 2, -96, 12, 4, 2, look.hat);
    }
    if (look.helmet) {
      ctx.fillStyle = look.helmet;
      ctx.beginPath();
      ctx.arc(0, -93, 12, Math.PI, TAU);
      ctx.fill();
      fillRR(ctx, -13, -94, 26, 4, 2, look.helmet);
    }
    // face
    disc(ctx, 4.5, -90, 1.7, '#22252d');
    if (look.glasses) {
      ctx.strokeStyle = '#20242e';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(4.5, -90, 3.4, 0, TAU);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(1.1, -90); ctx.lineTo(-4, -91);
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawCharacter(ctx, charId, o) {
    drawPerson(ctx, Object.assign({ look: LOOKS[charId] || LOOKS.adriano }, o));
  }

  /* ---------- enemies ---------- */

  function drawAnt(ctx, o) {
    const s = (o.h || 34) / 34;
    shadow(ctx, o.x, o.y, 16 * s, 5 * s, 0.3);
    ctx.save();
    ctx.globalAlpha = o.alpha == null ? 1 : o.alpha;
    ctx.translate(o.x, o.y - 14 * s);
    ctx.scale((o.facing || 1) * s, s);
    const wiggle = Math.sin(o.walk || 0) * 2;
    ctx.strokeStyle = '#2a140c';
    ctx.lineWidth = 2;
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(i * 6, 2); ctx.lineTo(i * 6 - 7, 12 + wiggle); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(i * 6, 2); ctx.lineTo(i * 6 + 7, 12 - wiggle); ctx.stroke();
    }
    disc(ctx, -10, 0, 7, '#5a2318');
    disc(ctx, 0, -1, 6, '#6d2a1c');
    disc(ctx, 10, -2, 6.5, '#7d3122');
    ctx.strokeStyle = '#2a140c';
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(14, -5); ctx.lineTo(20, -12); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(14, -3); ctx.lineTo(21, -6); ctx.stroke();
    disc(ctx, 12, -4, 1.6, '#ffe8b0');
    ctx.restore();
  }

  function drawWoman(ctx, o) {
    const h = o.h || 96;
    const s = h / 96;
    const walk = o.walk || 0;
    const swing = Math.sin(walk) * 7;
    shadow(ctx, o.x, o.y, h * 0.28, h * 0.085, 0.3);
    ctx.save();
    ctx.globalAlpha = o.alpha == null ? 1 : o.alpha;
    ctx.translate(o.x, o.y);
    if (o.spin) ctx.rotate(o.spin);
    ctx.scale((o.facing || 1) * s, s);

    limb(ctx, -3, -44, -3 + swing, -3, 8, '#f3c9a4');
    limb(ctx, 3, -44, 3 - swing, -3, 8, '#f3c9a4');
    fillRR(ctx, -8 + swing, -5, 11, 5, 2, '#ff7fa8');
    fillRR(ctx, -3 - swing, -5, 11, 5, 2, '#ff7fa8');

    // bikini
    fillRR(ctx, -10, -78, 20, 22, 8, '#f3c9a4');
    fillRR(ctx, -10, -76, 20, 8, 4, o.bikini || '#ff4d8d');
    fillRR(ctx, -10, -60, 20, 9, 4, o.bikini || '#ff4d8d');

    limb(ctx, -9, -74, -10 - swing * 0.8, -54, 6, '#f3c9a4');
    limb(ctx, 9, -74, 10 + swing * 0.8, -54, 6, '#f3c9a4');

    disc(ctx, 0, -88, 10, '#f6d0ab');
    ctx.fillStyle = o.hair || '#f0c86a';
    ctx.beginPath();
    ctx.arc(0, -90, 11, Math.PI, TAU);
    ctx.fill();
    fillRR(ctx, -13, -92, 7, 26, 4, o.hair || '#f0c86a');
    fillRR(ctx, 6, -92, 7, 26, 4, o.hair || '#f0c86a');
    ctx.strokeStyle = '#2a2f3a';
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(1, -90); ctx.lineTo(9, -90); ctx.stroke();
    ctx.restore();
  }

  function drawWorker(ctx, o) {
    drawPerson(ctx, Object.assign({
      look: { skin: '#e7b78c', hair: '#4a3a2a', shirt: '#3d6fb5', pants: '#2a3550', shoes: '#1b2130', helmet: '#ffd24d' }
    }, o));
  }

  function drawShopper(ctx, o) {
    const look = o.look || { skin: '#e9bd93', hair: '#3a2b20', shirt: '#c2557a', pants: '#3b4463', shoes: '#20263a' };
    drawPerson(ctx, Object.assign({ look }, o));
    // shopping bag in the leading hand
    ctx.save();
    ctx.globalAlpha = o.alpha == null ? 1 : o.alpha;
    ctx.translate(o.x, o.y);
    ctx.scale((o.facing || 1) * (o.h || 96) / 96, (o.h || 96) / 96);
    fillRR(ctx, 12, -54, 12, 16, 3, '#e8d9b0');
    ctx.strokeStyle = '#b9a678';
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(18, -54, 5, Math.PI, TAU); ctx.stroke();
    ctx.restore();
  }

  function drawColleague(ctx, o) {
    drawPerson(ctx, Object.assign({
      look: { skin: '#e6b98f', hair: '#2c2119', shirt: '#5b6480', pants: '#2b3149', shoes: '#181d2c', glasses: true }
    }, o));
    ctx.save();
    ctx.globalAlpha = o.alpha == null ? 1 : o.alpha;
    ctx.translate(o.x, o.y);
    ctx.scale((o.facing || 1) * (o.h || 96) / 96, (o.h || 96) / 96);
    ctx.strokeStyle = '#1f2436';
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(-4, -78); ctx.lineTo(0, -64); ctx.lineTo(4, -78); ctx.stroke();
    fillRR(ctx, -4, -64, 8, 6, 2, '#dfe7f5');
    ctx.restore();
  }

  function drawRobot(ctx, o) {
    const h = o.h || 92;
    const s = h / 92;
    shadow(ctx, o.x, o.y, h * 0.3, h * 0.09, 0.32);
    ctx.save();
    ctx.globalAlpha = o.alpha == null ? 1 : o.alpha;
    ctx.translate(o.x, o.y);
    if (o.spin) ctx.rotate(o.spin);
    ctx.scale((o.facing || 1) * s, s);
    const hover = Math.sin((o.walk || 0) * 0.6) * 2;
    ctx.translate(0, hover);

    fillRR(ctx, -16, -22, 32, 14, 5, '#39415c');           // treads
    disc(ctx, -9, -15, 4, '#20263a');
    disc(ctx, 9, -15, 4, '#20263a');
    fillRR(ctx, -14, -64, 28, 44, 7, '#8e9ab8');           // body
    fillRR(ctx, -10, -56, 20, 14, 4, '#202739');           // screen
    ctx.fillStyle = '#46e3b7';
    ctx.font = 'bold 9px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('01', 0, -46);
    limb(ctx, -14, -56, -22, -40, 6, '#78849f');
    limb(ctx, 14, -56, 22, -40, 6, '#78849f');
    fillRR(ctx, -12, -82, 24, 20, 6, '#9aa6c4');           // head
    fillRR(ctx, -8, -76, 16, 7, 3, '#ff5d73');             // visor
    limb(ctx, 0, -82, 0, -90, 2, '#78849f');
    disc(ctx, 0, -92, 3, '#ffb347');
    ctx.restore();
  }

  function drawFlyingSweet(ctx, o) {
    const h = o.h || 46;
    const s = h / 46;
    shadow(ctx, o.x, o.y + 6, h * 0.3, h * 0.08, 0.18);
    ctx.save();
    ctx.globalAlpha = o.alpha == null ? 1 : o.alpha;
    ctx.translate(o.x, o.y - h * 0.5);
    ctx.rotate(Math.sin((o.walk || 0) * 0.5) * 0.18);
    ctx.scale((o.facing || 1) * s, s);
    const flap = Math.sin((o.walk || 0) * 3) * 0.5;
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.save();
    ctx.rotate(-flap);
    ctx.beginPath(); ctx.moveTo(-4, -6); ctx.lineTo(-26, -16); ctx.lineTo(-6, 4); ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.rotate(flap);
    ctx.beginPath(); ctx.moveTo(4, -6); ctx.lineTo(26, -16); ctx.lineTo(6, 4); ctx.closePath(); ctx.fill();
    ctx.restore();

    if (o.kind === 'toblerone') {
      ctx.fillStyle = '#c39a5e';
      ctx.beginPath(); ctx.moveTo(0, -20); ctx.lineTo(16, 14); ctx.lineTo(-16, 14); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#8d6a37';
      ctx.lineWidth = 1.4;
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath(); ctx.moveTo(i * 5, 14); ctx.lineTo(i * 2.2, -12); ctx.stroke();
      }
      fillRR(ctx, -14, 6, 28, 8, 2, '#f2d6a0');
    } else {
      fillRR(ctx, -8, -18, 16, 32, 5, '#6b4a22');          // whiskey bottle
      fillRR(ctx, -4, -26, 8, 10, 3, '#5a3c19');
      fillRR(ctx, -7, -4, 14, 12, 2, '#e9d8a8');
      ctx.fillStyle = '#3a2712';
      ctx.font = 'bold 7px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('WIEN', 0, 4);
    }
    disc(ctx, -3, -8, 1.6, '#22252d');
    disc(ctx, 3, -8, 1.6, '#22252d');
    ctx.restore();
  }

  function drawEnemy(ctx, enemy) {
    const o = {
      x: enemy.x, y: enemy.y, h: enemy.h, facing: enemy.facing,
      walk: enemy.walkPhase, alpha: enemy.alpha, spin: enemy.spin
    };
    switch (enemy.type) {
      case 'shopper': drawShopper(ctx, o); break;
      case 'ant': drawAnt(ctx, o); break;
      case 'woman': drawWoman(ctx, Object.assign({ bikini: enemy.color, hair: enemy.hair }, o)); break;
      case 'worker': drawWorker(ctx, o); break;
      case 'colleague': drawColleague(ctx, o); break;
      case 'robot': drawRobot(ctx, o); break;
      case 'toblerone': drawFlyingSweet(ctx, Object.assign({ kind: 'toblerone' }, o)); break;
      case 'whiskey': drawFlyingSweet(ctx, Object.assign({ kind: 'whiskey' }, o)); break;
      default: drawPerson(ctx, Object.assign({ look: LOOKS.adriano }, o));
    }
  }

  /* ---------- projectiles ---------- */

  function drawProjectile(ctx, p) {
    ctx.save();
    ctx.globalAlpha = p.alpha == null ? 1 : p.alpha;
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle || 0);
    switch (p.kind) {
      case 'snail': {
        limb(ctx, -6, 3, 6, 3, 4, '#d9c39a');
        ctx.strokeStyle = '#a9743f';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        for (let a = 0; a < TAU * 1.8; a += 0.2) {
          const r = 1.4 + a * 1.5;
          const px = Math.cos(a) * r;
          const py = Math.sin(a) * r;
          if (a === 0) ctx.moveTo(px, py - 1); else ctx.lineTo(px, py - 1);
        }
        ctx.stroke();
        break;
      }
      case 'spray': {
        ctx.fillStyle = 'rgba(140,235,180,0.85)';
        for (let i = 0; i < 5; i++) {
          disc(ctx, -i * 4 + 2, Math.sin(i * 1.7 + (p.t || 0) * 8) * 3, 4 - i * 0.5, 'rgba(150,240,190,0.8)');
        }
        break;
      }
      case 'clothing': {
        fillRR(ctx, -8, -6, 16, 12, 3, '#7fd0ff');
        ctx.fillStyle = '#7fd0ff';
        ctx.beginPath();
        ctx.moveTo(-8, -6); ctx.lineTo(-13, -1); ctx.lineTo(-8, 1); ctx.closePath(); ctx.fill();
        ctx.beginPath();
        ctx.moveTo(8, -6); ctx.lineTo(13, -1); ctx.lineTo(8, 1); ctx.closePath(); ctx.fill();
        break;
      }
      case 'wrench': {
        ctx.strokeStyle = '#cfd6e4';
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(-8, 0); ctx.lineTo(6, 0); ctx.stroke();
        ctx.beginPath(); ctx.arc(9, 0, 5, -1.1, 1.1); ctx.stroke();
        break;
      }
      case 'banknote': {
        fillRR(ctx, -10, -6, 20, 12, 2, '#8fd39a');
        ctx.strokeStyle = '#4f8f5f';
        ctx.lineWidth = 1.2;
        rr(ctx, -10, -6, 20, 12, 2); ctx.stroke();
        ctx.fillStyle = '#2f6b40';
        ctx.font = 'bold 8px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('Ft', 0, 3);
        break;
      }
      case 'binary': {
        ctx.fillStyle = '#46e3b7';
        ctx.font = 'bold 11px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(p.glyph || '01', 0, 4);
        break;
      }
      case 'pricetag': {
        fillRR(ctx, -7, -5, 14, 10, 2, '#fff3c4');
        ctx.fillStyle = '#8a6a1a';
        ctx.font = 'bold 7px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('%', 0, 3);
        break;
      }
      case 'acid': disc(ctx, 0, 0, 4, '#c8f06a'); break;
      case 'heart': {
        ctx.fillStyle = '#ff6f9c';
        ctx.beginPath();
        ctx.moveTo(0, 4);
        ctx.bezierCurveTo(-8, -3, -4, -9, 0, -4);
        ctx.bezierCurveTo(4, -9, 8, -3, 0, 4);
        ctx.fill();
        break;
      }
      case 'bolt': {
        fillRR(ctx, -5, -3, 10, 6, 2, '#b9c2d4');
        break;
      }
      case 'chocolate': disc(ctx, 0, 0, 5, '#7a4f22'); break;
      case 'sticky': fillRR(ctx, -6, -6, 12, 12, 1, '#ffe98a'); break;
      case 'laser': {
        ctx.fillStyle = '#ff5d73';
        fillRR(ctx, -9, -2, 18, 4, 2, '#ff5d73');
        ctx.globalAlpha *= 0.5;
        fillRR(ctx, -14, -1, 28, 2, 1, '#ffd0d8');
        break;
      }
      default: disc(ctx, 0, 0, 5, '#ffffff');
    }
    ctx.restore();
  }

  /* ---------- targets ---------- */

  /* Animated objective marker: pulses in scale and fades slightly in/out. */
  function drawTarget(ctx, target, time) {
    const pulse = 1 + Math.sin(time * 2.4) * 0.07;
    const fade = 0.82 + Math.sin(time * 2.4) * 0.12;
    const cx = target.x + target.w / 2;
    const by = target.y + target.h;

    ctx.save();
    ctx.globalAlpha = fade;
    // emphasising glow pool on the ground
    const grad = ctx.createRadialGradient(cx, by, 6, cx, by, target.w * 1.15);
    grad.addColorStop(0, 'rgba(255,214,120,0.55)');
    grad.addColorStop(1, 'rgba(255,214,120,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(cx, by, target.w * 1.15, target.h * 0.42, 0, 0, TAU);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = fade;
    ctx.translate(cx, by);
    ctx.scale(pulse, pulse);
    ctx.translate(-cx, -by);
    switch (target.kind) {
      case 'csiga': drawBigSnail(ctx, cx, by, target.h); break;
      case 'house': drawWoodenHouse(ctx, cx, by, target.w * 1.25, target.h * 1.5); break;
      case 'flat': drawFlatDoor(ctx, cx, by, target.h * 1.5); break;
      case 'office': drawOffice(ctx, cx, by, target.w * 1.3, target.h * 1.4); break;
      case 'garage': drawGarage(ctx, cx, by, target.w * 1.4, target.h * 1.5); break;
      case 'mainframe': drawMainframe(ctx, cx, by, target.w * 0.9, target.h * 1.5, time); break;
      default: disc(ctx, cx, by - target.h / 2, target.h / 2, '#ffd678');
    }
    ctx.restore();
  }

  function drawBigSnail(ctx, cx, by, size) {
    const s = size / 60;
    ctx.save();
    ctx.translate(cx, by);
    ctx.scale(s, s);
    ctx.fillStyle = '#e0c48f';
    ctx.beginPath();
    ctx.ellipse(0, -10, 42, 14, 0, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(28, -14); ctx.quadraticCurveTo(48, -26, 44, -44);
    ctx.lineTo(36, -44); ctx.quadraticCurveTo(38, -28, 24, -20); ctx.closePath();
    ctx.fill();
    limb(ctx, 38, -44, 34, -58, 3, '#e0c48f');
    limb(ctx, 44, -44, 48, -58, 3, '#e0c48f');
    disc(ctx, 34, -59, 3, '#2b2b2b');
    disc(ctx, 48, -59, 3, '#2b2b2b');
    ctx.strokeStyle = '#b5762f';
    ctx.lineWidth = 5;
    ctx.beginPath();
    for (let a = 0; a < TAU * 2.2; a += 0.15) {
      const r = 4 + a * 5.4;
      const px = -8 + Math.cos(a) * r;
      const py = -26 + Math.sin(a) * r;
      if (a === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.restore();
  }

  function drawWoodenHouse(ctx, cx, by, w, h) {
    ctx.save();
    ctx.translate(cx - w / 2, by - h);
    ctx.fillStyle = '#8a5a33';
    ctx.fillRect(0, h * 0.34, w, h * 0.66);
    ctx.strokeStyle = 'rgba(60,36,18,0.6)';
    ctx.lineWidth = 2;
    for (let y = h * 0.4; y < h; y += 12) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }
    ctx.fillStyle = '#6d3f22';
    ctx.beginPath();
    ctx.moveTo(-w * 0.08, h * 0.36); ctx.lineTo(w / 2, -h * 0.04); ctx.lineTo(w * 1.08, h * 0.36);
    ctx.closePath(); ctx.fill();
    fillRR(ctx, w * 0.38, h * 0.62, w * 0.24, h * 0.38, 4, '#4a2c16');
    fillRR(ctx, w * 0.08, h * 0.46, w * 0.2, h * 0.2, 3, '#ffd98a');
    fillRR(ctx, w * 0.72, h * 0.46, w * 0.2, h * 0.2, 3, '#ffd98a');
    ctx.restore();
  }

  function drawFlatDoor(ctx, cx, by, h) {
    ctx.save();
    ctx.translate(cx - h * 0.4, by - h * 1.5);
    fillRR(ctx, -h * 0.12, -h * 0.1, h * 0.92, h * 1.6, 6, '#c9d3e6');
    fillRR(ctx, 0, 0, h * 0.68, h * 1.5, 5, '#7a4b2a');
    disc(ctx, h * 0.58, h * 0.8, 4, '#ffd678');
    fillRR(ctx, h * 0.12, h * 0.16, h * 0.44, h * 0.3, 3, '#e8eef7');
    ctx.fillStyle = '#2b3550';
    ctx.font = 'bold ' + Math.round(h * 0.16) + 'px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('ATTIS', h * 0.34, h * 0.37);
    ctx.restore();
  }

  function drawOffice(ctx, cx, by, w, h) {
    ctx.save();
    ctx.translate(cx - w / 2, by - h);
    fillRR(ctx, 0, 0, w, h, 8, '#2b3550');
    fillRR(ctx, w * 0.06, h * 0.12, w * 0.88, h * 0.62, 4, 'rgba(150,210,255,0.35)');
    fillRR(ctx, w * 0.36, h * 0.76, w * 0.28, h * 0.24, 3, '#8a94ad');
    ctx.fillStyle = '#ffd678';
    ctx.font = 'bold ' + Math.round(h * 0.13) + 'px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('OFFICE', w / 2, h * 0.06 + h * 0.1);
    fillRR(ctx, w * 0.12, h * 0.5, w * 0.3, h * 0.16, 3, '#4a5675');
    ctx.restore();
  }

  function drawGarage(ctx, cx, by, w, h) {
    ctx.save();
    ctx.translate(cx - w / 2, by - h);
    fillRR(ctx, 0, 0, w, h * 0.92, 8, '#39415c');
    fillRR(ctx, w * 0.08, h * 0.2, w * 0.84, h * 0.72, 5, '#1b2130');
    ctx.fillStyle = '#ffd678';
    ctx.font = 'bold ' + Math.round(h * 0.12) + 'px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('GARAGE', w / 2, h * 0.14);
    // luxury car inside
    ctx.save();
    ctx.translate(w / 2, h * 0.78);
    ctx.scale(w / 220, w / 220);
    fillRR(ctx, -70, -26, 140, 22, 10, '#d0342c');
    ctx.fillStyle = '#b02a24';
    ctx.beginPath();
    ctx.moveTo(-34, -26); ctx.quadraticCurveTo(-10, -48, 22, -46); ctx.quadraticCurveTo(44, -44, 52, -26);
    ctx.closePath(); ctx.fill();
    fillRR(ctx, -22, -42, 40, 14, 4, 'rgba(190,230,255,0.75)');
    disc(ctx, -42, -4, 11, '#15182a');
    disc(ctx, 42, -4, 11, '#15182a');
    disc(ctx, -42, -4, 5, '#c8d0e0');
    disc(ctx, 42, -4, 5, '#c8d0e0');
    ctx.restore();
    ctx.restore();
  }

  function drawMainframe(ctx, cx, by, w, h, time) {
    ctx.save();
    ctx.translate(cx - w / 2, by - h);
    fillRR(ctx, 0, 0, w, h, 6, '#1d2436');
    ctx.strokeStyle = '#46e3b7';
    ctx.lineWidth = 2;
    rr(ctx, 0, 0, w, h, 6); ctx.stroke();
    for (let row = 0; row < 9; row++) {
      const y = 8 + row * (h - 16) / 9;
      fillRR(ctx, 6, y, w - 12, (h - 16) / 9 - 4, 2, '#2b3550');
      for (let i = 0; i < 4; i++) {
        const on = (Math.sin(time * 6 + row * 1.7 + i) > 0);
        disc(ctx, 14 + i * 9, y + (h - 16) / 18 - 2, 2.2, on ? '#46e3b7' : '#3a4763');
      }
    }
    ctx.restore();
  }

  /* ---------- props (decorative, never block movement) ---------- */

  function drawDecoration(ctx, d, time) {
    const x = d.x;
    const y = d.y;
    const s = d.scale || 1;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    if (d.alpha) ctx.globalAlpha = d.alpha;

    switch (d.type) {
      case 'tree': {
        shadow(ctx, 0, 0, 26, 8, 0.28);
        fillRR(ctx, -7, -70, 14, 70, 4, '#6b4a2c');
        disc(ctx, 0, -86, 34, '#2f7d45');
        disc(ctx, -22, -70, 24, '#2a6d3c');
        disc(ctx, 22, -70, 24, '#358a4d');
        break;
      }
      case 'pine': {
        shadow(ctx, 0, 0, 20, 7, 0.26);
        fillRR(ctx, -5, -34, 10, 34, 3, '#5a3f26');
        ctx.fillStyle = '#1f5c3a';
        for (let i = 0; i < 3; i++) {
          const w = 46 - i * 12;
          const yy = -34 - i * 26;
          ctx.beginPath();
          ctx.moveTo(0, yy - 40); ctx.lineTo(w / 2, yy); ctx.lineTo(-w / 2, yy);
          ctx.closePath(); ctx.fill();
        }
        break;
      }
      case 'bush': {
        disc(ctx, -12, -12, 16, '#2f7d45');
        disc(ctx, 10, -14, 18, '#358a4d');
        disc(ctx, 0, -24, 14, '#2a6d3c');
        break;
      }
      case 'lamp': {
        fillRR(ctx, -3, -120, 6, 120, 3, '#4a5570');
        fillRR(ctx, -3, -124, 34, 6, 3, '#4a5570');
        disc(ctx, 28, -116, 8, '#ffe9a8');
        ctx.save();
        ctx.globalAlpha = 0.22;
        const g = ctx.createRadialGradient(28, -116, 4, 28, -116, 70);
        g.addColorStop(0, '#ffe9a8'); g.addColorStop(1, 'rgba(255,233,168,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(28, -116, 70, 0, TAU); ctx.fill();
        ctx.restore();
        break;
      }
      case 'bench': {
        fillRR(ctx, -34, -26, 68, 8, 3, '#8a5a33');
        fillRR(ctx, -34, -46, 68, 8, 3, '#8a5a33');
        fillRR(ctx, -30, -18, 6, 18, 2, '#4a5570');
        fillRR(ctx, 24, -18, 6, 18, 2, '#4a5570');
        break;
      }
      case 'car': {
        shadow(ctx, 0, 0, 60, 12, 0.3);
        fillRR(ctx, -60, -34, 120, 26, 10, d.color || '#3f6fb5');
        ctx.fillStyle = d.color || '#3f6fb5';
        ctx.beginPath();
        ctx.moveTo(-28, -34); ctx.quadraticCurveTo(-6, -58, 20, -56); ctx.quadraticCurveTo(40, -54, 46, -34);
        ctx.closePath(); ctx.fill();
        fillRR(ctx, -18, -52, 36, 16, 4, 'rgba(190,230,255,0.7)');
        disc(ctx, -34, -8, 12, '#15182a');
        disc(ctx, 34, -8, 12, '#15182a');
        break;
      }
      case 'crate': {
        fillRR(ctx, -22, -40, 44, 40, 3, '#a5793f');
        ctx.strokeStyle = '#7a5527'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(-22, -40); ctx.lineTo(22, 0); ctx.moveTo(22, -40); ctx.lineTo(-22, 0); ctx.stroke();
        break;
      }
      case 'barrel': {
        fillRR(ctx, -16, -46, 32, 46, 8, '#3f6f8f');
        ctx.strokeStyle = '#2c5266'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(-16, -32); ctx.lineTo(16, -32); ctx.moveTo(-16, -14); ctx.lineTo(16, -14); ctx.stroke();
        break;
      }
      case 'rack': {
        fillRR(ctx, -46, -150, 92, 150, 5, '#232b40');
        ctx.strokeStyle = '#39435f'; ctx.lineWidth = 2;
        for (let i = 1; i < 6; i++) {
          ctx.beginPath(); ctx.moveTo(-46, -i * 25); ctx.lineTo(46, -i * 25); ctx.stroke();
        }
        for (let i = 0; i < 6; i++) {
          const on = Math.sin(time * 5 + i * 2.1) > -0.2;
          disc(ctx, -30 + (i % 3) * 12, -12 - i * 24, 2.4, on ? '#46e3b7' : '#3a4763');
          disc(ctx, 24, -12 - i * 24, 2.4, Math.sin(time * 7 + i) > 0 ? '#ffb347' : '#3a4763');
        }
        break;
      }
      case 'flower': {
        limb(ctx, 0, 0, 0, -14, 2, '#2f7d45');
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * TAU;
          disc(ctx, Math.cos(a) * 5, -14 + Math.sin(a) * 5, 3.4, d.color || '#ff8fb0');
        }
        disc(ctx, 0, -14, 3, '#ffe066');
        break;
      }
      case 'mushroom': {
        fillRR(ctx, -4, -12, 8, 12, 3, '#f2e6cf');
        ctx.fillStyle = '#d34b3a';
        ctx.beginPath(); ctx.ellipse(0, -12, 13, 9, 0, Math.PI, TAU); ctx.fill();
        disc(ctx, -5, -14, 2, '#fff'); disc(ctx, 4, -16, 2, '#fff');
        break;
      }
      case 'rock': {
        ctx.fillStyle = '#6d7789';
        ctx.beginPath();
        ctx.moveTo(-20, 0); ctx.lineTo(-12, -16); ctx.lineTo(6, -20); ctx.lineTo(20, 0);
        ctx.closePath(); ctx.fill();
        break;
      }
      case 'sign': {
        fillRR(ctx, -3, -90, 6, 90, 3, '#4a5570');
        fillRR(ctx, -46, -124, 92, 36, 6, d.color || '#2f5fa8');
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 15px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(d.label || 'SZEGED', 0, -100);
        break;
      }
      case 'fence': {
        ctx.strokeStyle = '#8a6a45'; ctx.lineWidth = 4;
        for (let i = 0; i < 4; i++) limb(ctx, -30 + i * 20, 0, -30 + i * 20, -34, 4, '#8a6a45');
        limb(ctx, -34, -26, 34, -26, 4, '#a07d52');
        limb(ctx, -34, -14, 34, -14, 4, '#a07d52');
        break;
      }
      case 'cow': {
        shadow(ctx, 0, 0, 34, 9, 0.26);
        fillRR(ctx, -34, -40, 68, 30, 12, '#f6f2ea');
        disc(ctx, -14, -30, 9, '#2b2b2b');
        disc(ctx, 12, -22, 7, '#2b2b2b');
        fillRR(ctx, 26, -52, 22, 20, 8, '#f6f2ea');
        disc(ctx, 40, -46, 2.4, '#2b2b2b');
        limb(ctx, -26, -10, -26, 0, 6, '#e6ded2');
        limb(ctx, 22, -10, 22, 0, 6, '#e6ded2');
        break;
      }
      case 'chalet': {
        fillRR(ctx, -60, -70, 120, 70, 4, '#8a5a33');
        ctx.fillStyle = '#5d3a20';
        ctx.beginPath(); ctx.moveTo(-72, -68); ctx.lineTo(0, -116); ctx.lineTo(72, -68); ctx.closePath(); ctx.fill();
        fillRR(ctx, -40, -50, 30, 26, 3, '#ffd98a');
        fillRR(ctx, 12, -40, 26, 40, 3, '#4a2c16');
        break;
      }
      case 'cable': {
        ctx.strokeStyle = '#2f3a52'; ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(-70, -4);
        ctx.quadraticCurveTo(0, 16, 70, -4);
        ctx.stroke();
        break;
      }
      case 'screen': {
        fillRR(ctx, -40, -60, 80, 52, 4, '#101725');
        ctx.fillStyle = '#46e3b7';
        ctx.font = '10px monospace';
        ctx.textAlign = 'left';
        for (let i = 0; i < 4; i++) {
          ctx.fillText('01001' + ((i + Math.floor(time)) % 2), -34, -48 + i * 11);
        }
        fillRR(ctx, -6, -8, 12, 8, 2, '#39435f');
        fillRR(ctx, -22, 0, 44, 4, 2, '#39435f');
        break;
      }
      default: {
        fillRR(ctx, -14, -28, 28, 28, 4, '#4a5570');
      }
    }
    ctx.restore();
  }

  /* Györgyi's rescue car — used in the Attis level. */
  function drawRescueCar(ctx, x, y, t) {
    shadow(ctx, x, y, 78, 14, 0.32);
    ctx.save();
    ctx.translate(x, y);
    fillRR(ctx, -78, -46, 156, 34, 12, '#e0b23a');
    ctx.fillStyle = '#c99a2c';
    ctx.beginPath();
    ctx.moveTo(-40, -46); ctx.quadraticCurveTo(-14, -76, 22, -74); ctx.quadraticCurveTo(52, -72, 60, -46);
    ctx.closePath(); ctx.fill();
    fillRR(ctx, -26, -68, 52, 20, 5, 'rgba(190,230,255,0.75)');
    disc(ctx, -10, -60, 9, LOOKS.attis.skin);            // Györgyi at the wheel
    ctx.fillStyle = '#2b1d14';
    ctx.beginPath(); ctx.arc(-10, -63, 9.5, Math.PI, TAU); ctx.fill();
    disc(ctx, -46, -12, 15, '#15182a');
    disc(ctx, 46, -12, 15, '#15182a');
    disc(ctx, -46, -12, 6, '#c8d0e0');
    disc(ctx, 46, -12, 6, '#c8d0e0');
    ctx.fillStyle = 'rgba(255,240,180,' + (0.5 + Math.sin(t * 12) * 0.3) + ')';
    fillRR(ctx, 66, -40, 10, 10, 3, ctx.fillStyle);
    ctx.restore();
  }

  global.CSIGA.Sprites = {
    LOOKS, CHARACTER_META,
    rr, fillRR, disc, shadow, limb,
    drawPerson, drawCharacter, drawWoman, drawEnemy, drawProjectile,
    drawTarget, drawDecoration, drawRescueCar,
    drawBigSnail, drawWoodenHouse, drawGarage, drawMainframe
  };
})(window);
