import { readFileSync } from 'fs';
import { Config } from '../Config.js';
import { Player } from '../entities/Player.js';
import { JumpPad } from '../entities/JumpPad.js';
import { IceSpike, LavaGeyser, NeonBarrier } from '../entities/SpecialHazards.js';
import { Breakable } from '../entities/Breakable.js';
import { engineRegistry } from '../core/Registry.js';
import { HAZARD_SIZE } from './LevelEntities.js';
import {
    FixedEnv, PLAY_PHYSICS, PLAY_PROGRESSION, PRESET_SPEEDS, ProgressionEnv,
    checkPlayable, fixedSpeedAt, stageHazardIds
} from './Playability.js';

const STAGES = JSON.parse(readFileSync('js/config/stages.json', 'utf8')).stages;
const PATTERNS = JSON.parse(readFileSync('js/config/patterns.json', 'utf8')).patterns;
const stageNamed = (name) => STAGES.find(s => s.name === name);

/** One inline segment at 2000px, run at a fixed speed in a stage, optionally in weather. */
function check(entities, { stage = 'Morning Meadow', speed = 350, weather = null } = {}) {
    const stageData = stageNamed(stage);
    return checkPlayable({
        segments: [{ at: 2000, entities }],
        patterns: PATTERNS,
        hazardIdsAt: () => stageHazardIds(stageData),
        env: new FixedEnv({ speed: { start: speed, end: speed }, length: 5000, stage: stageData, weatherAt: () => weather })
    });
}

describe('the solver models the real game', () => {
    afterEach(() => engineRegistry.clear());

    test('physics constants match Config and the entity classes', () => {
        expect(PLAY_PHYSICS.gravity).toBe(Config.GRAVITY);
        expect(PLAY_PHYSICS.jumpForce).toBe(Config.JUMP_FORCE);
        expect(PLAY_PHYSICS.groundHeight).toBe(Config.GROUND_HEIGHT);

        const player = new Player();
        expect(PLAY_PHYSICS.playerX).toBe(player.x);
        expect(PLAY_PHYSICS.playerWidth).toBe(player.width);
        expect(PLAY_PHYSICS.playerHeight).toBe(player.height);
        expect(PLAY_PHYSICS.playerPadding).toBe(player.collisionPadding);

        expect(PLAY_PHYSICS.jumpPadWidth).toBe(JumpPad.WIDTH);
        expect(PLAY_PHYSICS.jumpPadHeight).toBe(JumpPad.HEIGHT);
        expect(PLAY_PHYSICS.jumpPadBoost).toBe(JumpPad.BOOST);
    });

    test('speed progression and difficulty presets match Config', () => {
        expect(PLAY_PROGRESSION.initialSpeed).toBe(Config.INITIAL_GAME_SPEED);
        expect(PLAY_PROGRESSION.maxSpeed).toBe(Config.MAX_GAME_SPEED);
        expect(PLAY_PROGRESSION.distancePerLevel).toBe(Config.LEVEL_PROGRESSION.DISTANCE_PER_LEVEL);
        expect(PLAY_PROGRESSION.speedPerLevel).toBe(Config.LEVEL_PROGRESSION.SPEED_INCREMENT_PER_LEVEL);
        expect(PLAY_PROGRESSION.rampSeconds).toBe(Config.LEVEL_PROGRESSION.RAMP_DURATION_MS / 1000);
        for (const [name, multiplier] of Object.entries(PRESET_SPEEDS)) {
            expect(Config.DIFFICULTY_PRESETS[name].speedMultiplier).toBe(multiplier);
        }
    });

    test('hazard sizes match what the entities build by default', () => {
        const sizeOf = (entity) => ({ width: entity.width, height: entity.height });
        expect(sizeOf(new IceSpike(0, 0))).toEqual(HAZARD_SIZE.ice_spike);
        expect(sizeOf(new LavaGeyser(0, 0))).toEqual(HAZARD_SIZE.lava_geyser);
        expect(sizeOf(new NeonBarrier(0, 0))).toEqual(HAZARD_SIZE.neon_barrier);
        expect(sizeOf(new Breakable(0, 0))).toEqual(HAZARD_SIZE.breakable);
    });
});

describe('checkPlayable', () => {
    test('an empty level and a single crystal are playable', () => {
        expect(check([]).playable).toBe(true);
        expect(check([{ type: 'hazard', dx: 0 }]).playable).toBe(true);
    });

    test('a wall taller than a jump is not, and the block point is reported', () => {
        const result = check([{ type: 'obstacle', dx: 0, width: 40, height: 300 }]);
        expect(result.playable).toBe(false);
        expect(result.blockedAt).toBeGreaterThan(1500);
        expect(result.blockedAt).toBeLessThan(2100);
    });

    test('a hazard strip longer than a jump is not', () => {
        expect(check([{ type: 'obstacle', dx: 0, width: 600, height: 40 }]).playable).toBe(false);
    });

    test('a platform makes a long strip crossable', () => {
        const strip = { type: 'obstacle', dx: 150, width: 420, height: 40 };
        expect(check([strip]).playable).toBe(false);
        expect(check([{ type: 'platform', dx: 0, dy: -90, width: 640 }, strip]).playable).toBe(true);
    });

    test('a jump pad clears a wall no normal jump can', () => {
        const wall = { type: 'obstacle', dx: 260, width: 40, height: 190 };
        expect(check([wall]).playable).toBe(false);
        expect(check([{ type: 'jump_pad', dx: 0 }, wall]).playable).toBe(true);
    });

    test('heavy gravity shrinks the jump; an updraft gives it back', () => {
        const wall = [{ type: 'obstacle', dx: 0, width: 40, height: 100 }];
        expect(check(wall, { stage: 'Morning Meadow' }).playable).toBe(true);
        expect(check(wall, { stage: 'Gravity Void', speed: 400 }).playable).toBe(false);
        expect(check(wall, { stage: 'Gravity Void', speed: 400, weather: 'updraft' }).playable).toBe(true);
    });

    test('stops checking at `until`', () => {
        const result = checkPlayable({
            segments: [{ at: 5000, entities: [{ type: 'obstacle', dx: 0, width: 40, height: 300 }] }],
            patterns: PATTERNS,
            until: 3000,
            env: new FixedEnv({ speed: { start: 350, end: 350 }, length: 3000, stage: stageNamed('Morning Meadow') })
        });
        expect(result.playable).toBe(true);
    });
});

describe('environments', () => {
    test('fixedSpeedAt eases from start to end over the level', () => {
        const speed = { start: 300, end: 500 };
        expect(fixedSpeedAt(speed, 1000, 0)).toBe(300);
        expect(fixedSpeedAt(speed, 1000, 500)).toBe(400);
        expect(fixedSpeedAt(speed, 1000, 5000)).toBe(500);
    });

    test('ProgressionEnv levels up and changes stage with distance', () => {
        const env = new ProgressionEnv({ stages: STAGES });
        expect(env.speed).toBe(Config.INITIAL_GAME_SPEED);
        expect(env.stage.name).toBe('Morning Meadow');
        for (let i = 0; i < 60 * 40; i++) env.step(1 / 60);
        expect(env.level).toBeGreaterThan(4);
        expect(env.speed).toBeGreaterThan(Config.INITIAL_GAME_SPEED);
        expect(env.stage.name).not.toBe('Morning Meadow');
    });
});
