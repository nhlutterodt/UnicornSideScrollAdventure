import { SeededRandom } from './SeededRandom.js';
import { GENERIC_HAZARD, chunkSpan } from './LevelEntities.js';
import { GENERATOR_DEFAULTS, GENERATOR_FIELDS } from './LevelLayout.js';
import { WEATHER_TYPES, frontAt } from './Weather.js';
import {
    PLAY_PROGRESSION, PRESET_SPEEDS, PlayabilityRunner, ProgressionEnv, placementBoxes, stageHazardIds
} from './Playability.js';

/**
 * level/LevelGenerator.js
 * Seeded procedural level generator. Produces an endless, deterministic stream
 * of segments in exactly the format custom levels use ({ at, chunk } or
 * { at, entities }), so a generated level can be previewed, played, or baked
 * into an editable custom level.
 *
 * A segment is composed layer by layer (see LEVEL_LAYERS in LevelEntities.js):
 * terrain (platforms), hazards or destructibles, pickups (a power-up, a star
 * trail over the jump), and now and then a bonus-room portal. Weather fronts
 * are rolled alongside from the stage's `weather` pool.
 *
 * Every segment is proven passable before it is emitted: the generator keeps
 * one PlayabilityRunner per difficulty preset and only accepts a candidate
 * that leaves the player alive in all of them. Rejected candidates are
 * re-rolled, then given more room, then simplified; the last resort is a
 * pickup-only rest segment. Checking every preset every time keeps a seed
 * producing the same level whatever difficulty is selected.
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

/** Candidates tried for one segment before falling back to a rest segment. */
const MAX_TRIES = 8;
/** How far before its position a segment can be spawned (and its hazards rolled). */
const SPAWN_LOOKBACK = 2000;
/** Star-bit pickup placed by the pickups layer (see items.json). */
export const STAR_ITEM = 'star_bit';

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
     * @param {Object} [options.progression] - Speed progression (see PLAY_PROGRESSION)
     * @param {Array} [options.weather] - The layout's authored fronts. They win over rolled weather,
     *        so segments are checked in the weather the run will really have
     * @param {boolean} [options.fair=true] - Prove each segment passable before emitting it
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
        /** Candidates the playability check turned down so far. */
        this.rejected = 0;

        // Weather layer: its own stream, so fronts never change the segments' rolls.
        this.weatherRng = this.rng.fork('weather');
        this.authoredFronts = Array.isArray(options.weather) ? options.weather : [];
        /** Rolled fronts. One that would overlap an authored front is never added. */
        this.fronts = [];
        this.weatherCursor = this.cursor + 1200;

        this.fair = options.fair !== false;
        this.runners = [];
        if (this.fair) {
            const progression = { ...PLAY_PROGRESSION, ...(options.progression || {}), distancePerLevel: this.distancePerLevel };
            this.runners = Object.values(PRESET_SPEEDS).map(speedMultiplier => new PlayabilityRunner({
                env: new ProgressionEnv({
                    stages: this.stages,
                    progression,
                    speedMultiplier,
                    weatherAt: (distance) => this.weatherIdAt(distance)
                })
            }));
        }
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

    // --- Weather layer ---

    _extendWeather(distance) {
        while (this.weatherCursor <= distance) {
            const at = this.weatherCursor + this.weatherRng.int(2200, 4200);
            const length = this.weatherRng.int(1800, 3000);
            const roll = this.weatherRng.next();
            const pick = this.weatherRng.next();
            const stage = stageAtDistance(this.stages, at, this.distancePerLevel);
            const pool = Array.isArray(stage?.weather) ? stage.weather.filter(id => WEATHER_TYPES[id]) : [];
            const authored = this.authoredFronts.some(front => front.at < at + length && at < front.at + front.length);
            if (pool.length > 0 && roll < this.settings.weatherChance && !authored) {
                this.fronts.push({ at, length, type: pool[Math.floor(pick * pool.length)] });
            }
            this.weatherCursor = at + length;
        }
    }

    /** Weather id active at a distance (null = clear). */
    weatherIdAt(distance) {
        const authored = frontAt(this.authoredFronts, distance);
        if (authored) return authored.type;
        this._extendWeather(distance);
        return frontAt(this.fronts, distance)?.type || null;
    }

    /** Every front (authored and rolled) that starts before `distance`, for previews and baking. */
    frontsUntil(distance) {
        this._extendWeather(distance);
        return [...this.authoredFronts, ...this.fronts]
            .filter(front => front.at <= distance)
            .sort((a, b) => a.at - b.at);
    }

    // --- Segment composition ---

    /** Inline entities for one segment, built layer by layer. */
    _singleChunk(plain = false) {
        const { platformChance, itemChance, breakableChance, starChance, bonusChance, rampDistance } = this.settings;
        const rng = this.rng;
        const entities = [];
        if (plain) return [{ type: GENERIC_HAZARD, dx: 0 }];

        // Terrain
        let platform = null;
        if (rng.chance(platformChance)) {
            platform = {
                type: rng.chance(0.2) ? 'crumbling_platform' : 'platform',
                dx: -rng.int(20, 60),
                dy: -rng.int(110, 170),
                width: rng.int(120, 220)
            };
            entities.push(platform);
        }

        // Hazards, or a destructible block (sometimes stacked two high) in their place
        const breakable = rng.chance(breakableChance);
        if (breakable) {
            entities.push({ type: 'breakable', dx: 0 });
            if (rng.chance(0.35)) entities.push({ type: 'breakable', dx: 0, dy: -50 });
        } else {
            entities.push({ type: GENERIC_HAZARD, dx: 0 });
            const progress = Math.min(1, this.cursor / rampDistance);
            if (rng.chance(0.3 * progress)) entities.push({ type: GENERIC_HAZARD, dx: rng.int(380, 520) });
        }

        // Pickups: a power-up up high, and a star trail along the jump arc
        if (rng.chance(itemChance)) {
            entities.push({ type: 'item', dx: 10, dy: platform ? platform.dy - 50 : -rng.int(150, 220) });
        }
        if (rng.chance(starChance)) {
            entities.push(
                { type: 'item', itemId: STAR_ITEM, dx: -70, dy: -100 },
                { type: 'item', itemId: STAR_ITEM, dx: 5, dy: -150 },
                { type: 'item', itemId: STAR_ITEM, dx: 80, dy: -100 }
            );
        }

        // Bonus: a portal perched above a solid platform
        if (platform && platform.type === 'platform' && rng.chance(bonusChance)) {
            entities.push({ type: 'bonus_portal', dx: platform.dx + Math.round(platform.width / 2) - 20, dy: platform.dy - 70 });
        }

        // Keep the chunk origin at its leftmost entity.
        const minDx = Math.min(...entities.map(e => e.dx));
        return entities.map(e => ({ ...e, dx: e.dx - minDx }));
    }

    /** A pickup-only segment: nothing in it can hurt. */
    _restChunk() {
        return [0, 70, 140].map(dx => ({ type: 'item', itemId: STAR_ITEM, dx, dy: -60 }));
    }

    _candidate(at, plain) {
        const pool = plain ? [] : this.poolAt(at);
        if (pool.length > 0 && this.rng.chance(this.settings.patternChance)) {
            const chunk = this.rng.pick(pool);
            const pattern = this.patterns[chunk];
            return {
                segment: { at, chunk },
                entities: pattern.entities,
                minAdvance: Number.isFinite(pattern.durationOffset) ? pattern.durationOffset : 0
            };
        }
        const entities = this._singleChunk(plain);
        return { segment: { at, entities }, entities, minAdvance: 0 };
    }

    /** Hazard ids a generic hazard placed at `at` may roll (it is rolled when spawned, a screen earlier). */
    _hazardIdsNear(at) {
        const here = stageHazardIds(stageAtDistance(this.stages, at, this.distancePerLevel));
        const before = stageHazardIds(stageAtDistance(this.stages, at - SPAWN_LOOKBACK, this.distancePerLevel));
        return Array.from(new Set([...here, ...before]));
    }

    /** True (and the runners move on) when the player survives the candidate at every preset. */
    _accept(candidate) {
        if (!this.fair) return true;
        const { segment, entities } = candidate;
        const boxes = placementBoxes(entities, segment.at, this._hazardIdsNear(segment.at));
        const end = segment.at + chunkSpan(entities) + 90;
        const trial = [];
        for (const runner of this.runners) {
            const copy = runner.clone();
            copy.addBoxes(boxes);
            if (!copy.advanceTo(end)) return false;
            trial.push(copy);
        }
        this.runners = trial;
        return true;
    }

    /**
     * The next segment in the stream.
     * @returns {{ at: number, chunk?: string, entities?: Object[] }}
     */
    next() {
        let at = Math.round(this.cursor);
        let candidate = null;
        for (let attempt = 0; attempt < MAX_TRIES; attempt++) {
            if (attempt >= 3) at += 140; // more room to land and line up
            candidate = attempt === MAX_TRIES - 1
                ? { segment: { at, entities: this._restChunk() }, minAdvance: 0 }
                : this._candidate(at, attempt >= 5);
            candidate.entities = candidate.entities || candidate.segment.entities;
            if (this._accept(candidate)) break;
            this.rejected++;
        }

        const span = chunkSpan(candidate.entities);
        this.cursor = at + Math.max(span + this.gapAt(at), candidate.minAdvance);
        this.count++;
        return candidate.segment;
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
