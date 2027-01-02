// Spoiler wind-line pure math — task book docs/plans/2027-01-02-gameplay-features/task-book.md §F4.
//
// Run:  npm test                              (node --test tests/)
//       node --test tests/wind-lines-math.test.mjs
//
// The functions live in sources/Game/utilities/windLinesMath.js so they can be
// imported in plain node without pulling three/webgpu or the Game bundle.

import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
    WIND_LINE_SPEED_THRESHOLD,
    WIND_LINE_BOOST_SPEED_THRESHOLD,
    WIND_LINE_FULL_INTENSITY_SPEED,
    WIND_LINE_MAX_OPACITY,
    WIND_LINE_BLOOM_THRESHOLD,
    intensityFromSpeed,
    spawnIntervalMs,
    opacityForIntensity,
    lifetimeMs,
    anchorOffsets,
    spoilerTips,
    resolveAnchors,
} from '../sources/Game/utilities/windLinesMath.js'

const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps

// ---------------------------------------------------------------------------
// intensityFromSpeed — onset threshold, boost drop, smoothstep, boundaries
// ---------------------------------------------------------------------------

test('intensity is zero at or below the normal onset threshold', () =>
{
    assert.equal(intensityFromSpeed(0, false), 0)
    assert.equal(intensityFromSpeed(WIND_LINE_SPEED_THRESHOLD, false), 0)
    assert.equal(intensityFromSpeed(WIND_LINE_SPEED_THRESHOLD - 0.001, false), 0)
})

test('intensity reaches exactly 1 at the full-intensity speed and clamps above it', () =>
{
    assert.ok(near(intensityFromSpeed(WIND_LINE_FULL_INTENSITY_SPEED, false), 1))
    assert.ok(near(intensityFromSpeed(WIND_LINE_FULL_INTENSITY_SPEED + 50, false), 1))
    assert.ok(near(intensityFromSpeed(1000, false), 1))
})

test('intensity follows smoothstep between threshold and full speed', () =>
{
    const midpoint = (WIND_LINE_SPEED_THRESHOLD + WIND_LINE_FULL_INTENSITY_SPEED) / 2
    assert.ok(near(intensityFromSpeed(midpoint, false), 0.5))

    // Monotonic over the whole ramp.
    let previous = -1
    for(let speed = WIND_LINE_SPEED_THRESHOLD; speed <= WIND_LINE_FULL_INTENSITY_SPEED; speed += 0.5)
    {
        const value = intensityFromSpeed(speed, false)
        assert.ok(value >= previous)
        assert.ok(value >= 0 && value <= 1)
        previous = value
    }

    // Smoothstep has flat tangents at both ends (no step at the threshold).
    const justAbove = intensityFromSpeed(WIND_LINE_SPEED_THRESHOLD + 0.25, false)
    assert.ok(justAbove > 0 && justAbove < 0.02)
})

test('boosting lowers the onset threshold without changing the ramp top', () =>
{
    assert.equal(intensityFromSpeed(WIND_LINE_BOOST_SPEED_THRESHOLD, true), 0)
    assert.equal(intensityFromSpeed(WIND_LINE_BOOST_SPEED_THRESHOLD - 0.001, true), 0)

    // Speeds hidden in normal driving appear while boosting.
    assert.equal(intensityFromSpeed(12, false), 0)
    assert.ok(intensityFromSpeed(12, true) > 0)

    const boostMidpoint = (WIND_LINE_BOOST_SPEED_THRESHOLD + WIND_LINE_FULL_INTENSITY_SPEED) / 2
    assert.ok(near(intensityFromSpeed(boostMidpoint, true), 0.5))
    assert.ok(near(intensityFromSpeed(WIND_LINE_FULL_INTENSITY_SPEED, true), 1))
})

test('intensity handles non-finite and negative input safely', () =>
{
    assert.equal(intensityFromSpeed(Number.NaN, false), 0)
    assert.equal(intensityFromSpeed(Number.POSITIVE_INFINITY, false), 0)
    assert.equal(intensityFromSpeed(-20, false), 0)
    assert.equal(intensityFromSpeed(undefined, true), 0)
})

// ---------------------------------------------------------------------------
// spawnIntervalMs — monotonic cadence with deterministic jitter
// ---------------------------------------------------------------------------

test('spawn interval shrinks monotonically as intensity rises (fixed rng)', () =>
{
    const rng = () => 0.5
    let previous = Number.POSITIVE_INFINITY

    for(let intensity = 0; intensity <= 1.0001; intensity += 0.05)
    {
        const interval = spawnIntervalMs(Math.min(intensity, 1), rng)
        assert.ok(interval <= previous)
        assert.ok(interval >= 60 && interval <= 900 * 1.25)
        previous = interval
    }
})

test('spawn interval endpoints match the tuning table at fixed jitter', () =>
{
    const rng = () => 0.5 // jitter factor 0.75 + 0.5 * 0.5 = 1.0
    assert.ok(near(spawnIntervalMs(0, rng), 900))
    assert.ok(near(spawnIntervalMs(1, rng), 120))
})

test('spawn interval stays inside its floor/clamp bounds for any rng', () =>
{
    for(const rng of [ () => 0, () => 0.999999, () => 0.5 ])
    {
        for(let intensity = 0; intensity <= 1; intensity += 0.1)
        {
            const interval = spawnIntervalMs(intensity, rng)
            assert.ok(interval >= 60)
            assert.ok(interval <= 900 * 1.25)
            assert.ok(Number.isFinite(interval))
        }
    }
})

// ---------------------------------------------------------------------------
// opacityForIntensity — subtle cap below bloom
// ---------------------------------------------------------------------------

