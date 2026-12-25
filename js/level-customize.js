'use strict';

import { Storage } from './systems/Storage.js';
import { logger } from './utils/Logger.js';
import { flashButton } from './utils/ButtonFeedback.js';
import { ProfileStore } from './profiles/ProfileStore.js';
import { ProfileController } from './profiles/ProfileController.js';
import { LevelPreview } from './level-studio/LevelPreview.js';
import { LayoutEditor } from './level-studio/LayoutEditor.js';
import { Config } from './Config.js';
import { ErrorHandler } from './utils/ErrorHandler.js';
import {
    LEVEL_DEFAULTS,
    LEVEL_PROFILE_KEYS,
    LEVEL_SCHEMA_VERSION,
    validateLevelData
} from './ProfileSchemas.js';

/**
 * Creates the level profile store. Every persist also writes the active
 * level's data to the legacy `levelConfig` key the game still reads.
 * @returns {ProfileStore}
 */
export function createLevelProfileStore() {
    return new ProfileStore({
        ...LEVEL_PROFILE_KEYS,
        defaults: LEVEL_DEFAULTS,
        schemaVersion: LEVEL_SCHEMA_VERSION,
        validate: validateLevelData,
        migratedDefaultName: 'Default',
        onPersist(store) {
            if (store.has(store.activeId)) {
                Storage.save('levelConfig', store.getData(store.activeId));
            }
        }
    });
}

const cloneData = (data) => JSON.parse(JSON.stringify(data));

/**
 * LEVEL-CUSTOMIZE.js
 * Level Studio page entry point and editor: background/surface/flora/sky
 * selection and randomize, plus level design (procedural/custom layouts) via
 * level-studio/LayoutEditor.js. The SVG preview lives in
 * level-studio/LevelPreview.js; named-profile handling is delegated to
 * ProfileController (js/profiles/).
 */
export class LevelStudio {
    constructor() {
        this.state = cloneData(LEVEL_DEFAULTS);
        this.preview = new LevelPreview();
        this.profiles = null;
        this.layoutEditor = new LayoutEditor({
            content: {
                patterns: Config.PATTERNS || {},
                stages: Config.STAGES || [],
                distancePerLevel: Config.LEVEL_PROGRESSION.DISTANCE_PER_LEVEL
            },
            onChange: (layout) => {
                this.state.layout = layout;
                this.profiles.saveActive();
            }
        });

        this.init();
    }

    init() {
        this.profiles = new ProfileController({
            store: createLevelProfileStore(),
            container: document.querySelector('.controls-section'),
            idPrefix: 'level',
            editor: {
                getData: () => this.state,
                applyData: (data) => {
                    this.state = cloneData(data);
                    this.layoutEditor.setLayout(this.state.layout);
                    this.updateUI();
                    this.updatePreview();
                },
                onProfileSaved: () => flashButton(document.getElementById('saveBtn'), '✨ Profile Saved! ✨', {
                    className: 'btn-saved',
                    restoreText: 'Save Level'
                })
            },
            confirmText: { reset: 'Reset to default level settings?' }
        });
        this.profiles.loadActive();

        // Event listeners
        document.querySelectorAll('.accessory-grid').forEach(grid => {
            grid.addEventListener('click', (e) => this.handleSelection(e));
        });

        const randomizeBtn = document.getElementById('randomizeBtn');
        if (randomizeBtn) randomizeBtn.addEventListener('click', () => this.randomize());

        const saveBtn = document.getElementById('saveBtn');
        if (saveBtn) saveBtn.addEventListener('click', (e) => this.save(e));

        // Initial render
        this.updatePreview();

        logger.info('LevelStudio', 'Level Studio Initialized');
    }

    /**
     * Update the SVG preview
     */
    updatePreview() {
        this.preview.render(this.state);
    }

    /**
     * Handle a selection click on the accessory grid
     */
    handleSelection(e) {
        const item = e.target.closest('.acc-item');
        if (!item) return;

        const parent = item.parentElement;
        const siblings = parent.querySelectorAll('.acc-item');
        siblings.forEach(sib => sib.classList.remove('active'));
        item.classList.add('active');

        if (item.dataset.bg) this.state.bg = item.dataset.bg;
        if (item.dataset.surface) this.state.surface = item.dataset.surface;
        if (item.dataset.flora) this.state.flora = item.dataset.flora;
        if (item.dataset.sky) this.state.sky = item.dataset.sky;

        this.updatePreview();
        this.profiles.saveActive();
    }

    /**
     * Randomize all level settings
     */
    randomize() {
        const pick = (list) => list[Math.floor(Math.random() * list.length)];

        this.state.bg = pick(['day', 'night', 'sunset']);
        this.state.surface = pick(['normal', 'slippery', 'bouncy']);
        this.state.flora = pick(['none', 'flowers', 'mushrooms']);
        this.state.sky = pick(['clouds', 'stars', 'dragons']);

        this.updateUI();
        this.updatePreview();
        this.profiles.saveActive();
    }

    /**
     * Update UI active classes to match state
     */
    updateUI() {
        document.querySelectorAll('.acc-item').forEach(item => {
            item.classList.remove('active');
            if (item.dataset.bg === this.state.bg) item.classList.add('active');
            if (item.dataset.surface === this.state.surface) item.classList.add('active');
            if (item.dataset.flora === this.state.flora) item.classList.add('active');
            if (item.dataset.sky === this.state.sky) item.classList.add('active');
        });
    }

    /**
     * Save the current level config to the active profile
     */
    save(event) {
        if (this.profiles.saveActive()) {
            flashButton(event.target, 'Saved!', { className: 'btn-saved' });
        } else {
            flashButton(event.target, 'Could not save');
        }
    }
}

// Auto-init: patterns and stages are needed for level design, so load them first.
document.addEventListener('DOMContentLoaded', async () => {
    try {
        await Config.loadExternalConfig();
    } catch (error)
    {
        ErrorHandler.handle('LevelStudio', `Config load failed, using fallback content: ${error.message}`, false);
    }
    window.levelStudio = new LevelStudio();
});
