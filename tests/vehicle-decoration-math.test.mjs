// Vehicle decoration pure math — spec docs/plans/2027-01-02-gameplay-features/task-book.md F3.
//
// Run:  npm test                              (node --test tests/)
//       node --test tests/vehicle-decoration-math.test.mjs
//
// Only the dependency-free module is imported here, so node never pulls
// three/webgpu or the Game bundle. The manager itself (Game/VehicleDecoration.js)
// is exercised by V1 E2E instead.

import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
    ACCESSORY_DEFS,
    DECORATION_STORAGE_KEY,
    DECORATION_VERSION,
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
} from '../sources/Game/utilities/vehicleDecorationMath.js'

const near = (a, b, eps = 0.02) => Math.abs(a - b) <= eps

// Chassis-local body boxes measured in evidence/t1-impl.md (spoiler task):
// default.glb -> union of `common` + `bodyPainted`
// oldSchool.glb -> union of `bodyBlack` + `bodyPainted`
const DEFAULT_BOX = {
    min: { x: -1.399, y: -0.604, z: -0.943 },
    max: { x: 1.592, y: 0.720, z: 0.943 },
}

const OLD_SCHOOL_BOX = {
    min: { x: -1.771, y: -0.486, z: -0.948 },
    max: { x: 1.488, y: 1.006, z: 0.948 },
}

// Node names that actually exist inside the shipped chassis models
// (static/vehicle/default.glb + static/vehicle/oldSchool.glb, see evidence §2).
const DEFAULT_GLTF_NODES = [
    'backLights', 'blinkerLeft.001', 'blinkerRight.001', 'bodyPainted.001',
    'cellsCage.003', 'cellsEnergy.003', 'cell1.001', 'cell2.001', 'cell3.001',
    'common', 'energy.001', 'headlights.001', 'stopLights.001',
    'chassis.001', 'wheel.006', 'wheelPainted', 'wheelCylinder.001',
    'wheelGuard.001', 'wheelSuspension.002', 'wheelContainer.001',
]

const OLD_SCHOOL_GLTF_NODES = [
    'backLights.002', 'bodyBlack.002', 'bodyPainted', 'headlights.002',
    'chassis', 'wheel', 'wheelCylinder', 'wheelContainer',
]

// ---------------------------------------------------------------------------
// Part table
// ---------------------------------------------------------------------------

test('PART_DEFS exposes the four agreed parts in a stable order', () =>
{
    assert.equal(PART_DEFS.length, 4)
    assert.deepEqual(
        PART_DEFS.map((part) => part.id),
        [ 'hood', 'roof', 'rims', 'trim' ]
    )

    for(const part of PART_DEFS)
    {
        assert.equal(typeof part.name, 'string')
        assert.ok(part.name.length > 0)
        assert.equal(typeof part.label, 'string')
        assert.ok(part.label.length > 0)
        assert.ok(Array.isArray(part.keywords))
        assert.ok(Array.isArray(part.patterns))
    }

    assert.equal(new Set(PART_DEFS.map((part) => part.id)).size, PART_DEFS.length)
    assert.equal(getPartDef('rims')?.name, '轮毂')
    assert.equal(getPartDef('nope'), null)
})

test('rims matches the real rim meshes and nothing else', () =>
{
    const rims = getPartDef('rims')

    // default.glb rim surface (cloned into four wheels at runtime)
    assert.equal(matchesPartName(rims, 'wheelPainted'), true)
    // oldSchool.glb rim mesh
    assert.equal(matchesPartName(rims, 'wheel'), true)
    assert.equal(matchesPartName(rims, 'wheel.001'), true)

    // Near-miss nodes must stay untouched.
    assert.equal(matchesPartName(rims, 'wheelGuard.001'), false)
    assert.equal(matchesPartName(rims, 'wheelSuspension.002'), false)
    assert.equal(matchesPartName(rims, 'wheelCylinder.001'), false)
    assert.equal(matchesPartName(rims, 'wheelContainer.001'), false)
})

test('no part pattern produces false positives on the shipped node names', () =>
{
    // The base GLBs merge every painted panel into `bodyPainted`, so only the
    // rims resolve; the other three definitions must not accidentally grab
    // lights / cells / glass-like nodes (that would recolour them).
    for(const partId of [ 'hood', 'roof', 'trim' ])
    {
        const def = getPartDef(partId)
        for(const name of [ ...DEFAULT_GLTF_NODES, ...OLD_SCHOOL_GLTF_NODES ])
            assert.equal(matchesPartName(def, name), false, `${partId} must not match ${name}`)
    }
})

