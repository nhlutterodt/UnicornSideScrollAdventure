/**
 * TimedEffects.js
 * A small dt-driven registry of named, timed effects (e.g. a slow-motion
 * window). Runs on game time, so effects pause with the game loop, hit-stop
 * and hidden tabs instead of expiring on the wall clock like setTimeout.
 */
export class TimedEffects {
    constructor() {
        this._effects = new Map();
    }

    /**
     * Start (or restart) an effect. Restarting replaces the previous timer
     * without running its onExpire.
     * @param {string} key - Unique effect name
     * @param {number} duration - Seconds
     * @param {Object} [options]
     * @param {Function} [options.onExpire] - Called once when the timer runs out
     * @param {Object} [options.data] - Arbitrary payload (e.g. for HUD display)
     */
    start(key, duration, { onExpire = null, data = null } = {}) {
        this._effects.set(key, { remaining: duration, duration, onExpire, data });
    }

    /**
     * Advance all timers and expire finished ones.
     * @param {number} dt - Seconds
     */
    update(dt) {
        if (dt <= 0) return;
        for (const [key, effect] of [...this._effects]) {
            effect.remaining -= dt;
            if (effect.remaining <= 0) {
                this._effects.delete(key);
                if (effect.onExpire) effect.onExpire();
            }
        }
    }

    has(key) {
        return this._effects.has(key);
    }

    /** @returns {number} Seconds left, or 0 if not active */
    remaining(key) {
        const effect = this._effects.get(key);
        return effect ? Math.max(0, effect.remaining) : 0;
    }

    /**
     * Stop an effect early.
     * @param {string} key
     * @param {boolean} [runExpire=false] - Whether to run its onExpire
     */
    cancel(key, runExpire = false) {
        const effect = this._effects.get(key);
        if (!effect) return;
        this._effects.delete(key);
        if (runExpire && effect.onExpire) effect.onExpire();
    }

    /** Drop every effect without running onExpire. */
    clear() {
        this._effects.clear();
    }

    /** @returns {Array<{key: string, remaining: number, duration: number, data: Object}>} */
    list() {
        return [...this._effects].map(([key, e]) => ({ key, remaining: e.remaining, duration: e.duration, data: e.data }));
    }
}
