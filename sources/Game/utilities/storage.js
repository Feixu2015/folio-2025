// Versioned localStorage wrapper for gameplay features.
//
// Goals (task G1, docs/plans/2027-01-02-gameplay-features/task-book.md):
// - one namespace prefix so feature keys never collide with legacy bare keys
//   ('soundToggle', 'timePlayed', 'achievements', ...);
// - every value is stored as `{ v: <version>, data: <value> }` so future schema
//   changes can be migrated instead of silently dropping player progress;
// - corrupt JSON must fall back to the caller's default instead of throwing
//   (see Achievements.js:69-75, where a single damaged key kills the read).
//
// Pure logic only: no DOM / WebGL imports. The localStorage backend is
// resolved lazily on each call and can be injected for unit tests.

const DEFAULT_PREFIX = 'folio:'
const DEFAULT_VERSION = 1

export class Storage
{
    /**
     * @param {object} [options]
     * @param {string} [options.prefix='folio:']      namespace prepended to every key
     * @param {number} [options.version=1]            current schema version written by set()
     * @param {object} [options.backend=null]         injected getItem/setItem/removeItem store
     * @param {Function} [options.migrate=null]       hook: (fromVersion, data) => migratedData
     */
    constructor(options = {})
    {
        this.prefix = options.prefix ?? DEFAULT_PREFIX
        this.version = options.version ?? DEFAULT_VERSION
        this.backend = options.backend ?? null
        this.migrate = typeof options.migrate === 'function' ? options.migrate : null
    }

    // Resolve the store lazily: module import stays safe in node / SSR, and a
    // backend installed on globalThis after import is still picked up.
    getStore()
    {
        if(this.backend)
            return this.backend

        const globals = globalThis
        if(globals && typeof globals.localStorage !== 'undefined' && globals.localStorage)
            return globals.localStorage

        return null
    }

    fullKey(key)
    {
        if(typeof key !== 'string' || key.length === 0)
            throw new TypeError('Storage: key must be a non-empty string')

        return key.startsWith(this.prefix) ? key : `${this.prefix}${key}`
    }

    // Split the envelope. Unversioned raw values (no `{ v, data }` shape) are
    // treated as version 0 so migrate() can upgrade them.
    unwrap(raw)
    {
        const parsed = JSON.parse(raw)

        if(parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
            && Object.prototype.hasOwnProperty.call(parsed, 'v')
            && Object.prototype.hasOwnProperty.call(parsed, 'data'))
        {
            return { version: Number(parsed.v) || 0, data: parsed.data }
        }

        return { version: 0, data: parsed }
    }

    get(key, fallback = null)
    {
        const store = this.getStore()
        if(!store)
            return fallback

        let raw = null
        try
        {
            raw = store.getItem(this.fullKey(key))
        }
        catch(error)
        {
            return fallback
        }

        if(raw === null || raw === undefined)
            return fallback

        let entry
        try
        {
            entry = this.unwrap(raw)
        }
        catch(error)
        {
            // Damaged payload: never throw into gameplay code, just fall back.
            return fallback
        }

        let data = entry.data

        if(this.migrate && entry.version < this.version)
        {
            try
            {
                data = this.migrate(entry.version, data)
            }
            catch(error)
            {
                return fallback
            }

            // Persist the upgraded envelope so the next read skips migration.
            try
            {
                store.setItem(this.fullKey(key), JSON.stringify({ v: this.version, data }))
            }
            catch(error)
            {
                // Write failures (quota, privacy mode) must not break reads.
            }
        }

        return data
    }

    set(key, value)
    {
        const store = this.getStore()
        if(!store)
            return false

        try
        {
            store.setItem(this.fullKey(key), JSON.stringify({ v: this.version, data: value }))
            return true
        }
        catch(error)
        {
            return false
        }
    }

    remove(key)
    {
        const store = this.getStore()
        if(!store)
            return false

        try
        {
            store.removeItem(this.fullKey(key))
            return true
        }
        catch(error)
        {
            return false
        }
    }
}

// Shared instance used by Game and feature modules. Construction touches no DOM.
export const storage = new Storage()

export default storage
