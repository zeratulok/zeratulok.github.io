/**
 * Projectile class – simple emoji based projectile
 */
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
