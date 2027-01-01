import * as THREE from 'three/webgpu'
import CameraControls from 'camera-controls'
import { Game } from './Game.js'
import { clamp, lerp, remap, smoothstep } from './utilities/maths.js'
import { mix, uniform, vec4, Fn, positionGeometry, attribute } from 'three/tsl'
import gsap from 'gsap'
import { Pointer } from './Inputs/Pointer.js'
import { Inputs } from './Inputs/Inputs.js'
import { alea } from 'seedrandom'
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js'
import { Line2 } from 'three/examples/jsm/lines/webgpu/Line2.js'

import {
    MODE_DEFAULT,
    MODE_FREE,
    MODE_CHASE,
    computeChaseEye,
    computeChaseLookTarget,
    chaseDistanceScale,
    wrapAngle,
    extractYaw,
    followYaw,
    dampAlpha,
    evaluateTransition,
    clampAboveGround,
} from './utilities/chaseCameraMath.js'

// Pure chase-camera helpers, re-exported for API/test compatibility.
export {
    MODE_DEFAULT,
    MODE_FREE,
    MODE_CHASE,
    computeChaseEye,
    computeChaseLookTarget,
    chaseDistanceScale,
    wrapAngle,
    extractYaw,
    followYaw,
    dampAlpha,
    evaluateTransition,
    clampAboveGround,
}

CameraControls.install( { THREE: THREE } )

const rng = new alea('speedLines')

// Projection parameters per camera mode. The render camera always carries one
// of these two sets; they are applied (and refreshed) at the final camera layer.
const DEFAULT_FOV = 25
const DEFAULT_NEAR = 0.1
const CHASE_FOV = 55
const CHASE_NEAR = 0.1
const GAMEPAD_L3_HOLD = 0.4           // seconds, long-press L3 => toggle view


export class View
{
    static MODE_DEFAULT = MODE_DEFAULT
    static MODE_FREE = MODE_FREE
    static MODE_CHASE = MODE_CHASE

    constructor(idealRatio = 1920 / 1080)
    {
        this.game = Game.getInstance()

        this.mode = View.MODE_DEFAULT
        this.userMode = null               // last mode explicitly chosen by the player (protects CHASE from area overrides)
        this.viewToggleVisible = false     // touch button visibility cache
        this.l3Time = 0                    // gamepad L3 hold timer (view toggle)
        this.l3Fired = false
        this.guideShown = false            // one-time "how to switch view" hint
        this.defaultHintShown = false      // one-time "back to the far view" hint
        this.position = new THREE.Vector3()
        this.delta = new THREE.Vector3()
        this.idealRatio = idealRatio
        this.ratioOverflow = Math.max(1, this.idealRatio / this.game.viewport.ratio) - 1

        if(this.game.debug.active)
        {
            this.debugPanel = this.game.debug.panel.addFolder({
                title: '🎥 View',
                expanded: false,
            })

            this.debugPanel.addBinding(
                this,
                'mode',
                {
                    options:
                    {
                        default: View.MODE_DEFAULT,
                        free: View.MODE_FREE,
                        chase: View.MODE_CHASE,
                    }
                }
            ).on('change', () =>
            {
                this.setMode(this.mode, true)
            })
        }

        this.setFocusPoint()
        this.setZoom()
        this.setSpherical()
        this.setRoll()
        this.setCameras()
        this.setChase()
        this.setOptimalArea()
        this.setFree()
        this.setCinematic()
        this.setSpeedLines()
        this.setMapControls()

        this.game.ticker.events.on('tick', () =>
        {
            this.update()
        }, 7)

        this.update()

        this.game.viewport.events.on('change', () =>
        {
            this.resize()
        })

        this.game.viewport.events.on('throttleChange', () =>
        {
            this.throttleResize()
        }, 1)

        // Toggle (available outside debug, in both wandering and racing filters)
        this.game.inputs.addActions([
            { name: 'viewToggle', categories: [ 'wandering', 'racing' ], keys: [ 'Keyboard.KeyV' ] }
        ])

        this.game.inputs.events.on('viewToggle', (action) =>
        {
            if(action.active)
            {
                this.toggleMode()
            }
        })

        // Touch button
        this.game.inputs.interactiveButtons.events.on('viewToggle', () =>
        {
            this.toggleMode()
        })
    }

    toggleMode()
    {
        // Frozen while a transition is running or a cinematic is playing
        if(this.transition.active || this.cinematic.active)
            return

        // Production policy: default view <-> behind-the-car chase view.
        // MODE_FREE stays reachable through the debug panel only.
        this.setMode(this.mode === View.MODE_CHASE ? View.MODE_DEFAULT : View.MODE_CHASE, true)
    }

    setMode(mode, user = false)
    {
        // A system/area switch (user === false) must not silently override an
        // explicit player choice of the chase view.
        if(! user && this.userMode === View.MODE_CHASE && mode !== View.MODE_CHASE)
            return

        const previousMode = this.mode
        this.mode = mode

        if(user)
            this.userMode = mode

        if(previousMode === mode)
            return

        this.freeMode.enabled = this.mode === View.MODE_FREE
        this.freeMode.setTarget(this.focusPoint.position.x, this.focusPoint.position.y, this.focusPoint.position.z)
        this.freeMode.setPosition(this.camera.position.x, this.camera.position.y, this.camera.position.z)

        // The snap exists to leave the free camera instantly; it makes no sense
        // for the rigid chase anchor, so it is skipped when entering CHASE.
        if(this.mode !== View.MODE_CHASE)
            this.focusPoint.smoothedPosition.copy(this.focusPoint.position)

        if(this.mode === View.MODE_CHASE)
        {
            // Enter on the current heading so the camera starts behind the car
            // instead of snapping to a fixed world angle.
            const vehicle = this.game.physicalVehicle
            this.chase.yaw = extractYaw(vehicle.forward, this.chase.yaw)
            this.chase.yawInit = true
            this.chase.smoothedAnchor.copy(vehicle.position)

            // Third-person zoom state must not leak into the chase distance
            this.zoom.toggle = 0
            this.zoom.toggleLast = - 1
            this.showChaseHint()
        }
        else if(previousMode === View.MODE_CHASE && this.mode === View.MODE_DEFAULT)
        {
            this.showDefaultHint()
        }

        this.startTransition()
    }

