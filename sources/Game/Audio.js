import * as THREE from 'three/webgpu'
import { Howl, Howler } from 'howler'
import { Game } from './Game.js'
import { remap, remapClamp, clamp } from './utilities/maths.js'
import gsap from 'gsap'
import { Events } from './Events.js'
import { DEFAULT_PLAYLIST } from '../data/playlist.js'
import { isPlayable, resolveNextIndex, sanitizeCustomEntries } from './utilities/playlistMath.js'

// Locally-imported entries are persisted here (metadata only; object URLs are
// session-scoped). G1's storage wrapper namespaces it to `folio:playlist:custom`.
const CUSTOM_PLAYLIST_STORAGE_KEY = 'playlist:custom'

export class Audio
{
    constructor()
    {
        this.game = Game.getInstance()

        this.initiated = false
        this.groups = new Map()
        this.events = new Events()

        this.setMute()

        this.game.ticker.events.on('tick', () =>
        {
            this.update()
        }, 14)
    }

    init()
    {
        this.initiated = true

        this.setPlaylist()
        this.setAmbiants()
        this.setOneOffs()

        // Play all autoplays that didn't start because not initated
        this.groups.forEach((group, name) =>
        {
            for(const item of group.items)
            {
                if(item.autoplay && !item.playing)
                    item.play()
            }
        })
    }

    register(options = {})
    {
        // Group
        const groupName = options.group ?? 'all'
        let group = this.groups.get(groupName)

        if(!group)
        {
            group = {}
            group.items = []
            group.lastPlayedId = -1
            group.playRandomNext = (...parameters) =>
            {
                const delta = 1 + Math.floor(Math.random() * (group.items.length - 2))
                const id = (group.lastPlayedId + delta) % group.items.length

                const item = group.items[id]
                item.play(...parameters)
            }
            group.play = (...parameters) =>
            {
                const id = (group.lastPlayedId + 1) % group.items.length

                const item = group.items[id]
                item.play(...parameters)
            }
            this.groups.set(groupName, group)
        }

        const item = {}
        item.howl = new Howl({
            src: [ options.path ],
            pool: 2,
            autoplay: (this.initiated && options.autoplay) ?? false,
            loop: options.loop ?? false,
            volume: options.volume ?? 0.5,
            preload: options.preload ?? true,
            onloaderror: () =>
            {
                console.error(`Audio > Load error > ${options.path}`, options)
            },
            onend: () =>
            {
                item.playing = false
            }
        })
        item.positions = options.positions ?? null
        if(item.positions !== null && !(item.positions instanceof Array))
            item.positions = [ item.positions ]
        item.distanceFade = options.distanceFade ?? null
        item.rate = options.rate ?? 1
        item.volume = options.volume ?? 0.5
        item.antiSpam = options.antiSpam ?? 0.1
        item.lastPlay = -Infinity
        item.onPlaying = options.onPlaying ?? null
        item.onPlay = options.onPlay ?? null
        item.loaded = options.preload ?? true
        item.autoplay = options.autoplay ?? false
        item.playing = (this.initiated && options.autoplay) ?? false
        item.id = group.items.length

        item.play = (...parameters) =>
        {
            if(!this.initiated)
            {
                return
            }

            // Load
            if(!item.loaded)
            {
                item.loaded = true
                item.howl.load()
            }

            // Anti spam
            if(item.antiSpam)
            {
                if(this.game.ticker.elapsed - item.lastPlay < item.antiSpam)
                    return
            }

            // Play binding
            if(typeof item.onPlay === 'function')
                item.onPlay(item, ...parameters)
                
            // Play
            item.howl.play()

            // Save last play for anti spam
            item.lastPlay = this.game.ticker.elapsed
            item.playing = true

            // Save for group
            group.lastPlayedId = item.id
        }

        group.items.push(item)

        return item
    }

