'use strict';

import { Spawner } from './Spawner.js';
import { Config } from '../../Config.js';
import { entityFactory } from '../../factories/EntityFactory.js';
import { engineRegistry } from '../../core/Registry.js';
import { CollisionLayers } from '../../utils/PhysicsUtils.js';

/**
 * BonusSpawner - runs a bonus room (LevelSystem.bonus): clears the hazards
 * already on screen when it opens, then fills it with a wave of star bits and
 * one reward power-up. Stars are placed by world distance, so the room looks
 * the same at any speed and needs no random numbers.
 */
export class BonusSpawner extends Spawner {
    reset() {
        super.reset();
        this.room = null;
        this.nextAt = 0;
        this.index = 0;
    }

    update(dt, viewport, level, spawnX, context) {
        const room = level.bonus;
        if (!room) {
            this.room = null;
            return;
        }
        const rules = Config.BONUS_ROOM;
        if (this.room !== room) {
            this.room = room;
            this.nextAt = level.distance + 320; // the first stars appear just ahead of the player
            this.index = 0;
            // The room is a reward: whatever hazards were already placed vanish
            for (const hazard of engineRegistry.getEntitiesByLayers(CollisionLayers.OBSTACLE)) {
                if (context.particles) {
                    context.particles.play('IMPACT_SPARK', {
                        x: hazard.x + hazard.width / 2,
                        y: hazard.y + hazard.height / 2,
                        color: '#ffd700'
                    });
                }
                hazard.destroy();
            }
            // ...and so do other portals: one room at a time
            engineRegistry.getByType('bonus_portal').forEach(portal => portal.destroy());
        }

        const star = (Config.ITEMS || []).find(item => item.id === Config.DESTRUCTION.LOOT_ITEM);
        if (!star) return;
        const groundY = (viewport.logicalHeight || 600) - Config.GROUND_HEIGHT;
        const horizon = level.distance + spawnX;
        const rewardIndex = Math.floor(rules.LENGTH / rules.STAR_SPACING / 2);

        while (this.nextAt <= horizon && this.nextAt < room.until) {
            const x = this.nextAt - level.distance;
            // A wave between ground level and the top of a normal jump
            const y = groundY - 95 - Math.sin(this.index * 0.7) * 45;
            entityFactory.create('item', x, y, { ...star });
            context.emitTelemetry('item', x, y, 'bonus_star');

            if (this.index === rewardIndex) {
                const reward = (Config.ITEMS || []).find(item => item.id === rules.REWARD_ITEM);
                if (reward) {
                    entityFactory.create('item', x, groundY - 190, { ...reward });
                    context.emitTelemetry('item', x, groundY - 190, 'bonus_reward');
                }
            }
            this.index++;
            this.nextAt += rules.STAR_SPACING;
        }
    }
}
