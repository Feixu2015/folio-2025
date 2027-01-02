// Kid Mode (F5) — playtime limit orchestration.
//
// Wires the pure state machine from utilities/playtimeLimit.js into the live
// game. Owns NO player-facing UI by design: V0 builds the DOM mask, the
// settings switch and the activity termination. This module exposes:
//
//   - install(game)                 idempotent wiring (ticker + debug + storage)
//   - events 'lock' / 'unlock'      plus assignable .onLock / .onUnlock hooks
//   - setEnabled / setLimitMs / setCoolMs / resetSession / forceLock
//   - createMaskElement()           optional detached DOM mask (never mounted)
//
// Lock mechanism (uses existing engine semantics, no engine edits):
//   1. inputs.filters: snapshot -> clear() -> add('locked'). With a non-empty
//      filter set, Input.checkCategory() allows only actions whose categories
//      contain 'locked' (or actions with no categories at all); driving
//      actions such as forward/steer/boost are therefore silenced.
//   2. player.state = STATE_LOCKED: movement-only lock, physics coasts out.
//   Both are re-asserted every tick, because areas/menus legitimately restore
//   their own filters when they finish; the lockdown must win until unlock.
//
// Anti-cheat limitation: everything lives in localStorage and can be edited
// or cleared by a determined user with devtools. This is a parental-guidance
// feature, not a security boundary — see evidence/f5-kidmode.md.

import { Events } from './Events.js'
import { storage as defaultStorage } from './utilities/storage.js'
import {
    PLAYTIME_STATE,
    PLAYTIME_EVENT,
    DEFAULT_PLAYTIME_CONFIG,
    resolveEnabled,
    createSessionClock,
    advance,
    reset,
    serialize,
    parse,
    remainingMs,
    cooldownRemainingMs,
    pause,
    resume,
    setLimitMs as applyLimitMs,
    setCoolMs as applyCoolMs,
    validateConfig,
    formatMs,
} from './utilities/playtimeLimit.js'

export const KIDMODE_STORAGE_KEYS = Object.freeze({
    enabled: 'kidmode:enabled',
    limitMs: 'kidmode:limitMs',
    coolMs: 'kidmode:coolMs',
    session: 'kidmode:session',
})

// Mirrors Player.STATE_* without importing Player.js (keeps this module
// importable outside the WebGL bundle; the constants are stable engine API).
const PLAYER_STATE_DEFAULT = 1
const PLAYER_STATE_LOCKED = 2

const LOCK_CATEGORY = 'locked'
const PERSIST_INTERVAL_MS = 1000

// Lock warnings: notify once at 60s remaining and once at 10s remaining so a
// session never ends as a surprise. Both fire from the normal tick update.
const WARN_60_MS = 60 * 1000
const WARN_10_MS = 10 * 1000
const WARNING_NOTIFICATION_DURATION = 4

export class KidMode
{
    /**
     * @param {object} [options]
     * @param {object} [options.storage]   Storage instance (tests / injection)
     * @param {boolean} [options.pauseOnPageHidden=false] pause countdown while
     *        the tab is hidden (default keeps counting; rAF usually stops anyway)
     */
    constructor(options = {})
    {
        this.options = options
        this.storage = options.storage || defaultStorage

        this.game = null
        this.installed = false

        // Default OFF: a fresh installation / absent storage key must never
        // lock the player. loadConfig() re-applies the same rule after install.
        this.config = {
            enabled: DEFAULT_PLAYTIME_CONFIG.enabled,
            limitMs: DEFAULT_PLAYTIME_CONFIG.limitMs,
            coolMs: DEFAULT_PLAYTIME_CONFIG.coolMs,
        }

        this.clock = null
        this.events = new Events()

        // Per-session warning latches (reset on unlock / reset / toggle).
        this.warned60 = false
        this.warned10 = false

        // Assignable single-listener hooks (V0 friendly), alongside events.
        this.onLock = null
        this.onUnlock = null

        this.locked = false
        this.filterSnapshot = null
        this.playerStateBeforeLock = null

        this.debugPanel = null
        this.debugView = { remaining: '', state: '' }

        this.persistTimer = null
    }

    // ---------------------------------------------------------------- install