test('matchesPartName tolerates malformed input', () =>
{
    const rims = getPartDef('rims')
    assert.equal(matchesPartName(null, 'wheelPainted'), false)
    assert.equal(matchesPartName(rims, null), false)
    assert.equal(matchesPartName(rims, ''), false)
    assert.equal(matchesPartName(rims, 42), false)
})

// ---------------------------------------------------------------------------
// Colour helpers
// ---------------------------------------------------------------------------

test('normalizeHex expands shorthand and lowercases', () =>
{
    assert.equal(normalizeHex('#fff'), '#ffffff')
    assert.equal(normalizeHex('#FFF'), '#ffffff')
    assert.equal(normalizeHex('#a1B2c3'), '#a1b2c3')
    assert.equal(normalizeHex('  #abc  '), '#aabbcc')
    assert.equal(normalizeHex('#000000'), '#000000')
})

test('normalizeHex rejects anything that is not #rgb / #rrggbb', () =>
{
    for(const bad of [ 'fff', '#ff', '#ffff', '#gggggg', '#12345g', '', '#', 'rgb(1,2,3)', null, undefined, 123, {}, [] ])
        assert.equal(normalizeHex(bad), null, `expected null for ${String(bad)}`)
})

// ---------------------------------------------------------------------------
// State serialisation
// ---------------------------------------------------------------------------

test('serializeState stamps v1 and keeps valid entries only', () =>
{
    const serialized = serializeState({
        parts: { hood: '#ABC', roof: '#ff0000', rims: 'nope', bogus: '#111111' },
        accessories: { frontLip: true, roofBox: 1, diffuser: false, bogus: true },
    })

    assert.equal(serialized.v, DECORATION_VERSION)
    assert.equal(serialized.parts.hood, '#aabbcc')
    assert.equal(serialized.parts.roof, '#ff0000')
    assert.equal(serialized.parts.rims, undefined)
    assert.equal(serialized.parts.bogus, undefined)
    assert.equal(serialized.accessories.frontLip, true)
    assert.equal(serialized.accessories.diffuser, false)
    assert.equal(serialized.accessories.roofBox, false)
    assert.equal(serialized.accessories.bogus, undefined)
})

test('state round-trips through JSON', () =>
{
    const state = {
        parts: { hood: '#aabbcc', rims: '#112233' },
        accessories: { roofBox: true, frontLip: true },
    }

    const restored = parseState(JSON.parse(JSON.stringify(serializeState(state))))

    assert.deepEqual(restored.parts, state.parts)
    assert.equal(restored.accessories.roofBox, true)
    assert.equal(restored.accessories.frontLip, true)
    assert.equal(restored.accessories.diffuser, false)
})

test('parseState tolerates corrupt and legacy payloads', () =>
{
    const empty = emptyState()
    assert.deepEqual(parseState('not json'), empty)
    assert.deepEqual(parseState(null), empty)
    assert.deepEqual(parseState(undefined), empty)
    assert.deepEqual(parseState([]), empty)
    assert.deepEqual(parseState(42), empty)

    // Bare (unversioned) body still loads.
    const bare = parseState({ parts: { roof: '#010203' }, accessories: { diffuser: true } })
    assert.equal(bare.parts.roof, '#010203')
    assert.equal(bare.accessories.diffuser, true)

    // Versioned envelope with a nested data payload unwraps correctly.
    const enveloped = parseState({ v: 1, data: { parts: { trim: '#abcdef' }, accessories: {} } })
    assert.equal(enveloped.parts.trim, '#abcdef')
    assert.equal(enveloped.accessories.frontLip, false)
})

test('emptyState starts every accessory hidden and storage key matches G1', () =>
{
    const state = emptyState()
    assert.deepEqual(state.parts, {})
    assert.deepEqual(
        Object.keys(state.accessories),
        ACCESSORY_DEFS.map((accessory) => accessory.id)
    )
    for(const visible of Object.values(state.accessories))
        assert.equal(visible, false)

    assert.equal(DECORATION_STORAGE_KEY, 'decoration:parts')
})

test('accessory table exposes the three agreed accessories', () =>
{
    assert.equal(ACCESSORY_DEFS.length, 3)
    assert.deepEqual(
        ACCESSORY_DEFS.map((accessory) => accessory.id),
        [ 'frontLip', 'roofBox', 'diffuser' ]
    )
    assert.equal(getAccessoryDef('roofBox')?.name, '顶箱')
    assert.equal(getAccessoryDef('nope'), null)
})

// ---------------------------------------------------------------------------
// Accessory anchors
// ---------------------------------------------------------------------------

