/**
 * config/engine.js
 * Engine/system tuning that is not gameplay balance: impact feedback,
 * particle budgets, collision ceilings and debug flags.
 * Spread into the unified `Config` object by js/Config.js.
 */
export const ENGINE_CONFIG = {
    // --- Impact Feedback (screen shake + hit-stop) ---
    // Consumed by FeedbackSystem. `intensity` scales shake magnitude only, so it can be
    // dialed down (e.g. a future accessibility setting) without touching hit-stop timing.
    FEEDBACK: {
        intensity: 1.0,
        screenShakeEnabled: true,
        hitStopEnabled: true,
        presets: {
            medium: { hitStopMs: 60, shakeMagnitude: 4, shakeDurationMs: 150 },
            heavy: { hitStopMs: 100, shakeMagnitude: 8, shakeDurationMs: 250 }
        }
    },

    // --- System & Debug ---
    DEBUG: false,
    SHOW_COLLIDERS: false,
    LOG_LEVEL: 'NONE', // NONE, INFO, DEBUG

    // --- Particle System ---
    PARTICLE_SYSTEM: {
        MAX_PARTICLES: 512,
        TIER2_MAX_ACTIVE: 64,
        TIER2_MAX_CHECKS_PER_FRAME: 256,
        DESPAWN_MARGIN: 200
    },

    // --- Collision System ---
    // CollisionSystem.resolve() is an intentional O(n^2) nested loop (fine for a
    // side-scroller's normal entity counts). MAX_ENTITIES documents the ceiling
    // that assumption is good for - CollisionSystem logs a warning if the live
    // entity count ever exceeds it (e.g. a spawn/despawn leak), rather than
    // silently letting the per-frame cost grow unbounded. A spatial grid is the
    // option if this ceiling is ever legitimately exceeded by design.
    COLLISION_SYSTEM: {
        MAX_ENTITIES: 150
    },
};
