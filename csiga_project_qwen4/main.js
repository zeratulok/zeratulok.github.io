'use strict';

/* =========================================================================
 * CSIGA - application shell: intro, difficulty, characters, missions, end game
 * ========================================================================= */

(function () {
  const { CHARACTERS, LEVELS, EndGame, DIFFICULTIES, GameEngine, VIEW_WIDTH, VIEW_HEIGHT, clamp } = window.CSIGA;

  const canvas = document.getElementById('game');
  const tabsEl = document.getElementById('character-tabs');
  const scoreEl = document.getElementById('score-value');
  const objectiveCharEl = document.getElementById('objective-character');
  const objectiveTextEl = document.getElementById('objective-text');
  const toastEl = document.getElementById('toast');
  const introEl = document.getElementById('intro-screen');
  const difficultyEl = document.getElementById('difficulty-screen');
  const endgameEl = document.getElementById('endgame-screen');
  const introListEl = document.getElementById('intro-characters');

  const engine = new GameEngine(canvas);

  const state = {
    difficulty: 'beginner',
    active: null,
    completed: new Set(),
    scores: {},
    phase: 'intro', // intro | difficulty | playing | endgame
  };

  CHARACTERS.forEach((c) => { state.scores[c.id] = 0; });

  /* ------------------------------ UI helpers ------------------------------ */

  function showToast(message, ms) {
    toastEl.textContent = message;
    toastEl.classList.remove('hidden');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => toastEl.classList.add('hidden'), ms || 2200);
  }

  function buildIntroList() {
    introListEl.innerHTML = '';
    CHARACTERS.forEach((c) => {
      const li = document.createElement('li');
      const level = LEVELS[c.id];
      li.innerHTML = `<b>${c.name}</b> &middot; ${c.location}` +
        `<span>${level.objective}</span>` +
        `<span>Weapon: ${c.weapon}</span>`;
      introListEl.appendChild(li);
    });
  }

  function buildTabs() {
    tabsEl.innerHTML = '';
    CHARACTERS.forEach((c) => {
      const btn = document.createElement('button');
      btn.className = 'tab';
      btn.dataset.character = c.id;
      btn.type = 'button';
      btn.innerHTML =
        `<canvas class="avatar" width="34" height="34"></canvas>` +
        `<span class="tab-name">${c.name}</span>`;
      btn.addEventListener('click', () => selectCharacter(c.id));
      tabsEl.appendChild(btn);
      drawAvatar(btn.querySelector('.avatar'), c);
    });
  }

  function drawAvatar(canvasEl, character) {
    const ctx = canvasEl.getContext('2d');
    ctx.clearRect(0, 0, 34, 34);
    ctx.fillStyle = '#0f1626';
    ctx.beginPath();
    ctx.arc(17, 17, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = character.colors.body;
    ctx.fillRect(6, 20, 22, 14);
    ctx.fillStyle = character.colors.skin;
    ctx.beginPath();
    ctx.arc(17, 14, 8, 0, Math.PI * 2);
    ctx.fill();
    if (character.colors.hat) {
      ctx.fillStyle = character.colors.hat;
      ctx.beginPath();
      ctx.arc(17, 12, 9, Math.PI, 0);
      ctx.fill();
    }
  }

  function refreshTabs() {
    Array.from(tabsEl.children).forEach((btn) => {
      const id = btn.dataset.character;
      btn.classList.toggle('active', id === state.active);
      btn.classList.toggle('completed', state.completed.has(id));
      btn.disabled = state.completed.has(id);
    });
  }

  function refreshScore() {
    scoreEl.textContent = String(state.scores[state.active] || 0);
  }

  function refreshObjective() {
    const c = CHARACTERS.find((x) => x.id === state.active);
    if (!c) return;
    objectiveCharEl.textContent = `${c.name} - ${c.location}`;
    objectiveTextEl.textContent = LEVELS[c.id].objective;
  }

  /* --------------------------- character / level --------------------------- */

  function selectCharacter(id) {
    if (state.phase !== 'playing') return;
    if (state.completed.has(id)) {
      showToast(`${CHARACTERS.find((c) => c.id === id).name} has already finished the mission.`);
      return;
    }
    state.active = id;
    engine.loadLevel(LEVELS[id], state.difficulty);
    refreshTabs();
    refreshScore();
    refreshObjective();
  }

  function onMissionComplete(id) {
    state.completed.add(id);
    const c = CHARACTERS.find((x) => x.id === id);
    showToast(`Mission completed: ${c.name} reached the ${LEVELS[id].target.label}!`, 2600);
    refreshTabs();

    if (state.completed.size === CHARACTERS.length) {
      engine.stop();
      setTimeout(startEndGame, 1400);
      return;
    }

    // Keep playing with the next unfinished character.
    const next = CHARACTERS.find((ch) => !state.completed.has(ch.id));
    if (next) setTimeout(() => selectCharacter(next.id), 1200);
  }

  engine.onEnemyDefeated = () => {
    state.scores[state.active] = (state.scores[state.active] || 0) + 1;
    refreshScore();
  };

  engine.onPlayerHit = () => showToast('Hit! Back to the start.', 1500);

  // Fired by the engine when the player physically touches the level target.
  engine.onMissionComplete = (id) => onMissionComplete(id);

  /* ------------------------------ touch input ------------------------------ */

  function bindTouch() {
    document.querySelectorAll('.touch-btn').forEach((btn) => {
      const control = btn.dataset.control;
      const set = (value) => (ev) => { ev.preventDefault(); engine.setTouch(control, value); };
      btn.addEventListener('pointerdown', set(true));
      btn.addEventListener('pointerup', set(false));
      btn.addEventListener('pointerleave', set(false));
      btn.addEventListener('pointercancel', set(false));
      btn.addEventListener('contextmenu', (ev) => ev.preventDefault());
    });
  }

  /* ------------------------------ end game ------------------------------ */

  let endRaf = 0;

  function startEndGame() {
    state.phase = 'endgame';
    endgameEl.classList.add('hidden');
    const ctx = engine.ctx;
    const t0 = performance.now();

    const loop = (now) => {
      const t = (now - t0) / 1000;
      ctx.clearRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
      if (t < EndGame.exteriorDuration) {
        EndGame.exterior(ctx, t);
      } else {
        EndGame.interior(ctx, t - EndGame.exteriorDuration);
        if (t > EndGame.exteriorDuration + 3 && endgameEl.classList.contains('hidden')) {
          endgameEl.classList.remove('hidden');
        }
      }
      endRaf = requestAnimationFrame(loop);
    };
    endRaf = requestAnimationFrame(loop);
  }

  function resetGame() {
    cancelAnimationFrame(endRaf);
    engine.stop();
    state.completed.clear();
    CHARACTERS.forEach((c) => { state.scores[c.id] = 0; });
    state.active = null;
    state.phase = 'intro';
    endgameEl.classList.add('hidden');
    difficultyEl.classList.add('hidden');
    introEl.classList.remove('hidden');
    refreshTabs();
    refreshScore();
  }

  /* --------------------------------- boot --------------------------------- */

  function startGame(difficultyKey) {
    state.difficulty = difficultyKey;
    state.phase = 'playing';
    introEl.classList.add('hidden');
    difficultyEl.classList.add('hidden');
    const first = CHARACTERS.find((c) => !state.completed.has(c.id));
    selectCharacter(first.id);
    engine.start();
    showToast(`${DIFFICULTIES[difficultyKey].label} - ${DIFFICULTIES[difficultyKey].enemyCount} enemies on screen`, 2200);
  }

  function init() {
    buildIntroList();
    buildTabs();
    bindTouch();
    refreshTabs();

    document.getElementById('start-game').addEventListener('click', () => {
      introEl.classList.add('hidden');
      difficultyEl.classList.remove('hidden');
    });

    difficultyEl.querySelectorAll('[data-difficulty]').forEach((btn) => {
      btn.addEventListener('click', () => startGame(btn.dataset.difficulty));
    });

    document.getElementById('restart-game').addEventListener('click', resetGame);

    // Paint something behind the intro so the canvas is not empty.
    const ctx = engine.ctx;
    ctx.fillStyle = '#05070f';
    ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  }

  init();
})();
