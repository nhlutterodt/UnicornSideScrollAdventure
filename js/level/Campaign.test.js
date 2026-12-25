import { readFileSync } from 'fs';
import { Config } from '../Config.js';
import { createLevelRun } from './LevelRun.js';
import {
    CAMPAIGN_LEVELS, CAMPAIGN_START, FINISH_RUNWAY, SAFE_START_TRAVEL,
    buildCampaignLayout, campaignStart, campaignLevel, campaignNumberFromSearch
} from './Campaign.js';
import { qaCampaignLevel, qaLayout, layerCounts } from './LevelQA.js';
import { LevelGenerator } from './LevelGenerator.js';
import { validateLayout } from './LevelLayout.js';
import {
    FixedEnv, PLAY_PHYSICS, PRESET_SPEEDS, PLAY_PROGRESSION, ProgressionEnv, checkPlayable, stageHazardIds
} from './Playability.js';
import { WEATHER_IDS } from './Weather.js';

const STAGES = JSON.parse(readFileSync('js/config/stages.json', 'utf8')).stages;
const PATTERNS = JSON.parse(readFileSync('js/config/patterns.json', 'utf8')).patterns;
const CONTENT = { patterns: PATTERNS, stages: STAGES };
const PRESETS = Object.entries(PRESET_SPEEDS);

