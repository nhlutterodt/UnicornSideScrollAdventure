import { Storage } from '../systems/Storage.js';
import { createProfile, unwrapProfileData } from '../ProfileSchemas.js';

export const DEFAULT_PROFILE_ID = 'default';

/**
 * ProfileStore.js
 * Persistence for a set of named, versioned profiles plus the "active" profile
 * id. No DOM access. Shared by the character customizer and the Level Studio;
 * each passes its own storage keys, defaults, validator and schema version.
 */
export class ProfileStore {
    /**
     * @param {Object} options
     * @param {string} options.profilesKey - Storage key for the profiles map
     * @param {string} options.activeKey - Storage key for the active profile id
     * @param {Object} options.defaults - Default data for the 'default' profile
     * @param {number} options.schemaVersion - Schema version stamped on saved profiles
     * @param {Function} options.validate - (raw) => { data } validator
     * @param {string} [options.migratedDefaultName] - Display name given to an unversioned 'default' profile when it is upgraded
     * @param {Function} [options.migrateLegacy] - (storedProfiles) => void, runs before normalization to import legacy data
     * @param {Function} [options.onPersist] - (store) => void, runs after every persist()
     */
    constructor(options) {
        this.options = options;
        this.profiles = {};
        this.activeId = null;
    }

    /**
     * Load all profiles from storage, guaranteeing a 'default' profile and
     * upgrading any unversioned entries to the versioned format.
     */
    load() {
        const { profilesKey, activeKey, defaults, schemaVersion, validate, migrateLegacy } = this.options;
        const migratedDefaultName = this.options.migratedDefaultName || DEFAULT_PROFILE_ID;
        const stored = Storage.load(profilesKey, {});

        if (migrateLegacy) migrateLegacy(stored);

        if (!stored[DEFAULT_PROFILE_ID]) {
            stored[DEFAULT_PROFILE_ID] = createProfile(DEFAULT_PROFILE_ID, 'Default', defaults, schemaVersion);
        } else if (typeof stored[DEFAULT_PROFILE_ID] === 'object' && !stored[DEFAULT_PROFILE_ID].schemaVersion) {
            const result = validate(stored[DEFAULT_PROFILE_ID]);
            stored[DEFAULT_PROFILE_ID] = createProfile(DEFAULT_PROFILE_ID, migratedDefaultName, result.data, schemaVersion);
        }

        this.profiles = {};
        for (const [id, profile] of Object.entries(stored)) {
            if (profile && profile.schemaVersion) {
                this.profiles[id] = profile;
            } else {
                const result = validate(profile);
                this.profiles[id] = createProfile(id, id, result.data, schemaVersion);
            }
        }

        const activeId = Storage.load(activeKey, DEFAULT_PROFILE_ID);
        this.activeId = this.profiles[activeId] ? activeId : DEFAULT_PROFILE_ID;
    }

    /** Write all profiles and the active id to storage. */
    persist() {
        Storage.save(this.options.profilesKey, this.profiles);
        if (this.activeId) {
            Storage.save(this.options.activeKey, this.activeId);
        }
        if (this.options.onPersist) this.options.onPersist(this);
    }

    has(id) {
        return Boolean(id && this.profiles[id]);
    }

    /**
     * Validated data for a profile.
     * @param {string} id
     * @returns {Object}
     */
    getData(id) {
        return unwrapProfileData(this.profiles[id], this.options.validate, this.options.defaults);
    }

    /**
     * Validate `data` and store it under `id` (in memory; call persist() to save).
     * @param {string} id
     * @param {Object} data
     */
    put(id, data) {
        const result = this.options.validate(data);
        this.profiles[id] = createProfile(id, id, result.data, this.options.schemaVersion);
    }

    remove(id) {
        delete this.profiles[id];
    }

    /** Profile ids, alphabetical with 'default' first. */
    sortedIds() {
        return Object.keys(this.profiles).sort((a, b) => {
            if (a === DEFAULT_PROFILE_ID) return -1;
            if (b === DEFAULT_PROFILE_ID) return 1;
            return a.localeCompare(b);
        });
    }
}
