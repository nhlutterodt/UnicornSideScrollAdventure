import { Dom } from '../utils/Dom.js';
import { MAX_PROFILE_NAME_LENGTH } from './ProfileStore.js';

/**
 * ProfilePanel.js
 * The profile-management widget (name input, profile dropdown and
 * Save As / Load / Delete / Reset buttons). Pure view: it builds the DOM,
 * reports clicks through callbacks, and lets the caller set its values.
 */
export class ProfilePanel {
    /**
     * @param {Object} options
     * @param {HTMLElement|null} options.container - Section to insert the panel into
     * @param {string} [options.idPrefix=''] - Prefix for element ids (e.g. 'level' -> 'levelProfileList')
     * @param {Object} options.handlers - { onSaveAs, onLoad, onDelete, onReset }
     */
    constructor({ container, idPrefix = '', handlers }) {
        this.nameInput = null;
        this.list = null;
        this.saveAsBtn = null;
        this.loadBtn = null;
        this.deleteBtn = null;
        this.resetBtn = null;

        if (!container) return;
        this._build(container, idPrefix);
        this._bind(handlers);
    }

    _build(container, idPrefix) {
        const id = (name) => (idPrefix ? idPrefix + name.charAt(0).toUpperCase() + name.slice(1) : name);

        const panel = Dom.create('div', 'profile-management');
        panel.innerHTML = `
            <div class="control-group">
                <label class="control-label" for="${id('profileNameInput')}">Profile Name</label>
                <input type="text" id="${id('profileNameInput')}" placeholder="Enter profile name" maxlength="${MAX_PROFILE_NAME_LENGTH}" />
            </div>
            <div class="control-group">
                <label class="control-label" for="${id('profileList')}">Profiles</label>
                <select id="${id('profileList')}"></select>
            </div>
            <div class="action-bar profile-actions">
                <button type="button" class="btn-magic btn-secondary" id="${id('saveAsBtn')}">Save As</button>
                <button type="button" class="btn-magic" id="${id('loadBtn')}">Load</button>
                <button type="button" class="btn-magic btn-warning" id="${id('deleteBtn')}">Delete</button>
                <button type="button" class="btn-magic" id="${id('resetBtn')}">Reset to Default</button>
            </div>
        `;

        // Insert after the existing action bar
        const existingActionBar = container.querySelector('.action-bar');
        if (existingActionBar) {
            container.insertBefore(panel, existingActionBar.nextSibling);
        } else {
            container.appendChild(panel);
        }

        this.nameInput = Dom.get(id('profileNameInput'));
        this.list = Dom.get(id('profileList'));
        this.saveAsBtn = Dom.get(id('saveAsBtn'));
        this.loadBtn = Dom.get(id('loadBtn'));
        this.deleteBtn = Dom.get(id('deleteBtn'));
        this.resetBtn = Dom.get(id('resetBtn'));
    }

    _bind({ onSaveAs, onLoad, onDelete, onReset }) {
        if (this.nameInput) {
            this.nameInput.addEventListener('keypress', (e) => {
                if (e.key === 'Enter') onSaveAs();
            });
        }
        if (this.saveAsBtn) this.saveAsBtn.addEventListener('click', () => onSaveAs());
        if (this.loadBtn) this.loadBtn.addEventListener('click', () => onLoad());
        if (this.deleteBtn) this.deleteBtn.addEventListener('click', () => onDelete());
        if (this.resetBtn) this.resetBtn.addEventListener('click', () => onReset());
    }

    /** @returns {string} Trimmed contents of the name input */
    getName() {
        return this.nameInput ? this.nameInput.value.trim() : '';
    }

    setName(name) {
        if (this.nameInput) this.nameInput.value = name;
    }

    /** @returns {string|null} Selected profile id, or null if there is no list */
    getSelected() {
        return this.list ? this.list.value : null;
    }

    setSelected(id) {
        if (this.list) this.list.value = id;
    }

    /** @param {string[]} ids - Profile ids in display order */
    setProfiles(ids) {
        if (!this.list) return;
        this.list.innerHTML = '';
        ids.forEach(id => {
            const option = Dom.create('option');
            option.value = id;
            option.textContent = id;
            this.list.appendChild(option);
        });
    }
}
