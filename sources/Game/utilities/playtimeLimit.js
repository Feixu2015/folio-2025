// Playtime limit state machine — task F5 (kid mode / anti-addiction).
//
// Pure logic only: no DOM / WebGL imports, importable in plain node for unit
// tests. KidMode.js owns the game wiring (inputs filters, player lock, overlay);
// this module only knows about time, thresholds and persistence.
//
// Timing model
// ------------
// The clock counts *active* play milliseconds with an accumulator: every
// advance(clock, dtMs) adds dtMs to accumulatedMs while RUNNING and not paused.
// Wall-clock timestamps (sessionStartMs / lockUntilMs) use epoch milliseconds
// (Date.now()) so a session survives a page reload; they are never derived from
// game.ticker.elapsed, which restarts at zero on every load.
//
// States: IDLE -> RUNNING -> LOCKED -> COOLDOWN -> RUNNING (fresh session)
// Events returned by advance(): 'none' | 'locked' | 'cooldownDone'
//
// Pause policy: only LOCKED/COOLDOWN stop the countdown by themselves (no play
// is happening). pause()/resume() exist for optional stricter policies (page
// hidden, settings menu open) and default to "not paused" — see KidMode.

export const PLAYTIME_VERSION = 1

export const PLAYTIME_STATE = Object.freeze({
    IDLE: 'IDLE',
    RUNNING: 'RUNNING',
    LOCKED: 'LOCKED',
    COOLDOWN: 'COOLDOWN',
})

export const PLAYTIME_EVENT = Object.freeze({
    NONE: 'none',
    LOCKED: 'locked',
    COOLDOWN_DONE: 'cooldownDone',
})

// Task book D3: 10 minutes per session, 5 minutes cooldown. Default OFF:
// parents opt in from the Options page, so a fresh installation never locks
// the player out. An absent / null / undefined master switch is always OFF.
export const DEFAULT_PLAYTIME_CONFIG = Object.freeze({
    limitMs: 10 * 60 * 1000,
    coolMs: 5 * 60 * 1000,
    enabled: false,
})

/**
 * Resolve the master switch from a raw stored value. Absent values
 * (undefined / null) fall back to the default (OFF); anything else is
 * coerced with Boolean(). Exported so KidMode's constructor and storage read
 * share one definition of "off by default".
 *
 * @param {*} value raw stored value
 * @returns {boolean}
 */
export function resolveEnabled(value)
{
    if(value === undefined || value === null)
        return DEFAULT_PLAYTIME_CONFIG.enabled

    return Boolean(value)
}

const isFiniteNumber = (value) => typeof value === 'number' && Number.isFinite(value)

/**
 * Validate + normalize a config object.
 *
 * @param {object} [config]
 * @param {number} [config.limitMs=600000] session budget, must be > 0
 * @param {number} [config.coolMs=300000]   cooldown after lock, must be >= 0
 * @param {boolean} [config.enabled=false]   master switch (absent = off)
 * @returns {{limitMs:number, coolMs:number, enabled:boolean}}
 * @throws {RangeError} when limitMs/coolMs are not usable numbers
 */
export function validateConfig(config = {})
{
    const source = config && typeof config === 'object' ? config : {}

    const limitMs = source.limitMs === undefined ? DEFAULT_PLAYTIME_CONFIG.limitMs : source.limitMs
    const coolMs = source.coolMs === undefined ? DEFAULT_PLAYTIME_CONFIG.coolMs : source.coolMs

    if(!isFiniteNumber(limitMs) || limitMs <= 0)
        throw new RangeError(`playtimeLimit: limitMs must be a positive number, got ${limitMs}`)

    if(!isFiniteNumber(coolMs) || coolMs < 0)
        throw new RangeError(`playtimeLimit: coolMs must be a number >= 0, got ${coolMs}`)

    return {
        limitMs,
        coolMs,
        enabled: source.enabled === undefined ? DEFAULT_PLAYTIME_CONFIG.enabled : Boolean(source.enabled),
    }
}

const normalizeTimestamp = (value, fallback = 0) => isFiniteNumber(value) ? value : fallback

/**
 * Create a fresh session clock.
 *
 * @param {number} nowMs epoch ms used as session start reference
 * @param {object} [config] validated or raw config ({ limitMs, coolMs })
 */
export function createSessionClock(nowMs, config = {})
{
    const normalized = validateConfig(config)
    const now = normalizeTimestamp(nowMs, 0)

    return {
        v: PLAYTIME_VERSION,
        state: PLAYTIME_STATE.IDLE,
        sessionStartMs: now,
        accumulatedMs: 0,
        lockUntilMs: null,
        lockedFlag: false,
        paused: false,
        lastNowMs: now,
        limitMs: normalized.limitMs,
        coolMs: normalized.coolMs,
    }
}

