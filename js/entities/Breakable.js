'use strict';

import { Hazard } from './Hazard.js';
import { eventManager } from '../systems/EventManager.js';

/**
 * Breakable.js
 * A crystal block: environment the player can destroy. It hurts like any
 * hazard when run into, but a laser, a roar, or charging through it while
 * invincible smashes it. Smashing only announces ENVIRONMENT_DESTROYED; score,
 * loot and particles are DestructionSystem's job.
 */
export class Breakable extends Hazard {
    static poolable = true;

    constructor(x, y, width, height, yOffset = 0) {
        super(x, y, width || 50, height || 50, 'breakable', yOffset);
        this.breakable = true;
    }

    revive(x, y, width, height, yOffset = 0) {
        this.reviveBase(x, y, width || 50, height || 50);
        this._configureHazard(yOffset);
        this.breakable = true;
    }

    /** A roar would fling a normal hazard; a block shatters instead. */
    applyForce() {
        this.smash('roar');
    }

    /**
     * Destroys the block and announces it.
     * @param {string} [cause='hit'] - 'laser' | 'roar' | 'charge' | 'hit'
     */
    smash(cause = 'hit') {
        if (this.isDead) return;
        eventManager.emit('ENVIRONMENT_DESTROYED', {
            x: this.x + this.width / 2,
            y: this.y + this.height / 2,
            cause
        });
        this.destroy();
    }

    draw(ctx) {
        ctx.save();
        ctx.translate(this.x, this.y);
        ctx.fillStyle = '#b388ff';
        ctx.strokeStyle = '#5e35b1';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(1, 1, this.width - 2, this.height - 2, 6);
        ctx.fill();
        ctx.stroke();
        // Facets and a crack, so it reads as "this can break"
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(this.width * 0.2, this.height * 0.15);
        ctx.lineTo(this.width * 0.45, this.height * 0.5);
        ctx.lineTo(this.width * 0.3, this.height * 0.85);
        ctx.moveTo(this.width * 0.45, this.height * 0.5);
        ctx.lineTo(this.width * 0.8, this.height * 0.35);
        ctx.stroke();
        ctx.restore();
    }
}
