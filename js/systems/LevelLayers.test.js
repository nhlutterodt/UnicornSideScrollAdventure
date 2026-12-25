import { jest } from '@jest/globals';
import { readFileSync } from 'fs';
import { Config } from '../Config.js';
import { engineRegistry } from '../core/Registry.js';
import { eventManager } from './EventManager.js';
import { CollisionSystem } from './CollisionSystem.js';
import { Storage } from './Storage.js';
import { AbilityManager } from './AbilityManager.js';
import { DestructionSystem } from './DestructionSystem.js';
import { CampaignProgress } from './CampaignProgress.js';
import { LevelSystem } from './LevelSystem.js';
import { WeatherSystem } from './WeatherSystem.js';
import { TrackSpawner } from './spawners/TrackSpawner.js';
import { BonusSpawner } from './spawners/BonusSpawner.js';
import { Player } from '../entities/Player.js';
import { JumpPad } from '../entities/JumpPad.js';
import { Breakable } from '../entities/Breakable.js';
import { BonusPortal } from '../entities/BonusPortal.js';
import { IceSpike } from '../entities/SpecialHazards.js';
import { Item } from '../entities/Item.js';
import { resolveItem } from '../level/ChunkPlacer.js';
import { SeededRandom } from '../level/SeededRandom.js';
import { CAMPAIGN_LEVELS, buildCampaignLayout } from '../level/Campaign.js';
import { fixedSpeedAt } from '../level/Playability.js';

const ITEMS = JSON.parse(readFileSync('js/config/items.json', 'utf8')).items;
const STAGES = JSON.parse(readFileSync('js/config/stages.json', 'utf8')).stages;
const PATTERNS = JSON.parse(readFileSync('js/config/patterns.json', 'utf8')).patterns;
const GROUND_Y = 600 - Config.GROUND_HEIGHT;

/** Collects events of one type for the duration of a test. */
function listen(type) {
    const seen = [];
    const off = eventManager.on(type, (event) => seen.push(event));
    listen.cleanups.push(typeof off === 'function' ? off : () => eventManager.off(type, seen.handler));
    return seen;
}
listen.cleanups = [];

const frameContext = (extra = {}) => ({
    config: Config,
    logicalHeight: 600,
    gameSpeed: 0,
    worldModifiers: { gravityMultiplier: 1, bounciness: 0 },
    platforms: [],
    registry: engineRegistry,
    particles: { play: jest.fn() },
    ...extra
});

beforeEach(() => {
    engineRegistry.clear();
    Storage.clear();
    Config.ITEMS = ITEMS;
    Config.STAGES = STAGES;
    Config.PATTERNS = PATTERNS;
});

afterEach(() => {
    listen.cleanups.splice(0).forEach(off => off());
    engineRegistry.clear();
});

describe('hazards layer: every hazard type hurts', () => {
    test('an ice spike costs a life (it used to pass straight through)', () => {
        const player = new Player();
        player.lives = 3;
        player.y = GROUND_Y - player.height;
        const spike = new IceSpike(player.x + 10, GROUND_Y);
        spike.y = GROUND_Y - spike.height;
        CollisionSystem.resolve(engineRegistry, { play: jest.fn() }, frameContext());
        expect(player.lives).toBe(2);
    });

    test('a hazard flung away by a roar is debris and does not', () => {
        const player = new Player();
        player.lives = 3;
        player.y = GROUND_Y - player.height;
        const spike = new IceSpike(player.x + 10, GROUND_Y);
        spike.y = GROUND_Y - spike.height;
        spike.isFlung = true;
        CollisionSystem.resolve(engineRegistry, { play: jest.fn() }, frameContext());
        expect(player.lives).toBe(3);
    });
});

