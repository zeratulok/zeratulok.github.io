// CSIGA Game Engine
class GameEngine {
    constructor() {
        this.canvas = document.getElementById('game-canvas');
        this.ctx = this.canvas.getContext('2d');
        this.width = this.canvas.width;
        this.height = this.canvas.height;
        
        this.activeCharacter = null;
        this.difficulty = 'beginner';
        this.missionsCompleted = [];
        this.score = 0;
        this.gameState = 'intro'; // intro, playing, paused, mission, end
        this.lastTime = 0;
        
        this.camera = { x: 0, y: 0 };
        this.keys = {};
        this.mouse = { x: 0, y: 0, clicked: false };
        
        this.gameObjects = [];
        this.enemies = [];
        this.projectiles = [];
        this.backgroundObjects = [];
        this.targets = [];
        
        this.player = null;
        
        this.initInput();
        this.initGameLoop();
    }
    
    initInput() {
        document.addEventListener('keydown', (e) => {
            this.keys[e.code] = true;
            if (e.code === 'Space') {
                this.player?.attack();
            }
        });
        
        document.addEventListener('keyup', (e) => {
            this.keys[e.code] = false;
        });
        
        // Mobile controls
        this.setupMobileControls();
    }
    
    setupMobileControls() {
        const mobileControls = document.getElementById('mobile-controls');
        if (!mobileControls) return;
        
        const setupButton = (id, action) => {
            const btn = document.getElementById(id);
            if (!btn) return;
            
            const handleStart = (e) => {
                e.preventDefault();
                this.keys[action] = true;
            };
            
            const handleEnd = (e) => {
                e.preventDefault();
                this.keys[action] = false;
            };
            
            btn.addEventListener('mousedown', handleStart);
            btn.addEventListener('touchstart', handleStart);
            btn.addEventListener('mouseup', handleEnd);
            btn.addEventListener('touchend', handleEnd);
            btn.addEventListener('mouseleave', handleEnd);
        };
        
        setupButton('btn-up', 'ArrowUp');
        setupButton('btn-down', 'ArrowDown');
        setupButton('btn-left', 'ArrowLeft');
        setupButton('btn-right', 'ArrowRight');
        
        const fireBtn = document.getElementById('btn-fire');
        if (fireBtn) {
            fireBtn.addEventListener('mousedown', (e) => {
                e.preventDefault();
                this.player?.attack();
            });
            fireBtn.addEventListener('touchstart', (e) => {
                e.preventDefault();
                this.player?.attack();
            });
        }
    }
    
    initGameLoop() {
        const loop = (timestamp) => {
            let deltaTime = (timestamp - this.lastTime) / 1000;
            this.lastTime = timestamp;
            
            // Cap deltaTime to prevent huge jumps if frame rate drops
            if (deltaTime > 0.1) deltaTime = 0.1;
            
            if (this.gameState === 'playing') {
                this.update(deltaTime);
                this.draw();
            }
            
            requestAnimationFrame(loop);
        };
        
        this.lastTime = performance.now();
        requestAnimationFrame(loop);
    }
    
    startGame(difficulty = 'beginner') {
        this.difficulty = difficulty;
        this.missionsCompleted = [];
        this.score = 0;
        this.gameState = 'playing';
        this.loadCharacter('adriano');
    }
    
    loadCharacter(characterId) {
        this.activeCharacter = characterId;
        
        // Clear existing objects
        this.gameObjects = [];
        this.enemies = [];
        this.projectiles = [];
        this.backgroundObjects = [];
        this.targets = [];
        
        // Create player
        this.player = new Player(this.width / 2, this.height - 100, characterId);
        this.gameObjects.push(this.player);
        
        // Load character-specific level
        this.loadLevel(characterId);
        
        // Update UI
        this.updateCharacterTabs();
    }
    
