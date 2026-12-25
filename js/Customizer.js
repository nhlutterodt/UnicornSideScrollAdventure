'use strict';

import { Dom } from './utils/Dom.js';
import { Storage } from './systems/Storage.js';
import { AssetPipeline } from './systems/AssetPipeline.js';
import { flashButton } from './utils/ButtonFeedback.js';
import { ProfileStore } from './profiles/ProfileStore.js';
import { ProfileController } from './profiles/ProfileController.js';
import {
    CHARACTER_DEFAULTS,
    CHARACTER_PROFILE_KEYS,
    CHARACTER_SCHEMA_VERSION,
    validateCharacterData,
    migrateCharacterProfile
} from './ProfileSchemas.js';

/**
 * Creates the character profile store, including the one-time import of the
 * legacy `current_outfit` key into the versioned profile system.
 * @returns {ProfileStore}
 */
export function createCharacterProfileStore() {
    return new ProfileStore({
        ...CHARACTER_PROFILE_KEYS,
        defaults: CHARACTER_DEFAULTS,
        schemaVersion: CHARACTER_SCHEMA_VERSION,
        validate: validateCharacterData,
        migratedDefaultName: 'default',
        migrateLegacy(stored) {
            const oldOutfit = Storage.load('current_outfit');
            if (oldOutfit && Object.keys(stored).length === 0) {
                stored['default'] = migrateCharacterProfile('default', oldOutfit);
                Storage.save(CHARACTER_PROFILE_KEYS.profilesKey, stored);
                Storage.save(CHARACTER_PROFILE_KEYS.activeKey, 'default');
            }
        }
    });
}

/**
 * CUSTOMIZER.js
 * The Unicorn Customization Studio outfit editor: color/accessory/trail
 * selection, randomize, and the live preview. Named-profile handling is
 * delegated to ProfileController (js/profiles/).
 */
export class Customizer {
    constructor() {
        // Selectors
        this.preview = Dom.get('unicornPreview');
        this.bodyOptions = Dom.get('bodyColors');
        this.maneOptions = Dom.get('maneColors');
        this.randomBtn = Dom.get('randomizeBtn');
        this.saveBtn = Dom.get('saveBtn');

        this.profiles = null;

        this.init();
    }

    init() {
        if (!this.preview) return;

        this.profiles = new ProfileController({
            store: createCharacterProfileStore(),
            container: document.querySelector('.controls-section'),
            editor: {
                getData: () => this.readOutfit(),
                applyData: (outfit) => this.applyOutfit(outfit),
                onProfileSaved: () => flashButton(this.saveBtn, '✨ Profile Saved! ✨', { restoreText: 'Save Outfit' })
            },
            confirmText: { reset: 'Reset to default outfit?' }
        });
        this.profiles.loadActive();

        // Event Listeners
        this.attachListeners('.color-dot', (el) => {
            const container = el.parentElement;
            container.querySelectorAll('.color-dot').forEach(d => d.classList.remove('active'));
            el.classList.add('active');

            const type = el.closest('#bodyColors') ? 'body' : 'mane';
            this.updateState(type, el.dataset.name);

            this.profiles.saveActive();
        });

        this.attachListeners('.acc-item', (el) => {
            const container = el.parentElement;
            container.querySelectorAll('.acc-item').forEach(i => i.classList.remove('active'));
            el.classList.add('active');

            const accessory = el.dataset.acc;
            const trail = el.dataset.trail;

            if (accessory) {
                this.updateState('accessory', accessory);
                const overlay = Dom.get('accessoryOverlay');
                if (overlay) {
                    overlay.classList.add('is-animating');
                    setTimeout(() => overlay.classList.remove('is-animating'), 200);
                }
            }
            if (trail) {
                this.updateState('trail', trail);
            }

            // Auto-save any accessory or trail change to the active profile
            if (accessory || trail) {
                this.profiles.saveActive();
            }
        });

        if (this.randomBtn) this.randomBtn.addEventListener('click', () => this.randomize());
        if (this.saveBtn) this.saveBtn.addEventListener('click', (e) => this.save(e));
    }

    /**
     * Attach click listeners to all elements matching a selector.
     * @param {string} selector - CSS selector
     * @param {Function} callback - Called with each matching element
     */
    attachListeners(selector, callback) {
        Dom.all(selector).forEach(el => {
            el.addEventListener('click', () => callback(el));
        });
    }

    /**
     * Read the outfit currently shown in the preview.
     * @returns {Object} { body, mane, accessory, trail }
     */
    readOutfit() {
        return {
            body: this.preview.dataset.body,
            mane: this.preview.dataset.mane,
            accessory: this.preview.dataset.accessory,
            trail: this.preview.dataset.trail
        };
    }

    /**
     * Show an outfit in the preview and highlight its options in the controls.
     * @param {Object} outfit - { body, mane, accessory, trail }
     */
    applyOutfit(outfit) {
        Object.entries(outfit).forEach(([key, val]) => this.updateState(key, val));
        this.syncUIToOutfit(outfit);
    }

    /**
     * Highlight the option matching each outfit field. Each field only touches
     * its own group, so setting the trail never clears the headwear highlight.
     * @param {Object} outfit - The outfit to sync to
     */
    syncUIToOutfit(outfit) {
        const options = [
            this.bodyOptions && this.bodyOptions.querySelector(`[data-name="${outfit.body}"]`),
            this.maneOptions && this.maneOptions.querySelector(`[data-name="${outfit.mane}"]`),
            document.querySelector(`.acc-item[data-acc="${outfit.accessory}"]`),
            document.querySelector(`.acc-item[data-trail="${outfit.trail}"]`)
        ];

        options.forEach(option => {
            if (!option || !option.parentElement) return;
            Array.from(option.parentElement.children).forEach(sibling => sibling.classList.remove('active'));
            option.classList.add('active');
        });
    }

    /**
     * Update the preview state
     */
    updateState(key, value) {
        if (!this.preview) return;
        this.preview.dataset[key] = value;
    }

    /**
     * Randomize outfit and update preview
     */
    randomize() {
        const outfit = AssetPipeline.getRandomOutfit();
        this.applyOutfit(outfit);

        // Add visual feedback
        if (this.preview) {
            this.preview.classList.add('is-animating');
            setTimeout(() => this.preview.classList.remove('is-animating'), 300);
        }

        this.profiles.saveActive();
    }

    /**
     * Save the current outfit to the active profile
     * @param {Event} event - The save button click event
     */
    save(event) {
        if (!this.preview) return;
        if (this.profiles.saveActive()) {
            flashButton(event.target, '✨ Magic Saved! ✨', { durationMs: 2000 });
        } else {
            flashButton(event.target, 'Could not save', { durationMs: 2000 });
        }
    }
}
