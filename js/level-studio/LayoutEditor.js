import { Dom } from '../utils/Dom.js';
import { randomSeed } from '../level/SeededRandom.js';
import { chunkSpan } from '../level/LevelEntities.js';
import { createDefaultLayout, validateLayout, GENERATOR_FIELDS } from '../level/LevelLayout.js';
import { resolveSegmentEntities } from '../level/LevelTrack.js';
import { createLevelRun, bakeProceduralSegments } from '../level/LevelRun.js';
import { TrackPreview } from './TrackPreview.js';

/**
 * level-studio/LayoutEditor.js
 * The Level Studio's level-design panel: layout mode (endless / procedural /
 * custom), seed, generator tuning, the custom segment list, "bake" (turn a
 * generated level into an editable custom one) and the track minimap.
 *
 * It owns no storage: every edit is validated with validateLayout and handed
 * to `onChange`, which the studio saves into the active level profile.
 */

/** World distance shown in the minimap and baked from a procedural level. */
export const PREVIEW_DISTANCE = 16000;

/** Ready-made inline chunks offered next to the patterns from patterns.json. */
export const QUICK_CHUNKS = Object.freeze({
    single_hazard: { label: 'Single hazard', entities: [{ type: 'hazard', dx: 0 }] },
    hazard_pair: { label: 'Hazard pair', entities: [{ type: 'hazard', dx: 0 }, { type: 'hazard', dx: 260 }] },
    platform_item: {
        label: 'Platform + item',
        entities: [{ type: 'hazard', dx: 40 }, { type: 'platform', dx: 0, dy: -140, width: 180 }, { type: 'item', dx: 70, dy: -190 }]
    },
    jump_pad_climb: {
        label: 'Jump pad climb',
        entities: [{ type: 'jump_pad', dx: 0 }, { type: 'platform', dx: 160, dy: -230, width: 200 }, { type: 'item', dx: 240, dy: -280 }]
    },
    crumble_bridge: {
        label: 'Crumbling bridge',
        entities: [{ type: 'hazard', dx: 60, width: 200 }, { type: 'crumbling_platform', dx: 0, dy: -110, width: 320 }]
    }
});

const MODE_HINTS = {
    endless: 'Endless: classic random spawning. Set a seed to make every run the same.',
    procedural: 'Procedural: a generated level that gets denser as you go. Same seed, same level.',
    custom: 'Custom: your own sequence of chunks, placed by distance.'
};

const clone = (value) => JSON.parse(JSON.stringify(value));

export class LayoutEditor {
    /**
     * @param {Object} options
     * @param {Object} options.content - { patterns, stages, distancePerLevel }
     * @param {Function} options.onChange - (layout) => void, called after every edit
     */
    constructor({ content, onChange }) {
        this.content = content;
        this.onChange = onChange;
        this.layout = createDefaultLayout();
        // Stable seed for previewing layouts that pick a new seed every run
        this.previewSeed = randomSeed();
        this.preview = new TrackPreview(Dom.get('trackPreview', true));

        this.el = {
            modeButtons: document.querySelectorAll('.layout-mode'),
            hint: Dom.get('layoutHint', true),
            seedInput: Dom.get('seedInput', true),
            newSeedBtn: Dom.get('newSeedBtn', true),
            clearSeedBtn: Dom.get('clearSeedBtn', true),
            proceduralPanel: Dom.get('proceduralPanel', true),
            customPanel: Dom.get('customPanel', true),
            bakeBtn: Dom.get('bakeBtn', true),
            chunkSelect: Dom.get('chunkSelect', true),
            gapInput: Dom.get('gapInput', true),
            addSegmentBtn: Dom.get('addSegmentBtn', true),
            segmentList: Dom.get('segmentList', true),
            afterEndSelect: Dom.get('afterEndSelect', true),
            previewNote: Dom.get('trackPreviewNote', true),
            sliders: document.querySelectorAll('[data-generator-field]')
        };

        this._populateChunkSelect();
        this._bindEvents();
    }

