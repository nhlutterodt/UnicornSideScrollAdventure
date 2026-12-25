'use strict';

import { eventManager } from './EventManager.js';
import { weatherType } from '../level/Weather.js';

/**
 * WeatherSystem.js
 * Draws the weather layer over the world: rain, snow, wind and updraft
 * streaks, a storm's lightning, a fog bank that hides the right-hand side of
 * the screen, and the golden glow of a bonus room. Visual only: what weather
 * does to physics is applied by LevelSystem (see level/Weather.js).
 *
 * RenderSystem calls draw() as its overlay; Game calls update() with the raw
 * frame time so the weather keeps moving during a hit-stop.
 */
const STREAK_COUNT = 70;
// Fog never hides anything closer than this many seconds of travel from the
// player, so it stays a tension device at any speed instead of a coin flip.
const FOG_MIN_SIGHT_SECONDS = 0.9;
const PLAYER_FRONT_X = 130;

const STREAK_STYLES = {
    rain: { vx: -260, vy: 900, length: 18, color: 'rgba(190, 215, 255, 0.55)', width: 2 },
    snow: { vx: -60, vy: 90, length: 0, color: 'rgba(255, 255, 255, 0.85)', width: 3 },
    wind: { vx: -700, vy: 0, length: 46, color: 'rgba(255, 255, 255, 0.35)', width: 2 },
    updraft: { vx: -40, vy: -520, length: 30, color: 'rgba(255, 235, 190, 0.45)', width: 2 }
};

export class WeatherSystem {
    constructor() {
        this.visual = {};
        this.streaks = [];
        this.flash = 0;
        this.flashTimer = 3;
        this.bonus = false;
        this.time = 0;

        eventManager.on('WEATHER_CHANGED', (event) => this.setWeather(event ? event.id : null));
        eventManager.on('BONUS_ROOM_STARTED', () => { this.bonus = true; });
        eventManager.on('BONUS_ROOM_ENDED', () => { this.bonus = false; });
    }

    /**
     * Where the fog bank begins: the weather's own coverage, pushed right
     * until the player can see FOG_MIN_SIGHT_SECONDS ahead at this speed.
     * @param {number} width - Logical width
     * @param {number} coverage - Fraction of the screen the fog wants (0..1)
     * @param {number} gameSpeed - px/s
     * @returns {number} x where the fog starts (>= width means no fog)
     */
    static fogStart(width, coverage, gameSpeed) {
        return Math.max(width * (1 - coverage), PLAYER_FRONT_X + Math.max(0, gameSpeed) * FOG_MIN_SIGHT_SECONDS);
    }

    /** @param {string|null} id - Weather id (see WEATHER_TYPES) */
    setWeather(id) {
        this.visual = weatherType(id).visual || {};
        this.streaks = [];
        this.flash = 0;
        if (STREAK_STYLES[this.visual.streaks]) {
            for (let i = 0; i < STREAK_COUNT; i++) {
                this.streaks.push({ x: Math.random(), y: Math.random(), speed: 0.7 + Math.random() * 0.6 });
            }
        }
    }

    reset() {
        this.setWeather(null);
        this.bonus = false;
    }

    /** @param {number} dt - Raw frame time in seconds */
    update(dt) {
        this.time += dt;
        const style = STREAK_STYLES[this.visual.streaks];
        if (style) {
            for (const streak of this.streaks) {
                // Positions are fractions of the screen, so any viewport size works
                streak.x += (style.vx * streak.speed * dt) / 1000;
                streak.y += (style.vy * streak.speed * dt) / 600;
                if (streak.x < 0) streak.x += 1;
                if (streak.y > 1) streak.y -= 1;
                if (streak.y < 0) streak.y += 1;
            }
        }
        if (this.visual.lightning) {
            this.flash = Math.max(0, this.flash - dt * 3);
            this.flashTimer -= dt;
            if (this.flashTimer <= 0) {
                this.flash = 0.5;
                this.flashTimer = 2.5 + Math.random() * 4;
            }
        }
    }

    /**
     * @param {CanvasRenderingContext2D} ctx - Already scaled to logical units
     * @param {number} width - Logical width
     * @param {number} height - Logical height
     * @param {number} [gameSpeed=0] - World speed in px/s, for the fog sight guard
     */
    draw(ctx, width, height, gameSpeed = 0) {
        const { visual } = this;
        ctx.save();

        if (visual.tint) {
            ctx.fillStyle = visual.tint;
            ctx.fillRect(0, 0, width, height);
        }

        const style = STREAK_STYLES[visual.streaks];
        if (style) {
            ctx.strokeStyle = style.color;
            ctx.fillStyle = style.color;
            ctx.lineWidth = style.width;
            const norm = Math.hypot(style.vx, style.vy) || 1;
            for (const streak of this.streaks) {
                const x = streak.x * width;
                const y = streak.y * height;
                if (style.length === 0) {
                    ctx.beginPath();
                    ctx.arc(x, y, style.width, 0, Math.PI * 2);
                    ctx.fill();
                } else {
                    ctx.beginPath();
                    ctx.moveTo(x, y);
                    ctx.lineTo(x - (style.vx / norm) * style.length, y - (style.vy / norm) * style.length);
                    ctx.stroke();
                }
            }
        }

        if (visual.fog) {
            const start = WeatherSystem.fogStart(width, visual.fog, gameSpeed);
            if (start < width) {
                const fog = ctx.createLinearGradient(start, 0, width, 0);
                fog.addColorStop(0, 'rgba(235, 240, 245, 0)');
                fog.addColorStop(0.45, 'rgba(235, 240, 245, 0.9)');
                fog.addColorStop(1, 'rgba(235, 240, 245, 0.97)');
                ctx.fillStyle = fog;
                ctx.fillRect(start, 0, width - start, height);
            }
        }

        if (this.flash > 0) {
            ctx.fillStyle = `rgba(255, 255, 255, ${this.flash.toFixed(2)})`;
            ctx.fillRect(0, 0, width, height);
        }

        if (this.bonus) {
            const pulse = 0.1 + Math.sin(this.time * 4) * 0.04;
            ctx.fillStyle = `rgba(255, 215, 0, ${pulse.toFixed(3)})`;
            ctx.fillRect(0, 0, width, height);
        }

        ctx.restore();
    }
}
