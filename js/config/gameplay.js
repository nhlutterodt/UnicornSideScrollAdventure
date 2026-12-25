/**
 * config/gameplay.js
 * Gameplay tuning: world physics, input forgiveness, progression/difficulty,
 * spawning cadence, platforms, items and hazard/environment rule tables.
 * Spread into the unified `Config` object by js/Config.js.
 */
export const GAMEPLAY_CONFIG = {
    // --- Physics & World ---
    GRAVITY: 1500,        
    JUMP_FORCE: -650,     
    GROUND_HEIGHT: 60,
    INITIAL_GAME_SPEED: 350,   
    MAX_GAME_SPEED: 1200,

    // --- Input Forgiveness ---
    // Consumed by InputBuffer via Player.jump() for coyote time / jump buffering.
    INPUT_TIMING: {
        JUMP_COYOTE_MS: 120,
        JUMP_BUFFER_MS: 120
    },

    // --- Progression & Leveling ---
    // The LevelSystem consumes this to determine stage changes
    LEVEL_PROGRESSION: {
        DISTANCE_PER_LEVEL: 2000,
        SPEED_INCREMENT_PER_LEVEL: 40,
        SPAWN_INTERVAL_DECREMENT: 0.1,
        DIFFICULTY_INCREMENT_PER_LEVEL: 0.1,
        MAX_DIFFICULTY_MULTIPLIER: 2.5,
        // How long (ms) a level-up's speed/spawn-interval change takes to ease in,
        // instead of snapping instantly.
        RAMP_DURATION_MS: 3000
    },

    // --- Difficulty Presets ---
    // Multipliers are applied by LevelSystem based on settings difficulty.
    DIFFICULTY_PRESETS: {
        easy: {
            speedMultiplier: 0.85,
            spawnIntervalMultiplier: 1.2,
            difficultyMultiplier: 0.9,
            safeStartMultiplier: 1.25
        },
        normal: {
            speedMultiplier: 1.0,
            spawnIntervalMultiplier: 1.0,
            difficultyMultiplier: 1.0,
            safeStartMultiplier: 1.0
        },
        hard: {
            speedMultiplier: 1.2,
            spawnIntervalMultiplier: 0.85,
            difficultyMultiplier: 1.15,
            safeStartMultiplier: 0.8
        }
    },

    // --- Safe Start ---
    // Gives new runs a clear runway before any damaging hazard can spawn.
    SAFE_START: {
        FIRST_HAZARD_DELAY_MS: 2500
    },

    // --- Hazard Interactions ---
    // Maps sorted hazard-type pairs to collision action rules and visual effects.
    HAZARD_INTERACTIONS: {
        'ice_spike+lava_geyser': {
            action: 'destroy_both',
            particleEffect: 'STEAM_BURST',
            particleColor: '#ffffff'
        },
        'ice_spike+neon_barrier': {
            action: 'destroy_first', // Neon barrier shatters the ice spike
            particleEffect: 'IMPACT_SPARK',
            particleColor: '#82ccdd'
        },
        'lava_geyser+neon_barrier': {
            action: 'destroy_both', // Lava shorts out neon barrier
            particleEffect: 'ROAR',
            particleColor: '#ffa500'
        }
    },

    // --- Abstracted Customization Mapping ---
    // Maps Level Studio terms to actual game modifiers
    ENVIRONMENT_MAPPING: {
        surfaces: {
            normal: { bounciness: 0 },
            slippery: { bounciness: 0.1 },
            bouncy: { bounciness: 0.8 }
        },
        paces: {
            zen: { gravityMultiplier: 0.85 },
            normal: { gravityMultiplier: 1.0 },
            turbo: { gravityMultiplier: 1.15 }
        },
        skies: {
            clouds: { gravityMultiplier: 0.9 },
            stars: { gravityMultiplier: 1.0 },
            dragons: { gravityMultiplier: 0.7 }
        }
    },

    // --- Item System ---
    ITEM_TYPES: {
        ABILITY: 'ability',
        LIFE: 'life',
        PHYSICS: 'physics',
        INVINCIBILITY: 'invincibility',
        WORLD: 'world', // Affects the entire world/time
        SCORE: 'score'  // Adds `value` points (star bits)
    },
    ITEM_SPAWN_INTERVAL: 8.0,

    // --- Environment destruction (entities/Breakable.js, DestructionSystem.js) ---
    DESTRUCTION: {
        POINTS: 3,
        LOOT_ITEM: 'star_bit',
        LOOT_COUNT: 2
    },

    // --- Bonus rooms (entered through a bonus_portal) ---
    BONUS_ROOM: {
        LENGTH: 2200,          // World distance the room lasts
        EXIT_CLEARANCE: 350,   // Hazard-free runway after it ends
        STAR_SPACING: 110,     // Distance between star bits
        REWARD_ITEM: 'invincibility_star'
    },

    // --- Spawning Logic ---
    SPAWN_INTERVAL_MIN: 1.0,   
    SPAWN_INTERVAL_START: 2.0,
    PATTERN_PROBABILITY: 0.25,
    PATTERN_COOLDOWN_FALLBACK: 1000,
    CLOUD_SPAWN_INTERVAL: 2.5,
    PARTICLE_TRAIL_INTERVAL: 0.05,

    // Platforms
    PLATFORM_PLACEMENT_MODE: 'probabilistic', 
    PLATFORM_PROBABILITY: 0.3,
    CRUMBLING_PLATFORM_PROBABILITY: 0.15,
    CRUMBLING_PLATFORM_DELAY: 0.4,
    JUMP_PAD_ON_PLATFORM_PROBABILITY: 0.10,
    PLATFORM_MIN_WIDTH: 100,
    PLATFORM_MAX_WIDTH: 300,
    PLATFORM_HEIGHT: 20,
    PLATFORM_VERTICAL_RANGE: [200, 450],     
};
