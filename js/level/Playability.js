import { GENERIC_HAZARD, HAZARD_SIZE, HAZARD_TYPES, isGroundHazard, isPlatform } from './LevelEntities.js';
import { applyWeather } from './Weather.js';

/**
 * level/Playability.js
 * Proves that a level can be finished. It replays the player's real physics
 * (gravity, jump, one-way platforms, crumbling platforms, jump pads, bouncy
 * ground) against a level's segments and searches every jump timing, keeping
 * the set of states the player could be in at each frame. A level is playable
 * when that set never empties.
 *
 * It is deliberately stricter than the game, so "playable" means playable by a
 * person and not only by a frame-perfect bot:
 *   - hazards are widened by `marginTime` of travel on each side and raised by
 *     `marginY`, so every jump has a timing window;
 *   - a generic hazard is as wide and as tall as the worst hazard its stage can
 *     roll;
 *   - the solver never uses coyote time, jump buffering, extra lives or
 *     power-ups, and it treats breakable blocks as solid.
 *
 * Speed and world modifiers come from an "environment" that mirrors
 * LevelSystem (progression runs) or a fixed-speed campaign level.
 *
 * No DOM, no Config: callers pass content in. `Playability.test.js` pins the
 * constants below to Config and the entity classes.
 */

export const PLAY_PHYSICS = Object.freeze({
    gravity: 1500,
    jumpForce: -650,
    groundHeight: 60,
    logicalHeight: 600,
    playerX: 80,
    playerWidth: 50,
    playerHeight: 50,
    playerPadding: 10,
    platformMinWidth: 100,
    platformHeight: 20,
    jumpPadWidth: 40,
    jumpPadHeight: 16,
    jumpPadBoost: 1.7,
    crumbleDelay: 0.4
});

export const PLAY_PROGRESSION = Object.freeze({
    initialSpeed: 350,
    maxSpeed: 1200,
    distancePerLevel: 2000,
    speedPerLevel: 40,
    rampSeconds: 3
});

/** Speed multipliers of the difficulty presets a level must be playable at. */
export const PRESET_SPEEDS = Object.freeze({ easy: 0.85, normal: 1, hard: 1.2 });

const MAX_STATES = 6000;

// Box kinds as numbers for the solver's inner loop; platforms are >= K_PLATFORM
const K_HAZARD = 0;
const K_PAD = 1;
const K_PLATFORM = 2;
const K_CRUMBLING = 3;
const KIND_CODE = { hazard: K_HAZARD, pad: K_PAD, platform: K_PLATFORM, crumbling: K_CRUMBLING };

/** Hazard ids a stage can roll for a generic `hazard` placement. */
export function stageHazardIds(stage) {
    const ids = Array.isArray(stage?.hazards) ? stage.hazards.map(h => h.id).filter(id => HAZARD_SIZE[id]) : [];
    return ids.length > 0 ? ids : ['obstacle'];
}

/**
 * Collision boxes (world coordinates: x is world distance, y is screen y) for
 * the placements of one segment.
 * @param {Object[]} entities - Placements (see LevelEntities.js)
 * @param {number} at - World distance of the chunk origin
 * @param {string[]} [hazardIds] - What a generic hazard may become; default all
 * @param {Object} [physics]
 * @returns {Array<{ kind: string, x: number, w: number, y: number, h: number }>}
 */
export function placementBoxes(entities, at, hazardIds = HAZARD_TYPES, physics = PLAY_PHYSICS) {
    const groundY = physics.logicalHeight - physics.groundHeight;
    const boxes = [];
    for (const ent of entities) {
        const x = at + ent.dx;
        const dy = ent.dy || 0;
        if (isPlatform(ent.type)) {
            boxes.push({
                kind: ent.type === 'crumbling_platform' ? 'crumbling' : 'platform',
                x, w: ent.width || physics.platformMinWidth, y: groundY + dy, h: ent.height || physics.platformHeight
            });
        } else if (ent.type === 'jump_pad') {
            boxes.push({ kind: 'pad', x, w: physics.jumpPadWidth, y: groundY + dy - physics.jumpPadHeight, h: physics.jumpPadHeight });
        } else if (isGroundHazard(ent.type)) {
            const ids = ent.type === GENERIC_HAZARD ? hazardIds : [ent.type];
            const width = ent.width || Math.max(...ids.map(id => HAZARD_SIZE[id].width));
            const height = ent.height || Math.max(...ids.map(id => HAZARD_SIZE[id].height));
            boxes.push({ kind: 'hazard', x, w: width, y: groundY - height + dy, h: height });
        }
    }
    return boxes;
}