describe('terrain layer: jump pads', () => {
    test('a pad on the ground launches a player who runs onto it', () => {
        const player = new Player();
        player.y = GROUND_Y - player.height;
        player.isGrounded = true;
        player.vy = 0;
        const pad = new JumpPad(player.x + 5, GROUND_Y);
        CollisionSystem.resolve(engineRegistry, { play: jest.fn() }, frameContext());
        expect(player.vy).toBeCloseTo(Config.JUMP_FORCE * JumpPad.BOOST);
        // The boosted jump stays on screen
        const apex = (player.vy * player.vy) / (2 * Config.GRAVITY);
        expect(apex).toBeLessThan(GROUND_Y - player.height);
        expect(pad.height).toBeGreaterThan(player.collisionPadding);
    });
});

describe('destructibles layer', () => {
    test('a breakable block hurts when run into', () => {
        const player = new Player();
        player.lives = 3;
        player.y = GROUND_Y - player.height;
        const block = new Breakable(player.x + 10, GROUND_Y);
        block.y = GROUND_Y - block.height;
        CollisionSystem.resolve(engineRegistry, { play: jest.fn() }, frameContext());
        expect(player.lives).toBe(2);
    });

    test('charging through it while invincible smashes it instead', () => {
        const destroyed = listen('ENVIRONMENT_DESTROYED');
        const player = new Player();
        player.lives = 3;
        player.invincibleTimer = 5;
        player.y = GROUND_Y - player.height;
        const block = new Breakable(player.x + 10, GROUND_Y);
        block.y = GROUND_Y - block.height;
        CollisionSystem.resolve(engineRegistry, { play: jest.fn() }, frameContext());
        expect(player.lives).toBe(3);
        expect(block.isDead).toBe(true);
        expect(destroyed).toEqual([expect.objectContaining({ cause: 'charge' })]);
    });

    test('a roar or a laser smashes it once, with the cause', () => {
        const destroyed = listen('ENVIRONMENT_DESTROYED');
        const block = new Breakable(300, GROUND_Y);
        block.applyForce(500, -200);
        block.smash('laser');
        expect(block.isDead).toBe(true);
        expect(destroyed).toHaveLength(1);
        expect(destroyed[0].cause).toBe('roar');
    });

    test('DestructionSystem pays points, sparks and drops star bits', () => {
        const bonuses = listen('SCORE_BONUS');
        const particles = { play: jest.fn() };
        const factory = { create: jest.fn() };
        const system = new DestructionSystem(particles, factory);
        eventManager.emit('ENVIRONMENT_DESTROYED', { x: 300, y: 400, cause: 'laser' });

        expect(system.destroyed).toBe(1);
        expect(bonuses).toEqual([expect.objectContaining({ points: Config.DESTRUCTION.POINTS })]);
        expect(particles.play).toHaveBeenCalledTimes(1);
        expect(factory.create).toHaveBeenCalledTimes(Config.DESTRUCTION.LOOT_COUNT);
        expect(factory.create.mock.calls[0][0]).toBe('item');
        expect(factory.create.mock.calls[0][3].id).toBe('star_bit');
        system.reset();
        expect(system.destroyed).toBe(0);
    });
});

describe('pickups layer: star bits', () => {
    test('star bits float where the level put them', () => {
        const star = new Item(400, 300, { ...ITEMS.find(i => i.id === 'star_bit') });
        for (let i = 0; i < 30; i++) star.update(1 / 60, frameContext());
        expect(star.y).toBe(300);

        const heart = new Item(400, 300, { ...ITEMS.find(i => i.id === 'extra_life') });
        for (let i = 0; i < 30; i++) heart.update(1 / 60, frameContext());
        expect(heart.y).toBeGreaterThan(300);
    });

    test('picking one up adds its points', () => {
        const bonuses = listen('SCORE_BONUS');
        const star = ITEMS.find(i => i.id === 'star_bit');
        expect(AbilityManager.hasItemHandler(Config.ITEM_TYPES.SCORE)).toBe(true);
        new AbilityManager({ loop: { timeScale: 1 } }).apply({}, star);
        expect(bonuses).toEqual([expect.objectContaining({ points: star.value })]);
    });

    test('random item rolls never produce a star bit, but a level can name one', () => {
        const rng = new SeededRandom(5);
        for (let i = 0; i < 300; i++) expect(resolveItem(null, rng, ITEMS).id).not.toBe('star_bit');
        expect(resolveItem('star_bit', rng, ITEMS).id).toBe('star_bit');
    });
});