    loadLevel(characterId) {
        // Background
        const bg = new Background(characterId, this.width, this.height);
        this.backgroundObjects.push(bg);
        
        // Enemies based on difficulty - spawn within viewable area
        const enemyCount = this.getEnemyCount();
        for (let i = 0; i < enemyCount; i++) {
            const spawnX = this.width * 0.5 + i * 150 + Math.random() * 100;
            const spawnY = 350 + Math.random() * 100;
            this.enemies.push(new Enemy(characterId, spawnX, spawnY));
        }
        
        // Target
        const target = new Target(characterId);
        this.targets.push(target);
        this.gameObjects.push(target);
        
        // Add enemies to game objects
        this.enemies.forEach(enemy => this.gameObjects.push(enemy));
    }
    
    getEnemyCount() {
        switch (this.difficulty) {
            case 'beginner': return 3;
            case 'intermediate': return 4;
            case 'expert': return 5;
            default: return 3;
        }
    }
    
    update(deltaTime) {
        // Update player
        this.player.update(deltaTime, this.keys);
        
        // Update camera to follow player
        this.camera.x = Math.max(0, Math.min(this.player.x - this.width / 3, 2000 - this.width));
        this.camera.y = Math.max(0, Math.min(this.player.y - this.height / 2, 500 - this.height));
        
        // Update enemies
        this.enemies.forEach(enemy => enemy.update(deltaTime));
        
        // Update projectiles
        for (let i = this.projectiles.length - 1; i >= 0; i--) {
            const projectile = this.projectiles[i];
            projectile.update(deltaTime);
            
            // Remove if off screen
            if (projectile.remove || 
                projectile.x < this.camera.x - 100 || 
                projectile.x > this.camera.x + this.width + 100 ||
                projectile.y < this.camera.y - 100 ||
                projectile.y > this.camera.y + this.height + 100) {
                this.projectiles.splice(i, 1);
                continue;
            }
            
            // Check collisions with enemies (only for player projectiles)
            if (projectile.owner === 'player') {
                let hitEnemy = false;
                for (let j = this.enemies.length - 1; j >= 0; j--) {
                    const enemy = this.enemies[j];
                    if (projectile.collidesWith(enemy)) {
                        enemy.takeDamage();
                        hitEnemy = true;
                        this.score++;
                        this.updateScoreDisplay();
                        break;
                    }
                }
                
                if (hitEnemy) {
                    this.projectiles.splice(i, 1);
                    continue;
                }
            }
            
            // Check collisions with player (only for enemy projectiles)
            if (projectile.owner === 'enemy') {
                if (this.player && projectile.collidesWith(this.player)) {
                    this.player.takeDamage();
                    this.projectiles.splice(i, 1);
                }
            }
        }
        
        // Check target collision
        this.targets.forEach(target => {
            if (this.player.collidesWith(target)) {
                this.completeMission(this.activeCharacter);
            }
        });
        
        // Update background
        this.backgroundObjects.forEach(bg => bg.update(deltaTime));
    }
    
    draw() {
        this.ctx.clearRect(0, 0, this.width, this.height);
        
        this.ctx.save();
        this.ctx.translate(-this.camera.x, -this.camera.y);
        
        // Draw background
        this.backgroundObjects.forEach(bg => bg.draw(this.ctx));
        
        // Draw game objects
        this.gameObjects.forEach(obj => obj.draw(this.ctx));
        
        // Draw enemies
        this.enemies.forEach(enemy => enemy.draw(this.ctx));
        
        // Draw projectiles
        this.projectiles.forEach(projectile => projectile.draw(this.ctx));
        
        this.ctx.restore();
    }
    
    updateScoreDisplay() {
        const scoreDisplay = document.getElementById('score-display');
        if (scoreDisplay) {
            scoreDisplay.textContent = `Score: ${this.score}`;
        }
    }
    
