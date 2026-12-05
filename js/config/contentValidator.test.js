import { validateAbilities, validateItems } from './contentValidator.js';
import { Config } from '../Config.js';

const abilities = [
    { id: 'lasers', name: 'Ruby Eye Lasers', icon: '👁️', color: '#f00', duration: 60, uses: null, cooldown: 0.1, effect: 'LASER' },
    { id: 'roar', name: 'Sonic Roar', icon: '🦁', color: '#fa0', duration: 120, uses: 10, cooldown: 0.8 }
];

describe('validateAbilities', () => {
    test('keeps valid abilities and drops bad or duplicate ones', () => {
        const result = validateAbilities([
            ...abilities,
            { id: 'roar' },
            { name: 'no id' },
            { id: 'bad_cd', cooldown: 'fast' },
            { id: 'bad_effect', effect: 5 },
            null
        ]);
        expect(result.map(a => a.id)).toEqual(['lasers', 'roar']);
    });

    test('non-array input yields an empty list', () => {
        expect(validateAbilities(undefined)).toEqual([]);
    });
});

describe('validateItems', () => {
    const T = Config.ITEM_TYPES;

    test('enriches ability items with their ability name/icon/color', () => {
        const [item] = validateItems([{ id: 'ability_roar', type: 'ability', abilityId: 'roar', weight: 30 }], abilities, T);
        expect(item).toMatchObject({ id: 'ability_roar', name: 'Sonic Roar', icon: '🦁', color: '#fa0', abilityId: 'roar' });
    });

    test('item-defined icon/color win over the ability ones', () => {
        const [item] = validateItems([{ id: 'x', type: 'ability', abilityId: 'roar', icon: '🔊' }], abilities, T);
        expect(item.icon).toBe('🔊');
        expect(item.color).toBe('#fa0');
    });

    test('drops items that would fail at pickup or spawn', () => {
        const result = validateItems([
            { id: 'extra_life', type: 'life', value: 1 },
            { id: 'ghost', type: 'ability', abilityId: 'missing' },
            { id: 'clock', type: 'world', duration: 5 },
            { id: 'feather', type: 'physics' },
            { id: 'mystery', type: 'unknown' },
            { id: 'neg', type: 'life', weight: -1 },
            { id: 'extra_life', type: 'life' },
            { type: 'life' }
        ], abilities, T);
        expect(result.map(i => i.id)).toEqual(['extra_life']);
    });

    test('the shipped items.json and abilities.json are fully valid', async () => {
        const { readFileSync } = await import('fs');
        const items = JSON.parse(readFileSync('js/config/items.json', 'utf8')).items;
        const abilityData = JSON.parse(readFileSync('js/config/abilities.json', 'utf8')).abilities;
        const validAbilities = validateAbilities(abilityData);
        expect(validAbilities).toHaveLength(abilityData.length);
        expect(validateItems(items, validAbilities, T)).toHaveLength(items.length);
    });
});
