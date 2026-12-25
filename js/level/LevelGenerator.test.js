import { LevelGenerator, stageAtDistance, MIN_FAIR_GAP, STAR_ITEM } from './LevelGenerator.js';
import { LevelTrack, CONTINUATION_GAP } from './LevelTrack.js';
import { createLevelRun, bakeProceduralSegments } from './LevelRun.js';
import { validateLayout } from './LevelLayout.js';
import { chunkSpan } from './LevelEntities.js';

const PATTERNS = {
    staircase: { durationOffset: 800, entities: [{ type: 'platform', dx: 0, dy: -50, width: 150 }, { type: 'hazard', dx: 250 }] },
    tunnel: { entities: [{ type: 'platform', dx: 0, dy: -200, width: 400 }, { type: 'hazard', dx: 0 }] },
    lava_run: { entities: [{ type: 'lava_geyser', dx: 0 }] }
};
const STAGES = [
    { levelStart: 1, name: 'Meadow', eligiblePatterns: ['staircase'] },
    { levelStart: 5, name: 'Volcano', eligiblePatterns: ['lava_run'] }
];
const CONTENT = { patterns: PATTERNS, stages: STAGES, distancePerLevel: 2000 };

describe('stageAtDistance', () => {
    test('maps distance to the stage for that level', () => {
        expect(stageAtDistance(STAGES, 0, 2000).name).toBe('Meadow');
        expect(stageAtDistance(STAGES, 7999, 2000).name).toBe('Meadow');
        expect(stageAtDistance(STAGES, 8000, 2000).name).toBe('Volcano');
    });
});

describe('LevelGenerator', () => {
    const make = (seed, settings = {}) => new LevelGenerator({ seed, settings, patterns: PATTERNS, stages: STAGES });

    test('same seed produces identical levels', () => {
        expect(make(11).take(40)).toEqual(make(11).take(40));
    });

    test('different seeds produce different levels', () => {
        expect(make(11).take(40)).not.toEqual(make(12).take(40));
    });

    test('segments are ordered and never closer than the fair minimum gap', () => {
        const gen = make(5, { density: 2.5, gapMin: 250 });
        const segments = gen.take(100);
        for (let i = 1; i < segments.length; i++) {
            const prev = segments[i - 1];
            const span = chunkSpan(prev.entities || PATTERNS[prev.chunk].entities);
            expect(segments[i].at - (prev.at + span)).toBeGreaterThanOrEqual(MIN_FAIR_GAP);
        }
    });

    test('starts at startDistance and gets denser along the ramp', () => {
        const gen = make(8, { startDistance: 1000, rampDistance: 20000, patternChance: 0 });
        const segments = gen.generateUntil(40000);
        expect(segments[0].at).toBe(1000);
        const early = segments.filter(s => s.at < 10000).length;
        const late = segments.filter(s => s.at >= 30000 && s.at < 40000).length;
        expect(late).toBeGreaterThan(early);
    });

    test('pattern choice follows the stage at that distance', () => {
        const gen = make(3, { patternChance: 1 });
        const segments = gen.generateUntil(20000);
        segments.forEach(s => {
            const expected = s.at >= 8000 ? 'lava_run' : 'staircase';
            expect(s.chunk).toBe(expected);
        });
    });

    test('patternPool overrides the stage pool', () => {
        const gen = new LevelGenerator({ seed: 1, settings: { patternChance: 1 }, patterns: PATTERNS, patternPool: ['tunnel'], stages: STAGES });
        expect(new Set(gen.take(20).map(s => s.chunk))).toEqual(new Set(['tunnel']));
    });

    test('single chunks keep their origin at the leftmost entity', () => {
        const gen = make(21, {
            patternChance: 0, platformChance: 1, itemChance: 1,
            breakableChance: 0, starChance: 0, bonusChance: 0
        });
        gen.take(20).forEach(s => {
            expect(Math.min(...s.entities.map(e => e.dx))).toBe(0);
            // Terrain (solid or crumbling) + hazard + power-up, and nothing from the layers switched off.
            // A chunk the fairness check rejected may fall back to a plain hazard or a star rest.
            const allowed = ['hazard', 'item', 'platform', 'crumbling_platform'];
            s.entities.forEach(e => expect(allowed).toContain(e.type));
        });
    });

    test('composes the other layers: destructibles, star trails and bonus portals', () => {
        const gen = make(33, {
            patternChance: 0, platformChance: 1, breakableChance: 0.5, starChance: 1, bonusChance: 1
        });
        const entities = gen.take(60).flatMap(s => s.entities);
        const types = new Set(entities.map(e => e.type));
        expect(types.has('breakable')).toBe(true);
        expect(types.has('bonus_portal')).toBe(true);
        expect(entities.some(e => e.type === 'item' && e.itemId === STAR_ITEM)).toBe(true);
    });

    test('rolls weather fronts from the stage pools, the same for the same seed', () => {
        const stages = [{ levelStart: 1, name: 'Meadow', eligiblePatterns: [], weather: ['breeze', 'fog'] }];
        const build = () => {
            const gen = new LevelGenerator({ seed: 4, settings: { weatherChance: 1 }, patterns: {}, stages });
            gen.take(80);
            return gen.frontsUntil(20000);
        };
        const fronts = build();
        expect(fronts.length).toBeGreaterThan(0);
        expect(fronts).toEqual(build());
        fronts.forEach(front => expect(['breeze', 'fog']).toContain(front.type));
        const first = fronts[0];
        expect(new LevelGenerator({ seed: 4, settings: { weatherChance: 1 }, patterns: {}, stages })
            .weatherIdAt(first.at + 1)).toBe(first.type);
    });

    test('with weatherChance 0 the sky stays clear', () => {
        const stages = [{ levelStart: 1, name: 'Meadow', eligiblePatterns: [], weather: ['breeze'] }];
        const gen = new LevelGenerator({ seed: 4, settings: { weatherChance: 0 }, patterns: {}, stages });
        gen.take(40);
        expect(gen.frontsUntil(20000)).toEqual([]);
    });
});

