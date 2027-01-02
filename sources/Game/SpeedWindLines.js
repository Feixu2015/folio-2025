import * as THREE from 'three/webgpu'
import { color, uniform } from 'three/tsl'

import { MeshDefaultMaterial } from './Materials/MeshDefaultMaterial.js'
import {
    intensityFromSpeed,
    spawnIntervalMs,
    opacityForIntensity,
    lifetimeMs,
    resolveAnchors,
} from './utilities/windLinesMath.js'

// Spoiler wind lines: a small pool of subtle ribbons anchored to the active
// spoiler tips. Speed-driven (intensity), pooled (<= 8), distance-gated.
//
// Deliberately separate from World/WindLines.js:
//   - WindLines: weather-driven ambient streaks around the focus point.
//   - SpeedWindLines: speed/boost-driven streaks attached to the spoiler.
//
// Install API for V0:
//   import { install } from './SpeedWindLines.js'
//   this.speedWindLines = install(this)   // idempotent, returns the instance

const POOL_SIZE = 8
const MAX_CAMERA_DISTANCE = 60

const MIN_LENGTH = 0.25
const MAX_LENGTH = 2.4
const MIN_THICKNESS = 0.015
const MAX_THICKNESS = 0.045

// Near-white multiplied by a low factor keeps the streaks below the bloom
// threshold and visually quiet.
const COLOR_FACTOR_MIN = 0.45

const FADE_IN_RATIO = 0.2
const FADE_OUT_RATIO = 0.6

const clamp01 = (value) => Math.min(1, Math.max(0, value))

const smoothstep = (value, min, max) =>
{
    const x = clamp01((value - min) / (max - min))
    return x * x * (3 - 2 * x)
}

const lerp = (start, end, ratio) => start + (end - start) * ratio

class WindLineSlot
{
    constructor(game, colorFactor, index)
    {
        this.index = index
        this.alpha = uniform(0)

        // One thin unit band per slot; scaled/rotated every frame.
        this.geometry = new THREE.PlaneGeometry(1, 1)

        // MeshDefaultMaterial keeps the pipeline (lighting/fog/shadows)
        // optional; these streaks are additive-looking UI-grade visuals, so we
        // strip everything that is not needed and cap the alpha well below the
        // bloom threshold.
        this.material = new MeshDefaultMaterial({
            colorNode: color(0xffffff).mul(colorFactor),
            alphaNode: this.alpha,
            side: THREE.DoubleSide,
            transparent: true,
            depthWrite: false,
            alphaTest: 0,
            hasCoreShadows: false,
            hasDropShadows: false,
            hasLightBounce: false,
            hasFog: false,
            hasWater: false,
            hasReveal: false,
        })

        this.mesh = new THREE.Mesh(this.geometry, this.material)
        this.mesh.visible = false
        this.mesh.renderOrder = 2
        this.mesh.frustumCulled = false
        game.scene.add(this.mesh)

        this.active = false
        this.age = 0
        this.lifetime = 0
        this.strength = 1
        this.thickness = MIN_THICKNESS
        this.side = 1
    }

    deactivate()
    {
        this.active = false
        this.mesh.visible = false
        this.alpha.value = 0
    }
}

export class SpeedWindLines
{
    constructor(game)
    {
        this.game = game

        // Debug / E2E observable state.
        this.enabled = true
        this.intensityMultiplier = 1
        this.intensity = 0
        this.visibleCount = 0

        this.pool = []
        this.spawnAccumulator = 0
        this.anchorCursor = 0

        this.colorFactor = uniform(COLOR_FACTOR_MIN)

        for(let i = 0; i < POOL_SIZE; i++)
            this.pool.push(new WindLineSlot(game, this.colorFactor, i))

        // Scratch objects (no per-frame allocation).
        this._anchorLocal = new THREE.Vector3()
        this._anchorWorld = new THREE.Vector3()
        this._chassisPosition = new THREE.Vector3()
        this._cameraPosition = new THREE.Vector3()
        this._backward = new THREE.Vector3()
        this._mid = new THREE.Vector3()
        this._toCamera = new THREE.Vector3()
        this._xAxis = new THREE.Vector3()
        this._yAxis = new THREE.Vector3()
        this._zAxis = new THREE.Vector3()
        this._basis = new THREE.Matrix4()

        if(game.debug?.active && game.debug.panel)
        {
            this.debugPanel = game.debug.panel.addFolder({
                title: '🪁 Spoiler Wind Lines',
                expanded: false,
            })

            this.debugPanel.addBinding(this, 'enabled', { label: 'enabled' })
            this.debugPanel.addBinding(this, 'intensityMultiplier', {
                label: 'intensity x',
                min: 0,
                max: 3,
                step: 0.01,
            })
        }

        this.tickCallback = () => this.update()
        // Priority 12 per task book. Events.trigger iterates orders ascending,
        // so this runs after View (7) / VisualVehicle (8) and before render
        // (998); speed values come from PhysicsVehicle priority 5.
        game.ticker.events.on('tick', this.tickCallback, 12)
    }

    /**
     * Resolve the live spoiler mount. Returns null when the vehicle or spoiler
     * is absent (before World.step(1) or after a model swap).
     */
    resolveSpoiler()
    {
        const visualVehicle = this.game.world?.visualVehicle
        const spoiler = visualVehicle?.spoiler
        const chassis = spoiler?.chassis

        if(!spoiler || !chassis || !spoiler.mount)
            return null

        const variant = Number.isInteger(spoiler.variant)
            ? spoiler.variant
            : Number.parseInt(this.game.spoilerVariant, 10)

        return {
            spoiler,
            chassis,
            mount: spoiler.mount,
            variant: Number.isInteger(variant) ? variant : 0,
        }
    }

