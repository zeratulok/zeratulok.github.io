let game = null;

class Game {
    constructor() {
        this.canvas = document.getElementById('game-canvas');
        this.engine = new GameEngine(this.canvas);
        this.currentScene = null;
        this.difficulty = 'beginner';
        this.completedMissions = new Set();
        this.completedMainMission = new Set();
        this.completedBonus = new Set();
        this.completedStages = new Set();
        
        this.ui = {
            intro: document.getElementById('intro-screen'),
            difficulty: document.getElementById('difficulty-screen'),
            stageSelect: document.getElementById('stage-select-screen'),
            stageGrid: document.getElementById('stage-grid'),
            charSelect: document.getElementById('character-select'),
            missionComplete: document.getElementById('mission-complete'),
            endGame: document.getElementById('end-game-screen'),
            endOverlay: document.getElementById('end-overlay'),
            score: document.getElementById('score-display'),
            charGrid: document.getElementById('char-grid'),
            mobileControls: document.getElementById('mobile-controls'),
            bonusTimer: document.getElementById('bonus-timer'),
            bonusSuccessMsg: document.getElementById('bonus-success-msg'),
            bonusFailMsg: document.getElementById('bonus-fail-msg')
        };

        this.bindUI();
        this.showIntro();
    }

    bindUI() {
        document.getElementById('start-btn').onclick = () => {
            this.ui.intro.classList.remove('active');
            this.ui.difficulty.classList.add('active');
        };

        document.querySelectorAll('[data-diff]').forEach(btn => {
            btn.onclick = () => {
                this.difficulty = btn.dataset.diff;
                this.ui.difficulty.classList.remove('active');
                this.showCharSelect();
            };
        });

        document.getElementById('continue-btn').onclick = () => {
            this.ui.missionComplete.classList.remove('active');
            this.showCharSelect();
        };

        document.getElementById('back-stage-btn').onclick = () => {
            this.ui.stageSelect.classList.add('hidden');
            this.ui.charSelect.classList.add('active');
        };

        // Mobile controls mapping
        const keyMap = { left: 'ArrowLeft', up: 'ArrowUp', down: 'ArrowDown', right: 'ArrowRight' };
        const dpadBtns = document.querySelectorAll('#dpad button');
        dpadBtns.forEach(btn => {
            const k = keyMap[btn.dataset.dir];
            btn.addEventListener('touchstart', (e) => { e.preventDefault(); this.engine.keys[k] = true; });
            btn.addEventListener('touchend', (e) => { e.preventDefault(); this.engine.keys[k] = false; });
        });

        const fireBtn = document.getElementById('fire-btn');
        fireBtn.addEventListener('touchstart', (e) => { 
            e.preventDefault(); 
            this.fireProjectile(); 
        });
    }

    showIntro() {
        this.ui.intro.classList.add('active');
        this.engine.currentScene = new IntroScene(this.engine);
        this.currentScene = this.engine.currentScene;
        this.engine.start();
        
        // Show prompt after 5 seconds
        setTimeout(() => {
            if (this.ui.intro.classList.contains('active')) {
                const prompt = document.getElementById('intro-prompt');
                if (prompt) prompt.classList.remove('hidden');
            }
        }, 5000);
    }

    showCharSelect() {
        this.ui.charGrid.innerHTML = '';
        this.ui.stageSelect.classList.add('hidden');
        this.ui.bonusSuccessMsg.classList.add('hidden');
        this.ui.bonusFailMsg.classList.add('hidden');
        
        // Floating emoji for hover effect
        let floatEmoji = null;
        const createFloatEmoji = (emoji) => {
            if (!floatEmoji) {
                floatEmoji = document.createElement('div');
                floatEmoji.style.cssText = `position:fixed; pointer-events:none; font-size:32px; z-index:999; opacity:0; transition: opacity 0.1s; mix-blend-mode: screen;`;
                document.body.appendChild(floatEmoji);
            }
            floatEmoji.textContent = emoji;
            floatEmoji.style.opacity = '1';
        };

        CHARACTERS.forEach((c, i) => {
            const btn = document.createElement('button');
            btn.className = 'char-btn';
            btn.innerHTML = `<span class="char-name">${c.name}</span>`;
            
            const hasBonus = this.completedBonus.has(c.id);
            if (this.completedMissions.has(c.id)) {
                btn.classList.add('completed');
                btn.innerHTML += '<br>Mission Completed';
                btn.disabled = true;
            } else {
                const bonusIcon = hasBonus ? ' 🔄' : '';
                btn.innerHTML = `<span class="char-name">${c.name}</span>${bonusIcon}`;
                const charStages = CHARACTERS[i].stages || [];
                if (charStages.length > 1) {
                    btn.onclick = () => this.showStageSelect(i);
                } else {
                    btn.onclick = () => this.startLevel(i, 'main');
                }
                
                // Hover animation: fade in and circle around cursor
                btn.onmouseenter = (e) => createFloatEmoji(c.emoji);
                btn.onmousemove = (e) => {
                    const rect = btn.getBoundingClientRect();
                    const isOver = e.clientX >= rect.left && e.clientX <= rect.right &&
                                   e.clientY >= rect.top && e.clientY <= rect.bottom;
                    
                    if (isOver && floatEmoji) {
                        floatEmoji.style.opacity = '1';
                        floatEmoji.style.left = e.clientX + 'px';
                        floatEmoji.style.top = e.clientY + 'px';
                        const angle = Date.now() / 80;
                        const radius = 6;
                        floatEmoji.style.transform = `translate(${Math.sin(angle) * radius}px, ${Math.cos(angle) * radius}px) rotate(${angle * 2}deg)`;
                    } else if (floatEmoji) {
                        floatEmoji.style.opacity = '0';
                    }
                };
                btn.onmouseleave = () => {
                    if (floatEmoji) {
                        floatEmoji.style.opacity = '0';
                    }
                };
            }
            this.ui.charGrid.appendChild(btn);
        });
        this.ui.charSelect.classList.add('active');
    }

