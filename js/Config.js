import { GAMEPLAY_CONFIG } from './config/gameplay.js';
import { ENGINE_CONFIG } from './config/engine.js';
import { CONTROLS_CONFIG } from './config/controls.js';
import { CONFIG_PATHS, FALLBACK_CONTENT } from './config/content.js';
import { loadExternalConfig } from './config/ConfigLoader.js';

/**
 * CONFIG.js
 * Single entry point for all game configuration. Every page imports `Config`
 * from here; the actual data and logic live in focused modules:
 *
 * - ./config/gameplay.js        physics, progression, difficulty, spawning, items, hazard rules
 * - ./config/engine.js          impact feedback, particle/collision budgets, debug flags
 * - ./config/controls.js        hybrid on-screen controls contract (Config.CONTROLS)
 * - ./config/content.js         JSON content paths + built-in fallback content
 * - ./config/ConfigLoader.js    async JSON loading (STAGES, ITEMS, ABILITIES, EFFECTS, PATTERNS)
 * - ./config/patternValidator.js  patterns.json sanitization
 *
 * STAGES, ITEMS, ABILITIES, EFFECTS and PATTERNS are populated by
 * `Config.loadExternalConfig()`, called once from main.js before `new Game()`.
 *
 * @module Config
 */
export const Config = {
    ...GAMEPLAY_CONFIG,
    ...ENGINE_CONFIG,
    CONTROLS: CONTROLS_CONFIG,
    CONFIG_PATHS,
    FALLBACK: FALLBACK_CONTENT,

    /**
     * Loads external configuration files with fallback support.
     * @returns {Promise<void>}
     */
    async loadExternalConfig() {
        return loadExternalConfig(this);
    }
};