    startTransition()
    {
        this.transition.active = true
        this.transition.t = 0
        this.transition.fromPos.copy(this.camera.position)
        this.transition.fromQuat.copy(this.camera.quaternion)
        // Snapshot the projection so the transition can interpolate it too.
        this.transition.fromFov = this.camera.fov
        this.transition.fromNear = this.camera.near
    }

    // Projection parameters the render camera must carry for a given mode.
    cameraProjection(mode)
    {
        if(mode === View.MODE_CHASE)
            return { fov: this.chase.fov, near: this.chase.near }

        return { fov: DEFAULT_FOV, near: DEFAULT_NEAR }
    }

    // Apply the active mode's projection to the render camera. During a
    // transition the FOV/near are interpolated from the snapshot towards the
    // target; once idle (or at t >= 1) the exact target values are written,
    // which guarantees no drift in the final projection matrix.
    applyCameraProjection()
    {
        const target = this.cameraProjection(this.mode)
        let fov = target.fov
        let near = target.near

        if(this.transition.active)
        {
            const t = clamp(this.transition.t, 0, 1)
            const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(- 2 * t + 2, 3) / 2
            fov = lerp(this.transition.fromFov, target.fov, eased)
            near = lerp(this.transition.fromNear, target.near, eased)
        }

        if(this.camera.fov !== fov || this.camera.near !== near)
        {
            this.camera.fov = fov
            this.camera.near = near
            this.camera.updateProjectionMatrix()
        }
    }

    // Platform-aware wording for "how to toggle the view". Notifications are
    // English by convention; the verb matches the current input device.
    viewTogglePhrase()
    {
        if(this.game.inputs.mode === Inputs.MODE_TOUCH)
            return 'Tap Camera'

        if(this.game.inputs.mode === Inputs.MODE_GAMEPAD)
            return 'Hold L3'

        return 'Press V'
    }

    // Short, verb-first wording shared by the toggle notifications (no internal
    // camera jargon). Notifications are English by convention.
    showChaseHint()
    {
        if(this.chase.hintShown)
            return

        this.chase.hintShown = true

        const html = /* html */`
            <div class="top">
                <div class="title">Behind the car<br />${this.viewTogglePhrase()} to go back</div>
            </div>
        `

        this.game.notifications.show(html, '', 4, null, 'chaseView')
    }

    showDefaultHint()
    {
        if(this.defaultHintShown)
            return

        this.defaultHintShown = true

        const html = /* html */`
            <div class="top">
                <div class="title">Far view<br />${this.viewTogglePhrase()} to switch views</div>
            </div>
        `

        this.game.notifications.show(html, '', 4, null, 'defaultView')
    }

    // BVC-05: one-time proactive hint shown the first time the player reaches
    // a drivable state (inputs filter 'wandering' is added when the intro ends).
    // Gated on the same filter used for the touch button, so it never fires
    // during the intro or while a menu / modal owns the inputs.
    updateWanderingGuide()
    {
        if(this.guideShown)
            return

        // Drivable states (same gate as the touch Camera button).
        if(! this.game.inputs.filters.has('wandering') && ! this.game.inputs.filters.has('racing'))
            return

        this.guideShown = true

        const html = /* html */`
            <div class="top">
                <div class="title">Camera<br />${this.viewTogglePhrase()} to switch views</div>
            </div>
        `

        this.game.notifications.show(html, '', 5, null, 'viewToggleGuide')
    }

    setFocusPoint()
    {
        const defaultRespawn = this.game.respawns.getDefault()
        
        this.focusPoint = {}
        this.focusPoint.trackedPosition = new THREE.Vector3(defaultRespawn.position.x, 0, defaultRespawn.position.z)
        this.focusPoint.isTracking = true
        this.focusPoint.position = this.focusPoint.trackedPosition.clone()
        this.focusPoint.smoothedPosition = this.focusPoint.trackedPosition.clone()
        this.focusPoint.isEased = true
        this.focusPoint.easing = 1
        this.focusPoint.magnet = {}
        this.focusPoint.magnet.active = true
        this.focusPoint.magnet.multiplier = 0.25

        const focusActionsNames = [
            'forward',
            'right',
            'backward',
            'left',
            'boost',
            'brake',
            'respawn',
            'suspensions',
            'suspensionsFront',
            'suspensionsBack',
            'suspensionsRight',
            'suspensionsLeft',
            'suspensionsFrontLeft',
            'suspensionsFrontRight',
            'suspensionsBackRight',
            'suspensionsBackLeft',
            'interact',
            'whisper'
        ]
        this.game.inputs.events.on('actionStart', (action) =>
        {
            if(focusActionsNames.indexOf(action.name) !== -1)
                this.focusPoint.isTracking = true
        })

        this.focusPoint.helper = new THREE.Mesh(new THREE.SphereGeometry(0.5, 32, 32), new THREE.MeshBasicNodeMaterial({ color: new THREE.Color('orange').multiplyScalar(4), wireframe: false }))
        this.focusPoint.helper.visible = false
        this.focusPoint.helper.userData.preventPreRender = true
        this.game.scene.add(this.focusPoint.helper)

        if(this.game.debug.active)
        {
            const zoomDebugPanel = this.debugPanel.addFolder({
                title: 'Magnet',
                expanded: true,
            })
            zoomDebugPanel.addBinding(this.focusPoint.magnet, 'multiplier', { min: 0, max: 1, step: 0.0001 })
        }
    }