describe('LevelTrack', () => {
    const segments = [{ at: 100, chunk: 'tunnel' }, { at: 900, entities: [{ type: 'hazard', dx: 0 }] }];

    test('due() releases segments once within the horizon, in order, once each', () => {
        const track = new LevelTrack({ segments, patterns: PATTERNS });
        expect(track.due(50)).toEqual([]);
        expect(track.due(100).map(s => s.at)).toEqual([100]);
        expect(track.due(5000).map(s => s.at)).toEqual([900]);
        expect(track.due(99999)).toEqual([]);
        expect(track.isExhausted()).toBe(true);
    });

    test('endless handoff waits until the last authored footprint has passed', () => {
        const track = new LevelTrack({ segments, patterns: PATTERNS, afterEnd: 'endless' });
        track.due(99999);
        expect(track.isExhausted()).toBe(true);
        expect(track.isComplete(track.length - 1)).toBe(false);
        expect(track.isComplete(track.length)).toBe(true);
    });

    test('loop repeats the authored segments after the level length', () => {
        const track = new LevelTrack({ segments, patterns: PATTERNS, afterEnd: 'loop' });
        const length = track.length;
        expect(length).toBe(950);
        const out = track.due(length + CONTINUATION_GAP + 1000);
        expect(out.map(s => s.at)).toEqual([100, 900, 100 + length + CONTINUATION_GAP, 900 + length + CONTINUATION_GAP]);
        expect(track.isExhausted()).toBe(false);
    });

    test('procedural continuation starts after the authored end', () => {
        const run = createLevelRun({ ...validateLayout({ mode: 'custom', segments, afterEnd: 'procedural', seed: 4 }).data }, CONTENT);
        const out = run.track.due(20000);
        expect(out.slice(0, 2).map(s => s.at)).toEqual([100, 900]);
        expect(out[2].at).toBe(950 + CONTINUATION_GAP);
        expect(out.map(s => s.sequence)).toEqual(out.map((_, i) => i));
    });
});

describe('createLevelRun', () => {
    test('endless layouts have no track but a seed', () => {
        const run = createLevelRun(null, CONTENT, 99);
        expect(run.mode).toBe('endless');
        expect(run.track).toBeNull();
        expect(run.seed).toBe(99);
    });

    test('custom layouts without segments degrade to endless', () => {
        expect(createLevelRun(validateLayout({ mode: 'custom' }).data, CONTENT).mode).toBe('endless');
    });

    test('procedural runs with the same seed are identical', () => {
        const layout = validateLayout({ mode: 'procedural', seed: 'unicorn' }).data;
        const a = createLevelRun(layout, CONTENT).track.due(30000);
        const b = createLevelRun(layout, CONTENT).track.due(30000);
        expect(a).toEqual(b);
        expect(a.length).toBeGreaterThan(10);
    });

    test('baking a procedural layout reproduces its segments as a custom level', () => {
        const layout = validateLayout({ mode: 'procedural', seed: 31 }).data;
        const { seed, segments } = bakeProceduralSegments(layout, CONTENT, 15000);
        expect(seed).toBe(31);
        const custom = validateLayout({ mode: 'custom', seed, segments }).data;
        const replay = createLevelRun(custom, CONTENT).track.due(15000).map(({ sequence, ...s }) => s);
        expect(replay).toEqual(segments);
    });

    test('authored fronts win over rolled weather, and a rolled front never overlaps one', () => {
        const stages = [{ levelStart: 1, name: 'Meadow', eligiblePatterns: [], weather: ['updraft'] }];
        const options = { seed: 9, settings: { weatherChance: 1 }, stages, fair: false };
        const rolled = new LevelGenerator(options).frontsUntil(40000);
        const target = rolled[2];
        const authored = [{ at: target.at + 100, length: 600, type: 'storm' }];

        const generator = new LevelGenerator({ ...options, weather: authored });
        expect(generator.weatherIdAt(target.at + 150)).toBe('storm');
        // The rolled front that would have overlapped is dropped whole; the others are untouched
        expect(generator.weatherIdAt(target.at + 50)).toBeNull();
        expect(generator.frontsUntil(40000)).toEqual(
            [...rolled.filter(front => front !== target), ...authored].sort((a, b) => a.at - b.at)
        );
    });

    test('baking keeps the weather the level was checked against', () => {
        const stages = [{ levelStart: 1, name: 'Meadow', eligiblePatterns: [], weather: ['updraft'] }];
        const content = { patterns: {}, stages, distancePerLevel: 2000 };
        const layout = validateLayout({ mode: 'procedural', seed: 9, generator: { weatherChance: 1 } }).data;
        const procedural = createLevelRun(layout, content);
        const { seed, segments, weather } = bakeProceduralSegments(layout, content, 15000);
        expect(weather.length).toBeGreaterThan(0);

        const custom = createLevelRun(validateLayout({ mode: 'custom', seed, segments, weather }).data, content);
        for (const front of weather) {
            expect(custom.weatherAt(front.at + 10)).toBe('updraft');
            expect(procedural.weatherAt(front.at + 10)).toBe('updraft');
        }
        expect(custom.weatherAt(0)).toBeNull();
        expect(custom.finishAt).toBeNull();
    });
});
