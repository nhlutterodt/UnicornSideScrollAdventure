/**
 * level/Weather.js
 * The weather layer of a level: named weather types and "fronts", stretches of
 * the level (by world distance) where one type is active.
 *
 * Weather is part of level design, not decoration: each type can change how the
 * world plays (`modifiers`, multiplied onto the stage's world modifiers) and how
 * much of it the player can see (`visual`). Because fronts are placed by
 * distance, the playability solver (Playability.js) sees exactly the physics the
 * player will get, so a wall that is only clearable inside an updraft is a
 * design choice that QA can prove, not an accident.
 *
 * A front: { at, length, type }
 *
 * No DOM, no imports: safe to use from Node scripts and Jest.
 */

export const CLEAR = 'clear';

export const WEATHER_TYPES = Object.freeze({
    clear: Object.freeze({
        name: 'Clear skies', icon: '☀️', hint: '',
        modifiers: Object.freeze({ gravityMultiplier: 1 }),
        visual: Object.freeze({})
    }),
    breeze: Object.freeze({
        name: 'Tail breeze', icon: '🍃', hint: 'Floaty jumps',
        modifiers: Object.freeze({ gravityMultiplier: 0.9 }),
        visual: Object.freeze({ streaks: 'wind', tint: 'rgba(200, 255, 220, 0.06)' })
    }),
    updraft: Object.freeze({
        name: 'Updraft', icon: '🌬️', hint: 'Jump much higher',
        modifiers: Object.freeze({ gravityMultiplier: 0.78 }),
        visual: Object.freeze({ streaks: 'updraft', tint: 'rgba(255, 220, 160, 0.08)' })
    }),
    snow: Object.freeze({
        name: 'Snowfall', icon: '❄️', hint: 'Soft, slow falls',
        modifiers: Object.freeze({ gravityMultiplier: 0.92 }),
        visual: Object.freeze({ streaks: 'snow', tint: 'rgba(230, 240, 255, 0.08)' })
    }),
    rain: Object.freeze({
        name: 'Rain', icon: '🌧️', hint: 'Heavy jumps',
        modifiers: Object.freeze({ gravityMultiplier: 1.06 }),
        visual: Object.freeze({ streaks: 'rain', tint: 'rgba(40, 60, 110, 0.12)' })
    }),
    storm: Object.freeze({
        name: 'Storm', icon: '⛈️', hint: 'Heavy jumps, lightning',
        modifiers: Object.freeze({ gravityMultiplier: 1.1 }),
        visual: Object.freeze({ streaks: 'rain', tint: 'rgba(20, 20, 60, 0.22)', lightning: true })
    }),
    fog: Object.freeze({
        name: 'Fog bank', icon: '🌫️', hint: 'Hazards appear late',
        modifiers: Object.freeze({ gravityMultiplier: 1 }),
        // `fog` is how much of the right-hand side of the screen is hidden (0-1).
        visual: Object.freeze({ fog: 0.38 })
    })
});

export const WEATHER_IDS = Object.freeze(Object.keys(WEATHER_TYPES));

export const MAX_FRONTS = 100;
const MIN_FRONT_LENGTH = 200;

/** The definition for a weather id (clear for anything unknown). */
export function weatherType(id) {
    return WEATHER_TYPES[id] || WEATHER_TYPES[CLEAR];
}

/**
 * Validates a list of fronts. Never throws; bad entries are dropped and reported.
 * @param {Array} raw
 * @param {string[]} errors
 * @returns {Array<{ at: number, length: number, type: string }>} Sorted by `at`
 */
export function validateFronts(raw, errors = []) {
    if (raw === undefined || raw === null) return [];
    if (!Array.isArray(raw)) {
        errors.push('layout.weather must be an array');
        return [];
    }
    const fronts = [];
    raw.slice(0, MAX_FRONTS).forEach((front, index) => {
        const label = `layout.weather[${index}]`;
        if (!front || typeof front !== 'object' || Array.isArray(front)) {
            errors.push(`${label} rejected: expected object`);
        } else if (!Number.isFinite(front.at) || front.at < 0) {
            errors.push(`${label} rejected: "at" must be a number >= 0`);
        } else if (!Number.isFinite(front.length) || front.length < MIN_FRONT_LENGTH) {
            errors.push(`${label} rejected: "length" must be a number >= ${MIN_FRONT_LENGTH}`);
        } else if (!Object.prototype.hasOwnProperty.call(WEATHER_TYPES, front.type)) {
            errors.push(`${label} rejected: unknown weather "${front.type}"`);
        } else {
            fronts.push({ at: Math.round(front.at), length: Math.round(front.length), type: front.type });
        }
    });
    if (raw.length > MAX_FRONTS) errors.push(`layout.weather truncated to ${MAX_FRONTS}`);
    return fronts.sort((a, b) => a.at - b.at);
}

/**
 * The front covering a distance (the latest-starting one when fronts overlap).
 * @param {Array} fronts - Sorted by `at`
 * @param {number} distance
 * @returns {{ at: number, length: number, type: string }|null}
 */
export function frontAt(fronts, distance) {
    if (!Array.isArray(fronts)) return null;
    let found = null;
    for (const front of fronts) {
        if (front.at > distance) break;
        if (distance < front.at + front.length) found = front;
    }
    return found;
}

/**
 * Stage world modifiers with a weather type applied on top.
 * @param {Object} modifiers - Stage modifiers ({ gravityMultiplier, bounciness, ... })
 * @param {string|null} weatherId
 * @returns {Object}
 */
export function applyWeather(modifiers, weatherId) {
    const base = modifiers || {};
    const weather = weatherType(weatherId).modifiers;
    return {
        ...base,
        gravityMultiplier: (Number.isFinite(base.gravityMultiplier) ? base.gravityMultiplier : 1) * weather.gravityMultiplier
    };
}