const lerp = (a, b, t) => a + (b - a) * t;

/** The stage LevelSystem.updateStage() picks for a level number. */
function stageForLevel(stages, level) {
    let found = null;
    for (const stage of stages) {
        if (level >= stage.levelStart) found = stage;
    }
    return found || stages[0] || null;
}

/**
 * Environment of a normal run: speed and stage follow distance exactly as
 * LevelSystem does (level-ups every `distancePerLevel`, speed eased over
 * `rampSeconds`).
 */
export class ProgressionEnv {
    /**
     * @param {Object} [options]
     * @param {Array} [options.stages]
     * @param {Object} [options.progression]
     * @param {number} [options.speedMultiplier=1] - Difficulty preset multiplier
     * @param {Function} [options.weatherAt] - (distance) => weather id or null
     * @param {number} [options.startDistance=0] - Start mid-run, at that level's settled speed
     */
    constructor(options = {}) {
        this.stages = options.stages || [];
        this.progression = { ...PLAY_PROGRESSION, ...(options.progression || {}) };
        this.multiplier = options.speedMultiplier || 1;
        this.weatherAt = options.weatherAt || null;
        this.distance = Math.max(0, options.startDistance || 0);
        this.level = Math.floor(this.distance / this.progression.distancePerLevel) + 1;
        this.speed = this._target(this.level);
        this.rampFrom = this.speed;
        this.rampTo = this.speed;
        this.rampElapsed = 0;
        this.rampDuration = 0;
        this.stage = stageForLevel(this.stages, this.level);
    }

    _target(level) {
        const p = this.progression;
        return Math.min(p.maxSpeed * this.multiplier, (p.initialSpeed + (level - 1) * p.speedPerLevel) * this.multiplier);
    }

    step(dt) {
        this.distance += this.speed * dt;
        const level = Math.floor(this.distance / this.progression.distancePerLevel) + 1;
        if (level > this.level) {
            this.level = level;
            this.rampFrom = this.speed;
            this.rampTo = this._target(level);
            this.rampElapsed = 0;
            this.rampDuration = this.progression.rampSeconds;
            this.stage = stageForLevel(this.stages, level);
        }
        if (this.rampDuration > 0) {
            this.rampElapsed += dt;
            const t = Math.min(1, this.rampElapsed / this.rampDuration);
            this.speed = lerp(this.rampFrom, this.rampTo, t);
            if (t >= 1) this.rampDuration = 0;
        }
    }

    modifiers() {
        return applyWeather(this.stage?.modifiers, this.weatherAt ? this.weatherAt(this.distance) : null);
    }

    clone() {
        return Object.assign(Object.create(ProgressionEnv.prototype), this);
    }
}

/**
 * Speed of a fixed-speed level at a distance: eases linearly from `start` to
 * `end` over `length`. LevelSystem uses this same function for campaign levels.
 * @param {{ start: number, end: number }} speed
 * @param {number} length
 * @param {number} distance
 * @returns {number}
 */
export function fixedSpeedAt(speed, length, distance) {
    const t = length > 0 ? Math.min(1, Math.max(0, distance) / length) : 1;
    return lerp(speed.start, speed.end, t);
}

/** Environment of a campaign level: one stage, speed from `fixedSpeedAt`. */
export class FixedEnv {
    /**
     * @param {Object} options
     * @param {{ start: number, end: number }} options.speed
     * @param {number} options.length
     * @param {Object} [options.stage]
     * @param {number} [options.speedMultiplier=1]
     * @param {Function} [options.weatherAt]
     */
    constructor(options) {
        this.speedRange = options.speed;
        this.length = options.length;
        this.stage = options.stage || null;
        this.multiplier = options.speedMultiplier || 1;
        this.weatherAt = options.weatherAt || null;
        this.distance = 0;
        this.speed = fixedSpeedAt(this.speedRange, this.length, 0) * this.multiplier;
    }

    step(dt) {
        this.distance += this.speed * dt;
        this.speed = fixedSpeedAt(this.speedRange, this.length, this.distance) * this.multiplier;
    }

    modifiers() {
        return applyWeather(this.stage?.modifiers, this.weatherAt ? this.weatherAt(this.distance) : null);
    }

    clone() {
        return Object.assign(Object.create(FixedEnv.prototype), this);
    }
}

