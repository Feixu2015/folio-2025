import * as THREE from 'three/webgpu'
import { color } from 'three/tsl'
import { MeshDefaultMaterial } from './Materials/MeshDefaultMaterial.js'
import { BUILTIN_MATERIAL_SIDE } from './utilities/materialSideMath.js'

import {
    ACCESSORY_DEFS,
    DECORATION_STORAGE_KEY,
    PART_DEFS,
    computeAccessoryTransforms,
    computePartRegions,
    emptyState,
    getAccessoryDef,
    getPartDef,
    matchesPartName,
    normalizeHex,
    parseState,
    pointInRegion,
    serializeState,
} from './utilities/vehicleDecorationMath.js'

// Meshes that never belong to the painted body shell (same convention as
// VehicleSpoiler.js:15).
const EXCLUDED_MESH = /^(wheel|antenna|cell|energy|light|blinker|stoplights|headlights|backlights)/i

// Spoiler meshes are unnamed but live under `spoiler-*` groups; they sit above
// the shell and must not influence the painted-shell bounding box.
function isInsideSpoiler(child)
{
    let parent = child.parent

    while(parent)
    {
        if(typeof parent.name === 'string' && /^spoiler([-_.]|$)/i.test(parent.name))
            return true

        parent = parent.parent
    }

    return false
}

// Wing-ish cross section extruded along Z — same recipe as
// VehicleSpoiler.js:19-40 so the accessories read as one family.
function createBladeGeometry(chord, thickness, span)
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
        curveSegments: 6,
        steps: 1,
    })
    geometry.translate(0, 0, -span / 2)
    geometry.computeVertexNormals()

    return geometry
}

export class VehicleDecoration
{
    constructor(game)
    {
        this.game = game

        this.enabled = false
        this.chassis = null
        this.bodyBox = null

        this.state = emptyState()
        this.accessoryGroups = new Map()
        // name -> material, only materials this module created (disposed here).
        this.ownedMaterials = new Map()
        // mesh -> material it had before decoration touched it.
        this.originalMaterials = new Map()
        this.regionOverlays = []
        this.debugBindings = []

        this.paintCallback = () => this.reapplyPartColors()

        this.setup()
    }

    // -------------------------------------------------------------------------
    // Setup
    // -------------------------------------------------------------------------

    setup()
    {
        const vehicle = this.game?.world?.visualVehicle
        this.chassis = vehicle?.parts?.chassis ?? null

        if(!this.chassis)
        {
            console.warn('[decoration] VisualVehicle chassis not found — decoration disabled')
            return
        }

        this.root = new THREE.Group()
        this.root.name = 'vehicleDecoration'
        this.chassis.add(this.root)

        this.darkMaterial = new MeshDefaultMaterial({ colorNode: color(0x1b1b1f) })
        this.darkMaterial.shadowSide = THREE.BackSide

        // Remember what every shell mesh used before decoration touched it, so
        // resetPartColor() can put the model back exactly as it was.
        this.chassis.traverse((child) =>
        {
            if(child.isMesh && !this.originalMaterials.has(child))
                this.originalMaterials.set(child, child.material)
        })

        this.buildAccessories()

        if(this.game.storage)
            this.restoreState(this.game.storage.get(DECORATION_STORAGE_KEY))
        else
            console.warn('[decoration] game.storage missing — decoration will not persist')

        // A paint change rewrites bodyPainted / wheelPainted materials, which
        // would silently wipe decoration colours on those meshes. Re-assert our
        // colours whenever the reward paint changes.
        if(this.game.achievements?.events)
            this.game.achievements.events.on('rewardActiveChange', this.paintCallback)

        this.setupDebugPanel()

        this.enabled = true
    }

