'use strict';

import { Config } from '../Config.js';
import { eventManager } from './EventManager.js';
import { entityFactory } from '../factories/EntityFactory.js';

/**
 * DestructionSystem.js
 * What happens when the player destroys part of the environment (see
 * entities/Breakable.js): bonus points, a burst, and star bits as loot.
 * Entities only emit ENVIRONMENT_DESTROYED; all consequences live here.
 */
export class DestructionSystem {
    /**
     * @param {ParticleSystem} particles
     * @param {Object} [factory] - Entity factory (injectable for tests)
     */
    constructor(particles, factory = entityFactory) {
        this.particles = particles;
        this.factory = factory;
        this.destroyed = 0;
        eventManager.on('ENVIRONMENT_DESTROYED', (event) => this.onDestroyed(event || {}));
    }

    onDestroyed({ x = 0, y = 0, cause = 'hit' }) {
        const rules = Config.DESTRUCTION;
        this.destroyed++;
        if (this.particles) this.particles.play('IMPACT_SPARK', { x, y, color: '#b388ff' });
        eventManager.emit('SCORE_BONUS', { points: rules.POINTS, reason: `destroyed:${cause}` });

        const loot = (Config.ITEMS || []).find(item => item.id === rules.LOOT_ITEM);
        if (!loot) return;
        for (let i = 0; i < rules.LOOT_COUNT; i++) {
            this.factory.create('item', x + 60 + i * 45, y - 60 - i * 25, { ...loot });
        }
    }

    reset() {
        this.destroyed = 0;
    }
}