describe('bonus rooms', () => {
    test('touching a portal announces it once', () => {
        const entered = listen('BONUS_PORTAL_ENTERED');
        const portal = new BonusPortal(300, 400);
        expect(portal.y + portal.height).toBe(400);
        portal.onCollision({ entityType: 'platform' });
        expect(entered).toHaveLength(0);
        portal.onCollision({ entityType: 'player' });
        portal.onCollision({ entityType: 'player' });
        expect(entered).toHaveLength(1);
        expect(portal.isDead).toBe(true);
    });

    test('LevelSystem opens a hazard-free room and closes it by distance', () => {
        const started = listen('BONUS_ROOM_STARTED');
        const ended = listen('BONUS_ROOM_ENDED');
        const level = new LevelSystem();
        level.distance = 5000;
        level.enterBonusRoom();

        expect(started).toHaveLength(1);
        expect(level.bonus.until).toBe(5000 + Config.BONUS_ROOM.LENGTH);
        expect(level.hazardFreeUntil).toBe(level.bonus.until + Config.BONUS_ROOM.EXIT_CLEARANCE);
        expect(level.getSpawnSettings().classicHazards).toBe(false);

        level.distance = level.bonus.until + 1;
        level.update(0);
        expect(level.bonus).toBeNull();
        expect(ended).toHaveLength(1);
        expect(level.getSpawnSettings().classicHazards).toBe(false); // still on the exit runway

        level.distance = level.hazardFreeUntil + 1;
        expect(level.getSpawnSettings().classicHazards).toBe(true);
    });

    test('the track keeps hazards, blocks and portals out of a room but still lays terrain and pickups', () => {
        const spawned = [];
        const segment = {
            at: 1000, sequence: 0,
            entities: [
                { type: 'platform', dx: 0, dy: -120, width: 200 },
                { type: 'obstacle', dx: 100 },
                { type: 'breakable', dx: 200 },
                { type: 'bonus_portal', dx: 300, dy: -200 },
                { type: 'item', itemId: 'star_bit', dx: 50, dy: -100 }
            ]
        };
        const makeLevel = (hazardFreeUntil) => ({
            distance: 600,
            hazardFreeUntil,
            currentStage: STAGES[0],
            run: { finishAt: null, streams: { track: new SeededRandom(1) }, track: { due: () => [segment] } }
        });
        const context = { emitTelemetry: (type) => spawned.push(type) };
        const spawner = new TrackSpawner();
        spawner.reset();

        spawner.update(0, { logicalHeight: 600 }, makeLevel(2000), 900, context);
        expect(spawned.sort()).toEqual(['item', 'platform']);

        spawned.length = 0;
        spawner.update(0, { logicalHeight: 600 }, makeLevel(0), 900, context);
        expect(spawned.sort()).toEqual(['bonus_portal', 'breakable', 'item', 'obstacle', 'platform']);
    });

    test('BonusSpawner clears hazards on screen and lays a star wave with one reward', () => {
        const hazard = new Breakable(500, GROUND_Y);
        const spawned = [];
        const level = { distance: 1000, bonus: { until: 1000 + Config.BONUS_ROOM.LENGTH } };
        const context = { particles: { play: jest.fn() }, emitTelemetry: (type, x, y, reason) => spawned.push(reason) };
        const spawner = new BonusSpawner();
        spawner.reset();

        for (let d = 1000; d < level.bonus.until; d += 50) {
            level.distance = d;
            spawner.update(0, { logicalHeight: 600 }, level, 900, context);
        }
        expect(hazard.isDead).toBe(true);
        const stars = spawned.filter(reason => reason === 'bonus_star').length;
        expect(stars).toBeGreaterThan(10);
        expect(stars).toBeLessThanOrEqual(Math.ceil(Config.BONUS_ROOM.LENGTH / Config.BONUS_ROOM.STAR_SPACING));
        expect(spawned.filter(reason => reason === 'bonus_reward')).toHaveLength(1);
        engineRegistry.getByType('item').forEach(item => expect(item.x).toBeGreaterThan(80));
    });
});

