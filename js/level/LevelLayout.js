import { normalizeSeed } from './SeededRandom.js';
import { normalizePlacements } from './LevelEntities.js';
import { validateFronts } from './Weather.js';

/**
 * level/LevelLayout.js
 * Schema, defaults and validation for a level layout: what obstacles a run
 * contains and where. A layout is stored inside a level profile (`data.layout`,
 * see ProfileSchemas.js) and turned into a playable track by LevelRun.js.
 *
 * Modes:
 *   endless    - the classic timer-driven random spawners (seeded when `seed` is set)
 *   procedural - LevelGenerator builds segments from `seed` + `generator` settings
 *   custom     - hand-authored `segments`; `afterEnd` decides what follows them
 *
 * Optional layers on the layout itself:
 *   weather  - fronts `{ at, length, type }` (see Weather.js)
 *   finishAt - world distance of the finish line; reaching it beats the level
 *
 * Segment (custom levels, and the generator's output):
 *   { at, chunk }      - place a named pattern from patterns.json at world distance `at`
 *   { at, entities }   - place inline placements (see LevelEntities.js) at `at`
 *
 * No DOM, no imports beyond level/: safe to use from Node scripts and Jest.
 */

export const LAYOUT_MODES = Object.freeze(['endless', 'procedural', 'custom']);
export const AFTER_END_MODES = Object.freeze(['endless', 'loop', 'procedural']);

export const MAX_SEGMENTS = 500;
export const MIN_SEGMENT_DISTANCE = 0;

/** Tunables for the procedural generator; each has a [min, max] clamp. */
export const GENERATOR_FIELDS = Object.freeze({
    density: { default: 1.0, min: 0.4, max: 2.5 },
    // First segment distance. ~2200 keeps the first track hazard out of the
    // safe-start runway (Config.SAFE_START, up to ~3.1s at starting speed).
    startDistance: { default: 2200, min: 0, max: 20000 },
    gapMin: { default: 420, min: 250, max: 3000 },
    gapMax: { default: 950, min: 250, max: 5000 },
    rampDistance: { default: 30000, min: 1000, max: 500000 },
    patternChance: { default: 0.35, min: 0, max: 1 },
    platformChance: { default: 0.3, min: 0, max: 1 },
    itemChance: { default: 0.25, min: 0, max: 1 },
    // Layer knobs: breakable blocks instead of a hazard, star trails over a
    // jump, a bonus-room portal above a platform, and weather fronts.
    breakableChance: { default: 0.18, min: 0, max: 1 },
    starChance: { default: 0.45, min: 0, max: 1 },
    bonusChance: { default: 0.2, min: 0, max: 1 },
    weatherChance: { default: 0.6, min: 0, max: 1 }
});

export const GENERATOR_DEFAULTS = Object.freeze(
    Object.fromEntries(Object.entries(GENERATOR_FIELDS).map(([k, f]) => [k, f.default]))
);

export const LAYOUT_DEFAULTS = Object.freeze({
    mode: 'endless',
    seed: null,
    generator: GENERATOR_DEFAULTS,
    patternPool: Object.freeze([]),
    segments: Object.freeze([]),
    afterEnd: 'endless',
    weather: Object.freeze([]),
    finishAt: null
});

/** A mutable deep copy of the defaults. */
export function createDefaultLayout() {
    return {
        mode: LAYOUT_DEFAULTS.mode,
        seed: null,
        generator: { ...GENERATOR_DEFAULTS },
        patternPool: [],
        segments: [],
        afterEnd: LAYOUT_DEFAULTS.afterEnd,
        weather: [],
        finishAt: null
    };
}

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

function validateGenerator(raw, errors) {
    const generator = { ...GENERATOR_DEFAULTS };
    if (raw === undefined || raw === null) return generator;
    if (typeof raw !== 'object' || Array.isArray(raw)) {
        errors.push('layout.generator must be an object, using defaults');
        return generator;
    }
    for (const [key, field] of Object.entries(GENERATOR_FIELDS)) {
        if (raw[key] === undefined) continue;
        if (!Number.isFinite(raw[key])) {
            errors.push(`layout.generator.${key} must be a number, using ${field.default}`);
            continue;
        }
        generator[key] = clamp(raw[key], field.min, field.max);
        if (generator[key] !== raw[key]) {
            errors.push(`layout.generator.${key} clamped to ${generator[key]}`);
        }
    }
    if (generator.gapMax < generator.gapMin) {
        generator.gapMax = generator.gapMin;
        errors.push('layout.generator.gapMax raised to gapMin');
    }
    return generator;
}