    updateCharacterTabs() {
        const characterTabs = document.getElementById('character-tabs');
        if (!characterTabs) return;
        
        characterTabs.innerHTML = '';
        
        const characters = ['adriano', 'pali', 'attis', 'gyurka', 'miki', 'sanyi'];
        const characterNames = {
            'adriano': 'Adriano',
            'pali': 'Pali',
            'attis': 'Attis',
            'gyurka': 'Gyurka',
            'miki': 'Miki',
            'sanyi': 'Sanyi'
        };
        
        characters.forEach(char => {
            const tab = document.createElement('div');
            tab.className = `character-tab ${this.missionsCompleted.includes(char) ? 'completed' : ''}`;
            tab.dataset.character = char;
            
            const avatars = {
                'adriano': '-shopping-cart',
                'pali': '🌲',
                'attis': '🏠',
                'gyurka': '🚗',
                'miki': '🚗',
                'sanyi': '💻'
            };
            
            const avatar = avatars[char] || '👤';
            
            tab.innerHTML = `
                <div class="character-avatar">${avatar}</div>
                <div class="character-name">${characterNames[char]}</div>
            `;
            
            if (!this.missionsCompleted.includes(char)) {
                tab.addEventListener('click', () => {
                    this.loadCharacter(char);
                });
            }
            
            characterTabs.appendChild(tab);
        });
    }
    
    completeMission(character) {
        this.missionsCompleted.push(character);
        this.gameState = 'mission';
        
        // Show mission completed screen
        const missionScreen = document.getElementById('mission-screen');
        const missionMessage = document.getElementById('mission-message');
        
        const characterNames = {
            'adriano': 'Adriano reached the supermarket and bought a csiga!',
            'pali': 'Pali defended his house from the ants!',
            'attis': 'Attis safely reached his flat!',
            'gyurka': 'Gyurka reached his office at the factory!',
            'miki': 'Miki reached his luxury garage in Switzerland!',
            'sanyi': 'Sanyi reached the mainframe in the server room!'
        };
        
        missionMessage.textContent = characterNames[character] || 'Mission completed!';
        missionScreen.classList.add('active');
        
        // Update continue button text based on whether all missions are completed
        const continueBtn = document.getElementById('continue-btn');
        if (continueBtn) {
            const characters = ['adriano', 'pali', 'attis', 'gyurka', 'miki', 'sanyi'];
            const allCompleted = characters.every(char => this.missionsCompleted.includes(char));
            continueBtn.textContent = allCompleted ? 'Finish Game' : 'Select Next Character';
        }
        
        this.updateCharacterTabs();
    }
    
    checkEndGame() {
        if (this.missionsCompleted.length === 6) {
            this.gameState = 'end';
            document.getElementById('game-screen').classList.remove('active');
            document.getElementById('end-screen').classList.add('active');
            EndGameSequence.show();
        }
    }
    
    restartGame() {
        this.missionsCompleted = [];
        this.score = 0;
        this.gameState = 'intro';
        
        // Hide all screens and show intro
        document.querySelectorAll('.screen').forEach(screen => screen.classList.remove('active'));
        document.getElementById('intro-screen').classList.add('active');
        
        // Clear tabs
        document.getElementById('character-tabs').innerHTML = '';
    }
}

// Game Objects
class GameObject {
    constructor(x, y, width, height) {
        this.x = x;
        this.y = y;
        this.width = width;
        this.height = height;
        this.remove = false;
    }
    
    update(deltaTime) {}
    draw(ctx) {}
    
    collidesWith(other) {
        return this.x < other.x + other.width &&
               this.x + this.width > other.x &&
               this.y < other.y + other.height &&
               this.y + this.height > other.y;
    }
}

class Player extends GameObject {
    constructor(x, y, characterId) {
        super(x, y, 40, 60);
        this.characterId = characterId;
        this.speed = 300;
        this.color = this.getCharacterColor();
        this.blinking = false;
        this.blinkTimer = 0;
        this.invulnerable = false;
        this.invulnerableTimer = 0;
    }
    
    getCharacterColor() {
        const colors = {
            'adriano': '#e74c3c',
            'pali': '#27ae60',
            'attis': '#9b59b6',
            'gyurka': '#3498db',
            'miki': '#f1c40f',
            'sanyi': '#34495e'
        };
        return colors[this.characterId] || '#fff';
    }
    