    setPlaylist()
    {
        this.playlist = {}
        this.playlist.songs = []
        this.playlist.index = -1
        this.playlist.current = null
        this.playlist.switching = false
        this.playlist.switchGeneration = 0
        this.playlist.customSequence = 0

        // Built-ins first (the copyright placeholder stays visible so the UI can
        // offer the local-import entry point), then imported metadata.
        for(const entry of DEFAULT_PLAYLIST)
            this.playlist.songs.push(this.createSongRuntime(entry))

        for(const entry of this.readCustomEntries())
            this.playlist.songs.push(this.createSongRuntime(entry, { custom: true, needsReimport: true }))

        // Same "different music every X minutes" idea as before, but the slot
        // advances past unplayable entries (e.g. the placeholder).
        const timeSlot = Math.floor(Date.now() / 1000 / 60 / 3)
        let index = this.playlist.songs.length > 0 ? timeSlot % this.playlist.songs.length : -1

        if(index >= 0 && !isPlayable(this.playlist.songs[index]))
        {
            const startIndex = index
            do
            {
                index = (index + 1) % this.playlist.songs.length
            }
            while(index !== startIndex && !isPlayable(this.playlist.songs[index]))

            if(!isPlayable(this.playlist.songs[index]))
                index = -1
        }

        this.playlist.index = index

        // Legacy API kept intact: next() advances and wraps forever.
        this.playlist.next = () =>
        {
            return this.switchToSong(resolveNextIndex(this.playlist.songs, this.playlist.index, { repeat: 'all' }))
        }

        this.playlist.play = () =>
        {
            return this.playFromIndex(this.playlist.index)
        }

        if(import.meta.env.VITE_MUSIC)
        {
            this.playlist.play()
        }
    }

    createSongRuntime(entry, extra = {})
    {
        const song = { ...entry, ...extra }
        song.name = song.title
        song.loaded = false
        song.broken = false

        if(isPlayable(song))
        {
            const options = {
                src: [ song.path ?? song.objectUrl ],
                pool: 0,
                autoplay: false,
                loop: false,
                preload: false,
                volume: 0.2,
                onloaderror: (id, error) => this.handleSongLoadError(song, id, error),
                onend: () => this.playlist.next(),
            }

            // Blob/object URLs carry no file extension, so an explicit format
            // helps Howler pick the right decoder for local imports.
            if(typeof song.format === 'string' && song.format.length > 0)
                options.format = [ song.format ]

            song.sound = new Howl(options)
        }
        else
        {
            song.sound = null
        }

        return song
    }

    handleSongLoadError(song, id, error)
    {
        console.error(`Audio > Load error > ${song.path ?? song.objectUrl ?? song.id}`, id ?? '', error ?? '')

        song.broken = true
        song.available = false
        if(!song.reason)
            song.reason = 'load-error'

        const isCurrent = this.playlist?.current === song
        if(!this.playlist?.switching && !isCurrent)
            return

        // Cancel a pending switch callback so it cannot resurrect this failed
        // entry or clear the lock after we jump onwards.
        this.playlist.switchGeneration++
        this.playlist.switching = false

        const nextIndex = resolveNextIndex(this.playlist.songs, this.playlist.index, { repeat: 'all' })

        if(nextIndex === -1 || nextIndex === this.playlist.index)
        {
            this.playlist.current = null
            return
        }

        this.playlist.next()
    }

    readCustomEntries()
    {
        let data = null

        try
        {
            if(this.game.storage && typeof this.game.storage.get === 'function')
                data = this.game.storage.get(CUSTOM_PLAYLIST_STORAGE_KEY, null)
        }
        catch(error)
        {
            data = null
        }

        if(!Array.isArray(data))
        {
            // Fallback when the G1 storage wrapper is unavailable.
            try
            {
                if(typeof localStorage !== 'undefined')
                {
                    const raw = localStorage.getItem(`folio:${CUSTOM_PLAYLIST_STORAGE_KEY}`)
                    if(raw)
                    {
                        const parsed = JSON.parse(raw)
                        data = parsed && typeof parsed === 'object' && 'data' in parsed ? parsed.data : parsed
                    }
                }
            }
            catch(error)
            {
                data = null
            }
        }

        return sanitizeCustomEntries(Array.isArray(data) ? data : [])
    }