    showGameCharBar() {
        const bar = document.getElementById('game-char-bar');
        bar.innerHTML = '';
        CHARACTERS.forEach((c, i) => {
            const btn = document.createElement('button');
            btn.className = 'game-char-btn';
            if (this.completedMissions.has(c.id)) {
                btn.classList.add('completed');
                btn.disabled = true;
            } else {
                const charStages = CHARACTERS[i].stages || [];
                if (charStages.length > 1) {
                    btn.onclick = () => this.showStageSelect(i);
                } else {
                    btn.onclick = () => this.startLevel(i);
                }
            }
            const bonusIcon = this.completedBonus.has(c.id) ? ' 🔄' : '';
            btn.innerHTML = `${c.emoji}<span>${c.name}</span>${bonusIcon}`;
            bar.appendChild(btn);
        });
        bar.classList.remove('hidden');
    }

    startLevel(charIdx, type = 'main') {
        this.activeCharIdx = charIdx;
        this.ui.charSelect.classList.remove('active');
        this.ui.stageSelect.classList.add('hidden');
        this.ui.bonusSuccessMsg.classList.add('hidden');
        this.ui.bonusFailMsg.classList.add('hidden');
        this.ui.score.textContent = 'Score: 0';
        
        updateScoreDisplay();
        
        // Display goal under player selector bar
        const goalEl = document.getElementById('level-goal');
        if (goalEl) {
            if (type === 'bonus') {
                goalEl.textContent = `Goal: Reset Password & Book Flight`;
            } else if (type === 'honda') {
                goalEl.textContent = `Goal: Buy our dream Honda Jazz!`;
            } else if (type === 'demon') {
                goalEl.textContent = `Goal: close the demon circle`;
            } else {
                goalEl.textContent = `Goal: ${CHARACTERS[charIdx].obj}`;
            }
            goalEl.style.display = 'block';
        }

        // Ensure timer is hidden by default
        this.ui.bonusTimer.classList.add('hidden');
        
        if (type === 'bonus') {
            this.engine.currentScene = new BonusScene(this.engine, charIdx, this.difficulty);
            this.ui.bonusTimer.classList.remove('hidden');
        } else if (type === 'honda') {
            this.engine.currentScene = new HondaBonusScene(this.engine, charIdx, this.difficulty);
            this.ui.bonusTimer.classList.remove('hidden');
        } else if (type === 'demon') {
            this.engine.currentScene = new DemonBonusScene(this.engine, charIdx, this.difficulty);
            this.ui.bonusTimer.classList.remove('hidden');
        } else {
            this.engine.currentScene = new GameScene(this.engine, charIdx, this.difficulty);
        }
        this.currentScene = this.engine.currentScene;
        
        this.showGameCharBar();
    }

    showStageSelect(charIdx) {
        this.ui.charSelect.classList.remove('active');
        this.ui.stageSelect.className = 'screen active';
        this.ui.stageGrid.innerHTML = '';
        this.selectedCharIdx = charIdx;

        const stages = CHARACTERS[charIdx].stages || [];
        stages.forEach((stage) => {
            const btn = document.createElement('button');
            btn.className = 'stage-btn';
            
            let stageName = stage.name;
            // Add replay emoji for any completed bonus-style mission
            if (stage.type !== 'main' && this.completedStages.has(`${CHARACTERS[charIdx].id}-${stage.name}`)) {
                stageName += ' 🔄';
            }
            btn.textContent = stageName;
            
            btn.onclick = () => this.startLevel(charIdx, stage.type);
            this.ui.stageGrid.appendChild(btn);
        });
    }