    update(deltaTime, keys) {
        // Movement
        if (keys['ArrowLeft']) this.x -= this.speed * deltaTime;
        if (keys['ArrowRight']) this.x += this.speed * deltaTime;
        if (keys['ArrowUp']) this.y -= this.speed * deltaTime;
        if (keys['ArrowDown']) this.y += this.speed * deltaTime;
        
        // Boundaries
        this.x = Math.max(0, Math.min(this.x, 2000 - this.width));
        this.y = Math.max(50, Math.min(this.y, 550 - this.height));
        
        // Blinking logic
        if (this.blinking) {
            this.blinkTimer -= deltaTime;
            if (this.blinkTimer <= 0) {
                this.blinking = false;
                this.invulnerable = true;
                this.invulnerableTimer = 3; // 3 seconds invulnerability
            }
        }
        
        // Invulnerability logic
        if (this.invulnerable) {
            this.invulnerableTimer -= deltaTime;
            if (this.invulnerableTimer <= 0) {
                this.invulnerable = false;
            }
        }
    }
    
    attack() {
        if (this.blinking || this.invulnerable) return;
        
        // Find nearest enemy
        let nearestEnemy = null;
        let nearestDist = Infinity;
        
        gameEngine.enemies.forEach(enemy => {
            const dist = Math.sqrt(Math.pow(enemy.x - this.x, 2) + Math.pow(enemy.y - this.y, 2));
            if (dist < nearestDist) {
                nearestDist = dist;
                nearestEnemy = enemy;
            }
        });
        
        if (nearestEnemy && nearestDist < 400) {
            // Create projectile
            const projectile = new Projectile(
                this.x + this.width / 2,
                this.y + this.height / 2,
                nearestEnemy.x,
                nearestEnemy.y,
                'player',
                this.characterId
            );
            gameEngine.projectiles.push(projectile);
        }
    }
    
    takeDamage() {
        if (this.invulnerable) return;
        
        this.blinking = true;
        this.blinkTimer = 0.5; // 0.5 seconds blinking
        this.invulnerable = true;
        this.invulnerableTimer = 3;
        
        // Reset position
        this.x = this.characterId === 'adriano' ? 100 : 
                 this.characterId === 'pali' ? 100 : 
                 this.characterId === 'attis' ? 100 : 
                 this.characterId === 'gyurka' ? 100 : 
                 this.characterId === 'miki' ? 100 : 100;
        
        this.y = 400;
    }
    
    draw(ctx) {
        if (this.blinking && Math.floor(Date.now() / 100) % 2 === 0) return;
        
        ctx.fillStyle = this.color;
        ctx.fillRect(this.x, this.y, this.width, this.height);
        
        // Draw character-specific details
        ctx.fillStyle = '#fff';
        if (this.characterId === 'adriano') {
            ctx.font = '20px Arial';
            ctx.fillText('🛒', this.x + 5, this.y + 20);
        } else if (this.characterId === 'pali') {
            ctx.fillText('🌲', this.x + 5, this.y + 20);
        } else if (this.characterId === 'attis') {
            ctx.fillText('🏠', this.x + 5, this.y + 20);
        } else if (this.characterId === 'gyurka') {
            ctx.fillText('🚗', this.x + 5, this.y + 20);
        } else if (this.characterId === 'miki') {
            ctx.fillText('🚗', this.x + 5, this.y + 20);
        } else if (this.characterId === 'sanyi') {
            ctx.fillText('💻', this.x + 5, this.y + 20);
        }
        
        // Health bar
        ctx.fillStyle = '#000';
        ctx.fillRect(this.x, this.y - 10, this.width, 5);
        ctx.fillStyle = '#0f0';
        ctx.fillRect(this.x, this.y - 10, this.width, 5);
    }
}

class Enemy extends GameObject {
    constructor(characterId, x, y) {
        super(x, y, 40, 40);
        this.characterId = characterId;
        this.color = this.getEnemyColor();
        this.speed = 50 + Math.random() * 50;
        this.respawnTimer = 3;
        this.dead = false;
        this.direction = Math.random() > 0.5 ? 1 : -1;
    }
    