    persistCustomEntries()
    {
        // Metadata only — objectUrl never leaves the session.
        const data = this.playlist.songs
            .filter(song => song.custom)
            .map(song => ({
                id: song.id,
                title: song.title,
                artist: song.artist,
                sourceKey: song.sourceKey,
            }))

        try
        {
            if(this.game.storage && typeof this.game.storage.set === 'function')
            {
                this.game.storage.set(CUSTOM_PLAYLIST_STORAGE_KEY, data)
                return
            }

            if(typeof localStorage !== 'undefined')
                localStorage.setItem(`folio:${CUSTOM_PLAYLIST_STORAGE_KEY}`, JSON.stringify({ v: 1, data }))
        }
        catch(error)
        {
            // Storage quota / privacy mode must never break playback.
        }
    }

    getEntries()
    {
        if(!this.playlist || !Array.isArray(this.playlist.songs))
            return []

        return this.playlist.songs.map(song => ({
            id: song.id,
            title: song.title,
            artist: song.artist,
            path: song.path ?? null,
            license: song.license ?? null,
            custom: song.custom === true,
            available: song.available !== false,
            playable: isPlayable(song),
            needsReimport: song.needsReimport === true,
            broken: song.broken === true,
            reason: song.reason ?? null,
        }))
    }

    addLocalEntry(options = {})
    {
        if(!this.playlist)
            return null

        const sourceKey = typeof options.sourceKey === 'string' && options.sourceKey.trim().length > 0
            ? options.sourceKey.trim()
            : `local-${Date.now().toString(36)}-${(++this.playlist.customSequence).toString(36)}`

        const id = typeof options.id === 'string' && options.id.trim().length > 0
            ? options.id.trim()
            : `local-${sourceKey}`

        const [ entry ] = sanitizeCustomEntries([
            {
                id,
                title: options.title,
                artist: options.artist,
                sourceKey,
                objectUrl: options.objectUrl,
                format: options.format,
            }
        ])

        if(!entry)
            return null

        if(this.playlist.songs.some(song => song.id === entry.id))
            return null

        const song = this.createSongRuntime(entry, { custom: true })
        this.playlist.songs.push(song)
        this.persistCustomEntries()

        return this.getEntries().find(item => item.id === song.id) ?? null
    }

    removeEntry(id)
    {
        if(!this.playlist || !Array.isArray(this.playlist.songs))
            return false

        const index = this.playlist.songs.findIndex(song => song.id === id)
        if(index === -1)
            return false

        const song = this.playlist.songs[index]
        if(!song.custom)
            return false

        if(song.sound)
        {
            try { song.sound.stop() } catch(error) {}
            try { song.sound.unload() } catch(error) {}
        }

        const wasCurrent = this.playlist.current === song
        this.playlist.songs.splice(index, 1)

        if(this.playlist.index > index)
            this.playlist.index--
        else if(this.playlist.index >= this.playlist.songs.length)
            this.playlist.index = this.playlist.songs.length - 1

        if(wasCurrent)
            this.playlist.current = null

        this.persistCustomEntries()

        // Avoid dead air when the track playing right now was removed.
        if(wasCurrent && !this.playlist.switching && this.playlist.songs.some(entry => isPlayable(entry)))
            this.playlist.next()

        return true
    }

    playEntry(id)
    {
        if(!this.playlist || !Array.isArray(this.playlist.songs))
            return false

        const index = this.playlist.songs.findIndex(song => song.id === id)
        if(index === -1 || !isPlayable(this.playlist.songs[index]))
            return false

        return this.switchToSong(index)
    }

    playFromIndex(index)
    {
        const song = this.playlist.songs[index]
        if(!song || !isPlayable(song))
            return false

        this.playlist.index = index
        this.playlist.current = song

        if(!song.loaded && song.sound)
        {
            song.loaded = true
            song.sound.load()
        }

        if(song.sound)
            song.sound.play()

        return true
    }

