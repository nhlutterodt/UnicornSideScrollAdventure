/**
 * LEVEL_SYSTEM.js
 * Decoupled system for managing progression, difficulty, and environmental changes.
 */
import { Config } from '../Config.js';
import { logger, VerbosityLevel } from '../utils/Logger.js';
import { eventManager } from './EventManager.js';
import { Storage } from './Storage.js';
import { LEVEL_PROFILE_KEYS, validateLevelData } from '../ProfileSchemas.js';
import { loadActiveProfileData } from '../profiles/ProfileStore.js';
import { createLevelRun } from '../level/LevelRun.js';
import { buildCampaignLayout, campaignLevel } from '../level/Campaign.js';
import { fixedSpeedAt } from '../level/Playability.js';
import { applyWeather, weatherType } from '../level/Weather.js';

function lerp(a, b, t) {
    return a + (b - a) * t;
}

export class LevelSystem {
    /**
     * @param {Object} [options]
     * @param {number} [options.campaignLevel] - Play this curated level (1-based) instead of the active profile's layout
     */
    constructor(options = {}) {
        // A campaign level pins the stage, the speed range and the track, and ends at a finish line.
        this.campaign = campaignLevel(options.campaignLevel);
        this.distance = 0;
        this.level = 1;
        this.difficultyMultiplier = 1.0;

        const settings = Storage.load('game_settings', {});
        this.difficultyPresetName = this._resolveDifficultyName(settings?.difficulty);
        this.difficultyPreset = Config.DIFFICULTY_PRESETS[this.difficultyPresetName] || Config.DIFFICULTY_PRESETS.normal;
        
        this.gameSpeed = Config.INITIAL_GAME_SPEED * this.difficultyPreset.speedMultiplier;
        this.spawnInterval = Config.SPAWN_INTERVAL_START * this.difficultyPreset.spawnIntervalMultiplier;

        // Eases gameSpeed/spawnInterval toward their new level-derived targets over
        // Config.LEVEL_PROGRESSION.RAMP_DURATION_MS instead of snapping instantly.
        this.rampFrom = { speed: this.gameSpeed, spawnInterval: this.spawnInterval };
        this.rampTo = { speed: this.gameSpeed, spawnInterval: this.spawnInterval };
        this.rampElapsed = 0;
        this.rampDuration = 0;

        this.currentStage = null;
        // baseModifiers come from the stage; worldModifiers = base + the current weather
        this.baseModifiers = { gravityMultiplier: 1.0, timeScale: 1.0, friction: 1.0, bounciness: 0 };
        this.worldModifiers = { ...this.baseModifiers };
        this.weatherId = null;
        // Bonus room ({ until }) and the hazard-free stretch that covers it and its exit
        this.bonus = null;
        this.hazardFreeUntil = 0;
        this.finished = false;
        this.entityBudget = Config.COLLISION_SYSTEM.MAX_ENTITIES;
        this.stageSpawnRates = null;
        
        // Abstracted User Customization — load from active level profile
        this.userCustomization = this._loadActiveLevelConfig();

        // Seed, random streams and (procedural/custom) track for this run
        this.run = null;
        this.seedOverride = null;
        this._startRun();
        if (this.campaign) this.gameSpeed = this._campaignSpeed();

        this.init();
    }

    init() {
        this.updateStage();
        logger.info('LevelSystem', `Initialized with difficulty preset: ${this.difficultyPresetName}`);
        if (this.userCustomization) {
            logger.info('LevelSystem', 'User Customization Detected', this.userCustomization);
        }
    }

    /**
     * Builds the run (seed, random streams, level track) from the active
     * profile's layout. Called on construction and on every reset.
     * @private
     */
    _startRun() {
        const progression = Config.LEVEL_PROGRESSION;
        const layout = this.campaign
            ? buildCampaignLayout(this.campaign, Config.PATTERNS || {})
            : this.userCustomization?.layout || null;
        this.run = createLevelRun(layout, {
            patterns: Config.PATTERNS || {},
            stages: Config.STAGES || [],
            distancePerLevel: progression.DISTANCE_PER_LEVEL,
            // What the generator's playability check assumes about speed (see level/Playability.js)
            progression: {
                initialSpeed: Config.INITIAL_GAME_SPEED,
                maxSpeed: Config.MAX_GAME_SPEED,
                distancePerLevel: progression.DISTANCE_PER_LEVEL,
                speedPerLevel: progression.SPEED_INCREMENT_PER_LEVEL,
                rampSeconds: progression.RAMP_DURATION_MS / 1000
            }
        }, this.campaign ? null : this.seedOverride);
        logger.info('LevelSystem', `Run started: ${this.run.mode} layout, seed ${this.run.seed}`);
        eventManager.emit('LEVEL_RUN_STARTED', this.getRunInfo());
    }

