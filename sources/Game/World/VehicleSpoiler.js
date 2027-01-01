import * as THREE from 'three/webgpu'
import { color } from 'three/tsl'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'

import {
    SPOILER_VARIANTS,
    nextVariantIndex,
    computeMount,
} from '../utilities/vehicleSpoilerMath.js'

// Re-exported so consumers can import everything spoiler-related from one place.
export { SPOILER_VARIANTS, nextVariantIndex, computeMount }

// Body parts that must never contribute to the mounting bounding box.
const EXCLUDED_PART = /^(wheel|antenna|cell|energy|light|blinker|stoplights|headlights|backlights)/i

const DUCKTAIL_DEFAULT_VARIANT = 1

// Airfoil-ish cross section extruded along Z (the car width).
function createWingGeometry(chord, thickness, span)
{
    const shape = new THREE.Shape()

    shape.moveTo(-chord * 0.5, 0)
    shape.quadraticCurveTo(-chord * 0.42, thickness * 0.55, -chord * 0.1, thickness * 0.5)
    shape.quadraticCurveTo(chord * 0.28, thickness * 0.42, chord * 0.5, 0)
    shape.quadraticCurveTo(chord * 0.28, -thickness * 0.42, -chord * 0.1, -thickness * 0.5)
    shape.quadraticCurveTo(-chord * 0.42, -thickness * 0.55, -chord * 0.5, 0)

    const geometry = new THREE.ExtrudeGeometry(shape, {
        depth: span,
        bevelEnabled: false,
        curveSegments: 8,
        steps: 1,
    })
    geometry.translate(0, 0, -span / 2)
    geometry.computeVertexNormals()

    return geometry
}

export class VehicleSpoiler
{
    constructor(game, chassis, parts)
    {
        this.game = game
        this.chassis = chassis
        this.parts = parts

        // Mounting frame derived from the painted body shell (chassis local).
        this.mount = computeMount(this.computeBodyBox())

        this.darkMaterial = new MeshDefaultMaterial({ colorNode: color(0x1b1b1f) })
        this.darkMaterial.shadowSide = THREE.BackSide

        this.root = new THREE.Group()
        this.root.name = 'vehicleSpoiler'
        this.chassis.add(this.root)

        this.groups = []
        for(let i = 0; i < SPOILER_VARIANTS.length; i++)
        {
            const group = new THREE.Group()
            group.name = `spoiler-${SPOILER_VARIANTS[i].id}`
            group.visible = false
            this.root.add(group)
            this.groups.push(group)
        }

        this.buildDucktail()
        this.buildGtWing()
        this.buildRallyWing()

        // Keep the ducktail in sync with the active paint reward.
        this.rewardCallback = () =>
        {
            if(this.ducktailMesh)
                this.ducktailMesh.material = this.getBodyPaintedMaterial()
        }
        this.game.achievements.events.on('rewardActiveChange', this.rewardCallback)
        this.rewardCallback()

        // Persisted on the game so a Konami model swap keeps the selection.
        const stored = Number.parseInt(this.game.spoilerVariant, 10)
        const initial = Number.isInteger(stored) && stored >= 0 && stored < SPOILER_VARIANTS.length
            ? stored
            : DUCKTAIL_DEFAULT_VARIANT

        this.setVariant(initial)

        this.setupDebugPanel()
    }

    // Body shell bounding box expressed in chassis local coordinates.
    computeBodyBox()
    {
        this.chassis.updateMatrixWorld(true)

        const inverseChassis = new THREE.Matrix4().copy(this.chassis.matrixWorld).invert()
        const box = new THREE.Box3()
        const tmpMatrix = new THREE.Matrix4()
        const vertex = new THREE.Vector3()

        this.chassis.traverse((child) =>
        {
            if(!child.isMesh || EXCLUDED_PART.test(child.name))
                return

            const position = child.geometry?.attributes?.position
            if(!position)
                return

            tmpMatrix.multiplyMatrices(inverseChassis, child.matrixWorld)

            for(let i = 0; i < position.count; i++)
            {
                vertex.fromBufferAttribute(position, i).applyMatrix4(tmpMatrix)
                box.expandByPoint(vertex)
            }
        })

        return box
    }

    getBodyPaintedMaterial()
    {
        return this.parts.bodyPainted?.material ?? this.darkMaterial
    }

    makeMesh(geometry, material)
    {
        const mesh = new THREE.Mesh(geometry, material)
        mesh.castShadow = true
        mesh.receiveShadow = true
        mesh.material.shadowSide = THREE.BackSide
        return mesh
    }

    buildDucktail()
    {
        const { rearX, deckY, halfSpan } = this.mount

        // Slim lip hugging the sloping tail deck, rounded leading edge.
        // Span kept inside the painted shell so the tips don't float over the
        // fenders (tuned from the 0.94 spec factor after browser inspection).
        const chord = 0.26
        const thickness = 0.05
        const span = 2 * halfSpan * 0.80

        const geometry = createWingGeometry(chord, thickness, span)
        this.ducktailMesh = this.makeMesh(geometry, this.getBodyPaintedMaterial())
        // This material is shared with the body shell and must never be
        // disposed by destroy() (see the shared-material handling there).
        this.ducktailMesh.userData.sharedMaterial = true
        this.ducktailMesh.position.set(rearX + chord / 2, deckY + thickness / 2, 0)
        this.ducktailMesh.rotation.z = THREE.MathUtils.degToRad(8)
        this.groups[1].add(this.ducktailMesh)
    }

