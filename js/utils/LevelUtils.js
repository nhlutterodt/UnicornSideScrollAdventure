import { resolveItem, systemRandom } from '../level/ChunkPlacer.js';
import { entityFactory } from '../factories/EntityFactory.js';

/**
 * LEVEL_UTILS.js
 * Specialized logic for level generation and item management.
 */
export class LevelUtils {
    /**
     * Spawns a random item based on configuration weights.
     * @param {number} x - logical X position
     * @param {number} y - logical Y position
     * @param {{ next: Function }} [rng] - Random source (a run stream); defaults to Math.random
     * @returns {Item|null}
     */
    static spawnRandomItem(x, y, rng = systemRandom) {
        const itemData = resolveItem(null, rng || systemRandom);
        if (!itemData) return null;
        // Ability items already carry their ability's icon/color (enriched at config load)
        return entityFactory.create('item', x, y, { ...itemData });
    }

    /**
     * Calculates a safe spawning Y coordinate for an item.
     * @param {number} logicalHeight
     * @param {number} groundHeight
     * @param {{ next: Function }} [rng] - Random source; defaults to Math.random
     * @returns {number}
     */
    static getRandomSpawnY(logicalHeight, groundHeight, rng = systemRandom) {
        // Between 100 and ground - 100
        const min = 100;
        const max = logicalHeight - groundHeight - 150;
        return min + (rng || systemRandom).next() * (max - min);
    }
}
