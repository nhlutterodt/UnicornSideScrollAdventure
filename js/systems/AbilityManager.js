import { Config } from '../Config.js';
import { eventManager } from './EventManager.js';
import { logger } from '../utils/Logger.js';
import { TimedEffects } from './TimedEffects.js';

/**
 * Pickup handlers keyed by item `type` (see Config.ITEM_TYPES / items.json).
 * Each is called as handler.call(abilityManager, target, itemData, context).
 * Register new pickup types with AbilityManager.registerItemHandler() instead
 * of adding branches here or to Player.
 */
const ITEM_HANDLERS = new Map();

/**
 * ABILITY_MANAGER.js
 * Applies picked-up items to the player and owns world-level timed effects
 * (e.g. the Time Clock's slow motion). Decouples item logic from the Player
 * entity: Item emits ITEM_PICKED_UP, this system decides what it does.
 */
export class AbilityManager {
    /**
     * Register (or replace) the handler for an item type.
     * @param {string} type - Item type, e.g. 'life'
     * @param {Function} handler - function(target, itemData, context), `this` is the AbilityManager
     */
    static registerItemHandler(type, handler) {
        ITEM_HANDLERS.set(type, handler);
    }

    /** @returns {boolean} Whether a handler exists for this item type */
    static hasItemHandler(type) {
        return ITEM_HANDLERS.has(type);
    }

    constructor(game) {
        this.game = game;
        this.target = null;

        // World-level timed effects, ticked in update() on game time
        this.timedEffects = new TimedEffects();

        this.init();
    }

    init() {
        // Listen for item pickups via event system
        eventManager.on('ITEM_PICKED_UP', ({ player, itemData, context }) => {
            this.apply(player, itemData, context);
        });

        logger.info('AbilityManager', 'System initialized');
    }

    /**
     * Applies an item's effects to a target entity.
     * @param {Entity} target - Usually the Player
     * @param {Object} itemData - Item definition from Config.ITEMS
     * @param {Object} context - Game context for triggers (particles, sounds)
     */
    apply(target, itemData, context = {}) {
        if (!target || !itemData) return;

        this.target = target;

        const handler = ITEM_HANDLERS.get(itemData.type);
        if (handler) {
            logger.debug('AbilityManager', `Applying ${itemData.type}: ${itemData.id}`);
            handler.call(this, target, itemData, context);

            // Emit event so other systems can react (e.g., UI, Sound)
            eventManager.emit('ABILITY_APPLIED', { target, itemData });
        } else {
            logger.warn('AbilityManager', `No handler for item type: ${itemData.type}`);
        }
    }

    /**
     * Ticks world timed effects. `dt` arrives already scaled by the game
     * loop's time scale, so it is unscaled here: a "5 second" slow motion
     * lasts 5 seconds of play, not 10.
     * @param {number} dt - Seconds (gameplay dt: 0 during hit-stop)
     */
    update(dt) {
        const scale = this.game?.loop?.timeScale || 1;
        this.timedEffects.update(dt / scale);
    }

    /**
     * Every timed power-up currently running, for the HUD: the player's
     * physics modifiers and item invincibility, plus world effects.
     * @param {Object|null} player
     * @returns {Array<{key: string, icon: string, name: string, remaining: number, duration: number}>}
     */
    getActiveEffects(player) {
        const effects = [];
        if (player) {
            if (player.invincibilitySource && player.invincibleTimer > 0) {
                const src = player.invincibilitySource;
                effects.push({ key: src.id, icon: src.icon, name: src.name, remaining: player.invincibleTimer, duration: src.duration });
            }
            if (player.physicsModifiers) {
                for (const e of player.physicsModifiers.list()) {
                    effects.push({ key: e.key, icon: e.data.icon, name: e.data.name, remaining: e.remaining, duration: e.duration });
                }
            }
        }
        for (const e of this.timedEffects.list()) {
            effects.push({ key: e.key, icon: e.data?.icon, name: e.data?.name, remaining: e.remaining, duration: e.duration });
        }
        return effects.map(e => ({ ...e, icon: e.icon || '✨', name: e.name || e.key }));
    }

    reset() {
        this.timedEffects.clear();
        if (this.game && this.game.loop) {
            this.game.loop.setTimeScale(1.0);
        }
    }

    /**
     * Set the global time scale, optionally reverting to 1.0 after `duration`
     * seconds of play. A new call replaces any running slow-motion timer.
     * @param {number} scale
     * @param {number} [duration=0] - Seconds; 0 means no automatic revert
     * @param {Object} [meta] - HUD display info ({ icon, name })
     */
    setTimeScale(scale, duration = 0, meta = {}) {
        if (!this.game || !this.game.loop) return;

        this.timedEffects.cancel('timeScale');
        this.game.loop.setTimeScale(scale);
        logger.info('AbilityManager', `Global Time Scale set to ${scale}`);

        if (duration > 0) {
            this.timedEffects.start('timeScale', duration, {
                data: { scale, ...meta },
                onExpire: () => {
                    this.game.loop.setTimeScale(1.0);
                    logger.info('AbilityManager', 'Global Time Scale reset to 1.0');
                }
            });
        }
    }
}

// --- Built-in item handlers ---

AbilityManager.registerItemHandler(Config.ITEM_TYPES.ABILITY, function (target, itemData) {
    if (!target.addAbility) return;
    const ability = Config.ABILITIES.find(a => a.id === itemData.abilityId);
    if (ability) {
        target.addAbility({ ...ability });
    } else {
        logger.warn('AbilityManager', `Item "${itemData.id}" references unknown ability "${itemData.abilityId}"`);
    }
});

AbilityManager.registerItemHandler(Config.ITEM_TYPES.LIFE, function (target, itemData) {
    if (typeof target.lives !== 'number') return;
    const delta = itemData.value || 1;
    target.lives += delta;
    eventManager.emit('LIFE_CHANGED', { player: target, lives: target.lives, delta });
});

AbilityManager.registerItemHandler(Config.ITEM_TYPES.INVINCIBILITY, function (target, itemData) {
    if (typeof target.invincibleTimer !== 'number') return;
    const duration = itemData.duration || 5;
    if (duration >= target.invincibleTimer) {
        target.invincibleTimer = duration;
        target.invincibilitySource = { id: itemData.id, icon: itemData.icon, name: itemData.name, duration };
    }
});

AbilityManager.registerItemHandler(Config.ITEM_TYPES.PHYSICS, function (target, itemData) {
    if (!target.applyPhysicsModifier || !itemData.modifier) return;
    target.applyPhysicsModifier(itemData.modifier, itemData.duration || 5, itemData.id, {
        icon: itemData.icon,
        name: itemData.name
    });
});

AbilityManager.registerItemHandler(Config.ITEM_TYPES.SCORE, function (target, itemData) {
    eventManager.emit('SCORE_BONUS', { points: itemData.value || 1, reason: `item:${itemData.id}` });
});

AbilityManager.registerItemHandler(Config.ITEM_TYPES.WORLD, function (target, itemData) {
    if (itemData.modifier?.timeScale) {
        this.setTimeScale(itemData.modifier.timeScale, itemData.duration || 5, {
            icon: itemData.icon,
            name: itemData.name
        });
    }
});