/**
 * Advance the clock by dtMs and return the transition event.
 *
 * @param {object} clock
 * @param {number} dtMs elapsed active-play milliseconds (>= 0)
 * @param {number} [nowMs] epoch ms; defaults to clock.lastNowMs + dtMs
 * @returns {'none'|'locked'|'cooldownDone'}
 */
export function advance(clock, dtMs, nowMs = null)
{
    if(!clock || typeof clock !== 'object')
        return PLAYTIME_EVENT.NONE

    const dt = isFiniteNumber(dtMs) && dtMs > 0 ? dtMs : 0
    const now = normalizeTimestamp(nowMs, clock.lastNowMs + dt)
    clock.lastNowMs = now

    // Session-opening transitions: the opening tick is already played time,
    // so it falls through into the RUNNING accumulation below.
    if(clock.state === PLAYTIME_STATE.IDLE)
    {
        clock.state = PLAYTIME_STATE.RUNNING

        if(!isFiniteNumber(clock.sessionStartMs))
            clock.sessionStartMs = now
    }
    else if(clock.state === PLAYTIME_STATE.COOLDOWN)
    {
        // Cooldown finished on a previous tick: open a fresh session whose
        // budget starts counting from this very tick.
        clock.state = PLAYTIME_STATE.RUNNING
        clock.sessionStartMs = now
        clock.accumulatedMs = 0
        clock.lockUntilMs = null
        clock.lockedFlag = false
    }

    if(clock.state === PLAYTIME_STATE.RUNNING)
    {
        if(clock.paused)
            return PLAYTIME_EVENT.NONE

        clock.accumulatedMs += dt

        if(clock.accumulatedMs >= clock.limitMs)
        {
            clock.state = PLAYTIME_STATE.LOCKED
            clock.lockedFlag = true
            clock.lockUntilMs = now + clock.coolMs
            return PLAYTIME_EVENT.LOCKED
        }

        return PLAYTIME_EVENT.NONE
    }

    if(clock.state === PLAYTIME_STATE.LOCKED)
    {
        // Cooldown runs on wall clock so it also elapses while the tab is
        // closed (requestAnimationFrame stops, but Date.now() keeps going).
        if(clock.lockUntilMs === null || now >= clock.lockUntilMs)
        {
            clock.state = PLAYTIME_STATE.COOLDOWN
            return PLAYTIME_EVENT.COOLDOWN_DONE
        }

        return PLAYTIME_EVENT.NONE
    }

    // Corrupted state value: recover into a running session.
    clock.state = PLAYTIME_STATE.RUNNING
    return PLAYTIME_EVENT.NONE
}

/**
 * Remaining session budget in ms (0 once locked / after cooldown).
 *
 * @param {object} clock
 * @param {number} [nowMs] reserved for symmetric call sites; the accumulator
 *                 already excludes paused time, so wall clock is not needed
 */
export function remainingMs(clock, nowMs = null)
{
    if(!clock || typeof clock !== 'object')
        return 0

    if(clock.state === PLAYTIME_STATE.LOCKED || clock.state === PLAYTIME_STATE.COOLDOWN)
        return 0

    const limit = isFiniteNumber(clock.limitMs) ? clock.limitMs : DEFAULT_PLAYTIME_CONFIG.limitMs
    const accumulated = isFiniteNumber(clock.accumulatedMs) && clock.accumulatedMs > 0 ? clock.accumulatedMs : 0

    return Math.max(0, limit - accumulated)
}

/**
 * Remaining cooldown in ms (0 unless LOCKED and still cooling down).
 */
export function cooldownRemainingMs(clock, nowMs = null)
{
    if(!clock || typeof clock !== 'object')
        return 0

    if(clock.state !== PLAYTIME_STATE.LOCKED)
        return 0

    const until = clock.lockUntilMs
    if(!isFiniteNumber(until))
        return 0

    const now = normalizeTimestamp(nowMs, Date.now())
    return Math.max(0, until - now)
}

/** Mark the clock paused: RUNNING stops accumulating until resume(). */
export function pause(clock, nowMs = null)
{
    if(!clock || typeof clock !== 'object')
        return clock

    clock.paused = true
    clock.lastNowMs = normalizeTimestamp(nowMs, clock.lastNowMs)
    return clock
}

/** Clear the paused flag. */
export function resume(clock, nowMs = null)
{
    if(!clock || typeof clock !== 'object')
        return clock

    clock.paused = false
    clock.lastNowMs = normalizeTimestamp(nowMs, clock.lastNowMs)
    return clock
}

/** Replace the session budget (must stay > 0). */
export function setLimitMs(clock, limitMs)
{
    const { limitMs: valid } = validateConfig({ ...clock, limitMs })
    clock.limitMs = valid
    return clock
}

