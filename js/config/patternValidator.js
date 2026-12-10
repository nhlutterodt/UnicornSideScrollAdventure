import { logger } from '../utils/Logger.js';
import { normalizePlacement } from '../level/LevelEntities.js';

/**
 * config/patternValidator.js
 * Validates and sanitizes spawn-pattern config so a malformed patterns.json
 * entry is dropped at load time instead of crashing the spawner mid-run.
 */

/**
 * Validates and normalizes a single pattern entity object. The accepted types
 * and fields come from level/LevelEntities.js, shared with custom levels.
 * @param {Object} entity
 * @param {string} patternName
 * @param {number} index
 * @returns {Object|null} Normalized entity, or null if rejected
 */
export function validatePatternEntity(entity, patternName, index) {
    const { value, error } = normalizePlacement(entity);
    if (!value) {
        logger.warn('Config', `Pattern "${patternName}" entity[${index}] rejected: ${error}`);
    }
    return value;
}

/**
 * Validates and sanitizes a whole patterns map.
 * @param {Object} patterns - Raw `patterns` object from patterns.json
 * @param {Object} fallback - Patterns to use when nothing valid remains
 * @returns {Object} Sanitized patterns map
 */
export function validatePatterns(patterns, fallback) {
    if (!patterns || typeof patterns !== 'object' || Array.isArray(patterns)) {
        logger.warn('Config', 'PATTERNS has invalid root shape, using fallback');
        return fallback;
    }

    const sanitized = {};
    let rejected = 0;

    Object.entries(patterns).forEach(([patternName, pattern]) => {
        if (!pattern || typeof pattern !== 'object' || Array.isArray(pattern)) {
            rejected++;
            logger.warn('Config', `Pattern "${patternName}" rejected: expected object`);
            return;
        }

        if (!Array.isArray(pattern.entities) || pattern.entities.length === 0) {
            rejected++;
            logger.warn('Config', `Pattern "${patternName}" rejected: missing/empty entities array`);
            return;
        }

        const entities = [];
        pattern.entities.forEach((entity, index) => {
            const normalized = validatePatternEntity(entity, patternName, index);
            if (normalized) entities.push(normalized);
        });

        if (entities.length === 0) {
            rejected++;
            logger.warn('Config', `Pattern "${patternName}" rejected: no valid entities`);
            return;
        }

        const normalizedPattern = { entities };
        if (Number.isFinite(pattern.durationOffset) && pattern.durationOffset > 0) {
            normalizedPattern.durationOffset = pattern.durationOffset;
        }

        sanitized[patternName] = normalizedPattern;
    });

    if (Object.keys(sanitized).length === 0) {
        logger.warn('Config', `All patterns rejected (${rejected}); using fallback patterns`);
        return fallback;
    }

    if (rejected > 0) {
        logger.warn('Config', `Patterns sanitized: ${rejected} invalid pattern(s) removed`);
    }

    return sanitized;
}