    fireProjectile() {
        if (!this.currentScene || !(this.currentScene instanceof GameScene)) return;
        
        const p = this.currentScene.player;
        const dir = p.facingRight ? 1 : -1;
        let nearest = null;
        let minDist = Infinity;
        
        for (let e of this.currentScene.enemies) {
            if (e.hp <= 0) continue;
            const d = Math.hypot(e.x - p.x, e.y - p.y);
            if (d < minDist) { minDist = d; nearest = e; }
        }

        let vx = dir * 600;
        let vy = 0;
        
        if (nearest && minDist < 700) {
            const dx = nearest.x - p.x;
            const dy = nearest.y - p.y;
            const dist = Math.hypot(dx, dy);
            vx = (dx / dist) * 600;
            vy = (dy / dist) * 600;
        }

        this.currentScene.projectiles.push(new Projectile(p.x + p.w/2, p.y + p.h/2, vx, vy, 'player'));
    }

    missionComplete(isBonus = false, customText = null, stageName = null) {
        const charData = CHARACTERS[this.activeCharIdx];
        if (!charData) return; // Safety check
        
        const charId = charData.id;
        if (isBonus) {
            this.completedBonus.add(charId);
            if (stageName) {
                this.completedStages.add(`${charId}-${stageName}`);
            }
        } else {
            // Main mission completed: disable character immediately per requirements
            this.completedMainMission.add(charId);
            this.completedMissions.add(charId);
        }

        // Update popup text based on mission type
        const h2El = this.ui.missionComplete.querySelector('h2');
        const pEl = this.ui.missionComplete.querySelector('p');
        if (isBonus) {
            h2El.textContent = "Bonus Mission Completed!";
            pEl.textContent = customText || "You successfully reset the password & booked the flight!";
        } else {
            h2El.textContent = "Mission Completed!";
            pEl.textContent = "You reached the target.";
        }

        this.ui.missionComplete.classList.add('active');
        
        if (this.completedMissions.size === 6) {
            setTimeout(() => this.startEndGame(), 1000);
        }
    }

    startEndGame() {
        this.ui.missionComplete.classList.remove('active');
        this.ui.endGame.classList.add('active');
        this.ui.endOverlay.classList.add('hidden'); // Hide congratulations initially
        
        const endCanvas = document.getElementById('end-canvas');
        endCanvas.width = window.innerWidth;
        endCanvas.height = window.innerHeight;
        
        this.engine.currentScene = new EndGameScene1(this.engine);
        this.currentScene = this.engine.currentScene;
    }

    startEndScene2() {
        this.engine.currentScene = new EndGameScene2(this.engine);
        this.currentScene = this.engine.currentScene;
    }

    closeBonusMsg() {
        this.ui.bonusSuccessMsg.classList.add('hidden');
        this.ui.bonusFailMsg.classList.add('hidden');
        
        // If failed, return to stage select to allow retrying
        if (this.currentScene && this.currentScene.failed) {
            this.ui.stageSelect.classList.remove('hidden');
            this.ui.stageSelect.className = 'screen active';
            this.showStageSelect(this.activeCharIdx);
        }
    }

    showEndOverlay() {
        this.ui.endOverlay.classList.remove('hidden');
    }

    resetGame() {
        location.reload();
    }
}

function updateScoreDisplay() {
    const scoreEl = document.getElementById('score-display');
    if (game && game.currentScene instanceof GameScene) {
        scoreEl.textContent = `Score: ${game.currentScene.player.score}`;
    } else {
        scoreEl.textContent = 'Score: 0';
    }
}

// Initialize
window.onload = () => {
    game = new Game();
    
    document.getElementById('restart-btn').onclick = () => game.resetGame();

    let cheatBuffer = '';
    window.addEventListener('keydown', (e) => {
        // Cheat code: type 'end' on intro screen to skip to end sequence
        if (game && game.ui.intro.classList.contains('active')) {
            cheatBuffer += e.key.toLowerCase();
            if (cheatBuffer.includes('end')) {
                cheatBuffer = '';
                game.startEndGame();
            }
            if (cheatBuffer.length > 10) cheatBuffer = cheatBuffer.slice(-5);
        }

        if (e.code === 'Space') {
            e.preventDefault();
            game.fireProjectile();
        }
        // Handle Enter key for mission complete popup
        if (game && e.code === 'Enter' && game.ui.missionComplete.classList.contains('active')) {
            e.preventDefault();
            game.ui.missionComplete.classList.remove('active');
            game.showCharSelect();
        }
    });
};
