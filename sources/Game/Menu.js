import { Events } from './Events.js'
import { Game } from './Game.js'
import { Inputs } from './Inputs/Inputs.js'
import { Tabs } from './Tabs.js'
import { CircuitArea } from './World/Areas/CircuitArea.js'
import { LabArea } from './World/Areas/LabArea.js'
import { ProjectsArea } from './World/Areas/ProjectsArea.js'

export class Menu
{
    static OPEN = 1
    static OPENING = 2
    static CLOSED = 3
    static CLOSING = 4
    
    constructor()
    {
        this.game = Game.getInstance()
        this.state = Menu.CLOSED
        this.element = document.querySelector('.js-menu')
        this.current = null
        // this.pending = null
        this.default = null
        this.events = new Events()

        this.setTrigger()
        this.setClose()
        this.setItems()
        this.setGamepad()
        
        this.element.addEventListener('transitionend', () =>
        {
            this.onTransitionEnded()
        })
    }

    onTransitionEnded()
    {
        if(this.state === Menu.OPENING)
        {
            this.state = Menu.OPEN
            this.events.trigger('opened')
            this.current.events.trigger('opened')
        }
        else if(this.state === Menu.CLOSING)
        {
            this.state = Menu.CLOSED
            this.events.trigger('closed')
            this.current.events.trigger('closed')
            
            this.element.classList.remove('is-displayed')
        }
    }

    setTrigger()
    {
        const element = document.querySelector('.js-menu-trigger')

        element.addEventListener('click', (event) =>
        {
            event.preventDefault()

            if(this.game.world.areas?.circuit?.state === CircuitArea.STATE_RUNNING || this.game.world.areas?.circuit?.state === CircuitArea.STATE_STARTING)
                this.open('circuit')
            else
                this.open()
        })
        element.addEventListener('keydown', (event) =>
        {
            event.preventDefault()
        })
    }

    setClose()
    {
        const closeElements = this.element.querySelectorAll('.js-close')

        for(const element of closeElements)
        {
            element.addEventListener('click', () =>
            {
                this.pending = null
                this.close()
            })
        }

        this.element.addEventListener('click', (event) =>
        {
            if(event.target === this.element)
                this.close()
        })
    }

    setItems()
    {
        const navigationElement = this.element.querySelector('.js-navigation')
        const previewElement = this.element.querySelector('.js-previews')
        const contentElement = this.element.querySelector('.js-contents')
        this.items = new Map()

        const navigationElements = navigationElement.querySelectorAll('.js-navigation-item')
        const previewElements = [...previewElement.querySelectorAll('.js-preview')]
        const contentElements = [...contentElement.querySelectorAll('.js-content')]

        for(const navigationElement of navigationElements)
        {
            const item = {}
            item.navigationElement = navigationElement
            item.name = item.navigationElement.dataset.name
            item.previewElement = previewElements.find(element => element.classList.contains(`${item.name}-preview`))
            item.contentElement = contentElements.find(element => element.classList.contains(`${item.name}-content`))
            item.mainFocus = item.contentElement.querySelector('.js-main-focus')
            item.isOpen = false
            item.events = new Events()

            // Tabs
            const tabsElement = item.contentElement.querySelector('.js-tabs')

            if(tabsElement)
                item.tabs = new Tabs(tabsElement)

            item.navigationElement.addEventListener('click', (event) =>
            {
                event.preventDefault()

                this.open(item.name)
            })

            this.items.set(item.name, item)

            if(this.default === null)
                this.default = item
        }

        const keys = [...this.items.keys()]

        for(let i = 0; i < keys.length; i++)
        {
            const prevName = keys[i - 1 < 0 ? keys.length - 1 : i - 1]
            const nextName = keys[(i + 1) % keys.length]
            const item = this.items.get(keys[i])

            item.prevName = prevName
            item.nextName = nextName
        }
    }

    setGamepad()
    {
        this.game.inputs.addActions([
            { name: 'next', categories: [ 'menu' ], keys: [ 'Gamepad.r1' ] },
            { name: 'prev', categories: [ 'menu' ], keys: [ 'Gamepad.l1' ] }
        ])

        // Respawn
        this.game.inputs.events.on('next', (action) =>
        {
            if(action.active)
            {
                this.open(this.current.nextName)
            }
        })
        this.game.inputs.events.on('prev', (action) =>
        {
            if(action.active)
            {
                this.open(this.current.prevName)
            }
        })

    }

