'use strict';

import { Entity } from '../core/Entity.js';

/**
 * FinishGate.js
 * The finish line of a level with a `finishAt` distance. Visual only: the
 * level is completed by LevelSystem when the distance is reached.
 * `groundY` is the ground line.
 */
export class FinishGate extends Entity {
    constructor(x, groundY) {
        super(x, groundY - 220, 24, 220, 'finish_gate');
        this.renderLayer = 1;
    }

    update(dt, context) {
        this.x -= context.gameSpeed * dt;
    }

    draw(ctx) {
        ctx.save();
        ctx.translate(this.x, this.y);
        const square = 12;
        for (let row = 0; row < this.height / square; row++) {
            for (let col = 0; col < 2; col++) {
                ctx.fillStyle = (row + col) % 2 === 0 ? '#ffffff' : '#222222';
                ctx.fillRect(col * square, row * square, square, square);
            }
        }
        ctx.font = '40px serif';
        ctx.textBaseline = 'bottom';
        ctx.fillText('🏁', 20, 44);
        ctx.restore();
    }

    get isOffscreen() {
        return this.x + this.width < -100;
    }
}
