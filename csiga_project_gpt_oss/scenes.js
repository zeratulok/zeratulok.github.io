/**
 * Scene definitions – placeholder graphics using emojis
 */

class Player {
    constructor(symbol) {
        this.startX = 100;
        this.startY = 300;
        this.x = this.startX;
        this.y = this.startY;
        this.w = 30;
        this.h = 50;
        this.symbol = symbol;
        this.speed = 200;
        this.velX = 0;
        this.velY = 0;
        this.isAlive = true;
        this.fireCooldown = 0; // seconds
    }

    update(dt, input, camera) {
        if (!this.isAlive) return;

        this.velX = 0;
        this.velY = 0;
        if (input.left) this.velX = -this.speed;
        if (input.right) this.velX = this.speed;
        if (input.up) this.velY = -this.speed;
        if (input.down) this.velY = this.speed;

        this.x += this.velX * dt;
        this.y += this.velY * dt;

        // Allow moving to bottom of screen instead of hard clamp at 350
        // The camera.y is always 0 in this implementation
        const maxY = camera.canvas?.height ?? 800; // fallback height
        this.y = Math.max(0, Math.min(this.y, maxY - this.h));

        // Cooldown timer
        if (this.fireCooldown > 0) {
            this.fireCooldown -= dt;
        }
    }

    render(ctx, camera) {
        ctx.font = '48px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const drawX = this.x - camera.x + this.w / 2;
        const drawY = this.y - camera.y + this.h / 2;
        ctx.fillText(this.symbol, drawX, drawY);
    }

    getBounds() {
        return { x: this.x, y: this.y, w: this.w, h: this.h };
    }

    takeDamage() {
        this.isAlive = false;
        // Reset to start after 3s
        setTimeout(() => {
            this.isAlive = true;
            this.x = this.startX;
            this.y = this.startY;
        }, 3000);
    }

    reachedGoal(goal) {
        return Utils.rectIntersect(this.getBounds(), goal);
    }
}

class Enemy {
    constructor(x, y, emoji) {
        this.startX = x;
        this.startY = y;
        this.x = this.startX;
        this.y = this.startY;
        this.w = 30;
        this.h = 50;
        this.speed = 50;
        this.isDead = false;
        this.respawnTimer = 0;
        this.fireCooldown = 0; // seconds
        this.maxFireCooldown = 2; // base cooldown, will be modified by difficulty
        this.emoji = emoji;
    }

    update(dt, camera, player) {
        // Respawn logic
        if (this.isDead) {
            this.respawnTimer -= dt;
            if (this.respawnTimer <= 0) {
                this.isDead = false;
                // Respawn in front of player
                this.x = player.x + 400;
                this.y = this.startY;
            }
            return;
        }

        // Movement towards player
        const dirX = Math.sign(player.x - this.x);
        const dirY = Math.sign(player.y - this.y);
        this.x += dirX * this.speed * dt;
        this.y += dirY * this.speed * dt;

        // Cooldown timer
        if (this.fireCooldown > 0) {
            this.fireCooldown -= dt;
        }
    }

    render(ctx, camera) {
        if (this.isDead) return;
        ctx.font = '48px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const drawX = this.x - camera.x + this.w / 2;
        const drawY = this.y - camera.y + this.h / 2;
        ctx.fillText(this.emoji, drawX, drawY);
    }

    getBounds() {
        return { x: this.x, y: this.y, w: this.w, h: this.h };
    }

    takeDamage() {
        if (this.isDead) return;
        this.isDead = true;
        this.respawnTimer = 3; // 3 seconds respawn
    }

    canFire() {
        return !this.isDead && this.fireCooldown <= 0;
    }

    fireAt(player) {
        this.fireCooldown = this.maxFireCooldown;
        const dirX = Math.sign(player.x - this.x);
        const dirY = Math.sign(player.y - this.y);
        return new Projectile(this.x + this.w / 2, this.y + this.h / 2, dirX, dirY);
    }
}

class Projectile {
    constructor(x, y, dirX, dirY) {
        this.x = x;
        this.y = y;
        this.dirX = dirX;
        this.dirY = dirY;
        this.speed = 300;
        this.w = 10;
        this.h = 10;
        this.emoji = '⚫';
    }

    update(dt) {
        this.x += this.dirX * this.speed * dt;
        this.y += this.dirY * this.speed * dt;
    }

    render(ctx, camera) {
        ctx.font = '32px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        // Ensure projectile is visible on dark background
        ctx.fillStyle = '#fff';
        const drawX = this.x - camera.x + this.w / 2;
        const drawY = this.y - camera.y + this.h / 2;
        ctx.fillText(this.emoji, drawX, drawY);
    }

