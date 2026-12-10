/**
 * level/SeededRandom.js
 * Deterministic pseudo-random numbers for level generation and spawning.
 *
 * Every run of the game has a seed. The same seed (plus the same layout) gives
 * the same level, which is what makes procedural levels shareable, replayable
 * and testable. `fork(label)` derives an independent stream so that, for
 * example, how often clouds spawn never changes which hazards appear.
 *
 * No DOM, no imports: safe to use from Node scripts and Jest.
 */

const UINT32 = 0x100000000;

/**
 * FNV-1a hash of a string to an unsigned 32-bit integer.
 * @param {string} text
 * @returns {number}
 */
export function hashString(text) {
    let hash = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
        hash ^= text.charCodeAt(i);
        hash = Math.imul(hash, 0x01000193);
    }
    return hash >>> 0;
}

/**
 * Turns any seed-like value into an unsigned 32-bit integer.
 * Numbers are truncated; strings are hashed; anything else is null.
 * @param {number|string} seed
 * @returns {number|null}
 */
export function normalizeSeed(seed) {
    if (typeof seed === 'number' && Number.isFinite(seed)) {
        return Math.abs(Math.trunc(seed)) % UINT32;
    }
    if (typeof seed === 'string' && seed.trim() !== '') {
        const trimmed = seed.trim();
        return /^\d+$/.test(trimmed) ? Number(trimmed) % UINT32 : hashString(trimmed);
    }
    return null;
}

/**
 * A fresh, non-deterministic seed (used when a layout does not pin one).
 * @returns {number}
 */
export function randomSeed() {
    return Math.floor(Math.random() * UINT32);
}

export class SeededRandom {
    /**
     * @param {number|string} seed - Any value normalizeSeed accepts; invalid seeds become random
     */
    constructor(seed) {
        const normalized = normalizeSeed(seed);
        this.seed = normalized === null ? randomSeed() : normalized;
        this.state = this.seed;
    }

    /**
     * mulberry32: fast, small-state, good enough distribution for gameplay.
     * @returns {number} Float in [0, 1)
     */
    next() {
        this.state = (this.state + 0x6d2b79f5) >>> 0;
        let t = this.state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / UINT32;
    }

    /** Float in [min, max). */
    range(min, max) {
        return min + this.next() * (max - min);
    }

    /** Integer in [min, max] inclusive. */
    int(min, max) {
        return Math.floor(this.range(min, max + 1));
    }

    /** True with probability p. */
    chance(p) {
        return this.next() < p;
    }

    /** Uniform pick from a non-empty array (undefined for empty). */
    pick(list) {
        if (!Array.isArray(list) || list.length === 0) return undefined;
        return list[Math.floor(this.next() * list.length)];
    }

    /**
     * Weighted pick. Entries without a positive weight use `fallbackWeight`.
     * @param {Array} list
     * @param {Function} getWeight - (entry) => number
     * @param {number} [fallbackWeight=1]
     */
    weighted(list, getWeight, fallbackWeight = 1) {
        if (!Array.isArray(list) || list.length === 0) return undefined;
        const weightOf = (entry) => {
            const w = getWeight(entry);
            return Number.isFinite(w) && w > 0 ? w : fallbackWeight;
        };
        const total = list.reduce((sum, entry) => sum + weightOf(entry), 0);
        let roll = this.next() * total;
        for (const entry of list) {
            const w = weightOf(entry);
            if (roll < w) return entry;
            roll -= w;
        }
        return list[list.length - 1];
    }

    /**
     * An independent stream derived from this seed and a label. Forking does
     * not consume numbers from this stream.
     * @param {string|number} label
     * @returns {SeededRandom}
     */
    fork(label) {
        return new SeededRandom(hashString(`${this.seed}:${label}`));
    }
}

/**
 * Named streams for one run, so each spawner draws from its own sequence.
 * @param {number|string|null} seed
 * @returns {{ seed: number, track: SeededRandom, hazard: SeededRandom, platform: SeededRandom, item: SeededRandom, cloud: SeededRandom }}
 */
export function createRunStreams(seed) {
    const root = new SeededRandom(seed);
    return {
        seed: root.seed,
        track: root.fork('track'),
        hazard: root.fork('hazard'),
        platform: root.fork('platform'),
        item: root.fork('item'),
        cloud: root.fork('cloud')
    };
}