describe('weather layer at runtime', () => {
    test('LevelSystem applies the front the player is in and announces changes', () => {
        const changes = listen('WEATHER_CHANGED');
        const level = new LevelSystem({ campaignLevel: 6 }); // Heavy Void: updraft fronts
        const front = level.run.layout.weather.find(f => f.type === 'updraft');
        const base = level.baseModifiers.gravityMultiplier;
        expect(base).toBeGreaterThan(1);
        expect(level.worldModifiers.gravityMultiplier).toBe(base);

        level.distance = front.at + 10;
        level.update(0);
        expect(level.weatherId).toBe('updraft');
        expect(level.worldModifiers.gravityMultiplier).toBeLessThan(base);
        expect(changes[changes.length - 1]).toEqual(expect.objectContaining({ id: 'updraft', name: 'Updraft' }));

        level.distance = front.at + front.length + 10;
        level.update(0);
        expect(level.weatherId).toBeNull();
        expect(level.worldModifiers.gravityMultiplier).toBe(base);

        level.distance = front.at + 10;
        level.update(0);
        level.reset();
        expect(level.weatherId).toBeNull();
        expect(level.worldModifiers.gravityMultiplier).toBe(base);
    });

    test('fog never hides anything closer than 0.9s of travel', () => {
        expect(WeatherSystem.fogStart(800, 0.38, 300)).toBeCloseTo(800 * 0.62);
        expect(WeatherSystem.fogStart(800, 0.38, 600)).toBeCloseTo(130 + 540);
        expect(WeatherSystem.fogStart(800, 0.38, 1200)).toBeGreaterThan(800); // no fog at top speed
    });

    test('WeatherSystem follows weather and bonus-room events and draws without errors', () => {
        const weather = new WeatherSystem();
        eventManager.emit('WEATHER_CHANGED', { id: 'storm' });
        expect(weather.streaks.length).toBeGreaterThan(0);
        eventManager.emit('BONUS_ROOM_STARTED', {});
        expect(weather.bonus).toBe(true);

        const gradient = { addColorStop: jest.fn() };
        const ctx = {
            save: jest.fn(), restore: jest.fn(), fillRect: jest.fn(), beginPath: jest.fn(), moveTo: jest.fn(),
            lineTo: jest.fn(), stroke: jest.fn(), arc: jest.fn(), fill: jest.fn(),
            createLinearGradient: jest.fn(() => gradient)
        };
        for (const id of ['storm', 'snow', 'fog', 'updraft', 'breeze', 'rain', null]) {
            weather.setWeather(id);
            weather.update(0.5);
            weather.draw(ctx, 800, 600, 300);
        }
        expect(ctx.save).toHaveBeenCalledTimes(7);
        expect(ctx.restore).toHaveBeenCalledTimes(7);

        weather.reset();
        expect(weather.streaks).toEqual([]);
        expect(weather.bonus).toBe(false);
    });
});