    /**
     * Wire the module into a live game instance. Safe to call once; further
     * calls are ignored (V0 may install it during Game.init).
     *
     * @param {object} game
     * @returns {KidMode} this
     */
    install(game)
    {
        if(this.installed)
            return this

        this.game = game
        this.installed = true

        this.loadConfig()

        const storedSession = this.storage.get(KIDMODE_STORAGE_KEYS.session, null)
        const parsedSession = parse(storedSession, {
            config: { limitMs: this.config.limitMs, coolMs: this.config.coolMs },
        })

        this.clock = parsedSession || createSessionClock(Date.now(), this.config)

        // Per-frame countdown. ticker.delta is the *unscaled* frame time, so
        // Time.scale / bullet time cannot stretch the child's budget.
        if(game.ticker && game.ticker.events)
        {
            game.ticker.events.on('tick', () =>
            {
                this.update()
            }, 5)
        }

        // A session restored as LOCKED means the limit was hit in a previous
        // page life and the cooldown is still running: re-apply immediately so
        // the mask never lags behind the storage state.
        if(this.clock.state === PLAYTIME_STATE.LOCKED)
            this.lock()

        this.persistSession()

        // Periodic checkpoint so a reload cannot silently refund played time.
        this.persistTimer = setInterval(() =>
        {
            this.persistSession()
        }, PERSIST_INTERVAL_MS)

        if(this.persistTimer && typeof this.persistTimer.unref === 'function')
            this.persistTimer.unref()

        if(this.options.pauseOnPageHidden && typeof document !== 'undefined')
        {
            document.addEventListener('visibilitychange', () =>
            {
                this.setPaused(document.hidden)
            })
        }

        if(typeof window !== 'undefined')
        {
            window.addEventListener('beforeunload', () =>
            {
                this.persistSession()
            })
        }

        this.setUpDebug()

        return this
    }

    loadConfig()
    {
        // Storage.get() collapses an explicit undefined to its own default
        // (null), so probe with null. resolveEnabled() treats "absent" as OFF —
        // never let a missing key silently enable the lock.
        const storedEnabled = this.storage.get(KIDMODE_STORAGE_KEYS.enabled, null)
        this.config.enabled = resolveEnabled(storedEnabled)

        let limitMs = DEFAULT_PLAYTIME_CONFIG.limitMs
        let coolMs = DEFAULT_PLAYTIME_CONFIG.coolMs

        try
        {
            const stored = validateConfig({
                limitMs: this.storage.get(KIDMODE_STORAGE_KEYS.limitMs, limitMs),
                coolMs: this.storage.get(KIDMODE_STORAGE_KEYS.coolMs, coolMs),
            })
            limitMs = stored.limitMs
            coolMs = stored.coolMs
        }
        catch(error)
        {
            // Corrupt values fall back to defaults instead of breaking the game.
        }

        this.config.limitMs = limitMs
        this.config.coolMs = coolMs
    }

    // ------------------------------------------------------------------ tick

    update()
    {
        if(!this.installed || !this.config.enabled || !this.clock)
            return

        const ticker = this.game && this.game.ticker
        const dtSeconds = ticker && typeof ticker.delta === 'number' ? ticker.delta : 0
        const now = Date.now()

        const event = advance(this.clock, dtSeconds * 1000, now)

        if(event === PLAYTIME_EVENT.LOCKED)
            this.lock()
        else if(event === PLAYTIME_EVENT.COOLDOWN_DONE)
            this.unlock()
        else if(this.clock.state === PLAYTIME_STATE.RUNNING && !this.locked)
            this.emitWarnings()

        // Areas/menus may have restored their own filters meanwhile; the
        // lockdown must stay authoritative until cooldown finishes.
        if(this.locked)
            this.enforceLock()

        this.refreshDebugView()
    }

    /**
     * Fire the pre-lock notifications (once per session at 60s and 10s). Uses
     * the existing Notifications banner with the plain/default style; missing
     * or non-game hosts degrade silently so unit tests need no DOM.
     */
    emitWarnings()
    {
        const remaining = remainingMs(this.clock)

        if(!this.warned60 && remaining <= WARN_60_MS)
        {
            this.warned60 = true
            this.showWarning(WARN_60_MS / 1000)
        }

        if(!this.warned10 && remaining <= WARN_10_MS)
        {
            this.warned10 = true
            this.showWarning(WARN_10_MS / 1000)
        }
    }

    showWarning(seconds)
    {
        const notifications = this.game && this.game.notifications
        if(!notifications || typeof notifications.show !== 'function')
            return

        const html = /* html */`
            <div class="top">
                <div class="title">Kids mode locks in ${seconds}s</div>
            </div>
        `

        notifications.show(html, '', WARNING_NOTIFICATION_DURATION, null, `kidmode-warning-${seconds}`)
    }

    /** Clear the per-session warning latches (fresh session / toggled switch). */
    resetWarnings()
    {
        this.warned60 = false
        this.warned10 = false
    }

    // ----------------------------------------------------------------- lock

