// Playtime limit / kid mode — task F5.
//
// Run:  npm test
//       node --test tests/playtime-limit.test.mjs
//
// Covers the pure state machine (utilities/playtimeLimit.js) and the game
// wiring contract of KidMode.js against a fake game object, so the lockdown
// semantics (inputs filters + player state) are verified without WebGL.

import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
    PLAYTIME_STATE,
    PLAYTIME_EVENT,
    DEFAULT_PLAYTIME_CONFIG,
    resolveEnabled,
    validateConfig,
    createSessionClock,
    advance,
    remainingMs,
    cooldownRemainingMs,
    pause,
    resume,
    reset,
    setLimitMs,
    setCoolMs,
    serialize,
    parse,
    formatMs,
} from '../sources/Game/utilities/playtimeLimit.js'

import { Storage } from '../sources/Game/utilities/storage.js'
import ObservableSet from '../sources/Game/utilities/ObservableSet.js'
import { Events } from '../sources/Game/Events.js'
import { KidMode, KIDMODE_STORAGE_KEYS } from '../sources/Game/KidMode.js'

const LIMIT = 60 * 1000
const COOL = 5 * 60 * 1000

const makeClock = (now, config = {}) => createSessionClock(now, { limitMs: LIMIT, coolMs: COOL, ...config })

class MemoryStore
{
    constructor()
    {
        this.map = new Map()
    }

    getItem(key)
    {
        return this.map.has(key) ? this.map.get(key) : null
    }

    setItem(key, value)
    {
        this.map.set(key, String(value))
    }

    removeItem(key)
    {
        this.map.delete(key)
    }
}

// ------------------------------------------------------------- config rules

test('validateConfig applies defaults for a fresh installation (Kids mode off)', () =>
{
    assert.deepEqual(validateConfig({}), {
        limitMs: DEFAULT_PLAYTIME_CONFIG.limitMs,
        coolMs: DEFAULT_PLAYTIME_CONFIG.coolMs,
        enabled: false,
    })
})

test('resolveEnabled treats absent values as OFF, never as ON', () =>
{
    assert.equal(DEFAULT_PLAYTIME_CONFIG.enabled, false)
    assert.equal(resolveEnabled(undefined), false)
    assert.equal(resolveEnabled(null), false)
    assert.equal(resolveEnabled(false), false)
    assert.equal(resolveEnabled(true), true)
})

test('limit validation rejects non-positive or non-numeric limits', () =>
{
    for(const bad of [ 0, -1, -600000, NaN, Infinity, '1000', null ])
        assert.throws(() => validateConfig({ limitMs: bad }), RangeError, `limitMs=${String(bad)}`)

    assert.equal(validateConfig({ limitMs: 1 }).limitMs, 1)
})

test('cool validation rejects negative values but allows zero', () =>
{
    assert.throws(() => validateConfig({ coolMs: -1 }), RangeError)
    assert.equal(validateConfig({ coolMs: 0 }).coolMs, 0)
})

// ------------------------------------------------------------ state machine

test('first advance starts the session without firing an event', () =>
{
    const clock = makeClock(1000)

    assert.equal(clock.state, PLAYTIME_STATE.IDLE)
    assert.equal(advance(clock, 1000, 2000), PLAYTIME_EVENT.NONE)
    assert.equal(clock.state, PLAYTIME_STATE.RUNNING)
    assert.equal(clock.accumulatedMs, 1000)
    assert.equal(remainingMs(clock), LIMIT - 1000)
})

test('advancing past the threshold fires locked exactly once', () =>
{
    const clock = makeClock(0)
    assert.equal(advance(clock, LIMIT - 1, 0), PLAYTIME_EVENT.NONE)
    assert.equal(clock.state, PLAYTIME_STATE.RUNNING)

    assert.equal(advance(clock, 1, 1), PLAYTIME_EVENT.LOCKED)
    assert.equal(clock.state, PLAYTIME_STATE.LOCKED)
    assert.equal(clock.lockedFlag, true)
    assert.equal(clock.lockUntilMs, 1 + COOL)
    assert.equal(remainingMs(clock), 0)

    // Further ticks while cooling down stay quiet.
    assert.equal(advance(clock, 1000, 2000), PLAYTIME_EVENT.NONE)
    assert.equal(clock.state, PLAYTIME_STATE.LOCKED)
})

