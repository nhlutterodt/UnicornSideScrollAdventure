import { SeededRandom } from './SeededRandom.js';
import { GENERIC_HAZARD, chunkSpan } from './LevelEntities.js';
import { GENERATOR_DEFAULTS, GENERATOR_FIELDS } from './LevelLayout.js';

/**
 * level/LevelGenerator.js
 * Seeded procedural level generator. Produces an endless, deterministic stream
 * of segments in exactly the format custom levels use ({ at, chunk } or
 * { at, entities }), so a generated level can be previewed, played, or baked
 * into an editable custom level.
 *
 * Difficulty comes from spacing: gaps shrink from gapMax toward gapMin over
 * rampDistance, divided by density. Pattern choice follows the stage that
 * will be active at that distance (stage.eligiblePatterns), unless the layout
 * pins its own patternPool.
 *
 * No DOM; Config-free. Callers pass the stage list and pattern map in.
 */

/** Gaps are never generated below this, whatever the density. */
export const MIN_FAIR_GAP = GENERATOR_FIELDS.gapMin.min;

/**
 * Finds the stage active at a world distance, mirroring LevelSystem's
 * level = floor(distance / distancePerLevel) + 1 rule.
 * @param {Array} stages
 * @param {number} distance
 * @param {number} distancePerLevel
 * @returns {Object|null}
 */
export function stageAtDistance(stages, distance, distancePerLevel) {
    if (!Array.isArray(stages) || stages.length === 0) return null;
    const level = Math.floor(Math.max(0, distance) / Math.max(1, distancePerLevel)) + 1;
    let found = null;
    for (const stage of stages) {
        if (Number.isFinite(stage.levelStart) && level >= stage.levelStart) {
            if (!found || stage.levelStart >= found.levelStart) found = stage;
        }
    }
    return found || stages[0];
}

export class LevelGenerator {
    /**
     * @param {Object} options
     * @param {number|string|SeededRandom} options.seed - Seed, or a ready SeededRandom
     * @param {Object} [options.settings] - Generator settings (see GENERATOR_FIELDS)
     * @param {Object} [options.patterns] - Pattern map { id: { entities, durationOffset } }
     * @param {string[]} [options.patternPool] - Pattern ids to use; empty = follow the stage
     * @param {Array} [options.stages] - Stage list (for biome-aware pattern pools)
     * @param {number} [options.distancePerLevel=2000]
     * @param {number} [options.startDistance] - Overrides settings.startDistance
     */
    constructor(options = {}) {
        this.rng = options.seed instanceof SeededRandom ? options.seed : new SeededRandom(options.seed);
        this.settings = { ...GENERATOR_DEFAULTS, ...(options.settings || {}) };
        this.patterns = options.patterns || {};
        this.patternPool = Array.isArray(options.patternPool) ? options.patternPool.filter(id => this.patterns[id]) : [];
        this.stages = options.stages || [];
        this.distancePerLevel = options.distancePerLevel || 2000;
        this.cursor = Number.isFinite(options.startDistance) ? options.startDistance : this.settings.startDistance;
        this.count = 0;
    }

    /** Pattern ids eligible at a distance. */
    poolAt(distance) {
        if (this.patternPool.length > 0) return this.patternPool;
        const all = Object.keys(this.patterns);
        const stage = stageAtDistance(this.stages, distance, this.distancePerLevel);
        const eligible = Array.isArray(stage?.eligiblePatterns)
            ? stage.eligiblePatterns.filter(id => this.patterns[id])
            : [];
        return eligible.length > 0 ? eligible : all;
    }

    /** Gap after a segment that starts at `distance`. */
    gapAt(distance) {
        const { gapMin, gapMax, rampDistance, density } = this.settings;
        const progress = Math.min(1, Math.max(0, distance) / rampDistance);
        const base = gapMax + (gapMin - gapMax) * progress;
        const jittered = (base / density) * this.rng.range(0.85, 1.15);
        return Math.max(MIN_FAIR_GAP, Math.round(jittered));
    }

    /** A single ground hazard, optionally with a platform and/or an item. */
    _singleChunk() {
        const { platformChance, itemChance } = this.settings;
        const entities = [{ type: GENERIC_HAZARD, dx: 0 }];

        let itemDy = -this.rng.int(150, 220);
        if (this.rng.chance(platformChance)) {
            const width = this.rng.int(120, 220);
            const dy = -this.rng.int(110, 170);
            entities.push({ type: 'platform', dx: -this.rng.int(20, 60), dy, width });
            itemDy = dy - 50;
        }
        if (this.rng.chance(itemChance)) {
            entities.push({ type: 'item', dx: 10, dy: itemDy });
        }

        // Keep the chunk origin at its leftmost entity.
        const minDx = Math.min(...entities.map(e => e.dx));
        return entities.map(e => ({ ...e, dx: e.dx - minDx }));
    }

    /**
     * The next segment in the stream.
     * @returns {{ at: number, chunk?: string, entities?: Object[] }}
     */
    next() {
        const at = Math.round(this.cursor);
        const pool = this.poolAt(at);
        let segment;
        let span;
        let minAdvance = 0;

        if (pool.length > 0 && this.rng.chance(this.settings.patternChance)) {
            const chunk = this.rng.pick(pool);
            const pattern = this.patterns[chunk];
            segment = { at, chunk };
            span = chunkSpan(pattern.entities);
            minAdvance = Number.isFinite(pattern.durationOffset) ? pattern.durationOffset : 0;
        } else {
            const entities = this._singleChunk();
            segment = { at, entities };
            span = chunkSpan(entities);
        }

        this.cursor = at + Math.max(span + this.gapAt(at), minAdvance);
        this.count++;
        return segment;
    }

    /** The next `count` segments. */
    take(count) {
        const out = [];
        for (let i = 0; i < count; i++) out.push(this.next());
        return out;
    }

    /** Segments until the cursor passes `distance`. */
    generateUntil(distance) {
        const out = [];
        while (this.cursor <= distance) out.push(this.next());
        return out;
    }
}
