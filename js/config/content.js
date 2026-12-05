/**
 * config/content.js
 * External content sources (JSON paths) and the minimal built-in fallback
 * content used when a JSON file fails to load or is empty.
 */
export const CONFIG_PATHS = {
    STAGES: './js/config/stages.json',
    ITEMS: './js/config/items.json',
    ABILITIES: './js/config/abilities.json',
    EFFECTS: './js/config/effects.json',
    PATTERNS: './js/config/patterns.json'
};

export const FALLBACK_CONTENT = {
    STAGES: [
        {
            levelStart: 1,
            name: 'Safe Mode',
            hazards: [
                { id: 'obstacle', weight: 1 }
            ],
            eligiblePatterns: [],
            theme: {
                primary: '#8ce68c',
                secondary: '#76c476',
                background: 'skyblue',
                elements: ['🌸']
            },
            modifiers: {
                gravityMultiplier: 1.0,
                timeScale: 1.0,
                friction: 1.0,
                bounciness: 0
            }
        }
    ],
    ITEMS: [
        {
            id: 'extra_life',
            type: 'life',
            name: 'Heart',
            icon: '💖',
            color: '#ff3366',
            value: 1,
            weight: 10
        }
    ],
    ABILITIES: [],
    EFFECTS: {
        "TRAIL": { "count": 1, "life": [0.5, 0.8], "size": [2, 6], "speed": [20, 50], "gravity": 0, "tier": 0, "color": "#ffffff" },
        "LAND_DUST": { "count": 12, "life": [0.4, 0.7], "size": [2, 5], "speed": [50, 150], "gravity": 200, "tier": 1, "color": "#e0e0e0" },
        "IMPACT_SPARK": { "count": 8, "life": [0.3, 0.6], "size": [1, 3], "speed": [100, 300], "gravity": 400, "tier": 2, "color": "#ffd700" }
    },
    PATTERNS: {} // Fallback empty object
};