    // Painted-shell bounding box in chassis-local space (mirrors
    // VehicleSpoiler.computeBodyBox, same exclusions).
    computeBodyBox()
    {
        this.chassis.updateMatrixWorld(true)

        const inverseChassis = new THREE.Matrix4().copy(this.chassis.matrixWorld).invert()
        const box = new THREE.Box3()
        const tmpMatrix = new THREE.Matrix4()
        const vertex = new THREE.Vector3()

        this.chassis.traverse((child) =>
        {
            // The spoiler subtree is excluded too: its meshes are unnamed and
            // sit above the painted shell, which would inflate bodyBox.max.y and
            // push the hood/roof region boxes off the actual shell (V0 fix).
            if(!child.isMesh || EXCLUDED_MESH.test(child.name) || isInsideSpoiler(child))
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

    getBodyBox()
    {
        if(!this.bodyBox)
            this.bodyBox = this.computeBodyBox()

        return this.bodyBox
    }

    // -------------------------------------------------------------------------
    // Part colours
    // -------------------------------------------------------------------------

    findPartMeshes(partId)
    {
        const def = getPartDef(partId)
        if(!def)
        {
            console.warn(`[decoration] unknown part "${partId}"`)
            return []
        }

        const meshes = []
        this.chassis.traverse((child) =>
        {
            if(child.isMesh && matchesPartName(def, child.name))
                meshes.push(child)
        })

        return meshes
    }

    // Direct recolor when the model has a dedicated named mesh; otherwise fall
    // back to a thin overlay copied out of the painted shell, restricted to the
    // part's chassis-local region.
    resolvePartTargets(partId)
    {
        const def = getPartDef(partId)
        if(!def)
            return null

        const meshes = this.findPartMeshes(partId)
        if(meshes.length > 0)
            return { mode: 'direct', meshes }

        if(!def.sourcePattern)
            return null

        const sourcePattern = new RegExp(def.sourcePattern, 'i')
        let source = null
        this.chassis.traverse((child) =>
        {
            if(!source && child.isMesh && sourcePattern.test(child.name))
                source = child
        })

        if(!source)
        {
            console.warn(`[decoration] no mesh matches part "${partId}" (${def.name}) and no fallback source mesh — skipped`)
            return null
        }

        return { mode: 'region', source, def }
    }

    // Triangles of `source` whose chassis-local centroid falls inside one of the
    // region boxes, rebuilt into a standalone geometry. The overlay copies the
    // source transform, so it sits exactly on the painted shell.
    buildRegionOverlay(source, regions)
    {
        const geometry = source.geometry
        const position = geometry.attributes.position
        if(!position)
            return null

        const normal = geometry.attributes.normal
        const uv = geometry.attributes.uv
        const index = geometry.index

        source.updateWorldMatrix(true, false)
        const inverseChassis = new THREE.Matrix4().copy(this.chassis.matrixWorld).invert()
        const toChassis = new THREE.Matrix4().multiplyMatrices(inverseChassis, source.matrixWorld)

        const vertex = new THREE.Vector3()
        const centroid = new THREE.Vector3()

        const positions = []
        const normals = []
        const uvs = []
        const indices = []

        const triangleCount = index ? index.count / 3 : position.count / 3
        for(let triangle = 0; triangle < triangleCount; triangle++)
        {
            const a = index ? index.getX(triangle * 3) : triangle * 3
            const b = index ? index.getX(triangle * 3 + 1) : triangle * 3 + 1
            const c = index ? index.getX(triangle * 3 + 2) : triangle * 3 + 2

            centroid.set(0, 0, 0)
            for(const vertexIndex of [ a, b, c ])
            {
                vertex.fromBufferAttribute(position, vertexIndex).applyMatrix4(toChassis)
                centroid.add(vertex)
            }
            centroid.multiplyScalar(1 / 3)

            if(!regions.some((region) => pointInRegion(centroid, region)))
                continue

            const base = positions.length / 3
            let corner = 0
            for(const vertexIndex of [ a, b, c ])
            {
                positions.push(...vertex.fromBufferAttribute(position, vertexIndex).toArray())
                if(normal)
                    normals.push(...vertex.fromBufferAttribute(normal, vertexIndex).toArray())
                if(uv)
                    uvs.push(uv.getX(vertexIndex), uv.getY(vertexIndex))

                indices.push(base + corner)
                corner++
            }
        }

        if(indices.length === 0)
            return null

        const regionGeometry = new THREE.BufferGeometry()
        regionGeometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
        if(normal)
            regionGeometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
        if(uv)
            regionGeometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
        regionGeometry.setIndex(indices)

        return regionGeometry
    }

    getOrCreateMaterial(partId, hex)
    {
        const name = `deco:${partId}:${hex}`
        const materials = this.game.materials

        if(!materials)
        {
            console.warn('[decoration] game.materials missing — colour not applied')
            return null
        }

        if(materials.list?.has(name))
            return materials.list.get(name)

        const material = new MeshDefaultMaterial({
            colorNode: color(hex),
            side: BUILTIN_MATERIAL_SIDE,
        })
        material.shadowSide = THREE.BackSide
        // Sits a hair above the painted shell so the two-tone panel never
        // z-fights with the body underneath.
        material.polygonOffset = true
        material.polygonOffsetFactor = -1
        material.polygonOffsetUnits = -1

        materials?.save?.(name, material)
        this.ownedMaterials.set(name, material)

        return material
    }

    releaseMaterialIfUnused(name)
    {
        const material = this.ownedMaterials.get(name)
        if(!material)
            return

        let stillUsed = false
        this.chassis.traverse((child) =>
        {
            if(child.isMesh && child.material === material)
                stillUsed = true
        })

        if(stillUsed)
            return

        this.game.materials?.list?.delete?.(name)
        material.dispose?.()
        this.ownedMaterials.delete(name)
    }

    removeRegionOverlays(partId)
    {
        for(let i = this.regionOverlays.length - 1; i >= 0; i--)
        {
            const overlay = this.regionOverlays[i]
            if(overlay.name !== `decoration-${partId}`)
                continue

            overlay.removeFromParent()
            overlay.geometry.dispose?.()
            this.regionOverlays.splice(i, 1)
        }
    }

    setPartColor(partId, hex)
    {
        if(!this.enabled)
            return false

        return this.applyPartColor(partId, hex)
    }

    // Guard-free application used by restoreState(), which runs inside setup()
    // before `enabled` flips to true. User-facing callers keep the enabled guard
    // above; the two paths must stay behaviourally identical.
    applyPartColor(partId, hex)
    {
        const normalized = normalizeHex(hex)
        if(!normalized)
        {
            console.warn(`[decoration] invalid colour for "${partId}": ${String(hex)}`)
            return false
        }

        const targets = this.resolvePartTargets(partId)
        if(!targets)
            return false

        const material = this.getOrCreateMaterial(partId, normalized)
        if(!material)
            return false

        if(targets.mode === 'direct')
        {
            for(const mesh of targets.meshes)
                mesh.material = material
        }
        else
        {
            // Replace any previous overlay for this part so re-colouring does
            // not stack translucent shells.
            this.removeRegionOverlays(partId)

            const regions = computePartRegions(this.getBodyBox())
            const partRegions = partId === 'trim'
                ? [ regions.trim, regions.trimMirror ]
                : [ regions[partId] ]

            const overlayGeometry = this.buildRegionOverlay(targets.source, partRegions)
            if(!overlayGeometry)
            {
                console.warn(`[decoration] part "${partId}" region is empty — skipped`)
                return false
            }

            const overlay = new THREE.Mesh(overlayGeometry, material)
            overlay.name = `decoration-${partId}`
            overlay.castShadow = true
            overlay.receiveShadow = true
            overlay.position.copy(targets.source.position)
            overlay.quaternion.copy(targets.source.quaternion)
            overlay.scale.copy(targets.source.scale)
            targets.source.parent.add(overlay)
            this.regionOverlays.push(overlay)
        }

        const previous = this.state.parts[partId]
        this.state.parts[partId] = normalized

        if(previous && previous !== normalized)
            this.releaseMaterialIfUnused(`deco:${partId}:${previous}`)

        this.save()

        return true
    }

    resetPartColor(partId)
    {
        if(!this.enabled || !getPartDef(partId))
            return false

        const targets = this.resolvePartTargets(partId)

        if(targets?.mode === 'direct')
        {
            for(const mesh of targets.meshes)
            {
                const original = this.originalMaterials.get(mesh)
                if(original)
                    mesh.material = original
            }
        }

        this.removeRegionOverlays(partId)

        const previous = this.state.parts[partId]
        delete this.state.parts[partId]

        if(previous)
            this.releaseMaterialIfUnused(`deco:${partId}:${previous}`)

        this.save()

        return true
    }

    reapplyPartColors()
    {
        if(!this.enabled)
            return

        const snapshot = { ...this.state.parts }
        for(const partId of Object.keys(snapshot))
        {
            const hex = snapshot[partId]
            const targets = this.resolvePartTargets(partId)
            if(!targets)
                continue

            const material = this.getOrCreateMaterial(partId, hex)
            if(!material)
                continue

            if(targets.mode === 'direct')
            {
                for(const mesh of targets.meshes)
                    mesh.material = material
            }
            // Region overlays keep their own material, so they survive a paint
            // change untouched.
        }
    }

    // -------------------------------------------------------------------------
    // Accessories
    // -------------------------------------------------------------------------

    makeMesh(geometry, material)
    {
        const mesh = new THREE.Mesh(geometry, material)
        mesh.castShadow = true
        mesh.receiveShadow = true
        mesh.material.shadowSide = THREE.BackSide
        return mesh
    }

    buildAccessories()
    {
        const transforms = computeAccessoryTransforms(this.getBodyBox())

        for(const def of ACCESSORY_DEFS)
        {
            const group = new THREE.Group()
            group.name = `accessory-${def.id}`
            group.visible = false

            const { size } = transforms[def.id]

            if(def.id === 'frontLip')
            {
                group.add(this.makeMesh(createBladeGeometry(size.x, size.y, size.z), this.darkMaterial))
            }
            else if(def.id === 'roofBox')
            {
                const halfX = size.x / 2
                const radius = size.y * 0.35
                const shape = new THREE.Shape()
                shape.moveTo(-halfX, 0)
                shape.lineTo(halfX, 0)
                shape.lineTo(halfX, size.y - radius)
                shape.quadraticCurveTo(halfX, size.y, halfX - radius, size.y)
                shape.lineTo(-halfX + radius, size.y)
                shape.quadraticCurveTo(-halfX, size.y, -halfX, size.y - radius)
                shape.closePath()

                const boxGeometry = new THREE.ExtrudeGeometry(shape, {
                    depth: size.z,
                    bevelEnabled: false,
                    curveSegments: 6,
                    steps: 1,
                })
                boxGeometry.translate(0, 0, -size.z / 2)
                boxGeometry.computeVertexNormals()

                group.add(this.makeMesh(boxGeometry, this.darkMaterial))

                // Mounting feet tying the box to the roof.
                const footGeometry = new THREE.BoxGeometry(size.x * 0.18, 0.05, 0.06)
                for(const side of [ -1, 1 ])
                {
                    const foot = this.makeMesh(footGeometry, this.darkMaterial)
                    foot.position.set(side * size.x * 0.28, -0.025, 0)
                    group.add(foot)
                }
            }
            else if(def.id === 'diffuser')
            {
                group.add(this.makeMesh(new THREE.BoxGeometry(size.x, size.y, size.z), this.darkMaterial))

                // Vertical strakes rising into the underbody.
                const strakeGeometry = new THREE.BoxGeometry(size.x * 0.92, size.y * 2.2, 0.02)
                for(const offset of [ -1, 0, 1 ])
                {
                    const strake = this.makeMesh(strakeGeometry, this.darkMaterial)
                    strake.position.set(0, size.y * 0.9, offset * size.z * 0.28)
                    group.add(strake)
                }
            }

            const { position, rotation } = transforms[def.id]
            group.position.set(position.x, position.y, position.z)
            group.rotation.set(rotation.x, rotation.y, rotation.z)

            this.root.add(group)
            this.accessoryGroups.set(def.id, group)
        }
    }

    toggleAccessory(id, visible = true)
    {
        if(!this.enabled)
            return false

        const def = getAccessoryDef(id)
        if(!def)
        {
            console.warn(`[decoration] unknown accessory "${id}"`)
            return false
        }

        const next = this.applyAccessory(id, visible === true)

        this.game.notifications?.show(`Decoration: ${def.label} ${next ? 'on' : 'off'}`, '', 3, null, `decoration-${id}`)

        return next
    }

    // Guard-free visibility flip used by restoreState(); deliberately silent so
    // a page reload does not queue one toast per accessory.
    applyAccessory(id, visible)
    {
        const group = this.accessoryGroups.get(id)
        if(!group)
            return false

        const next = visible === true
        group.visible = next
        this.state.accessories[id] = next
        this.save()

        return next
    }

    // -------------------------------------------------------------------------
    // Persistence
    // -------------------------------------------------------------------------

    getState()
    {
        return serializeState(this.state)
    }

    restoreState(raw)
    {
        const restored = parseState(raw)

        for(const partId of Object.keys(restored.parts))
            this.applyPartColor(partId, restored.parts[partId])

        for(const accessory of ACCESSORY_DEFS)
            this.applyAccessory(accessory.id, restored.accessories[accessory.id] === true)

        return this.getState()
    }

    save()
    {
        if(!this.game.storage)
            return false

        this.game.storage.set(DECORATION_STORAGE_KEY, this.getState())
        return true
    }

    // -------------------------------------------------------------------------
    // Debug panel
    // -------------------------------------------------------------------------

    setupDebugPanel()
    {
        if(!this.game.debug?.active || !this.game.debug.panel)
            return

        const panel = this.game.debug.panel.addFolder({ title: '🎀 Decoration', expanded: false })

        for(const part of PART_DEFS)
        {
            const proxy = { hex: this.state.parts[part.id] ?? '#ff3a3a' }
            const binding = panel.addBinding(proxy, 'hex', { label: part.name, view: 'color' })
                .on('change', (tweak) =>
                {
                    const value = tweak.value
                    let hex = null
                    if(typeof value === 'string')
                        hex = normalizeHex(value)
                    else if(value && typeof value === 'object' && typeof value.r === 'number')
                        hex = `#${new THREE.Color(value.r, value.g, value.b).getHexString()}`

                    if(hex)
                        this.setPartColor(part.id, hex)
                })
            this.debugBindings.push(binding)
        }

        panel.addButton({ title: 'reset part colours' }).on('click', () =>
        {
            for(const part of PART_DEFS)
                this.resetPartColor(part.id)
        })

        for(const accessory of ACCESSORY_DEFS)
        {
            const proxy = { visible: this.state.accessories[accessory.id] === true }
            const binding = panel.addBinding(proxy, 'visible', { label: accessory.name })
                .on('change', (tweak) => this.toggleAccessory(accessory.id, !!tweak.value))
            this.debugBindings.push(binding)
        }
    }

    // -------------------------------------------------------------------------
    // Teardown
    // -------------------------------------------------------------------------

    destroy()
    {
        if(this.paintCallback && this.game.achievements?.events)
            this.game.achievements.events.off('rewardActiveChange', this.paintCallback)

        for(const binding of this.debugBindings)
            binding.dispose?.()
        this.debugBindings = []

        for(const overlay of this.regionOverlays)
        {
            overlay.removeFromParent()
            overlay.geometry.dispose?.()
        }
        this.regionOverlays = []

        for(const [ name, material ] of this.ownedMaterials)
        {
            this.game.materials?.list?.delete?.(name)
            material.dispose?.()
        }
        this.ownedMaterials.clear()

        for(const [ , group ] of this.accessoryGroups)
        {
            group.traverse((child) =>
            {
                if(child.isMesh)
                    child.geometry.dispose?.()
            })
        }
        this.accessoryGroups.clear()

        this.darkMaterial?.dispose?.()

        if(this.root)
            this.root.removeFromParent()

        this.enabled = false
    }
}

// Entry point used by V0: `VehicleDecoration.install(game)`.
export function install(game)
{
    if(game.decoration instanceof VehicleDecoration && game.decoration.enabled)
        return game.decoration

    game.decoration = new VehicleDecoration(game)
    return game.decoration
}
