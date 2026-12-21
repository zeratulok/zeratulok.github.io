/* levels.js — the six stages: layout data, decorative props (which never block
   movement) and the themed background painters. */
(function (global) {
  'use strict';

  const U = global.CSIGA.U;
  const S = global.CSIGA.Sprites;

  /* Translate the canvas into a parallax layer. p = 1 means "world space". */
  function withLayer(ctx, cam, p, fn) {
    ctx.save();
    ctx.translate(-cam.x * p, -cam.y * p);
    fn();
    ctx.restore();
  }

  function skyGradient(ctx, view, top, bottom) {
    const g = ctx.createLinearGradient(0, 0, 0, view.h);
    g.addColorStop(0, top);
    g.addColorStop(1, bottom);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, view.w, view.h);
  }

  function groundBand(ctx, lv, cam, colorTop, colorBottom) {
    const g = ctx.createLinearGradient(0, lv.floorTop, 0, lv.worldHeight);
    g.addColorStop(0, colorTop);
    g.addColorStop(1, colorBottom);
    ctx.fillStyle = g;
    ctx.fillRect(cam.x - 40, lv.floorTop - 6, lv.width + 80, lv.worldHeight - lv.floorTop + 40);
  }

  /* ---------------- Szeged: city street ---------------- */
  function paintSzeged(ctx, lv, cam, view, time) {
    skyGradient(ctx, view, '#1b2740', '#3c4a63');

    withLayer(ctx, cam, 0.25, function () {
      // distant skyline
      const start = Math.floor((cam.x * 0.25 - 200) / 160) * 160;
      for (let x = start; x < cam.x * 0.25 + view.w + 200; x += 160) {
        const rnd = U.seeded(Math.abs(x) + 7);
        const h = 160 + rnd() * 220;
        ctx.fillStyle = '#232f4a';
        ctx.fillRect(x, lv.floorTop - h - 120, 130, h + 120);
        ctx.fillStyle = 'rgba(255,226,150,0.5)';
        for (let wy = 0; wy < 8; wy++) {
          for (let wx = 0; wx < 4; wx++) {
            if (rnd() > 0.45) ctx.fillRect(x + 14 + wx * 30, lv.floorTop - h - 100 + wy * 34, 16, 20);
          }
        }
      }
    });

    withLayer(ctx, cam, 0.55, function () {
      // shop fronts along the street
      const start = Math.floor((cam.x * 0.55 - 200) / 220) * 220;
      for (let x = start; x < cam.x * 0.55 + view.w + 240; x += 220) {
        ctx.fillStyle = '#3a4560';
        ctx.fillRect(x, lv.floorTop - 190, 200, 200);
        ctx.fillStyle = '#46e3b7';
        ctx.fillRect(x, lv.floorTop - 190, 200, 16);
        ctx.fillStyle = 'rgba(255,240,190,0.85)';
        ctx.fillRect(x + 16, lv.floorTop - 150, 168, 84);
        ctx.fillStyle = '#2b3550';
        ctx.fillRect(x + 84, lv.floorTop - 90, 40, 90);
      }
    });

    groundBand(ctx, lv, cam, '#5b6478', '#454e63');
    withLayer(ctx, cam, 1, function () {
      ctx.strokeStyle = 'rgba(255,255,255,0.10)';
      ctx.lineWidth = 2;
      const start = Math.floor((cam.x - 100) / 90) * 90;
      for (let x = start; x < cam.x + view.w + 100; x += 90) {
        ctx.beginPath(); ctx.moveTo(x, lv.floorTop); ctx.lineTo(x - 30, lv.worldHeight); ctx.stroke();
      }
      for (let y = lv.floorTop + 60; y < lv.worldHeight; y += 70) {
        ctx.beginPath(); ctx.moveTo(cam.x - 40, y); ctx.lineTo(cam.x + view.w + 40, y); ctx.stroke();
      }
      // road below the pavement
      ctx.fillStyle = '#2b3040';
      ctx.fillRect(cam.x - 40, lv.worldHeight - 70, lv.width + 80, 70);
      ctx.strokeStyle = 'rgba(255,220,120,0.5)';
      ctx.lineWidth = 4;
      ctx.setLineDash([36, 30]);
      ctx.beginPath();
      ctx.moveTo(cam.x - 40, lv.worldHeight - 35);
      ctx.lineTo(cam.x + view.w + 40, lv.worldHeight - 35);
      ctx.stroke();
      ctx.setLineDash([]);
    });
  }

  /* ---------------- Forest ---------------- */
  function paintForest(ctx, lv, cam, view, time) {
    skyGradient(ctx, view, '#8fc7e8', '#cfe6d2');

    withLayer(ctx, cam, 0.2, function () {
      const start = Math.floor((cam.x * 0.2 - 200) / 120) * 120;
      for (let x = start; x < cam.x * 0.2 + view.w + 200; x += 120) {
        const rnd = U.seeded(Math.abs(x) + 3);
        ctx.fillStyle = '#4c7a5c';
        ctx.beginPath();
        ctx.moveTo(x, lv.floorTop - 40);
        ctx.lineTo(x + 60, lv.floorTop - 200 - rnd() * 120);
        ctx.lineTo(x + 120, lv.floorTop - 40);
        ctx.closePath(); ctx.fill();
      }
    });

    withLayer(ctx, cam, 0.5, function () {
      const start = Math.floor((cam.x * 0.5 - 200) / 150) * 150;
      for (let x = start; x < cam.x * 0.5 + view.w + 200; x += 150) {
        const rnd = U.seeded(Math.abs(x) + 11);
        ctx.fillStyle = '#2f6b45';
        ctx.fillRect(x + 60, lv.floorTop - 260, 18, 260);
        ctx.beginPath();
        ctx.arc(x + 69, lv.floorTop - 270, 60 + rnd() * 26, 0, Math.PI * 2);
        ctx.fill();
      }
    });

    groundBand(ctx, lv, cam, '#3f7a45', '#2c5a33');
    withLayer(ctx, cam, 1, function () {
      // worn path through the meadow
      ctx.fillStyle = 'rgba(150,120,80,0.35)';
      ctx.fillRect(cam.x - 40, lv.floorTop + 120, lv.width + 80, 150);
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      const start = Math.floor((cam.x - 100) / 60) * 60;
      for (let x = start; x < cam.x + view.w + 100; x += 60) {
        ctx.fillRect(x, lv.floorTop + 40, 3, 18);
      }
    });
  }

  /* ---------------- Residential area ---------------- */
  function paintResidential(ctx, lv, cam, view, time) {
    skyGradient(ctx, view, '#20304d', '#41506b');

    withLayer(ctx, cam, 0.35, function () {
      const start = Math.floor((cam.x * 0.35 - 200) / 260) * 260;
      for (let x = start; x < cam.x * 0.35 + view.w + 260; x += 260) {
        const rnd = U.seeded(Math.abs(x) + 5);
        const h = 300 + rnd() * 160;
        ctx.fillStyle = '#2c3855';
        ctx.fillRect(x, lv.floorTop - h, 230, h + 60);
        for (let fl = 0; fl < 7; fl++) {
          for (let wi = 0; wi < 4; wi++) {
            const lit = rnd() > 0.5;
            ctx.fillStyle = lit ? 'rgba(255,231,160,0.8)' : 'rgba(120,150,190,0.25)';
            ctx.fillRect(x + 20 + wi * 52, lv.floorTop - h + 24 + fl * 46, 34, 28);
          }
          ctx.fillStyle = 'rgba(255,255,255,0.08)';
          ctx.fillRect(x, lv.floorTop - h + 60 + fl * 46, 230, 4);
        }
      }
    });

    withLayer(ctx, cam, 0.7, function () {
      const start = Math.floor((cam.x * 0.7 - 200) / 300) * 300;
      for (let x = start; x < cam.x * 0.7 + view.w + 300; x += 300) {
        ctx.fillStyle = '#374463';
        ctx.fillRect(x, lv.floorTop - 150, 260, 160);
        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        ctx.fillRect(x, lv.floorTop - 96, 260, 5);
        ctx.fillStyle = '#222c44';
        ctx.fillRect(x + 40, lv.floorTop - 70, 60, 70);
      }
    });

    groundBand(ctx, lv, cam, '#59637a', '#434c62');
    withLayer(ctx, cam, 1, function () {
      ctx.fillStyle = '#333a4d';
      ctx.fillRect(cam.x - 40, lv.worldHeight - 90, lv.width + 80, 90);
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 4;
      ctx.setLineDash([40, 34]);
      ctx.beginPath();
      ctx.moveTo(cam.x - 40, lv.worldHeight - 45);
      ctx.lineTo(cam.x + view.w + 40, lv.worldHeight - 45);
      ctx.stroke();
      ctx.setLineDash([]);
    });
  }

  /* ---------------- Mercedes factory ---------------- */
  function paintFactory(ctx, lv, cam, view, time) {
    skyGradient(ctx, view, '#1a2233', '#232d42');

    withLayer(ctx, cam, 0.4, function () {
      // roof trusses and high windows
      const start = Math.floor((cam.x * 0.4 - 200) / 240) * 240;
      for (let x = start; x < cam.x * 0.4 + view.w + 240; x += 240) {
        ctx.strokeStyle = 'rgba(150,170,200,0.25)';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(x, lv.floorTop - 320); ctx.lineTo(x + 120, lv.floorTop - 400); ctx.lineTo(x + 240, lv.floorTop - 320);
        ctx.stroke();
        ctx.fillStyle = 'rgba(190,220,255,0.16)';
        ctx.fillRect(x + 40, lv.floorTop - 300, 160, 90);
      }
    });

    withLayer(ctx, cam, 0.75, function () {
      // assembly line with car bodies
      const start = Math.floor((cam.x * 0.75 - 300) / 320) * 320;
      for (let x = start; x < cam.x * 0.75 + view.w + 320; x += 320) {
        ctx.fillStyle = '#2a3450';
        ctx.fillRect(x, lv.floorTop - 120, 300, 26);
        ctx.fillStyle = '#8e9ab8';
        S.rr(ctx, x + 40, lv.floorTop - 190, 220, 70, 26);
        ctx.fill();
        ctx.fillStyle = 'rgba(120,200,255,0.35)';
        S.rr(ctx, x + 90, lv.floorTop - 178, 120, 34, 12);
        ctx.fill();
        ctx.fillStyle = '#46e3b7';
        ctx.fillRect(x + 10, lv.floorTop - 132, 12, 12);
      }
    });

    groundBand(ctx, lv, cam, '#3b4459', '#2c3446');
    withLayer(ctx, cam, 1, function () {
      ctx.strokeStyle = 'rgba(255,200,60,0.5)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(cam.x - 40, lv.floorTop + 26);
      ctx.lineTo(cam.x + view.w + 40, lv.floorTop + 26);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.lineWidth = 2;
      const start = Math.floor((cam.x - 100) / 120) * 120;
      for (let x = start; x < cam.x + view.w + 120; x += 120) {
        ctx.beginPath(); ctx.moveTo(x, lv.floorTop); ctx.lineTo(x, lv.worldHeight); ctx.stroke();
      }
    });
  }

  /* ---------------- Switzerland ---------------- */
  function paintSwiss(ctx, lv, cam, view, time) {
    skyGradient(ctx, view, '#7fb6e0', '#d8ecf7');

    withLayer(ctx, cam, 0.15, function () {
      const start = Math.floor((cam.x * 0.15 - 300) / 340) * 340;
      for (let x = start; x < cam.x * 0.15 + view.w + 340; x += 340) {
        const rnd = U.seeded(Math.abs(x) + 17);
        const h = 260 + rnd() * 200;
        ctx.fillStyle = '#6b7f9c';
        ctx.beginPath();
        ctx.moveTo(x, lv.floorTop - 60);
        ctx.lineTo(x + 170, lv.floorTop - h);
        ctx.lineTo(x + 340, lv.floorTop - 60);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#f4f9ff';
        ctx.beginPath();
        ctx.moveTo(x + 170, lv.floorTop - h);
        ctx.lineTo(x + 230, lv.floorTop - h + 90);
        ctx.lineTo(x + 110, lv.floorTop - h + 90);
        ctx.closePath(); ctx.fill();
      }
    });

    withLayer(ctx, cam, 0.45, function () {
      ctx.fillStyle = '#3f7a55';
      const start = Math.floor((cam.x * 0.45 - 200) / 90) * 90;
      for (let x = start; x < cam.x * 0.45 + view.w + 200; x += 90) {
        const rnd = U.seeded(Math.abs(x) + 23);
        const h = 90 + rnd() * 70;
        ctx.beginPath();
        ctx.moveTo(x, lv.floorTop - 20);
        ctx.lineTo(x + 34, lv.floorTop - h - 20);
        ctx.lineTo(x + 68, lv.floorTop - 20);
        ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = 'rgba(120,190,230,0.55)';
      ctx.fillRect(cam.x * 0.45 - 200, lv.floorTop - 30, view.w + 400, 26);
    });

    groundBand(ctx, lv, cam, '#4f8a52', '#35663c');
    withLayer(ctx, cam, 1, function () {
      ctx.fillStyle = 'rgba(190,160,110,0.4)';
      ctx.fillRect(cam.x - 40, lv.floorTop + 140, lv.width + 80, 130);
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      const start = Math.floor((cam.x - 100) / 46) * 46;
      for (let x = start; x < cam.x + view.w + 100; x += 46) {
        ctx.fillRect(x, lv.floorTop + 30, 3, 14);
      }
    });
  }

  /* ---------------- Server room ---------------- */
  function paintServerRoom(ctx, lv, cam, view, time) {
    skyGradient(ctx, view, '#0b1120', '#131c2e');

    withLayer(ctx, cam, 0.45, function () {
      const start = Math.floor((cam.x * 0.45 - 200) / 150) * 150;
      for (let x = start; x < cam.x * 0.45 + view.w + 200; x += 150) {
        const rnd = U.seeded(Math.abs(x) + 29);
        ctx.fillStyle = '#18213a';
        ctx.fillRect(x, lv.floorTop - 260, 120, 260);
        for (let i = 0; i < 9; i++) {
          const on = Math.sin(time * 4 + i * 1.3 + x) > 0;
          ctx.fillStyle = on ? '#46e3b7' : '#243050';
          ctx.fillRect(x + 12, lv.floorTop - 248 + i * 27, 96, 12);
          ctx.fillStyle = Math.sin(time * 7 + i * 2 + x) > 0.4 ? '#ffb347' : '#243050';
          ctx.fillRect(x + 100, lv.floorTop - 246 + i * 27, 8, 8);
        }
        if (rnd() > 0.7) {
          ctx.fillStyle = 'rgba(70,227,183,0.12)';
          ctx.fillRect(x - 20, lv.floorTop - 280, 160, 280);
        }
      }
      // cable trays overhead
      ctx.strokeStyle = 'rgba(120,140,180,0.3)';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(cam.x * 0.45 - 200, lv.floorTop - 300);
      ctx.lineTo(cam.x * 0.45 + view.w + 200, lv.floorTop - 300);
      ctx.stroke();
    });

    groundBand(ctx, lv, cam, '#1b2436', '#141c2b');
    withLayer(ctx, cam, 1, function () {
      ctx.strokeStyle = 'rgba(90,120,170,0.25)';
      ctx.lineWidth = 2;
      const startX = Math.floor((cam.x - 100) / 100) * 100;
      for (let x = startX; x < cam.x + view.w + 100; x += 100) {
        ctx.beginPath(); ctx.moveTo(x, lv.floorTop); ctx.lineTo(x, lv.worldHeight); ctx.stroke();
      }
      for (let y = lv.floorTop + 80; y < lv.worldHeight; y += 80) {
        ctx.beginPath(); ctx.moveTo(cam.x - 40, y); ctx.lineTo(cam.x + view.w + 40, y); ctx.stroke();
      }
      // perforated cold-aisle tiles
      ctx.fillStyle = 'rgba(70,227,183,0.07)';
      const tileStart = Math.floor((cam.x - 100) / 200) * 200;
      for (let x = tileStart; x < cam.x + view.w + 200; x += 200) {
        ctx.fillRect(x + 30, lv.floorTop + 40, 140, lv.worldHeight - lv.floorTop - 90);
      }
    });
  }

  /* ---------------- level definitions ---------------- */

  function makeProps(key, seed) {
    const rnd = U.seeded(seed);
    const props = [];
    const lv = LEVELS[key];
    const bandTop = lv.floorTop + 30;
    const bandBottom = lv.worldHeight - 30;

    const push = (type, count, opts) => {
      for (let i = 0; i < count; i++) {
        const x = 120 + rnd() * (lv.width - 320);
        const y = bandTop + rnd() * (bandBottom - bandTop);
        props.push(Object.assign({
          type, x, y,
          scale: 0.85 + rnd() * 0.4,
          alpha: 1
        }, opts ? opts(rnd) : null));
      }
    };

    switch (key) {
      case 'adriano':
        push('lamp', 8);
        push('bench', 5);
        push('bush', 6);
        push('flower', 8);
        push('car', 4, () => ({ color: U.pick(['#3f6fb5', '#c2557a', '#4a9c6d', '#d0a03a']) }));
        push('sign', 3, (r) => ({ label: U.pick(['SZEGED', 'PIACSAR', 'KISS'], r) }));
        push('crate', 4);
        break;
      case 'pali':
        push('tree', 12);
        push('bush', 10);
        push('flower', 12, (r) => ({ color: U.pick(['#ff8fb0', '#ffd36e', '#c79bff'], r) }));
        push('mushroom', 10);
        push('rock', 6);
        push('fence', 4);
        break;
      case 'attis':
        push('lamp', 8);
        push('tree', 7);
        push('bench', 4);
        push('car', 5, () => ({ color: U.pick(['#3f6fb5', '#c2557a', '#4a9c6d', '#d0a03a', '#8e9ab8']) }));
        push('bush', 8);
        push('flower', 6);
        break;
      case 'gyurka':
        push('crate', 10);
        push('barrel', 8);
        push('rack', 4);
        push('sign', 3, () => ({ label: 'MERCEDES', color: '#2f5fa8' }));
        push('rock', 0);
        break;
      case 'miki':
        push('pine', 14);
        push('chalet', 4);
        push('cow', 5);
        push('rock', 8);
        push('flower', 8, (r) => ({ color: U.pick(['#ffd36e', '#ff8fb0'], r) }));
        push('fence', 5);
        break;
      case 'sanyi':
        push('rack', 14);
        push('screen', 6);
        push('cable', 8);
        push('crate', 4);
        break;
      default:
        break;
    }
    return props;
  }

  const LEVELS = {
    adriano: {
      key: 'adriano',
      name: 'Adriano',
      location: 'Szeged',
      objective: 'Reach the supermarket and buy a csiga',
      enemyTypes: ['shopper'],
      enemyProjectile: 'pricetag',
      enemyLabel: 'Shoppers',
      width: 3600,
      worldHeight: 1000,
      floorTop: 470,
      floorBottom: 900,
      spawn: { x: 150, y: 720 },
      target: { kind: 'csiga', x: 3330, y: 700, w: 180, h: 140 },
      paint: paintSzeged,
      props: null
    },
    pali: {
      key: 'pali',
      name: 'Pali',
      location: 'Forest',
      objective: 'Reach and defend his wooden house',
      enemyTypes: ['ant', 'ant'],
      enemyProjectile: 'acid',
      enemyLabel: 'Ants',
      width: 3400,
      worldHeight: 1000,
      floorTop: 470,
      floorBottom: 900,
      spawn: { x: 150, y: 720 },
      target: { kind: 'house', x: 3120, y: 690, w: 200, h: 170 },
      paint: paintForest,
      props: null
    },
    attis: {
      key: 'attis',
      name: 'Attis',
      location: 'Residential area',
      objective: 'Reach his flat safely',
      enemyTypes: ['woman', 'woman'],
      enemyProjectile: 'heart',
      enemyLabel: 'Bikini women',
      width: 3500,
      worldHeight: 1000,
      floorTop: 470,
      floorBottom: 900,
      spawn: { x: 150, y: 720 },
      target: { kind: 'flat', x: 3230, y: 700, w: 150, h: 170 },
      paint: paintResidential,
      props: null
    },
    gyurka: {
      key: 'gyurka',
      name: 'Gyurka',
      location: 'Mercedes factory',
      objective: 'Reach his office',
      enemyTypes: ['worker', 'worker'],
      enemyProjectile: 'bolt',
      enemyLabel: 'Factory workers',
      width: 3700,
      worldHeight: 1000,
      floorTop: 470,
      floorBottom: 900,
      spawn: { x: 150, y: 720 },
      target: { kind: 'office', x: 3420, y: 690, w: 200, h: 180 },
      paint: paintFactory,
      props: null
    },
    miki: {
      key: 'miki',
      name: 'Miki',
      location: 'Switzerland',
      objective: 'Reach his luxury-car garage',
      enemyTypes: ['toblerone', 'whiskey'],
      enemyProjectile: 'chocolate',
      enemyLabel: 'Flying sweets & bottles',
      width: 3600,
      worldHeight: 1000,
      floorTop: 470,
      floorBottom: 900,
      spawn: { x: 150, y: 720 },
      target: { kind: 'garage', x: 3300, y: 700, w: 240, h: 190 },
      paint: paintSwiss,
      props: null
    },
    sanyi: {
      key: 'sanyi',
      name: 'Sanyi',
      location: 'Server room',
      objective: 'Reach the mainframe',
      enemyTypes: ['colleague', 'robot'],
      enemyProjectile: 'laser',
      enemyLabel: 'Colleagues & robots',
      width: 3500,
      worldHeight: 1000,
      floorTop: 470,
      floorBottom: 900,
      spawn: { x: 150, y: 720 },
      target: { kind: 'mainframe', x: 3230, y: 700, w: 170, h: 200 },
      paint: paintServerRoom,
      props: null
    }
  };

  function getProps(key) {
    const lv = LEVELS[key];
    if (!lv.props) lv.props = makeProps(key, key.length * 977 + 13);
    return lv.props;
  }

  global.CSIGA.Levels = { LEVELS, getProps };
})(window);
