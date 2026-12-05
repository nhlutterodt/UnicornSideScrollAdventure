import { logger } from '../utils/Logger.js';

/**
 * AbilityEffects.js
 * Maps an ability's `effect` name (from abilities.json) to what happens when
 * it is used. Adding a new kind of power means registering one function here
 * and pointing an ability's `"effect"` at it - no changes to Player or
 * AbilityInventory.
 */
const EFFECTS = new Map();

/**
 * Register an ability effect.
 * @param {string} name - Effect name used in abilities.json (e.g. 'LASER')
 * @param {Function} fn - (ability, user, effectSystem, context) => void
 */
export function registerAbilityEffect(name, fn) {
    EFFECTS.set(name, fn);
}

/** @returns {boolean} Whether an effect with this name is registered */
export function hasAbilityEffect(name) {
    return EFFECTS.has(name);
}

/**
 * The effect name for an ability: its `effect` field, or (for older data
 * without one) the legacy mapping from its id.
 * @param {Object} ability
 * @returns {string|null}
 */
export function resolveAbilityEffectName(ability) {
    if (ability.effect) return ability.effect;
    if (ability.id && ability.id.startsWith('lasers')) return 'LASER';
    if (ability.id === 'roar') return 'ROAR';
    return null;
}

/**
 * Fire an ability's effect through the EffectSystem.
 * @param {Object} ability
 * @param {Object} user - Entity using it (x, y, width, height)
 * @param {Object} effectSystem - EffectSystem with trigger(name, params)
 * @param {Object} [context] - Frame context
 */
export function triggerAbilityEffect(ability, user, effectSystem, context) {
    const name = resolveAbilityEffectName(ability);
    const fn = name ? EFFECTS.get(name) : null;
    if (!fn) {
        logger.warn('AbilityEffects', `Ability "${ability.id}" has no registered effect (${name})`);
        return;
    }
    fn(ability, user, effectSystem, context);
}

// --- Built-in effects ---

registerAbilityEffect('LASER', (ability, user, effectSystem) => {
    const color = ability.effectConfig?.color || ability.color || '#ff0000';
    effectSystem.trigger('LASER', { source: user, color, duration: 0.2 });
});

registerAbilityEffect('ROAR', (ability, user, effectSystem, context) => {
    const radius = ability.effectConfig?.radius || 300;
    effectSystem.trigger('ROAR', {
        x: user.x + user.width / 2,
        y: user.y + user.height / 2,
        radius: radius,
        registry: context?.registry
    });
});