    getEnemyColor() {
        const colors = {
            'adriano': '#555', // shoppers
            'pali': '#8b4513', // ants
            'attis': '#e91e63', // women
            'gyurka': '#7f8c8d', // workers
            'miki': '#f39c12', // toblerones
            'sanyi': '#e74c3c' // robots
        };
        return colors[this.characterId] || '#f00';
    }
    
    update(deltaTime) {
        if (this.dead) {
            this.respawnTimer -= deltaTime;
            if (this.respawnTimer <= 0) {
                this.dead = false;
                this.x = gameEngine.camera.x + 300 + Math.random() * 300;
                this.y = 300 + Math.random() * 200;
            }
            return;
        }
        
        // Simple AI: move around
        this.x += this.speed * this.direction * deltaTime;
        
        // Change direction occasionally
        if (Math.random() < 0.01) {
            this.direction *= -1;
        }
        
        // Random firing
        if (Math.random() < 0.002) {
            const projectile = new Projectile(
                this.x + this.width / 2,
                this.y + this.height / 2,
                gameEngine.player.x + gameEngine.player.width / 2,
                gameEngine.player.y + gameEngine.player.height / 2,
                'enemy',
                this.characterId
            );
            gameEngine.projectiles.push(projectile);
        }
    }
    
    takeDamage() {
        this.dead = true;
        this.respawnTimer = 3;
    }
    
    draw(ctx) {
        if (this.dead) return;
        
        ctx.fillStyle = this.color;
        ctx.fillRect(this.x, this.y, this.width, this.height);
        
        // Character-specific drawing
        ctx.fillStyle = '#fff';
        if (this.characterId === 'adriano') {
            ctx.font = '20px Arial';
            ctx.fillText('🛍️', this.x + 5, this.y + 20);
        } else if (this.characterId === 'pali') {
            ctx.fillText('🐜', this.x + 5, this.y + 20);
        } else if (this.characterId === 'attis') {
            ctx.fillText('💃', this.x + 5, this.y + 20);
        } else if (this.characterId === 'gyurka') {
            ctx.fillText('👷', this.x + 5, this.y + 20);
        } else if (this.characterId === 'miki') {
            ctx.fillText('🍫', this.x + 5, this.y + 20);
        } else if (this.characterId === 'sanyi') {
            ctx.fillText('🤖', this.x + 5, this.y + 20);
        }
    }
}

class Projectile extends GameObject {
    constructor(x, y, targetX, targetY, owner, characterId) {
        super(x, y, 10, 10);
        this.owner = owner;
        this.characterId = characterId;
        
        // Calculate direction
        const dx = targetX - x;
        const dy = targetY - y;
        const distance = Math.sqrt(dx * dx + dy * dy);
        const speed = owner === 'player' ? 400 : 200;
        
        this.vx = (dx / distance) * speed;
        this.vy = (dy / distance) * speed;
        
        this.color = this.getProjectileColor();
    }
    
    getProjectileColor() {
        const colors = {
            'player': {
                'adriano': '#2ecc71',
                'pali': '#27ae60',
                'attis': '#9b59b6',
                'gyurka': '#3498db',
                'miki': '#f1c40f',
                'sanyi': '#34495e'
            },
            'enemy': {
                'adriano': '#95a5a6',
                'pali': '#5d4037',
                'attis': '#e91e63',
                'gyurka': '#7f8c8d',
                'miki': '#e67e22',
                'sanyi': '#c0392b'
            }
        };
        
        return colors[this.owner][this.characterId] || '#fff';
    }
    
    update(deltaTime) {
        this.x += this.vx * deltaTime;
        this.y += this.vy * deltaTime;
        
        // Check if off screen
        if (this.x < 0 || this.x > 2000 || this.y < 0 || this.y > 600) {
            this.remove = true;
        }
    }
    
    draw(ctx) {
        ctx.fillStyle = this.color;
        ctx.beginPath();
        ctx.arc(this.x, this.y, 5, 0, Math.PI * 2);
        ctx.fill();
    }
}

