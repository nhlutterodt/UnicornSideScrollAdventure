'use strict';

import { Dom } from '../utils/Dom.js';
import { eventManager } from './EventManager.js';
import { logger } from '../utils/Logger.js';

/**
 * UIManager - Centralized UI updates and DOM manipulation
 * 
 * Responsibilities:
 * - Manages all DOM element references
 * - Updates score, lives, high score displays
 * - Renders ability inventory cards
 * - Listens to game events for automatic UI updates
 * - Handles final score display on game over
 * 
 * Architecture:
 * - Event-driven UI updates (no polling)
 * - Null-safe DOM queries
 * - Encapsulates all DOM manipulation logic
 * - No game logic, pure presentation layer
 * 
 * Events Emitted:
 * - None (presentation layer only)
 * 
 * Events Consumed:
 * - SCORE_CHANGED: Updates score display
 * - HIGH_SCORE_CHANGED: Updates high score displays
 * - GAME_OVER: Updates final score display
 * - ABILITY_APPLIED: Triggers ability UI refresh
 * 
 * @example
 * const ui = new UIManager(player);
 * // UI automatically updates via events
 */
export class UIManager {
    constructor(player = null) {
        // DOM Element References
        this.scoreElement = Dom.get('scoreBoard');
        this.livesElement = Dom.get('livesDisplay');
        this.finalScoreElement = Dom.get('finalScore');
        this.startHighScoreElement = Dom.get('startHighScore');
        this.gameOverHighScoreElement = Dom.get('gameOverHighScore');
        this.abilityInventoryElement = Dom.get('abilityInventory');
        this.abilityHintElement = Dom.get('abilityHint');
        this.safeStartElement = Dom.get('safeStartCountdown');
        this.activeEffectsElement = Dom.get('activeEffects', true);

        // key -> { chip, label, lastSeconds } for the active-effects HUD
        this._effectChips = new Map();

        // Player reference for ability UI
        this.player = player;

        // Setup event listeners
        this.setupEventListeners();

        logger.info('UIManager', 'Initialized with 9 DOM elements');
    }

    /**
     * Setup event listeners for automatic UI updates
     * @private
     */
    setupEventListeners() {
        eventManager.on('SCORE_CHANGED', (data) => {
            this.updateScore(data.score);
        });

        eventManager.on('HIGH_SCORE_CHANGED', (data) => {
            this.updateHighScore(data.highScore);
        });

        eventManager.on('GAME_OVER', () => {
            // Game over event will be followed by score finalization
            // Final score update happens naturally through SCORE_CHANGED
        });

        eventManager.on('ABILITY_APPLIED', () => {
            this.updateAbilityInventory();
        });

        eventManager.on('SAFE_START_TICK', (data) => {
            this.showSafeStartTick(data.remaining);
        });

        eventManager.on('SAFE_START_END', () => {
            this.hideSafeStartCountdown('Go!');
        });

        logger.debug('UIManager', 'Event listeners registered');
    }

    /**
     * Update player reference (for ability UI)
     * @param {Player} player - New player instance
     */
    setPlayer(player) {
        this.player = player;
        this.updateLives();
        this.updateAbilityInventory();
    }

    /**
     * Update score display
     * @param {number} score - Current score
     */
    updateScore(score) {
        if (this.scoreElement) {
            this.scoreElement.textContent = `Score: ${score}`;
        }
    }

    /**
     * Update lives display
     */
    updateLives() {
        if (this.livesElement && this.player) {
            this.livesElement.textContent = `💖 x${this.player.lives}`;
        }
    }

    /**
     * Update high score displays (start and game over screens)
     * @param {number} highScore - High score value
     */
    updateHighScore(highScore) {
        const text = `High Score: ${highScore}`;
        
        if (this.startHighScoreElement) {
            this.startHighScoreElement.textContent = text;
        }
        
        if (this.gameOverHighScoreElement) {
            this.gameOverHighScoreElement.textContent = text;
        }
    }

    /**
     * Update final score on game over screen
     * @param {number} finalScore - Final score value
     */
    updateFinalScore(finalScore) {
        if (this.finalScoreElement) {
            this.finalScoreElement.textContent = `Final Score: ${finalScore}`;
        }
    }

    /**
     * Update stats displays (score and lives together)
     * Useful for batch updates
     * @param {number} score - Current score
     */
    updateStats(score) {
        this.updateScore(score);
        this.updateLives();
    }

    /**
     * Shows the safe-start countdown digit (e.g. 3, 2, 1).
     * Visually distinct from the invincibility glow - this is a "get ready"
     * runway indicator, not a power-up.
     * @param {number} remaining - Whole seconds remaining
     */
    showSafeStartTick(remaining) {
        if (!this.safeStartElement) return;
        this.safeStartElement.textContent = String(remaining);
        this.safeStartElement.classList.remove('hidden');
    }

