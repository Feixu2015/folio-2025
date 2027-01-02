// VehicleDecoration persistence restore — regression test for the V1 defect
// "decoration state does not survive page.reload()".
//
// Run:  npm test                              (node --test tests/)
//       node --test tests/vehicle-decoration-restore.test.mjs
//
// The manager imports Materials/MeshDefaultMaterial.js -> Game.js, which pulls
// the whole browser bundle and cannot load under plain node. A module-resolution
// hook (tests/helpers/decoration-loader.mjs) redirects only that one import to a
// stub game; three/webgpu, three/tsl and all decoration modules stay real.
//
// The test drives the real lifecycle: install -> set colour/accessory ->
// serialize into storage -> build a *fresh* instance over the same raw payload
// (what a reload does) -> assert the decoration came back.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'

register('./helpers/decoration-loader.mjs', import.meta.url)

const { VehicleDecoration, install } = await import('../sources/Game/VehicleDecoration.js')
const { Game, createStubChassis, createStubGame } = await import('./helpers/decoration-game-stub.mjs')
const { DECORATION_STORAGE_KEY } = await import('../sources/Game/utilities/vehicleDecorationMath.js')

function createStorage(seed = null)
{
    const map = new Map()
    if(seed !== null)
        map.set(DECORATION_STORAGE_KEY, seed)

    return {
        map,
        get: (key) => map.get(key) ?? null,
        set: (key, value) => map.set(key, value),
    }
}

function createGame(storage, chassis = createStubChassis())
{
    const shown = []
    const game = createStubGame({
        storage,
        chassis,
        notifications: { show: (...args) => shown.push(args) },
    })
    Game.setInstance(game)

    return { game, shown }
}

test('a fresh instance restores persisted parts, overlays and accessories (reload path)', () =>
{
    // First session: user recolours two parts and switches two accessories on.
    const firstStorage = createStorage()
    const first = createGame(firstStorage)
    const decoration = install(first.game)
    assert.equal(decoration.enabled, true)

    assert.equal(decoration.setPartColor('hood', '#ff0000'), true)
    assert.equal(decoration.setPartColor('rims', '#112233'), true)
    assert.equal(decoration.toggleAccessory('roofBox', true), true)
    assert.equal(decoration.toggleAccessory('frontLip', true), true)

    // The injected storage hands back the unwrapped payload (what the real
    // `Storage.get()` returns): a v1 state object, not the { v, data } envelope.
    const raw = firstStorage.map.get(DECORATION_STORAGE_KEY)
    assert.ok(raw, 'first session must persist decoration state')
    assert.equal(raw.v, 1)
    assert.equal(raw.parts.hood, '#ff0000')
    assert.equal(raw.parts.rims, '#112233')
    assert.equal(raw.accessories.roofBox, true)

    // Reload: brand-new storage wrapper holding the exact same payload and a
    // brand-new decoration instance (constructor runs setup -> restoreState).
    const secondStorage = createStorage(raw)
    const second = createGame(secondStorage)
    const restored = install(second.game)

    assert.deepEqual(restored.getState().parts, { hood: '#ff0000', rims: '#112233' })
    assert.equal(restored.state.parts.hood, '#ff0000')
    assert.equal(restored.state.parts.rims, '#112233')

    assert.equal(restored.accessoryGroups.get('roofBox').visible, true)
    assert.equal(restored.accessoryGroups.get('frontLip').visible, true)
    assert.equal(restored.accessoryGroups.get('diffuser').visible, false)

    assert.equal(restored.regionOverlays.length, 1)
    assert.equal(restored.regionOverlays[0].name, 'decoration-hood')

    // The rim recolour is a direct mesh swap on the real chassis mesh.
    const rimMesh = second.game.world.visualVehicle.parts.chassis.children
        .find((child) => child.name === 'wheelPainted')
    assert.equal(rimMesh.material, restored.ownedMaterials.get('deco:rims:#112233'))

    // Restore must be silent: no "Decoration: ..." toast per accessory on load.
    assert.deepEqual(second.shown, [])
})

test('restore leaves storage self-consistent and is idempotent', () =>
{
    const storage = createStorage({
        v: 1,
        data: { parts: { hood: '#00aaff' }, accessories: { roofBox: true, frontLip: false, diffuser: true } },
    })
    const { game } = createGame(storage)
    const decoration = install(game)

    const saved = storage.map.get(DECORATION_STORAGE_KEY)
    assert.equal(saved.parts.hood, '#00aaff')
    assert.deepEqual(
        Object.keys(saved.parts).sort(),
        [ 'hood' ]
    )

    // A second restore of the same payload must not duplicate overlays.
    decoration.restoreState(storage.map.get(DECORATION_STORAGE_KEY))
    assert.equal(decoration.regionOverlays.length, 1)
    assert.equal(decoration.accessoryGroups.get('diffuser').visible, true)
})

test('missing or corrupt storage restores to an empty decoration without throwing', () =>
{
    for(const seed of [ null, 'not json', 42, [], {} ])
    {
        const storage = createStorage(seed)
        const { game } = createGame(storage)
        const decoration = install(game)

        assert.equal(decoration.enabled, true)
        assert.deepEqual(decoration.state.parts, {})
        assert.equal(decoration.regionOverlays.length, 0)
        for(const group of decoration.accessoryGroups.values())
            assert.equal(group.visible, false)
    }
})

test('enabled guard still rejects user actions before setup completes / after destroy', () =>
{
    const storage = createStorage()
    const { game } = createGame(storage)
    const decoration = new VehicleDecoration(game)

    assert.equal(decoration.enabled, true)

    decoration.destroy()
    assert.equal(decoration.enabled, false)
    assert.equal(decoration.setPartColor('hood', '#ff0000'), false)
    assert.equal(decoration.toggleAccessory('roofBox', true), false)

    // install() must not hand back a destroyed (disabled) instance.
    const reinstalled = install(game)
    assert.notEqual(reinstalled, decoration)
    assert.equal(reinstalled.enabled, true)
})