    /**
     * Forces the seed of subsequent runs (null restores the layout's own seed).
     * Takes effect on the next reset().
     * @param {number|null} seed
     */
    setSeedOverride(seed) {
        this.seedOverride = Number.isFinite(seed) ? seed : null;
    }

    /**
     * Summary of the current run, for HUD/debug/game-over reporting.
     * @returns {{ mode: string, seed: number|null, trackActive: boolean }}
     */
    getRunInfo() {
        return {
            mode: this.run?.mode || 'endless',
            seed: this.run?.seed ?? null,
            trackActive: this._isTrackActive(),
            campaign: this.campaign ? { number: this.campaign.number, id: this.campaign.id, name: this.campaign.name } : null,
            finishAt: this.run?.finishAt ?? null
        };
    }

    /** True until a level track has placed everything and its last footprint has passed. @private */
    _isTrackActive() {
        const track = this.run?.track;
        return Boolean(track) && !track.isComplete(this.distance);
    }

    _resolveDifficultyName(name) {
        if (!name || typeof name !== 'string') return 'normal';
        if (Config.DIFFICULTY_PRESETS[name]) return name;
        return 'normal';
    }

    /**
     * Load the active level config from the profile system, with fallback chain:
     * 1. Active level profile (falling back to 'default', then any profile)
     * 2. Old single levelConfig key (migration path)
     * 3. Hardcoded defaults
     * @returns {Object|null} Level config or null if none
     * @private
     */
    _loadActiveLevelConfig() {
        const active = loadActiveProfileData({ ...LEVEL_PROFILE_KEYS, validate: validateLevelData });
        if (active) {
            logger.debug('LevelSystem', `Loaded active level profile: ${active.id}`);
            return active.data;
        }

        // Fall back to old single levelConfig key
        const oldConfig = Storage.load('levelConfig', null);
        if (oldConfig) {
            logger.debug('LevelSystem', 'Using legacy levelConfig');
            const result = validateLevelData(oldConfig);
            return result.data;
        }

        return null;
    }

    /**
     * Updates the level progression based on time/distance.
     * @param {number} dt 
     */
    update(dt) {
        const speed = this.gameSpeed;
        const deltaDist = speed * dt;
        this.distance += deltaDist;

        if (this.campaign) {
            // Curated levels set their own pace: no level-ups, no stage changes
            this.gameSpeed = this._campaignSpeed();
        } else {
            const { DISTANCE_PER_LEVEL } = Config.LEVEL_PROGRESSION;

            const newLevel = Math.floor(this.distance / DISTANCE_PER_LEVEL) + 1;
            if (newLevel > this.level) {
                this.levelUp(newLevel);
            }

            this._updateRamp(dt);
        }

        this._updateWeather();
        this._updateBonusRoom();
        this._checkFinish();
    }

    /** Speed of the campaign level at the current distance (same function the level QA uses). @private */
    _campaignSpeed() {
        const [start, end] = this.campaign.speed;
        return fixedSpeedAt({ start, end }, this.run?.finishAt || 0, this.distance) * this.difficultyPreset.speedMultiplier;
    }

    /** Applies the weather front the player is in to the world modifiers. @private */
    _updateWeather() {
        const id = (this.run?.weatherAt ? this.run.weatherAt(this.distance) : null) || null;
        if (id === this.weatherId) return;
        this.weatherId = id;
        this._applyModifiers();
        const type = weatherType(id);
        eventManager.emit('WEATHER_CHANGED', { id, name: type.name, icon: type.icon, hint: type.hint });
    }

    /** worldModifiers = stage modifiers + current weather. @private */
    _applyModifiers() {
        this.worldModifiers = applyWeather(this.baseModifiers, this.weatherId);
    }

    /**
     * Opens a bonus room: a hazard-free stretch the BonusSpawner fills with
     * star bits. Entering a portal while in a room extends it.
     */
    enterBonusRoom() {
        const rules = Config.BONUS_ROOM;
        this.bonus = { until: this.distance + rules.LENGTH };
        this.hazardFreeUntil = this.bonus.until + rules.EXIT_CLEARANCE;
        logger.game(VerbosityLevel.LOW, 'LevelSystem', '✨ Bonus room opened', { until: Math.round(this.bonus.until) });
        eventManager.emit('BONUS_ROOM_STARTED', { until: this.bonus.until, length: rules.LENGTH });
    }

    /** @private */
    _updateBonusRoom() {
        if (!this.bonus || this.distance < this.bonus.until) return;
        this.bonus = null;
        eventManager.emit('BONUS_ROOM_ENDED', {});
    }

    /** How far through a level with a finish line the player is (0..1), or null. */
    getProgress() {
        const finishAt = this.run?.finishAt;
        return finishAt ? Math.min(1, this.distance / finishAt) : null;
    }