    /**
     * Shows a brief "Go!" message, then hides the countdown.
     * @param {string} text - Text to flash before hiding (default 'Go!')
     */
    hideSafeStartCountdown(text = 'Go!') {
        if (!this.safeStartElement) return;
        this.safeStartElement.textContent = text;
        setTimeout(() => {
            if (this.safeStartElement) this.safeStartElement.classList.add('hidden');
        }, 600);
    }

    /**
     * Render ability inventory cards with icons and status
     */
    updateAbilityInventory() {
        if (!this.abilityInventoryElement || !this.player) return;

        // Clear existing cards
        this.abilityInventoryElement.innerHTML = '';

        // Render each ability as a card
        this.player.abilities.forEach((ability, index) => {
            const card = this.createAbilityCard(ability, index);
            this.abilityInventoryElement.appendChild(card);
        });

        this._updateAbilityControlsVisibility();
    }

    /**
     * Shows the "E Use | Q/R Cycle" hint once the player has at least one
     * ability, so controls are discoverable exactly when they become relevant.
     * @private
     */
    _updateAbilityControlsVisibility() {
        const hasAbility = !!(this.player && this.player.abilities.length > 0);
        Dom.toggleClass(this.abilityHintElement, 'hidden', !hasAbility);
    }

    /**
     * Create a single ability card DOM element
     * @private
     * @param {Object} ability - Ability data
     * @param {number} index - Ability index in inventory
     * @returns {HTMLElement} Card element
     */
    createAbilityCard(ability, index) {
        const card = document.createElement('div');
        card.className = `ability-card ${index === this.player.currentAbilityIndex ? 'active' : ''}`;
        
        // Icon
        const icon = document.createElement('div');
        icon.className = 'ability-icon';
        icon.textContent = ability.icon;
        
        // Info (time/uses remaining)
        const info = document.createElement('div');
        info.className = 'ability-info';
        
        let infoText = '';
        if (ability.remainingTime !== null) {
            infoText += `${Math.ceil(ability.remainingTime)}s`;
        }
        if (ability.remainingUses !== null) {
            infoText += (infoText ? ' | ' : '') + `${ability.remainingUses} uses`;
        }
        info.textContent = infoText;
        
        card.appendChild(icon);
        card.appendChild(info);
        
        return card;
    }

    /**
     * Render the active timed power-ups (icon, seconds left, draining bar).
     * Called every frame; chips are created/removed only when the set of
     * effects changes, and text only when the whole-second value changes.
     * @param {Array<{key: string, icon: string, name: string, remaining: number, duration: number}>} effects
     */
    updateActiveEffects(effects) {
        if (!this.activeEffectsElement) return;

        const seen = new Set();
        for (const effect of effects) {
            seen.add(effect.key);
            let entry = this._effectChips.get(effect.key);
            if (!entry) {
                entry = this._createEffectChip(effect);
                this._effectChips.set(effect.key, entry);
                this.activeEffectsElement.appendChild(entry.chip);
            }

            const seconds = Math.max(0, Math.ceil(effect.remaining));
            if (seconds !== entry.lastSeconds) {
                entry.lastSeconds = seconds;
                entry.label.textContent = `${seconds}s`;
                entry.chip.setAttribute('aria-label', `${effect.name}: ${seconds} ${seconds === 1 ? 'second' : 'seconds'} left`);
                Dom.toggleClass(entry.chip, 'is-ending', seconds <= 2);
            }

            const progress = effect.duration > 0 ? Math.min(1, Math.max(0, effect.remaining / effect.duration)) : 0;
            entry.chip.style.setProperty('--effect-progress', progress.toFixed(3));
        }

        for (const [key, entry] of this._effectChips) {
            if (!seen.has(key)) {
                entry.chip.remove();
                this._effectChips.delete(key);
            }
        }
    }

    /** Remove every active-effect chip. */
    clearActiveEffects() {
        this.updateActiveEffects([]);
    }

    /**
     * @private
     * @returns {{chip: HTMLElement, label: HTMLElement, lastSeconds: number|null}}
     */
    _createEffectChip(effect) {
        const chip = Dom.create('li', 'effect-chip');
        chip.title = effect.name;

        const icon = Dom.create('span', 'effect-chip-icon');
        icon.textContent = effect.icon;
        icon.setAttribute('aria-hidden', 'true');

        const label = Dom.create('span', 'effect-chip-time');
        const bar = Dom.create('span', 'effect-chip-bar');
        bar.setAttribute('aria-hidden', 'true');

        chip.append(icon, label, bar);
        return { chip, label, lastSeconds: null };
    }

    /**
     * Force refresh all UI elements
     * Useful for manual sync after state changes
     * @param {Object} gameState - Current game state
     */
    refreshAll(gameState) {
        if (gameState.score !== undefined) {
            this.updateScore(gameState.score);
        }
        
        if (gameState.highScore !== undefined) {
            this.updateHighScore(gameState.highScore);
        }
        
        this.updateLives();
        this.updateAbilityInventory();
        
        logger.debug('UIManager', 'Full UI refresh completed');
    }
}
