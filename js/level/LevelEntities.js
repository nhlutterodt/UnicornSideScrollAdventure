/**
 * level/LevelEntities.js
 * The single source of truth for what can be placed in a level: which entity
 * types a pattern/chunk/segment may contain, and how one placement is checked
 * and normalized. Used by the runtime pattern validator, the layout validator,
 * the procedural generator, the Level Studio and the Node config checker, so
 * they can never disagree about what is valid.
 *
 * A placement is relative to the chunk origin:
 *   { type, dx, dy?, width?, height?, itemId? }
 *   dx - horizontal offset from the chunk start (px)
 *   dy - vertical offset from the ground line (px, negative is up)
 *
 * No DOM, no imports: safe to use from Node scripts and Jest.
 */

/** Rolled per stage from stage.hazards at placement time. */
export const GENERIC_HAZARD = 'hazard';

export const PLATFORM_TYPES = Object.freeze(['platform', 'crumbling_platform']);
export const HAZARD_TYPES = Object.freeze(['obstacle', 'ice_spike', 'lava_geyser', 'neon_barrier']);
export const PICKUP_TYPES = Object.freeze(['item']);
export const PROP_TYPES = Object.freeze(['jump_pad']);

export const PLACEABLE_TYPES = Object.freeze([
    GENERIC_HAZARD,
    ...PLATFORM_TYPES,
    ...PROP_TYPES,
    ...PICKUP_TYPES,
    ...HAZARD_TYPES
]);

/** Footprint used for span/overlap maths when a placement has no width. */
export const DEFAULT_FOOTPRINT = Object.freeze({
    hazard: 50,
    platform: 100,
    crumbling_platform: 100,
    jump_pad: 40,
    item: 30,
    obstacle: 50,
    ice_spike: 30,
    lava_geyser: 50,
    neon_barrier: 20
});

/** Types that sit on the ground line and must be jumped over. */
export function isGroundHazard(type) {
    return type === GENERIC_HAZARD || HAZARD_TYPES.includes(type);
}

export function isPlatform(type) {
    return PLATFORM_TYPES.includes(type);
}

const isPositive = (v) => Number.isFinite(v) && v > 0;

/**
 * Checks and normalizes one placement. Unknown keys are dropped.
 * @param {Object} entity
 * @returns {{ value: Object|null, error: string|null }}
 */
export function normalizePlacement(entity) {
    if (!entity || typeof entity !== 'object' || Array.isArray(entity)) {
        return { value: null, error: 'expected object' };
    }
    if (!PLACEABLE_TYPES.includes(entity.type)) {
        return { value: null, error: `invalid type "${entity.type}"` };
    }
    if (!Number.isFinite(entity.dx)) {
        return { value: null, error: 'dx must be a finite number' };
    }

    const value = { type: entity.type, dx: entity.dx };
    if (Number.isFinite(entity.dy)) value.dy = entity.dy;

    const sized = isPlatform(entity.type) || isGroundHazard(entity.type);
    if (sized) {
        if (isPositive(entity.width)) value.width = entity.width;
        if (isPositive(entity.height)) value.height = entity.height;
    }
    if (entity.type === 'item' && typeof entity.itemId === 'string' && entity.itemId) {
        value.itemId = entity.itemId;
    }
    return { value, error: null };
}

/**
 * Normalizes a list of placements, collecting an error message per rejection.
 * @param {Array} entities
 * @param {string} label - Prefix for error messages
 * @returns {{ entities: Object[], errors: string[] }}
 */
export function normalizePlacements(entities, label) {
    const result = { entities: [], errors: [] };
    if (!Array.isArray(entities)) {
        result.errors.push(`${label}: entities must be an array`);
        return result;
    }
    entities.forEach((entity, index) => {
        const { value, error } = normalizePlacement(entity);
        if (value) result.entities.push(value);
        else result.errors.push(`${label} entity[${index}] rejected: ${error}`);
    });
    return result;
}

/**
 * Horizontal length a list of placements occupies, from the chunk origin to
 * the right edge of its furthest entity.
 * @param {Object[]} entities
 * @returns {number}
 */
export function chunkSpan(entities) {
    if (!Array.isArray(entities) || entities.length === 0) return 0;
    return entities.reduce((max, ent) => {
        const width = isPositive(ent.width) ? ent.width : (DEFAULT_FOOTPRINT[ent.type] || 50);
        return Math.max(max, ent.dx + width);
    }, 0);
}
