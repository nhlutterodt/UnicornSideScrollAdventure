'use strict';

import { Dom } from '../utils/Dom.js';
import { eventManager } from './EventManager.js';
import { CAMPAIGN_LEVELS } from '../level/Campaign.js';
import { CampaignProgress } from './CampaignProgress.js';

/**
 * LevelHud.js
 * Presentation for levels: the level list on the start screen, the progress
 * bar of a level with a finish line, the level-complete screen, and the short
 * banner that announces weather and bonus rooms. Pure DOM, no game logic.
 *
 * Every element is optional, so pages without them (test sandboxes) work.
 */
const PAGE = 'play.html';

export class LevelHud {
    /**
     * @param {Object|null} campaign - The campaign level being played, or null
     */
    constructor(campaign = null) {
        this.campaign = campaign;
        this.listElement = Dom.get('levelSelect', true);
        this.titleElement = Dom.get('levelTitle', true);
        this.blurbElement = Dom.get('levelBlurb', true);
        this.progressElement = Dom.get('levelProgress', true);
        this.bannerElement = Dom.get('hudBanner', true);
        this.completeNameElement = Dom.get('levelCompleteName', true);
        this.completeScoreElement = Dom.get('levelCompleteScore', true);
        this.completeNoteElement = Dom.get('levelCompleteNote', true);
        this.nextLinkElement = Dom.get('nextLevelLink', true);
        this._lastPercent = -1;

        eventManager.on('WEATHER_CHANGED', (weather) => {
            if (weather && weather.id) this.showBanner(`${weather.icon} ${weather.name}: ${weather.hint}`);
        });
        eventManager.on('BONUS_ROOM_STARTED', () => this.showBanner('✨ Bonus room! Grab the star bits'));
        eventManager.on('BONUS_ROOM_ENDED', () => this.showBanner('Bonus room over'));

        this.renderMenu();
    }

    /** Draws the start-screen title and the list of levels (locked ones are not links). */
    renderMenu() {
        if (this.titleElement) {
            this.titleElement.textContent = this.campaign
                ? `Level ${this.campaign.number}: ${this.campaign.name}`
                : 'Endless Run';
        }
        if (this.blurbElement) {
            this.blurbElement.textContent = this.campaign
                ? this.campaign.blurb
                : 'Jump over the dark crystals!';
        }
        if (!this.listElement) return;

        this.listElement.replaceChildren();
        const progress = CampaignProgress.load();

        const endless = Dom.create('a', 'level-chip level-chip-endless');
        endless.href = PAGE;
        endless.textContent = '∞';
        endless.title = 'Endless Run';
        endless.setAttribute('aria-label', 'Endless Run');
        if (!this.campaign) endless.setAttribute('aria-current', 'page');
        this._addChip(endless);

        CAMPAIGN_LEVELS.forEach((level, index) => {
            const done = Boolean(progress.completed[level.id]);
            const unlocked = index === 0 || Boolean(progress.completed[CAMPAIGN_LEVELS[index - 1].id]);
            const chip = Dom.create(unlocked ? 'a' : 'span', 'level-chip');
            chip.textContent = unlocked ? String(level.number) : '🔒';
            if (unlocked) {
                chip.href = `${PAGE}?level=${level.number}`;
                chip.title = level.name;
                chip.setAttribute('aria-label', `Level ${level.number}: ${level.name}${done ? ' (completed)' : ''}`);
                if (done) chip.classList.add('is-done');
                if (this.campaign && this.campaign.number === level.number) chip.setAttribute('aria-current', 'page');
            } else {
                chip.classList.add('is-locked');
                chip.title = `Beat level ${level.number - 1} to unlock`;
                chip.setAttribute('aria-label', `Level ${level.number} is locked. Beat level ${level.number - 1} to unlock it.`);
            }
            this._addChip(chip);
        });
    }

    /** @private */
    _addChip(chip) {
        const item = Dom.create('li');
        item.appendChild(chip);
        this.listElement.appendChild(item);
    }

    /**
     * Updates the progress bar. Hidden for runs without a finish line.
     * @param {number|null} fraction - 0..1, or null
     */
    setProgress(fraction) {
        if (!this.progressElement) return;
        if (fraction === null || fraction === undefined) {
            this.progressElement.classList.add('hidden');
            return;
        }
        const percent = Math.round(Math.min(1, Math.max(0, fraction)) * 100);
        if (percent === this._lastPercent) return;
        this._lastPercent = percent;
        this.progressElement.classList.remove('hidden');
        this.progressElement.style.setProperty('--level-progress', `${percent}%`);
        this.progressElement.setAttribute('aria-valuenow', String(percent));
    }

    /**
     * Shows a short message that fades out by itself (CSS animation).
     * @param {string} text
     */
    showBanner(text) {
        if (!this.bannerElement) return;
        this.bannerElement.textContent = text;
        // Restart the animation even when a banner is already showing
        this.bannerElement.classList.remove('is-showing');
        void this.bannerElement.offsetWidth;
        this.bannerElement.classList.add('is-showing');
    }

    clearBanner() {
        if (!this.bannerElement) return;
        this.bannerElement.classList.remove('is-showing');
        this.bannerElement.textContent = '';
    }

    /**
     * Fills the level-complete screen.
     * @param {Object} result
     * @param {number} result.score
     * @param {number} [result.bestScore]
     * @param {boolean} [result.saved=true] - false when storage refused the progress write
     */
    showComplete({ score, bestScore = score, saved = true }) {
        const next = this.campaign ? CAMPAIGN_LEVELS[this.campaign.number] : null;
        if (this.completeNameElement) {
            this.completeNameElement.textContent = this.campaign
                ? `Level ${this.campaign.number}: ${this.campaign.name}`
                : 'Custom level';
        }
        if (this.completeScoreElement) {
            this.completeScoreElement.textContent = `Score: ${score} · Best: ${bestScore}`;
        }
        if (this.completeNoteElement) {
            if (!saved) this.completeNoteElement.textContent = 'Progress could not be saved on this device.';
            else if (this.campaign && !next) this.completeNoteElement.textContent = 'You beat every level! 🌈';
            else this.completeNoteElement.textContent = '';
        }
        if (this.nextLinkElement) {
            this.nextLinkElement.classList.toggle('hidden', !next);
            if (next) {
                this.nextLinkElement.href = `${PAGE}?level=${next.number}`;
                this.nextLinkElement.textContent = `Next: Level ${next.number} · ${next.name} →`;
            }
        }
        this.renderMenu();
    }
}