    /**
     * Apply the lockdown: input filters + movement lock. Idempotent.
     */
    lock()
    {
        if(this.locked || !this.game)
            return

        this.locked = true

        // Snapshot so the exact pre-lock context (wandering / racing / menu…)
        // can be restored afterwards.
        if(this.game.inputs && this.game.inputs.filters)
        {
            this.filterSnapshot = [ ...this.game.inputs.filters ]
            this.game.inputs.filters.clear()
            this.game.inputs.filters.add(LOCK_CATEGORY)
        }

        if(this.game.player)
        {
            this.playerStateBeforeLock = this.game.player.state
            this.game.player.state = this.playerLockedState()
        }

        this.enforceLock()
        this.persistSession()

        const status = this.getStatus()
        this.events.trigger('lock', [ status ])
        if(typeof this.onLock === 'function')
            this.onLock(status)
    }

    /**
     * Release the lockdown and restore the snapshot. Idempotent.
     */
    unlock()
    {
        if(!this.locked || !this.game)
            return

        this.locked = false
        this.resetWarnings()

        if(this.game.inputs && this.game.inputs.filters && this.filterSnapshot)
        {
            this.game.inputs.filters.clear()
            for(const category of this.filterSnapshot)
                this.game.inputs.filters.add(category)

            this.filterSnapshot = null
        }

        // Always hand control back as DEFAULT: a previous LOCKED value came from
        // another system (race countdown, death) that owns its own unlock path.
        if(this.game.player)
            this.game.player.state = PLAYER_STATE_DEFAULT

        this.persistSession()

        const status = this.getStatus()
        this.events.trigger('unlock', [ status ])
        if(typeof this.onUnlock === 'function')
            this.onUnlock(status)
    }

    /**
     * Re-assert the lockdown every tick (filters exactly { 'locked' }, player
     * movement locked) so external filter restores cannot end it early.
     */
    enforceLock()
    {
        if(!this.locked || !this.game)
            return

        const filters = this.game.inputs && this.game.inputs.filters
        if(filters && (filters.size !== 1 || !filters.has(LOCK_CATEGORY)))
        {
            filters.clear()
            filters.add(LOCK_CATEGORY)
        }

        if(this.game.player && this.game.player.state !== this.playerLockedState())
            this.game.player.state = this.playerLockedState()
    }

    playerLockedState()
    {
        const constructor = this.game && this.game.player && this.game.player.constructor
        return constructor && constructor.STATE_LOCKED ? constructor.STATE_LOCKED : PLAYER_STATE_LOCKED
    }

    // --------------------------------------------------------------- actions

    /**
     * Master switch (settings UI persists through here so storage stays the
     * single source of truth). Disabling releases an active lockdown.
     */
    setEnabled(enabled)
    {
        const next = Boolean(enabled)
        if(next === this.config.enabled)
            return this

        this.config.enabled = next
        this.storage.set(KIDMODE_STORAGE_KEYS.enabled, next)
        this.resetWarnings()

        if(!next && this.locked)
            this.unlock()

        return this
    }

    setLimitMs(limitMs)
    {
        const { limitMs: valid } = validateConfig({ ...this.config, limitMs })
        this.config.limitMs = valid
        this.storage.set(KIDMODE_STORAGE_KEYS.limitMs, valid)

        if(this.clock)
            applyLimitMs(this.clock, valid)

        return this
    }

    setCoolMs(coolMs)
    {
        const { coolMs: valid } = validateConfig({ ...this.config, coolMs })
        this.config.coolMs = valid
        this.storage.set(KIDMODE_STORAGE_KEYS.coolMs, valid)

        if(this.clock)
            applyCoolMs(this.clock, valid)

        return this
    }

    /** Start a brand-new session immediately (debug / parental reset). */
    resetSession()
    {
        if(!this.clock)
            return this

        reset(this.clock, Date.now())
        this.resetWarnings()

        if(this.locked)
            this.unlock()

        this.persistSession()
        this.events.trigger('reset', [ this.getStatus() ])

        return this
    }

    /** Force the limit right now (debug); goes through the normal lock path. */
    forceLock()
    {
        if(!this.clock || this.locked)
            return this

        const now = Date.now()

        if(this.clock.state !== PLAYTIME_STATE.RUNNING)
        {
            this.clock.state = PLAYTIME_STATE.RUNNING
            this.clock.lockedFlag = false
            this.clock.lockUntilMs = null
        }

        this.clock.accumulatedMs = Math.max(this.clock.accumulatedMs, this.clock.limitMs)

        advance(this.clock, 0, now)
        this.lock()

        return this
    }

    /**
     * Optional stricter policy: freeze the countdown (page hidden, settings
     * menu open). Off by default — only the lock/cooldown phases stop time.
     */
    setPaused(paused)
    {
        if(!this.clock)
            return this

        if(paused)
            pause(this.clock, Date.now())
        else
            resume(this.clock, Date.now())

        return this
    }

    // -------------------------------------------------------------- status

