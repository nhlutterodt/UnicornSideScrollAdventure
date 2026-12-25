'use strict';

import { Entity } from '../core/Entity.js';
import { CollisionLayers } from '../utils/PhysicsUtils.js';
import { eventManager } from '../systems/EventManager.js';

/**
 * BonusPortal.js
 * The way into a bonus room. Touching it only announces BONUS_PORTAL_ENTERED;
 * LevelSystem opens the room and the spawners fill it.
 * `y` is the bottom of the portal.
 */
export class BonusPortal extends Entity {
    static poolable = true;

    constructor(x, y) {
        super(x, y - 60, 40, 60, 'bonus_portal');
        this._configure();
    }

    revive(x, y) {
        this.reviveBase(x, y - 60, 40, 60);
        this._configure();
    }

    _configure() {
        this.collisionLayer = CollisionLayers.ITEM;
        this.collisionMask = CollisionLayers.PLAYER;
        this.renderLayer = 2;
        this.spin = 0;
    }

    update(dt, context) {
        this.x -= context.gameSpeed * dt;
        this.spin += dt * 3;
    }

    onCollision(other) {
        if (other.entityType !== 'player' || this.isDead) return;
        eventManager.emit('BONUS_PORTAL_ENTERED', { x: this.x + this.width / 2, y: this.y + this.height / 2 });
        this.destroy();
    }

    draw(ctx) {
        ctx.save();
        ctx.translate(this.x + this.width / 2, this.y + this.height / 2);
        for (let ring = 0; ring < 3; ring++) {
            const wobble = Math.sin(this.spin + ring) * 3;
            ctx.strokeStyle = ['#ffd700', '#ff8ad8', '#7afcff'][ring];
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.ellipse(0, 0, this.width / 2 - ring * 5 + wobble, this.height / 2 - ring * 8, 0, 0, Math.PI * 2);
            ctx.stroke();
        }
        ctx.font = '20px serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('✨', 0, 0);
        ctx.restore();
    }

    get isOffscreen() {
        return this.x + this.width < 0;
    }
}
