import { chunkSpan } from './LevelEntities.js';
import { validateLayout } from './LevelLayout.js';
import { hashString } from './SeededRandom.js';
import { PLAY_PHYSICS } from './Playability.js';

/**
 * level/Campaign.js
 * The ten curated base levels. Each one pins a stage (its look, hazards and
 * physics), a speed range, and a hand-ordered track; reaching the finish line
 * beats it and unlocks the next.
 *
 * A track is a list of `[gap, piece]` steps, read left to right:
 *   gap   - clear ground after the previous piece, in px
 *   piece - a pattern name from patterns.json, a list of placements, or
 *           `front(type, length)` to start a weather front at that point
 * Writing gaps instead of absolute distances keeps a level editable: insert a
 * step and everything after it moves along.
 *
 * Every level here must pass `qaCampaignLevel()` (LevelQA.js) at all three
 * difficulty presets; `Campaign.test.js` enforces that. Some walls are only
 * clearable inside the updraft they are placed in. That is the design, and the
 * QA proves it works.
 *
 * No DOM, no Config: callers pass the pattern map in.
 */

/** Earliest first piece of a level: clears the safe-start countdown at ordinary speeds. */
export const CAMPAIGN_START = 1600;
/**
 * The longest safe-start countdown, as seconds of travel at a level's own
 * speed: the largest (delay x safeStartMultiplier x speedMultiplier) over the
 * difficulty presets, rounded up. Campaign.test.js pins it to Config.
 */
export const SAFE_START_TRAVEL = 2.7;
/** Clear runway between the last piece and the finish line. */
export const FINISH_RUNWAY = 900;

const hazard = (dx = 0) => ({ type: 'hazard', dx });
const star = (dx, dy) => ({ type: 'item', itemId: 'star_bit', dx, dy });
const item = (itemId, dy = -60) => [{ type: 'item', itemId, dx: 0, dy }];
/** A weather front that starts where this step is. */
const front = (type, length) => ({ weather: type, length });
/** A wall of fixed height. Tall ones need the updraft they stand in. */
const wall = (height) => [{ type: 'obstacle', dx: 0, width: 40, height }, star(5, -(height + 70))];

const HOP = [hazard()];
const HOP_STARS = [star(0, -100), hazard(70), star(75, -150), star(150, -100)];
const CRATE = [{ type: 'breakable', dx: 0 }];

