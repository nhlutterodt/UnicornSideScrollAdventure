import { jest } from '@jest/globals';
import { logger } from './Logger.js';
import { ErrorHandler } from './ErrorHandler.js';
import { Storage } from '../systems/Storage.js';

describe('logger.error()', () => {
    let consoleError;

    beforeEach(() => {
        consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
        jest.spyOn(console, 'warn').mockImplementation(() => {});
        logger.clearHistory();
        Storage.clear();
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    test('writes to the console and to the log history', () => {
        logger.error('Test', 'something broke', { code: 7 });

        expect(consoleError).toHaveBeenCalledWith('[Test] something broke', { code: 7 });
        expect(logger.getHistory()).toEqual([
            expect.objectContaining({ level: 'ERROR', module: 'Test', message: 'something broke' })
        ]);
    });

    test('a fatal ErrorHandler.handle() reports instead of throwing', () => {
        expect(() => ErrorHandler.handle('Test', new Error('boom'), true)).not.toThrow();
        expect(consoleError).toHaveBeenCalled();
    });

    test('Storage.load() returns the default for unparseable JSON instead of throwing', () => {
        Storage.save('broken', { any: 'value' });
        jest.spyOn(JSON, 'parse').mockImplementation(() => {
            throw new SyntaxError('Unexpected token');
        });

        expect(Storage.load('broken', 'fallback')).toBe('fallback');
        expect(consoleError).toHaveBeenCalled();
    });
});
