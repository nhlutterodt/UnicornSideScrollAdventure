import { jest } from '@jest/globals';
import { AbilityInventory } from './AbilityInventory.js';

const lasers = { id: 'lasers', duration: 60, uses: null, cooldown: 0.1, effectConfig: { color: '#f00' } };
const roar = { id: 'roar', duration: 120, uses: 2, cooldown: 0.8, effectConfig: { radius: 300 } };
const user = { x: 10, y: 20, width: 50, height: 50 };

describe('AbilityInventory', () => {
    test('starts empty with no selection', () => {
        const inv = new AbilityInventory();
        expect(inv.isEmpty).toBe(true);
        expect(inv.current).toBeNull();
        expect(inv.currentIndex).toBe(-1);
    });

    test('adding auto-selects the first ability', () => {
        const inv = new AbilityInventory();
        inv.add(lasers);
        inv.add(roar);
        expect(inv.abilities).toHaveLength(2);
        expect(inv.current.id).toBe('lasers');
    });

    test('picking up a held ability refreshes time and stacks uses instead of duplicating', () => {
        const inv = new AbilityInventory();
        inv.add(roar);
        inv.update(10);
        inv.add(roar);
        expect(inv.abilities).toHaveLength(1);
        expect(inv.current.remainingTime).toBe(120);
        expect(inv.current.remainingUses).toBe(4);
    });

    test('time-limited abilities expire and selection stays valid', () => {
        const inv = new AbilityInventory();
        inv.add(lasers);
        inv.add(roar);
        inv.cycle(1);
        inv.update(61);
        expect(inv.abilities.map(a => a.id)).toEqual(['roar']);
        expect(inv.current.id).toBe('roar');
        inv.update(60);
        expect(inv.isEmpty).toBe(true);
        expect(inv.currentIndex).toBe(-1);
    });

    test('cycle wraps in both directions and ignores a single ability', () => {
        const inv = new AbilityInventory();
        inv.add(lasers);
        inv.cycle(1);
        expect(inv.currentIndex).toBe(0);
        inv.add(roar);
        inv.cycle(-1);
        expect(inv.current.id).toBe('roar');
        inv.cycle(1);
        expect(inv.current.id).toBe('lasers');
    });

    test('use triggers the effect, applies cooldown, and depletes uses', () => {
        const inv = new AbilityInventory();
        const effects = { trigger: jest.fn() };
        inv.add(roar);

        inv.use(user, effects, { registry: 'reg' });
        expect(effects.trigger).toHaveBeenCalledWith('ROAR', { x: 35, y: 45, radius: 300, registry: 'reg' });

        // Blocked while on cooldown
        inv.use(user, effects, {});
        expect(effects.trigger).toHaveBeenCalledTimes(1);

        inv.update(1);
        inv.use(user, effects, {});
        expect(effects.trigger).toHaveBeenCalledTimes(2);
        expect(inv.isEmpty).toBe(true);
    });

    test('lasers fire a LASER effect from the user', () => {
        const inv = new AbilityInventory();
        const effects = { trigger: jest.fn() };
        inv.add(lasers);
        inv.use(user, effects);
        expect(effects.trigger).toHaveBeenCalledWith('LASER', { source: user, color: '#f00', duration: 0.2 });
    });
});

describe('ability effects are data-driven', () => {
    test('an ability with an explicit effect uses it regardless of id', async () => {
        const { registerAbilityEffect } = await import('./AbilityEffects.js');
        const custom = jest.fn();
        registerAbilityEffect('TEST_SHOCKWAVE', custom);
        const inv = new AbilityInventory();
        const effects = { trigger: jest.fn() };
        inv.add({ id: 'thunder', effect: 'TEST_SHOCKWAVE', uses: 1, cooldown: 0 });
        inv.use(user, effects, { registry: 'r' });
        expect(custom).toHaveBeenCalledWith(expect.objectContaining({ id: 'thunder' }), user, effects, { registry: 'r' });
        expect(effects.trigger).not.toHaveBeenCalled();
    });

    test('an ability with an unknown effect still spends its use without throwing', () => {
        const inv = new AbilityInventory();
        const effects = { trigger: jest.fn() };
        inv.add({ id: 'dud', effect: 'NOPE', uses: 1, cooldown: 0 });
        expect(() => inv.use(user, effects)).not.toThrow();
        expect(effects.trigger).not.toHaveBeenCalled();
        expect(inv.isEmpty).toBe(true);
    });
});
