/**
 * @jest-environment jsdom
 */
import { UIManager } from './UIManager.js';

describe('UIManager active-effects HUD', () => {
    let ui;
    let host;

    beforeEach(() => {
        document.body.innerHTML = '<ul id="activeEffects"></ul>';
        host = document.getElementById('activeEffects');
        ui = new UIManager();
    });

    const feather = (remaining) => ({ key: 'gravity_feather', icon: '🪶', name: 'Light Feather', remaining, duration: 8 });
    const clock = (remaining) => ({ key: 'timeScale', icon: '⏳', name: 'Time Clock', remaining, duration: 5 });

    test('renders a chip per effect with icon, whole seconds and an accessible label', () => {
        ui.updateActiveEffects([feather(7.2), clock(4.9)]);
        const chips = host.querySelectorAll('.effect-chip');
        expect(chips).toHaveLength(2);
        expect(chips[0].querySelector('.effect-chip-icon').textContent).toBe('🪶');
        expect(chips[0].querySelector('.effect-chip-time').textContent).toBe('8s');
        expect(chips[0].getAttribute('aria-label')).toBe('Light Feather: 8 seconds left');
        expect(chips[0].getAttribute('style')).toContain('--effect-progress: 0.900');
    });

    test('reuses chips across frames and removes expired ones', () => {
        ui.updateActiveEffects([feather(7.2), clock(4.9)]);
        const firstChip = host.querySelector('.effect-chip');
        ui.updateActiveEffects([feather(1.5)]);
        const chips = host.querySelectorAll('.effect-chip');
        expect(chips).toHaveLength(1);
        expect(chips[0]).toBe(firstChip);
        expect(chips[0].querySelector('.effect-chip-time').textContent).toBe('2s');
        expect(chips[0].classList.contains('is-ending')).toBe(true);
    });

    test('clearActiveEffects empties the strip', () => {
        ui.updateActiveEffects([feather(5)]);
        ui.clearActiveEffects();
        expect(host.children).toHaveLength(0);
    });
});
