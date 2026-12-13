/**
 * Basic game engine – handles update loop, input and rendering
 */
class GameEngine {
    constructor(canvas, scenes, difficulty) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.scenes = scenes;
        this.difficulty = difficulty;
        this.currentScene = null;
        this.lastTime = 0;
        this.input = {
            left: false,
            right: false,
            up: false,
            down: false,
            fire: false
        };
        this.camera = { x: 0, y: 0 };
        this.entities = []; // all active entities
        this.projectiles = [];
        this.enemies = [];
        this.player = null;
        this.score = 0;
        this.missionCompleted = false;
        this.maxEnemyFire = 1; // default
        this.enemyProjectileSpeed = 300;
        this.setDifficultyParams();

        this.bindEvents();
    }

    setDifficultyParams() {
        switch (this.difficulty) {
            case 'beginner':
                this.maxEnemyFire = 1;
                this.enemyProjectileSpeed = 200;
                break;
            case 'intermediate':
                this.maxEnemyFire = 1;
                this.enemyProjectileSpeed = 250;
                break;
            case 'expert':
                this.maxEnemyFire = 2;
                this.enemyProjectileSpeed = 300;
                break;
            default:
                this.maxEnemyFire = 1;
                this.enemyProjectileSpeed = 200;
        }
    }

    bindEvents() {
        window.addEventListener('keydown', e => {
            switch (e.code) {
                case 'ArrowLeft': this.input.left = true; break;
                case 'ArrowRight': this.input.right = true; break;
                case 'ArrowUp': this.input.up = true; break;
                case 'ArrowDown': this.input.down = true; break;
                case 'Space': this.input.fire = true; break;
            }
        });
        window.addEventListener('keyup', e => {
            switch (e.code) {
                case 'ArrowLeft': this.input.left = false; break;
                case 'ArrowRight': this.input.right = false; break;
                case 'ArrowUp': this.input.up = false; break;
                case 'ArrowDown': this.input.down = false; break;
                case 'Space': this.input.fire = false; break;
            }
        });
        // Mobile touch controls
        const fireBtn = document.createElement('button');
        fireBtn.textContent = 'Fire';
        fireBtn.style.position = 'absolute';
        fireBtn.style.bottom = '20px';
        fireBtn.style.right = '20px';
        fireBtn.style.zIndex = 10;
        document.body.appendChild(fireBtn);
        fireBtn.addEventListener('touchstart', () => {
            this.input.fire = true;
            console.log('Fire button pressed (touch)');
        });
        fireBtn.addEventListener('touchend', () => {
            this.input.fire = false;
            console.log('Fire button released (touch)');
        });
    }

    start() {
        // Ensure canvas uses the full available size
        this.canvas.width = this.canvas.clientWidth;
        this.canvas.height = this.canvas.clientHeight;

        this.currentScene = this.scenes.getInitialScene(this.difficulty);
        this.player = this.currentScene.player;
        // Pull enemies from the scene into the engine for updating/rendering
        this.enemies = this.currentScene.enemies;

        // Position camera so player starts roughly centered
        this.camera.x = this.player.x - this.canvas.width / 2;
        this.camera.y = 0;

        console.log('Game started with difficulty', this.difficulty);
        this.loop(0);
    }

    loop(timestamp) {
        const dt = (timestamp - this.lastTime) / 1000;
        this.lastTime = timestamp;
        this.update(dt);
        this.render();
        requestAnimationFrame(t => this.loop(t));
    }

    update(dt) {
        if (this.missionCompleted) return;

        // Update player
        this.player.update(dt, this.input, this.camera);
        console.log(`Player pos: (${this.player.x.toFixed(1)}, ${this.player.y.toFixed(1)})`);

        // Update enemies
        this.enemies.forEach(e => {
            e.update(dt, this.camera, this.player);
            if (e.isDead && !e.respawnTimer) {
                console.log(`Enemy at (${e.x.toFixed(1)}, ${e.y.toFixed(1)}) died`);
            }
        });

        // Handle player shooting
        if (this.input.fire && this.player.fireCooldown <= 0) {
            const nearest = this.enemies.reduce((prev, curr) => {
                if (curr.isDead) return prev;
                const dPrev = Math.hypot(prev.x - this.player.x, prev.y - this.player.y);
                const dCurr = Math.hypot(curr.x - this.player.x, curr.y - this.player.y);
                return dCurr < dPrev ? curr : prev;
            }, this.enemies[0]);
            if (nearest && !nearest.isDead) {
                const proj = new Projectile(
                    this.player.x + this.player.w / 2,
                    this.player.y + this.player.h / 2,
                    Math.sign(nearest.x - this.player.x),
                    Math.sign(nearest.y - this.player.y)
                );
                this.projectiles.push(proj);
                this.player.fireCooldown = 0.5; // half a second between shots
                console.log('Player fired at enemy', nearest);
            }
        }

        // Enemy shooting logic
        let activeFire = 0;
        this.enemies.forEach(e => {
            if (activeFire >= this.maxEnemyFire) return;
            if (e.canFire()) {
                const proj = e.fireAt(this.player);
                proj.speed = this.enemyProjectileSpeed;
                this.projectiles.push(proj);
                activeFire++;
                console.log('Enemy fired at player');
            }
        });

        // Update projectiles
        this.projectiles.forEach(p => p.update(dt));
        // Remove off-screen projectiles
        this.projectiles = this.projectiles.filter(p => !p.isOutOfBounds());

        // Collision checks
        this.enemies.forEach(enemy => {
            if (enemy.isDead) return;
            // Enemy vs player
            if (Utils.rectIntersect(enemy.getBounds(), this.player.getBounds())) {
                this.player.takeDamage();
                console.log('Player hit by enemy');
            }
        });

        // Projectile vs enemy
        this.projectiles.forEach(p => {
            this.enemies.forEach(enemy => {
                if (enemy.isDead) return;
                if (Utils.rectIntersect(p.getBounds(), enemy.getBounds())) {
                    enemy.takeDamage();
                    p.destroy();
                    console.log('Projectile hit enemy');
                }
            });
        });

        // Projectile vs player
        this.projectiles.forEach(p => {
            if (Utils.rectIntersect(p.getBounds(), this.player.getBounds())) {
                this.player.takeDamage();
                p.destroy();
                console.log('Projectile hit player');
            }
        });

        // Check mission goal
        if (this.player.reachedGoal(this.currentScene.goal)) {
            this.missionCompleted = true;
            document.getElementById('mission-completed').style.display = 'block';
            setTimeout(() => {
                document.getElementById('mission-completed').style.display = 'none';
                this.currentScene.onComplete();
            }, 3000);
            console.log('Mission completed!');
        }

        // Simple camera follow: keep player horizontally centered
        this.camera.x = this.player.x - this.canvas.width / 2;
    }

    render() {
        const ctx = this.ctx;
        ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);

        // Draw background
        this.currentScene.renderBackground(ctx, this.camera);

        // Draw enemies
        this.enemies.forEach(e => e.render(ctx, this.camera));

        // Draw projectiles
        this.projectiles.forEach(p => p.render(ctx, this.camera));

        // Draw player
        this.player.render(ctx, this.camera);
    }
}
