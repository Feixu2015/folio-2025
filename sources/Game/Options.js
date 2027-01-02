import { Game } from './Game.js'
import { formatMs } from './utilities/playtimeLimit.js'

export class Options
{
    constructor()
    {
        this.game = Game.getInstance()
        this.element = this.game.menu.items.get('options').contentElement

        this.setSound()
        this.setQuality()
        this.setRespawn()
        this.setReset()
        this.setRenderer()
        this.setServer()
    }

    setSound()
    {
        const element = this.element.querySelector('.js-audio-toggle')

        element.addEventListener('click', this.game.audio.mute.toggle)
    }

    setQuality()
    {
        const element = this.element.querySelector('.js-quality-toggle')
        const text = element.querySelector('span')
        text.textContent = this.game.quality.level === 0 ? 'High' : 'Low'

        element.addEventListener('click', () =>
        {
            this.game.quality.changeLevel(this.game.quality.level === 0 ? 1 : 0)
        })

        this.game.quality.events.on('change', () =>
        {
            text.textContent = this.game.quality.level === 0 ? 'High' : 'Low'
        })
    }

    setRespawn()
    {
        const element = this.element.querySelector('.js-respawn')

        element.addEventListener('click', () =>
        {
            this.game.player.respawn()
            this.game.menu.close()
        })
    }

    setReset()
    {
        const element = this.element.querySelector('.js-reset')

        element.addEventListener('click', () =>
        {
            this.game.reset()
            this.game.menu.close()
        })
    }

    setRenderer()
    {        
        if(this.game.rendering.renderer.backend.isWebGLBackend)
        {
            const element = this.element.querySelector('.js-renderer')
            element.classList.remove('is-success')
            element.classList.add('is-danger')

            const text = element.querySelector('span')
            text.textContent = 'WebGL'

            const tooltip = element.querySelector('.js-tooltip')
            tooltip.innerHTML = /* html */`Your browser is <strong>not compatible</strong> with WebGPU resulting in performance loss`
        }
    }

    setServer()
    {
        const element = this.element.querySelector('.js-server')
        const text = element.querySelector('span')
        const tooltip = element.querySelector('.js-tooltip')

        const update = (connected) =>
        {
            if(connected)
            {
                element.classList.add('is-success')
                element.classList.remove('is-danger')

                text.textContent = 'Online'

                tooltip.innerHTML = /* html */`Enjoy the <strong>multiplayer</strong> features`
            }
            else
            {
                element.classList.remove('is-success')
                element.classList.add('is-danger')
                text.textContent = 'Offline'

                tooltip.innerHTML = /* html */`Should be back soon`
            }
        }

        update(this.game.server.connected)

        this.game.server.events.on('connected', () =>
        {
            update(true)
        })
        this.game.server.events.on('disconnected', () =>
        {
            update(false)
        })
    }

    // ------------------------------------------------------- gameplay features

    /**
     * V0 wiring for the gameplay options (weather/time, Kids mode, feature page
     * entries). Called by Game.init after the feature managers are installed.
     */
    setGameplayFeatures()
    {
        this.setWeatherAndTime()
        this.setKidsMode()
        this.setFeatureEntries()
    }

    setWeatherAndTime()
    {
        const control = this.game.weatherControl
        if(!control)
            return

        const speedElement = this.element.querySelector('.js-time-speed')
        if(speedElement)
        {
            speedElement.value = String(control.getTimeState().speedFactor)
            speedElement.addEventListener('change', () => control.setSpeed(Number(speedElement.value)))
        }

        for(const button of this.element.querySelectorAll('.js-time-preset'))
        {
            button.addEventListener('click', () =>
            {
                control.applyPreset('time', button.dataset.preset)
                this.updateNaturalCycle()
            })
        }

        for(const button of this.element.querySelectorAll('.js-weather-preset'))
        {
            button.addEventListener('click', () =>
            {
                control.applyPreset('weather', button.dataset.preset)
                this.updateNaturalCycle()
            })
        }

        const restoreButton = this.element.querySelector('.js-restore-natural')
        if(restoreButton)
        {
            restoreButton.addEventListener('click', () =>
            {
                // 解除时间与天气 override，并把倍速复位到 1 ×（BVC D6 最小修复）
                control.clearOverrides(3)
                control.setSpeed(1)
                if(speedElement)
                    speedElement.value = '1'
                this.updateNaturalCycle()
            })
        }

        this.updateNaturalCycle()

        // override 强度随 gsap 过渡衰减，轮询同步按钮可用态/高亮态
        setInterval(() => this.updateNaturalCycle(), 500)
    }

    /**
     * 同步「Restore natural」按钮状态：有预设/override 时可用并高亮，
     * 恢复自然后禁用并去掉高亮（恢复动作进行中的 3s 过渡期内仍保持高亮）。
     */
    updateNaturalCycle()
    {
        const control = this.game.weatherControl
        if(!control)
            return

        const restoreButton = this.element.querySelector('.js-restore-natural')
        if(!restoreButton)
            return

        const state = control.getTimeState()
        const hasOverride = Boolean(state.timePreset || state.weatherPreset) || state.overrideActive

        restoreButton.disabled = !hasOverride
        restoreButton.classList.toggle('is-active', hasOverride)

        const speedElement = this.element.querySelector('.js-time-speed')
        if(speedElement)
            speedElement.value = String(state.speedFactor)
    }

    setKidsMode()
    {
        const kidMode = this.game.kidMode
        if(!kidMode)
            return

        const toggleElement = this.element.querySelector('.js-kidmode-toggle')
        const remainingElement = this.element.querySelector('.js-kidmode-remaining')

        toggleElement.checked = kidMode.getStatus().enabled
        toggleElement.addEventListener('change', () => kidMode.setEnabled(toggleElement.checked))

        const update = () =>
        {
            const status = kidMode.getStatus()

            // 禁用时不展示冷却/剩余时间（时钟可能仍停留在 LOCKED，避免误导）
            if(!status.enabled)
                remainingElement.textContent = 'Kids mode off'
            else if(status.state === 'LOCKED' || status.state === 'COOLDOWN')
                remainingElement.textContent = `Cooling down: ${formatMs(status.cooldownRemainingMs)}`
            else
                remainingElement.textContent = `Remaining this session: ${formatMs(status.remainingMs)}`
        }

        update()

        setInterval(update, 500)
    }

    setFeatureEntries()
    {
        const musicButton = this.element.querySelector('.js-open-music')
        if(musicButton)
        {
            musicButton.addEventListener('click', () => this.game.menu.open('music'))
        }

        const decorationButton = this.element.querySelector('.js-open-decoration')
        if(decorationButton)
        {
            decorationButton.addEventListener('click', () => this.game.menu.open('decoration'))
        }
    }
}