describe('campaign definition', () => {
    test('has ten levels with unique ids, numbered in order', () => {
        expect(CAMPAIGN_LEVELS).toHaveLength(10);
        expect(new Set(CAMPAIGN_LEVELS.map(l => l.id)).size).toBe(10);
        expect(CAMPAIGN_LEVELS.map(l => l.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    });

    test('every level names a real stage, real patterns and real weather', () => {
        for (const level of CAMPAIGN_LEVELS) {
            expect(STAGES.some(s => s.name === level.stage)).toBe(true);
            for (const [gap, piece] of level.track) {
                expect(gap).toBeGreaterThanOrEqual(0);
                if (typeof piece === 'string') expect(Object.keys(PATTERNS)).toContain(piece);
                if (piece && piece.weather) expect(WEATHER_IDS).toContain(piece.weather);
            }
        }
    });

    test('layouts validate, start after the safe-start window and end at a finish line', () => {
        for (const level of CAMPAIGN_LEVELS) {
            const layout = buildCampaignLayout(level, PATTERNS);
            expect(layout.mode).toBe('custom');
            expect(layout.segments.length).toBe(level.track.filter(([, piece]) => !piece.weather).length);
            expect(layout.segments[0].at).toBeGreaterThanOrEqual(CAMPAIGN_START);
            const last = layout.segments[layout.segments.length - 1];
            expect(layout.finishAt).toBeGreaterThanOrEqual(last.at + FINISH_RUNWAY);
            // Building twice gives the same level
            expect(buildCampaignLayout(level, PATTERNS)).toEqual(layout);
        }
    });

    test('no level reaches its first piece during the safe-start countdown, at any difficulty', () => {
        const delay = Config.SAFE_START.FIRST_HAZARD_DELAY_MS / 1000;
        const presets = Object.entries(Config.DIFFICULTY_PRESETS);
        const reach = PLAY_PHYSICS.playerX + PLAY_PHYSICS.playerWidth;
        for (const [, preset] of presets) {
            // The constant Campaign.js sizes its opening runway with covers every preset
            expect(delay * preset.safeStartMultiplier * preset.speedMultiplier).toBeLessThanOrEqual(SAFE_START_TRAVEL);
        }
        // Only the fast level needs more than the standard runway
        expect(CAMPAIGN_LEVELS.filter(l => campaignStart(l) > CAMPAIGN_START).map(l => l.id)).toEqual(['ember-run']);
        for (const level of CAMPAIGN_LEVELS) {
            const first = buildCampaignLayout(level, PATTERNS).segments[0].at;
            for (const [name, preset] of presets) {
                const travelled = Math.max(...level.speed) * preset.speedMultiplier * delay * preset.safeStartMultiplier;
                expect({ level: level.id, preset: name, clear: first - reach > travelled })
                    .toEqual({ level: level.id, preset: name, clear: true });
            }
        }
    });

    test('the campaign uses every layer and gets longer and faster', () => {
        const totals = {};
        const weather = new Set();
        for (const level of CAMPAIGN_LEVELS) {
            const layout = buildCampaignLayout(level, PATTERNS);
            for (const [layer, count] of Object.entries(layerCounts(layout.segments, PATTERNS))) {
                totals[layer] = (totals[layer] || 0) + count;
            }
            layout.weather.forEach(front => weather.add(front.type));
        }
        for (const layer of ['terrain', 'hazards', 'destructibles', 'pickups', 'bonus']) {
            expect(totals[layer]).toBeGreaterThan(0);
        }
        expect(weather.size).toBeGreaterThanOrEqual(5);
        expect(CAMPAIGN_LEVELS[9].speed[1]).toBeGreaterThan(CAMPAIGN_LEVELS[0].speed[1]);
    });

    test('campaignLevel and campaignNumberFromSearch only accept real levels', () => {
        expect(campaignLevel(3).id).toBe('breezy-hills');
        expect(campaignLevel(0)).toBeNull();
        expect(campaignLevel(11)).toBeNull();
        expect(campaignLevel(undefined)).toBeNull();
        expect(campaignNumberFromSearch('?level=3')).toBe(3);
        expect(campaignNumberFromSearch('?foo=1&level=10')).toBe(10);
        expect(campaignNumberFromSearch('?level=0')).toBeNull();
        expect(campaignNumberFromSearch('?level=11')).toBeNull();
        expect(campaignNumberFromSearch('?level=abc')).toBeNull();
        expect(campaignNumberFromSearch('?level=3x')).toBeNull();
        expect(campaignNumberFromSearch('')).toBeNull();
    });
});

// The gate: a campaign level that cannot be finished must not ship.
describe('campaign QA: every level can be beaten at every difficulty', () => {
    test.each(CAMPAIGN_LEVELS.map(level => [level.number, level.name, level]))(
        'level %i (%s)', (number, name, level) => {
            const result = qaCampaignLevel(level, CONTENT);
            expect({ blockedAt: result.blockedAt, presets: Object.keys(result.presets) })
                .toEqual({ blockedAt: null, presets: ['easy', 'normal', 'hard'] });
            expect(result.playable).toBe(true);
        }
    );

    test('weather is part of the design: without its updrafts Heavy Void cannot be beaten', () => {
        const level = CAMPAIGN_LEVELS.find(l => l.id === 'heavy-void');
        const layout = buildCampaignLayout(level, PATTERNS);
        const stage = STAGES.find(s => s.name === level.stage);
        const clearSky = checkPlayable({
            segments: layout.segments,
            patterns: PATTERNS,
            hazardIdsAt: () => stageHazardIds(stage),
            until: layout.finishAt,
            env: new FixedEnv({ speed: { start: level.speed[0], end: level.speed[1] }, length: layout.finishAt, stage })
        });
        expect(clearSky.playable).toBe(false);
        expect(layout.weather.some(f => f.type === 'updraft' && clearSky.blockedAt > f.at - 200 && clearSky.blockedAt < f.at + f.length))
            .toBe(true);
    });

    test('qaLayout reports an impossible custom layout', () => {
        const { data } = validateLayout({
            mode: 'custom',
            segments: [{ at: 2000, entities: [{ type: 'obstacle', dx: 0, width: 40, height: 300 }] }]
        });
        const result = qaLayout(data, CONTENT);
        expect(result.playable).toBe(false);
        expect(result.presets.normal.blockedAt).toBeGreaterThan(1500);
    });
});

describe('stage pattern pools', () => {
    // Every pattern a stage can roll must be passable at the first and last
    // level of that stage, at every difficulty.
    const cases = [];
    STAGES.forEach((stage, index) => {
        const next = STAGES[index + 1];
        const lastLevel = next ? next.levelStart - 1 : stage.levelStart + 5;
        for (const chunk of stage.eligiblePatterns || []) {
            cases.push([stage.name, chunk, stage.levelStart, lastLevel]);
        }
    });

    test.each(cases)('%s: %s', (stageName, chunk, firstLevel, lastLevel) => {
        expect(PATTERNS[chunk]).toBeDefined();
        const stage = STAGES.find(s => s.name === stageName);
        for (const level of [firstLevel, lastLevel]) {
            for (const [preset, speedMultiplier] of PRESETS) {
                const start = (level - 1) * PLAY_PROGRESSION.distancePerLevel;
                const result = checkPlayable({
                    segments: [{ at: start + 1500, chunk }],
                    patterns: PATTERNS,
                    hazardIdsAt: () => stageHazardIds(stage),
                    until: start + PLAY_PROGRESSION.distancePerLevel - 1,
                    env: new ProgressionEnv({ stages: STAGES, speedMultiplier, startDistance: start })
                });
                expect({ level, preset, playable: result.playable }).toEqual({ level, preset, playable: true });
            }
        }
    });

    test('every stage has a weather pool of known types', () => {
        for (const stage of STAGES) {
            expect(stage.weather.length).toBeGreaterThan(0);
            stage.weather.forEach(id => expect(WEATHER_IDS).toContain(id));
        }
    });
});

describe('procedural levels are playable', () => {
    // An independent pass over the generator's output, with the real content,
    // through all six stages. The generator's own check is not trusted here.
    test.each([1, 7, 42, 1337, 20260, 99991])('seed %i to 55,000px at every difficulty', (seed) => {
        const generator = new LevelGenerator({ seed, patterns: PATTERNS, stages: STAGES, distancePerLevel: 2000 });
        const segments = [];
        while (segments.length === 0 || segments[segments.length - 1].at < 55000) segments.push(generator.next());
        const layers = layerCounts(segments, PATTERNS);
        for (const layer of ['terrain', 'hazards', 'destructibles', 'pickups', 'bonus']) {
            expect(layers[layer]).toBeGreaterThan(0);
        }

        for (const [preset, speedMultiplier] of PRESETS) {
            const result = checkPlayable({
                segments,
                patterns: PATTERNS,
                hazardIdsAt: (distance) => stageHazardIds(STAGES.filter(s => distance / 2000 + 1 >= s.levelStart).pop()),
                until: 55000,
                env: new ProgressionEnv({
                    stages: STAGES,
                    speedMultiplier,
                    weatherAt: (distance) => generator.weatherIdAt(distance)
                })
            });
            expect({ preset, blockedAt: result.blockedAt }).toEqual({ preset, blockedAt: null });
        }
    });

    test('authored weather on a procedural level is the weather its segments are checked in', () => {
        // A storm over the whole level makes every jump heavier than the generator's own weather would
        const layout = validateLayout(
            { mode: 'procedural', seed: 1, weather: [{ at: 0, length: 100000, type: 'storm' }] },
            { knownChunks: Object.keys(PATTERNS) }
        ).data;
        const run = createLevelRun(layout, { ...CONTENT, distancePerLevel: 2000 });
        const segments = run.track.due(55000);
        expect(segments.length).toBeGreaterThan(20);
        expect(run.weatherAt(29000)).toBe('storm');

        for (const [preset, speedMultiplier] of PRESETS) {
            const result = checkPlayable({
                segments,
                patterns: PATTERNS,
                hazardIdsAt: (distance) => stageHazardIds(STAGES.filter(s => distance / 2000 + 1 >= s.levelStart).pop()),
                until: 55000,
                env: new ProgressionEnv({ stages: STAGES, speedMultiplier, weatherAt: run.weatherAt })
            });
            expect({ preset, blockedAt: result.blockedAt }).toEqual({ preset, blockedAt: null });
        }
    });

    test('with fairness off the same generator does produce impossible spots', () => {
        let blocked = 0;
        for (const seed of [1, 7, 42]) {
            const generator = new LevelGenerator({ seed, fair: false, patterns: PATTERNS, stages: STAGES, distancePerLevel: 2000 });
            const segments = [];
            while (segments.length === 0 || segments[segments.length - 1].at < 55000) segments.push(generator.next());
            const result = checkPlayable({
                segments,
                patterns: PATTERNS,
                hazardIdsAt: (distance) => stageHazardIds(STAGES.filter(s => distance / 2000 + 1 >= s.levelStart).pop()),
                until: 55000,
                env: new ProgressionEnv({ stages: STAGES, weatherAt: (distance) => generator.weatherIdAt(distance) })
            });
            if (!result.playable) blocked++;
        }
        expect(blocked).toBeGreaterThan(0);
    });
});