test('cooldown end fires cooldownDone and the next tick opens a fresh session', () =>
{
    const clock = makeClock(0)
    advance(clock, LIMIT, 0) // -> locked at t=0, unlock at t=COOL

    const done = advance(clock, 1000, COOL + 500)
    assert.equal(done, PLAYTIME_EVENT.COOLDOWN_DONE)
    assert.equal(clock.state, PLAYTIME_STATE.COOLDOWN)
    assert.equal(cooldownRemainingMs(clock, COOL + 500), 0)

    assert.equal(advance(clock, 1000, COOL + 1500), PLAYTIME_EVENT.NONE)
    assert.equal(clock.state, PLAYTIME_STATE.RUNNING)
    assert.equal(clock.accumulatedMs, 1000)
    assert.equal(clock.lockedFlag, false)
    assert.equal(clock.lockUntilMs, null)
    assert.equal(remainingMs(clock), LIMIT - 1000)
})

test('cooldownRemainingMs counts down only while LOCKED', () =>
{
    const clock = makeClock(0)
    advance(clock, LIMIT, 10_000)

    assert.equal(cooldownRemainingMs(clock, 10_000 + 60_000), COOL - 60_000)
    assert.equal(cooldownRemainingMs(clock, 10_000 + COOL), 0)
    assert.equal(cooldownRemainingMs(clock, 10_000 + COOL + 1), 0)
})

test('pause freezes accumulation and resume continues it', () =>
{
    const clock = makeClock(0)
    advance(clock, 40_000, 0)
    assert.equal(remainingMs(clock), LIMIT - 40_000)

    pause(clock, 40_000)
    assert.equal(advance(clock, 30_000, 70_000), PLAYTIME_EVENT.NONE)
    assert.equal(clock.accumulatedMs, 40_000)
    assert.equal(remainingMs(clock), LIMIT - 40_000)

    resume(clock, 70_000)
    assert.equal(advance(clock, 30_000, 100_000), PLAYTIME_EVENT.LOCKED)
    assert.equal(clock.accumulatedMs, 70_000)
})

test('reset clears the session but keeps the configuration', () =>
{
    const clock = makeClock(0)
    advance(clock, LIMIT, 0)

    reset(clock, 5000)

    assert.equal(clock.state, PLAYTIME_STATE.IDLE)
    assert.equal(clock.accumulatedMs, 0)
    assert.equal(clock.lockedFlag, false)
    assert.equal(clock.lockUntilMs, null)
    assert.equal(clock.limitMs, LIMIT)
    assert.equal(clock.coolMs, COOL)
    assert.equal(remainingMs(clock), LIMIT)

    // A reset session can be locked again from scratch.
    assert.equal(advance(clock, LIMIT, 5000), PLAYTIME_EVENT.LOCKED)
})

test('setLimitMs/setCoolMs validate their input', () =>
{
    const clock = makeClock(0)
    setLimitMs(clock, 30_000)
    setCoolMs(clock, 10_000)
    assert.equal(clock.limitMs, 30_000)
    assert.equal(clock.coolMs, 10_000)

    assert.throws(() => setLimitMs(clock, 0), RangeError)
    assert.throws(() => setCoolMs(clock, -5), RangeError)
    assert.equal(clock.limitMs, 30_000)
})

test('negative or invalid dt never rewinds the session', () =>
{
    const clock = makeClock(0)
    advance(clock, -500, 0)
    assert.equal(clock.accumulatedMs, 0)
    advance(clock, NaN, 0)
    assert.equal(clock.accumulatedMs, 0)
    assert.equal(clock.state, PLAYTIME_STATE.RUNNING)
})

// ------------------------------------------- engine input-gate verification
//
// Inputs.checkCategory() (sources/Game/Inputs/Inputs.js:183-202) allows an
// action when: no filters, OR the action has no categories, OR one of its
// categories is in the filter set. The fixtures below are the production
// category arrays from Player.js:221-238, so adding 'locked' provably blocks
// driving without touching the input system.

const PRODUCTION_ACTION_CATEGORIES = {
    forward: [ 'wandering', 'racing', 'cinematic' ],
    right: [ 'wandering', 'racing', 'cinematic' ],
    backward: [ 'wandering', 'racing', 'cinematic' ],
    left: [ 'wandering', 'racing', 'cinematic' ],
    boost: [ 'wandering', 'racing' ],
    brake: [ 'wandering', 'racing' ],
    respawn: [ 'wandering' ],
    interact: [ 'wandering', 'racing', 'cinematic' ],
    honk: [ 'wandering', 'racing', 'cinematic' ],
}

