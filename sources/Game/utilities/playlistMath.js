// Playlist math — pure functions for the F6 自选歌单 feature.
//
// No DOM / Howler / Game imports so `node --test` can exercise every branch.
// The module owns four questions:
//   1. isPlayable(entry)            — can this entry be handed to Howler now?
//   2. normalizeEntries(raw)       — keep only playable entries, order preserved
//   3. resolveNextIndex(...)       — which index comes next (shuffle / repeat)
//   4. sanitizeCustomEntries(raw)  — clean locally-imported metadata

export const REPEAT_MODES = Object.freeze(['off', 'all', 'one'])

// Fields that exist only for the current browser session and must never be
// written to storage. Audio.persistCustomEntries() projects them away.
export const CUSTOM_ENTRY_NON_PERSISTED = Object.freeze(['objectUrl'])

const trimString = (value) =>
{
    return typeof value === 'string' ? value.trim() : ''
}

const hasPlayableSource = (entry) =>
{
    const source = entry.path ?? entry.objectUrl
    return typeof source === 'string' && source.length > 0
}

/**
 * An entry is playable when it is an object, not flagged unavailable,
 * not waiting for a re-import and has a path (built-in) or object URL
 * (local import). `broken` entries are mirrored onto `available:false` by
 * Audio at runtime, so a single flag drives both.
 */
export function isPlayable(entry)
{
    if(!entry || typeof entry !== 'object' || Array.isArray(entry))
        return false
    if(entry.available === false)
        return false
    if(entry.needsReimport === true)
        return false
    return hasPlayableSource(entry)
}

/**
 * Filter a raw list down to playable entries, preserving order.
 * Returns shallow copies with `available:true` normalised, so callers cannot
 * mutate the input through the result.
 */
export function normalizeEntries(raw)
{
    if(!Array.isArray(raw))
        return []

    const result = []
    for(const entry of raw)
    {
        if(!isPlayable(entry))
            continue
        result.push({ ...entry, available: true })
    }
    return result
}

/**
 * Resolve the next playlist index.
 *
 * @param {Array}  entries   full playlist (unplayable entries allowed)
 * @param {number} current   current index, -1 / null / undefined when none
 * @param {object} [options]
 * @param {boolean} [options.shuffle=false]  pick a random other playable index
 * @param {'off'|'all'|'one'} [options.repeat='off']
 *   - off:  stop (-1) after the last playable entry
 *   - all:  wrap around and keep cycling (legacy Audio behaviour)
 *   - one:  repeat the current entry
 * @returns {number} next index, or -1 when nothing is playable / playback should stop
 */
export function resolveNextIndex(entries, current = -1, options = {})
{
    const repeat = REPEAT_MODES.includes(options.repeat) ? options.repeat : 'off'
    const shuffle = options.shuffle === true

    if(!Array.isArray(entries) || entries.length === 0)
        return -1

    const playable = []
    for(let index = 0; index < entries.length; index++)
    {
        if(isPlayable(entries[index]))
            playable.push(index)
    }

    if(playable.length === 0)
        return -1
    if(playable.length === 1)
        return playable[0]

    const currentIndex = Number.isInteger(current) ? current : -1
    const currentIsPlayable = currentIndex >= 0 && isPlayable(entries[currentIndex])

    if(repeat === 'one' && currentIsPlayable)
        return currentIndex

    if(shuffle)
    {
        const pool = currentIsPlayable ? playable.filter(index => index !== currentIndex) : playable
        const candidates = pool.length > 0 ? pool : playable
        return candidates[Math.floor(Math.random() * candidates.length)]
    }

    // Sequential: start at the first playable entry when there is no valid cursor.
    const cursor = playable.indexOf(currentIndex)
    let position = cursor === -1 ? 0 : cursor + 1

    if(position >= playable.length)
    {
        if(repeat === 'all')
            position = 0
        else
            return -1
    }

    return playable[position]
}

/**
 * Clean locally-imported entries coming from storage or UI input.
 *
 * Kept shape: { id, title, artist, sourceKey, objectUrl?, format? }.
 * - title must be a non-empty string (artist defaults to '')
 * - sourceKey is required; id is derived as `custom:<sourceKey>` when absent
 * - unknown fields are dropped (objectUrl kept only when a non-empty string)
 * - order is preserved, invalid rows are skipped
 */
export function sanitizeCustomEntries(raw)
{
    if(!Array.isArray(raw))
        return []

    const result = []
    for(const item of raw)
    {
        if(!item || typeof item !== 'object' || Array.isArray(item))
            continue

        const title = trimString(item.title ?? '')
        if(!title)
            continue

        const sourceKey = trimString(item.sourceKey)
        if(!sourceKey)
            continue

        let id = trimString(item.id)
        if(!id)
            id = `custom:${sourceKey}`

        const entry = {
            id,
            title,
            artist: trimString(item.artist ?? ''),
            sourceKey,
        }

        const objectUrl = trimString(item.objectUrl)
        if(objectUrl)
            entry.objectUrl = objectUrl

        const format = trimString(item.format)
        if(format)
            entry.format = format

        result.push(entry)
    }
    return result
}