    switchToSong(index)
    {
        if(!this.playlist || this.playlist.switching)
            return false

        const song = this.playlist.songs[index]
        if(!song || !isPlayable(song))
            return false

        this.playlist.switching = true
        const generation = ++this.playlist.switchGeneration

        // Disc change sound
        const discChange = this.game.audio?.groups?.get('discChange')
        if(discChange)
            discChange.play()

        // Old one
        const previous = this.playlist.current
        if(previous && previous.sound)
            previous.sound.stop()

        gsap.delayedCall(3, () =>
        {
            if(generation !== this.playlist.switchGeneration)
                return

            if(!this.playlist.songs.includes(song))
            {
                this.playlist.switching = false
                return
            }

            this.playlist.index = this.playlist.songs.indexOf(song)
            this.playlist.current = song

            if(!song.loaded && song.sound)
            {
                song.loaded = true
                song.sound.load()
            }

            if(song.sound)
                song.sound.play()

            // Notification — same markup/classes as the legacy implementation.
            const title = this.escapeHtml(song.title ?? song.name ?? '')
            const html = /* html */`
                <div class="top">
                    <div class="title">Now playing<br /><span class="song-name">${title}</span></div>
                    <div class="music-note-icon"></div>
                </div>
            `

            if(this.game.notifications && typeof this.game.notifications.show === 'function')
                this.game.notifications.show(html, 'song', 5)

            this.playlist.switching = false
        })

        return true
    }

