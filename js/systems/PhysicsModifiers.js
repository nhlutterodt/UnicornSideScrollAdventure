import { TimedEffects } from './TimedEffects.js';

const NEUTRAL = Object.freeze({ gravityMultiplier: 1, jumpMultiplier: 1 });
const FIELDS = Object.keys(NEUTRAL);

/**
 * PhysicsModifiers.js
 * Stacking, timed physics modifiers on a character (Light Feather, Heavy
 * Stone...). Each source runs its own timer; the effective modifier is the
 * product of every active one, so a Feather (0.5x gravity) plus a Stone
 * (1.5x gravity, 0.8x jump) gives 0.75x gravity and 0.8x jump. Picking up a
 * source that is already active refreshes its timer instead of stacking twice.
 *
 * Owned by Player (`player.physicsModifiers`); `player.physicsMod` reads the
 * combined result.
 */
export class PhysicsModifiers {
    constructor() {
        this._timers = new TimedEffects();
        this._combined = { ...NEUTRAL };
    }

    /**
     * Add (or refresh) a modifier.
     * @param {string} id - Source id, e.g. the item id
     * @param {Object} modifier - { gravityMultiplier?, jumpMultiplier? }
     * @param {number} duration - Seconds
     * @param {Object} [meta] - Display info for the HUD ({ icon, name })
     */
    add(id, modifier, duration, meta = {}) {
        this._timers.start(id, duration, {
            data: { modifier: { ...modifier }, ...meta },
            onExpire: () => this._recompute()
        });
        this._recompute();
    }

    /** @param {number} dt - Seconds */
    update(dt) {
        this._timers.update(dt);
    }

    /** Remove every modifier. */
    clear() {
        this._timers.clear();
        this._recompute();
    }

    /** @returns {{gravityMultiplier: number, jumpMultiplier: number}} Product of all active modifiers */
    get combined() {
        return this._combined;
    }

    /** @returns {Array<{key: string, remaining: number, duration: number, data: Object}>} Active modifiers */
    list() {
        return this._timers.list();
    }

    _recompute() {
        const combined = { ...NEUTRAL };
        for (const { data } of this._timers.list()) {
            for (const field of FIELDS) {
                const value = data.modifier[field];
                if (Number.isFinite(value)) combined[field] *= value;
            }
        }
        this._combined = combined;
    }
}
