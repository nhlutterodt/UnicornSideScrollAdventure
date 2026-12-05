import { logger } from '../utils/Logger.js';
import { eventManager } from '../systems/EventManager.js';
import { ErrorHandler } from '../utils/ErrorHandler.js';
import { validatePatterns } from './patternValidator.js';
import { validateAbilities, validateItems } from './contentValidator.js';

/**
 * config/ConfigLoader.js
 * Fetches the external JSON content files (stages, items, abilities, effects,
 * patterns), falls back per-file on failure, merges the result into the
 * target config object and announces it with CONFIG_LOADED.
 */

/**
 * Fetches and validates one configuration file.
 * @param {Object} target - Config object providing CONFIG_PATHS and FALLBACK
 * @param {string} key - The config key (STAGES, ITEMS, ABILITIES, EFFECTS, PATTERNS)
 * @param {boolean} isArray - Whether the returned data should be an array
 * @returns {Promise<any>} The loaded configuration, or the fallback
 */
export async function fetchConfig(target, key, isArray = true) {
    try {
        const path = target.CONFIG_PATHS[key];
        logger.debug('Config', `Fetching ${key} from ${path}`);

        // Cache buster for active development
        const url = `${path}?v=${Date.now()}`;
        const response = await fetch(url);
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }

        const data = await response.json();

        // Extract from wrapper object
        const jsonKey = key.toLowerCase();
        const content = data[jsonKey];

        if (!content || (isArray && content.length === 0) || (!isArray && Object.keys(content).length === 0)) {
            logger.warn('Config', `${key} is empty or missing, using fallback`);
            return target.FALLBACK[key];
        }

        if (key === 'PATTERNS') {
            return validatePatterns(content, target.FALLBACK.PATTERNS);
        }

        logger.debug('Config', `Loaded data for ${key}`);
        return content;

    } catch (error)
    {
        logger.warn('Config', `Failed to load ${key}: ${error.message}. Using fallback.`);
        ErrorHandler.handle('Config', `${key} load failure: ${error.message}`, false);
        return target.FALLBACK[key];
    }
}

/**
 * Loads all external configuration files into `target`.
 * @param {Object} target - The Config object to merge loaded content into
 * @returns {Promise<void>}
 */
export async function loadExternalConfig(target) {
    logger.info('Config', 'Loading external configuration...');

    try {
        const loaded = {
            STAGES: await fetchConfig(target, 'STAGES'),
            ITEMS: await fetchConfig(target, 'ITEMS'),
            ABILITIES: await fetchConfig(target, 'ABILITIES'),
            EFFECTS: await fetchConfig(target, 'EFFECTS', false),
            PATTERNS: await fetchConfig(target, 'PATTERNS', false)
        };

        // Items reference abilities, so validate abilities first
        loaded.ABILITIES = validateAbilities(loaded.ABILITIES);
        const items = validateItems(loaded.ITEMS, loaded.ABILITIES, target.ITEM_TYPES);
        if (items.length === 0) {
            logger.warn('Config', 'No valid items after validation, using fallback');
        }
        loaded.ITEMS = items.length > 0 ? items : target.FALLBACK.ITEMS;

        // Merge loaded data into Config object
        Object.assign(target, loaded);

        // Emit event for systems
        eventManager.emit('CONFIG_LOADED', {
            stageCount: target.STAGES.length,
            itemCount: target.ITEMS.length,
            abilityCount: target.ABILITIES.length,
            effectsLoaded: Object.keys(target.EFFECTS).length > 0
        });

        logger.info('Config', `Loaded ${target.STAGES.length} stages, ${target.ITEMS.length} items, ${target.ABILITIES.length} abilities, and effects.`);

    } catch (error)
    {
        ErrorHandler.handle('Config', 'Failed to load external config', true);
        throw error;
    }
}