export const CAMPAIGN_LEVELS = Object.freeze([
    {
        id: 'first-gallop', name: 'First Gallop', stage: 'Morning Meadow', speed: [320, 340],
        blurb: 'Jump the crystals and grab the star bits.',
        track: [
            [0, 'star_arc'], [500, HOP], [700, HOP_STARS], [700, HOP], [650, 'staircase'], [700, HOP_STARS],
            [600, HOP], [650, 'star_arc'], [500, HOP], [600, 'staircase'], [650, HOP_STARS], [600, HOP]
        ]
    },
    {
        id: 'crystal-crates', name: 'Crystal Crates', stage: 'Morning Meadow', speed: [330, 360],
        blurb: 'Purple blocks break. Laser them, or just jump.',
        track: [
            [0, item('ability_lasers')], [500, CRATE], [600, 'crate_stack'], [650, HOP_STARS], [600, CRATE],
            [550, 'crate_stack'], [650, 'staircase'], [600, item('invincibility_star')], [450, CRATE], [450, CRATE],
            [450, 'crate_stack'], [700, HOP], [600, 'crate_stack'], [600, HOP_STARS]
        ]
    },
    {
        id: 'breezy-hills', name: 'Breezy Hills', stage: 'Morning Meadow', speed: [340, 380],
        blurb: 'A breeze makes jumps floaty. Find the portal for a bonus room.',
        track: [
            [0, HOP_STARS], [600, 'hop_pair'], [650, front('breeze', 2600)], [300, 'tunnel'], [700, 'bonus_perch'],
            [650, HOP], [600, 'staircase'], [650, 'hop_pair'], [650, HOP_STARS], [600, 'crate_stack'],
            [650, front('breeze', 2400)], [300, 'tunnel'], [650, 'hop_pair'], [600, HOP_STARS], [600, 'staircase'], [650, HOP]
        ]
    },
    {
        id: 'cloud-steps', name: 'Cloud Steps', stage: 'Twilight Clouds', speed: [350, 390],
        blurb: 'Bouncy clouds, crumbling bridges and jump pads.',
        track: [
            [0, 'star_arc'], [550, 'staircase'], [700, 'crumble_bridge'], [750, HOP_STARS], [650, 'pad_launch'],
            [1100, 'staircase'], [700, HOP], [600, front('fog', 2000)], [300, HOP], [650, 'crumble_bridge'],
            [750, HOP_STARS], [700, 'pad_launch'], [1100, HOP_STARS]
        ]
    },
    {
        id: 'foggy-heights', name: 'Foggy Heights', stage: 'Twilight Clouds', speed: [370, 410],
        blurb: 'Fog hides what is coming. Stay ready.',
        track: [
            [0, HOP], [650, HOP_STARS], [650, front('fog', 2200)], [300, 'staircase'], [700, HOP],
            [650, 'bonus_perch'], [750, 'crumble_bridge'], [750, HOP], [650, front('fog', 2600)], [300, 'star_arc'],
            [600, HOP_STARS], [650, 'pad_launch'], [1100, 'crate_stack'], [700, front('breeze', 2000)], [300, 'staircase'],
            [700, HOP], [650, 'crumble_bridge']
        ]
    },
    {
        id: 'heavy-void', name: 'Heavy Void', stage: 'Gravity Void', speed: [380, 420],
        blurb: 'Gravity is heavy here. Ride the updrafts over the tall walls.',
        track: [
            [0, HOP], [650, 'hop_pair'], [700, 'staircase'], [700, HOP_STARS], [500, front('updraft', 2300)],
            [400, wall(100)], [650, wall(100)], [650, 'star_arc'], [600, HOP], [600, 'crumble_bridge'],
            [700, 'hop_pair'], [650, front('updraft', 2000)], [400, wall(100)], [650, 'crumble_bridge'], [750, HOP_STARS]
        ]
    },
    {
        id: 'ice-caverns', name: 'Ice Caverns', stage: 'Crystal Caverns', speed: [390, 430],
        blurb: 'Tall ice spikes. Snow softens every fall.',
        track: [
            [0, HOP], [650, 'staircase'], [700, HOP_STARS], [600, front('snow', 2600)], [300, 'hop_pair'],
            [800, 'crate_stack'], [700, HOP], [650, 'crumble_bridge'], [750, 'bonus_perch'], [750, HOP],
            [650, front('fog', 2000)], [300, HOP_STARS], [650, 'staircase'], [700, 'hop_pair'], [800, 'crate_stack'], [650, HOP]
        ]
    },
    {
        id: 'ember-run', name: 'Ember Run', stage: 'Inferno Ridge', speed: [800, 860],
        blurb: 'Fast, with lava geysers and crushing gravity. Heat updrafts are your friend.',
        track: [
            [0, HOP], [700, HOP_STARS], [700, 'staircase'], [700, 'pad_launch'], [1100, HOP],
            [650, front('updraft', 2600)], [350, wall(90)], [650, wall(90)], [650, 'crumble_bridge'], [800, HOP],
            [700, 'bonus_perch'], [750, HOP_STARS], [700, 'pad_launch'], [1100, front('updraft', 2200)], [350, wall(90)],
            [650, 'star_arc'], [600, HOP], [700, 'crumble_bridge']
        ]
    },
    {
        id: 'neon-storm', name: 'Neon Storm', stage: 'Cyber City', speed: [420, 460],
        blurb: 'Bouncy streets, neon barriers, and a storm rolling in.',
        track: [
            [0, HOP], [700, 'staircase'], [750, HOP_STARS], [650, front('rain', 2400)], [350, 'crate_stack'],
            [700, 'pad_launch'], [1100, HOP], [700, 'crumble_bridge'], [800, front('storm', 2600)], [350, HOP],
            [700, 'bonus_perch'], [750, 'staircase'], [750, HOP_STARS], [700, 'pad_launch'], [1500, 'crate_stack'], [700, HOP]
        ]
    },
    {
        id: 'rainbow-finale', name: 'Rainbow Finale', stage: 'Cyber City', speed: [440, 500],
        blurb: 'Everything at once: fog, updrafts, a storm, and the finish line.',
        track: [
            [0, HOP_STARS], [900, 'staircase'], [900, front('fog', 1800)], [300, HOP], [1000, 'crumble_bridge'],
            [900, 'pad_launch'], [1500, front('updraft', 3000)], [350, wall(125)], [1100, wall(125)], [1000, 'crate_stack'],
            [1100, 'bonus_perch'], [900, front('storm', 2600)], [350, HOP], [1000, 'staircase'], [900, 'crate_stack'],
            [1000, 'pad_launch'], [1500, HOP_STARS], [1000, 'crumble_bridge'], [900, HOP], [1000, HOP]
        ]
    }
].map((level, index) => Object.freeze({ ...level, number: index + 1 })));

/**
 * Turns a level's track into a validated layout (see LevelLayout.js).
 * @param {Object} level - An entry of CAMPAIGN_LEVELS
 * @param {Object} patterns - Pattern map (Config.PATTERNS)
 * @returns {Object} Layout with segments, weather fronts and finishAt
 */
/**
 * Where a level's first piece goes. A fast level needs a longer opening runway,
 * or its first hazard would arrive while the countdown is still on screen.
 * @param {Object} level
 * @returns {number} World distance in px
 */
export function campaignStart(level) {
    const reach = PLAY_PHYSICS.playerX + PLAY_PHYSICS.playerWidth + 20;
    const needed = Math.max(...level.speed) * SAFE_START_TRAVEL + reach;
    return Math.max(CAMPAIGN_START, Math.ceil(needed / 100) * 100);
}

export function buildCampaignLayout(level, patterns = {}) {
    const segments = [];
    const weather = [];
    let cursor = campaignStart(level);
    for (const [gap, piece] of level.track) {
        cursor += gap;
        if (piece && typeof piece === 'object' && !Array.isArray(piece) && piece.weather) {
            weather.push({ at: cursor, length: piece.length, type: piece.weather });
        } else if (typeof piece === 'string') {
            segments.push({ at: cursor, chunk: piece });
            cursor += chunkSpan(patterns[piece]?.entities);
        } else {
            segments.push({ at: cursor, entities: piece });
            cursor += chunkSpan(piece);
        }
    }
    const { data } = validateLayout({
        mode: 'custom',
        seed: hashString(`campaign:${level.id}`),
        segments,
        weather,
        afterEnd: 'endless',
        finishAt: cursor + FINISH_RUNWAY
    }, { knownChunks: Object.keys(patterns) });
    return data;
}

/** The level with that number (1-based), or null. */
export function campaignLevel(number) {
    return CAMPAIGN_LEVELS.find(level => level.number === number) || null;
}

/**
 * The level number a page URL asks for (`?level=3`), or null.
 * @param {string} search - location.search
 * @returns {number|null}
 */
export function campaignNumberFromSearch(search) {
    const match = /[?&]level=(\d{1,2})(?:&|$)/.exec(search || '');
    const number = match ? Number(match[1]) : NaN;
    return campaignLevel(number) ? number : null;
}