    /** Replace the edited layout (e.g. when a profile is loaded) without firing onChange. */
    setLayout(layout) {
        this.layout = this._validate(layout || createDefaultLayout());
        this.render();
    }

    getLayout() {
        return clone(this.layout);
    }

    _validate(raw) {
        return validateLayout(clone(raw), { knownChunks: Object.keys(this.content.patterns) }).data;
    }

    /** Validate, re-render and report an edit. */
    _commit(mutate) {
        const draft = clone(this.layout);
        mutate(draft);
        this.layout = this._validate(draft);
        this.render();
        this.onChange(this.getLayout());
    }

    _populateChunkSelect() {
        const select = this.el.chunkSelect;
        if (!select) return;
        select.replaceChildren();
        const addGroup = (label, options) => {
            const group = document.createElement('optgroup');
            group.label = label;
            options.forEach(([value, text]) => {
                const option = document.createElement('option');
                option.value = value;
                option.textContent = text;
                group.appendChild(option);
            });
            select.appendChild(group);
        };
        addGroup('Quick chunks', Object.entries(QUICK_CHUNKS).map(([id, c]) => [`quick:${id}`, c.label]));
        addGroup('Patterns', Object.keys(this.content.patterns).map(id => [`pattern:${id}`, id.replace(/_/g, ' ')]));
    }

    _bindEvents() {
        const { el } = this;
        el.modeButtons.forEach(btn => btn.addEventListener('click', () => {
            this._commit(l => { l.mode = btn.dataset.mode; });
        }));

        el.seedInput?.addEventListener('change', () => {
            this._commit(l => { l.seed = el.seedInput.value.trim() || null; });
        });
        el.newSeedBtn?.addEventListener('click', () => this._commit(l => { l.seed = randomSeed(); }));
        el.clearSeedBtn?.addEventListener('click', () => this._commit(l => { l.seed = null; }));

        el.sliders.forEach(input => input.addEventListener('input', () => {
            this._commit(l => { l.generator[input.dataset.generatorField] = Number(input.value); });
        }));

        el.bakeBtn?.addEventListener('click', () => this.bake());
        el.addSegmentBtn?.addEventListener('click', () => this.addSegment());
        el.afterEndSelect?.addEventListener('change', () => this._commit(l => { l.afterEnd = el.afterEndSelect.value; }));

        el.segmentList?.addEventListener('change', (e) => {
            const index = Number(e.target.dataset.index);
            if (!e.target.matches('.segment-at') || !Number.isInteger(index)) return;
            this._commit(l => { l.segments[index].at = Number(e.target.value); });
        });
        el.segmentList?.addEventListener('click', (e) => {
            const btn = e.target.closest('.segment-remove');
            if (!btn) return;
            this._commit(l => { l.segments.splice(Number(btn.dataset.index), 1); });
        });
    }

    /** World distance where the last custom segment ends (or where a new level starts). */
    _authoredEnd() {
        const { segments } = this.layout;
        if (segments.length === 0) return null;
        return segments.reduce((end, seg) => {
            const entities = resolveSegmentEntities(seg, this.content.patterns) || [];
            return Math.max(end, seg.at + chunkSpan(entities));
        }, 0);
    }

    /** Append the chunk chosen in the picker, `gap` px after the current last segment. */
    addSegment() {
        const choice = this.el.chunkSelect?.value || '';
        const gap = Math.max(0, Number(this.el.gapInput?.value) || 0);
        const [kind, id] = choice.split(':');
        const end = this._authoredEnd();
        const at = end === null ? this.layout.generator.startDistance : end + gap;

        let segment = null;
        if (kind === 'pattern' && this.content.patterns[id]) segment = { at, chunk: id };
        if (kind === 'quick' && QUICK_CHUNKS[id]) segment = { at, entities: clone(QUICK_CHUNKS[id].entities), label: QUICK_CHUNKS[id].label };
        if (!segment) return;

        this._commit(l => {
            l.mode = 'custom';
            l.segments.push(segment);
        });
    }