test('computeAccessoryTransforms anchors each accessory on the body box', () =>
{
    const transforms = computeAccessoryTransforms(DEFAULT_BOX)
    const { min, max } = DEFAULT_BOX

    const front = transforms.frontLip
    const roof = transforms.roofBox
    const rear = transforms.diffuser

    // Front lip sits at the front bumper's lower edge (+X, low Y).
    assert.ok(front.position.x <= max.x && front.position.x >= min.x)
    assert.ok(near(front.position.y, min.y + 0.5 * front.size.y, 0.01))
    assert.ok(front.position.x > 0, 'front lip must be in the +X half')

    // Diffuser mirrors it at the rear bumper (-X, low Y).
    assert.ok(rear.position.x <= max.x && rear.position.x >= min.x)
    assert.ok(near(rear.position.y, min.y + 0.5 * rear.size.y, 0.01))
    assert.ok(rear.position.x < 0, 'diffuser must be in the -X half')
    assert.ok(rear.position.x < front.position.x)

    // Roof box rests on the roof panel, centred across the car.
    assert.ok(roof.position.x <= max.x && roof.position.x >= min.x)
    assert.ok(roof.position.y >= max.y - 0.01)
    assert.ok(near(roof.position.y, max.y + 0.5 * roof.size.y, 0.01))

    for(const accessory of [ front, roof, rear ])
    {
        for(const axis of [ 'x', 'y', 'z' ])
        {
            assert.ok(Number.isFinite(accessory.position[axis]))
            assert.ok(accessory.size[axis] > 0)
            assert.ok(Math.abs(accessory.rotation[axis]) <= Math.PI / 4)
        }
        assert.equal(accessory.position.z, 0)
    }
})

test('accessory anchors scale with the car instead of being hard-coded', () =>
{
    const small = computeAccessoryTransforms(OLD_SCHOOL_BOX)
    const big = computeAccessoryTransforms({
        min: { x: -2.5, y: -0.5, z: -1.0 },
        max: { x: 2.5, y: 1.0, z: 1.0 },
    })

    assert.ok(big.frontLip.size.x > small.frontLip.size.x)
    assert.ok(big.roofBox.size.y > small.roofBox.size.y)
    assert.ok(big.diffuser.size.z > small.diffuser.size.z)

    // Both stay glued to their own car: the anchor hugs the front edge of the
    // box it was derived from (offset = 45% of its chord).
    assert.ok(near(small.frontLip.position.x, OLD_SCHOOL_BOX.max.x - 0.45 * small.frontLip.size.x, 0.001))
    assert.ok(near(small.diffuser.position.x, OLD_SCHOOL_BOX.min.x + 0.45 * small.diffuser.size.x, 0.001))
})

test('computeAccessoryTransforms rejects malformed body boxes', () =>
{
    assert.throws(() => computeAccessoryTransforms(null), TypeError)
    assert.throws(() => computeAccessoryTransforms({}), TypeError)
    assert.throws(() => computeAccessoryTransforms({ min: { x: 0 }, max: { x: 1, y: 1, z: 1 } }), TypeError)
    assert.throws(() => computeAccessoryTransforms({ min: { x: 1, y: 0, z: 0 }, max: { x: -1, y: 1, z: 1 } }), TypeError)
})

// ---------------------------------------------------------------------------
// Region fallback boxes
// ---------------------------------------------------------------------------

test('computePartRegions stays inside the body box', () =>
{
    const regions = computePartRegions(DEFAULT_BOX)
    const { min, max } = DEFAULT_BOX

    for(const region of Object.values(regions))
    {
        for(const axis of [ 'x', 'y', 'z' ])
        {
            assert.ok(region.min[axis] >= min[axis] - 0.001, `${axis} min`)
            assert.ok(region.max[axis] <= max[axis] + 0.001, `${axis} max`)
            assert.ok(region.min[axis] < region.max[axis], `${axis} ordering`)
        }
    }

    // Hood is the front (+X) upper shell; roof is the middle upper shell.
    const hood = regions.hood
    const roof = regions.roof
    assert.ok(hood.min.x > roof.min.x)
    assert.ok(hood.max.x === max.x)

    // Trim bands hug both sides and leave the centre unpainted.
    assert.equal(regions.trim.min.z > 0, true)
    assert.equal(regions.trimMirror.max.z < 0, true)
})

test('pointInRegion is inclusive on the bounds', () =>
{
    const region = { min: { x: 0, y: 0, z: 0 }, max: { x: 1, y: 1, z: 1 } }
    assert.equal(pointInRegion({ x: 0, y: 0, z: 0 }, region), true)
    assert.equal(pointInRegion({ x: 1, y: 1, z: 1 }, region), true)
    assert.equal(pointInRegion({ x: 1.01, y: 0.5, z: 0.5 }, region), false)
    assert.equal(pointInRegion(null, region), false)
    assert.equal(pointInRegion({ x: 0.5, y: 0.5, z: 0.5 }, null), false)
})
