const CHARACTERS = [
    { id: 'adriano', name: 'Adriano', location: 'Szeged', obj: 'Buy a csiga', weapon: 'Snails', target: 'Csiga', color: '#e67e22', emoji: '🧑🏻‍🍳', goalEmoji: '🐌', bg: '🏙️', enemyEmoji: '🛒', stages: [{ name: 'Main Mission', type: 'main' }, { name: 'Wizzair Login', type: 'bonus' }, { name: 'Demon Sacrifice', type: 'demon' }, { name: 'Honda Jazz', type: 'honda' }] },
    { id: 'pali', name: 'Pali', location: 'Forest', obj: 'Defend house', weapon: 'Spray', target: 'Wooden House', color: '#27ae60', emoji: '🧔🏻', goalEmoji: '🏠', bg: '🌲', enemyEmoji: '🐜', stages: [{ name: 'Main Mission', type: 'main' }] },
    { id: 'attis', name: 'Attis', location: 'Residential', obj: 'Reach flat', weapon: 'Clothing', target: 'Flat Door', color: '#8e44ad', emoji: '🧔🏽', goalEmoji: '🚪', bg: '🏘️', enemyEmoji: '👙', stages: [{ name: 'Main Mission', type: 'main' }] },
    { id: 'gyurka', name: 'Gyurka', location: 'Mercedes Factory', obj: 'Reach office', weapon: 'Wrenches', target: 'Office', color: '#2c3e50', emoji: '👨🏻‍🔧', goalEmoji: '💼', bg: '🏭', enemyEmoji: '👷', stages: [{ name: 'Main Mission', type: 'main' }] },
    { id: 'miki', name: 'Miki', location: 'Switzerland', obj: 'Reach garage', weapon: 'Banknotes', target: 'Garage', color: '#f1c40f', emoji: '🧑🏻‍💼', goalEmoji: '🏎️', bg: '🏔️', enemyEmoji: '🥃', stages: [{ name: 'Main Mission', type: 'main' }] },
    { id: 'sanyi', name: 'Sanyi', location: 'Server Room', obj: 'Reach mainframe', weapon: 'Binary', target: 'Mainframe', color: '#3498db', emoji: '👨🏻‍💻', goalEmoji: '💻', bg: '🖥️', enemyEmoji: '🤖', stages: [{ name: 'Main Mission', type: 'main' }] }
];

const DIFFICULTY = {
    beginner: { enemyCount: 3, projSpeed: 150, maxFiring: 1, enemySpeed: 120, fireDelay: 4 },
    intermediate: { enemyCount: 6, projSpeed: 450, maxFiring: 3, enemySpeed: 200, fireDelay: 2.5 },
    expert: { enemyCount: 7, projSpeed: 600, maxFiring: 4, enemySpeed: 300, fireDelay: 1.0 }
};

class IntroScene {
    constructor(engine) { this.engine = engine; }
    update(dt) {}
    draw(ctx) { ctx.fillStyle = '#222'; ctx.fillRect(0, 0, this.engine.width, this.engine.height); }
}

class Entity {
    constructor(x, y, w, h, color) {
        this.x = x; this.y = y; this.w = w; this.h = h;
        this.vx = 0; this.vy = 0;
        this.color = color;
        this.dead = false;
    }
    update(dt) {}
    draw(ctx, cam) {}
}

class Player extends Entity {
    constructor(x, y, charData, difficulty) {
        super(x, y, 72, 108, charData.color);
        this.charData = charData;
        this.speed = 320;
        this.facingRight = true;
        this.cooldown = 0;
        this.invincible = 0;
        this.score = 0;
        this.startPos = { x, y };
        
        // Death animation properties
        this.dying = false;
        this.deathTimer = 0;
        this.deathScale = 1;
        this.deathRotation = 0;
    }

    update(dt, keys) {
        if (this.invincible > 0 && !this.dying) {
            this.invincible -= dt;
        }

        // Handle death animation
        if (this.dying) {
            this.deathTimer -= dt;
            this.deathScale -= dt * 0.6;
            this.deathRotation += dt * 8;
            if (this.deathTimer <= 0) {
                this.dying = false;
                this.deathScale = 1;
                this.deathRotation = 0;
                this.x = this.startPos.x;
                this.y = this.startPos.y;
                this.invincible = 2.5;
            }
            return;
        }

        this.vx = 0;
        if (keys['KeyA'] || keys['ArrowLeft']) { this.vx = -this.speed; this.facingRight = false; }
        if (keys['KeyD'] || keys['ArrowRight']) { this.vx = this.speed; this.facingRight = true; }
        
        if (keys['KeyW'] || keys['ArrowUp']) this.vy = -this.speed * 0.8;
        else if (keys['KeyS'] || keys['ArrowDown']) this.vy = this.speed * 0.8;
        else this.vy = 0;

        this.x += this.vx * dt;
        this.y += this.vy * dt;
    }

    draw(ctx, cam) {
        const s = this.toScreen(cam);
        
        ctx.save();
        
        let xOff = 0;
        let tilt = 0;
        if (!this.dying && (this.vx !== 0 || this.vy !== 0)) {
            xOff = Math.sin(Date.now() / 60) * 3; // Walking jiggle left/right
            tilt = Math.sin(Date.now() / 120) * 0.15; // Tilt left/right when walking
        }

        if (this.dying) {
            ctx.translate(s.x + this.w / 2, s.y + this.h / 2);
            ctx.rotate(this.deathRotation);
            ctx.scale(this.deathScale, this.deathScale);
            ctx.globalAlpha = Math.max(0, this.deathTimer / 1.5);
        } else {
            ctx.translate(s.x + this.w / 2 + xOff, s.y + this.h / 2);
            ctx.rotate(tilt);
        }

        if (this.invincible > 0 && !this.dying && Math.floor(Date.now() / 100) % 2 === 0) {
             ctx.restore();
             return; // Skip drawing during blink
        }
        
        ctx.font = '72px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(this.charData.emoji, 0, 0);
        
        ctx.restore();
    }

    toScreen(cam) {
        return { x: this.x - cam.x, y: this.y - cam.y };
    }
}

class Enemy extends Entity {
    constructor(x, y, type) {
        super(x, y, 54, 54, '#c0392b');
        this.type = type;
        this.hp = 1;
        this.respawnTimer = 3;
        this.fireTimer = Math.random() * 2;
        this.canFire = false;
    }

