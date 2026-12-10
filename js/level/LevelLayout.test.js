import { validateLayout, createDefaultLayout, GENERATOR_DEFAULTS, MAX_SEGMENTS } from './LevelLayout.js';
import { normalizePlacement, chunkSpan, PLACEABLE_TYPES } from './LevelEntities.js';

describe('LevelEntities', () => {
    test('accepts every placeable type', () => {
        PLACEABLE_TYPES.forEach(type => {
            expect(normalizePlacement({ type, dx: 0 }).value).not.toBeNull();
        });
    });

    test('rejects unknown types and missing dx', () => {
        expect(normalizePlacement({ type: 'dragon', dx: 0 }).error).toMatch(/invalid type/);
        expect(normalizePlacement({ type: 'platform' }).error).toMatch(/dx/);
    });

    test('keeps itemId for items, drops sizes on items and unknown keys', () => {
        const { value } = normalizePlacement({ type: 'item', dx: 5, dy: -100, itemId: 'shield', width: 9, extra: true });
        expect(value).toEqual({ type: 'item', dx: 5, dy: -100, itemId: 'shield' });
    });

    test('chunkSpan uses width or a default footprint', () => {
        expect(chunkSpan([{ type: 'platform', dx: 100, width: 200 }, { type: 'hazard', dx: 0 }])).toBe(300);
        expect(chunkSpan([])).toBe(0);
    });
});

describe('validateLayout', () => {
    test('missing layout is valid and gives defaults', () => {
        const result = validateLayout(undefined);
        expect(result.valid).toBe(true);
        expect(result.data).toEqual(createDefaultLayout());
    });

    test('non-object layout falls back to defaults with an error', () => {
        const result = validateLayout('nope');
        expect(result.valid).toBe(false);
        expect(result.data.mode).toBe('endless');
    });

    test('invalid mode and afterEnd fall back', () => {
        const { data, errors } = validateLayout({ mode: 'chaos', afterEnd: 'forever' });
        expect(data.mode).toBe('endless');
        expect(data.afterEnd).toBe('endless');
        expect(errors.length).toBe(2);
    });

    test('seed accepts numbers and text', () => {
        expect(validateLayout({ seed: 77 }).data.seed).toBe(77);
        expect(typeof validateLayout({ seed: 'sparkle' }).data.seed).toBe('number');
        expect(validateLayout({ seed: '' }).data.seed).toBeNull();
    });

    test('generator values are clamped and gapMax >= gapMin', () => {
        const { data } = validateLayout({ generator: { density: 99, gapMin: 800, gapMax: 300, patternChance: 'x' } });
        expect(data.generator.density).toBe(2.5);
        expect(data.generator.gapMax).toBe(800);
        expect(data.generator.patternChance).toBe(GENERATOR_DEFAULTS.patternChance);
    });

    test('segments are validated, sorted and rounded', () => {
        const { data, errors } = validateLayout({
            mode: 'custom',
            segments: [
                { at: 900.4, chunk: 'tunnel' },
                { at: 100, entities: [{ type: 'hazard', dx: 0 }, { type: 'bogus', dx: 0 }] },
                { at: -5, chunk: 'tunnel' },
                { at: 300 }
            ]
        });
        expect(data.segments).toEqual([
            { at: 100, entities: [{ type: 'hazard', dx: 0 }] },
            { at: 900, chunk: 'tunnel' }
        ]);
        expect(errors.length).toBe(3);
    });

    test('knownChunks rejects unknown chunk references and pool entries', () => {
        const { data } = validateLayout(
            { segments: [{ at: 0, chunk: 'ghost' }, { at: 10, chunk: 'tunnel' }], patternPool: ['ghost', 'tunnel'] },
            { knownChunks: ['tunnel'] }
        );
        expect(data.segments).toEqual([{ at: 10, chunk: 'tunnel' }]);
        expect(data.patternPool).toEqual(['tunnel']);
    });

    test('segment count is capped', () => {
        const segments = Array.from({ length: MAX_SEGMENTS + 5 }, (_, i) => ({ at: i, chunk: 'a' }));
        expect(validateLayout({ segments }).data.segments.length).toBe(MAX_SEGMENTS);
    });

    test('custom mode without segments is flagged', () => {
        expect(validateLayout({ mode: 'custom' }).errors.join()).toMatch(/no segments/);
    });
});
