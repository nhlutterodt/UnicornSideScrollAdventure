import { DEFAULT_PROFILE_ID } from './ProfileStore.js';
import { ProfilePanel } from './ProfilePanel.js';
import { flashButton } from '../utils/ButtonFeedback.js';

/**
 * ProfileController.js
 * The profile workflow shared by the customizer pages: wires a ProfileStore
 * to a ProfilePanel and to an editor, and implements save / save-as / load /
 * delete / reset / auto-save. The editor only has to read and apply its data.
 */
export class ProfileController {
    /**
     * @param {Object} options
     * @param {import('./ProfileStore.js').ProfileStore} options.store
     * @param {HTMLElement|null} options.container - Where the profile panel is inserted
     * @param {string} [options.idPrefix] - Element id prefix for the panel
     * @param {Object} options.editor
     * @param {Function} options.editor.getData - () => current editor data
     * @param {Function} options.editor.applyData - (data) => void, show data in the editor
     * @param {Function} [options.editor.onProfileSaved] - () => void, feedback after Save As
     * @param {Object} [options.confirmText] - { reset } confirmation prompt overrides
     */
    constructor({ store, container, idPrefix, editor, confirmText = {} }) {
        this.store = store;
        this.editor = editor;
        this.confirmText = { reset: 'Reset to default?', ...confirmText };

        this.store.load();
        this.panel = new ProfilePanel({
            container,
            idPrefix,
            handlers: {
                onSaveAs: () => this.saveAs(),
                onLoad: () => this.loadSelected(),
                onDelete: () => this.deleteSelected(),
                onReset: () => this.resetToDefault()
            }
        });
        this.refreshList();
    }

    get activeId() {
        return this.store.activeId;
    }

    /** Apply the active profile (falling back to 'default') to the editor and panel. */
    loadActive() {
        if (!this.store.has(this.store.activeId)) {
            this.store.activeId = DEFAULT_PROFILE_ID;
        }
        this._show(this.store.activeId);
        this.panel.setSelected(this.store.activeId);
    }

    /**
     * Save the editor's current data into the active profile.
     * @returns {boolean} true if there was an active profile to save to
     */
    saveActive() {
        if (!this.store.activeId) return false;
        this.store.put(this.store.activeId, this.editor.getData());
        this.store.persist();
        return true;
    }

    /** Save the editor's current data as a new (or overwritten) named profile. */
    saveAs() {
        const name = this.panel.getName();
        if (!name) {
            alert('Please enter a profile name');
            return;
        }

        if (this.store.has(name) && !confirm(`Profile "${name}" already exists. Overwrite?`)) {
            return;
        }

        this.store.put(name, this.editor.getData());
        this.store.activeId = name;
        this.store.persist();

        this.refreshList();
        this.panel.setSelected(name);
        this.panel.setName(name);

        if (this.editor.onProfileSaved) this.editor.onProfileSaved();
    }

    /** Make the profile selected in the dropdown active and show it. */
    loadSelected() {
        const selectedId = this.panel.getSelected();
        if (!this.store.has(selectedId)) return;

        this.store.activeId = selectedId;
        this._show(selectedId);
        this.store.persist();

        flashButton(this.panel.loadBtn, 'Loaded!', { restoreText: 'Load' });
    }

    /** Delete the profile selected in the dropdown ('default' is protected). */
    deleteSelected() {
        if (!this.panel.list) return;

        const selectedId = this.panel.getSelected();
        if (!selectedId) {
            alert('Please select a profile to delete');
            return;
        }

        if (selectedId === DEFAULT_PROFILE_ID) {
            alert('Cannot delete the default profile');
            return;
        }

        if (!confirm(`Delete profile "${selectedId}"?`)) return;

        this.store.remove(selectedId);

        // If we deleted the active profile, switch to default
        if (this.store.activeId === selectedId) {
            this.store.activeId = DEFAULT_PROFILE_ID;
            this._show(DEFAULT_PROFILE_ID);
        }

        this.store.persist();
        this.refreshList();

        flashButton(this.panel.deleteBtn, 'Deleted!', { restoreText: 'Delete' });
    }

    /** Switch back to the 'default' profile. */
    resetToDefault() {
        if (!confirm(this.confirmText.reset)) return;

        this.store.activeId = DEFAULT_PROFILE_ID;
        this._show(DEFAULT_PROFILE_ID);
        this.store.persist();
        this.panel.setSelected(DEFAULT_PROFILE_ID);

        flashButton(this.panel.resetBtn, 'Reset!', { restoreText: 'Reset to Default' });
    }

    /** Re-render the profile dropdown from the store. */
    refreshList() {
        this.panel.setProfiles(this.store.sortedIds());
    }

    _show(id) {
        this.editor.applyData(this.store.getData(id));
        this.panel.setName(id);
    }
}