/**
 * Advances the set of reachable player states through a level, frame by frame.
 * Boxes can be added as the level is built, so the procedural generator can
 * test a candidate segment on a clone and keep it only if the player survives.
 */
export class PlayabilityRunner {
    /**
     * @param {Object} options
     * @param {ProgressionEnv|FixedEnv} options.env
     * @param {Object} [options.physics]
     * @param {number} [options.dt=1/60]
     * @param {number} [options.marginTime=0.05] - Seconds of travel added to each side of a hazard
     * @param {number} [options.marginY=6] - Pixels added to the top of a hazard
     */
    constructor(options) {
        this.env = options.env;
        this.physics = options.physics || PLAY_PHYSICS;
        this.dt = options.dt || 1 / 60;
        this.marginTime = options.marginTime ?? 0.05;
        this.marginY = options.marginY ?? 6;
        this.boxes = [];
        this.lo = 0;
        this.nextId = 0;
        this.blockedAt = null;
        const groundTop = this.physics.logicalHeight - this.physics.groundHeight - this.physics.playerHeight;
        this.states = [{ y: groundTop, vy: 0, g: true, cr: -1, ct: 0 }];
    }

    /** True while at least one way through is left. */
    get alive() {
        return this.states.length > 0;
    }

    /** Adds collision boxes (see placementBoxes). */
    addBoxes(boxes) {
        for (const box of boxes) this.boxes.push({ ...box, id: this.nextId++, k: KIND_CODE[box.kind] });
        const tail = this.boxes.slice(this.lo).sort((a, b) => a.x - b.x);
        this.boxes.length = this.lo;
        this.boxes.push(...tail);
    }

    /**
     * Runs until the world has scrolled to `distance`.
     * @returns {boolean} Whether the player can still be alive there
     */
    advanceTo(distance) {
        while (this.states.length > 0 && this.env.distance < distance) this._step();
        return this.states.length > 0;
    }

    clone() {
        const copy = Object.assign(Object.create(PlayabilityRunner.prototype), this);
        copy.env = this.env.clone();
        copy.boxes = this.boxes.slice(this.lo); // boxes already behind the player are dropped
        copy.lo = 0;
        copy.states = this.states.slice();
        return copy;
    }

