import { Storage } from '../systems/Storage.js';
import { logger } from '../utils/Logger.js';
import { createProfile } from '../ProfileSchemas.js';

export const DEFAULT_PROFILE_ID = 'default';
export const MAX_PROFILE_NAME_LENGTH = 40;

// Profile ids are used as object keys, so these names would hit Object.prototype.
const RESERVED_IDS = new Set(['__proto__', 'constructor', 'prototype']);

const isPlainObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
const isUsableId = (id) => typeof id === 'string' && id.length > 0 && !RESERVED_IDS.has(id);

/**
 * Checks a profile name typed by the user.
 * @param {string} name
 * @returns {string|null} A message to show the user, or null if the name is fine
 */
export function validateProfileName(name) {
    if (typeof name !== 'string' || name.trim().length === 0) return 'Please enter a profile name';
    if (name.length > MAX_PROFILE_NAME_LENGTH) {
        return `Profile names can be at most ${MAX_PROFILE_NAME_LENGTH} characters`;
    }
    if (RESERVED_IDS.has(name)) return `"${name}" cannot be used as a profile name`;
    return null;
}

/**
 * Validated data of one stored profile. Accepts both the versioned format
 * ({ schemaVersion, data }) and the legacy format (the raw data itself).
 * @param {*} profile - Whatever was stored
 * @param {Function} validate - (raw) => { data }
 * @returns {Object} Validated data (defaults for anything unusable)
 */
export function readProfileData(profile, validate) {
    const raw = isPlainObject(profile) && profile.schemaVersion ? profile.data : profile;
    return validate(raw).data;
}

/**
 * Reads the active profile's validated data straight from storage. This is
 * what the game runtime uses (PlayerFactory, LevelSystem): it never writes,
 * and it survives corrupt storage.
 * Falls back from the active id to 'default', then to any stored profile.
 * @param {Object} options
 * @param {string} options.profilesKey
 * @param {string} options.activeKey
 * @param {Function} options.validate - (raw) => { data }
 * @returns {{ id: string, data: Object }|null} null when no profile is stored
 */
export function loadActiveProfileData({ profilesKey, activeKey, validate }) {
    const profiles = Storage.load(profilesKey, null);
    if (!isPlainObject(profiles)) return null;

    const activeId = Storage.load(activeKey, DEFAULT_PROFILE_ID);
    const candidates = [activeId, DEFAULT_PROFILE_ID, ...Object.keys(profiles)];
    const id = candidates.find(key => isUsableId(key) && hasOwn(profiles, key) && isPlainObject(profiles[key]));
    if (id === undefined) return null;

    if (id !== activeId) {
        logger.warn('ProfileStore', `Active profile not found in "${profilesKey}", using "${id}"`);
    }
    return { id, data: readProfileData(profiles[id], validate) };
}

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
        let stored = Storage.load(profilesKey, {});

        // Anything but a map of profiles is corrupt: start again from defaults
        // rather than failing to open the editor.
        if (!isPlainObject(stored)) {
            logger.warn('ProfileStore', `Stored "${profilesKey}" is not a profile map, starting from defaults`);
            stored = {};
        }

        if (migrateLegacy) migrateLegacy(stored);

        if (!stored[DEFAULT_PROFILE_ID]) {
            stored[DEFAULT_PROFILE_ID] = createProfile(DEFAULT_PROFILE_ID, 'Default', defaults, schemaVersion);
        } else if (isPlainObject(stored[DEFAULT_PROFILE_ID]) && !stored[DEFAULT_PROFILE_ID].schemaVersion) {
            const result = validate(stored[DEFAULT_PROFILE_ID]);
            stored[DEFAULT_PROFILE_ID] = createProfile(DEFAULT_PROFILE_ID, migratedDefaultName, result.data, schemaVersion);
        }

        this.profiles = {};
        for (const [id, profile] of Object.entries(stored)) {
            if (!isUsableId(id)) continue;
            if (isPlainObject(profile) && profile.schemaVersion) {
                this.profiles[id] = profile;
            } else {
                // Legacy (raw data) or broken entry: keep what validates, default the rest
                const result = validate(profile);
                this.profiles[id] = createProfile(id, id, result.data, schemaVersion);
            }
        }

        const activeId = Storage.load(activeKey, DEFAULT_PROFILE_ID);
        this.activeId = this.has(activeId) ? activeId : DEFAULT_PROFILE_ID;
    }

    /**
     * Write all profiles and the active id to storage.
     * @returns {boolean} false if storage refused the write (unavailable or full)
     */
    persist() {
        let saved = Storage.save(this.options.profilesKey, this.profiles);
        if (this.activeId) {
            saved = Storage.save(this.options.activeKey, this.activeId) && saved;
        }
        if (this.options.onPersist) this.options.onPersist(this);
        if (!saved) logger.warn('ProfileStore', `Could not save "${this.options.profilesKey}"`);
        return saved;
    }

    has(id) {
        return isUsableId(id) && hasOwn(this.profiles, id);
    }

    /**
     * Validated data for a profile (defaults if the id is unknown).
     * @param {string} id
     * @returns {Object}
     */
    getData(id) {
        return readProfileData(this.has(id) ? this.profiles[id] : null, this.options.validate);
    }

    /**
     * Validate `data` and store it under `id` (in memory; call persist() to save).
     * @param {string} id
     * @param {Object} data
     */
    put(id, data) {
        if (!isUsableId(id)) return;
        const result = this.options.validate(data);
        this.profiles[id] = createProfile(id, id, result.data, this.options.schemaVersion);
    }

    remove(id) {
        if (this.has(id)) delete this.profiles[id];
    }

    /** Put the built-in 'default' profile back to its factory data (in memory). */
    resetDefault() {
        this.put(DEFAULT_PROFILE_ID, this.options.defaults);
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