/**
 * Validates one segment.
 * @param {Object} raw
 * @param {number} index
 * @param {Set<string>|null} knownChunks - Pattern ids to accept; null skips the check
 * @param {string[]} errors
 * @returns {Object|null}
 */
export function validateSegment(raw, index, knownChunks, errors) {
    const label = `layout.segments[${index}]`;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        errors.push(`${label} rejected: expected object`);
        return null;
    }
    if (!Number.isFinite(raw.at) || raw.at < MIN_SEGMENT_DISTANCE) {
        errors.push(`${label} rejected: "at" must be a number >= ${MIN_SEGMENT_DISTANCE}`);
        return null;
    }

    const segment = { at: Math.round(raw.at) };
    if (typeof raw.chunk === 'string' && raw.chunk) {
        if (knownChunks && !knownChunks.has(raw.chunk)) {
            errors.push(`${label} rejected: unknown chunk "${raw.chunk}"`);
            return null;
        }
        segment.chunk = raw.chunk;
    } else if (Array.isArray(raw.entities)) {
        const { entities, errors: entityErrors } = normalizePlacements(raw.entities, label);
        errors.push(...entityErrors);
        if (entities.length === 0) {
            errors.push(`${label} rejected: no valid entities`);
            return null;
        }
        segment.entities = entities;
    } else {
        errors.push(`${label} rejected: needs a "chunk" name or an "entities" list`);
        return null;
    }
    if (typeof raw.label === 'string' && raw.label) segment.label = raw.label.slice(0, 40);
    return segment;
}

/**
 * Validates and sanitizes a layout. Never throws; invalid parts fall back to
 * defaults and are reported in `errors`.
 * @param {Object} raw
 * @param {Object} [options]
 * @param {Iterable<string>} [options.knownChunks] - Pattern ids that segments/pools may reference
 * @returns {{ valid: boolean, data: Object, errors: string[] }}
 */
export function validateLayout(raw, options = {}) {
    const errors = [];
    const data = createDefaultLayout();
    const knownChunks = options.knownChunks ? new Set(options.knownChunks) : null;

    if (raw === undefined || raw === null) return { valid: true, data, errors };
    if (typeof raw !== 'object' || Array.isArray(raw)) {
        return { valid: false, data, errors: ['layout must be an object, using defaults'] };
    }

    if (raw.mode !== undefined) {
        if (LAYOUT_MODES.includes(raw.mode)) data.mode = raw.mode;
        else errors.push(`layout.mode "${raw.mode}" invalid, using "${data.mode}"`);
    }

    if (raw.seed !== undefined && raw.seed !== null && raw.seed !== '') {
        const seed = normalizeSeed(raw.seed);
        if (seed === null) errors.push('layout.seed must be a number or text, using a random seed');
        data.seed = seed;
    }

    data.generator = validateGenerator(raw.generator, errors);

    if (raw.patternPool !== undefined) {
        if (Array.isArray(raw.patternPool)) {
            data.patternPool = raw.patternPool.filter(id => {
                const ok = typeof id === 'string' && id && (!knownChunks || knownChunks.has(id));
                if (!ok) errors.push(`layout.patternPool entry "${id}" dropped`);
                return ok;
            });
        } else {
            errors.push('layout.patternPool must be an array, using all patterns');
        }
    }

    if (raw.segments !== undefined) {
        if (Array.isArray(raw.segments)) {
            if (raw.segments.length > MAX_SEGMENTS) {
                errors.push(`layout.segments truncated to ${MAX_SEGMENTS}`);
            }
            data.segments = raw.segments
                .slice(0, MAX_SEGMENTS)
                .map((seg, i) => validateSegment(seg, i, knownChunks, errors))
                .filter(Boolean)
                .sort((a, b) => a.at - b.at);
        } else {
            errors.push('layout.segments must be an array');
        }
    }

    if (raw.afterEnd !== undefined) {
        if (AFTER_END_MODES.includes(raw.afterEnd)) data.afterEnd = raw.afterEnd;
        else errors.push(`layout.afterEnd "${raw.afterEnd}" invalid, using "${data.afterEnd}"`);
    }

    // Weather fronts of an authored level (procedural levels roll their own).
    data.weather = validateFronts(raw.weather, errors);

    // Finish line: reaching this distance completes the level.
    if (raw.finishAt !== undefined && raw.finishAt !== null) {
        if (Number.isFinite(raw.finishAt) && raw.finishAt > 0) data.finishAt = Math.round(raw.finishAt);
        else errors.push('layout.finishAt must be a positive number, ignoring it');
    }

    if (data.mode === 'custom' && data.segments.length === 0) {
        errors.push('layout.mode is "custom" but has no segments; it will play as endless');
    }

    return { valid: errors.length === 0, data, errors };
}
