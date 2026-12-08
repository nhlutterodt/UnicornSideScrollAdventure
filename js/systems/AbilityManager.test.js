import { jest } from '@jest/globals';
import { AbilityManager } from './AbilityManager.js';
import { Config } from '../Config.js';

function makeGame() {
    const loop = { timeScale: 1, setTimeScale(s) { this.timeScale = s; } };
    return { loop };
}

describe('AbilityManager', () => {
    beforeAll(() => {
        Config.ABILITIES = [{ id: 'roar', name: 'Sonic Roar', duration: 120, uses: 10, cooldown: 0.8, effect: 'ROAR' }];
    });

    test('slow motion lasts its duration in play time, not scaled time', () => {
        const game = makeGame();
        const manager = new AbilityManager(game);
        manager.apply({}, { id: 'chronos_clock', type: 'world', duration: 5, modifier: { timeScale: 0.5 } });
        expect(game.loop.timeScale).toBe(0.5);

        // The loop hands systems scaled dt: 4.9s of play arrives as 2.45s
        manager.update(4.9 * 0.5);
        expect(game.loop.timeScale).toBe(0.5);
        manager.update(0.2 * 0.5);
        expect(game.loop.timeScale).toBe(1);
    });

    test('slow motion is frozen by hit-stop (gameplay dt of 0)', () => {
        const game = makeGame();
        const manager = new AbilityManager(game);
        manager.setTimeScale(0.5, 1);
        manager.update(0);
        expect(manager.timedEffects.remaining('timeScale')).toBe(1);
    });

    test('reset clears pending slow motion and restores normal speed', () => {
        const game = makeGame();
        const manager = new AbilityManager(game);
        manager.setTimeScale(0.5, 5);
        manager.reset();
        expect(game.loop.timeScale).toBe(1);
        expect(manager.timedEffects.has('timeScale')).toBe(false);
    });

    test('world item without a modifier does not throw', () => {
        const manager = new AbilityManager(makeGame());
        expect(() => manager.apply({}, { id: 'broken', type: 'world' })).not.toThrow();
    });

    test('ability items grant a copy of the referenced ability', () => {
        const manager = new AbilityManager(makeGame());
        const target = { addAbility: jest.fn() };
        manager.apply(target, { id: 'ability_roar', type: 'ability', abilityId: 'roar' });
        expect(target.addAbility).toHaveBeenCalledWith(expect.objectContaining({ id: 'roar' }));
        expect(target.addAbility.mock.calls[0][0]).not.toBe(Config.ABILITIES[0]);
    });

    test('new pickup types can be registered without editing the manager', () => {
        const handler = jest.fn();
        AbilityManager.registerItemHandler('test_magnet', handler);
        const manager = new AbilityManager(makeGame());
        const target = {};
        const item = { id: 'magnet', type: 'test_magnet' };
        manager.apply(target, item);
        expect(handler).toHaveBeenCalledWith(target, item, {});
        expect(handler.mock.contexts[0]).toBe(manager);
    });
});

describe('AbilityManager timed power-ups', () => {
    function makePlayer() {
        return {
            lives: 1,
            invincibleTimer: 0,
            invincibilitySource: null,
            mods: [],
            physicsModifiers: { list: () => [] },
            applyPhysicsModifier(modifier, duration, sourceId, meta) { this.mods.push({ modifier, duration, sourceId, meta }); }
        };
    }

    test('physics items pass their id and HUD info so different items stack', () => {
        const manager = new AbilityManager(makeGame());
        const player = makePlayer();
        manager.apply(player, { id: 'gravity_feather', type: 'physics', icon: '🪶', name: 'Light Feather', duration: 8, modifier: { gravityMultiplier: 0.5 } });
        expect(player.mods[0]).toEqual({ modifier: { gravityMultiplier: 0.5 }, duration: 8, sourceId: 'gravity_feather', meta: { icon: '🪶', name: 'Light Feather' } });
    });

    test('invincibility records its item; a shorter pickup does not cut a longer one', () => {
        const manager = new AbilityManager(makeGame());
        const player = makePlayer();
        manager.apply(player, { id: 'invincibility_star', type: 'invincibility', icon: '⭐', name: 'Magic Star', duration: 5 });
        expect(player.invincibleTimer).toBe(5);
        expect(player.invincibilitySource).toMatchObject({ id: 'invincibility_star', icon: '⭐', duration: 5 });
        player.invincibleTimer = 4;
        manager.apply(player, { id: 'short_star', type: 'invincibility', duration: 2 });
        expect(player.invincibleTimer).toBe(4);
        expect(player.invincibilitySource.id).toBe('invincibility_star');
    });

    test('getActiveEffects lists item invincibility, physics modifiers and slow motion, not the post-hit grace', () => {
        const manager = new AbilityManager(makeGame());
        const player = makePlayer();
        player.invincibleTimer = 1.5; // grace period after a hit: no source
        player.physicsModifiers = { list: () => [{ key: 'gravity_feather', remaining: 3, duration: 8, data: { icon: '🪶', name: 'Light Feather' } }] };
        manager.apply(player, { id: 'chronos_clock', type: 'world', icon: '⏳', name: 'Time Clock', duration: 5, modifier: { timeScale: 0.5 } });

        expect(manager.getActiveEffects(player)).toEqual([
            { key: 'gravity_feather', icon: '🪶', name: 'Light Feather', remaining: 3, duration: 8 },
            { key: 'timeScale', icon: '⏳', name: 'Time Clock', remaining: 5, duration: 5 }
        ]);

        manager.apply(player, { id: 'invincibility_star', type: 'invincibility', icon: '⭐', name: 'Magic Star', duration: 5 });
        expect(manager.getActiveEffects(player)[0]).toMatchObject({ key: 'invincibility_star', icon: '⭐', remaining: 5 });
    });
});
