import { CLEAR, MAX_FRONTS, WEATHER_IDS, WEATHER_TYPES, applyWeather, frontAt, validateFronts, weatherType } from './Weather.js';

describe('weather types', () => {
    test('every type has a name, an icon, a hint and a gravity multiplier', () => {
        for (const id of WEATHER_IDS) {
            const type = WEATHER_TYPES[id];
            expect(type.name).toBeTruthy();
            expect(typeof type.hint).toBe('string');
            expect(type.modifiers.gravityMultiplier).toBeGreaterThan(0);
        }
        expect(weatherType('nope')).toBe(WEATHER_TYPES[CLEAR]);
        expect(weatherType(null)).toBe(WEATHER_TYPES[CLEAR]);
    });

    test('an updraft lightens gravity, a storm adds to it, clear leaves it alone', () => {
        const base = { gravityMultiplier: 1.4, bounciness: 0.3 };
        expect(applyWeather(base, 'updraft').gravityMultiplier).toBeLessThan(1.4);
        expect(applyWeather(base, 'storm').gravityMultiplier).toBeGreaterThan(1.4);
        expect(applyWeather(base, null)).toEqual(base);
        expect(applyWeather(base, 'updraft').bounciness).toBe(0.3);
        expect(applyWeather(undefined, 'fog').gravityMultiplier).toBe(1);
        expect(base.gravityMultiplier).toBe(1.4);
    });
});

describe('fronts', () => {
    test('validateFronts keeps good fronts in order and reports bad ones', () => {
        const errors = [];
        const fronts = validateFronts([
            { at: 5000, length: 1000, type: 'fog' },
            { at: 1000, length: 2000, type: 'breeze' },
            { at: 100, length: 500, type: 'tornado' },
            { at: -5, length: 500, type: 'fog' },
            { at: 100, length: 0, type: 'fog' },
            'nonsense'
        ], errors);
        expect(fronts).toEqual([
            { at: 1000, length: 2000, type: 'breeze' },
            { at: 5000, length: 1000, type: 'fog' }
        ]);
        expect(errors.length).toBe(4);
    });

    test('validateFronts tolerates missing input and caps the list', () => {
        expect(validateFronts(undefined, [])).toEqual([]);
        expect(validateFronts('fog', [])).toEqual([]);
        const many = Array.from({ length: MAX_FRONTS + 20 }, (_, i) => ({ at: i * 1000, length: 500, type: 'fog' }));
        expect(validateFronts(many, []).length).toBe(MAX_FRONTS);
    });

    test('frontAt finds the front covering a distance', () => {
        const fronts = [{ at: 1000, length: 2000, type: 'breeze' }, { at: 5000, length: 1000, type: 'fog' }];
        expect(frontAt(fronts, 999)).toBeNull();
        expect(frontAt(fronts, 1000).type).toBe('breeze');
        expect(frontAt(fronts, 2999).type).toBe('breeze');
        expect(frontAt(fronts, 3000)).toBeNull();
        expect(frontAt(fronts, 5500).type).toBe('fog');
        expect(frontAt([], 10)).toBeNull();
    });
});