describe('campaign mode', () => {
    test('pins the stage, the track and the speed curve of the level', () => {
        const def = CAMPAIGN_LEVELS[5];
        const level = new LevelSystem({ campaignLevel: def.number });
        const layout = buildCampaignLayout(def, PATTERNS);

        expect(level.currentStage.name).toBe(def.stage);
        expect(level.run.finishAt).toBe(layout.finishAt);
        expect(level.gameSpeed).toBeCloseTo(def.speed[0] * level.difficultyPreset.speedMultiplier);
        expect(level.getRunInfo().campaign).toEqual({ number: def.number, id: def.id, name: def.name });

        for (let i = 0; i < 600; i++) level.update(1 / 60);
        expect(level.level).toBe(1); // no level-ups, no stage changes
        expect(level.currentStage.name).toBe(def.stage);
        expect(level.gameSpeed).toBeCloseTo(
            fixedSpeedAt({ start: def.speed[0], end: def.speed[1] }, layout.finishAt, level.distance)
                * level.difficultyPreset.speedMultiplier
        );
        expect(level.getProgress()).toBeCloseTo(level.distance / layout.finishAt);
    });

    test('announces the finish line exactly once, and again after a reset', () => {
        const finished = listen('LEVEL_FINISHED');
        const level = new LevelSystem({ campaignLevel: 1 });
        level.distance = level.run.finishAt - 1;
        level.update(1 / 60);
        level.update(1 / 60);
        expect(finished).toHaveLength(1);
        expect(finished[0].campaign.number).toBe(1);
        expect(level.getProgress()).toBe(1);

        level.reset();
        expect(level.finished).toBe(false);
        expect(level.distance).toBe(0);
        level.distance = level.run.finishAt;
        level.update(0);
        expect(finished).toHaveLength(2);
    });

    test('an unknown level number plays the normal endless run', () => {
        const level = new LevelSystem({ campaignLevel: 99 });
        expect(level.campaign).toBeNull();
        expect(level.getProgress()).toBeNull();
        expect(level.getRunInfo().campaign).toBeNull();
    });

    test('the track lays a finish gate that reaches the player as the level ends', () => {
        const level = new LevelSystem({ campaignLevel: 1 });
        const spawner = new TrackSpawner();
        spawner.reset();
        level.distance = level.run.finishAt - 500;
        const context = { emitTelemetry: jest.fn() };
        spawner.update(0, { logicalHeight: 600 }, level, 900, context);
        spawner.update(0, { logicalHeight: 600 }, level, 900, context);
        const gates = engineRegistry.getByType('finish_gate');
        expect(gates).toHaveLength(1);
        expect(gates[0].x).toBe(500 + 80);
    });
});

describe('CampaignProgress', () => {
    test('level 1 is open; each level opens when the one before is beaten', () => {
        expect(CampaignProgress.isUnlocked(1)).toBe(true);
        expect(CampaignProgress.isUnlocked(2)).toBe(false);
        expect(CampaignProgress.isUnlocked(0)).toBe(false);
        expect(CampaignProgress.isUnlocked(11)).toBe(false);

        expect(CampaignProgress.complete(1, 40)).toEqual({ saved: true, firstTime: true, bestScore: 40 });
        expect(CampaignProgress.isCompleted(1)).toBe(true);
        expect(CampaignProgress.isUnlocked(2)).toBe(true);
        expect(CampaignProgress.isUnlocked(3)).toBe(false);
    });

    test('keeps the best score and ignores unknown levels', () => {
        CampaignProgress.complete(1, 40);
        expect(CampaignProgress.complete(1, 25)).toEqual({ saved: true, firstTime: false, bestScore: 40 });
        expect(CampaignProgress.complete(1, 90).bestScore).toBe(90);
        expect(CampaignProgress.complete(99, 5)).toEqual({ saved: false, firstTime: false, bestScore: 0 });
    });

    test('corrupt storage reads as nothing beaten', () => {
        for (const bad of ['nope', [1, 2], { completed: 'x' }, { completed: { 'first-gallop': 5 } }, null]) {
            Storage.save('campaign_progress', bad);
            expect(CampaignProgress.load()).toEqual({ completed: {} });
            expect(CampaignProgress.isUnlocked(2)).toBe(false);
        }
        Storage.save('campaign_progress', { completed: { 'first-gallop': { bestScore: 'many' }, bogus: { bestScore: 3 } } });
        expect(CampaignProgress.load()).toEqual({ completed: { 'first-gallop': { bestScore: 0 } } });
    });
});