    getBounds() {
        return { x: this.x, y: this.y, w: this.w, h: this.h };
    }

    isOutOfBounds() {
        return this.x < -100 || this.x > 2000 || this.y < -100 || this.y > 800;
    }

    destroy() {
        this.x = -9999;
    }
}

class Scene {
    constructor(name, playerChar) {
        this.name = name;
        this.player = new Player(playerChar);
        this.goal = { x: 2000, y: 200, w: 50, h: 50 }; // placeholder
        this.enemies = this.createEnemies();
        this.backgroundColor = this.getBackgroundColor(name);
    }

    getBackgroundColor(name) {
        const colors = {
            adriano: '#a2d5f2', // light blue city
            pali: '#c6f6d5',    // forest green
            attis: '#f7c8c8',   // pastel pink
            gyurka: '#ffd3b5',  // factory beige
            miki: '#e0f7fa',    // Swiss white
            sanyi: '#d1c4e9'    // data centre purple
        };
        return colors[name] || '#000';
    }

    createEnemies() {
        const enemies = [];
        switch (this.name) {
            case 'adriano':
                // shoppers – use 🛒 emoji
                for (let i = 0; i < 3; i++) {
                    enemies.push(new Enemy(1800 - i * 200, 250 + i * 30, '🛒'));
                }
                break;
            case 'pali':
                // ants – use 🐜 emoji
                for (let i = 0; i < 3; i++) {
                    enemies.push(new Enemy(1800 - i * 200, 250 + i * 30, '🐜'));
                }
                break;
            case 'attis':
                // women – use 👩 emoji
                for (let i = 0; i < 3; i++) {
                    enemies.push(new Enemy(1800 - i * 200, 250 + i * 30, '👩'));
                }
                break;
            case 'gyurka':
                // workers – use 👷 emoji
                for (let i = 0; i < 3; i++) {
                    enemies.push(new Enemy(1800 - i * 200, 250 + i * 30, '👷'));
                }
                break;
            case 'miki':
                // flying Toblerones/whiskey – use 🍫 and 🍸 emojis
                enemies.push(new Enemy(1800, 250, '🍫'));
                enemies.push(new Enemy(1600, 200, '🍸'));
                enemies.push(new Enemy(1400, 300, '🍫'));
                break;
            case 'sanyi':
                // colleagues/robots – use 👨‍💻 and 🤖 emojis
                enemies.push(new Enemy(1800, 250, '👨‍💻'));
                enemies.push(new Enemy(1600, 200, '🤖'));
                enemies.push(new Enemy(1400, 300, '👨‍💻'));
                break;
        }
        return enemies;
    }

    renderBackground(ctx, camera) {
        ctx.fillStyle = this.backgroundColor;
        ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);

        // Simple decorative elements
        ctx.fillStyle = '#fff';
        ctx.font = '40px sans-serif';
        switch (this.name) {
            case 'adriano':
                ctx.fillText('🌆', 20, 80); // city
                break;
            case 'pali':
                ctx.fillText('🌲', 20, 80); // forest
                break;
            case 'attis':
                ctx.fillText('🏠', 20, 80); // house
                break;
            case 'gyurka':
                ctx.fillText('🏭', 20, 80); // factory
                break;
            case 'miki':
                ctx.fillText('🏔️', 20, 80); // mountains
                break;
            case 'sanyi':
                ctx.fillText('💻', 20, 80); // computer
                break;
        }

        // Additional moving clouds or background objects for better visual depth
        const clouds = [
            { x: 50, y: 100, w: 120, h: 60, color: 'rgba(255,255,255,0.4)' },
            { x: 400, y: 80, w: 140, h: 70, color: 'rgba(255,255,255,0.3)' },
            { x: 800, y: 120, w: 100, h: 50, color: 'rgba(255,255,255,0.5)' }
        ];
        clouds.forEach(c => {
            ctx.fillStyle = c.color;
            ctx.fillRect(c.x - camera.x, c.y, c.w, c.h);
        });
    }

    onComplete() {
        // Placeholder: trigger next character tab enable
        GameUI.enableNextCharacter(this.name);
    }
}

class SceneManager {
    constructor() {
        this.scenes = {
            adriano: new Scene('adriano', '🐌'), // snail emoji
            pali: new Scene('pali', '🛑'),
            attis: new Scene('attis', '👗'),
            gyurka: new Scene('gyurka', '🔧'),
            miki: new Scene('miki', '💰'),
            sanyi: new Scene('sanyi', '💻')
        };
    }

    getInitialScene(difficulty) {
        // Start with Adriano
        return this.scenes.adriano;
    }
}

const Scenes = new SceneManager();