    buildGtWing()
    {
        const { rearX, deckY, halfSpan } = this.mount

        const postHeight = 0.34
        const chord = 0.34
        const thickness = 0.05
        const span = 2 * halfSpan

        const group = this.groups[2]

        const postGeometry = new THREE.BoxGeometry(0.08, postHeight, 0.05)
        for(const side of [-1, 1])
        {
            const post = this.makeMesh(postGeometry, this.darkMaterial)
            post.position.set(rearX + 0.10, deckY + postHeight / 2, side * halfSpan * 0.55)
            group.add(post)
        }

        const wing = this.makeMesh(createWingGeometry(chord, thickness, span), this.darkMaterial)
        wing.position.set(rearX + 0.12, deckY + postHeight, 0)
        wing.rotation.z = THREE.MathUtils.degToRad(-10)
        group.add(wing)
    }

    buildRallyWing()
    {
        const { rearX, deckY, halfSpan } = this.mount

        const postHeight = 0.50
        const chord = 0.40
        const thickness = 0.05
        const span = 2 * halfSpan * 1.06

        const group = this.groups[3]

        const postGeometry = new THREE.BoxGeometry(0.08, postHeight, 0.05)
        for(const side of [-1, 1])
        {
            const post = this.makeMesh(postGeometry, this.darkMaterial)
            post.position.set(rearX + 0.12, deckY + postHeight / 2, side * halfSpan * 0.62)
            group.add(post)
        }

        const wingY = deckY + postHeight
        const wing = this.makeMesh(createWingGeometry(chord, thickness, span), this.darkMaterial)
        wing.position.set(rearX + 0.14, wingY, 0)
        wing.rotation.z = THREE.MathUtils.degToRad(-14)
        group.add(wing)

        // End plates rising above each tip.
        const endPlateGeometry = new THREE.BoxGeometry(chord * 0.85, 0.12, 0.025)
        for(const side of [-1, 1])
        {
            const endPlate = this.makeMesh(endPlateGeometry, this.darkMaterial)
            endPlate.position.set(rearX + 0.14, wingY + 0.03, side * span / 2)
            group.add(endPlate)
        }
    }

    setupDebugPanel()
    {
        if(!this.game.debug?.active || !this.game.materials?.debugPanel)
            return

        const panel = this.game.materials.debugPanel.addFolder({ title: 'vehicleSpoiler' })

        const proxy = {
            variant: this.variant,
        }
        Object.defineProperty(proxy, 'variant', {
            enumerable: true,
            configurable: true,
            get: () => this.variant,
            set: (value) => this.setVariant(value),
        })

        this.debugBinding = panel.addBinding(proxy, 'variant', {
            options: {
                'No spoiler': 0,
                'Ducktail': 1,
                'GT wing': 2,
                'Rally wing': 3,
            },
        })
    }

    setVariant(index)
    {
        const next = ((index % SPOILER_VARIANTS.length) + SPOILER_VARIANTS.length) % SPOILER_VARIANTS.length

        this.variant = next

        for(let i = 0; i < this.groups.length; i++)
            this.groups[i].visible = i === next

        this.game.spoilerVariant = next

        if(this.debugBinding && typeof this.debugBinding.refresh === 'function')
            this.debugBinding.refresh()

        return next
    }

    next()
    {
        const nextIndex = nextVariantIndex(this.variant, 1)
        this.setVariant(nextIndex)

        this.game.notifications.show(`Spoiler: ${SPOILER_VARIANTS[nextIndex].label}`, '', 4, null, 'spoilerVariant')

        return nextIndex
    }

    destroy()
    {
        // Unbind the reward callback owned by this instance.
        if(this.rewardCallback)
        {
            this.game.achievements.events.off('rewardActiveChange', this.rewardCallback)
            this.rewardCallback = null
        }

        if(this.debugBinding && typeof this.debugBinding.dispose === 'function')
            this.debugBinding.dispose()

        // The ducktail reuses the body-painted material, which belongs to the
        // vehicle model and is disposed with it; never dispose it here. It is
        // marked at build time so this also holds when parts.bodyPainted is
        // missing and getBodyPaintedMaterial() fell back to darkMaterial.
        const sharedMaterials = new Set()
        if(this.parts?.bodyPainted?.material)
            sharedMaterials.add(this.parts.bodyPainted.material)

        const disposedGeometries = new Set()
        const disposedMaterials = new Set()

        this.root.traverse((child) =>
        {
            if(!child.isMesh)
                return

            if(child.geometry && !disposedGeometries.has(child.geometry))
            {
                disposedGeometries.add(child.geometry)
                child.geometry.dispose?.()
            }

            const material = child.material
            if(!material || child.userData.sharedMaterial || sharedMaterials.has(material) || disposedMaterials.has(material))
                return

            disposedMaterials.add(material)
            material.dispose?.()
        })

        this.root.removeFromParent()

        this.groups = []
        this.ducktailMesh = null
        this.debugBinding = null
    }
}