    open(name = null)
    {
        let _name = name

        if(_name === null)
        {
            if(this.current)
                _name = this.current.name
            else
                _name = this.default.name
        }

        const item = this.items.get(_name)

        // Not found
        if(!item)
            return

        // Same
        if(
            (this.state === Menu.OPEN || this.state === Menu.OPENING) &&
            item === this.current
        )
            return
        
        // Sound
        const sound = this.game.audio.groups.get('click')
        if(sound)
            sound.play(true)

        // Leaving item
        if(this.current)
        {
            this.current.navigationElement.classList.remove('is-active')
            this.current.previewElement.classList.remove('is-visible')
            this.current.contentElement.classList.remove('is-visible')
            
            this.current.isOpen = false
        }

        // Entering item
        item.navigationElement.classList.add('is-active')
        item.previewElement.classList.add('is-visible')
        item.contentElement.classList.add('is-visible')
        
        item.isOpen = true
        
        this.current = item
        
        // // Tabs resize
        // if(item.tabs)
        //     item.tabs.resize()

        if(item.mainFocus && this.game.inputs.mode !== Inputs.MODE_TOUCH)
        {
            requestAnimationFrame(() =>
            {
                item.mainFocus.focus()
            })
        }

        // Input filters
        this.game.inputs.filters.clear()
        this.game.inputs.filters.add('menu')

        // Events
        this.events.trigger('open')
        this.current.events.trigger('open')
        
        // Need open
        if(this.state === Menu.CLOSED || this.state === Menu.CLOSING)
        {
            this.state = Menu.OPENING

            this.element.classList.add('is-displayed')
            requestAnimationFrame(() =>
            {
                requestAnimationFrame(() =>
                {
                    this.element.classList.add('is-visible')
                })
            })
        }
    }

    close()
    {
        if(this.state === Menu.CLOSING || this.state === Menu.CLOSED)
            return

        // Sound
        const sound = this.game.audio.groups.get('click')
        if(sound)
            sound.play(false)

        this.element.classList.remove('is-visible')

        this.state = Menu.CLOSING
        this.events.trigger('close')
        this.current.isOpen = false
        this.current.events.trigger('close')
    }

    // ------------------------------------------------------------ feature pages

    /**
     * V0 wiring for the player-facing feature pages (music / decoration) and the
     * Kids mode mask. Called by Game.init once every feature manager exists
     * (Menu itself is constructed earlier, before those managers are installed).
     */
    setFeaturePages()
    {
        this.setMusicPage()
        this.setDecorationPage()
        this.setKidModeMask()
    }

    setMusicPage()
    {
        const item = this.items.get('music')
        if(!item)
            return

        const contentElement = item.contentElement
        const listElement = contentElement.querySelector('.js-music-list')
        const importButton = contentElement.querySelector('.js-music-import')
        const fileInputElement = contentElement.querySelector('.js-music-file-input')

        const statusFor = (entry) =>
        {
            if(entry.playable && !entry.needsReimport)
                return { label: 'Ready to play', className: '' }

            if(entry.broken)
                return { label: 'Load failed', className: 'is-disabled' }

            if(entry.needsReimport)
                return { label: 'Refresh page — re-import needed', className: 'is-disabled' }

            if(entry.reason && entry.reason.includes('copyright'))
                return { label: 'Copyright placeholder — import your own audio', className: 'is-disabled' }

            return { label: entry.reason || 'Unavailable', className: 'is-disabled' }
        }

        const render = () =>
        {
            const entries = this.game.audio?.getEntries?.() ?? []
            const currentId = this.game.audio?.playlist?.current?.id ?? null

            listElement.replaceChildren()

            for(const entry of entries)
            {
                const status = statusFor(entry)

                const row = document.createElement('button')
                row.type = 'button'
                row.className = `music-entry js-music-entry ${status.className}`.trim()
                row.dataset.id = entry.id

                if(currentId === entry.id)
                    row.classList.add('is-current')

                const title = document.createElement('span')
                title.className = 'title'
                title.textContent = entry.title || entry.id

                const artist = document.createElement('span')
                artist.className = 'artist'
                artist.textContent = entry.artist || '—'

                const statusElement = document.createElement('span')
                statusElement.className = 'status'
                statusElement.textContent = status.label

                row.append(title, artist, statusElement)

                if(entry.playable && !entry.needsReimport)
                {
                    row.addEventListener('click', () =>
                    {
                        this.game.audio.playEntry(entry.id)
                        render()
                    })
                }

                listElement.append(row)
            }
        }

        // Audio.init() (and therefore the playlist) runs later than this wiring,
        // at reveal step 1. Refresh when the page opens and whenever the entries
        // signature changes, so imported tracks and the "now playing" marker
        // appear without a manual reload.
        let lastSignature = ''
        const sync = () =>
        {
            const entries = this.game.audio?.getEntries?.() ?? []
            const signature = entries
                .map((entry) => `${entry.id}:${entry.playable}:${entry.needsReimport}:${entry.broken}`)
                .join('|')
                + `#${this.game.audio?.playlist?.current?.id ?? ''}`

            if(signature !== lastSignature)
            {
                lastSignature = signature
                render()
            }
        }

        item.events.on('open', sync)
        setInterval(sync, 500)
        sync()

        importButton.addEventListener('click', () => fileInputElement.click())

        fileInputElement.addEventListener('change', () =>
        {
            const files = Array.from(fileInputElement.files ?? [])

            for(const file of files)
            {
                const extension = file.name.includes('.') ? file.name.split('.').pop().toLowerCase() : ''

                this.game.audio?.addLocalEntry({
                    title: file.name.replace(/\.[^.]+$/, ''),
                    artist: 'Local import',
                    objectUrl: URL.createObjectURL(file),
                    sourceKey: `${file.name}:${file.size}`,
                    format: extension,
                })
            }

            fileInputElement.value = ''
            sync()
        })
    }

