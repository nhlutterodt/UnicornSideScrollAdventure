import { logger } from '../utils/Logger.js';

/**
 * config/contentValidator.js
 * Load-time checks for items.json and abilities.json. Bad entries are dropped
 * with a warning instead of failing later at pickup (e.g. a world item with no
 * `modifier`). Ability items are also enriched once here with their ability's
 * name/icon/color so spawners don't each have to look them up.
 */

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isOptionalNumber = (v) => v === undefined || v === null || Number.isFinite(v);

/**
 * @param {Array} abilities - Raw abilities list
 * @returns {Array} Valid abilities (duplicates by id dropped)
 */
export function validateAbilities(abilities) {
    if (!Array.isArray(abilities)) return [];
    const seen = new Set();
    return abilities.filter((ability, index) => {
        const reject = (why) => {
            logger.warn('Config', `Ability[${index}] rejected: ${why}`);
            return false;
        };
        if (!isObject(ability)) return reject('expected object');
        if (typeof ability.id !== 'string' || !ability.id) return reject('missing id');
        if (seen.has(ability.id)) return reject(`duplicate id "${ability.id}"`);
        for (const field of ['duration', 'uses', 'cooldown']) {
            if (!isOptionalNumber(ability[field])) return reject(`"${ability.id}".${field} must be a number or null`);
        }
        if (ability.effect !== undefined && typeof ability.effect !== 'string') {
            return reject(`"${ability.id}".effect must be a string`);
        }
        seen.add(ability.id);
        return true;
    });
}

/**
 * @param {Array} items - Raw items list
 * @param {Array} abilities - Validated abilities (for ability-item references)
 * @param {Object} itemTypes - Config.ITEM_TYPES
 * @returns {Array} Valid items; ability items enriched with name/icon/color
 */
export function validateItems(items, abilities, itemTypes) {
    if (!Array.isArray(items)) return [];
    const knownTypes = new Set(Object.values(itemTypes));
    const abilityById = new Map((abilities || []).map(a => [a.id, a]));
    const seen = new Set();
    const valid = [];

    items.forEach((item, index) => {
        const reject = (why) => logger.warn('Config', `Item[${index}] rejected: ${why}`);
        if (!isObject(item)) return reject('expected object');
        if (typeof item.id !== 'string' || !item.id) return reject('missing id');
        if (seen.has(item.id)) return reject(`duplicate id "${item.id}"`);
        if (!knownTypes.has(item.type)) return reject(`"${item.id}" has unknown type "${item.type}"`);
        if (!isOptionalNumber(item.weight) || item.weight < 0) return reject(`"${item.id}".weight must be a non-negative number`);
        if (!isOptionalNumber(item.duration)) return reject(`"${item.id}".duration must be a number`);

        let entry = item;
        if (item.type === itemTypes.ABILITY) {
            const ability = abilityById.get(item.abilityId);
            if (!ability) return reject(`"${item.id}" references unknown ability "${item.abilityId}"`);
            entry = {
                ...item,
                name: item.name || ability.name,
                icon: item.icon || ability.icon,
                color: item.color || ability.color
            };
        }
        if ((item.type === itemTypes.PHYSICS || item.type === itemTypes.WORLD) && !isObject(item.modifier)) {
            return reject(`"${item.id}" (${item.type}) needs a "modifier" object`);
        }

        seen.add(item.id);
        valid.push(entry);
    });

    return valid;
}
