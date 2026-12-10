import { createRunStreams } from './SeededRandom.js';
import { LevelGenerator } from './LevelGenerator.js';
import { LevelTrack } from './LevelTrack.js';
import { createDefaultLayout } from './LevelLayout.js';

/**
 * level/LevelRun.js
 * Builds everything one run needs from a validated layout: the run seed, the
 * named random streams every spawner draws from, and (for procedural/custom
 * layouts) the track that places segments by distance.
 *
 * Kept free of Config so the Level Studio and tests can build the exact same
 * run the game will play; callers pass content in.
 */

/**
 * @param {Object|null} layout - Output of validateLayout().data (null = endless defaults)
 * @param {Object} content
 * @param {Object} content.patterns - Pattern map (Config.PATTERNS)
 * @param {Array} content.stages - Stage list (Config.STAGES)
 * @param {number} content.distancePerLevel - Config.LEVEL_PROGRESSION.DISTANCE_PER_LEVEL
 * @param {number|null} [seedOverride] - Forces a seed (e.g. a replay)
 * @returns {{ mode: string, seed: number, streams: Object, track: LevelTrack|null, layout: Object }}
 */
export function createLevelRun(layout, content = {}, seedOverride = null) {
    const resolved = layout || createDefaultLayout();
    const streams = createRunStreams(seedOverride ?? resolved.seed);
    const patterns = content.patterns || {};

    const createGenerator = (startDistance) => new LevelGenerator({
        seed: streams.track.fork('generator'),
        settings: resolved.generator,
        patterns,
        patternPool: resolved.patternPool,
        stages: content.stages || [],
        distancePerLevel: content.distancePerLevel,
        startDistance: startDistance ?? undefined
    });

    let track = null;
    let mode = resolved.mode;
    if (mode === 'procedural') {
        track = new LevelTrack({ patterns, createGenerator });
    } else if (mode === 'custom') {
        if (resolved.segments.length > 0) {
            track = new LevelTrack({
                segments: resolved.segments,
                patterns,
                afterEnd: resolved.afterEnd,
                createGenerator
            });
        } else {
            mode = 'endless';
        }
    }

    return { mode, seed: streams.seed, streams, track, layout: resolved };
}

/**
 * Bakes the first part of a procedural layout into authored segments, so a
 * generated level can be hand-edited as a custom level.
 * @param {Object} layout - Validated layout
 * @param {Object} content - Same as createLevelRun
 * @param {number} length - World distance to generate
 * @returns {{ seed: number, segments: Object[] }} The seed used and the baked segments
 */
export function bakeProceduralSegments(layout, content, length) {
    const run = createLevelRun({ ...layout, mode: 'procedural' }, content);
    const segments = run.track.due(length).map(({ sequence, ...segment }) => segment);
    return { seed: run.seed, segments };
}