    update(dt, player, difficulty, fireDisabled) {
        if (this.hp <= 0) {
            this.respawnTimer -= dt;
            if (this.respawnTimer <= 0) {
                // Respawn in visible area after 3 seconds
                const scene = game.currentScene;
                if (scene && scene.engine) {
                    const cam = scene.engine.camera;
                    this.x = cam.x + Math.random() * scene.engine.width;
                    this.y = cam.y + Math.random() * scene.engine.height;
                } else {
                    this.x = player.x + (Math.random() * 800 - 400);
                    this.y = player.y + (Math.random() * 200 - 100);
                }
                this.hp = 1;
                this.respawnTimer = 3; // Reset timer for next death
            }
            return;
        }

        // Simple AI: move towards player slowly
        const dx = player.x - this.x;
        const dy = player.y - this.y;
        const dist = Math.sqrt(dx*dx + dy*dy);
        
        if (dist > 0) {
            const diff = DIFFICULTY[difficulty];
            this.vx = (dx / dist) * diff.enemySpeed;
            this.vy = (dy / dist) * (diff.enemySpeed * 0.5);
        }

        this.x += this.vx * dt;
        this.y += this.vy * dt;

        // Firing logic
        if (dist < 450 && !fireDisabled) {
            this.fireTimer -= dt;
            if (this.fireTimer <= 0 && this.canFire) {
                this.fire(player);
                const diff = DIFFICULTY[difficulty];
                this.fireTimer = Math.random() * diff.fireDelay + (diff.fireDelay * 0.5);
            }
        }
    }

    fire(target) {
        const dx = target.x - this.x;
        const dy = target.y - this.y;
        const dist = Math.sqrt(dx*dx + dy*dy);
        game.currentScene.projectiles.push(new Projectile(this.x + this.w/2, this.y + this.h/2, (dx/dist)*DIFFICULTY[game.difficulty].projSpeed, (dy/dist)*DIFFICULTY[game.difficulty].projSpeed, 'enemy'));
    }

    draw(ctx, cam) {
        if (this.hp <= 0) return;
        const s = this.toScreen(cam);
        ctx.font = '54px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(this.enemyEmoji || '👾', s.x + this.w / 2, s.y + this.h / 2);
    }

    toScreen(cam) {
        return { x: this.x - cam.x, y: this.y - cam.y };
    }
}

class Projectile extends Entity {
    constructor(x, y, vx, vy, owner) {
        super(x, y, 12, 12, '#fff');
        this.vx = vx;
        this.vy = vy;
        this.owner = owner; // 'player' or 'enemy'
        this.life = 3.5; 
    }

    update(dt) {
        this.x += this.vx * dt;
        this.y += this.vy * dt;
        this.life -= dt;
        if (this.life <= 0) this.dead = true;
    }

    draw(ctx, cam) {
        const s = this.toScreen(cam);
        ctx.font = '16px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(this.owner === 'player' ? '🔥' : '💣', s.x + 6, s.y + 6);
    }

    toScreen(cam) {
        return { x: this.x - cam.x, y: this.y - cam.y };
    }
}

class Target extends Entity {
    constructor(x, y, charData) {
        super(x, y, 108, 144, '#2ecc71');
        this.charData = charData;
        this.pulse = 0;
    }

    update(dt) {
        this.pulse += dt * 3;
    }