    countActive()
    {
        let count = 0
        for(const slot of this.pool)
            count += slot.active ? 1 : 0
        return count
    }

    desiredCount(intensity)
    {
        return Math.round(clamp01(intensity) * POOL_SIZE)
    }

    isWithinDistance(chassis)
    {
        const camera = this.game.view?.camera
        if(!camera)
            return true

        chassis.getWorldPosition(this._chassisPosition)
        camera.getWorldPosition(this._cameraPosition)
        return this._chassisPosition.distanceTo(this._cameraPosition) <= MAX_CAMERA_DISTANCE
    }

    spawn(intensity)
    {
        const slot = this.pool.find((item) => !item.active)
        if(!slot)
            return

        slot.active = true
        slot.age = 0
        slot.lifetime = lifetimeMs(intensity)
        slot.strength = 0.55 + Math.random() * 0.45
        slot.thickness = MIN_THICKNESS + Math.random() * (MAX_THICKNESS - MIN_THICKNESS)
        slot.side = this.anchorCursor % 2 === 0 ? -1 : 1
        this.anchorCursor++
    }

    place(slot, chassis, camera, intensity)
    {
        const target = this.currentAnchors?.find((anchor) => anchor.side === slot.side)
        if(!target)
        {
            slot.deactivate()
            return
        }

        // Chassis-local anchor -> world.
        this._anchorLocal.set(target.x, target.y, target.z).applyMatrix4(chassis.matrixWorld)
        this._anchorWorld.copy(this._anchorLocal)

        // Stretch backwards along the car's forward axis (+X local is front).
        this._backward.set(-1, 0, 0).transformDirection(chassis.matrixWorld)

        const length = lerp(MIN_LENGTH, MAX_LENGTH, clamp01(intensity))
        this._mid.copy(this._anchorWorld).addScaledVector(this._backward, length * 0.5)

        slot.mesh.position.copy(this._mid)

        // Camera-facing roll: the ribbon plane always contains the streak
        // direction and turns its normal toward the camera.
        this._xAxis.copy(this._backward)
        camera.getWorldPosition(this._cameraPosition)
        this._toCamera.subVectors(this._cameraPosition, this._mid).normalize()
        this._yAxis.crossVectors(this._xAxis, this._toCamera)
        if(this._yAxis.lengthSq() < 1e-6)
            this._yAxis.set(0, 1, 0)
        this._yAxis.normalize()
        this._zAxis.crossVectors(this._xAxis, this._yAxis).normalize()

        this._basis.makeBasis(this._xAxis, this._yAxis, this._zAxis)
        slot.mesh.quaternion.setFromRotationMatrix(this._basis)
        slot.mesh.scale.set(length, slot.thickness, 1)

        // Fade envelope: quick in, long out.
        const lifeRatio = clamp01(slot.age / slot.lifetime)
        const envelope = smoothstep(lifeRatio, 0, FADE_IN_RATIO) * (1 - smoothstep(lifeRatio, FADE_OUT_RATIO, 1))
        slot.alpha.value = opacityForIntensity(intensity) * slot.strength * envelope
        slot.mesh.visible = true
    }

    deactivateAll()
    {
        for(const slot of this.pool)
            slot.deactivate()
        this.spawnAccumulator = 0
        this.visibleCount = 0
    }

    update()
    {
        const game = this.game
        const physicalVehicle = game.physicalVehicle
        const boosting = !!game.player?.boosting

        const rawIntensity = intensityFromSpeed(
            physicalVehicle?.xzSpeed ?? 0,
            boosting
        )
        this.intensity = rawIntensity

        const intensity = this.enabled ? rawIntensity * this.intensityMultiplier : 0

        const resolved = this.resolveSpoiler()
        if(!resolved || intensity <= 0)
        {
            this.deactivateAll()
            return
        }

        const { chassis } = resolved
        if(!this.isWithinDistance(chassis))
        {
            this.deactivateAll()
            return
        }

        // Anchors follow the currently selected spoiler variant every frame.
        this.currentAnchors = resolveAnchors(resolved.mount, resolved.variant)
        if(this.currentAnchors.length === 0)
        {
            this.deactivateAll()
            return
        }

        const deltaMs = game.ticker.deltaScaled * 1000
        const interval = spawnIntervalMs(intensity, Math.random)

        this.spawnAccumulator += deltaMs
        while(this.spawnAccumulator >= interval)
        {
            this.spawnAccumulator -= interval
            if(this.countActive() < this.desiredCount(intensity))
                this.spawn(intensity)
        }

        const camera = game.view?.camera
        if(!camera)
        {
            this.deactivateAll()
            return
        }

        let visible = 0

        for(const slot of this.pool)
        {
            if(!slot.active)
                continue

            slot.age += deltaMs
            if(slot.age >= slot.lifetime)
            {
                slot.deactivate()
                continue
            }

            this.place(slot, chassis, camera, intensity)
            visible++
        }

        this.visibleCount = visible
    }

    destroy()
    {
        this.game.ticker.events.off('tick', this.tickCallback)

        for(const slot of this.pool)
        {
            slot.deactivate()
            slot.mesh.removeFromParent()
            slot.geometry.dispose()
            slot.material.dispose()
        }

        this.pool = []
        this.currentAnchors = null
    }
}

/**
 * Idempotent install used by V0. Mounts the manager on `game.speedWindLines`.
 */
export function install(game)
{
    if(game.speedWindLines)
        return game.speedWindLines

    game.speedWindLines = new SpeedWindLines(game)
    return game.speedWindLines
}