    /**
     * One frame for every reachable state. This is the generator's inner loop
     * (it runs while the game is playing), so it avoids per-state closures and
     * string keys: states are de-duplicated on one packed number.
     */
    _step() {
        const { physics: p, dt, marginY } = this;
        const prevD = this.env.distance;
        this.env.step(dt);
        const D = this.env.distance;
        const mods = this.env.modifiers();
        const gravity = p.gravity * (mods.gravityMultiplier || 1);
        const bounce = mods.bounciness || 0;
        const bouncy = bounce > 0.1;
        const margin = this.env.speed * this.marginTime;
        const px = p.playerX;
        const pw = p.playerWidth;
        const ph = p.playerHeight;
        const pad = p.playerPadding;
        const groundTop = p.logicalHeight - p.groundHeight - ph;
        const boxes = this.boxes;

        while (this.lo < boxes.length && boxes[this.lo].x + boxes[this.lo].w + margin - D < px - 40) this.lo++;
        const active = [];
        for (let i = this.lo; i < boxes.length && boxes[i].x - prevD < px + pw + margin + 40; i++) active.push(boxes[i]);
        const activeCount = active.length;

        const seen = new Set();
        const next = [];
        // `crIndex` is the crumbling box's position in `active` (+1), so the key stays small
        const keep = (y, vy, g, cr, ct, crIndex) => {
            if (next.length >= MAX_STATES) return;
            const key = ((((Math.round(y * 2) + 4096) * 1024 + (Math.round(vy / 5) + 512)) * 2 + (g ? 1 : 0)) * 32
                + Math.round(ct * 60)) * 256 + crIndex;
            if (seen.has(key)) return;
            seen.add(key);
            next.push({ y, vy, g, cr, ct });
        };

        const states = this.states;
        for (let s = 0; s < states.length; s++) {
            const state = states[s];
            let y = state.y;
            let vy = state.vy;
            let g = state.g;
            let cr = state.cr;
            let ct = state.ct;
            let crIndex = 0;
            if (cr !== -1) {
                for (let i = 0; i < activeCount; i++) {
                    if (active[i].id === cr) {
                        crIndex = Math.min(255, i + 1);
                        break;
                    }
                }
                if (crIndex === 0) {
                    // The crumbling platform is behind the player: it no longer matters
                    cr = -1;
                    ct = 0;
                } else if (ct > 0) {
                    ct = Math.max(0, ct - dt);
                }
            }
            const gone = ct <= 0 ? cr : -2; // id of the crumbled (no longer solid) platform, if any
            const prevY = y;

            // --- Player.update ---
            if (!g) {
                vy += gravity * dt;
            } else if (y < groundTop - 5) {
                let supported = false;
                for (let i = 0; i < activeCount && !supported; i++) {
                    const box = active[i];
                    supported = box.k >= K_PLATFORM && box.id !== gone &&
                        px < box.x - prevD + box.w && px + pw > box.x - prevD && Math.abs(y + ph - box.y) < 5;
                }
                if (!supported) g = false;
            }
            y += vy * dt;
            if (y >= groundTop) {
                if (bouncy && Math.abs(vy) > 100) {
                    y = groundTop - 2;
                    vy = -vy * bounce;
                    g = false;
                } else {
                    y = groundTop;
                    vy = 0;
                    g = true;
                }
            }

            // --- CollisionSystem.resolve ---
            let dead = false;
            let support = null;
            let launcher = null;
            for (let i = 0; i < activeCount; i++) {
                const box = active[i];
                const bx = box.x - D;
                if (box.k === K_HAZARD) {
                    if (px < bx + box.w + margin - pad && px + pw - pad > bx - margin &&
                        y < box.y + box.h - pad && y + ph - pad > box.y - marginY) {
                        dead = true;
                        break;
                    }
                } else if (box.k === K_PAD) {
                    if (vy >= 0 && px < bx + box.w - pad && px + pw - pad > bx &&
                        y < box.y + box.h - pad && y + ph - pad > box.y) {
                        launcher = box;
                    }
                } else if (box.id !== gone && vy >= 0 && px < bx + box.w && px + pw > bx &&
                    prevY + ph <= box.y && y + ph >= box.y) {
                    if (!support || box.y < support.y) support = box;
                }
            }
            if (dead) continue;

            if (support) {
                if (bouncy && Math.abs(vy) > 100) {
                    y = support.y - ph - 2;
                    vy = -vy * bounce;
                    g = false;
                } else {
                    y = support.y - ph;
                    vy = 0;
                    g = true;
                }
                if (support.k === K_CRUMBLING && cr !== support.id) {
                    cr = support.id;
                    ct = p.crumbleDelay;
                    crIndex = Math.min(255, active.indexOf(support) + 1);
                }
            }
            if (launcher) {
                y = launcher.y - ph - 5;
                vy = p.jumpForce * p.jumpPadBoost;
                g = false;
            }

            keep(y, vy, g, cr, ct, crIndex);
            if (g) keep(y, p.jumpForce, false, cr, ct, crIndex); // the player presses jump
        }

        this.states = next;
        if (next.length === 0 && this.blockedAt === null) this.blockedAt = Math.round(D);
    }
}

/**
 * Checks a whole list of segments against one environment.
 * @param {Object} options
 * @param {Object[]} options.segments - { at, chunk } / { at, entities }
 * @param {Object} [options.patterns] - Pattern map for chunk lookups
 * @param {ProgressionEnv|FixedEnv} options.env
 * @param {Function} [options.hazardIdsAt] - (distance) => hazard ids a generic hazard can become there
 * @param {number} [options.until] - Distance to run to; default 600 past the last segment
 * @param {Object} [options.runner] - Extra PlayabilityRunner options (margins, physics)
 * @returns {{ playable: boolean, blockedAt: number|null }}
 */
export function checkPlayable(options) {
    const { segments, patterns = {}, env, hazardIdsAt = null } = options;
    const runner = new PlayabilityRunner({ env, ...(options.runner || {}) });
    let end = 0;
    const boxes = [];
    for (const segment of segments) {
        const entities = Array.isArray(segment.entities) ? segment.entities : patterns[segment.chunk]?.entities;
        if (!Array.isArray(entities)) continue;
        const segmentBoxes = placementBoxes(entities, segment.at, hazardIdsAt ? hazardIdsAt(segment.at) : HAZARD_TYPES, runner.physics);
        for (const box of segmentBoxes) end = Math.max(end, box.x + box.w);
        boxes.push(...segmentBoxes);
    }
    runner.addBoxes(boxes);
    const playable = runner.advanceTo(Number.isFinite(options.until) ? options.until : end + 600);
    return { playable, blockedAt: runner.blockedAt };
}