// Verbatim copy of the engine decision table (keep in sync with Inputs.js).
const engineAllows = (filters, categories) =>
{
    if(filters.size === 0)
        return true
    if(categories.length === 0)
        return true

    for(const category of categories)
        if(filters.has(category))
            return true

    return false
}

test('the locked filter blocks every production driving action', () =>
{
    const filters = new Set([ 'locked' ])

    for(const [ name, categories ] of Object.entries(PRODUCTION_ACTION_CATEGORIES))
    {
        assert.equal(engineAllows(filters, categories), false, `${name} must be blocked while locked`)
        assert.equal(engineAllows(new Set(), categories), true, `${name} must work unfiltered`)
    }

    // A hypothetical future action opting into the lock would still pass.
    assert.equal(engineAllows(filters, [ 'locked' ]), true)
})

// ---------------------------------------------------------- serialization

test('serialize emits exactly the documented persistence shape', () =>
{
    const clock = makeClock(0)
    advance(clock, LIMIT, 1234)

    assert.deepEqual(Object.keys(serialize(clock)).sort(), [
        'accumulatedMs',
        'lockUntilMs',
        'lockedFlag',
        'sessionStartMs',
        'v',
    ])

    const payload = serialize(clock)
    assert.equal(payload.v, 1)
    assert.equal(payload.sessionStartMs, 0)
    assert.equal(payload.accumulatedMs, LIMIT)
    assert.equal(payload.lockedFlag, true)
    assert.equal(typeof payload.lockUntilMs, 'number')
})

test('serialize/parse round-trip preserves session, lock and config', () =>
{
    const clock = makeClock(5000)
    advance(clock, 42_000, 6000)
    const payload = serialize(clock)

    const restored = parse(JSON.stringify(payload), {
        nowMs: 7000,
        config: { limitMs: LIMIT, coolMs: COOL },
    })

    assert.equal(restored.state, PLAYTIME_STATE.RUNNING)
    assert.equal(restored.sessionStartMs, 5000)
    assert.equal(restored.accumulatedMs, 42_000)
    assert.equal(restored.lockedFlag, false)
    assert.equal(restored.limitMs, LIMIT)
    assert.equal(restored.coolMs, COOL)
    assert.equal(remainingMs(restored), LIMIT - 42_000)

    const lockedClock = makeClock(0)
    advance(lockedClock, LIMIT, 10_000)
    const lockedRestored = parse(serialize(lockedClock), { nowMs: 10_000, config: { limitMs: LIMIT, coolMs: COOL } })

    assert.equal(lockedRestored.state, PLAYTIME_STATE.LOCKED)
    assert.equal(lockedRestored.lockUntilMs, 10_000 + COOL)
})

test('parse derives IDLE / RUNNING / LOCKED / COOLDOWN from persisted fields', () =>
{
    const base = { v: 1, sessionStartMs: 1000, accumulatedMs: 0, lockUntilMs: null, lockedFlag: false }

    assert.equal(parse({ ...base }, { nowMs: 2000 }).state, PLAYTIME_STATE.IDLE)
    assert.equal(parse({ ...base, accumulatedMs: 5000 }, { nowMs: 2000 }).state, PLAYTIME_STATE.RUNNING)
    assert.equal(parse({ ...base, lockedFlag: true, lockUntilMs: 3000 }, { nowMs: 2000 }).state, PLAYTIME_STATE.LOCKED)
    assert.equal(parse({ ...base, lockedFlag: true, lockUntilMs: 1000 }, { nowMs: 2000 }).state, PLAYTIME_STATE.COOLDOWN)
})

