import { placeEntities } from './ChunkPlacer.js';
import { SeededRandom } from './SeededRandom.js';

function placeObstacles(seed) {
    const calls = [];
    const factory = { create: (...args) => calls.push(args) };
    placeEntities(
        [{ type: 'obstacle', dx: 0 }, { type: 'obstacle', dx: 200 }, { type: 'obstacle', dx: 400, height: 55 }],
        { baseX: 0, groundY: 500, rng: new SeededRandom(seed), factory }
    );
    return calls;
}

describe('placeEntities', () => {
    test('obstacle size comes from the run stream, so a seed reproduces it', () => {
        const first = placeObstacles(42);
        const second = placeObstacles(42);
        expect(second).toEqual(first);
        for (const [type, , , width, height] of first) {
            expect(type).toBe('obstacle');
            expect(width).toBe(40);
            expect(height).toBeGreaterThanOrEqual(40);
            expect(height).toBeLessThan(60);
        }
        expect(first[2][4]).toBe(55);
        expect(placeObstacles(7).map(c => c[4])).not.toEqual(first.map(c => c[4]));
    });
});