/** Replace the cooldown duration (must stay >= 0). */
export function setCoolMs(clock, coolMs)
{
    const { coolMs: valid } = validateConfig({ ...clock, coolMs })
    clock.coolMs = valid
    return clock
}

/**
 * Reset to a fresh session, keeping the current limit/cool configuration.
 * A locked/cooldown session is cleared, so the next advance starts clean.
 */
export function reset(clock, nowMs = null)
{
    if(!clock || typeof clock !== 'object')
        return clock

    const now = normalizeTimestamp(nowMs, Date.now())

    clock.state = PLAYTIME_STATE.IDLE
    clock.sessionStartMs = now
    clock.accumulatedMs = 0
    clock.lockUntilMs = null
    clock.lockedFlag = false
    clock.paused = false
    clock.lastNowMs = now

    return clock
}

/**
 * Serialize to the persisted shape (task F5):
 * `{ v: 1, sessionStartMs, accumulatedMs, lockUntilMs, lockedFlag }`.
 *
 * Runtime-only fields (state / paused / limits) are intentionally excluded:
 * `state` is derived again by parse(), limits live in their own storage keys.
 */
export function serialize(clock)
{
    const safe = clock && typeof clock === 'object' ? clock : {}

    return {
        v: PLAYTIME_VERSION,
        sessionStartMs: normalizeTimestamp(safe.sessionStartMs, 0),
        accumulatedMs: isFiniteNumber(safe.accumulatedMs) && safe.accumulatedMs > 0 ? safe.accumulatedMs : 0,
        lockUntilMs: isFiniteNumber(safe.lockUntilMs) ? safe.lockUntilMs : null,
        lockedFlag: Boolean(safe.lockedFlag),
    }
}

/**
 * Tolerant parser for serialize() output (also accepts a JSON string, and a
 * Storage envelope `{ v, data }` whose data carries these fields).
 *
 * @param {*} raw stored value
 * @param {object} [options]
 * @param {number} [options.nowMs] epoch ms used to derive the state
 * @param {object} [options.config] limit/cool to restore on the clock
 * @returns {object|null} clock, or null when raw is not a usable payload
 */
export function parse(raw, options = {})
{
    let candidate = raw

    if(typeof candidate === 'string')
    {
        try
        {
            candidate = JSON.parse(candidate)
        }
        catch(error)
        {
            return null
        }
    }

    if(!candidate || typeof candidate !== 'object' || Array.isArray(candidate))
        return null

    // Storage envelope support: { v, data: { sessionStartMs, ... } }
    if(
        candidate.data && typeof candidate.data === 'object' && !Array.isArray(candidate.data)
        && (
            'sessionStartMs' in candidate.data
            || 'accumulatedMs' in candidate.data
            || 'lockUntilMs' in candidate.data
            || 'lockedFlag' in candidate.data
        )
    )
    {
        candidate = candidate.data
    }

    const hasAnyField = (
        'sessionStartMs' in candidate
        || 'accumulatedMs' in candidate
        || 'lockUntilMs' in candidate
        || 'lockedFlag' in candidate
    )

    if(!hasAnyField)
        return null

    const now = normalizeTimestamp(options.nowMs, Date.now())
    const { limitMs, coolMs } = validateConfig(options.config || {})

    const sessionStartMs = normalizeTimestamp(candidate.sessionStartMs, now)
    const accumulatedMsRaw = candidate.accumulatedMs
    const accumulatedMs = isFiniteNumber(accumulatedMsRaw) && accumulatedMsRaw > 0 ? accumulatedMsRaw : 0
    const lockUntilMs = isFiniteNumber(candidate.lockUntilMs) ? candidate.lockUntilMs : null
    const lockedFlag = Boolean(candidate.lockedFlag)

    let state = PLAYTIME_STATE.IDLE

    if(lockedFlag)
    {
        state = lockUntilMs !== null && lockUntilMs > now
            ? PLAYTIME_STATE.LOCKED
            : PLAYTIME_STATE.COOLDOWN
    }
    else if(accumulatedMs > 0)
    {
        state = PLAYTIME_STATE.RUNNING
    }

    return {
        v: PLAYTIME_VERSION,
        state,
        sessionStartMs,
        accumulatedMs,
        lockUntilMs: lockedFlag ? lockUntilMs : null,
        lockedFlag,
        paused: false,
        lastNowMs: now,
        limitMs,
        coolMs,
    }
}

/** mm:ss formatter shared by debug panel and optional mask element. */
export function formatMs(ms)
{
    const safe = isFiniteNumber(ms) && ms > 0 ? ms : 0
    const totalSeconds = Math.ceil(safe / 1000)
    const minutes = Math.floor(totalSeconds / 60)
    const seconds = totalSeconds % 60

    return `${minutes}:${String(seconds).padStart(2, '0')}`
}
