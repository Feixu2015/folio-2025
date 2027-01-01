// Vehicle spoiler pure math — spec docs/plans/2027-01-01-vehicle-spoiler/task-book.md §2.
//
// Run:  npm test                              (node --test tests/)
//       node --test tests/vehicle-spoiler.test.mjs
//
// The functions live in sources/Game/utilities/vehicleSpoilerMath.js so they can
// be imported in node without pulling three/webgpu or the Game bundle.
// VehicleSpoiler.js re-exports the same symbols for browser consumers.

import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
    SPOILER_VARIANTS,
    nextVariantIndex,
    computeMount,
} from '../sources/Game/utilities/vehicleSpoilerMath.js'

const near = (a, b, eps = 0.02) => Math.abs(a - b) <= eps

// Measured chassis-local body boxes (see evidence/t1-impl.md):
// default.glb  -> union of `common` + `bodyPainted`
// oldSchool.glb -> union of `bodyBlack` + `bodyPainted`
const DEFAULT_BOX = {
    min: { x: -1.399, y: -0.604, z: -0.943 },
    max: { x: 1.592, y: 0.720, z: 0.943 },
}

const OLD_SCHOOL_BOX = {
    min: { x: -1.771, y: -0.486, z: -0.948 },
    max: { x: 1.488, y: 1.006, z: 0.948 },
}

test('variant table exposes 4 states in cycle order', () =>
{
    assert.equal(SPOILER_VARIANTS.length, 4)
    assert.deepEqual(
        SPOILER_VARIANTS.map((variant) => variant.id),
        [ 'none', 'ducktail', 'gt', 'rally' ]
    )
    for(const variant of SPOILER_VARIANTS)
    {
        assert.equal(typeof variant.name, 'string')
        assert.ok(variant.name.length > 0)
        assert.equal(variant.label, variant.name)
    }
})

test('nextVariantIndex cycles forward and wraps', () =>
{
    assert.equal(nextVariantIndex(0, 1), 1)
    assert.equal(nextVariantIndex(1, 1), 2)
    assert.equal(nextVariantIndex(2, 1), 3)
    assert.equal(nextVariantIndex(3, 1), 0)
    assert.equal(nextVariantIndex(0), 1) // default step is +1
})

test('nextVariantIndex cycles backward and wraps', () =>
{
    assert.equal(nextVariantIndex(0, -1), 3)
    assert.equal(nextVariantIndex(1, -1), 0)
    assert.equal(nextVariantIndex(3, -1), 2)
})

test('computeMount matches the spec ratios on the default car', () =>
{
    const mount = computeMount(DEFAULT_BOX)

    assert.ok(near(mount.rearX, -1.220, 0.01))
    assert.ok(near(mount.deckY, 0.349, 0.01))
    assert.ok(near(mount.halfSpan, 0.792, 0.01))
    assert.equal(mount.roofY, DEFAULT_BOX.max.y)

    // Exact ratio identities from task-book §2.2
    assert.ok(near(mount.rearX, DEFAULT_BOX.min.x + 0.06 * mount.length, 1e-9))
    assert.ok(near(mount.deckY, DEFAULT_BOX.max.y - 0.28 * mount.height, 1e-9))
    assert.ok(near(mount.halfSpan, 0.42 * mount.width, 1e-9))
})

test('computeMount adapts to the oldSchool car', () =>
{
    const mount = computeMount(OLD_SCHOOL_BOX)

    assert.ok(near(mount.rearX, -1.575, 0.01))
    assert.ok(near(mount.deckY, 0.588, 0.01))
    assert.ok(near(mount.halfSpan, 0.796, 0.01))
    assert.equal(mount.roofY, OLD_SCHOOL_BOX.max.y)

    assert.ok(mount.deckY > 0.5 && mount.deckY < 0.7)
    assert.ok(mount.rearX < -1.4 && mount.rearX > -1.7)
})

test('computeMount clamps halfSpan into [0.55, 0.85]', () =>
{
    const narrow = computeMount({
        min: { x: -1, y: 0, z: -0.4 },
        max: { x: 1, y: 1, z: 0.4 },
    })
    assert.equal(narrow.halfSpan, 0.55)

    const wide = computeMount({
        min: { x: -2, y: 0, z: -2 },
        max: { x: 2, y: 1, z: 2 },
    })
    assert.equal(wide.halfSpan, 0.85)

    // In-range widths keep the 0.42 ratio untouched
    const mid = computeMount({
        min: { x: 0, y: 0, z: -0.75 },
        max: { x: 1, y: 1, z: 0.75 },
    })
    assert.ok(near(mid.halfSpan, 0.42 * 1.5, 1e-9))
})

test('computeMount reports box extents used by the tuning notes', () =>
{
    const mount = computeMount(DEFAULT_BOX)

    assert.ok(near(mount.length, 2.991, 0.01))
    assert.ok(near(mount.height, 1.324, 0.01))
    assert.ok(near(mount.width, 1.886, 0.01))
})
