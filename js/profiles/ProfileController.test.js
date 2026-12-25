import { jest } from '@jest/globals';
import { ProfileController } from './ProfileController.js';
import { ProfileStore, DEFAULT_PROFILE_ID } from './ProfileStore.js';
import { Storage } from '../systems/Storage.js';
import {
    CHARACTER_DEFAULTS,
    CHARACTER_PROFILE_KEYS,
    CHARACTER_SCHEMA_VERSION,
    validateCharacterData
} from '../ProfileSchemas.js';

const SPARKLE = { body: 'blue', mane: 'cyan', accessory: 'crown', trail: 'glitter' };

/** A controller wired to a minimal editor whose data is `editor.data`. */
function createController() {
    document.body.innerHTML = '<section class="controls-section"></section>';
    const editor = {
        data: { ...CHARACTER_DEFAULTS },
        getData: () => editor.data,
        applyData: jest.fn((data) => { editor.data = { ...data }; }),
        onProfileSaved: jest.fn()
    };
    const controller = new ProfileController({
        store: new ProfileStore({
            ...CHARACTER_PROFILE_KEYS,
            defaults: CHARACTER_DEFAULTS,
            schemaVersion: CHARACTER_SCHEMA_VERSION,
            validate: validateCharacterData
        }),
        container: document.querySelector('.controls-section'),
        editor
    });
    controller.loadActive();
    return { controller, editor };
}

function saveAs(controller, editor, name, data) {
    editor.data = { ...data };
    controller.panel.setName(name);
    controller.saveAs();
}

describe('ProfileController', () => {
    beforeEach(() => {
        Storage.clear();
        window.alert = jest.fn();
        window.confirm = jest.fn(() => true);
    });

    test('the panel inputs have labels bound to them', () => {
        const { controller } = createController();

        expect(document.querySelector(`label[for="${controller.panel.nameInput.id}"]`)).not.toBeNull();
        expect(document.querySelector(`label[for="${controller.panel.list.id}"]`)).not.toBeNull();
    });

    test('Save As stores the editor data, makes it active and survives a reload', () => {
        const { controller, editor } = createController();
        saveAs(controller, editor, 'Sparkle', SPARKLE);

        expect(editor.onProfileSaved).toHaveBeenCalled();
        expect(controller.activeId).toBe('Sparkle');
        expect(controller.panel.getSelected()).toBe('Sparkle');

        const reloaded = createController();
        expect(reloaded.controller.activeId).toBe('Sparkle');
        expect(reloaded.editor.data).toEqual(SPARKLE);
    });

    test.each([
        ['empty', '   '],
        ['reserved', '__proto__'],
        ['too long', 'x'.repeat(41)]
    ])('Save As refuses a name that is %s', (_label, name) => {
        const { controller, editor } = createController();
        saveAs(controller, editor, name, SPARKLE);

        expect(window.alert).toHaveBeenCalled();
        expect(editor.onProfileSaved).not.toHaveBeenCalled();
        expect(controller.store.sortedIds()).toEqual([DEFAULT_PROFILE_ID]);
    });

    test('Save As tells the user when storage refuses the write', () => {
        const { controller, editor } = createController();
        const save = jest.spyOn(Storage, 'save').mockReturnValue(false);

        saveAs(controller, editor, 'Sparkle', SPARKLE);

        expect(window.alert).toHaveBeenCalledWith(expect.stringContaining('Could not save'));
        expect(editor.onProfileSaved).not.toHaveBeenCalled();
        save.mockRestore();
    });

    test('saveActive() reports whether the write reached storage', () => {
        const { controller } = createController();
        expect(controller.saveActive()).toBe(true);

        const save = jest.spyOn(Storage, 'save').mockReturnValue(false);
        expect(controller.saveActive()).toBe(false);
        save.mockRestore();
    });

    test('deleting the active profile falls back to default and shows it', () => {
        const { controller, editor } = createController();
        saveAs(controller, editor, 'Sparkle', SPARKLE);

        controller.panel.setSelected('Sparkle');
        controller.deleteSelected();

        expect(controller.activeId).toBe(DEFAULT_PROFILE_ID);
        expect(controller.store.has('Sparkle')).toBe(false);
        expect(editor.data).toEqual(CHARACTER_DEFAULTS);
        expect(createController().controller.activeId).toBe(DEFAULT_PROFILE_ID);
    });

    test('the default profile cannot be deleted', () => {
        const { controller } = createController();
        controller.panel.setSelected(DEFAULT_PROFILE_ID);
        controller.deleteSelected();

        expect(window.alert).toHaveBeenCalled();
        expect(controller.store.has(DEFAULT_PROFILE_ID)).toBe(true);
    });

    test('Reset to Default restores factory data even after the default profile was edited', () => {
        const { controller, editor } = createController();
        saveAs(controller, editor, 'Sparkle', SPARKLE);

        // Edit the default profile itself (edits auto-save into the active profile)
        controller.panel.setSelected(DEFAULT_PROFILE_ID);
        controller.loadSelected();
        editor.data = { ...SPARKLE, body: 'peach' };
        controller.saveActive();

        controller.resetToDefault();

        expect(controller.activeId).toBe(DEFAULT_PROFILE_ID);
        expect(editor.data).toEqual(CHARACTER_DEFAULTS);
        expect(controller.store.getData('Sparkle')).toEqual(SPARKLE);

        const reloaded = createController();
        expect(reloaded.editor.data).toEqual(CHARACTER_DEFAULTS);
    });

    test('Reset to Default does nothing when the user cancels', () => {
        const { controller, editor } = createController();
        saveAs(controller, editor, 'Sparkle', SPARKLE);
        window.confirm = jest.fn(() => false);

        controller.resetToDefault();

        expect(controller.activeId).toBe('Sparkle');
    });
});
