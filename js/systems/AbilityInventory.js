/**
 * AbilityInventory.js
 * The abilities a character currently holds: pickup (with refresh on
 * duplicates), selection/cycling, cooldowns, time- and use-based depletion,
 * and firing the selected ability through the EffectSystem.
 *
 * Owned by Player (`player.abilityInventory`); Player keeps thin delegating
 * methods so callers (GameInputHandler, AbilityManager, UIManager, test pages)
 * are unchanged. AbilityManager decides *what* an item grants; this class
 * manages what is *held*.
 */
export class AbilityInventory {
    constructor() {
        this.abilities = [];
        this.currentIndex = -1;
    }

    /** @returns {Object|null} The selected ability, or null if none */
    get current() {
        if (this.currentIndex === -1) return null;
        return this.abilities[this.currentIndex];
    }

    get isEmpty() {
        return this.abilities.length === 0;
    }

    /** Drop every held ability. */
    clear() {
        this.abilities = [];
        this.currentIndex = -1;
    }

    /**
     * Add an ability, or refresh time/uses if one with the same id is held.
     * @param {Object} abilityData - Ability definition (from abilities.json)
     */
    add(abilityData) {
        const existing = this.abilities.find(a => a.id === abilityData.id);

        if (existing) {
            if (abilityData.duration) existing.remainingTime = abilityData.duration;
            if (abilityData.uses) existing.remainingUses = (existing.remainingUses || 0) + abilityData.uses;
            return;
        }

        this.abilities.push({
            ...abilityData,
            remainingTime: abilityData.duration || (abilityData.duration === 0 ? 0 : null),
            remainingUses: abilityData.uses || (abilityData.uses === 0 ? 0 : null),
            cooldownTimer: 0
        });

        // Auto-select first ability if none selected
        if (this.currentIndex === -1) {
            this.currentIndex = 0;
        }
    }

    /**
     * Tick cooldowns and expire time-limited abilities.
     * @param {number} dt - Seconds
     */
    update(dt) {
        for (let i = this.abilities.length - 1; i >= 0; i--) {
            const ability = this.abilities[i];

            if (ability.cooldownTimer > 0) {
                ability.cooldownTimer -= dt;
            }

            if (ability.remainingTime !== null) {
                ability.remainingTime -= dt;
                if (ability.remainingTime <= 0) {
                    this.remove(i);
                }
            }
        }
    }

    /**
     * Remove the ability at `index`, keeping the selection valid.
     * @param {number} index
     */
    remove(index) {
        this.abilities.splice(index, 1);

        if (this.abilities.length === 0) {
            this.currentIndex = -1;
        } else if (this.currentIndex >= this.abilities.length) {
            this.currentIndex = this.abilities.length - 1;
        }
    }

    /**
     * Move the selection, wrapping at either end.
     * @param {number} direction - +1 next, -1 previous
     */
    cycle(direction) {
        if (this.abilities.length <= 1) return;

        this.currentIndex += direction;

        if (this.currentIndex >= this.abilities.length) {
            this.currentIndex = 0;
        } else if (this.currentIndex < 0) {
            this.currentIndex = this.abilities.length - 1;
        }
    }

    /**
     * Fire the selected ability (if off cooldown), then apply cooldown and use depletion.
     * @param {Object} user - Entity using it (x, y, width, height)
     * @param {Object|null} effectSystem - EffectSystem with trigger(name, params)
     * @param {Object} [context] - Frame context (registry is used by ROAR)
     */
    use(user, effectSystem, context) {
        if (this.currentIndex === -1) return;

        const ability = this.abilities[this.currentIndex];
        if (ability.cooldownTimer > 0) return;

        if (effectSystem) {
            triggerAbilityEffect(ability, user, effectSystem, context);
        }

        ability.cooldownTimer = ability.cooldown || 0;

        if (ability.remainingUses !== null) {
            ability.remainingUses--;
            if (ability.remainingUses <= 0) {
                this.remove(this.currentIndex);
            }
        }
    }
}

/**
 * Maps an ability to the visual/gameplay effect it triggers.
 * @param {Object} ability
 * @param {Object} user - Entity using the ability
 * @param {Object} effectSystem
 * @param {Object} [context]
 */
export function triggerAbilityEffect(ability, user, effectSystem, context) {
    if (ability.id.startsWith('lasers')) {
        const color = ability.effectConfig?.color || ability.color || '#ff0000';
        effectSystem.trigger('LASER', { source: user, color, duration: 0.2 });
    } else if (ability.id === 'roar') {
        const radius = ability.effectConfig?.radius || 300;
        effectSystem.trigger('ROAR', {
            x: user.x + user.width / 2,
            y: user.y + user.height / 2,
            radius: radius,
            registry: context?.registry
        });
    }
}