class Target extends GameObject {
    constructor(characterId) {
        super(1800, 300, 80, 80);
        this.characterId = characterId;
        this.pulse = 0;
    }
    
    update(deltaTime) {
        this.pulse += deltaTime * 2;
    }
    
    draw(ctx) {
        const scale = 1 + Math.sin(this.pulse) * 0.1;
        const size = this.width * scale;
        
        ctx.fillStyle = '#f39c12';
        ctx.fillRect(this.x + (this.width - size) / 2, this.y + (this.height - size) / 2, size, size);
        
        // Draw target-specific details
        ctx.fillStyle = '#fff';
        if (this.characterId === 'adriano') {
            ctx.font = '30px Arial';
            ctx.fillText('🏪', this.x + 10, this.y + 30);
        } else if (this.characterId === 'pali') {
            ctx.fillText('🏠', this.x + 10, this.y + 30);
        } else if (this.characterId === 'attis') {
            ctx.fillText('🏠', this.x + 10, this.y + 30);
        } else if (this.characterId === 'gyurka') {
            ctx.fillText('💼', this.x + 10, this.y + 30);
        } else if (this.characterId === 'miki') {
            ctx.fillText('🚗', this.x + 10, this.y + 30);
        } else if (this.characterId === 'sanyi') {
            ctx.fillText('💾', this.x + 10, this.y + 30);
        }
        
        // Target highlight
        ctx.strokeStyle = '#f1c40f';
        ctx.lineWidth = 2;
        ctx.strokeRect(this.x + (this.width - size) / 2 - 5, this.y + (this.height - size) / 2 - 5, size + 10, size + 10);
    }
}

class Background extends GameObject {
    constructor(characterId, width, height) {
        super(0, 0, width, height);
        this.characterId = characterId;
        this.scenery = [];
        this.generateScenery();
    }
    
    generateScenery() {
        // Generate background elements based on character
        for (let i = 0; i < 20; i++) {
            this.scenery.push({
                x: i * 100 + Math.random() * 50,
                y: 400 + Math.random() * 100,
                type: this.getBackgroundType(),
                size: 20 + Math.random() * 30
            });
        }
    }
    
    getBackgroundType() {
        const types = {
            'adriano': 'city',
            'pali': 'tree',
            'attis': 'house',
            'gyurka': 'factory',
            'miki': 'mountain',
            'sanyi': 'server'
        };
        return types[this.characterId] || 'plain';
    }
    
    update(deltaTime) {
        // Update background elements if needed
    }
    
