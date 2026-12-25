import { jest } from '@jest/globals';
import {
    ProfileStore,
    DEFAULT_PROFILE_ID,
    MAX_PROFILE_NAME_LENGTH,
    loadActiveProfileData,
    readProfileData,
    validateProfileName
} from './ProfileStore.js';
import { Storage } from '../systems/Storage.js';
import {
    CHARACTER_DEFAULTS,
    CHARACTER_PROFILE_KEYS,
    CHARACTER_SCHEMA_VERSION,
    createProfile,
    validateCharacterData
} from '../ProfileSchemas.js';

const { profilesKey, activeKey } = CHARACTER_PROFILE_KEYS;
const SPARKLE = { body: 'blue', mane: 'cyan', accessory: 'crown', trail: 'glitter' };

function createStore(extra = {}) {
    return new ProfileStore({
        ...CHARACTER_PROFILE_KEYS,
        defaults: CHARACTER_DEFAULTS,
        schemaVersion: CHARACTER_SCHEMA_VERSION,
        validate: validateCharacterData,
        ...extra
    });
}

beforeEach(() => {
    Storage.clear();
});

describe('ProfileStore.load()', () => {
    test('fresh storage yields a default profile with default data', () => {
        const store = createStore();
        store.load();

        expect(store.sortedIds()).toEqual([DEFAULT_PROFILE_ID]);
        expect(store.activeId).toBe(DEFAULT_PROFILE_ID);
        expect(store.getData(DEFAULT_PROFILE_ID)).toEqual(CHARACTER_DEFAULTS);
    });

    test.each([
        ['null', null],
        ['a string', 'garbage'],
        ['a number', 42],
        ['an array', [SPARKLE]]
    ])('a profiles payload that is %s is replaced by the default profile', (_label, payload) => {
        Storage.save(profilesKey, payload);

        const store = createStore();
        expect(() => store.load()).not.toThrow();
        expect(store.sortedIds()).toEqual([DEFAULT_PROFILE_ID]);
        expect(store.getData(DEFAULT_PROFILE_ID)).toEqual(CHARACTER_DEFAULTS);
    });

    test('unparseable JSON in storage does not throw and falls back to defaults', () => {
        Storage.save(profilesKey, { Sparkle: createProfile('Sparkle', 'Sparkle', SPARKLE, CHARACTER_SCHEMA_VERSION) });
        Storage.save(activeKey, 'Sparkle');
        jest.spyOn(console, 'error').mockImplementation(() => {});
        const parse = jest.spyOn(JSON, 'parse').mockImplementation(() => {
            throw new SyntaxError('Unexpected token');
        });

        const store = createStore();
        expect(() => store.load()).not.toThrow();
        parse.mockRestore();

        expect(store.activeId).toBe(DEFAULT_PROFILE_ID);
        expect(store.sortedIds()).toEqual([DEFAULT_PROFILE_ID]);
        expect(store.getData(DEFAULT_PROFILE_ID)).toEqual(CHARACTER_DEFAULTS);
        jest.restoreAllMocks();
    });

    test('broken entries are repaired and valid ones are kept', () => {
        Storage.save(profilesKey, {
            good: createProfile('good', 'good', SPARKLE, CHARACTER_SCHEMA_VERSION),
            legacy: { ...SPARKLE, mane: 'purple' },
            junk: 'nope',
            empty: null,
            badData: { schemaVersion: 1, id: 'badData', name: 'badData', data: { body: 'neon', mane: 7 } }
        });

        const store = createStore();
        store.load();

        expect(store.getData('good')).toEqual(SPARKLE);
        expect(store.getData('legacy')).toEqual({ ...SPARKLE, mane: 'purple' });
        expect(store.getData('junk')).toEqual(CHARACTER_DEFAULTS);
        expect(store.getData('empty')).toEqual(CHARACTER_DEFAULTS);
        expect(store.getData('badData')).toEqual(CHARACTER_DEFAULTS);
        expect(store.profiles.legacy.schemaVersion).toBe(CHARACTER_SCHEMA_VERSION);
    });

    test('reserved object keys are never loaded as profiles', () => {
        // JSON.parse (unlike an object literal) creates a real own "__proto__" key
        const stored = JSON.parse('{"__proto__": {"schemaVersion": 1, "data": {}}, "constructor": {"schemaVersion": 1, "data": {}}}');
        expect(Object.keys(stored)).toEqual(['__proto__', 'constructor']);
        Storage.save(profilesKey, stored);
        Storage.save(activeKey, 'constructor');

        const store = createStore();
        store.load();

        expect(store.sortedIds()).toEqual([DEFAULT_PROFILE_ID]);
        expect(store.activeId).toBe(DEFAULT_PROFILE_ID);
        expect(store.has('constructor')).toBe(false);
        expect(store.has('toString')).toBe(false);
    });

    test.each([
        ['a deleted profile', 'gone'],
        ['a non-string', { id: 'good' }]
    ])('an active id that is %s falls back to default', (_label, storedActive) => {
        Storage.save(profilesKey, { good: createProfile('good', 'good', SPARKLE, CHARACTER_SCHEMA_VERSION) });
        Storage.save(activeKey, storedActive);

        const store = createStore();
        store.load();

        expect(store.activeId).toBe(DEFAULT_PROFILE_ID);
    });
});