    setOptimalArea()
    {
        this.optimalArea = {}
        this.optimalArea.needsUpdate = true
        this.optimalArea.position = new THREE.Vector3()
        this.optimalArea.basePosition = new THREE.Vector3()
        this.optimalArea.nearPosition = new THREE.Vector3()
        this.optimalArea.farPosition = new THREE.Vector3()
        this.optimalArea.nearDistance = null
        this.optimalArea.farDistance = null
        this.optimalArea.radius = 0
        this.optimalArea.raycaster = new THREE.Raycaster()
        this.optimalArea.quad2 = [
            { base: new THREE.Vector2(), offseted: new THREE.Vector2(), helper: null },
            { base: new THREE.Vector2(), offseted: new THREE.Vector2(), helper: null },
            { base: new THREE.Vector2(), offseted: new THREE.Vector2(), helper: null },
            { base: new THREE.Vector2(), offseted: new THREE.Vector2(), helper: null },
        ]

        this.optimalArea.floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)

        // // Helper
        // this.optimalArea.quad2Helper = {}

        // const geometry = new LineGeometry()
        // geometry.setPositions([
        //     0, 0, 0,
        //     0, 0, 0,
        //     0, 0, 0,
        //     0, 0, 0
        // ])

        // const material = new THREE.Line2NodeMaterial({
        //     color: new THREE.Color('orange').multiplyScalar(4),
        //     linewidth: 10
        // })

        // this.optimalArea.quad2Helper = new Line2(geometry, material)
        // this.optimalArea.quad2Helper.computeLineDistances()
        // this.game.scene.add(this.optimalArea.quad2Helper)

