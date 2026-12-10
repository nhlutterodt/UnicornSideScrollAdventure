import { LevelGenerator, stageAtDistance, MIN_FAIR_GAP } from './LevelGenerator.js';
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
        const gen = make(21, { patternChance: 0, platformChance: 1, itemChance: 1 });
        gen.take(20).forEach(s => {
            expect(Math.min(...s.entities.map(e => e.dx))).toBe(0);
            expect(s.entities.map(e => e.type).sort()).toEqual(['hazard', 'item', 'platform']);
        });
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
});
