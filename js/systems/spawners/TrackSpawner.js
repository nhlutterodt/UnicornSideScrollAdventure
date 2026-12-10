'use strict';

import { Spawner } from './Spawner.js';
import { Config } from '../../Config.js';
import { logger, VerbosityLevel } from '../../utils/Logger.js';
import { placeEntities } from '../../level/ChunkPlacer.js';
import { resolveSegmentEntities } from '../../level/LevelTrack.js';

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
    update(dt, viewport, level, spawnX, context) {
        const track = level.run?.track;
        if (!track) return;

        const horizon = level.distance + spawnX;
        const due = track.due(horizon);
        if (due.length === 0) return;

        const groundY = (viewport.logicalHeight || 600) - Config.GROUND_HEIGHT;
        const baseRng = level.run.streams.track;

        for (const segment of due) {
            const entities = resolveSegmentEntities(segment, Config.PATTERNS);
            if (!entities) {
                logger.warn('TrackSpawner', `Skipping segment ${segment.sequence}: unknown chunk "${segment.chunk}"`);
                continue;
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
