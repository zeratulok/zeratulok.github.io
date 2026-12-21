/* endgame.js — the two closing scenes: the Trabant pub from outside, then the
   six characters inside, drinking Jägermeister. */
(function (global) {
  'use strict';

  const U = global.CSIGA.U;
  const S = global.CSIGA.Sprites;

  const ORDER = ['adriano', 'pali', 'attis', 'gyurka', 'miki', 'sanyi'];
  const WALK_SPEED = 155;

  const EndGame = {
    scene: 1,
    t: 0,
    fade: 0,
    walkers: [],
    active: false,

    start() {
      this.scene = 1;
      this.t = 0;
      this.fade = 0;
      this.active = true;
      this.walkers = ORDER.map(function (key, i) {
        return { key, x: -70 - i * 80, y: 0, alpha: 1, entered: false, walk: 0 };
      });
      const card = document.getElementById('endgame-ui');
      if (card) card.classList.add('hidden');
    },

    stop() {
      this.active = false;
      const card = document.getElementById('endgame-ui');
      if (card) card.classList.add('hidden');
    },

    update(dt) {
      this.t += dt;

      if (this.scene === 1) {
        let allIn = true;
        for (let i = 0; i < this.walkers.length; i++) {
          const w = this.walkers[i];
          if (w.entered) continue;
          allIn = false;
          w.x += WALK_SPEED * dt;
          w.walk += dt * 9;
        }
        // characters that reached the door fade away inside
        for (let i = 0; i < this.walkers.length; i++) {
          const w = this.walkers[i];
          if (!w.entered && w.x >= this.doorX) { w.entered = true; }
          if (w.entered && w.alpha > 0) w.alpha = Math.max(0, w.alpha - dt * 1.6);
        }
        if ((allIn && this.t > 6) || this.t > 12) {
          this.scene = 2;
          this.t = 0;
          const card = document.getElementById('endgame-ui');
          if (card) card.classList.remove('hidden');
        }
      }
    },

    get doorX() { return Math.max(360, global.CSIGA.Game.view.w * 0.66); },

    render(ctx, view, time) {
      if (this.scene === 1) this.renderExterior(ctx, view, time);
      else this.renderInterior(ctx, view, time);
    },

    /* ---------- scene 1: pub exterior ---------- */
    renderExterior(ctx, view, time) {
      const groundY = view.h * 0.8;

      const sky = ctx.createLinearGradient(0, 0, 0, view.h);
      sky.addColorStop(0, '#0a1024');
      sky.addColorStop(0.6, '#16203a');
      sky.addColorStop(1, '#202b45');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, view.w, view.h);

      // stars
      const rnd = U.seeded(99);
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      for (let i = 0; i < 70; i++) {
        const x = rnd() * view.w;
        const y = rnd() * view.h * 0.5;
        const tw = 0.5 + 0.5 * Math.sin(time * 2 + i);
        ctx.globalAlpha = 0.3 + tw * 0.5;
        ctx.fillRect(x, y, 2, 2);
      }
      ctx.globalAlpha = 1;

      // distant skyline
      ctx.fillStyle = '#131c30';
      for (let x = 0; x < view.w; x += 120) {
        const h = 90 + ((x * 37) % 120);
        ctx.fillRect(x, groundY - 240 - h, 100, h + 240);
      }

      // the pub
      const pubX = this.doorX - 190;
      const pubW = 420;
      const pubTop = groundY - 300;
      ctx.fillStyle = '#5a3a2a';
      ctx.fillRect(pubX, pubTop, pubW, groundY - pubTop);
      ctx.strokeStyle = 'rgba(0,0,0,0.25)';
      ctx.lineWidth = 2;
      for (let y = pubTop + 14; y < groundY; y += 16) {
        ctx.beginPath(); ctx.moveTo(pubX, y); ctx.lineTo(pubX + pubW, y); ctx.stroke();
      }
      // roof
      ctx.fillStyle = '#3a2418';
      ctx.fillRect(pubX - 18, pubTop - 22, pubW + 36, 24);

      // warm windows
      for (let i = 0; i < 3; i++) {
        const wx = pubX + 30 + i * 130;
        ctx.fillStyle = 'rgba(255,196,92,' + (0.75 + 0.12 * Math.sin(time * 3 + i)) + ')';
        ctx.fillRect(wx, pubTop + 70, 92, 92);
        ctx.strokeStyle = '#2b1a10';
        ctx.lineWidth = 4;
        ctx.strokeRect(wx, pubTop + 70, 92, 92);
        ctx.beginPath();
        ctx.moveTo(wx + 46, pubTop + 70); ctx.lineTo(wx + 46, pubTop + 162);
        ctx.moveTo(wx, pubTop + 116); ctx.lineTo(wx + 92, pubTop + 116);
        ctx.stroke();
      }

      // door
      ctx.fillStyle = '#2b1a10';
      ctx.fillRect(this.doorX - 42, groundY - 132, 84, 132);
      ctx.fillStyle = 'rgba(255,206,120,0.9)';
      ctx.fillRect(this.doorX - 34, groundY - 124, 68, 124);
      ctx.fillStyle = '#7a4b2a';
      ctx.fillRect(this.doorX - 30, groundY - 120, 60, 118);

      // neon sign
      const signY = pubTop - 58;
      ctx.save();
      ctx.globalAlpha = 0.85 + 0.15 * Math.sin(time * 5);
      ctx.shadowColor = '#46e3b7';
      ctx.shadowBlur = 26;
      ctx.fillStyle = '#8ff3d8';
      ctx.font = 'bold 44px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('TRABANT', pubX + pubW / 2, signY);
      ctx.restore();

      // hanging Trabant silhouette
      ctx.save();
      ctx.translate(pubX + pubW - 60, pubTop + 30);
      ctx.scale(0.5, 0.5);
      ctx.fillStyle = '#c9d3e6';
      S.rr(ctx, -50, -18, 100, 26, 12); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-24, -18); ctx.quadraticCurveTo(0, -42, 26, -40); ctx.quadraticCurveTo(44, -38, 50, -18);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#15182a';
      ctx.beginPath(); ctx.arc(-30, 8, 10, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(30, 8, 10, 0, Math.PI * 2); ctx.fill();
      ctx.restore();

      // street
      ctx.fillStyle = '#2a3145';
      ctx.fillRect(0, groundY, view.w, view.h - groundY);
      ctx.fillStyle = '#39425c';
      ctx.fillRect(0, groundY, view.w, 16);

      // lamp posts
      for (let x = 80; x < view.w; x += 320) {
        ctx.fillStyle = '#4a5570';
        ctx.fillRect(x - 3, groundY - 150, 6, 150);
        ctx.fillRect(x - 3, groundY - 154, 30, 6);
        ctx.fillStyle = 'rgba(255,233,168,0.9)';
        ctx.beginPath(); ctx.arc(x + 24, groundY - 146, 7, 0, Math.PI * 2); ctx.fill();
        const g = ctx.createRadialGradient(x + 24, groundY - 146, 6, x + 24, groundY - 146, 120);
        g.addColorStop(0, 'rgba(255,233,168,0.22)');
        g.addColorStop(1, 'rgba(255,233,168,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(x + 24, groundY - 146, 120, 0, Math.PI * 2); ctx.fill();
      }

      // arrivals
      for (let i = 0; i < this.walkers.length; i++) {
        const w = this.walkers[i];
        if (w.alpha <= 0) continue;
        w.y = groundY + 6;
        S.drawCharacter(ctx, w.key, {
          x: w.x, y: w.y, facing: 1, walk: w.walk, alpha: w.alpha, h: 92
        });
      }

      // caption
      ctx.fillStyle = 'rgba(233,240,255,0.85)';
      ctx.font = '600 18px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('All six missions are done. Everyone is heading to the Trabant…', view.w / 2, 46);
    },

    /* ---------- scene 2: inside the pub ---------- */
    renderInterior(ctx, view, time) {
      const groundY = view.h * 0.86;

      // back wall
      const wall = ctx.createLinearGradient(0, 0, 0, view.h);
      wall.addColorStop(0, '#2a1c14');
      wall.addColorStop(1, '#3b2a1c');
      ctx.fillStyle = wall;
      ctx.fillRect(0, 0, view.w, view.h);

      // wood panelling
      ctx.strokeStyle = 'rgba(0,0,0,0.22)';
      ctx.lineWidth = 2;
      for (let y = 40; y < groundY; y += 34) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(view.w, y); ctx.stroke();
      }

      // bar shelf with bottles
      const shelfY = view.h * 0.3;
      ctx.fillStyle = '#4a3222';
      ctx.fillRect(view.w * 0.06, shelfY, view.w * 0.88, 12);
      for (let i = 0; i < 14; i++) {
        const bx = view.w * 0.08 + i * (view.w * 0.84 / 14);
        drawJaegerBottle(ctx, bx, shelfY, 0.55, time + i);
      }

      // hanging lamps
      for (let i = 0; i < 3; i++) {
        const lx = view.w * (0.22 + i * 0.28);
        ctx.strokeStyle = '#2b1a10';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(lx, 0); ctx.lineTo(lx, view.h * 0.16); ctx.stroke();
        const glow = 0.55 + 0.2 * Math.sin(time * 2 + i);
        const g = ctx.createRadialGradient(lx, view.h * 0.18, 8, lx, view.h * 0.18, 190);
        g.addColorStop(0, 'rgba(255,206,120,' + glow + ')');
        g.addColorStop(1, 'rgba(255,206,120,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(lx, view.h * 0.18, 190, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#c9863a';
        ctx.beginPath();
        ctx.moveTo(lx - 26, view.h * 0.18); ctx.lineTo(lx + 26, view.h * 0.18); ctx.lineTo(lx + 12, view.h * 0.13); ctx.lineTo(lx - 12, view.h * 0.13);
        ctx.closePath(); ctx.fill();
      }

      // floor
      ctx.fillStyle = '#2b1d14';
      ctx.fillRect(0, groundY, view.w, view.h - groundY);

      // women chatting and drinking in the background
      const women = [
        { x: view.w * 0.12, y: groundY - 6, hair: '#f0c86a', bikini: '#7a4bd6' },
        { x: view.w * 0.2, y: groundY - 2, hair: '#3a2418', bikini: '#2f9ad6' },
        { x: view.w * 0.82, y: groundY - 4, hair: '#c96a2c', bikini: '#d64b7a' },
        { x: view.w * 0.9, y: groundY, hair: '#e8e2d2', bikini: '#4bd6a0' }
      ];
      for (let i = 0; i < women.length; i++) {
        const w = women[i];
        const sway = Math.sin(time * 1.6 + i) * 3;
        ctx.save();
        ctx.translate(w.x + sway, w.y);
        ctx.globalAlpha = 0.92;
        S.drawWoman(ctx, { x: 0, y: 0, h: 88, facing: i < 2 ? 1 : -1, walk: 0, hair: w.hair, bikini: w.bikini, alpha: 0.92 });
        // drink in hand
        ctx.fillStyle = 'rgba(180,240,190,0.85)';
        S.fillRR(ctx, 14, -62, 8, 16, 3, 'rgba(150,230,170,0.9)');
        ctx.restore();
        if (Math.sin(time * 0.8 + i * 2) > 0.55) {
          ctx.save();
          ctx.globalAlpha = 0.9;
          S.fillRR(ctx, w.x - 26, w.y - 118, 62, 26, 10, 'rgba(255,255,255,0.9)');
          ctx.fillStyle = '#2b2119';
          ctx.font = '13px "Segoe UI", sans-serif';
          ctx.textAlign = 'left';
          ctx.fillText(['Ha ha!', 'Egészségedre!', 'Nyaa!'][i % 3], w.x - 18, w.y - 100);
          ctx.restore();
        }
      }

      // table + seated characters
      const cx = view.w / 2;
      const cy = view.h * 0.66;
      const rx = Math.min(260, view.w * 0.3);
      const ry = 62;

      const seats = ORDER.map(function (key, i) {
        const a = (i / ORDER.length) * Math.PI * 2 - Math.PI / 2;
        return { key, x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry };
      });

      // behind the table first
      seats.filter(function (s) { return s.y < cy; }).forEach(function (s) {
        drawSeated(ctx, s.key, s.x, s.y + 34, time);
      });

      // the table
      ctx.fillStyle = '#6b4526';
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx * 0.82, ry * 0.62, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#4a2f19';
      ctx.lineWidth = 5;
      ctx.stroke();

      // Jägermeister bottles and glasses on the table
      drawJaegerBottle(ctx, cx - 40, cy - 6, 0.9, time);
      drawJaegerBottle(ctx, cx + 30, cy - 2, 0.85, time + 1.3);
      drawShotGlass(ctx, cx - 90, cy + 4, time);
      drawShotGlass(ctx, cx + 84, cy + 6, time + 0.7);

      // in front of the table
      seats.filter(function (s) { return s.y >= cy; }).forEach(function (s) {
        drawSeated(ctx, s.key, s.x, s.y + 34, time);
      });

      // ambient: floating notes and foam
      ctx.fillStyle = 'rgba(255,230,160,0.75)';
      ctx.font = '18px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      for (let i = 0; i < 5; i++) {
        const nx = cx + Math.sin(time * 0.7 + i * 1.9) * (rx + 60);
        const ny = cy - 90 - ((time * 26 + i * 40) % 140);
        ctx.globalAlpha = U.clamp(1 - ((time * 26 + i * 40) % 140) / 140, 0, 1) * 0.8;
        ctx.fillText(i % 2 ? '♪' : '♫', nx, ny);
      }
      ctx.globalAlpha = 1;

      ctx.fillStyle = 'rgba(233,240,255,0.8)';
      ctx.font = '600 16px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Inside the Trabant — Jägermeister for everyone.', view.w / 2, 34);
    }
  };

  function drawSeated(ctx, key, x, y, time) {
    // upper body only; the table hides the legs
    ctx.save();
    const bob = Math.sin(time * 1.4 + x * 0.02) * 2;
    ctx.translate(0, bob);
    // keep each friend recognisable at the table
    S.drawCharacter(ctx, key, { x, y: y + 40, h: 92, facing: 1, walk: 0, alpha: 1 });
    ctx.restore();
  }

  function drawJaegerBottle(ctx, x, y, scale, time) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.fillStyle = '#1f6b3a';
    S.rr(ctx, -11, -46, 22, 46, 5); ctx.fill();
    S.rr(ctx, -5, -62, 10, 18, 3); ctx.fill();
    ctx.fillStyle = '#f2d24b';
    S.rr(ctx, -9, -34, 18, 20, 3); ctx.fill();
    ctx.fillStyle = '#1f6b3a';
    ctx.font = 'bold 11px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('J', 0, -19);
    ctx.fillStyle = 'rgba(255,255,255,' + (0.12 + 0.06 * Math.sin(time * 3)) + ')';
    S.rr(ctx, -8, -44, 5, 30, 2); ctx.fill();
    ctx.restore();
  }

  function drawShotGlass(ctx, x, y, time) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = 'rgba(220,240,255,0.5)';
    ctx.beginPath();
    ctx.moveTo(-7, -16); ctx.lineTo(7, -16); ctx.lineTo(4, 0); ctx.lineTo(-4, 0);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(120,220,140,' + (0.75 + 0.1 * Math.sin(time * 4)) + ')';
    ctx.beginPath();
    ctx.moveTo(-6, -11); ctx.lineTo(6, -11); ctx.lineTo(4, -1); ctx.lineTo(-4, -1);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  global.CSIGA.EndGame = EndGame;
})(window);