test('parse falls back safely on damaged payloads instead of throwing', () =>
{
    assert.equal(parse(null), null)
    assert.equal(parse(undefined), null)
    assert.equal(parse(42), null)
    assert.equal(parse([ 'nope' ]), null)
    assert.equal(parse('{ broken json'), null)
    assert.equal(parse({ hello: 'world' }), null)

    // Storage envelope support ({ v, data }) still resolves.
    const envelope = parse({
        v: 1,
        data: { sessionStartMs: 700, accumulatedMs: 900, lockUntilMs: null, lockedFlag: false },
    }, { nowMs: 800 })

    assert.equal(envelope.state, PLAYTIME_STATE.RUNNING)
    assert.equal(envelope.accumulatedMs, 900)

    // Garbage fields are sanitized, not fatal.
    const garbage = parse({
        sessionStartMs: 'soon',
        accumulatedMs: -50,
        lockUntilMs: 'later',
        lockedFlag: 1,
    }, { nowMs: 5000 })

    assert.equal(garbage.state, PLAYTIME_STATE.COOLDOWN)
    assert.equal(garbage.accumulatedMs, 0)
})

test('formatMs renders mm:ss with padding', () =>
{
    assert.equal(formatMs(0), '0:00')
    assert.equal(formatMs(59_000), '0:59')
    assert.equal(formatMs(60_000), '1:00')
    assert.equal(formatMs(600_000), '10:00')
    assert.equal(formatMs(NaN), '0:00')
})

// ------------------------------------------------------- KidMode wiring

const makeFakeGame = ({ storage, filters = [ 'wandering' ] } = {}) =>
{
    const game = {
        ticker: {
            delta: 1 / 60,
            events: new Events(),
        },
        inputs: {
            filters: new ObservableSet(() => {}),
        },
        player: {
            state: 1,
            constructor: { STATE_LOCKED: 2 },
        },
        debug: { active: false, panel: null },
    }

    for(const category of filters)
        game.inputs.filters.add(category)

    return game
}

// Behavior tests opt in explicitly: the master switch defaults OFF, so a
// stored `true` is seeded before install for sessions that should count.
const makeKidMode = ({ enabled = false, ...options } = {}) =>
{
    const backend = new MemoryStore()
    const storage = new Storage({ backend })
    if(enabled)
        storage.set(KIDMODE_STORAGE_KEYS.enabled, true)

    const kidMode = new KidMode({ storage, ...options })

    return { kidMode, backend, storage }
}

const runTicks = (kidMode, ticks) =>
{
    for(let i = 0; i < ticks; i++)
        kidMode.update()
}

// ~10 minutes at 60 fps, plus slack for float accumulation.
const TICKS_TO_LIMIT = Math.ceil((LIMIT / 1000) * 60) + 3

// Deterministic wall clock: KidMode stamps lockUntil/session times with
// Date.now(), so cooldown assertions need a controllable clock.
const runTicksWithClock = (kidMode, ticks, startNow = 1_000_000, stepMs = 1000 / 60) =>
{
    const realNow = Date.now
    let now = startNow
    Date.now = () => now

    try
    {
        for(let i = 0; i < ticks; i++)
        {
            now = startNow + stepMs * (i + 1)
            kidMode.update()
        }
    }
    finally
    {
        Date.now = realNow
    }

    return now
}

test('install exposes status, defaults and storage keys', () =>
{
    const { kidMode, storage } = makeKidMode()
    const game = makeFakeGame()

    assert.equal(kidMode.install(game), kidMode)
    assert.equal(kidMode.install(game), kidMode) // idempotent

    const status = kidMode.getStatus()
    assert.equal(status.enabled, false) // fresh install never locks the player
    assert.equal(status.limitMs, DEFAULT_PLAYTIME_CONFIG.limitMs)
    assert.equal(status.coolMs, DEFAULT_PLAYTIME_CONFIG.coolMs)
    assert.equal(status.state, PLAYTIME_STATE.IDLE)

    assert.equal(storage.get(KIDMODE_STORAGE_KEYS.enabled, null), null) // default not written until toggled
    assert.equal(storage.get(KIDMODE_STORAGE_KEYS.session, null).lockedFlag, false)

    // A stored opt-in survives a reload and is honoured on install.
    storage.set(KIDMODE_STORAGE_KEYS.enabled, true)
    assert.equal(new KidMode({ storage }).install(makeFakeGame()).getStatus().enabled, true)
})

test('default-off ignores even a tiny configured limit', () =>
{
    const { kidMode } = makeKidMode()
    const game = makeFakeGame()
    kidMode.install(game)

    kidMode.setLimitMs(2000)
    kidMode.setCoolMs(1000)

    runTicks(kidMode, 600) // ~10s of frames at 60 fps

    assert.equal(kidMode.locked, false)
    assert.equal(kidMode.getStatus().state, PLAYTIME_STATE.IDLE)
    assert.deepEqual([ ...game.inputs.filters ], [ 'wandering' ])
})