    draw(ctx) {
        // Draw sky
        const skyGradient = ctx.createLinearGradient(0, 0, 0, this.height);
        skyGradient.addColorStop(0, this.getSkyColor(0));
        skyGradient.addColorStop(1, this.getSkyColor(1));
        ctx.fillStyle = skyGradient;
        ctx.fillRect(0, 0, this.width, this.height);
        
        // Draw ground
        ctx.fillStyle = this.getGroundColor();
        ctx.fillRect(0, 450, this.width, this.height - 450);
        
        // Draw background elements
        ctx.fillStyle = this.getSceneryColor();
        this.scenery.forEach(element => {
            if (this.characterId === 'adriano') {
                // City buildings
                ctx.fillRect(element.x, 350 - element.size, 50, element.size + 100);
                ctx.fillStyle = '#f1c40f';
                ctx.fillRect(element.x + 10, 370 - element.size, 10, 10);
                ctx.fillStyle = this.getSceneryColor();
            } else if (this.characterId === 'pali') {
                // Trees
                ctx.beginPath();
                ctx.arc(element.x, 450, element.size, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillRect(element.x - 5, 450 - element.size, 10, element.size);
            } else if (this.characterId === 'attis') {
                // Houses
                ctx.beginPath();
                ctx.arc(element.x, 450, element.size, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = '#e74c3c';
                ctx.fillRect(element.x - 15, 430, 30, 20);
                ctx.fillStyle = this.getSceneryColor();
            } else if (this.characterId === 'gyurka') {
                // Factory buildings
                ctx.fillRect(element.x, 300, 60, 150);
                ctx.fillStyle = '#95a5a6';
                ctx.fillRect(element.x + 10, 320, 10, 10);
                ctx.fillStyle = this.getSceneryColor();
            } else if (this.characterId === 'miki') {
                // Mountains
                ctx.beginPath();
                ctx.moveTo(element.x - element.size, 550);
                ctx.lineTo(element.x, 400 - element.size);
                ctx.lineTo(element.x + element.size, 550);
                ctx.fill();
            } else if (this.characterId === 'sanyi') {
                // Servers
                ctx.fillRect(element.x, 350, 40, 100);
                ctx.fillStyle = '#3498db';
                ctx.fillRect(element.x + 5, 360, 30, 5);
                ctx.fillStyle = this.getSceneryColor();
            }
        });
        
        // Draw character-specific background
        if (this.characterId === 'adriano') {
            // supermarket
            ctx.fillStyle = '#e67e22';
            ctx.fillRect(1800, 350, 100, 100);
            ctx.fillStyle = '#fff';
            ctx.font = '20px Arial';
            ctx.fillText('MARKET', 1810, 380);
        } else if (this.characterId === 'pali') {
            // wooden house
            ctx.fillStyle = '#8b4513';
            ctx.fillRect(1800, 350, 120, 100);
            ctx.fillStyle = '#5d4037';
            ctx.beginPath();
            ctx.moveTo(1810, 350);
            ctx.lineTo(1860, 280);
            ctx.lineTo(1910, 350);
            ctx.fill();
        } else if (this.characterId === 'attis') {
            // flat building
            ctx.fillStyle = '#95a5a6';
            ctx.fillRect(1750, 300, 100, 150);
            ctx.fillStyle = '#ecf0f1';
            ctx.fillRect(1770, 350, 20, 20);
        } else if (this.characterId === 'gyurka') {
            // factory office
            ctx.fillStyle = '#7f8c8d';
            ctx.fillRect(1750, 300, 150, 150);
            ctx.fillStyle = '#bdc3c7';
            ctx.fillRect(1770, 350, 30, 30);
        } else if (this.characterId === 'miki') {
            // garage
            ctx.fillStyle = '#2c3e50';
            ctx.fillRect(1750, 350, 120, 100);
            ctx.fillStyle = '#ecf0f1';
            ctx.fillRect(1760, 360, 100, 20);
        } else if (this.characterId === 'sanyi') {
            // mainframe
            ctx.fillStyle = '#34495e';
            ctx.fillRect(1750, 200, 100, 250);
            ctx.fillStyle = '#2ecc71';
            ctx.fillRect(1760, 250, 5, 5);
        }
    }
    
    getSkyColor(index) {
        const colors = {
            'adriano': ['#87CEEB', '#E0F7FA'],
            'pali': ['#4CAF50', '#8BC34A'],
            'attis': ['#9C27B0', '#E1BEE7'],
            'gyurka': ['#78909C', '#B0BEC5'],
            'miki': ['#2196F3', '#90CAF9'],
            'sanyi': ['#212121', '#424242']
        };
        return colors[this.characterId] ? colors[this.characterId][index] : '#87CEEB';
    }
    
    getGroundColor() {
        const colors = {
            'adriano': '#795548',
            'pali': '#2E7D32',
            'attis': '#607D8B',
            'gyurka': '#546E7A',
            'miki': '#009688',
            'sanyi': '#37474F'
        };
        return colors[this.characterId] || '#5D4037';
    }
    
    getSceneryColor() {
        const colors = {
            'adriano': '#607D8B',
            'pali': '#388E3C',
            'attis': '#AB47BC',
            'gyurka': '#607D8B',
            'miki': '#64B5F6',
            'sanyi': '#78909C'
        };
        return colors[this.characterId] || '#8D6E63';
    }
}

// Initialize game
let gameEngine;
document.addEventListener('DOMContentLoaded', () => {
    gameEngine = new GameEngine();
});
