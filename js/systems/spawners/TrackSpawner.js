'use strict';

import { Spawner } from './Spawner.js';
import { Config } from '../../Config.js';
import { logger, VerbosityLevel } from '../../utils/Logger.js';
import { placeEntities } from '../../level/ChunkPlacer.js';
import { resolveSegmentEntities } from '../../level/LevelTrack.js';
import { layerOf } from '../../level/LevelEntities.js';
import { entityFactory } from '../../factories/EntityFactory.js';

// Layers a bonus room keeps out (see LevelSystem.enterBonusRoom)
const ROOM_BLOCKED_LAYERS = new Set(['hazards', 'destructibles', 'bonus']);
// The level ends when level.distance reaches finishAt; the player stands at x=80
const PLAYER_X = 80;

/**
 * TrackSpawner - plays the active level track (procedural or custom levels).
 *
 * Segments are placed by world distance, not by timer: a segment at `at`
 * appears once it is within spawn range (level.distance + spawnX) and is put at
 * screen x = at - level.distance, so authored spacing is exact at any speed.
 * Each segment's generic-hazard/item rolls use a stream seeded by its sequence
 * number, so the same seed always builds the same level.
 */
export class TrackSpawner extends Spawner {
    reset() {
        super.reset();
        this.gatePlaced = false;
    }

    update(dt, viewport, level, spawnX, context) {
        const track = level.run?.track;
        if (!track) return;

        const horizon = level.distance + spawnX;
        const groundY = (viewport.logicalHeight || 600) - Config.GROUND_HEIGHT;

        // Finish line: placed so it reaches the player exactly when the level ends
        const finishAt = level.run.finishAt;
        if (finishAt && !this.gatePlaced && finishAt + PLAYER_X <= horizon) {
            this.gatePlaced = true;
            entityFactory.create('finish_gate', finishAt + PLAYER_X - level.distance, groundY);
            context.emitTelemetry('finish_gate', finishAt + PLAYER_X - level.distance, groundY, 'finish');
        }

        const due = track.due(horizon);
        if (due.length === 0) return;
        const baseRng = level.run.streams.track;

        for (const segment of due) {
            let entities = resolveSegmentEntities(segment, Config.PATTERNS);
            if (!entities) {
                logger.warn('TrackSpawner', `Skipping segment ${segment.sequence}: unknown chunk "${segment.chunk}"`);
                continue;
            }
            // Inside a bonus room (and its exit runway) only terrain and pickups appear
            if (segment.at < (level.hazardFreeUntil || 0)) {
                entities = entities.filter(entity => !ROOM_BLOCKED_LAYERS.has(layerOf(entity.type)));
                if (entities.length === 0) continue;
            }
            placeEntities(entities, {
                baseX: segment.at - level.distance,
                groundY,
                stage: level.currentStage,
                rng: baseRng.fork(`segment:${segment.sequence}`),
                onSpawn: context.emitTelemetry,
                reasonPrefix: segment.chunk ? 'track_chunk' : 'track'
            });
            logger.game(VerbosityLevel.HIGH, 'TrackSpawner', `🧱 Segment ${segment.sequence}`, {
                at: segment.at,
                chunk: segment.chunk || 'inline'
            });
        }
    }
}
