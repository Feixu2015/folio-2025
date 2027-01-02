// Minimal stand-in for sources/Game/Game.js, used only by the decoration unit
// test through tests/helpers/decoration-loader.mjs.
//
// MeshDefaultMaterial builds its TSL node graph eagerly in its constructor, so
// the stub must expose the few lighting / terrain / water / fog / reveal inputs
// that graph reads. Values are plain TSL nodes; they are never rendered here.

import * as THREE from 'three/webgpu'
import { color, float, vec2, vec3 } from 'three/tsl'

export class Game
{
    static _instance = null

    static setInstance(game)
    {
        Game._instance = game
    }

    static getInstance()
    {
        return Game._instance
    }
}

export function createStubGame({ storage, chassis, notifications } = {})
{
    return {
        world: { visualVehicle: { parts: { chassis } } },
        storage,
        materials: {
            list: new Map(),
            save(name, material)
            {
                this.list.set(name, material)
            },
        },
        achievements: { events: { on() {}, off() {} } },
        debug: { active: false, panel: null },
        notifications,
        lighting: {
            lightBounceEdgeLow: 0.1,
            lightBounceEdgeHigh: 0.9,
            lightBounceDistance: 5,
            lightBounceMultiplier: 0.5,
            colorUniform: float(1),
            intensityUniform: float(1),
            directionUniform: vec3(0, 1, 0),
            shadowColor: color(0x000000),
            coreShadowEdgeHigh: 0.8,
            coreShadowEdgeLow: 0.2,
        },
        terrain: {
            terrainNode: () => vec2(0, 0),
            colorNode: () => color(0x336633),
        },
        water: {
            surfaceElevationUniform: float(0),
            surfaceThicknessUniform: float(1),
        },
        fog: {
            strength: float(0),
            color: color(0xffffff),
        },
        reveal: {
            position2Uniform: vec2(0, 0),
            distance: float(0),
            thickness: float(0),
            color: color(0x000000),
            intensity: float(0),
        },
    }
}

// A chassis-shaped Group with the two shell/rim mesh names the shipped models
// actually use (`bodyPainted` for the region-overlay fallback, `wheelPainted`
// for the direct rim recolour).
export function createStubChassis()
{
    const chassis = new THREE.Group()
    chassis.name = 'chassis'

    const shell = new THREE.Mesh(
        new THREE.BoxGeometry(2.9, 1.3, 1.9),
        new THREE.MeshBasicNodeMaterial()
    )
    shell.name = 'bodyPainted'
    chassis.add(shell)

    const rim = new THREE.Mesh(
        new THREE.CylinderGeometry(0.35, 0.35, 0.25, 12),
        new THREE.MeshBasicNodeMaterial()
    )
    rim.name = 'wheelPainted'
    chassis.add(rim)

    chassis.updateMatrixWorld(true)
    return chassis
}