describe('ProfileStore save / load / delete / reset', () => {
    test('a saved profile and the active selection survive a reload', () => {
        const first = createStore();
        first.load();
        first.put('Sparkle', SPARKLE);
        first.activeId = 'Sparkle';
        expect(first.persist()).toBe(true);

        const second = createStore();
        second.load();

        expect(second.sortedIds()).toEqual([DEFAULT_PROFILE_ID, 'Sparkle']);
        expect(second.activeId).toBe('Sparkle');
        expect(second.getData('Sparkle')).toEqual(SPARKLE);
    });

    test('put() validates: invalid values are stored as defaults', () => {
        const store = createStore();
        store.load();
        store.put('odd', { body: 'neon', mane: 'cyan', accessory: 12, extra: 'ignored' });

        expect(store.profiles.odd.data).toEqual({ ...CHARACTER_DEFAULTS, mane: 'cyan' });
    });

    test('put() stores a copy, so later editor changes do not leak into the profile', () => {
        const store = createStore();
        store.load();
        const editorState = { ...SPARKLE };
        store.put('Sparkle', editorState);
        editorState.body = 'white';

        expect(store.getData('Sparkle').body).toBe('blue');
    });

    test('removing the active profile and reloading falls back to default', () => {
        const store = createStore();
        store.load();
        store.put('Sparkle', SPARKLE);
        store.activeId = 'Sparkle';
        store.persist();

        store.remove('Sparkle');
        store.persist();

        const reloaded = createStore();
        reloaded.load();
        expect(reloaded.has('Sparkle')).toBe(false);
        expect(reloaded.activeId).toBe(DEFAULT_PROFILE_ID);
    });

    test('resetDefault() restores factory data without touching other profiles', () => {
        const store = createStore();
        store.load();
        store.put(DEFAULT_PROFILE_ID, SPARKLE);
        store.put('Sparkle', SPARKLE);

        store.resetDefault();

        expect(store.getData(DEFAULT_PROFILE_ID)).toEqual(CHARACTER_DEFAULTS);
        expect(store.getData('Sparkle')).toEqual(SPARKLE);
    });

    test('persist() reports failure when storage refuses the write', () => {
        const store = createStore();
        store.load();
        const save = jest.spyOn(Storage, 'save').mockReturnValue(false);

        expect(store.persist()).toBe(false);

        save.mockRestore();
    });
});

describe('validateProfileName()', () => {
    test('accepts an ordinary name', () => {
        expect(validateProfileName('Sparkle 2')).toBeNull();
    });

    test.each([
        ['empty', ''],
        ['too long', 'x'.repeat(MAX_PROFILE_NAME_LENGTH + 1)],
        ['__proto__', '__proto__'],
        ['constructor', 'constructor'],
        ['prototype', 'prototype']
    ])('rejects a name that is %s', (_label, name) => {
        expect(typeof validateProfileName(name)).toBe('string');
    });
});

describe('loadActiveProfileData() (what the game reads)', () => {
    const read = () => loadActiveProfileData({ ...CHARACTER_PROFILE_KEYS, validate: validateCharacterData });

    test('returns null when nothing usable is stored', () => {
        expect(read()).toBeNull();

        Storage.save(profilesKey, 'garbage');
        expect(read()).toBeNull();

        Storage.save(profilesKey, {});
        expect(read()).toBeNull();
    });

    test('returns the data inside the active profile, not the profile wrapper', () => {
        Storage.save(profilesKey, {
            default: createProfile('default', 'Default', CHARACTER_DEFAULTS, CHARACTER_SCHEMA_VERSION),
            Sparkle: createProfile('Sparkle', 'Sparkle', SPARKLE, CHARACTER_SCHEMA_VERSION)
        });
        Storage.save(activeKey, 'Sparkle');

        expect(read()).toEqual({ id: 'Sparkle', data: SPARKLE });
    });

    test('a missing active profile falls back to default, then to any profile', () => {
        Storage.save(profilesKey, {
            Sparkle: createProfile('Sparkle', 'Sparkle', SPARKLE, CHARACTER_SCHEMA_VERSION),
            default: createProfile('default', 'Default', CHARACTER_DEFAULTS, CHARACTER_SCHEMA_VERSION)
        });
        Storage.save(activeKey, 'gone');
        expect(read().id).toBe(DEFAULT_PROFILE_ID);

        Storage.save(profilesKey, { Sparkle: createProfile('Sparkle', 'Sparkle', SPARKLE, CHARACTER_SCHEMA_VERSION) });
        expect(read()).toEqual({ id: 'Sparkle', data: SPARKLE });
    });

    test('invalid stored values are replaced by defaults', () => {
        Storage.save(profilesKey, {
            default: { schemaVersion: 1, data: { body: 'neon', mane: 'cyan', accessory: null, trail: 5 } }
        });

        expect(read().data).toEqual({ ...CHARACTER_DEFAULTS, mane: 'cyan' });
    });
});

describe('readProfileData()', () => {
    test('reads versioned profiles and legacy raw data alike', () => {
        const versioned = createProfile('a', 'a', SPARKLE, CHARACTER_SCHEMA_VERSION);

        expect(readProfileData(versioned, validateCharacterData)).toEqual(SPARKLE);
        expect(readProfileData(SPARKLE, validateCharacterData)).toEqual(SPARKLE);
        expect(readProfileData(undefined, validateCharacterData)).toEqual(CHARACTER_DEFAULTS);
    });
});