    escapeHtml(value)
    {
        return String(value).replace(/[&<>"']/g, character =>
        {
            return {
                '&': '&amp;',
                '<': '&lt;',
                '>': '&gt;',
                '"': '&quot;',
                "'": '&#39;',
            }[character]
        })
    }

    setAmbiants()
    {
        const getRandomDirection = (distance = 30) =>
        {
            return new THREE.Vector3(
                this.game.view.focusPoint.position.x + ((Math.random() < 0.5) ? distance : - distance),
                this.game.view.focusPoint.position.y,
                this.game.view.focusPoint.position.z + ((Math.random() < 0.5) ? distance : - distance)
            )
        }
        
        // Birds tweets
        {
            const tweetsPaths = [
                'sounds/birdTweets/24074 small bird tweet calling-full-1.mp3',
                'sounds/birdTweets/24074 small bird tweet calling-full-2.mp3',
                'sounds/birdTweets/20711 finch bird isolated tweet-full.mp3',
                'sounds/birdTweets/30673 Yellowhammer bird tweet 3-full.mp3',
                'sounds/birdTweets/31062 Ortolan bird tweet-full.mp3',
                'sounds/birdTweets/31451 Ortolan bunting bird isolated tweet-full.mp3',
            ]

            const tweets = []
            for(const path of tweetsPaths)
                tweets.push(
                    this.register({
                        group: 'birdTweet',
                        path: path,
                        autoplay: false,
                        loop: false,
                        volume: 0.3,
                        positions: new THREE.Vector3(),
                        onPlay: (item) =>
                        {
                            item.volume = 0.2 + Math.random() * 0.3
                            item.rate = 1 + Math.random() * 0.7
                            item.positions[0].copy(getRandomDirection())
                        }
                    })
                )


            const tryPlay = () =>
            {
                // Chance to trigger
                if(!this.game.dayCycles.intervalEvents.get('night').inInterval && Math.random() < 0.5)
                {
                    const sound = tweets[Math.floor(Math.random() * tweets.length)]
                    sound.play()
                }

                // Wait before trying again
                gsap.delayedCall(0.5 + Math.random() * 5, tryPlay)
            }
            tryPlay()
        }
        
        // Owl
        {
            const sound = this.register({
                group: 'owl',
                path: 'sounds/owl/OwlHootingReverberantSeveral_Rik8a_03.mp3',
                autoplay: false,
                loop: false,
                volume: 0.3,
                positions: new THREE.Vector3(),
                onPlay: (item) =>
                {
                    item.volume = 0.2 + Math.random() * 0.25
                    item.rate = 1 + Math.random() * 0.3
                    item.positions[0].copy(getRandomDirection())
                }
            })

            const tryPlay = () =>
            {
                // Chance to trigger
                if(this.game.dayCycles.intervalEvents.get('night').inInterval && Math.random() < 0.5)
                {
                    sound.play()
                }

                // Wait before trying again
                gsap.delayedCall(30 + Math.random() * 60, tryPlay)
            }
            gsap.delayedCall(30 + Math.random() * 60, tryPlay)
        }

        // Rooster
        {
            const sound = this.register({
                group: 'rooster',
                path: 'sounds/rooster/rooster-crowing.mp3',
                autoplay: false,
                loop: false,
                volume: 0.1,
                positions: new THREE.Vector3(),
                onPlay: (item) =>
                {   
                    item.volume = 0.1 + Math.random() * 0.2
                    item.positions[0].copy(getRandomDirection())
                }
            })

            this.game.dayCycles.events.on('night', (inInterval) =>
            {
                if(!inInterval)
                    sound.play()
            })
        }

        // Wolf
        {
            const sound = this.register({
                group: 'wolf',
                path: 'sounds/wolf/TimberWolvesGroupHowlingSomeWhimpering_S2h0E_04.mp3',
                autoplay: false,
                loop: false,
                volume: 0.1,
                positions: new THREE.Vector3(),
                onPlay: (item) =>
                {   
                    item.volume = 0.1 + Math.random() * 0.2
                    item.positions[0].copy(getRandomDirection())
                }
            })

            this.game.dayCycles.events.on('deepNight', (inInterval) =>
            {
                if(inInterval)
                    sound.play()
            })
        }

        // Crickets
        {
            const sound = this.register({
                group: 'crickets',
                    path: 'sounds/crickets/Crickets.mp3',
                autoplay: true,
                loop: true,
                volume: this.game.dayCycles.intervalEvents.get('night').inInterval ? 0.65 : 0
            })

            this.game.dayCycles.events.on('night', (inInterval) =>
            {
                gsap.to(sound, { volume: inInterval ? 0.65 : 0, duration: 15, overwrite: true })
            })
        }

        // Jingle bells
        this.register({
            group: 'jingleBells',
            path: 'sounds/jingleBells/Mountain Audio - Christmas Bells.mp3',
            autoplay: true,
            loop: true,
            volume: 0,
            onPlaying: (item) =>
            {
                const sine = Math.sin(this.game.ticker.elapsedScaled * 0.1) * 0.5 + 0.5
                const targetVolume = Math.max(0, this.game.weather.snow.value) * 0.35 * sine

                const easing = targetVolume > item.volume ? 0.005 : 0.05
                item.volume += (targetVolume - item.volume) * this.game.ticker.deltaScaled * easing
            }
        })

        // Rain
        this.register({
            group: 'rain',
            path: 'sounds/rain/soundjay_rain-on-leaves_main-01.mp3',
            autoplay: true,
            loop: true,
            volume: 0,
            onPlaying: (item) =>
            {
                const snowAttenuation = remapClamp(this.game.weather.snow.value, 0, 0.6, 1, 0)
                const rainVolume = remapClamp(this.game.weather.rain.value, 0.1, 0.6, 0, 1)
                item.volume = rainVolume * snowAttenuation
            }
        })

        // Wind
        this.register({
            group: 'wind',
            path: 'sounds/wind/13582-wind-in-forest-loop.mp3',
            autoplay: true,
            loop: true,
            volume: 0,
            onPlaying: (item) =>
            {
                item.volume = Math.pow(remapClamp(this.game.weather.wind.value, 0.3, 1, 0, 1), 3) * 0.7
            }
        })

        // Waves
        this.register({
            group: 'waves',
            path: 'sounds/waves/lake-waves.mp3',
            autoplay: true,
            loop: true,
            volume: 0,
            onPlaying: (item) =>
            {
                const distanceToSide = Math.min(
                    this.game.terrain.size / 2 - Math.abs(this.game.player.position.x),
                    this.game.terrain.size / 2 - Math.abs(this.game.player.position.z)
                )
                item.volume = Math.pow(remapClamp(distanceToSide, 0, 40, 1, 0.1), 2) * 0.7
            }
        })

        // Oven fire (Project Area + Cookie Area)
        {
            const positions = []
            if(this.game.world.areas?.cookie)
                positions.push(this.game.world.areas.cookie.references.items.get('spawner')[0].position)
            if(this.game.world.areas?.projects)
                positions.push(this.game.world.areas.projects.references.items.get('oven')[0].position)

            if(positions.length)
            {
                this.game.audio.register({
                    group: 'ovenFire',
                    path: 'sounds/fire/Mountain Audio - Fire Burning in a Wood Stove 1.mp3',
                    autoplay: true,
                    loop: true,
                    volume: 0.8,
                    positions: positions,
                    distanceFade: 13,
                })
            }
        }

        // Campfire (Lab Area + Bonfire Area)
        {
            const positions = []
            if(this.game.world.areas?.lab)
                positions.push(this.game.world.areas.lab.references.items.get('fire')[0].position)

            if(positions.length)
            {
                this.game.audio.register({
                    group: 'campfire',
                    path: 'sounds/fire/Fire Burning.mp3',
                    autoplay: true,
                    loop: true,
                    volume: 1,
                    positions: positions,
                    distanceFade: 13,
                })
            }
        }
    }

    setOneOffs()
    {
        this.register({
            group: 'discChange',
            path: 'sounds/jukebox/DVDPlayerChangeDisc_BW.49824.mp3',
            autoplay: false,
            loop: false,
            volume: 0.3,
        })
        
        this.register({
            group: 'slide',
            path: 'sounds/mecanism/slide.mp3',
            autoplay: false,
            volume: 0.18
        })

        this.register({
            group: 'click',
            path: 'sounds/mecanism/click.mp3',
            autoplay: false,
            volume: 0.25,
            onPlay: (item, isOpen = true) =>
            {
                item.rate = isOpen ? 1 : 0.6
            }
        })

        this.register({
            group: 'assemble',
            path: 'sounds/mecanism/assemble.mp3',
            autoplay: false,
            volume: 0.3
        })

        // Hits default
        {
            const paths = [
                [ 'sounds/hits/defaults/Stone_Hit_Crash_106-2.mp3', 0.35 ],
                [ 'sounds/hits/defaults/Stone_Hit_Crash_071-1.mp3', 0.35 ],
                [ 'sounds/hits/defaults/Stone_Hit_Crash_106-1.mp3', 0.35 ],
                [ 'sounds/hits/defaults/Impact Soft 01.mp3', 0.8 ],
                [ 'sounds/hits/defaults/Impact Soft 02.mp3', 0.8 ],
                [ 'sounds/hits/defaults/Impact Soft 03.mp3', 0.8 ],
                [ 'sounds/hits/defaults/Impact Soft 04.mp3', 0.8 ],
            ]

            for(const [path, baseVolume] of paths)
            {
                this.register({
                    group: 'hitDefault',
                    path: path,
                    autoplay: false,
                    volume: baseVolume,
                    antiSpam: 0.1,
                    positions: new THREE.Vector3(),
                    distanceFade: 20,
                    onPlay: (item, force, position) =>
                    {
                        item.positions[0].copy(position)
                        const forceVolume = remapClamp(force, 0, 200, 0, 1)
                        item.volume = baseVolume * forceVolume
                        item.rate = 0.9 + Math.random() * 0.2
                    }
                })
            }
        }

        // Hits bricks
        {
            const paths = [
                [ 'sounds/hits/bricks/24445 brick light hitting-full-2.mp3', 0.6 ],
                [ 'sounds/hits/bricks/41559 Stone brick fall hit 01-full-1.mp3', 0.6 ],
                [ 'sounds/hits/bricks/41563 Stone brick fall hit 05-full-1.mp3', 0.6 ],
                [ 'sounds/hits/bricks/BrickSetDown_BW.5803-1.mp3', 0.6 ],
            ]

            for(const [path, baseVolume] of paths)
            {
                this.register({
                    group: 'hitBrick',
                    path: path,
                    autoplay: false,
                    volume: baseVolume,
                    antiSpam: 0.1,
                    positions: new THREE.Vector3(),
                    distanceFade: 20,
                    onPlay: (item, force, position) =>
                    {
                        item.positions[0].copy(position)
                        item.volume = baseVolume * Math.pow(remapClamp(force, 5, 20, 0, 1), 2)
                        item.rate = 0.9 + Math.random() * 0.2
                    }
                })
            }
        }

        // Hits metal
        {
            const paths = [
                [ 'sounds/hits/metal/EQUIPTact_Fire Gear_SDFIRE0411.mp3', 0.6 ],
                [ 'sounds/hits/metal/Metal Clip Hit.mp3', 0.6 ],
                [ 'sounds/hits/metal/Metalic 3.mp3', 0.6 ],
            ]

            for(const [path, baseVolume] of paths)
            {
                this.register({
                    group: 'hitMetal',
                    path: path,
                    autoplay: false,
                    volume: baseVolume,
                    antiSpam: 0.1,
                    positions: new THREE.Vector3(),
                    distanceFade: 20,
                    onPlay: (item, force, position) =>
                    {
                        item.positions[0].copy(position)
                        item.volume = baseVolume * Math.pow(remapClamp(force, 5, 20, 0, 1), 2)
                        item.rate = 0.9 + Math.random() * 0.2
                    }
                })
            }
        }
    }

    setMute()
    {
        this.mute = {}

        this.mute.active = false

        this.mute.toggle = () =>
        {
            if(this.mute.active)
                this.mute.deactivate()
            else
                this.mute.activate()
        }

        this.mute.activate = () =>
        {
            if(this.mute.active)
                return
            
            Howler.mute(true)
            this.mute.active = true
            localStorage.setItem('soundToggle', '1')
            document.documentElement.classList.add('is-audio-muted')
            this.events.trigger('muteChange', [ true ])
        }

        this.mute.deactivate = () =>
        {
            if(!this.mute.active)
                return
            
            Howler.mute(false)
            this.mute.active = false
            localStorage.setItem('soundToggle', '0')
            document.documentElement.classList.remove('is-audio-muted')
            this.events.trigger('muteChange', [ false ])
        }

        // From local storage
        const soundToggleLocal = localStorage.getItem('soundToggle')
        if(soundToggleLocal !== null && soundToggleLocal === '1')
            this.mute.activate()

        // Inputs keyboard
        this.game.inputs.addActions([
            { name: 'mute', categories: [ 'intro', 'modal', 'menu', 'racing', 'cinematic', 'wandering' ], keys: [ 'Keyboard.l' ] },
        ])
        this.game.inputs.events.on('mute', (action) =>
        {
            if(action.active)
                this.mute.toggle()
        })

        // Tab focus / blur
        window.addEventListener('blur', () =>
        {
            Howler.mute(true)

            if(this.playlist?.current)
                this.playlist.current.sound?.pause()
        })

        window.addEventListener('focus', () =>
        {
            if(!this.mute.active)
            {
                Howler.mute(false)

                if(this.playlist?.current)
                    this.playlist.current.sound?.play()
            }
        })

    }

    update()
    {
        this.globalRate = this.game.time.scale / this.game.time.defaultScale
        this.groups.forEach((group) =>
        {
            for(const item of group.items)
            {
                // Apply tick binding
                if(typeof item.onPlaying === 'function')
                {
                    item.onPlaying(item)
                }

                // Positional and distance fade
                let distanceFadeMultiplier = 1
                if(item.positions && item.howl.playing())
                {
                    let closestDistance = Infinity
                    let closestPosition = null

                    for(const position of item.positions)
                    {
                        const distance = position.distanceTo(this.game.view.focusPoint.position)

                        if(distance < closestDistance)
                        {
                            closestDistance = distance
                            closestPosition = position
                        }
                    }

                    const cameraRelativePosition = closestPosition.clone()
                    cameraRelativePosition.applyMatrix4(this.game.view.camera.matrixWorldInverse)
                    cameraRelativePosition.normalize()
                    cameraRelativePosition.z *= 0.1

                    if(item.distanceFade)
                    {
                        distanceFadeMultiplier = remapClamp(closestDistance, 0, item.distanceFade, 1, 0)
                    }

                    if(distanceFadeMultiplier > 0)
                        item.howl.pos(cameraRelativePosition.x, cameraRelativePosition.y, cameraRelativePosition.z)
                }

                // Rate (apply global too)
                item.howl.rate(clamp(item.rate * this.globalRate, 0.5, 4))

                // Volume
                const volume = item.volume * distanceFadeMultiplier
                item.howl.volume(item.volume * distanceFadeMultiplier)

                item.howl.mute(volume < 0.01)
            }
        })
    }
}
