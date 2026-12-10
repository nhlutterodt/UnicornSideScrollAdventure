import { SeededRandom, normalizeSeed, hashString, createRunStreams } from './SeededRandom.js';

describe('SeededRandom', () => {
    test('same seed gives the same sequence', () => {
        const a = new SeededRandom(42);
        const b = new SeededRandom(42);
        const seqA = Array.from({ length: 20 }, () => a.next());
        const seqB = Array.from({ length: 20 }, () => b.next());
        expect(seqA).toEqual(seqB);
    });

    test('different seeds give different sequences', () => {
        const a = new SeededRandom(1);
        const b = new SeededRandom(2);
        expect(a.next()).not.toBe(b.next());
    });

    test('next() stays in [0, 1)', () => {
        const rng = new SeededRandom(7);
        for (let i = 0; i < 1000; i++) {
            const v = rng.next();
            expect(v).toBeGreaterThanOrEqual(0);
            expect(v).toBeLessThan(1);
        }
    });

    test('int() is inclusive and in range', () => {
        const rng = new SeededRandom(9);
        const seen = new Set();
        for (let i = 0; i < 500; i++) seen.add(rng.int(1, 3));
        expect([...seen].sort()).toEqual([1, 2, 3]);
    });

    test('weighted() respects zero-free weights', () => {
        const rng = new SeededRandom(3);
        const counts = { a: 0, b: 0 };
        for (let i = 0; i < 2000; i++) counts[rng.weighted([{ id: 'a', w: 9 }, { id: 'b', w: 1 }], e => e.w).id]++;
        expect(counts.a).toBeGreaterThan(counts.b * 4);
    });

    test('fork() is deterministic, independent and does not consume the parent', () => {
        const parent = new SeededRandom(100);
        const forkA = parent.fork('x').next();
        const parentFirst = parent.next();
        const fresh = new SeededRandom(100);
        expect(fresh.next()).toBe(parentFirst);
        expect(new SeededRandom(100).fork('x').next()).toBe(forkA);
        expect(new SeededRandom(100).fork('y').next()).not.toBe(forkA);
    });

    test('invalid seeds fall back to a random seed', () => {
        const rng = new SeededRandom(undefined);
        expect(Number.isInteger(rng.seed)).toBe(true);
    });
});

describe('normalizeSeed', () => {
    test('numbers are truncated to uint32', () => {
        expect(normalizeSeed(12.9)).toBe(12);
        expect(normalizeSeed(-5)).toBe(5);
    });

    test('digit strings parse as numbers, other text hashes', () => {
        expect(normalizeSeed('123')).toBe(123);
        expect(normalizeSeed('rainbow')).toBe(hashString('rainbow'));
    });

    test('empty and non-seed values are null', () => {
        expect(normalizeSeed('')).toBeNull();
        expect(normalizeSeed(null)).toBeNull();
        expect(normalizeSeed(NaN)).toBeNull();
    });
});

describe('createRunStreams', () => {
    test('streams are reproducible per seed and distinct from each other', () => {
        const a = createRunStreams(5);
        const b = createRunStreams(5);
        expect(a.seed).toBe(5);
        expect(a.hazard.next()).toBe(b.hazard.next());
        expect(a.cloud.next()).not.toBe(a.platform.next());
    });
});
