import { PhysicsModifiers } from './PhysicsModifiers.js';

const feather = { gravityMultiplier: 0.5 };
const stone = { gravityMultiplier: 1.5, jumpMultiplier: 0.8 };

describe('PhysicsModifiers', () => {
    test('neutral when empty', () => {
        expect(new PhysicsModifiers().combined).toEqual({ gravityMultiplier: 1, jumpMultiplier: 1 });
    });

    test('different sources stack multiplicatively', () => {
        const mods = new PhysicsModifiers();
        mods.add('gravity_feather', feather, 8);
        mods.add('heavy_stone', stone, 8);
        expect(mods.combined.gravityMultiplier).toBeCloseTo(0.75);
        expect(mods.combined.jumpMultiplier).toBeCloseTo(0.8);
    });

    test('each source expires on its own timer', () => {
        const mods = new PhysicsModifiers();
        mods.add('gravity_feather', feather, 3);
        mods.add('heavy_stone', stone, 8);
        mods.update(3.1);
        expect(mods.combined).toEqual({ gravityMultiplier: 1.5, jumpMultiplier: 0.8 });
        mods.update(5);
        expect(mods.combined).toEqual({ gravityMultiplier: 1, jumpMultiplier: 1 });
    });

    test('picking up the same source again refreshes its timer instead of doubling it', () => {
        const mods = new PhysicsModifiers();
        mods.add('gravity_feather', feather, 8);
        mods.update(6);
        mods.add('gravity_feather', feather, 8);
        expect(mods.combined.gravityMultiplier).toBe(0.5);
        expect(mods.list()).toHaveLength(1);
        mods.update(6);
        expect(mods.combined.gravityMultiplier).toBe(0.5);
    });

    test('list exposes HUD info and clear resets', () => {
        const mods = new PhysicsModifiers();
        mods.add('gravity_feather', feather, 8, { icon: '🪶', name: 'Light Feather' });
        expect(mods.list()[0]).toMatchObject({ key: 'gravity_feather', remaining: 8, duration: 8, data: { icon: '🪶', name: 'Light Feather' } });
        mods.clear();
        expect(mods.list()).toEqual([]);
        expect(mods.combined.gravityMultiplier).toBe(1);
    });
});
