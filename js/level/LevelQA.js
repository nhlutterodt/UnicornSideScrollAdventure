import { buildCampaignLayout } from './Campaign.js';
import { stageAtDistance } from './LevelGenerator.js';
import { layerOf } from './LevelEntities.js';
import { resolveSegmentEntities } from './LevelTrack.js';
import { FixedEnv, PRESET_SPEEDS, ProgressionEnv, checkPlayable, stageHazardIds } from './Playability.js';
import { frontAt } from './Weather.js';

/**
 * level/LevelQA.js
 * Level quality checks, built on the playability solver. Used by the unit
 * tests that gate the campaign and the generator, and usable from the Level
 * Studio or a Node script to check any layout before it ships.
 *
 * No DOM, no Config: callers pass content in.
 */

/**
 * Runs one check per difficulty preset.
 * @param {Function} check - (speedMultiplier) => { playable, blockedAt }
 * @returns {{ playable: boolean, blockedAt: number|null, presets: Object }}
 */
function acrossPresets(check) {
    const presets = {};
    let blockedAt = null;
    for (const [name, multiplier] of Object.entries(PRESET_SPEEDS)) {
        presets[name] = check(multiplier);
        if (!presets[name].playable && (blockedAt === null || presets[name].blockedAt < blockedAt)) {
            blockedAt = presets[name].blockedAt;
        }
    }
    return { playable: blockedAt === null, blockedAt, presets };
}

/** How many placements each layer has, for a list of segments. */
export function layerCounts(segments, patterns = {}) {
    const counts = {};
    for (const segment of segments) {
        for (const entity of resolveSegmentEntities(segment, patterns) || []) {
            const layer = layerOf(entity.type);
            counts[layer] = (counts[layer] || 0) + 1;
        }
    }
    return counts;
}

/**
 * Checks a campaign level: can it be finished at every difficulty preset?
 * @param {Object} level - An entry of CAMPAIGN_LEVELS
 * @param {Object} content
 * @param {Object} content.patterns - Pattern map
 * @param {Array} content.stages - Stage list
 * @returns {{ playable: boolean, blockedAt: number|null, presets: Object, layout: Object, layers: Object }}
 */
export function qaCampaignLevel(level, content) {
    const patterns = content.patterns || {};
    const layout = buildCampaignLayout(level, patterns);
    const stage = (content.stages || []).find(s => s.name === level.stage) || null;
    const hazardIds = stageHazardIds(stage);
    const result = acrossPresets((speedMultiplier) => checkPlayable({
        segments: layout.segments,
        patterns,
        hazardIdsAt: () => hazardIds,
        until: layout.finishAt,
        env: new FixedEnv({
            speed: { start: level.speed[0], end: level.speed[1] },
            length: layout.finishAt,
            stage,
            speedMultiplier,
            weatherAt: (distance) => frontAt(layout.weather, distance)?.type || null
        })
    }));
    return { ...result, stage, layout, layers: layerCounts(layout.segments, patterns) };
}

/**
 * Checks an authored (custom) layout played as a normal run, where speed and
 * stage follow distance. Only the authored segments are checked.
 * @param {Object} layout - Validated layout
 * @param {Object} content
 * @param {Object} content.patterns
 * @param {Array} content.stages
 * @param {number} [content.distancePerLevel=2000]
 * @param {Object} [content.progression]
 * @returns {{ playable: boolean, blockedAt: number|null, presets: Object }}
 */
export function qaLayout(layout, content) {
    const patterns = content.patterns || {};
    const stages = content.stages || [];
    const distancePerLevel = content.distancePerLevel || 2000;
    return acrossPresets((speedMultiplier) => checkPlayable({
        segments: layout.segments,
        patterns,
        hazardIdsAt: (distance) => stageHazardIds(stageAtDistance(stages, distance, distancePerLevel)),
        until: layout.finishAt || undefined,
        env: new ProgressionEnv({
            stages,
            progression: { ...(content.progression || {}), distancePerLevel },
            speedMultiplier,
            weatherAt: (distance) => frontAt(layout.weather, distance)?.type || null
        })
    }));
}
