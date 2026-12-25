'use strict';

import { Storage } from './Storage.js';
import { CAMPAIGN_LEVELS, campaignLevel } from '../level/Campaign.js';

/**
 * CampaignProgress.js
 * Which campaign levels have been beaten, kept in local storage. Level 1 is
 * always open; each later level opens when the one before it is beaten.
 * Corrupt or missing storage reads as "nothing beaten yet".
 */
const KEY = 'campaign_progress';

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

export const CampaignProgress = {
    /** @returns {{ completed: Object<string, { bestScore: number }> }} */
    load() {
        const stored = Storage.load(KEY, null);
        const completed = {};
        if (isPlainObject(stored) && isPlainObject(stored.completed)) {
            for (const level of CAMPAIGN_LEVELS) {
                const entry = stored.completed[level.id];
                if (isPlainObject(entry)) {
                    completed[level.id] = { bestScore: Number.isFinite(entry.bestScore) ? entry.bestScore : 0 };
                }
            }
        }
        return { completed };
    },

    /** @param {number} number - 1-based level number */
    isCompleted(number) {
        const level = campaignLevel(number);
        return Boolean(level) && Boolean(this.load().completed[level.id]);
    },

    /** @param {number} number - 1-based level number */
    isUnlocked(number) {
        if (!campaignLevel(number)) return false;
        return number === 1 || this.isCompleted(number - 1);
    },

    /**
     * Records a finished level.
     * @param {number} number
     * @param {number} score
     * @returns {{ saved: boolean, firstTime: boolean, bestScore: number }}
     */
    complete(number, score) {
        const level = campaignLevel(number);
        if (!level) return { saved: false, firstTime: false, bestScore: 0 };
        const progress = this.load();
        const previous = progress.completed[level.id];
        const bestScore = Math.max(previous ? previous.bestScore : 0, Number.isFinite(score) ? score : 0);
        progress.completed[level.id] = { bestScore };
        const saved = Storage.save(KEY, progress) !== false;
        return { saved, firstTime: !previous, bestScore };
    }
};
