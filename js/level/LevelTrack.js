import { chunkSpan } from './LevelEntities.js';

/**
 * level/LevelTrack.js
 * Runtime playback of a level's segments by world distance. A track has an
 * optional authored list (custom levels) followed by a continuation:
 *   - 'loop'       repeat the authored list, offset past its end
 *   - 'procedural' hand over to a LevelGenerator stream
 *   - 'endless'    stop; the classic random spawners take over
 * A procedural level is a track with no authored list and a generator.
 *
 * No DOM; Config-free. The spawner asks for `due(horizon)` each frame.
 */

/** Gap left between the end of a custom level and its first loop/continuation. */
export const CONTINUATION_GAP = 700;

/**
 * Placements a segment stands for, or null for an unknown chunk.
 * @param {Object} segment
 * @param {Object} patterns - Pattern map
 * @returns {Object[]|null}
 */
export function resolveSegmentEntities(segment, patterns) {
    if (Array.isArray(segment.entities)) return segment.entities;
    const pattern = segment.chunk ? patterns?.[segment.chunk] : null;
    return pattern && Array.isArray(pattern.entities) ? pattern.entities : null;
}

/**
 * World distance at which the last authored segment ends.
 * @param {Object[]} segments - Sorted by `at`
 * @param {Object} patterns
 * @returns {number}
 */
export function authoredLength(segments, patterns) {
    return segments.reduce((end, seg) => {
        const entities = resolveSegmentEntities(seg, patterns) || [];
        return Math.max(end, seg.at + chunkSpan(entities));
    }, 0);
}

export class LevelTrack {
    /**
     * @param {Object} options
     * @param {Object[]} [options.segments] - Authored segments, sorted by `at`
     * @param {Object} [options.patterns] - Pattern map for chunk lookups
     * @param {string} [options.afterEnd='endless'] - 'endless' | 'loop' | 'procedural'
     * @param {Function} [options.createGenerator] - (startDistance) => LevelGenerator; required for procedural continuation
     */
    constructor(options = {}) {
        this.patterns = options.patterns || {};
        this.authored = Array.isArray(options.segments) ? options.segments : [];
        this.afterEnd = options.afterEnd || 'endless';
        this.createGenerator = options.createGenerator || null;

        this.index = 0;
        this.offset = 0;
        this.emitted = 0;
        this.generator = null;
        this.pending = null;
        this.length = authoredLength(this.authored, this.patterns);

        // Pure procedural track: start the generator straight away.
        if (this.authored.length === 0 && this.createGenerator) {
            this.generator = this.createGenerator(null);
        }
    }

    /** True once nothing more will ever be emitted. */
    isExhausted() {
        return this._peek() === null;
    }

    /**
     * True once nothing more will be emitted and the world has scrolled past the
     * end of the last authored footprint, so random spawns cannot overlap it.
     * @param {number} distance - Current world distance
     */
    isComplete(distance) {
        return this.isExhausted() && distance >= this.offset + this.length;
    }

    /** True while authored segments are still being played (not a continuation). */
    isPlayingAuthored() {
        return this.offset === 0 && this.index < this.authored.length;
    }

    _peek() {
        if (this.pending) return this.pending;

        if (this.index < this.authored.length) {
            const seg = this.authored[this.index];
            this.pending = { ...seg, at: seg.at + this.offset };
            return this.pending;
        }

        if (this.authored.length > 0 && this.afterEnd === 'loop') {
            this.offset += this.length + CONTINUATION_GAP;
            this.index = 0;
            return this._peek();
        }

        if (!this.generator && this.afterEnd === 'procedural' && this.createGenerator) {
            this.generator = this.createGenerator(this.length + CONTINUATION_GAP);
        }
        if (this.generator) {
            this.pending = this.generator.next();
            return this.pending;
        }
        return null;
    }

    _advance() {
        if (!this.generator || this.index < this.authored.length) this.index++;
        this.pending = null;
        this.emitted++;
    }

    /**
     * Segments whose start has come within `horizon` (world distance), in order.
     * Each carries `sequence`, a stable per-run index for seeding its placement.
     * @param {number} horizon
     * @returns {Object[]}
     */
    due(horizon) {
        const out = [];
        let next = this._peek();
        while (next && next.at <= horizon) {
            out.push({ ...next, sequence: this.emitted });
            this._advance();
            next = this._peek();
        }
        return out;
    }
}
