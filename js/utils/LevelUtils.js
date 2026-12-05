import { Config } from '../Config.js';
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
     * @returns {Item|null}
     */
    static spawnRandomItem(x, y) {
        if (!Config.ITEMS || Config.ITEMS.length === 0) return null;

        const totalWeight = Config.ITEMS.reduce((sum, item) => sum + (item.weight || 10), 0);
        let random = Math.random() * totalWeight;
        
        let itemData = Config.ITEMS[0];
        for (const item of Config.ITEMS) {
            if (random < (item.weight || 10)) {
                itemData = item;
                break;
            }
            random -= (item.weight || 10);
        }
        
        // Ability items already carry their ability's icon/color (enriched at config load)
        return entityFactory.create('item', x, y, { ...itemData });
    }

    /**
     * Calculates a safe spawning Y coordinate for an item.
     * @param {number} logicalHeight 
     * @param {number} groundHeight 
     * @returns {number}
     */
    static getRandomSpawnY(logicalHeight, groundHeight) {
        // Between 100 and ground - 100
        const min = 100;
        const max = logicalHeight - groundHeight - 150;
        return min + Math.random() * (max - min);
    }
}