    /** Announces the finish line once. @private */
    _checkFinish() {
        const finishAt = this.run?.finishAt;
        if (!finishAt || this.finished || this.distance < finishAt) return;
        this.finished = true;
        logger.game(VerbosityLevel.LOW, 'LevelSystem', '🏁 Finish line reached');
        eventManager.emit('LEVEL_FINISHED', { ...this.getRunInfo(), distance: this.distance });
    }

    /**
     * Target gameSpeed for a given level (the value a ramp eases toward).
     */
    _targetSpeedFor(level) {
        const { SPEED_INCREMENT_PER_LEVEL } = Config.LEVEL_PROGRESSION;
        return Math.min(
            Config.MAX_GAME_SPEED * this.difficultyPreset.speedMultiplier,
            (Config.INITIAL_GAME_SPEED + (level - 1) * SPEED_INCREMENT_PER_LEVEL) * this.difficultyPreset.speedMultiplier
        );
    }

    /**
     * Target spawnInterval for a given level (the value a ramp eases toward).
     */
    _targetSpawnIntervalFor(level) {
        const { SPAWN_INTERVAL_DECREMENT } = Config.LEVEL_PROGRESSION;
        return Math.max(
            Config.SPAWN_INTERVAL_MIN,
            (Config.SPAWN_INTERVAL_START - (level - 1) * SPAWN_INTERVAL_DECREMENT) * this.difficultyPreset.spawnIntervalMultiplier
        );
    }

    /**
     * Eases gameSpeed/spawnInterval from rampFrom toward rampTo over rampDuration
     * seconds. A no-op once the ramp completes (rampDuration reset to 0).
     */
    _updateRamp(dt) {
        if (this.rampDuration <= 0) return;

        this.rampElapsed += dt;
        const t = Math.min(1, this.rampElapsed / this.rampDuration);

        this.gameSpeed = lerp(this.rampFrom.speed, this.rampTo.speed, t);
        this.spawnInterval = lerp(this.rampFrom.spawnInterval, this.rampTo.spawnInterval, t);

        if (t >= 1) {
            this.rampDuration = 0;
        }
    }

    levelUp(newLevel) {
        this.level = newLevel;
        this.difficultyMultiplier = Math.min(
            Config.LEVEL_PROGRESSION.MAX_DIFFICULTY_MULTIPLIER,
            (1.0 + (this.level - 1) * Config.LEVEL_PROGRESSION.DIFFICULTY_INCREMENT_PER_LEVEL) * this.difficultyPreset.difficultyMultiplier
        );

        // Ease into the new speed/spawn-interval targets instead of snapping instantly.
        this.rampFrom = { speed: this.gameSpeed, spawnInterval: this.spawnInterval };
        this.rampTo = {
            speed: this._targetSpeedFor(this.level),
            spawnInterval: this._targetSpawnIntervalFor(this.level)
        };
        this.rampElapsed = 0;
        this.rampDuration = Config.LEVEL_PROGRESSION.RAMP_DURATION_MS / 1000;

        logger.info('LevelSystem', `Level Up! Now at Level ${this.level}`);
        logger.game(VerbosityLevel.LOW, 'LevelSystem', `📈 LEVEL UP → ${this.level}`, {
            difficulty: this.difficultyMultiplier.toFixed(2),
            gameSpeed: Math.round(this.rampTo.speed),
            spawnInterval: this.rampTo.spawnInterval.toFixed(2)
        });

        this.updateStage();

        eventManager.emit('LEVEL_UP', {
            level: this.level,
            speed: this.rampTo.speed,
            difficulty: this.difficultyMultiplier,
            stage: this.currentStage
        });
    }

    updateStage() {
        // Find the stage that matches current level (a campaign level names its stage)
        let stage = this.campaign
            ? Config.STAGES.find(s => s.name === this.campaign.stage) || Config.STAGES[0]
            : [...Config.STAGES].reverse().find(s => this.level >= s.levelStart);
        
        if (stage && stage !== this.currentStage) {
            // Apply User Customization as overrides if we are in the "Start Stage" (Level 1)
            if (this.level === 1 && this.userCustomization && !this.campaign) {
                stage = this._applyUserAbstractions(stage);
            }

            this.currentStage = stage;
            this.entityBudget = Number.isFinite(stage.entityBudget)
                ? stage.entityBudget
                : Config.COLLISION_SYSTEM.MAX_ENTITIES;
            this.stageSpawnRates = stage.spawnRates || null;
            this.baseModifiers = {
                gravityMultiplier: 1.0,
                timeScale: 1.0,
                friction: 1.0,
                bounciness: 0,
                ...stage.modifiers
            };
            this._applyModifiers();
            
            logger.info('LevelSystem', `Stage Changed: ${stage.name}`);
            eventManager.emit('STAGE_CHANGED', stage);
        }
    }