    getStatus()
    {
        const now = Date.now()

        return {
            enabled: this.config.enabled,
            state: this.clock ? this.clock.state : PLAYTIME_STATE.IDLE,
            locked: this.locked,
            limitMs: this.config.limitMs,
            coolMs: this.config.coolMs,
            remainingMs: this.clock ? remainingMs(this.clock) : this.config.limitMs,
            cooldownRemainingMs: this.clock ? cooldownRemainingMs(this.clock, now) : 0,
            paused: this.clock ? Boolean(this.clock.paused) : false,
        }
    }

    persistSession()
    {
        if(!this.clock)
            return

        this.storage.set(KIDMODE_STORAGE_KEYS.session, serialize(this.clock))
    }

    // ----------------------------------------------------- optional DOM mask

    /**
     * Build a minimal full-screen mask element. It is NOT mounted: V0 decides
     * where to put it and how to style it. The element exposes
     * `dataset.kidmodeRemaining` / `dataset.kidmodeState` for cheap updates.
     *
     * @param {object} [options]
     * @param {string} [options.title='Kids mode']
     * @returns {HTMLElement}
     */
    createMaskElement(options = {})
    {
        const element = document.createElement('div')
        element.className = 'kidmode-mask'
        element.dataset.kidmodeMask = ''
        element.style.cssText = [
            'position:fixed',
            'inset:0',
            'z-index:9999',
            'display:flex',
            'flex-direction:column',
            'align-items:center',
            'justify-content:center',
            'gap:12px',
            'background:rgba(20,16,24,0.92)',
            'color:#fff',
            'font-family:system-ui,sans-serif',
            'text-align:center',
            'pointer-events:auto',
        ].join(';')

        const title = document.createElement('div')
        title.className = 'kidmode-mask-title'
        title.style.fontSize = '28px'
        title.textContent = options.title || 'Kids mode'

        const remaining = document.createElement('div')
        remaining.className = 'kidmode-mask-remaining'
        remaining.style.fontSize = '18px'

        element.append(title, remaining)

        return element
    }

    /**
     * Update a mask element created by createMaskElement() from a status
     * object (see getStatus()).
     */
    updateMaskElement(element, status = this.getStatus())
    {
        if(!element)
            return

        const remaining = element.querySelector('.kidmode-mask-remaining')
        const isLocked = status.state === PLAYTIME_STATE.LOCKED || status.state === PLAYTIME_STATE.COOLDOWN

        if(remaining)
            remaining.textContent = isLocked
                ? `Cooling down: ${formatMs(status.cooldownRemainingMs)}`
                : `Remaining this session: ${formatMs(status.remainingMs)}`

        element.dataset.kidmodeState = status.state
        element.dataset.kidmodeRemaining = String(isLocked ? status.cooldownRemainingMs : status.remainingMs)
    }

    // ---------------------------------------------------------------- debug

    setUpDebug()
    {
        const debug = this.game && this.game.debug
        if(!debug || !debug.active || !debug.panel)
            return

        this.debugPanel = debug.panel.addFolder({
            title: '🧒 Kid Mode',
            expanded: false,
        })

        this.debugPanel
            .addBinding(this.config, 'enabled', { label: 'enabled' })
            .on('change', (value) => this.setEnabled(value))

        this.debugPanel
            .addBinding(this.config, 'limitMs', { label: 'limitMs', min: 60 * 1000, max: 60 * 60 * 1000, step: 60 * 1000 })
            .on('change', (value) => this.setLimitMs(value))

        this.debugPanel
            .addBinding(this.config, 'coolMs', { label: 'coolMs', min: 0, max: 30 * 60 * 1000, step: 60 * 1000 })
            .on('change', (value) => this.setCoolMs(value))

        debug.addManualBinding(
            this.debugPanel,
            this.debugView,
            'remaining',
            { label: 'remaining', readonly: true },
            () => `${this.debugView.state} · ${this.debugView.remaining}`,
        )

        debug.addButtons(this.debugPanel, {
            'lock now': () => this.forceLock(),
            'reset session': () => this.resetSession(),
            'unlock': () => this.unlock(),
        }, 'actions')
    }

    refreshDebugView()
    {
        const status = this.getStatus()

        this.debugView.state = status.state
        this.debugView.remaining = status.locked || status.state === PLAYTIME_STATE.LOCKED || status.state === PLAYTIME_STATE.COOLDOWN
            ? formatMs(status.cooldownRemainingMs)
            : formatMs(status.remainingMs)
    }

    // ----------------------------------------------------------- event sugar

    /** Delegate to the internal Events bus: kidMode.on('lock', cb). */
    on(name, callback)
    {
        this.events.on(name, callback)
        return this
    }
}

export default KidMode
