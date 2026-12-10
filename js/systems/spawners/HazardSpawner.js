'use strict';

import { Spawner } from './Spawner.js';
import { entityFactory } from '../../factories/EntityFactory.js';
import { logger, VerbosityLevel } from '../../utils/Logger.js';
import { Config } from '../../Config.js';
import { placeEntities, rollStageHazard, systemRandom } from '../../level/ChunkPlacer.js';

export class HazardSpawner extends Spawner {
    constructor() {
        super();
        this.patternCooldown = 0;
    }

    reset() {
        super.reset();
        this.patternCooldown = 0;
    }

    update(dt, viewport, level, spawnX, context) {
        if (this.patternCooldown > 0) {
            this.patternCooldown -= (level.gameSpeed * dt);
            return;
        }

        if (context.isSafeStart) {
            return; // Suppress obstacle/pattern spawning during safe start
        }

        if (context.spawnSettings.classicHazards === false) {
            return; // A level track (procedural/custom level) owns hazard placement
        }

        const rng = context.rng?.hazard || systemRandom;

        this.timer += dt;
        const interval = context.spawnSettings.obstacleInterval;

        if (this.timer > interval) {
            this.timer = 0;
            const logicalHeight = 600; // LOGICAL_HEIGHT constant
            const groundY = logicalHeight - Config.GROUND_HEIGHT;
            const stage = level.currentStage;
            const stageName = stage ? stage.name : '';

            // Chance to spawn a curated pattern
            if (Config.PATTERNS && Object.keys(Config.PATTERNS).length > 0 && rng.next() < context.spawnSettings.patternProbability) {
                const patternKeys = Object.keys(Config.PATTERNS);
                let filteredKeys = patternKeys;

                // Biome-Specific Pattern Pools filtering
                if (stage && Array.isArray(stage.eligiblePatterns) && stage.eligiblePatterns.length > 0) {
                    filteredKeys = patternKeys.filter(k => stage.eligiblePatterns.includes(k));
                    if (filteredKeys.length === 0) {
                        filteredKeys = patternKeys; // fallback if configuration is mismatch/empty
                    }
                }

                const randomPatternKey = filteredKeys[Math.floor(rng.next() * filteredKeys.length)];
                const pattern = Config.PATTERNS[randomPatternKey];

                this.spawnPattern(pattern, spawnX, groundY, stage, level, context);

                // Set pattern cooldown
                this.patternCooldown = pattern.durationOffset || context.spawnSettings.patternCooldownFallback;

                logger.game(VerbosityLevel.HIGH, 'HazardSpawner', `🧩 Pattern spawned: ${randomPatternKey}`, {
                    x: Math.round(spawnX), offset: this.patternCooldown
                });
                return;
            }

            // Default: Spawn single hazard
            this.spawnSingleHazard(spawnX, groundY, stage, level, context, 'single_hazard');
        }
    }

    /**
     * Spawns a single stage-appropriate hazard.
     * @private
     */
    spawnSingleHazard(x, y, stage, level, context, reason = 'hazard', width = null, height = null, yOffset = 0) {
        const hazardId = rollStageHazard(stage, context.rng?.hazard || systemRandom);
        entityFactory.create(hazardId, x, y, width, height, yOffset);
        context.emitTelemetry(hazardId, x, y, reason);

        logger.debug('HazardSpawner', `Spawned hazard ${hazardId} at x=${x}`);
        logger.game(VerbosityLevel.HIGH, 'HazardSpawner', `💀 Hazard spawned [${stage?.name || 'Meadow'}]`, {
            type: hazardId,
            x: Math.round(x)
        });
    }

    /**
     * Spawns a curated pattern of platforms and hazards.
     * @private
     */
    spawnPattern(pattern, baseX, groundY, stage, level, context) {
        placeEntities(pattern.entities, {
            baseX,
            groundY,
            stage,
            rng: context.rng?.hazard || systemRandom,
            onSpawn: context.emitTelemetry,
            reasonPrefix: 'pattern'
        });
    }
}
