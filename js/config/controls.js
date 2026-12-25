/**
 * config/controls.js
 * Hybrid controls contract: on-screen action definitions, which actions are
 * shown per game state, and the input-capability precedence rules.
 * Consumed via `Config.CONTROLS` (Game.js -> HybridControlsBar).
 */
export const CONTROLS_CONFIG = {
    actions: {
        startGame: {
            id: 'startGame',
            label: 'Start Adventure',
            icon: '▶',
            ariaLabel: 'Start game',
            variant: 'primary'
        },
        retryGame: {
            id: 'retryGame',
            label: 'Try Again',
            icon: '↻',
            ariaLabel: 'Start new game',
            variant: 'primary'
        },
        replayLevel: {
            id: 'replayLevel',
            label: 'Play Again',
            icon: '↻',
            ariaLabel: 'Play this level again',
            variant: 'primary'
        },
        jump: {
            id: 'jump',
            label: 'Space',
            icon: '␣',
            ariaLabel: 'Jump (Space key)',
            variant: 'secondary',
            inputAction: 'jump'
        },
        useAbility: {
            id: 'useAbility',
            label: 'Use',
            icon: '✦',
            ariaLabel: 'Use current ability',
            variant: 'primary',
            inputAction: 'useAbility',
            requiresAbility: true
        },
        cycleLeft: {
            id: 'cycleLeft',
            label: 'Prev',
            icon: '◀',
            ariaLabel: 'Previous ability',
            variant: 'secondary',
            inputAction: 'cycleLeft',
            requiresAbility: true
        },
        cycleRight: {
            id: 'cycleRight',
            label: 'Next',
            icon: '▶',
            ariaLabel: 'Next ability',
            variant: 'secondary',
            inputAction: 'cycleRight',
            requiresAbility: true
        }
    },
    packs: {
        START: ['startGame'],
        PLAYING: ['jump', 'cycleLeft', 'useAbility', 'cycleRight'],
        GAMEOVER: ['retryGame'],
        LEVEL_COMPLETE: ['replayLevel']
    },
    rules: {
        compactViewportPx: 900,
        precedence: ['touchPrimary', 'keyboardPresent', 'compactViewport']
    }
};