    getSpawnSettings() {
        const spawnRates = this.stageSpawnRates || {};
        const trackActive = this._isTrackActive();

        const obstacleMultiplier = Number.isFinite(spawnRates.obstacleIntervalMultiplier)
            ? spawnRates.obstacleIntervalMultiplier
            : 1.0;
        const platformMultiplier = Number.isFinite(spawnRates.platformIntervalMultiplier)
            ? spawnRates.platformIntervalMultiplier
            : 1.5;
        const itemMultiplier = Number.isFinite(spawnRates.itemIntervalMultiplier)
            ? spawnRates.itemIntervalMultiplier
            : 1.0;
        const cloudMultiplier = Number.isFinite(spawnRates.cloudIntervalMultiplier)
            ? spawnRates.cloudIntervalMultiplier
            : 1.0;

        return {
            obstacleInterval: this.spawnInterval * obstacleMultiplier,
            platformInterval: this.spawnInterval * platformMultiplier,
            itemInterval: Config.ITEM_SPAWN_INTERVAL * itemMultiplier,
            cloudInterval: Config.CLOUD_SPAWN_INTERVAL * cloudMultiplier,
            patternProbability: Number.isFinite(spawnRates.patternProbability)
                ? spawnRates.patternProbability
                : Config.PATTERN_PROBABILITY,
            patternCooldownFallback: Number.isFinite(spawnRates.patternCooldownFallback)
                ? spawnRates.patternCooldownFallback
                : Config.PATTERN_COOLDOWN_FALLBACK,
            entityBudget: this.entityBudget,
            // While a level track is playing it owns hazards and platforms;
            // classic random spawners only run in endless mode or after a
            // custom level ends with afterEnd: 'endless'. A bonus room keeps
            // hazards away until its exit runway has passed.
            classicHazards: !trackActive && this.distance >= this.hazardFreeUntil,
            classicPlatforms: !trackActive
        };
    }

    /**
     * Blends user abstraction settings from Level Studio into a stage config.
     * @param {Object} stage 
     * @returns {Object}
     */
    _applyUserAbstractions(stage) {
        const user = this.userCustomization;
        const mapping = Config.ENVIRONMENT_MAPPING;

        const customizedStage = JSON.parse(JSON.stringify(stage)); // Deep copy
        customizedStage.name = `Custom ${stage.name}`;

        // Blend Theme
        if (user.bg === 'night') customizedStage.theme.background = '#1a1a2e';
        if (user.bg === 'sunset') customizedStage.theme.background = '#e94560';
        
        if (user.flora === 'flowers') customizedStage.theme.elements.push('🌸', '🌹');
        if (user.flora === 'mushrooms') customizedStage.theme.elements.push('🍄', '🍄');

        // Blend Modifiers from Mapping
        if (mapping.surfaces[user.surface]) {
            Object.assign(customizedStage.modifiers, mapping.surfaces[user.surface]);
        }
        if (mapping.skies[user.sky]) {
            Object.assign(customizedStage.modifiers, mapping.skies[user.sky]);
        }

        return customizedStage;
    }

    reset() {
        this.distance = 0;
        this.level = 1;
        this.difficultyMultiplier = 1.0;
        const settings = Storage.load('game_settings', {});
        this.difficultyPresetName = this._resolveDifficultyName(settings?.difficulty);
        this.difficultyPreset = Config.DIFFICULTY_PRESETS[this.difficultyPresetName] || Config.DIFFICULTY_PRESETS.normal;
        this.gameSpeed = Config.INITIAL_GAME_SPEED * this.difficultyPreset.speedMultiplier;
        this.spawnInterval = Config.SPAWN_INTERVAL_START * this.difficultyPreset.spawnIntervalMultiplier;

        // Clear any in-progress ramp so a new run doesn't inherit the previous one's easing
        this.rampFrom = { speed: this.gameSpeed, spawnInterval: this.spawnInterval };
        this.rampTo = { speed: this.gameSpeed, spawnInterval: this.spawnInterval };
        this.rampElapsed = 0;
        this.rampDuration = 0;

        // Reload user config in case they changed it in the lab
        this.userCustomization = this._loadActiveLevelConfig();
        this._startRun();
        if (this.campaign) this.gameSpeed = this._campaignSpeed();
        this.updateStage();

        // Weather, bonus room and finish line belong to the run that just ended
        this.finished = false;
        this.hazardFreeUntil = 0;
        if (this.bonus) {
            this.bonus = null;
            eventManager.emit('BONUS_ROOM_ENDED', {});
        }
        this.weatherId = null;
        this._applyModifiers();
        eventManager.emit('WEATHER_CHANGED', { id: null, name: '', icon: '', hint: '' });
    }
}