test('opacity scales linearly from 0 to the subtle cap', () =>
{
    assert.equal(opacityForIntensity(0), 0)
    assert.ok(near(opacityForIntensity(0.5), WIND_LINE_MAX_OPACITY * 0.5))
    assert.ok(near(opacityForIntensity(1), WIND_LINE_MAX_OPACITY))
    assert.ok(WIND_LINE_MAX_OPACITY <= 0.35)
    assert.ok(WIND_LINE_MAX_OPACITY < WIND_LINE_BLOOM_THRESHOLD)
})

test('opacity never exceeds the cap and stays under the bloom threshold', () =>
{
    for(let intensity = -0.5; intensity <= 2.5; intensity += 0.05)
    {
        const opacity = opacityForIntensity(intensity)
        assert.ok(opacity >= 0)
        assert.ok(opacity <= WIND_LINE_MAX_OPACITY)
        assert.ok(opacity < WIND_LINE_BLOOM_THRESHOLD)
    }
})

// ---------------------------------------------------------------------------
// lifetimeMs — positive, bounded, monotonic
// ---------------------------------------------------------------------------

test('lifetime shortens as intensity rises and stays positive', () =>
{
    let previous = Number.POSITIVE_INFINITY
    for(let intensity = 0; intensity <= 1.0001; intensity += 0.05)
    {
        const lifetime = lifetimeMs(Math.min(intensity, 1))
        assert.ok(lifetime <= previous)
        assert.ok(lifetime >= 600 && lifetime <= 1200)
        previous = lifetime
    }

    assert.ok(near(lifetimeMs(0), 1200))
    assert.ok(near(lifetimeMs(1), 600))
    assert.ok(lifetimeMs(2) >= 0)
})

// ---------------------------------------------------------------------------
// anchorOffsets / resolveAnchors — variant table, symmetry, none = []
// ---------------------------------------------------------------------------

test('none variant exposes no anchors', () =>
{
    assert.deepEqual(anchorOffsets(0), [])
    assert.deepEqual(resolveAnchors({ rearX: -1.2, deckY: 0.35, halfSpan: 0.79 }, 0), [])
})

test('ducktail, gt and rally expose two mirrored left/right offsets', () =>
{
    for(const variantIndex of [ 1, 2, 3 ])
    {
        const offsets = anchorOffsets(variantIndex)
        assert.equal(offsets.length, 2)
        assert.deepEqual(offsets.map((entry) => entry.side), [ -1, 1 ])

        for(const offset of offsets)
        {
            assert.ok(Number.isFinite(offset.dx))
            assert.ok(Number.isFinite(offset.dy))
            assert.ok(Number.isFinite(offset.dz))
            assert.ok(offset.dz === offset.side * Math.abs(offset.dz))
        }
    }
})

test('offset table is defensive: mutating a result does not corrupt later calls', () =>
{
    const first = anchorOffsets(2)
    first[0].dx = 999
    first.push({ side: 7 })

    const second = anchorOffsets(2)
    assert.equal(second.length, 2)
    assert.notEqual(second[0].dx, 999)
})

test('invalid variant indices fall back to no anchors', () =>
{
    assert.deepEqual(anchorOffsets(9), [])
    assert.deepEqual(anchorOffsets(-1), [])
    assert.deepEqual(anchorOffsets(undefined), [])
})

test('resolved anchors are symmetric about the car centerline', () =>
{
    const mount = { rearX: -1.22, deckY: 0.349, halfSpan: 0.792 }

    for(const variantIndex of [ 1, 2, 3 ])
    {
        const anchors = resolveAnchors(mount, variantIndex)
        assert.equal(anchors.length, 2)

        const left = anchors.find((anchor) => anchor.side === -1)
        const right = anchors.find((anchor) => anchor.side === 1)

        assert.ok(near(left.x, right.x))
        assert.ok(near(left.y, right.y))
        assert.ok(near(left.z, -right.z))
        assert.ok(left.z < 0 && right.z > 0)
    }
})

test('resolved ducktail anchors sit at the trailing edge of the lip', () =>
{
    const mount = { rearX: -1.22, deckY: 0.349, halfSpan: 0.792 }
    const anchors = resolveAnchors(mount, 1)

    for(const anchor of anchors)
    {
        assert.ok(near(anchor.x, mount.rearX))                    // chord/2 + dx = 0
        assert.ok(near(anchor.y, mount.deckY + 0.02))
        assert.ok(Math.abs(anchor.z) > mount.halfSpan * 0.79)     // near the tip
        assert.ok(Math.abs(anchor.z) < mount.halfSpan)
    }
})

test('spoilerTips mirrors the VehicleSpoiler wing geometry', () =>
{
    const mount = { rearX: -1.22, deckY: 0.349, halfSpan: 0.792 }

    const ducktail = spoilerTips(mount, 1)
    assert.ok(near(ducktail[0].z, -mount.halfSpan * 0.80))
    assert.ok(near(ducktail[1].z, mount.halfSpan * 0.80))
    assert.ok(near(ducktail[0].x, mount.rearX + 0.13))
    assert.ok(near(ducktail[0].y, mount.deckY + 0.025))

    const gt = spoilerTips(mount, 2)
    assert.ok(near(gt[0].z, -mount.halfSpan))
    assert.ok(near(gt[0].y, mount.deckY + 0.34))

    const rally = spoilerTips(mount, 3)
    assert.ok(near(rally[0].z, -mount.halfSpan * 1.06))
    assert.ok(near(rally[0].y, mount.deckY + 0.5))

    assert.deepEqual(spoilerTips(null, 2), [])
    assert.deepEqual(spoilerTips(mount, 0), [])
})
