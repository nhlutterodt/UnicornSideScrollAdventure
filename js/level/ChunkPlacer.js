import { Config } from '../Config.js';
import { entityFactory } from '../factories/EntityFactory.js';
import { Obstacle } from '../entities/Obstacle.js';
import { GENERIC_HAZARD, isPlatform } from './LevelEntities.js';

/**
 * level/ChunkPlacer.js
 * Turns a list of placements (see LevelEntities.js) into live entities. Used by
 * both the classic random pattern spawner and the level track (procedural and
 * custom levels), so every level source builds the world the same way.
 */

/** Math.random-backed stand-in for a SeededRandom, for callers without a run seed. */
export const systemRandom = Object.freeze({
    next: () => Math.random()
});

/**
 * Rolls a concrete hazard id from the stage's weighted hazard table.
 * @param {Object|null} stage
 * @param {{ next: Function }} rng
 * @returns {string}
 */
export function rollStageHazard(stage, rng = systemRandom) {
    const hazards = stage?.hazards;
    if (!Array.isArray(hazards) || hazards.length === 0) return 'obstacle';

    const weightOf = (h) => (Number.isFinite(h.weight) && h.weight > 0 ? h.weight : 1);
    const totalWeight = hazards.reduce((sum, h) => sum + weightOf(h), 0);
    let roll = rng.next() * totalWeight;
    for (const hazard of hazards) {
        if (roll < weightOf(hazard)) return hazard.id;
        roll -= weightOf(hazard);
    }
    return hazards[0].id;
}

/**
 * Picks item data: the named item if it exists, otherwise a weighted roll.
 * @param {string|undefined} itemId
 * @param {{ next: Function }} rng
 * @param {Array} items - Config.ITEMS
 * @returns {Object|null}
 */
export function resolveItem(itemId, rng = systemRandom, items = Config.ITEMS) {
    const list = Array.isArray(items) && items.length > 0 ? items : Config.FALLBACK.ITEMS;
    if (!list || list.length === 0) return null;
    if (itemId) {
        const named = list.find(i => i.id === itemId);
        if (named) return named;
    }
    // Items marked `randomSpawn: false` (star bits) only appear where a level names them
    const pool = list.filter(i => i.randomSpawn !== false);
    if (pool.length === 0) return null;
    const weightOf = (i) => (Number.isFinite(i.weight) && i.weight > 0 ? i.weight : 10);
    const total = pool.reduce((sum, i) => sum + weightOf(i), 0);
    let roll = rng.next() * total;
    for (const item of pool) {
        if (roll < weightOf(item)) return item;
        roll -= weightOf(item);
    }
    return pool[0];
}

/**
 * Spawns every placement of a chunk.
 * @param {Object[]} entities - Normalized placements
 * @param {Object} options
 * @param {number} options.baseX - Screen x of the chunk origin
 * @param {number} options.groundY - Ground line y
 * @param {Object|null} options.stage - Current stage (for generic hazard rolls)
 * @param {{ next: Function }} [options.rng] - Random source
 * @param {Function} [options.onSpawn] - (type, x, y, reason) telemetry callback
 * @param {string} [options.reasonPrefix='pattern'] - Telemetry reason prefix
 * @param {Object} [options.factory] - Entity factory (injectable for tests)
 * @returns {number} Number of entities spawned
 */
export function placeEntities(entities, options) {
    const {
        baseX,
        groundY,
        stage = null,
        rng = systemRandom,
        onSpawn = null,
        reasonPrefix = 'pattern',
        factory = entityFactory
    } = options;

    let spawned = 0;
    for (const ent of entities) {
        const x = baseX + ent.dx;
        const y = groundY + (ent.dy || 0);
        const type = ent.type === GENERIC_HAZARD ? rollStageHazard(stage, rng) : ent.type;

        if (isPlatform(type)) {
            factory.create(type, x, y, ent.width || Config.PLATFORM_MIN_WIDTH, ent.height || Config.PLATFORM_HEIGHT);
            if (onSpawn) onSpawn(type, x, y, `${reasonPrefix}_platform`);
        } else if (type === 'jump_pad') {
            factory.create('jump_pad', x, y);
            if (onSpawn) onSpawn('jump_pad', x, y, `${reasonPrefix}_jump_pad`);
        } else if (type === 'bonus_portal') {
            factory.create('bonus_portal', x, y);
            if (onSpawn) onSpawn('bonus_portal', x, y, `${reasonPrefix}_bonus`);
        } else if (type === 'item') {
            const itemData = resolveItem(ent.itemId, rng);
            if (!itemData) continue;
            // Ability items already carry their ability's icon/color (enriched at config load)
            factory.create('item', x, y, { ...itemData });
            if (onSpawn) onSpawn('item', x, y, `${reasonPrefix}_item`);
        } else {
            // A concrete hazard (obstacle, ice_spike, lava_geyser, neon_barrier) or a breakable block.
            // Obstacles roll their own size when none is given; roll it here from
            // the run's stream instead so a seed reproduces collision geometry.
            let { width = null, height = null } = ent;
            if (type === 'obstacle' && !(width && height)) {
                const rolled = Obstacle.rollDims(() => rng.next());
                width = width || rolled.width;
                height = height || rolled.height;
            }
            factory.create(type, x, y, width || null, height || null, ent.dy || 0);
            if (onSpawn) onSpawn(type, x, y, `${reasonPrefix}_hazard`);
        }
        spawned++;
    }
    return spawned;
}
