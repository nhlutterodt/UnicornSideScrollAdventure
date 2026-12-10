import { jest } from '@jest/globals';
import { TrackSpawner } from './TrackSpawner.js';
import { HazardSpawner } from './HazardSpawner.js';
import { Config } from '../../Config.js';
import { entityFactory } from '../../factories/EntityFactory.js';
import { engineRegistry } from '../../core/Registry.js';
import { createLevelRun } from '../../level/LevelRun.js';
import { validateLayout } from '../../level/LevelLayout.js';

describe('TrackSpawner', () => {
    let createSpy;
    let originalPatterns;
    const viewport = { logicalWidth: 800, logicalHeight: 600 };
    const spawnX = 900;
    const groundY = 600 - Config.GROUND_HEIGHT;

    const makeLevel = (layout, distance = 0) => ({
        distance,
        gameSpeed: 350,
        currentStage: { name: 'Meadow', hazards: [{ id: 'obstacle', weight: 1 }] },
        run: createLevelRun(validateLayout(layout).data, { patterns: Config.PATTERNS, stages: [], distancePerLevel: 2000 })
    });
    const makeContext = () => ({ emitTelemetry: jest.fn(), spawnSettings: {}, isSafeStart: false });

    beforeEach(() => {
        engineRegistry.clear();
        originalPatterns = Config.PATTERNS;
        Config.PATTERNS = {
            pair: { entities: [{ type: 'platform', dx: 0, dy: -120, width: 200 }, { type: 'hazard', dx: 50 }] }
        };
        createSpy = jest.spyOn(entityFactory, 'create').mockImplementation(() => ({}));
    });

    afterEach(() => {
        createSpy.mockRestore();
        Config.PATTERNS = originalPatterns;
    });

    test('does nothing without a track (endless mode)', () => {
        new TrackSpawner().update(0.016, viewport, makeLevel({ mode: 'endless' }), spawnX, makeContext());
        expect(createSpy).not.toHaveBeenCalled();
    });

    test('places a segment at its world position once in range', () => {
        const level = makeLevel({ mode: 'custom', segments: [{ at: 1500, chunk: 'pair' }] });
        const spawner = new TrackSpawner();
        const context = makeContext();

        spawner.update(0.016, viewport, level, spawnX, context);
        expect(createSpy).not.toHaveBeenCalled();

        level.distance = 700; // horizon 1600 >= 1500
        spawner.update(0.016, viewport, level, spawnX, context);
        expect(createSpy).toHaveBeenCalledWith('platform', 800, groundY - 120, 200, Config.PLATFORM_HEIGHT);
        expect(createSpy).toHaveBeenCalledWith('obstacle', 850, groundY, 40, expect.any(Number), 0);
        expect(context.emitTelemetry).toHaveBeenCalledTimes(2);

        createSpy.mockClear();
        spawner.update(0.016, viewport, level, spawnX, context);
        expect(createSpy).not.toHaveBeenCalled();
    });

    test('inline entity segments spawn concrete types', () => {
        const level = makeLevel({ mode: 'custom', segments: [{ at: 100, entities: [{ type: 'ice_spike', dx: 0 }, { type: 'jump_pad', dx: 80 }] }] });
        new TrackSpawner().update(0.016, viewport, level, spawnX, makeContext());
        expect(createSpy).toHaveBeenCalledWith('ice_spike', 100, groundY, null, null, 0);
        expect(createSpy).toHaveBeenCalledWith('jump_pad', 180, groundY);
    });

    test('skips segments whose chunk no longer exists', () => {
        const level = makeLevel({ mode: 'custom', segments: [{ at: 0, chunk: 'deleted' }, { at: 10, chunk: 'pair' }] });
        new TrackSpawner().update(0.016, viewport, level, spawnX, makeContext());
        expect(createSpy).toHaveBeenCalledTimes(2);
    });
});

describe('HazardSpawner with a level track', () => {
    test('stands down when spawnSettings.classicHazards is false', () => {
        const createSpy = jest.spyOn(entityFactory, 'create').mockImplementation(() => ({}));
        const spawner = new HazardSpawner();
        const level = { gameSpeed: 350, currentStage: null };
        const context = {
            isSafeStart: false,
            emitTelemetry: jest.fn(),
            spawnSettings: { obstacleInterval: 0.01, patternProbability: 0, classicHazards: false }
        };
        spawner.update(1, { logicalWidth: 800 }, level, 900, context);
        expect(createSpy).not.toHaveBeenCalled();
        createSpy.mockRestore();
    });
});