test('reaching the limit locks inputs and movement, then cooldown releases them', () =>
{
    const { kidMode } = makeKidMode({ enabled: true })

    const game = makeFakeGame({ filters: [ 'wandering' ] })
    kidMode.install(game)
    kidMode.setCoolMs(0) // deterministic: unlock on the next tick
    kidMode.setLimitMs(LIMIT)

    const locks = []
    const unlocks = []
    kidMode.onLock = (status) => locks.push(status)
    kidMode.onUnlock = (status) => unlocks.push(status)

    // ~10 minutes of frames: the limit is crossed inside this window.
    const nowAtLock = runTicksWithClock(kidMode, Math.ceil(LIMIT / (1000 / 60)) + 1)

    assert.equal(locks.length, 1)
    assert.deepEqual([ ...game.inputs.filters ], [ 'locked' ])
    assert.equal(game.player.state, 2)

    // Continue the same wall clock (never rewind it) past the zero cooldown.
    runTicksWithClock(kidMode, 3, nowAtLock + 1000 / 60, 1000 / 60)

    assert.equal(unlocks.length, 1)
    assert.deepEqual([ ...game.inputs.filters ], [ 'wandering' ]) // snapshot restored
    assert.equal(game.player.state, 1)
    assert.equal(kidMode.getStatus().state, PLAYTIME_STATE.RUNNING)
    assert.equal(kidMode.clock.accumulatedMs > 0, true) // fresh session running
})

test('lockdown survives external filter restores until cooldown finishes', () =>
{
    const { kidMode } = makeKidMode({ enabled: true })
    kidMode.setCoolMs(COOL)

    const game = makeFakeGame()
    kidMode.install(game)
    kidMode.setLimitMs(LIMIT)

    runTicks(kidMode, TICKS_TO_LIMIT)
    assert.deepEqual([ ...game.inputs.filters ], [ 'locked' ])

    // Simulate an area finishing and restoring its own category mid-lock.
    game.inputs.filters.clear()
    game.inputs.filters.add('racing')
    game.player.state = 1

    kidMode.update() // enforcement pass

    assert.deepEqual([ ...game.inputs.filters ], [ 'locked' ])
    assert.equal(game.player.state, 2)
})

test('setEnabled(false) persists and lifts an active lockdown', () =>
{
    const { kidMode, storage } = makeKidMode({ enabled: true })
    kidMode.setCoolMs(COOL)

    const game = makeFakeGame()
    kidMode.install(game)
    kidMode.setLimitMs(LIMIT)

    runTicks(kidMode, TICKS_TO_LIMIT)
    assert.equal(kidMode.locked, true)

    kidMode.setEnabled(false)

    assert.equal(storage.get(KIDMODE_STORAGE_KEYS.enabled, null), false)
    assert.equal(kidMode.locked, false)
    assert.deepEqual([ ...game.inputs.filters ], [ 'wandering' ])
    assert.equal(game.player.state, 1)
})

test('setLimitMs / setCoolMs persist validated values and reject junk', () =>
{
    const { kidMode, storage } = makeKidMode()
    kidMode.install(makeFakeGame())

    kidMode.setLimitMs(30_000)
    kidMode.setCoolMs(60_000)

    assert.equal(storage.get(KIDMODE_STORAGE_KEYS.limitMs, null), 30_000)
    assert.equal(storage.get(KIDMODE_STORAGE_KEYS.coolMs, null), 60_000)
    assert.equal(kidMode.clock.limitMs, 30_000)

    assert.throws(() => kidMode.setLimitMs(0), RangeError)
    assert.equal(kidMode.clock.limitMs, 30_000)
})

test('forceLock and resetSession drive the same code path as the clock', () =>
{
    const { kidMode } = makeKidMode()
    kidMode.setCoolMs(COOL)

    const game = makeFakeGame()
    kidMode.install(game)

    kidMode.forceLock()

    assert.equal(kidMode.locked, true)
    assert.deepEqual([ ...game.inputs.filters ], [ 'locked' ])
    assert.equal(game.player.state, 2)
    assert.equal(kidMode.getStatus().state, PLAYTIME_STATE.LOCKED)

    kidMode.resetSession()

    assert.equal(kidMode.locked, false)
    assert.equal(kidMode.getStatus().state, PLAYTIME_STATE.IDLE)
    assert.equal(remainingMs(kidMode.clock), kidMode.config.limitMs)
})

