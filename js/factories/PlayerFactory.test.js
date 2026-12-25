import { jest } from '@jest/globals';
import { PlayerFactory } from './PlayerFactory.js';
import { Storage } from '../systems/Storage.js';
import { AssetPipeline } from '../systems/AssetPipeline.js';
import { engineRegistry } from '../core/Registry.js';
import {
    CHARACTER_DEFAULTS,
    CHARACTER_PROFILE_KEYS,
    CHARACTER_SCHEMA_VERSION,
    createProfile
} from '../ProfileSchemas.js';

const { profilesKey, activeKey } = CHARACTER_PROFILE_KEYS;
const SPARKLE = { body: 'blue', mane: 'cyan', accessory: 'crown', trail: 'glitter' };

function saveProfiles(profiles, activeId) {
    Storage.save(profilesKey, profiles);
    if (activeId !== undefined) Storage.save(activeKey, activeId);
}

describe('PlayerFactory applies the active character profile', () => {
    let factory;

    beforeEach(() => {
        Storage.clear();
        engineRegistry.clear();
        factory = new PlayerFactory();
    });

    test('fresh storage creates a player with the default outfit', () => {
        expect(factory.create().outfit).toEqual(CHARACTER_DEFAULTS);
    });

    test('the saved active profile becomes the player outfit and appearance', () => {
        saveProfiles({
            default: createProfile('default', 'Default', CHARACTER_DEFAULTS, CHARACTER_SCHEMA_VERSION),
            Sparkle: createProfile('Sparkle', 'Sparkle', SPARKLE, CHARACTER_SCHEMA_VERSION)
        }, 'Sparkle');

        const player = factory.create();

        expect(player.outfit).toEqual(SPARKLE);
        expect(player.appearance).toEqual(AssetPipeline.resolveUnicornColors(SPARKLE));
        expect(player.appearance.body).not.toBe(AssetPipeline.Mappings.body.pink);
    });

    test('every new player (each retry) re-reads storage and gets its own outfit object', () => {
        saveProfiles({ Sparkle: createProfile('Sparkle', 'Sparkle', SPARKLE, CHARACTER_SCHEMA_VERSION) }, 'Sparkle');
        const first = factory.create();
        first.outfit.body = 'white';

        const second = factory.create();
        expect(second.outfit).toEqual(SPARKLE);

        saveProfiles({ Sparkle: createProfile('Sparkle', 'Sparkle', CHARACTER_DEFAULTS, CHARACTER_SCHEMA_VERSION) }, 'Sparkle');
        expect(factory.create().outfit).toEqual(CHARACTER_DEFAULTS);
    });

    test('a deleted active profile falls back to the default profile', () => {
        saveProfiles({
            Sparkle: createProfile('Sparkle', 'Sparkle', SPARKLE, CHARACTER_SCHEMA_VERSION),
            default: createProfile('default', 'Default', { ...CHARACTER_DEFAULTS, body: 'peach' }, CHARACTER_SCHEMA_VERSION)
        }, 'gone');

        expect(factory.create().outfit.body).toBe('peach');
    });

    test('a profile that names a removed option falls back to the default for that field', () => {
        saveProfiles({
            default: createProfile('default', 'Default', { ...SPARKLE, accessory: 'jetpack' }, CHARACTER_SCHEMA_VERSION)
        });

        expect(factory.create().outfit).toEqual({ ...SPARKLE, accessory: CHARACTER_DEFAULTS.accessory });
    });

    test.each([
        ['a string', 'garbage'],
        ['an array', [1, 2]],
        ['a map of junk', { default: 'nope' }]
    ])('corrupt profile storage (%s) still creates a default player', (_label, payload) => {
        saveProfiles(payload);

        expect(factory.create().outfit).toEqual(CHARACTER_DEFAULTS);
    });

    test('the legacy current_outfit key is still honoured, and validated', () => {
        Storage.save('current_outfit', { body: 'white', mane: 'purple', accessory: 'glasses', trail: 'lasers' });

        expect(factory.create().outfit).toEqual({
            body: 'white',
            mane: 'purple',
            accessory: 'glasses',
            trail: CHARACTER_DEFAULTS.trail
        });
    });

    test('wires the game-over callback', () => {
        const onGameOver = jest.fn();
        expect(factory.create(onGameOver).onGameOver).toBe(onGameOver);
    });
});