    draw(ctx, cam) {
        const s = this.toScreen(cam);
        
        // Pulsating and fading animation (opacity ranges from 30% to 100%, lower max size)
        const pulse = Math.sin(Date.now() / 400) * 0.05;
        const alpha = 0.65 + Math.sin(Date.now() / 300) * 0.35;
        
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(s.x + this.w / 2, s.y + this.h / 2);
        
        // Scale font size for pulse effect instead of context scale to keep outline sharp
        const baseSize = 108;
        ctx.font = `${baseSize * (1 + pulse)}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        
        // Outline effect using shadow/glow
        ctx.shadowColor = 'rgba(0, 0, 0, 0.9)';
        ctx.shadowBlur = 12;
        ctx.fillText(this.charData.goalEmoji, 0, 0);
        ctx.shadowBlur = 0; // Reset shadow
        
        ctx.restore();
        
        // Label (moved higher)
        const labelY = s.y - 45;
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 16px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'alphabetic';
        ctx.fillText(this.charData.target, s.x + this.w / 2, labelY);

        // Pulsating arrow pointing to goal
        const arrowPulse = Math.sin(Date.now() / 300) * 0.5 + 0.5;
        ctx.globalAlpha = arrowPulse;
        ctx.font = '28px sans-serif';
        ctx.textBaseline = 'middle';
        ctx.fillText('⬇️', s.x + this.w / 2, labelY + 15);
        ctx.globalAlpha = 1.0; // Reset alpha
    }

    toScreen(cam) {
        return { x: this.x - cam.x, y: this.y - cam.y };
    }
}

class GameScene {
    disableMissionTrigger = false; // Flag to prevent automatic mission completion (used by BonusScene)

    constructor(engine, charIdx, difficulty) {
        this.engine = engine;
        this.char = CHARACTERS[charIdx];
        this.difficulty = difficulty;
        this.player = new Player(100, 450, this.char, difficulty);
        this.enemies = [];
        this.projectiles = [];
        this.target = null;
        this.levelWidth = 2200;
        this.levelHeight = 800;
        this.enemyFireDisabled = 0;
        this.missionTriggered = false;

        // Hint system initialization
        this.hintTimer = 5.0;
        this.nextHintTime = 3.0;
        this.currentHint = "Use Arrow Keys / WASD to move • Space to fire";
        this.hintOpacity = 0;
        this.currentHintIndex = 0;
        this.lastHintTime = Date.now();
        this.isFadingOut = false;
        
        const allHints = [
            "Collect items for bonus points!",
            "Watch your back!",
            "Use the environment to your advantage!",
            "Precision shooting is key!"
        ];
        const charSpecificHints = {
            'pali': ["Don't let the ants reach your house!", "The ants want to invade your home! Stop them!", "Spray those bugs away before they swarm!"],
            'gyurka': ["Repair the Mercedes before they do!", "Factory safety is priority #1!", "Wrenches are your best friend."],
            'miki': ["Swiss precision is key here!", "Watch out for falling cheese!", "Reach the garage safely!"],
            'sanyi': ["Hack the mainframe quickly!", "Don't let the robots catch you!", "Binary code is your weapon!"],
            'attis': ["The flat door is just ahead!", "Avoid the laundry obstacles!", "Find the right key to enter!"],
            'adriano': ["Buy a csiga before they're gone!", "Szeged streets are dangerous!", "Snails vs Shopping carts!"]
        };
        
        const charData = CHARACTERS[charIdx];
        // Show character-specific hints first, then general hints
        this.hints = (charSpecificHints[charData.id] || []).concat(allHints);

        this.initLevel();
    }

    initLevel() {
        for(let i=0; i<DIFFICULTY[this.difficulty].enemyCount; i++) {
            const enemy = new Enemy(500 + i*350, 350 + Math.random()*100, 'generic');
            enemy.enemyEmoji = this.char.enemyEmoji || '👾';
            this.enemies.push(enemy);
        }
        this.target = new Target(this.levelWidth - 200, 450, this.char);
        
        // Generate location-specific background objects with parallax layers
        this.bgObjects = [];
        let sceneryEmojis = [];
        switch(this.char.location) {
            case 'Forest': sceneryEmojis = ['🌲', '🍄', '🐿️', '🦉']; break;
            case 'Switzerland': sceneryEmojis = ['☁️', '⛰️', '🦅', '❄️']; break;
            case 'Szeged': sceneryEmojis = ['🏛️', '🚗', '☀️', '🌻']; break;
            case 'Residential': sceneryEmojis = ['🏠', '🌳', '🐈', '🚲']; break;
            case 'Mercedes Factory': sceneryEmojis = ['🏭', '⚙️', '🔧', '🚗']; break;
            case 'Server Room': sceneryEmojis = ['💾', '🖥️', '🔌', '💡']; break;
        }

        for(let i=0; i<60; i++) {
            this.bgObjects.push({
                x: Math.random() * this.levelWidth,
                y: 250 + Math.random() * 300,
                emoji: sceneryEmojis[Math.floor(Math.random() * sceneryEmojis.length)],
                scale: 0.4 + Math.random() * 0.8,
                layer: Math.random() < 0.5 ? 1 : 2
            });
        }
    }

    update(dt) {
        if (this.missionTriggered) return; // Stop all updates for this stage

        // Hint system logic
        if (this.hintTimer > 0) {
            this.hintTimer -= dt;
            this.currentHint = "Use Arrow Keys / WASD to move • Space to fire";
            this.hintOpacity = Math.min(1, this.hintOpacity + dt * 2);
        } else if (this.nextHintTime > 0) {
            this.nextHintTime -= dt;
            this.hintOpacity = Math.max(0, this.hintOpacity - dt * 0.5);
        } else {
            const now = Date.now();
            const elapsed = now - this.lastHintTime;
            
            if (elapsed > 4000) { // Show for 4s
                this.isFadingOut = true;
            }
            
            if (this.isFadingOut) {
                this.hintOpacity = Math.max(0, this.hintOpacity - dt * 2);
                if (this.hintOpacity <= 0) {
                    // Pick next hint
                    this.currentHintIndex = (this.currentHintIndex + 1) % this.hints.length;
                    this.currentHint = this.hints[this.currentHintIndex];
                    this.lastHintTime = now;
                    this.isFadingOut = false;
                    this.hintOpacity = 0; // Start fading in
                }
            } else {
                this.hintOpacity = Math.min(1, this.hintOpacity + dt * 3); // Fade in quickly
            }
        }

        const hintEl = document.getElementById('game-hints');
        if (hintEl) {
            hintEl.textContent = this.currentHint;
            hintEl.style.opacity = this.hintOpacity;
            // Hide the box when there's no text or opacity is 0 to prevent empty dark box
            hintEl.style.display = this.hintOpacity > 0 ? 'block' : 'none';
        }
        
        const prevX = this.player.x;
        const prevY = this.player.y;
        
        this.player.update(dt, this.engine.keys);
        
        // Ground collision (allow moving down to ~85% of visible screen height)
        const groundY = this.engine.camera.y + this.engine.height * 0.85;
        if (this.player.y > groundY) {
            this.player.y = groundY;
            this.player.vy = 0;
        }

        // Enemy collision blocking
        for (let e of this.enemies) {
            if (e.hp <= 0) continue;
            if (this.engine.checkCollision(this.player, e)) {
                const dx = this.player.x - e.x;
                const dy = this.player.y - e.y;
                if (Math.abs(dx) > Math.abs(dy)) {
                    this.player.x = dx > 0 ? e.x + e.w : e.x - this.player.w;
                } else {
                    this.player.y = dy > 0 ? e.y + e.h : e.y - this.player.h;
                }
            }
        }

        // Clamp player within visible screen bounds to prevent enemies from pushing them off-screen
        const cam = this.engine.camera;
        const boundX = 15;
        const boundY = 15;
        if (this.player.x < cam.x + boundX) this.player.x = cam.x + boundX;
        if (this.player.x > cam.x + this.engine.width - boundX) this.player.x = cam.x + this.engine.width - boundX;
        if (this.player.y < cam.y + boundY) this.player.y = cam.y + boundY;

        // Update enemies
        let firingCount = 0;
        for (let e of this.enemies) {
            e.canFire = firingCount < DIFFICULTY[this.difficulty].maxFiring && this.enemyFireDisabled <= 0;
            e.update(dt, this.player, this.difficulty, this.enemyFireDisabled > 0);
            if (e.fireTimer < 2.5 && e.canFire) firingCount++;
        }
        if (this.enemyFireDisabled > 0) this.enemyFireDisabled -= dt;

        // Update projectiles
        for (let i = this.projectiles.length - 1; i >= 0; i--) {
            let p = this.projectiles[i];
            p.update(dt);
            
            if (p.owner === 'player') {
                for (let e of this.enemies) {
                    if (e.hp > 0 && this.engine.checkCollision(p, e)) {
                        e.hp = 0;
                        p.dead = true;
                        this.player.score++;
                        updateScoreDisplay();
                        break;
                    }
                }
            } else {
                if (this.player.invincible <= 0 && this.engine.checkCollision(p, this.player)) {
                    this.handlePlayerHit();
                    p.dead = true;
                }
            }

            // Remove out of bounds or expired
            const s = p.toScreen(this.engine.camera);
            if (s.x < -50 || s.x > this.engine.width + 50 || s.y < -50 || s.y > this.engine.height + 50 || p.dead) {
                this.projectiles.splice(i, 1);
            }
        }

        // Check target collision
        if (!this.missionTriggered && !this.disableMissionTrigger && this.engine.checkCollision(this.player, this.target)) {
            this.missionTriggered = true;
            game.missionComplete();
        }

        this.engine.updateCamera(this.player, this.levelWidth, this.levelHeight);
    }

    handlePlayerHit() {
        this.player.invincible = 2;
        this.player.x = this.player.startPos.x;
        this.player.y = this.player.startPos.y;
        this.enemyFireDisabled = 3; // Disable enemy firing for 3s
    }

    draw(ctx) {
        // Dynamic background based on location type (outdoor vs indoor)
        let bgGradient = ctx.createLinearGradient(0, 0, 0, this.engine.height);
        const loc = this.char.location;
        
        if (['Forest', 'Switzerland', 'Residential'].includes(loc)) {
            // Outdoor: sky to ground
            switch(loc) {
                case 'Forest': bgGradient.addColorStop(0, '#87CEEB'); bgGradient.addColorStop(1, '#228B22'); break;
                case 'Switzerland': bgGradient.addColorStop(0, '#4a90e2'); bgGradient.addColorStop(1, '#f0f8ff'); break;
                case 'Residential': bgGradient.addColorStop(0, '#b0c4de'); bgGradient.addColorStop(1, '#d2b48c'); break;
            }
        } else {
            // Indoor: top to bottom gradient
            switch(loc) {
                case 'Szeged': bgGradient.addColorStop(0, '#d4c5b0'); bgGradient.addColorStop(1, '#a89f91'); break;
                case 'Mercedes Factory': bgGradient.addColorStop(0, '#2f353a'); bgGradient.addColorStop(1, '#1a1e22'); break;
                case 'Server Room': bgGradient.addColorStop(0, '#0b0f19'); bgGradient.addColorStop(1, '#05070a'); break;
            }
        }
        
        ctx.fillStyle = bgGradient;
        ctx.fillRect(0, 0, this.engine.width, this.engine.height);

        // Scenery based on location
        let sceneryEmojis = [];
        switch(this.char.location) {
            case 'Forest': sceneryEmojis = ['🌲', '🍄', '🐿️', '🦉']; break;
            case 'Switzerland': sceneryEmojis = ['☁️', '⛰️', '🦅', '❄️']; break;
            case 'Szeged': sceneryEmojis = ['🏛️', '🚗', '☀️', '🌻']; break;
            case 'Residential': sceneryEmojis = ['🏠', '🌳', '🐈', '🚲']; break;
            case 'Mercedes Factory': sceneryEmojis = ['🏭', '⚙️', '🔧', '🚗']; break;
            case 'Server Room': sceneryEmojis = ['💾', '🖥️', '🔌', '💡']; break;
        }

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        
        // Draw location-specific base background
        for(let i=0; i<this.levelWidth; i+=400) {
            const s = this.toScreen(i, 500);
            if (s.x > -100 && s.x < this.engine.width + 100) {
                ctx.font = '60px sans-serif';
                ctx.globalAlpha = 0.3;
                ctx.fillText(sceneryEmojis[0], s.x + 90, s.y + 150);
            }
        }
        
        // Draw random far-background objects with parallax
        for (let obj of this.bgObjects) {
            const parallax = obj.layer === 1 ? 0.3 : 0.6;
            const sX = obj.x - (this.engine.camera.x * parallax);
            if (sX > -100 && sX < this.engine.width + 100) {
                ctx.font = `${40 * obj.scale}px sans-serif`;
                ctx.globalAlpha = obj.layer === 1 ? 0.4 : 0.7;
                ctx.fillText(obj.emoji, sX, obj.y - (this.engine.camera.y * parallax));
            }
        }
        ctx.globalAlpha = 1.0;

        this.target.draw(ctx, this.engine.camera);
        
        for (let e of this.enemies) e.draw(ctx, this.engine.camera);
        for (let p of this.projectiles) p.draw(ctx, this.engine.camera);
        this.player.draw(ctx, this.engine.camera);
    }
    
    toScreen(x, y) {
        return { x: x - this.engine.camera.x, y: y - this.engine.camera.y };
    }
}

class BonusScene extends GameScene {
    constructor(engine, charIdx, difficulty) {
        super(engine, charIdx, difficulty);
        this.disableMissionTrigger = true; // Prevent parent from triggering mission complete on target collision
        this.failed = false;
        this.succeeded = false;
        this.fadeAlpha = 0;
        this.bgPlaneX = -400;
        this.failMsgShown = false; // Initialize flag for fail message
        
        // Flight related hints for bonus scene
        this.hints = [
            "Watch out for turbulence!",
            "Fasten your seatbelt!",
            "Keep an eye on the boarding gate!",
            "Don't forget your passport!",
            "WizzAir: Fly More For Less!"
        ];
        
        // Set timer duration based on difficulty
        const timerDurations = { beginner: 30, intermediate: 25, expert: 15 };
        this.timer = timerDurations[difficulty] || 30;
        
        // Default messages for bonus scenes
        this.stageName = "Wizzair Login";
        this.successMsg = "✅ Successfully reset password & booked flight!";
        this.failMsg = "❌ Failed to reset password. Flight missed!";
        
        if (typeof this.initBonusLevel === 'function') {
            this.initBonusLevel();
        }
    }

    initBonusLevel() {
        // Override target to laptop
        this.target = new Target(1800, 450, { goalEmoji: '💻', target: 'Laptop' });
        
        // Generate flight attendants
        this.enemies = [];
        for(let i=0; i<6; i++) {
            const enemy = new Enemy(400 + i*300, 350 + Math.random()*100, 'attendant');
            enemy.enemyEmoji = '👩‍✈️';
            enemy.hp = 2;
            this.enemies.push(enemy);
        }

        // Background plane config
        this.bgPlaneX = this.engine.width - 200;
        this.bgPlaneY = 150;
    }

    update(dt) {
        // Handle failed state first so we can show the message before stopping updates
        if (this.failed) {
            this.fadeAlpha = Math.min(1, this.fadeAlpha + dt * 0.8);
            this.bgPlaneX += 300 * dt; // Plane takes off
            
            if (!this.failMsgShown && this.fadeAlpha >= 1) {
                this.failMsgShown = true;
                const msgEl = document.getElementById('bonus-fail-msg');
                if (msgEl) {
                    msgEl.classList.remove('hidden');
                    msgEl.textContent = this.failMsg || "❌ Failed to reset password. Flight missed!";
                    
                    // Auto-hide after 3 seconds and show retry/leave UI
                    setTimeout(() => {
                        if (msgEl) msgEl.classList.add('hidden');
                        game.closeBonusMsg();
                    }, 3000);
                }
            }
            this.engine.updateCamera(this.player, this.levelWidth, this.levelHeight);
            return;
        }

        // Stop updates on success or mission trigger
        if (this.missionTriggered || this.succeeded) return;

        // Run normal game updates (hints, player, enemies, projectiles)
        super.update(dt);

        this.timer -= dt;
        
        // Update timer display
        const timerEl = document.getElementById('bonus-timer');
        if (timerEl) {
            timerEl.textContent = `Time: ${Math.max(0, Math.ceil(this.timer))}s`;
            timerEl.style.color = this.timer < 10 ? '#ef4444' : '#fff';
        }

        if (this.timer <= 0) {
            this.failed = true;
            return; // Let next frame handle the fail state
        }
        
        // Check success condition
        if (this.engine.checkCollision(this.player, this.target)) {
            this.succeeded = true;
            const msgEl = document.getElementById('bonus-success-msg');
            if (msgEl) {
                msgEl.classList.remove('hidden');
                msgEl.textContent = this.successMsg || "✅ Successfully reset password & booked flight!";
            }
            setTimeout(() => {
                if (msgEl) msgEl.classList.add('hidden');
                game.missionComplete(true, this.successMsg, this.stageName);
            }, 3000);
        } else {
            this.bgPlaneX -= 20 * dt; // Move plane slowly left when not failed
        }

        this.engine.updateCamera(this.player, this.levelWidth, this.levelHeight);
    }

    draw(ctx) {
        // Custom background for bonus scene (Sky & Ground)
        const grad = ctx.createLinearGradient(0, 0, 0, this.engine.height);
        grad.addColorStop(0, '#87CEEB');
        grad.addColorStop(1, '#e5e7eb');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, this.engine.width, this.engine.height);

        // Giant plane in distance (ensure it's visible and moves slowly)
        if (!this.failed || this.fadeAlpha < 1) {
            const planeAlpha = this.failed ? (1 - this.fadeAlpha) : Math.max(0.3, 1 - (Math.abs(this.bgPlaneX) / this.engine.width));
            ctx.globalAlpha = planeAlpha;
            const drawX = Math.max(-300, this.bgPlaneX);
            
            // WizzAir text above plane
            if (!this.failed || this.fadeAlpha < 0.5) {
                ctx.font = 'bold 48px sans-serif';
                ctx.fillStyle = '#ff6b00';
                ctx.textAlign = 'center';
                ctx.fillText('WizzAir', drawX, this.bgPlaneY - 120);
            }

            ctx.font = '250px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('✈️', drawX, this.bgPlaneY);
            ctx.globalAlpha = 1;
        }

        // Adriano bonus: add flight related background elements (clouds)
        if (this.char.id === 'adriano') {
            ctx.globalAlpha = 0.5;
            ctx.font = '60px sans-serif';
            for(let i=0; i<8; i++) {
                const cloudX = ((Date.now() / 100 + i * 350) % (this.engine.width + 400)) - 200;
                ctx.fillText('☁️', cloudX, 120 + Math.sin(i * 1.5) * 60);
            }
            ctx.globalAlpha = 1.0;
        }

        // Draw game entities
        this.target.draw(ctx, this.engine.camera);
        for (let e of this.enemies) e.draw(ctx, this.engine.camera);
        for (let p of this.projectiles) p.draw(ctx, this.engine.camera);
        this.player.draw(ctx, this.engine.camera);

        // Apply grayscale overlay on fail
        if (this.failed && this.fadeAlpha > 0) {
            ctx.fillStyle = `rgba(100, 100, 100, ${this.fadeAlpha * 0.6})`;
            ctx.fillRect(0, 0, this.engine.width, this.engine.height);
        }

        // Update camera as usual
        this.engine.updateCamera(this.player, this.levelWidth, this.levelHeight);
    }
}

class DemonBonusScene extends BonusScene {
    constructor(engine, charIdx, difficulty) {
        super(engine, charIdx, difficulty);
        this.stageName = "Demon Sacrifice";
        this.successMsg = "✅ You successfully closed the demon circle!";
        this.failMsg = "❌ Mission failed, the demon circle is open, prepare for a demon invasion led by Verona the head demon.";
        this.demonShouts = ["I hate everything about you", "Your soul is mine!", "Sacrifice more!", "Verona commands you!"];
        this.initBonusLevel();
        this.activeShouts = [];
    }

    initBonusLevel() {
        // Override target to Demon Circle
        this.target = new Target(1800, 450, { goalEmoji: '🕳️', target: 'Demon Circle' });
        
        // Generate demon enemies
        this.enemies = [];
        const enemyEmojis = ['👿', '😈', '👻'];
        for(let i=0; i<6; i++) {
            const enemy = new Enemy(400 + i*300, 350 + Math.random()*100, 'demon');
            enemy.enemyEmoji = enemyEmojis[i % 3];
            enemy.hp = 2;
            this.enemies.push(enemy);
        }

        // Hint system for demon scene
        this.hints = [
            "Avoid the demons!",
            "Reach the circle before time runs out!",
            "Verona is watching you...",
            "Sacrifice to survive!"
        ];
    }

    update(dt) {
        super.update(dt);
        
        const now = Date.now() / 1000;
        // Clean up old shouts (keep for 3 seconds total)
        for (let i = this.activeShouts.length - 1; i >= 0; i--) {
            if (now - this.activeShouts[i].startTime > 3) {
                this.activeShouts.splice(i, 1);
            }
        }
        
        // Spawn shouts on alive enemies occasionally
        for (let e of this.enemies) {
            if (e.hp > 0 && Math.random() < 0.005) {
                const s = e.toScreen(this.engine.camera);
                this.activeShouts.push({ x: s.x + 30, y: s.y - 20, text: this.demonShouts[Math.floor(Math.random() * this.demonShouts.length)], startTime: now });
            }
        }
    }

    draw(ctx) {
        // Indoor background: flat room with windows, paintings, lamps, sofa, table, kitchen
        const grad = ctx.createLinearGradient(0, 0, 0, this.engine.height);
        grad.addColorStop(0, '#1a1a2e');
        grad.addColorStop(0.5, '#16213e');
        grad.addColorStop(1, '#0f3460');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, this.engine.width, this.engine.height);

        // Draw room elements (parallax/static)
        ctx.font = '80px sans-serif';
        ctx.textAlign = 'center';
        const camX = this.engine.camera.x;
        
        // Windows
        for(let i=0; i<4; i++) {
            let wx = 300 + i * 500 - (camX * 0.3) % 500;
            ctx.fillText('🪟', wx, 200);
        }
        // Paintings
        for(let i=0; i<4; i++) {
            let px = 450 + i * 500 - (camX * 0.3) % 500;
            ctx.fillText('🖼️', px, 250);
        }
        // Lamps
        for(let i=0; i<4; i++) {
            let lx = 500 + i * 500 - (camX * 0.3) % 500;
            ctx.font = '60px sans-serif';
            ctx.fillText('💡', lx, 120);
            ctx.font = '80px sans-serif';
        }
        // Sofa & Table
        ctx.font = '90px sans-serif';
        ctx.fillText('🛋️', 600 - (camX * 0.5) % 500, 550);
        ctx.fillText('🍽️', 1200 - (camX * 0.5) % 500, 550);
        ctx.fillText('🍳', 1800 - (camX * 0.5) % 500, 550);

        // Ground/Floor pattern
        ctx.fillStyle = '#2a2a4a';
        ctx.fillRect(0, 600, this.engine.width, this.engine.height - 600);

        // Draw active shouts with fade out (visible for 2s, fades over next 1s)
        ctx.globalAlpha = 1.0;
        const now = Date.now() / 1000;
        for (let shout of this.activeShouts) {
            let alpha = 1;
            const elapsed = now - shout.startTime;
            if (elapsed > 2) {
                alpha = Math.max(0, 1 - (elapsed - 2));
            }
            ctx.globalAlpha = alpha;
            ctx.font = '20px sans-serif';
            ctx.fillStyle = '#ff4444';
            ctx.fillText(shout.text, shout.x, shout.y);
        }
        
        // Draw game entities
        this.target.draw(ctx, this.engine.camera);
        for (let e of this.enemies) {
            e.draw(ctx, this.engine.camera);
        }
        for (let p of this.projectiles) p.draw(ctx, this.engine.camera);
        this.player.draw(ctx, this.engine.camera);
    }
}


class HondaBonusScene extends BonusScene {
    constructor(engine, charIdx, difficulty) {
        super(engine, charIdx, difficulty);
        this.stageName = "Honda Jazz";
        this.successMsg = "✅ You bought your dream Honda Jazz 1.4 Executive! Now it's time to party like it's 2008!";
        this.failMsg = "❌ Failed to buy the Honda Jazz. The Fiat Bravo is sad... and so are you.";
        
        // Funny hints about switching to the Honda
        this.hints = [
            "The Honda Jazz is only 18 years old too, but it's a classic!",
            "Time to say goodbye to that old Fiat Bravo...",
            "1.4 Executive trim — the sweet spot of reliability and style!",
            "Your Fiat Bravo served you well... until it didn't.",
            "Honda Jazz: because your Fiat needs early retirement!",
            "Switching to Honda: even 18-year-olds can be cool!",
            "Don't worry, the Honda has more trunk space than your excuses.",
            "The Honda Jazz doesn't need a tow truck. Unlike certain cars...",
            "Executive trim means leather seats! Your Fiat never had that.",
            "Your Fiat Bravo is about to become a very expensive lawn ornament.",
            "Honda Jazz 1.4: sips fuel like it was trained for it.",
            "That Fiat's exhaust has more holes than your savings plan.",
            "The Honda still starts on the first try. Unlike your Fiat.",
            "18 years old and running better than your Fiat ever did!",
            "Time to upgrade from 'it runs' to 'it runs well!'"
        ];
        
        // Timer inherits from BonusScene: 30s beginner, 25s intermediate, 15s expert
        
        // Fiat Bravo config — left side, background, distance
        this.fiatX = -300;
        this.fiatY = 200;
        this.fiatText = "Fiat Bravo you served me well but it's time to move on";
    }

    initBonusLevel() {
        // Load Honda Jazz image
        this.hondaImage = null;
        this.hondaImageLoaded = false;
        const img = new Image();
        // Note: crossOrigin removed to avoid CORS issues with local files
        img.onload = () => {
            console.log('✅ Honda Jazz image loaded successfully:', img.width, 'x', img.height);
            this.hondaImage = img;
            this.hondaImageLoaded = true;
            // Add a visible debug message on canvas if it loads
            const msg = document.createElement('div');
            msg.style.position = 'absolute';
            msg.style.top = '10px';
            msg.style.right = '10px';
            msg.style.color = 'green';
            msg.style.fontSize = '20px';
            msg.style.fontWeight = 'bold';
            msg.style.zIndex = '9999';
            msg.textContent = '✅ Image Loaded!';
            document.body.appendChild(msg);
        };
        img.onerror = (err) => {
            console.error('❌ Honda Jazz image failed to load. Check path or CORS:', err);
            this.hondaImageLoaded = false;
            // Add a visible debug message on canvas if it fails
            const msg = document.createElement('div');
            msg.style.position = 'absolute';
            msg.style.top = '10px';
            msg.style.left = '10px';
            msg.style.color = 'red';
            msg.style.fontSize = '20px';
            msg.style.fontWeight = 'bold';
            msg.style.zIndex = '9999';
            msg.textContent = '❌ Image Failed to Load!';
            document.body.appendChild(msg);
        };
        img.src = './images/honda-jazz.jpg';

        // Override target to Honda Jazz car
        this.target = new Target(1800, 450, { goalEmoji: '🚗', target: 'Honda Jazz 1.4 Executive' });
        // Update hitbox size to match the car image (roughly 200x150) so collision works correctly
        this.target.w = 200;
        this.target.h = 150;
        
        // Generate card dealer and cyclist enemies
        this.enemies = [];
        const enemyEmojis = ['🃏', '🚴']; // card dealers and cyclists
        for(let i = 0; i < 8; i++) {
            const enemy = new Enemy(400 + i * 250, 350 + Math.random() * 100, 'honda');
            enemy.enemyEmoji = enemyEmojis[i % 2];
            enemy.hp = 2;
            this.enemies.push(enemy);
        }

        // Background road/ground elements for car theme
        this.bgRoadMarkers = [];
        for(let i = 0; i < 20; i++) {
            this.bgRoadMarkers.push({
                x: i * 300,
                y: 580,
                emoji: ['🛣️', '🏁', '⛽'][i % 3],
                scale: 0.6 + Math.random() * 0.3
            });
        }
    }

    update(dt) {
        // Handle failed state
        if (this.failed) {
            this.fadeAlpha = Math.min(1, this.fadeAlpha + dt * 0.8);
            
            // Fiat drives away slowly when failed
            this.fiatX += 150 * dt;
            
            if (!this.failMsgShown && this.fadeAlpha >= 1) {
                this.failMsgShown = true;
                const msgEl = document.getElementById('bonus-fail-msg');
                if (msgEl) {
                    msgEl.classList.remove('hidden');
                    msgEl.textContent = this.failMsg || "❌ Failed to buy the Honda Jazz!";
                    setTimeout(() => {
                        if (msgEl) msgEl.classList.add('hidden');
                        game.closeBonusMsg();
                    }, 3000);
                }
            }
            this.engine.updateCamera(this.player, this.levelWidth, this.levelHeight);
            return;
        }

        // Stop updates on success or mission trigger
        if (this.missionTriggered || this.succeeded) return;

        // Run normal game updates (hints, player, enemies, projectiles)
        super.update(dt);

        this.timer -= dt;
        
        // Update timer display
        const timerEl = document.getElementById('bonus-timer');
        if (timerEl) {
            timerEl.textContent = `Time: ${Math.max(0, Math.ceil(this.timer))}s`;
            timerEl.style.color = this.timer < 10 ? '#ef4444' : '#fff';
        }

        if (this.timer <= 0) {
            this.failed = true;
            return;
        }
        
        // Check success condition
        if (this.engine.checkCollision(this.player, this.target)) {
            this.succeeded = true;
            const msgEl = document.getElementById('bonus-success-msg');
            if (msgEl) {
                msgEl.classList.remove('hidden');
                msgEl.textContent = this.successMsg || "✅ You bought your dream Honda Jazz!";
            }
            setTimeout(() => {
                if (msgEl) msgEl.classList.add('hidden');
                game.missionComplete(true, this.successMsg, this.stageName);
            }, 3000);
        }

        this.engine.updateCamera(this.player, this.levelWidth, this.levelHeight);
    }

    draw(ctx) {
        // Urban Szeged background — city street with buildings
        const grad = ctx.createLinearGradient(0, 0, 0, this.engine.height);
        grad.addColorStop(0, '#87CEEB');
        grad.addColorStop(0.6, '#b0c4de');
        grad.addColorStop(1, '#8B7355');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, this.engine.width, this.engine.height);

        // Buildings in the background (parallax)
        const camX = this.engine.camera.x;
        ctx.font = '70px sans-serif';
        ctx.textAlign = 'center';
        for(let i = 0; i < 6; i++) {
            let bx = 200 + i * 500 - (camX * 0.3) % 500;
            ctx.globalAlpha = 0.4;
            ctx.fillText('🏢', bx, 300);
        }
        for(let i = 0; i < 6; i++) {
            let bx = 100 + i * 500 - (camX * 0.2) % 500;
            ctx.globalAlpha = 0.3;
            ctx.fillText('🏪', bx, 400);
        }
        ctx.globalAlpha = 1.0;

        // Road surface
        ctx.fillStyle = '#555';
        ctx.fillRect(0, 600, this.engine.width, this.engine.height - 600);
        
        // Road markings (dashed line)
        ctx.fillStyle = '#fff';
        for(let i = 0; i < 30; i++) {
            let mx = i * 200 - (camX * 0.8) % 200;
            if (mx > -50 && mx < this.engine.width + 50) {
                ctx.fillRect(mx, 640, 80, 6);
            }
        }

        // Fiat Bravo on the left side — background, in the distance
        const fiatScreenX = this.fiatX - (camX * 0.15); // slow parallax
        if (!this.failed || this.fadeAlpha < 1) {
            const fiatAlpha = this.failed ? Math.max(0, 1 - this.fadeAlpha) : 0.6;
            ctx.globalAlpha = fiatAlpha;
            
            // Text above the Fiat Bravo
            ctx.font = 'bold 18px sans-serif';
            ctx.fillStyle = '#333';
            ctx.textAlign = 'center';
            ctx.fillText(this.fiatText, fiatScreenX + 40, this.fiatY - 50);
            
            // Draw the Fiat Bravo car (left side facing right)
            ctx.font = '120px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('🚙', fiatScreenX + 40, this.fiatY + 30);
            
            ctx.globalAlpha = 1.0;
        }

        // Road marker emojis scrolling by
        ctx.font = '40px sans-serif';
        for (let m of this.bgRoadMarkers) {
            let mx = m.x - (camX * 0.7) % 300;
            if (mx > -50 && mx < this.engine.width + 50) {
                ctx.globalAlpha = 0.5;
                ctx.fillText(m.emoji, mx, m.y);
            }
        }
        ctx.globalAlpha = 1.0;

        // Draw game entities (skip target emoji if image is loaded)
        if (!this.hondaImageLoaded) {
            this.target.draw(ctx, this.engine.camera);
        }
        
        for (let e of this.enemies) e.draw(ctx, this.engine.camera);
        for (let p of this.projectiles) p.draw(ctx, this.engine.camera);
        this.player.draw(ctx, this.engine.camera);

        // Draw Honda Jazz car image at target position if loaded (ON TOP)
        if (this.hondaImageLoaded && this.hondaImage) {
            const tCamX = this.engine.camera.x;
            const tCamY = this.engine.camera.y;
            const screenX = this.target.x - tCamX;
            const screenY = this.target.y - tCamY;
            
            // Scale to fit nicely — roughly 200px wide
            const scale = 200 / this.hondaImage.width;
            let drawW = this.hondaImage.width * scale;
            let drawH = this.hondaImage.height * scale;
            
            // Pulsation effect (similar to the emoji)
            const pulse = Math.sin(Date.now() / 400) * 0.05 + 1; // +/- 5%
            drawW *= pulse;
            drawH *= pulse;

            ctx.drawImage(this.hondaImage, screenX - drawW/2, screenY - drawH/2, drawW, drawH);
        }

        // Apply grayscale overlay on fail
        if (this.failed && this.fadeAlpha > 0) {
            ctx.fillStyle = `rgba(100, 100, 100, ${this.fadeAlpha * 0.6})`;
            ctx.fillRect(0, 0, this.engine.width, this.engine.height);
        }

        // Update camera as usual
        this.engine.updateCamera(this.player, this.levelWidth, this.levelHeight);
    }
}

class EndGameScene1 {
    constructor(engine) {
        this.engine = engine;
        this.endCanvas = document.getElementById('end-canvas');
        this.ctx = this.endCanvas.getContext('2d');
        
        // Characters arrive one by one
        this.chars = CHARACTERS.map((c, i) => ({ 
            ...c, 
            x: -150 - (i * 80), 
            y: 450, 
            targetX: (this.endCanvas.width / 2) + ((i - 2.5) * 60),
            entered: false,
            delay: i * 1.5 // stagger arrival
        }));
        this.time = 0;
        this.transitioning = false;
    }

    update(dt) {
        if (this.transitioning) return;
        this.time += dt;
        
        let allEntered = true;
        for (let ch of this.chars) {
            if (ch.delay > 0) {
                ch.delay -= dt;
                allEntered = false;
                continue;
            }
            if (!ch.entered && ch.x < ch.targetX) {
                ch.x += 150 * dt;
                allEntered = false;
            } else if (ch.x >= ch.targetX) {
                ch.entered = true;
            }
        }

        if (allEntered) {
            this.transitioning = true;
            setTimeout(() => game.startEndScene2(), 1000);
        }
    }

    draw(ctx) {
        // Always use the dedicated end canvas context to ensure correct layering/z-index
        const c = this.ctx;
        // Sky/Background gradient
        const grad = c.createLinearGradient(0, 0, 0, this.endCanvas.height);
        grad.addColorStop(0, '#1e293b');
        grad.addColorStop(1, '#0f172a');
        c.fillStyle = grad;
        c.fillRect(0, 0, this.endCanvas.width, this.endCanvas.height);

        // Pub building
        c.font = '80px sans-serif';
        c.textAlign = 'center';
        c.fillText('🏢', this.endCanvas.width / 2, 350);
        
        c.fillStyle = '#f59e0b';
        c.font = 'bold 42px sans-serif';
        c.fillText('Trabant', this.endCanvas.width / 2, 460);

        // Ground
        c.fillStyle = '#334155';
        c.fillRect(0, 480, this.endCanvas.width, this.endCanvas.height - 480);

        // Characters walking in
        for (let ch of this.chars) {
            if (ch.delay > 0 || ch.entered) continue;
            
            // Walking animation (bobbing)
            const bob = Math.sin(Date.now() / 100) * 3;
            c.font = '50px sans-serif';
            c.textAlign = 'center';
            c.fillText(ch.emoji, ch.x, ch.y + bob);
        }
    }
}

class EndGameScene2 {
    constructor(engine) {
        this.engine = engine;
        this.endCanvas = document.getElementById('end-canvas');
        this.ctx = this.endCanvas.getContext('2d');
        
        // Background animations (women chatting/drinking emojis floating around)
        this.bgEmojis = [];
        for(let i=0; i<15; i++) {
            this.bgEmojis.push({
                x: Math.random() * this.endCanvas.width,
                y: Math.random() * this.endCanvas.height,
                emoji: ['👩', '🍷', '💬'][Math.floor(Math.random()*3)],
                speedX: (Math.random() - 0.5) * 20,
                speedY: (Math.random() - 0.5) * 10,
                scale: 0.5 + Math.random() * 0.5
            });
        }

        // Trigger congratulations after a short delay
        setTimeout(() => game.showEndOverlay(), 3000);
    }

    update(dt) {
        for (let e of this.bgEmojis) {
            e.x += e.speedX;
            e.y += e.speedY;
            if (e.x < 0) e.x = this.endCanvas.width;
            if (e.x > this.endCanvas.width) e.x = 0;
            if (e.y < 0) e.y = this.endCanvas.height;
            if (e.y > this.endCanvas.height) e.y = 0;
        }
    }

    draw(ctx) {
        // Always use the dedicated end canvas context to ensure correct layering/z-index
        const c = this.ctx;
        // Interior gradient
        const grad = c.createLinearGradient(0, 0, 0, this.endCanvas.height);
        grad.addColorStop(0, '#2d1b0e');
        grad.addColorStop(1, '#1a0f05');
        c.fillStyle = grad;
        c.fillRect(0, 0, this.endCanvas.width, this.endCanvas.height);

        // Ambient background emojis
        for (let e of this.bgEmojis) {
            c.font = `${30 * e.scale}px sans-serif`;
            c.textAlign = 'center';
            c.globalAlpha = 0.4;
            c.fillText(e.emoji, e.x, e.y);
        }
        c.globalAlpha = 1.0;

        // Table
        c.font = '90px sans-serif';
        c.textAlign = 'center';
        c.fillText('🍽️', this.endCanvas.width/2, 380);

        // Characters around table
        CHARACTERS.forEach((charData, i) => {
            const angle = (i / 6) * Math.PI * 2;
            const cx = this.endCanvas.width/2 + Math.cos(angle) * 160 - 25;
            const cy = 420 + Math.sin(angle) * 70;
            c.font = '45px sans-serif';
            c.textAlign = 'center';
            // Add slight bobbing animation
            const bob = Math.sin(Date.now() / 300 + i) * 2;
            c.fillText(charData.emoji, cx, cy + bob);
        });

        // Jägermeister bottles on table
        c.font = '30px sans-serif';
        for(let i=0; i<4; i++) {
            const bx = this.endCanvas.width/2 - 60 + i*40;
            c.fillText('🍾', bx, 450);
        }
    }
}