test('a session restored from storage resumes instead of restarting', () =>
{
    const backend = new MemoryStore()
    const storage = new Storage({ backend })

    const first = new KidMode({ storage })
    first.install(makeFakeGame())
    first.setEnabled(true)
    first.setLimitMs(LIMIT)
    runTicks(first, 600) // ~10s at 60 fps

    const accumulatedBefore = first.clock.accumulatedMs
    assert.ok(accumulatedBefore > 0)
    first.persistSession()

    const second = new KidMode({ storage })
    second.install(makeFakeGame())

    assert.equal(second.clock.state, PLAYTIME_STATE.RUNNING)
})

test('a stored lock reinstalls as locked and keeps cooling down', () =>
{
    const backend = new MemoryStore()
    const storage = new Storage({ backend })

    const first = new KidMode({ storage })
    first.setCoolMs(COOL)
    first.install(makeFakeGame())
    first.setEnabled(true)
    first.setLimitMs(LIMIT)
    runTicks(first, TICKS_TO_LIMIT)

    assert.equal(first.getStatus().state, PLAYTIME_STATE.LOCKED)
    const lockUntil = first.clock.lockUntilMs

    const game = makeFakeGame()
    const second = new KidMode({ storage })
    second.install(game)

    assert.equal(second.getStatus().state, PLAYTIME_STATE.LOCKED)
    assert.equal(second.locked, true)
    assert.equal(second.clock.lockUntilMs, lockUntil)
    assert.deepEqual([ ...game.inputs.filters ], [ 'locked' ])
    assert.equal(game.player.state, 2)
})

test('disabled mode stops counting even while ticks keep coming', () =>
{
    const { kidMode } = makeKidMode()
    kidMode.install(makeFakeGame())

    kidMode.setEnabled(false)
    runTicks(kidMode, 600)

    assert.equal(kidMode.clock.accumulatedMs, 0)
    assert.equal(kidMode.getStatus().enabled, false)
})

test('warnings fire once at 60s and 10s, then lock with the snapshot intact', () =>
{
    const { kidMode } = makeKidMode({ enabled: true })
    const game = makeFakeGame({ filters: [ 'wandering' ] })
    const calls = []
    game.notifications = {
        show: (html, type, duration, clickCallback, id) => calls.push({ html, type, duration, id }),
    }
    kidMode.install(game)
    const WIDE = 120_000 // leave room above the 60s / 10s warning marks
    kidMode.setLimitMs(WIDE)

    // ~61s remaining: still quiet.
    kidMode.clock.accumulatedMs = WIDE - 61_000
    kidMode.update()
    assert.deepEqual(calls, [])

    // Crossing 60s: exactly one plain-style notification.
    kidMode.clock.accumulatedMs = WIDE - 59_000
    kidMode.update()
    assert.equal(calls.length, 1)
    assert.equal(calls[0].type, '')
    assert.match(calls[0].html, /Kids mode locks in 60s/)
    assert.equal(calls[0].id, 'kidmode-warning-60')

    // Past 60s but not yet 10s: no duplicate spam.
    kidMode.update()
    assert.equal(calls.length, 1)

    // Crossing 10s: second warning.
    kidMode.clock.accumulatedMs = WIDE - 9_000
    kidMode.update()
    assert.equal(calls.length, 2)
    assert.equal(calls[1].type, '')
    assert.match(calls[1].html, /Kids mode locks in 10s/)

    // Notifications must not disturb lockdown bookkeeping: the exact pre-lock
    // filter set is snapshotted and re-applied when the cooldown ends.
    kidMode.clock.accumulatedMs = WIDE - 1
    kidMode.update()
    assert.equal(kidMode.locked, true)
    assert.deepEqual([ ...game.inputs.filters ], [ 'locked' ])
    assert.deepEqual(kidMode.filterSnapshot, [ 'wandering' ])

    kidMode.clock.lockUntilMs = Date.now() - 1
    kidMode.update()
    assert.equal(kidMode.locked, false)
    assert.deepEqual([ ...game.inputs.filters ], [ 'wandering' ])
    assert.equal(kidMode.warned60, false)
    assert.equal(kidMode.warned10, false)
})