    setDecorationPage()
    {
        const item = this.items.get('decoration')
        if(!item)
            return

        const decoration = this.game.decoration
        if(!decoration)
            return

        const contentElement = item.contentElement
        const state = decoration.getState()

        const colorInputs = [...contentElement.querySelectorAll('.js-decoration-color')]
        for(const input of colorInputs)
        {
            input.value = state.parts[input.dataset.part] ?? '#888888'
            input.addEventListener('input', () => decoration.setPartColor(input.dataset.part, input.value))
        }

        const accessoryInputs = [...contentElement.querySelectorAll('.js-decoration-accessory')]
        for(const input of accessoryInputs)
        {
            input.checked = state.accessories[input.dataset.id] === true
            input.addEventListener('change', () => decoration.toggleAccessory(input.dataset.id, input.checked))
        }

        const resetButton = contentElement.querySelector('.js-decoration-reset')
        resetButton.addEventListener('click', () =>
        {
            for(const partId of [ 'hood', 'roof', 'rims', 'trim' ])
                decoration.resetPartColor(partId)

            const nextState = decoration.getState()
            for(const input of colorInputs)
                input.value = nextState.parts[input.dataset.part] ?? '#888888'
        })
    }

    setKidModeMask()
    {
        const kidMode = this.game.kidMode
        if(!kidMode)
            return

        const mask = kidMode.createMaskElement({ title: 'Kids mode' })
        mask.style.display = 'none'

        const hint = document.createElement('div')
        hint.className = 'kidmode-mask-hint'
        hint.textContent = 'Parents can disable or adjust Kids mode from the Options page.'
        mask.append(hint)

        this.game.domElement.append(mask)

        const showMask = () =>
        {
            mask.style.display = 'flex'
            mask.classList.add('is-visible')
            kidMode.updateMaskElement(mask, kidMode.getStatus())
        }

        const hideMask = () =>
        {
            mask.style.display = 'none'
            mask.classList.remove('is-visible')
        }

        kidMode.onLock = () =>
        {
            this.terminateActivitiesOnLock()
            showMask()
        }
        kidMode.onUnlock = () => hideMask()

        setInterval(() =>
        {
            if(mask.style.display !== 'none')
                kidMode.updateMaskElement(mask, kidMode.getStatus())
        }, 500)

        // A session restored as LOCKED during install fired its event before our
        // hooks existed; mirror the authoritative state so the mask never lags.
        if(kidMode.getStatus().locked)
            showMask()
    }

    /**
     * On lock, terminate activities that would otherwise keep running without
     * input (fishing / race / lab / projects). Missing APIs degrade silently;
     * KidMode re-asserts the lockdown every tick afterwards.
     */
    terminateActivitiesOnLock()
    {
        const game = this.game

        try
        {
            if(game.fishing && game.fishing.currentState !== 'IDLE')
                game.fishing.exit('kidmode-lock')
        }
        catch(error)
        {
            console.warn('[menu] kids-mode lock: fishing termination skipped', error)
        }

        const areas = game.world?.areas
        if(!areas)
            return

        try
        {
            if(areas.circuit?.state === CircuitArea.STATE_RUNNING)
                areas.circuit.finish(true)
        }
        catch(error)
        {
            console.warn('[menu] kids-mode lock: circuit termination skipped', error)
        }

        try
        {
            if(areas.lab?.state === LabArea.STATE_OPEN)
                areas.lab.close()
        }
        catch(error)
        {
            console.warn('[menu] kids-mode lock: lab termination skipped', error)
        }

        try
        {
            if(areas.projects?.state === ProjectsArea.STATE_OPEN)
                areas.projects.close()
        }
        catch(error)
        {
            console.warn('[menu] kids-mode lock: projects termination skipped', error)
        }
    }

    preopen()
    {
        this.items.forEach((item) => 
        {
            // Is preopened
            if(typeof item.navigationElement.dataset.preopen !== 'undefined')
            {
                this.open(item.name)
            }
        })
    }
}