    /** Turn the procedural level currently previewed into editable custom segments. */
    bake() {
        const source = { ...this.layout, seed: this.layout.seed ?? this.previewSeed };
        const { seed, segments, weather } = bakeProceduralSegments(source, this.content, PREVIEW_DISTANCE);
        this._commit(l => {
            l.mode = 'custom';
            l.seed = seed;
            l.segments = segments;
            l.weather = weather;
        });
    }

    render() {
        const { el, layout } = this;
        el.modeButtons.forEach(btn => {
            const active = btn.dataset.mode === layout.mode;
            btn.classList.toggle('active', active);
            btn.setAttribute('aria-pressed', String(active));
        });
        if (el.hint) el.hint.textContent = MODE_HINTS[layout.mode];
        if (el.seedInput && document.activeElement !== el.seedInput) {
            el.seedInput.value = layout.seed === null ? '' : String(layout.seed);
        }
        Dom.toggleClass(el.proceduralPanel, 'is-hidden', layout.mode !== 'procedural');
        Dom.toggleClass(el.customPanel, 'is-hidden', layout.mode !== 'custom');

        el.sliders.forEach(input => {
            const field = input.dataset.generatorField;
            const spec = GENERATOR_FIELDS[field];
            if (!spec) return;
            input.min = String(spec.min);
            input.max = String(spec.max);
            input.value = String(layout.generator[field]);
            const output = document.querySelector(`output[for="${input.id}"]`);
            if (output) output.textContent = Number(layout.generator[field]).toFixed(2);
        });
        if (el.afterEndSelect) el.afterEndSelect.value = layout.afterEnd;

        this._renderSegmentList();
        this._renderPreview();
    }

    _renderSegmentList() {
        const list = this.el.segmentList;
        if (!list) return;
        list.replaceChildren();
        if (this.layout.segments.length === 0) {
            const empty = document.createElement('li');
            empty.className = 'segment-empty';
            empty.textContent = 'No segments yet: add a chunk, or bake a procedural level.';
            list.appendChild(empty);
            return;
        }
        this.layout.segments.forEach((seg, index) => {
            const row = document.createElement('li');
            row.className = 'segment-row';

            const at = document.createElement('input');
            at.type = 'number';
            at.min = '0';
            at.step = '50';
            at.value = String(seg.at);
            at.className = 'segment-at';
            at.dataset.index = String(index);
            at.setAttribute('aria-label', `Segment ${index + 1} distance`);

            const name = document.createElement('span');
            name.className = 'segment-name';
            name.textContent = seg.chunk
                ? seg.chunk.replace(/_/g, ' ')
                : (seg.label || [...new Set(seg.entities.map(e => e.type.replace(/_/g, ' ')))].join(' + '));

            const remove = document.createElement('button');
            remove.type = 'button';
            remove.className = 'segment-remove';
            remove.dataset.index = String(index);
            remove.textContent = '✕';
            remove.setAttribute('aria-label', `Remove segment ${index + 1}`);

            row.append(at, name, remove);
            list.appendChild(row);
        });
    }

    _renderPreview() {
        const { layout, content } = this;
        const seed = layout.seed ?? this.previewSeed;
        const run = createLevelRun(layout, content, seed);
        const segments = run.track ? run.track.due(PREVIEW_DISTANCE) : [];

        this.preview.render(segments, {
            patterns: content.patterns,
            distance: PREVIEW_DISTANCE,
            distancePerLevel: content.distancePerLevel
        });

        if (this.el.previewNote) {
            let note;
            if (run.mode === 'endless') note = 'Endless levels are random as you play; there is no fixed track to show.';
            else if (layout.seed === null) note = `Preview with seed ${seed}. With no seed set, each run is different.`;
            else note = `Seed ${seed}: ${segments.length} segments in the first ${PREVIEW_DISTANCE} px.`;
            this.el.previewNote.textContent = note;
        }
    }
}
