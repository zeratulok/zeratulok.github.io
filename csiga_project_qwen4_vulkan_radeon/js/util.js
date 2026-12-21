/* util.js — small math / geometry helpers shared by every module. */
(function (global) {
  'use strict';

  const U = {
    clamp(v, min, max) { return v < min ? min : (v > max ? max : v); },

    lerp(a, b, t) { return a + (b - a) * t; },

    /* Frame-rate independent smoothing: moves `cur` towards `target`. */
    approach(cur, target, rate, dt) {
      const t = 1 - Math.exp(-rate * dt);
      return cur + (target - cur) * t;
    },

    rand(min, max) { return min + Math.random() * (max - min); },

    randInt(min, max) { return Math.floor(min + Math.random() * (max - min + 1)); },

    pick(list) { return list[Math.floor(Math.random() * list.length)]; },

    dist(ax, ay, bx, by) { return Math.hypot(bx - ax, by - ay); },

    /* Axis-aligned box overlap. Boxes are {x, y, w, h} with x/y at the top-left. */
    overlaps(a, b) {
      return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    },

    /* Smallest push vector that separates box `a` from box `b` (null when apart). */
    penetration(a, b) {
      const dxLeft = (b.x + b.w) - a.x;      // push a to the left
      const dxRight = (a.x + a.w) - b.x;     // push a to the right
      const dyUp = (b.y + b.h) - a.y;        // push a up
      const dyDown = (a.y + a.h) - b.y;      // push a down
      const minX = Math.min(dxLeft, dxRight);
      const minY = Math.min(dyUp, dyDown);
      if (minX <= 0 || minY <= 0) return null;
      if (minX < minY) return { x: dxLeft < dxRight ? -dxLeft : dxRight, y: 0 };
      return { x: 0, y: dyUp < dyDown ? -dyUp : dyDown };
    },

    /*
     * Slab test for a moving segment against a box (Liang-Barsky).
     * Used for every projectile so fast movers cannot tunnel through a target.
     */
    segmentHitsBox(x0, y0, x1, y1, box) {
      const dx = x1 - x0;
      const dy = y1 - y0;
      let t0 = 0;
      let t1 = 1;

      const edges = [
        [-dx, x0 - box.x],            // left plane
        [dx, box.x + box.w - x0],     // right plane
        [-dy, y0 - box.y],            // top plane
        [dy, box.y + box.h - y0]      // bottom plane
      ];

      for (let i = 0; i < 4; i++) {
        const p = edges[i][0];
        const q = edges[i][1];
        if (p === 0) {
          if (q < 0) return false;      // parallel and outside the slab
          continue;
        }
        const t = q / p;
        if (p < 0) {
          if (t > t1) return false;
          if (t > t0) t0 = t;
        } else {
          if (t < t0) return false;
          if (t < t1) t1 = t;
        }
      }
      return true;
    },

    /* Deterministic pseudo-random for stable background scatter. */
    seeded(seed) {
      let s = seed >>> 0 || 1;
      return function () {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 4294967296;
      };
    }
  };

  global.CSIGA = global.CSIGA || {};
  global.CSIGA.U = U;
})(window);
