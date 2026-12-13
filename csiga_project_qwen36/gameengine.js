class GameEngine {
    constructor(canvas) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.width = 0;
        this.height = 0;
        this.camera = { x: 0, y: 0 };
        this.keys = {};
        this.lastTime = 0;
        this.running = false;
        this.currentScene = null;

        this.resize();
        window.addEventListener('resize', () => this.resize());
        
        // Input handling
        window.addEventListener('keydown', e => this.keys[e.code] = true);
        window.addEventListener('keyup', e => this.keys[e.code] = false);
    }

    resize() {
        this.width = window.innerWidth;
        this.height = window.innerHeight;
        this.canvas.width = this.width;
        this.canvas.height = this.height;
    }

    start() {
        if (this.running) return;
        this.running = true;
        this.lastTime = performance.now();
        requestAnimationFrame(t => this.loop(t));
    }

    stop() {
        this.running = false;
    }

    loop(timestamp) {
        if (!this.running) return;
        const dt = Math.min((timestamp - this.lastTime) / 1000, 0.1); // Cap dt to prevent physics explosions
        this.lastTime = timestamp;

        this.update(dt);
        this.draw();
        requestAnimationFrame(t => this.loop(t));
    }

    update(dt) { 
        if (this.currentScene && this.currentScene.update) {
            this.currentScene.update(dt);
        }
    }
    draw() { 
        if (this.currentScene && this.currentScene.draw) {
            this.currentScene.draw(this.ctx);
        }
    }

    // AABB Collision
    checkCollision(a, b) {
        return a.x < b.x + b.w &&
               a.x + a.w > b.x &&
               a.y < b.y + b.h &&
               a.y + a.h > b.y;
    }

    // Smooth camera follow with clamping
    updateCamera(target, levelW, levelH) {
        const targetX = target.x - this.width / 2;
        const targetY = target.y - this.height / 2;
        
        this.camera.x += (targetX - this.camera.x) * 0.1;
        this.camera.y += (targetY - this.camera.y) * 0.1;

        // Clamp to level bounds
        this.camera.x = Math.max(0, Math.min(this.camera.x, levelW - this.width));
        this.camera.y = Math.max(0, Math.min(this.camera.y, levelH - this.height));
    }

    toScreen(x, y) {
        return { x: x - this.camera.x, y: y - this.camera.y };
    }
}
