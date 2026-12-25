import { resolveSegmentEntities } from '../level/LevelTrack.js';
import { GENERIC_HAZARD, isGroundHazard, isPlatform, DEFAULT_FOOTPRINT } from '../level/LevelEntities.js';

/**
 * level-studio/TrackPreview.js
 * Draws a level's segments as a side-on minimap (an SVG strip): hazards on the
 * ground line, platforms at their height, items and jump pads as markers, and
 * a tick at every level boundary. Pure rendering; the LayoutEditor decides
 * which segments to show.
 */
const SVG_NS = 'http://www.w3.org/2000/svg';
const WIDTH = 800;
const HEIGHT = 120;
const GROUND_Y = 100;
/** Pixels of world height per pixel of preview height. */
const Y_SCALE = 0.3;

function svg(tag, attrs) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, String(value));
    return el;
}

export class TrackPreview {
    /**
     * @param {SVGSVGElement|null} root - The <svg> to draw into (no-op if missing)
     */
    constructor(root) {
        this.root = root;
        if (this.root) this.root.setAttribute('viewBox', `0 0 ${WIDTH} ${HEIGHT}`);
    }

    /**
     * @param {Object[]} segments - Segments with world `at`
     * @param {Object} options
     * @param {Object} options.patterns - Pattern map for chunk lookups
     * @param {number} options.distance - World distance the strip covers
     * @param {number} options.distancePerLevel - For level boundary ticks
     */
    render(segments, { patterns, distance, distancePerLevel }) {
        if (!this.root) return;
        this.root.replaceChildren();
        const scaleX = WIDTH / distance;

        this.root.appendChild(svg('rect', { x: 0, y: GROUND_Y, width: WIDTH, height: HEIGHT - GROUND_Y, class: 'track-ground' }));

        for (let d = distancePerLevel; d < distance; d += distancePerLevel) {
            const x = d * scaleX;
            this.root.appendChild(svg('line', { x1: x, y1: 0, x2: x, y2: GROUND_Y, class: 'track-tick' }));
            const label = svg('text', { x: x + 3, y: 12, class: 'track-tick-label' });
            label.textContent = `L${Math.round(d / distancePerLevel) + 1}`;
            this.root.appendChild(label);
        }

        for (const segment of segments) {
            const entities = resolveSegmentEntities(segment, patterns);
            if (!entities) continue;
            for (const ent of entities) this._drawEntity(ent, (segment.at + ent.dx) * scaleX, scaleX);
        }
    }

    _drawEntity(ent, x, scaleX) {
        const y = GROUND_Y + (ent.dy || 0) * Y_SCALE;
        const width = Math.max(2, (ent.width || DEFAULT_FOOTPRINT[ent.type] || 40) * scaleX);

        if (isPlatform(ent.type)) {
            this.root.appendChild(svg('rect', {
                x, y: y - 2, width, height: 4,
                class: ent.type === 'crumbling_platform' ? 'track-platform track-crumbling' : 'track-platform'
            }));
        } else if (isGroundHazard(ent.type)) {
            const h = 10;
            this.root.appendChild(svg('polygon', {
                points: `${x},${GROUND_Y} ${x + width / 2},${GROUND_Y - h} ${x + width},${GROUND_Y}`,
                class: ent.type === GENERIC_HAZARD ? 'track-hazard' : 'track-hazard track-hazard-fixed'
            }));
        } else if (ent.type === 'item' || ent.type === 'bonus_portal') {
            // Pickups in gold; a bonus-room portal is the bigger dot
            this.root.appendChild(svg('circle', { cx: x, cy: y, r: ent.type === 'item' ? 3 : 5, class: 'track-item' }));
        } else if (ent.type === 'jump_pad') {
            this.root.appendChild(svg('rect', { x, y: GROUND_Y - 3, width, height: 3, class: 'track-jump-pad' }));
        }
    }
}