        this.optimalArea.update = () =>
        {
            // Save state
            const savedPosition = this.defaultCamera.position.clone()
            const savedQuaternion = this.defaultCamera.quaternion.clone()

            // Reset with max radius
            let radiusMax = (this.spherical.radius.edges.max + this.ratioOverflow * this.spherical.radius.nonIdealRatioOffset)

            if(this.game.quality.level === 0)
                radiusMax *= 1 - this.zoom.speedAmplitude
            
            const offset = new THREE.Vector3()
            offset.setFromSphericalCoords(radiusMax, this.spherical.phi, this.spherical.theta)

            this.defaultCamera.position.set(0, 0, 0).add(offset)
            this.defaultCamera.lookAt(new THREE.Vector3())
            this.defaultCamera.updateProjectionMatrix()
            this.defaultCamera.updateWorldMatrix()

            // First near/far diagonal
            this.optimalArea.raycaster.setFromCamera(new THREE.Vector2(1, -1), this.defaultCamera)
            this.optimalArea.raycaster.ray.intersectPlane(this.optimalArea.floorPlane, this.optimalArea.nearPosition)
            this.optimalArea.quad2[0].base.x = this.optimalArea.nearPosition.x
            this.optimalArea.quad2[0].base.y = this.optimalArea.nearPosition.z

            this.optimalArea.raycaster.setFromCamera(new THREE.Vector2(-1, 1), this.defaultCamera)
            this.optimalArea.raycaster.ray.intersectPlane(this.optimalArea.floorPlane, this.optimalArea.farPosition)
            this.optimalArea.quad2[2].base.x = this.optimalArea.farPosition.x
            this.optimalArea.quad2[2].base.y = this.optimalArea.farPosition.z

            const centerA = this.optimalArea.nearPosition.clone().lerp(this.optimalArea.farPosition, 0.5)

            // Second near/far diagonal
            this.optimalArea.raycaster.setFromCamera(new THREE.Vector2(-1, -1), this.defaultCamera)
            this.optimalArea.raycaster.ray.intersectPlane(this.optimalArea.floorPlane, this.optimalArea.nearPosition)
            this.optimalArea.quad2[3].base.x = this.optimalArea.nearPosition.x
            this.optimalArea.quad2[3].base.y = this.optimalArea.nearPosition.z

            this.optimalArea.raycaster.setFromCamera(new THREE.Vector2(1, 1), this.defaultCamera)
            this.optimalArea.raycaster.ray.intersectPlane(this.optimalArea.floorPlane, this.optimalArea.farPosition)
            this.optimalArea.quad2[1].base.x = this.optimalArea.farPosition.x
            this.optimalArea.quad2[1].base.y = this.optimalArea.farPosition.z

            const centerB = this.optimalArea.nearPosition.clone().lerp(this.optimalArea.farPosition, 0.5)

            // Center between the two diagonal centers
            this.optimalArea.basePosition = centerA.clone().lerp(centerB, 0.5)

            // Radius
            this.optimalArea.radius = this.optimalArea.basePosition.distanceTo(this.optimalArea.farPosition)

            // Distances
            this.optimalArea.raycaster.setFromCamera(new THREE.Vector2(0, -1), this.defaultCamera)
            this.optimalArea.raycaster.ray.intersectPlane(this.optimalArea.floorPlane, this.optimalArea.nearPosition)

            this.optimalArea.raycaster.setFromCamera(new THREE.Vector2(0, 1), this.defaultCamera)
            this.optimalArea.raycaster.ray.intersectPlane(this.optimalArea.floorPlane, this.optimalArea.farPosition)
            
            this.optimalArea.nearDistance = this.defaultCamera.position.distanceTo(this.optimalArea.nearPosition)
            this.optimalArea.farDistance = this.defaultCamera.position.distanceTo(this.optimalArea.farPosition)

            // Put back state
            this.defaultCamera.position.copy(savedPosition)
            this.defaultCamera.quaternion.copy(savedQuaternion)

            // Save
            this.optimalArea.needsUpdate = false
        }
    }

    setZoom()
    {
        this.zoom = {}
        this.zoom.baseRatio = 0.6
        this.zoom.ratio = this.zoom.baseRatio
        this.zoom.smoothedRatio = this.zoom.baseRatio
        this.zoom.speedAmplitude = - 0.4
        this.zoom.speedEdge = { min: 5, max: 40 }
        this.zoom.sensitivity = 0.05
        this.zoom.toggle = 0
        this.zoom.toggleLast = -1

        this.game.inputs.addActions([
            { name: 'zoom',    categories: [ 'wandering', 'racing' ], keys: [ 'Wheel.roll' ] },
            { name: 'zoomToggle',  categories: [ 'wandering', 'racing' ], keys: [ 'Gamepad.r3' ] },
        ])

        this.game.inputs.events.on('zoom', (action) =>
        {
            if(this.transition.active)
                return

            // Behind-the-car: the wheel adjusts the chase distance.
            if(this.mode === View.MODE_CHASE)
            {
                this.chase.zoomBase -= action.value * this.zoom.sensitivity
                this.chase.zoomBase = clamp(this.chase.zoomBase, 0, 1)
                return
            }

            this.zoom.baseRatio -= action.value * this.zoom.sensitivity
            this.zoom.baseRatio = clamp(this.zoom.baseRatio, 0, 1)
        })

        this.game.inputs.events.on('zoomToggle', (action) =>
        {
            if(this.transition.active)
                return

            if(action.active)
            {
                this.zoom.toggle -= this.zoom.toggleLast
                this.zoom.toggleLast = this.zoom.toggle
            }
            else
            {
                this.zoom.toggle = 0
            }
        })

        if(this.game.debug.active)
        {
            const zoomDebugPanel = this.debugPanel.addFolder({
                title: 'Zoom',
                expanded: false,
            })
            zoomDebugPanel.addBinding(this.zoom, 'speedAmplitude', { min: 0, max: 1, step: 0.001 })
            zoomDebugPanel.addBinding(this.zoom, 'speedEdge', { min: 0, max: 100, step: 0.001 })
            zoomDebugPanel.addBinding(this.zoom, 'sensitivity', { min: 0, max: 0.5, step: 0.0001 })
        }
    }

    setSpherical()
    {
        this.spherical = {}
        this.spherical.phi = Math.PI * (this.game.quality.level === 0 ? 0.31 : 0.27)
        this.spherical.theta = Math.PI * 0.25

        this.spherical.radius = {}
        this.spherical.radius.edges = { min: 15, max: 30 }
        this.spherical.radius.current = lerp(this.spherical.radius.edges.min, this.spherical.radius.edges.max, 1 - this.zoom.smoothedRatio)
        this.spherical.radius.nonIdealRatioOffset = 9

        this.spherical.offset = new THREE.Vector3()
        this.spherical.offset.setFromSphericalCoords(this.spherical.radius.current, this.spherical.phi, this.spherical.theta)

        if(this.game.debug.active)
        {
            const sphericalDebugPanel = this.debugPanel.addFolder({
                title: 'Spherical',
                expanded: false,
            })
            sphericalDebugPanel.addBinding(this.spherical, 'phi', { min: 0, max: Math.PI * 0.5, step: 0.001 })
            sphericalDebugPanel.addBinding(this.spherical, 'theta', { min: - Math.PI, max: Math.PI, step: 0.001 })
            sphericalDebugPanel.addBinding(this.spherical.radius, 'edges', { min: 0, max: 100, step: 0.001 })
        }
    }

    setRoll()
    {
        this.roll = {}
        this.roll.value = 0
        this.roll.velocity = 0
        this.roll.speed = 0
        this.roll.damping = 4
        this.roll.pullStrength = 100
        this.roll.kickStrength = 1
        
        this.roll.kick = (strength = 1) =>
        {
            this.roll.speed = strength * this.roll.kickStrength * (Math.random() < 0.5 ? - 1 : 1)
        }

        if(this.game.debug.active)
        {
            const rollDebugPanel = this.debugPanel.addFolder({
                title: 'Roll',
                expanded: false,
            })
            rollDebugPanel
                .addButton({ title: 'kick' })
                .on('click', () =>
                {
                    this.roll.kick()
                })

            rollDebugPanel.addBinding(this.roll, 'damping', { min: 0, max: 20, step: 0.1 })
            rollDebugPanel.addBinding(this.roll, 'pullStrength', { min: 0, max: 400, step: 0.1 })
            rollDebugPanel.addBinding(this.roll, 'kickStrength', { min: 0, max: 10, step: 0.1 })
        }
    }

    setCameras()
    {
        this.camera = new THREE.PerspectiveCamera(DEFAULT_FOV, this.game.viewport.ratio, DEFAULT_NEAR, 200)
        this.camera.position.setFromSphericalCoords(this.spherical.radius.current, this.spherical.phi, this.spherical.theta)

        this.defaultCamera = this.camera.clone()
        this.freeCamera = this.camera.clone()

        // Chase camera keeps its own FOV / near plane so switching back to the
        // default view never has to restore parameters.
        this.chaseCamera = this.camera.clone()
        this.chaseCamera.fov = CHASE_FOV
        this.chaseCamera.near = CHASE_NEAR
        this.chaseCamera.updateProjectionMatrix()

        this.game.scene.add(this.camera, this.defaultCamera, this.freeCamera, this.chaseCamera)

        this.cameraHelper = new THREE.CameraHelper(this.defaultCamera)
        this.cameraHelper.visible = false
        this.cameraHelper.userData.preventPreRender = true
        this.game.scene.add(this.cameraHelper)

        if(this.game.debug.active)
        {
            this.debugPanel.addBinding(this.cameraHelper, 'visible', { label: 'cameraHelper' })
        }
    }

    setChase()
    {
        this.chase = {}
        // Camera anchor in the vehicle frame, rotated by yaw only (+X front,
        // +Y up, +Z right). Values derived from the default.glb bounding box.
        // `chase.yaw` is an azimuth (atan2(z, x)); chaseCameraMath.js owns the
        // rotation convention shared with extractYaw()/followYaw().
        this.chase.offset = new THREE.Vector3(- 4.5, 2.2, 0.8)
        this.chase.targetForward = 1.0              // look target distance ahead of the anchor (m)
        this.chase.targetHeight = 0.2               // look target height above the anchor (m)
        this.chase.fov = CHASE_FOV
        this.chase.near = CHASE_NEAR
        this.chase.arcHeightEnter = 1.2             // transition arc height when entering CHASE (m)
        this.chase.arcHeightExit = 1.8              // transition arc height when leaving CHASE (m)
        this.chase.yawK = 6                         // yaw damping coefficient (1/s)
        this.chase.posSmoothing = 20                // anchor damping (1/s), filters suspension jitter
        this.chase.groundMargin = 0.4               // clampAboveGround margin
        this.chase.zoomBase = 0.5                   // 0..1, larger = closer (mapped by chaseDistanceScale)
        this.chase.hintShown = false

        this.chase.yaw = 0
        this.chase.yawInit = false
        this.chase.smoothedAnchor = new THREE.Vector3()
        this.chase.smoothedQuaternion = new THREE.Quaternion()

        this.transition = {}
        this.transition.active = false
        this.transition.t = 0
        this.transition.duration = 0.55
        this.transition.fromPos = new THREE.Vector3()
        this.transition.fromQuat = new THREE.Quaternion()
        this.transition.fromFov = DEFAULT_FOV      // projection snapshot at transition start
        this.transition.fromNear = DEFAULT_NEAR

        if(this.game.debug.active)
        {
            const chaseDebugPanel = this.debugPanel.addFolder({
                title: 'Chase',
                expanded: false,
            })
            chaseDebugPanel.addBinding(this.chase.offset, 'x', { label: 'offset x', min: - 7, max: - 3, step: 0.01 })
            chaseDebugPanel.addBinding(this.chase.offset, 'y', { label: 'offset y', min: 1.6, max: 3.2, step: 0.01 })
            chaseDebugPanel.addBinding(this.chase.offset, 'z', { label: 'offset z', min: - 1.2, max: 1.2, step: 0.01 })
            chaseDebugPanel.addBinding(this.chase, 'targetForward', { min: 0, max: 3, step: 0.01 })
            chaseDebugPanel.addBinding(this.chase, 'targetHeight', { min: - 0.2, max: 0.8, step: 0.01 })
            chaseDebugPanel.addBinding(this.chase, 'fov', { min: 45, max: 65, step: 0.1 })
            chaseDebugPanel.addBinding(this.chase, 'zoomBase', { label: 'zoom', min: 0, max: 1, step: 0.005 })
            chaseDebugPanel.addBinding(this.chase, 'yawK', { min: 3, max: 12, step: 0.1 })
            chaseDebugPanel.addBinding(this.chase, 'posSmoothing', { min: 0, max: 40, step: 0.5 })
        }
    }

    updateChaseCamera()
    {
        const vehicle = this.game.physicalVehicle
        const delta = this.game.ticker.delta

        // Anchor: damp the vehicle position so suspension jitter never reaches
        // the camera; yaw does the actual "stay behind the car" work.
        // posSmoothing = 0 means rigid (no lag).
        const alphaPos = this.chase.posSmoothing > 0
            ? dampAlpha(this.chase.posSmoothing, delta)
            : 1
        this.chase.smoothedAnchor.lerp(vehicle.position, alphaPos)

        // Yaw: shortest-arc damped follow of the car's heading. The yaw is an
        // azimuth (atan2(z, x)); pitch/roll are deliberately ignored, so a
        // flipped car cannot tumble the view.
        const targetYaw = extractYaw(vehicle.forward, this.chase.yaw)
        this.chase.yaw = followYaw(this.chase.yaw, targetYaw, this.chase.yawK, delta)

        const scale = chaseDistanceScale(this.chase.zoomBase)
        const eye = computeChaseEye(this.chase.offset, this.chase.smoothedAnchor, this.chase.yaw, scale)
        const grounded = clampAboveGround(eye, 0, this.chase.groundMargin)

        const target = computeChaseLookTarget(
            this.chase.smoothedAnchor,
            this.chase.yaw,
            this.chase.targetForward,
            this.chase.targetHeight
        )

        const up = new THREE.Vector3(0, 1, 0)
        const matrix = new THREE.Matrix4().lookAt(grounded, target, up)
        const quaternion = new THREE.Quaternion().setFromRotationMatrix(matrix)
        this.chase.smoothedQuaternion.slerp(quaternion, alphaPos)

        this.chaseCamera.position.copy(grounded)
        this.chaseCamera.quaternion.copy(this.chase.smoothedQuaternion)
    }

    updateTransition(delta)
    {
        this.transition.t += delta / this.transition.duration
        const t = Math.min(1, this.transition.t)

        const arcHeight = this.mode === View.MODE_CHASE
            ? this.chase.arcHeightEnter
            : this.chase.arcHeightExit

        const result = evaluateTransition(
            t,
            this.transition.fromPos,
            this.transition.fromQuat,
            this.camera.position,
            this.camera.quaternion,
            arcHeight
        )

        this.camera.position.copy(result.position)
        this.camera.quaternion.copy(result.quaternion)

        if(this.transition.t >= 1)
            this.transition.active = false
    }

    // BVC-02: view toggle on gamepad is a long-press of L3 (>= 0.4 s).
    // L3's only existing binding is "honk" (Player.js), so the sole side
    // effect is a single honk at press; respawn / interact are never touched.
    updateGamepadL3(delta)
    {
        const pressed = Boolean(this.game.inputs.gamepad?.buttons?.l3?.pressed)

        if(! pressed || this.transition.active || this.cinematic.active)
        {
            this.l3Time = 0
            this.l3Fired = false
            return
        }

        this.l3Time += delta
        if(this.l3Time >= GAMEPAD_L3_HOLD && ! this.l3Fired)
        {
            this.l3Fired = true
            this.toggleMode()
        }
    }

    updateTouchButton()
    {
        const shouldShow = this.game.inputs.filters.has('wandering') || this.game.inputs.filters.has('racing')
        if(shouldShow === this.viewToggleVisible)
            return

        this.viewToggleVisible = shouldShow
        this.game.inputs.interactiveButtons[shouldShow ? 'addItems' : 'removeItems']([ 'viewToggle' ])
    }

    setFree()
    {
        this.freeMode = new CameraControls(this.freeCamera, this.game.domElement)
        this.freeMode.enabled = this.mode === View.MODE_FREE
        this.freeMode.smoothTime = 0.075
        this.freeMode.draggingSmoothTime = 0.075
        this.freeMode.dollySpeed = 0.2
    }

    setCinematic()
    {
        this.cinematic = {}
        this.cinematic.active = false
        this.cinematic.progress = 0
        this.cinematic.position = new THREE.Vector3()
        this.cinematic.target = new THREE.Vector3()
        this.cinematic.dummy = this.camera.clone()
        this.cinematic.nonIdealRatioOffset = 10

        // this.cinematic.targetHelper = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicNodeMaterial({ color: '#ff00ff', wireframe: true }))
        // this.cinematic.targetHelper.userData.preventPreRender = true
        // this.game.scene.add(this.cinematic.targetHelper)

        this.cinematic.start = (position, target) =>
        {
            this.cinematic.active = true
            this.cinematic.position = position.clone()
            this.cinematic.target = target.clone()

            this.cinematic.targetHelper?.position.copy(this.cinematic.target)

            if(this.ratioOverflow > 0)
            {
                const delta = this.cinematic.position.clone().sub(this.cinematic.target).setLength(this.ratioOverflow * this.cinematic.nonIdealRatioOffset)
                this.cinematic.position.add(delta)
            }

            gsap.to(this.cinematic, { progress: 1, duration: 1.5, ease: 'power2.inOut', overwrite: true })
            gsap.to(this.game.rendering.cheapDOFPass.strength, { value: 0, duration: 1.5, ease: 'power2.inOut', overwrite: true })
        }

        this.cinematic.end = () =>
        {
            this.cinematic.active = false
            gsap.to(this.cinematic, { progress: 0, duration: 1, ease: 'power2.inOut', overwrite: true })
            gsap.to(this.game.rendering.cheapDOFPass.strength, { value: 1.5, duration: 1.5, ease: 'power2.inOut', overwrite: true })
        }
    }

    setSpeedLines()
    {
        this.speedLines = {}
        this.speedLines.strength = 0
        this.speedLines.smoothedStrength = uniform(this.speedLines.strength)
        this.speedLines.worldTarget = new THREE.Vector3()
        this.speedLines.clipSpaceTarget = uniform(new THREE.Vector3())
        this.speedLines.speed = uniform(12)

        const linesCount = 30
        const positionArray = new Float32Array(linesCount * 3 * 3)
        const timeRandomnessArray = new Float32Array(linesCount * 3)
        const distanceArray = new Float32Array(linesCount * 3)
        const tipnessArray = new Float32Array(linesCount * 3)
        const maxDistance = Math.hypot(1, 1)

        for(let i = 0; i < linesCount; i++)
        {
            const i9 = i * 9
            const i3 = i * 3

            // Base vertex
            const vertexMiddle = new THREE.Vector2(0, 1)
            const angle = Math.PI * 2 * rng()
            vertexMiddle.rotateAround(new THREE.Vector2(), angle)

            // Side vertices 
            const thickness = rng() * 0.01 + 0.002
            const vertexLeft = vertexMiddle.clone().rotateAround(new THREE.Vector2(), thickness)
            const vertexRight = vertexMiddle.clone().rotateAround(new THREE.Vector2(), - thickness)
            
            // Distance to center
            vertexMiddle.multiplyScalar(maxDistance)
            vertexLeft.multiplyScalar(maxDistance)
            vertexRight.multiplyScalar(maxDistance)

            // Position
            positionArray[i9 + 0] = vertexLeft.x
            positionArray[i9 + 1] = vertexLeft.y
            positionArray[i9 + 2] = 0
            
            positionArray[i9 + 3] = vertexMiddle.x
            positionArray[i9 + 4] = vertexMiddle.y
            positionArray[i9 + 5] = 0

            positionArray[i9 + 6] = vertexRight.x
            positionArray[i9 + 7] = vertexRight.y
            positionArray[i9 + 8] = 0

            // Time randomness
            timeRandomnessArray[i3 + 0] = i
            timeRandomnessArray[i3 + 1] = i
            timeRandomnessArray[i3 + 2] = i

            // Distance
            const distance = rng() * 0.4 + 0.4
            distanceArray[i3 + 0] = distance
            distanceArray[i3 + 1] = distance
            distanceArray[i3 + 2] = distance

            // Tipness
            tipnessArray[i3 + 0] = 0
            tipnessArray[i3 + 1] = 1
            tipnessArray[i3 + 2] = 0
        }

        this.speedLines.geometry = new THREE.BufferGeometry()
        this.speedLines.geometry.setAttribute('position', new THREE.Float32BufferAttribute(positionArray, 3))
        this.speedLines.geometry.setAttribute('timeRandomness', new THREE.Float32BufferAttribute(timeRandomnessArray, 1))
        this.speedLines.geometry.setAttribute('distance', new THREE.Float32BufferAttribute(distanceArray, 1))
        this.speedLines.geometry.setAttribute('tipness', new THREE.Float32BufferAttribute(tipnessArray, 1))

        this.speedLines.material = new THREE.MeshBasicNodeMaterial({ wireframe: false, depthWrite: false, depthTest: false })
        this.speedLines.material.vertexNode = Fn(() =>
        {
            const timeRandomness = attribute('timeRandomness')
            const distance = attribute('distance')
            const tipness = attribute('tipness')
            
            const osciliation = this.game.ticker.elapsedScaledUniform.mul(this.speedLines.speed).add(timeRandomness).sin().div(2).add(0.5)
            const newPosition = mix(positionGeometry.xy, this.speedLines.clipSpaceTarget.xy, tipness.mul(osciliation).mul(distance).mul(this.speedLines.smoothedStrength))
            
            return vec4(newPosition, 0, 1)
        })()
        this.speedLines.material.outputNode = vec4(1)

        this.speedLines.mesh = new THREE.Mesh(this.speedLines.geometry, this.speedLines.material)
        this.speedLines.mesh.frustumCulled = false
        this.speedLines.mesh.renderOrder = 10
        this.game.scene.add(this.speedLines.mesh)

        // Debug
        if(this.game.debug.active)
        {
            const folder = this.debugPanel.addFolder({
                title: 'Speed lines',
                expanded: false,
            })
            folder.addBinding(this.speedLines, 'strength', { label: 'strength', min: 0, max: 1, step: 0.001 })
            folder.addBinding(this.speedLines.speed, 'value', { label: 'speed', min: 0, max: 100, step: 0.001 })
        }
    }

    resize()
    {
        this.ratioOverflow = Math.max(1, this.idealRatio / this.game.viewport.ratio) - 1

        this.camera.aspect = this.game.viewport.width / this.game.viewport.height
        this.camera.updateProjectionMatrix()

        this.defaultCamera.aspect = this.game.viewport.width / this.game.viewport.height
        this.defaultCamera.updateProjectionMatrix()

        this.freeCamera.aspect = this.game.viewport.width / this.game.viewport.height
        this.freeCamera.updateProjectionMatrix()

        this.chaseCamera.aspect = this.game.viewport.width / this.game.viewport.height
        this.chaseCamera.updateProjectionMatrix()
    }

    throttleResize()
    {
        this.optimalArea.update()
    }

    setMapControls()
    {
        this.game.inputs.addActions([
            { name: 'viewMapPointer', categories: [ 'intro', 'wandering' ], keys: [ 'Pointer.any' ] },
        ])

        this.game.inputs.events.on('viewMapPointer', (action) =>
        {
            if(this.mode === View.MODE_DEFAULT || this.mode === View.MODE_CHASE)
            {
                // Focus point
                if(action.active)
                {
                    // Map (default view only: the chase camera follows the car,
                    // so dragging the world has no meaning there)
                    if(this.mode === View.MODE_DEFAULT && (this.game.inputs.pointer.mode === Pointer.MODE_MOUSE || this.game.inputs.pointer.touches.length >= 2))
                    {
                        this.focusPoint.isTracking = false

                        const mapMovement = new THREE.Vector2(this.game.inputs.pointer.delta.x, this.game.inputs.pointer.delta.y)
                        mapMovement.rotateAround(new THREE.Vector2(), -this.spherical.theta)

                        const smallestSide = Math.min(this.game.viewport.width, this.game.viewport.height)
                        mapMovement.multiplyScalar(10 / smallestSide)

                        this.focusPoint.position.x -= mapMovement.x * 2
                        this.focusPoint.position.z -= mapMovement.y * 2
                    }

                    // Pinch zoom: default view adjusts its radius, chase view
                    // adjusts the chase distance (never the focus point).
                    if(this.mode === View.MODE_CHASE)
                    {
                        this.chase.zoomBase += this.game.inputs.pointer.pinch.distanceDelta * 0.005
                        this.chase.zoomBase = clamp(this.chase.zoomBase, 0, 1)
                    }
                    else
                    {
                        this.zoom.baseRatio += this.game.inputs.pointer.pinch.distanceDelta * 0.005
                        this.zoom.baseRatio = clamp(this.zoom.baseRatio, 0, 1)
                    }
                }
            }
        })
    }

    update()
    {
        // Cockpit-related inputs / UI state
        this.updateGamepadL3(this.game.ticker.delta)
        this.updateTouchButton()
        this.updateWanderingGuide()

        // Gamepad Joystick map controls
        if(this.mode === View.MODE_DEFAULT && this.game.inputs.gamepad.joysticks.right.active && !this.cinematic.active)
        {
            this.focusPoint.isTracking = false

            const mapMovement = new THREE.Vector2(this.game.inputs.gamepad.joysticks.right.x, this.game.inputs.gamepad.joysticks.right.y)
            mapMovement.rotateAround(new THREE.Vector2(), -this.spherical.theta)
            mapMovement.multiplyScalar(20 * this.game.ticker.delta)

            this.focusPoint.position.x += mapMovement.x
            this.focusPoint.position.z += mapMovement.y
        }
        
        // Focus point
        if(this.focusPoint.isTracking)
        {
            this.focusPoint.position.x = this.focusPoint.trackedPosition.x
            this.focusPoint.position.z = this.focusPoint.trackedPosition.z
        }

        if(this.focusPoint.magnet.active)
        {
            const magnetDelta = { x: this.focusPoint.trackedPosition.x - this.focusPoint.position.x, z: this.focusPoint.trackedPosition.z - this.focusPoint.position.z }
            const distanceToMagnet = Math.hypot(magnetDelta.x, magnetDelta.z)
            const magnetStrength = distanceToMagnet * this.focusPoint.magnet.multiplier
            this.focusPoint.position.x += magnetStrength * magnetDelta.x * this.game.ticker.delta
            this.focusPoint.position.z += magnetStrength * magnetDelta.z * this.game.ticker.delta
            // console.log(magnetStrength)
            

            // console.log('---')
            // console.log(distanceToMagnet)
            // console.log(magnetStrength)

        }

        const easing = remap(this.focusPoint.easing, 0, 1, 1, this.game.ticker.delta * 10)
        
        const newSmoothFocusPoint = this.focusPoint.smoothedPosition.clone().lerp(this.focusPoint.position, easing)

        // if(this.game.inputs.mode === Inputs.MODE_TOUCH && this.focusPoint.isTracking)
        // {
        //     if(this.focusPoint.isEased)
        //     {
        //         this.focusPoint.isEased = false
        //         gsap.to(this.focusPoint, { overwrite: true, easing: 0, duration: 1.5, ease: 'power4.out' })
        //     }
        // }
        // else
        // {
        //     if(!this.focusPoint.isEased)
        //     {
        //         this.focusPoint.isEased = true
        //         gsap.to(this.focusPoint, { overwrite: true, easing: 1, duration: 1.5, ease: 'power4.out' })
        //     }
        // }

        const smoothFocusPointDelta = newSmoothFocusPoint.clone().sub(this.focusPoint.smoothedPosition)
        const focusPointSpeed = Math.hypot(smoothFocusPointDelta.x, smoothFocusPointDelta.z) / this.game.ticker.delta
        this.focusPoint.smoothedPosition.copy(newSmoothFocusPoint)

        if(this.focusPoint.helper.visible)
            this.focusPoint.helper.position.copy(newSmoothFocusPoint)
        
        // Default mode
        if(this.mode === View.MODE_DEFAULT)
        {
            // Zoom
            if(this.zoom.toggle !== 0)
            {
                this.zoom.baseRatio += this.zoom.toggle * 0.01
                this.zoom.baseRatio = clamp(this.zoom.baseRatio, 0, 1)
            }

            const zoomSpeedRatio = smoothstep(focusPointSpeed, this.zoom.speedEdge.min, this.zoom.speedEdge.max)
            this.zoom.ratio = this.zoom.baseRatio

            if(this.focusPoint.isTracking && this.game.quality.level === 0)
                this.zoom.ratio += this.zoom.speedAmplitude * zoomSpeedRatio

            this.zoom.smoothedRatio = lerp(this.zoom.smoothedRatio, this.zoom.ratio, this.game.ticker.delta * 10)
        }

        // Chase mode: gamepad r3 drives the chase distance instead of the
        // default view's spherical radius.
        if(this.mode === View.MODE_CHASE && this.zoom.toggle !== 0)
        {
            this.chase.zoomBase += this.zoom.toggle * 0.01
            this.chase.zoomBase = clamp(this.chase.zoomBase, 0, 1)
        }

        // Radius
        const radiusMax = this.spherical.radius.edges.max + this.ratioOverflow * this.spherical.radius.nonIdealRatioOffset
        this.spherical.radius.current = lerp(this.spherical.radius.edges.min, radiusMax, 1 - this.zoom.smoothedRatio)
        this.spherical.offset.setFromSphericalCoords(this.spherical.radius.current, this.spherical.phi, this.spherical.theta)

        // Position
        this.position.copy(this.focusPoint.smoothedPosition).add(this.spherical.offset)

        // Default camera position
        this.delta = this.position.clone().sub(this.defaultCamera.position)
        this.defaultCamera.position.copy(this.position)

        // Default camera look at and roll
        this.defaultCamera.rotation.set(0, 0, 0)
        this.defaultCamera.lookAt(this.focusPoint.smoothedPosition)

        // Roll spring: only meaningful for the default view. Every other mode
        // (chase / free) keeps roll at zero because those cameras carry no
        // vehicle-attitude roll.
        if(this.mode === View.MODE_DEFAULT && ! this.transition.active)
        {
            this.roll.velocity = - this.roll.value * this.roll.pullStrength * this.game.ticker.deltaScaled
            this.roll.speed += this.roll.velocity
            this.roll.value += this.roll.speed * this.game.ticker.deltaScaled
            this.roll.speed *= 1 - this.roll.damping * this.game.ticker.deltaScaled
        }
        else
        {
            this.roll.value = 0
            this.roll.velocity = 0
            this.roll.speed = 0
        }
        this.defaultCamera.rotation.z += this.roll.value

        // Cinematic base transform (applied later, at the final camera layer,
        // so it also works while the chase camera is active)
        let cinematicWeight = 0
        if(this.cinematic.progress > 0)
        {
            this.cinematic.dummy.position.copy(this.cinematic.position)
            this.cinematic.dummy.lookAt(this.cinematic.target)
            cinematicWeight = this.cinematic.progress
        }

        // Mode cameras
        if(this.mode === View.MODE_DEFAULT)
        {
            this.camera.position.copy(this.defaultCamera.position)
            this.camera.quaternion.copy(this.defaultCamera.quaternion)
        }
        else if(this.mode === View.MODE_FREE)
        {
            this.freeMode.update(this.game.ticker.delta)
            this.camera.position.copy(this.freeCamera.position)
            this.camera.quaternion.copy(this.freeCamera.quaternion)
        }
        else if(this.mode === View.MODE_CHASE)
        {
            this.updateChaseCamera()
            this.camera.position.copy(this.chaseCamera.position)
            this.camera.quaternion.copy(this.chaseCamera.quaternion)
        }

        // Transition overrides the mode output, from the actual camera position
        // towards the live endpoint of the target mode
        if(this.transition.active)
            this.updateTransition(this.game.ticker.delta)

        // Cinematic lifted to the final camera layer
        if(cinematicWeight > 0 && ! this.transition.active)
        {
            this.camera.position.lerp(this.cinematic.dummy.position, cinematicWeight)
            this.camera.quaternion.slerp(this.cinematic.dummy.quaternion, cinematicWeight)
        }

        // BVC-01: the render camera must actually carry the active mode's FOV /
        // near plane (the chaseCamera values were previously never applied).
        this.applyCameraProjection()

        // Cameras matrices
        this.camera.updateMatrixWorld()
        this.defaultCamera.updateMatrixWorld()
        this.freeCamera.updateMatrixWorld()
        this.chaseCamera.updateMatrixWorld()
        
        // Optimal area
        if(this.optimalArea.needsUpdate)
            this.optimalArea.update()
        
        this.optimalArea.position
            .copy(this.optimalArea.basePosition)
            .add(new THREE.Vector3(this.focusPoint.smoothedPosition.x, 0, this.focusPoint.smoothedPosition.z))

        for(const point of this.optimalArea.quad2)
        {
            point.offseted.x = point.base.x + this.focusPoint.position.x
            point.offseted.y = point.base.y + this.focusPoint.position.z
        }

        // Helper
        if(this.optimalArea.quad2Helper && this.optimalArea.quad2Helper.visible)
        {
            const geometry = new LineGeometry()
            geometry.setPositions([
                this.optimalArea.quad2[0].offseted.x, 0.5, this.optimalArea.quad2[0].offseted.y,
                this.optimalArea.quad2[1].offseted.x, 0.5, this.optimalArea.quad2[1].offseted.y,
                this.optimalArea.quad2[2].offseted.x, 0.5, this.optimalArea.quad2[2].offseted.y,
                this.optimalArea.quad2[3].offseted.x, 0.5, this.optimalArea.quad2[3].offseted.y,
                this.optimalArea.quad2[0].offseted.x, 0.5, this.optimalArea.quad2[0].offseted.y,
            ])

            this.optimalArea.quad2Helper.geometry = geometry
        }

        // Speed lines
        this.speedLines.clipSpaceTarget.value.copy(this.speedLines.worldTarget)
        this.speedLines.clipSpaceTarget.value.project(this.camera)

        // Speed lines run at full strength in every mode (previously halved in
        // the cockpit; the chase view is their classic use case).
        const targetSpeedLinesStrength = this.speedLines.strength
        this.speedLines.smoothedStrength.value = lerp(this.speedLines.smoothedStrength.value, targetSpeedLinesStrength, this.game.ticker.delta * 2)
    }
}