import { jest } from '@jest/globals';
import { TimedEffects } from './TimedEffects.js';

describe('TimedEffects', () => {
    test('expires after its duration and runs onExpire once', () => {
        const fx = new TimedEffects();
        const onExpire = jest.fn();
        fx.start('slow', 2, { onExpire });
        fx.update(1.5);
        expect(fx.has('slow')).toBe(true);
        expect(fx.remaining('slow')).toBeCloseTo(0.5);
        fx.update(0.6);
        expect(fx.has('slow')).toBe(false);
        fx.update(5);
        expect(onExpire).toHaveBeenCalledTimes(1);
    });

    test('restarting replaces the timer without firing the old onExpire', () => {
        const fx = new TimedEffects();
        const first = jest.fn();
        const second = jest.fn();
        fx.start('slow', 1, { onExpire: first });
        fx.update(0.9);
        fx.start('slow', 1, { onExpire: second });
        fx.update(0.9);
        expect(first).not.toHaveBeenCalled();
        expect(second).not.toHaveBeenCalled();
        fx.update(0.2);
        expect(second).toHaveBeenCalledTimes(1);
        expect(first).not.toHaveBeenCalled();
    });

    test('zero dt (hit-stop) does not advance timers', () => {
        const fx = new TimedEffects();
        fx.start('slow', 1);
        fx.update(0);
        expect(fx.remaining('slow')).toBe(1);
    });

    test('cancel and clear', () => {
        const fx = new TimedEffects();
        const onExpire = jest.fn();
        fx.start('a', 1, { onExpire });
        fx.cancel('a');
        expect(onExpire).not.toHaveBeenCalled();
        fx.start('a', 1, { onExpire });
        fx.cancel('a', true);
        expect(onExpire).toHaveBeenCalledTimes(1);
        fx.start('b', 1, { data: { scale: 0.5 } });
        expect(fx.list()).toEqual([{ key: 'b', remaining: 1, duration: 1, data: { scale: 0.5 } }]);
        fx.clear();
        expect(fx.list()).toEqual([]);
    });
});
