// Chase (behind-the-car) camera pure functions — spec §7.
//
// Run:  npm test                              (node --test tests/)
//       node --test tests/chase-camera-math.test.mjs
//
// The functions live in sources/Game/utilities/chaseCameraMath.js, extracted
// from View.js so they can be imported without browser-only deps.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three/webgpu'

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
} from '../sources/Game/utilities/chaseCameraMath.js'

const V = (x, y, z) => new THREE.Vector3(x, y, z)

function near(a, b, eps = 1e-6)
{
    return Math.abs(a - b) <= eps
}

function vecNear(actual, expected, eps = 1e-6)
{
    return near(actual.x, expected.x, eps)
        && near(actual.y, expected.y, eps)
        && near(actual.z, expected.z, eps)
}

function quatNear(actual, expected, eps = 1e-6)
{
    // Quaternions q and -q are the same rotation; compare components up to sign.
    const dot = actual.x * expected.x + actual.y * expected.y
        + actual.z * expected.z + actual.w * expected.w
    const sign = dot < 0 ? -1 : 1
    return near(actual.x, sign * expected.x, eps)
        && near(actual.y, sign * expected.y, eps)
        && near(actual.z, sign * expected.z, eps)
        && near(actual.w, sign * expected.w, eps)
}

// ---------------------------------------------------------------------------
// Mode constants
// ---------------------------------------------------------------------------

test('mode constants keep their documented numeric values', () =>
{
    assert.equal(MODE_DEFAULT, 1)
    assert.equal(MODE_FREE, 2)
    assert.equal(MODE_CHASE, 3)
})

// ---------------------------------------------------------------------------
// wrapAngle
// ---------------------------------------------------------------------------

test('wrapAngle: spec examples land on -pi/2', () =>
{
    assert.ok(near(wrapAngle(3 * Math.PI / 2), - Math.PI / 2, 1e-12))
    assert.ok(near(wrapAngle(- Math.PI / 2 - 2 * Math.PI), - Math.PI / 2, 1e-12))
})

test('wrapAngle: output stays in (-pi, pi] across a wide sweep', () =>
{
    for(let i = - 40; i <= 40; i++)
    {
        const out = wrapAngle(i * 0.37)
        assert.ok(out > - Math.PI && out <= Math.PI, `i=${i} -> ${out}`)
    }
})

test('wrapAngle: endpoints map onto pi and fixed points stay put', () =>
{
    assert.ok(near(wrapAngle(Math.PI), Math.PI, 1e-12))
    assert.ok(near(wrapAngle(- Math.PI), Math.PI, 1e-12))
    for(const a of [0, 0.5, - 1.2, Math.PI - 1e-9])
        assert.ok(near(wrapAngle(a), a, 1e-12), `a=${a}`)
})

// ---------------------------------------------------------------------------
// dampAlpha
// ---------------------------------------------------------------------------

test('dampAlpha: delta=0 gives exactly 0', () =>
{
    assert.equal(dampAlpha(30, 0), 0)
})

test('dampAlpha: tends to 0 as delta -> 0', () =>
{
    const k = 30
    const deltas = [1e-2, 1e-3, 1e-5]
    const alphas = deltas.map(delta => dampAlpha(k, delta))

    assert.ok(alphas[0] > alphas[1] && alphas[1] > alphas[2], 'must shrink toward 0')
    assert.ok(alphas[2] < 1e-3)

    // First-order limit: alpha / (k * delta) -> 1 as delta -> 0
    const ratio = alphas[2] / (k * deltas[2])
    assert.ok(near(ratio, 1, 1e-3), `alpha/(k*delta)=${ratio}`)
})

test('dampAlpha: k=6, delta=1/60 is in (0,1)', () =>
{
    const alpha = dampAlpha(6, 1 / 60)
    assert.ok(alpha > 0 && alpha < 1, `alpha=${alpha}`)
    assert.ok(near(alpha, 1 - Math.exp(- 0.1), 1e-12))
})

test('dampAlpha: always within [0,1] for k>0, delta>=0', () =>
{
    for(const k of [0.1, 1, 6, 30, 1000, 1e6])
        for(const delta of [0, 1e-9, 1e-6, 1 / 60, 0.1, 0.5, 2, 100])
        {
            const alpha = dampAlpha(k, delta)
            assert.ok(Number.isFinite(alpha), `k=${k} delta=${delta} -> ${alpha}`)
            assert.ok(alpha >= 0 && alpha <= 1, `k=${k} delta=${delta} -> ${alpha}`)
        }
})

test('dampAlpha: strictly increasing in delta for fixed k', () =>
{
    for(const k of [0.5, 6, 30, 500])
    {
        let previous = - Infinity
        for(let i = 0; i <= 20; i++)
        {
            const alpha = dampAlpha(k, i / 60)
            assert.ok(alpha >= previous, `k=${k} i=${i} regressed`)
            previous = alpha
        }
    }
})

// ---------------------------------------------------------------------------
// extractYaw
// ---------------------------------------------------------------------------

test('extractYaw: vertical forward keeps the fallback heading', () =>
{
    assert.ok(near(extractYaw(V(0, - 1, 0), 1.2), 1.2, 1e-12))
})

test('extractYaw: near-vertical forward (below epsilon) keeps the fallback', () =>
{
    assert.ok(near(extractYaw(V(1e-7, - 1, 1e-7), - 0.4), - 0.4, 1e-12))
})

test('extractYaw: cardinal headings match atan2(z, x)', () =>
{
    assert.ok(near(extractYaw(V(1, 0, 0), 0), 0, 1e-12))
    assert.ok(near(extractYaw(V(0, 0, 1), 0), Math.PI / 2, 1e-12))
    assert.ok(near(extractYaw(V(- 1, 0, 0), 0), Math.PI, 1e-12))
    assert.ok(near(extractYaw(V(0, 0, - 1), 0), - Math.PI / 2, 1e-12))
})

test('extractYaw: ignores pitch and only reads the XZ projection', () =>
{
    const flat = Math.atan2(0.6, 0.8)
    assert.ok(near(extractYaw(V(0.8, 5, 0.6), 0), flat, 1e-12))
    assert.ok(near(extractYaw(V(0.8, - 5, 0.6), 0), flat, 1e-12))
})

// ---------------------------------------------------------------------------
// followYaw
// ---------------------------------------------------------------------------

test('followYaw: one step stays strictly between current and target', () =>
{
    const out = followYaw(0, Math.PI / 2, 6, 1 / 60)
    assert.ok(out > 0 && out < Math.PI / 2, `out=${out}`)
})

test('followYaw: converges to the target without overshoot', () =>
{
    const target = Math.PI / 2
    let yaw = 0
    for(let i = 0; i < 600; i++)
        yaw = followYaw(yaw, target, 6, 1 / 60)

    assert.ok(near(yaw, target, 1e-6), `yaw=${yaw}`)
})

test('followYaw: never overshoots in a single step', () =>
{
    for(const [current, target] of [[0, 2.5], [2.5, - 2.5], [- 1, 1], [3, - 3]])
    {
        const delta = wrapAngle(target - current)
        const out = followYaw(current, target, 12, 0.5)
        const step = Math.abs(wrapAngle(out - current))
        assert.ok(step <= Math.abs(delta) + 1e-12, `step=${step} delta=${delta}`)
    }
})

test('followYaw: equivalent targets across the +-2pi seam move the short way', () =>
{
    const out = followYaw(0.1, - 0.1 + 2 * Math.PI, 6, 1 / 60)
    assert.ok(out < 0.1, `expected a negative step, got ${out}`)
    assert.ok(near(wrapAngle(out - 0.1), - 0.2 * (1 - Math.exp(- 0.1)), 1e-9))
})

test('followYaw: zero delta leaves the yaw untouched', () =>
{
    assert.equal(followYaw(0.7, 2.1, 6, 0), 0.7)
})

// ---------------------------------------------------------------------------
// computeChaseEye
//
// Convention under test (module header): yaw is an azimuth atan2(z, x), so a
// vehicle-local +X maps onto the world heading (cos yaw, 0, sin yaw). This is
// THREE's R_y(-yaw) — the opposite sign from THREE's rotation-angle usage.
// ---------------------------------------------------------------------------

test('computeChaseEye: yaw=0 returns position + offset*scale', () =>
{
    const offset = V(- 4.5, 2.2, 0.8)
    const eye = computeChaseEye(offset, V(10, 1, - 3), 0)
    assert.ok(vecNear(eye, V(5.5, 3.2, - 2.2)))
})

test('computeChaseEye: yaw=pi/2 matches the hand calculation (tol 1e-6)', () =>
{
    // azimuth +90deg: local +X -> (0, 0, 1), local +Z -> (-1, 0, 0)
    // offset (-4.5, 2.2, 0.8) -> (-0.8, 2.2, -4.5)
    const eye = computeChaseEye(V(- 4.5, 2.2, 0.8), V(0, 0, 0), Math.PI / 2)
    assert.ok(vecNear(eye, V(- 0.8, 2.2, - 4.5)), `got ${eye.toArray()}`)
})

test('computeChaseEye: scale multiplies the offset before rotation', () =>
{
    const eye = computeChaseEye(V(- 4.5, 2.2, 0.8), V(0, 0, 0), Math.PI / 2, 0.5)
    assert.ok(vecNear(eye, V(- 0.4, 1.1, - 2.25)), `got ${eye.toArray()}`)
})

test('computeChaseEye: agrees with THREE R_y(-yaw) (azimuth convention)', () =>
{
    for(const yaw of [0.3, - 0.9, 1.8, - 2.4])
    {
        const offset = V(- 4.5, 2.2, 0.8)
        const position = V(3, 0.5, - 7)
        // azimuth phi is R_y(-phi) in THREE's rotation-angle convention
        const q = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), - yaw)
        const expected = offset.clone().applyQuaternion(q).add(position)
        const eye = computeChaseEye(offset, position, yaw, 1)
        assert.ok(vecNear(eye, expected, 1e-6), `yaw=${yaw} got ${eye.toArray()} want ${expected.toArray()}`)
    }
})

test('computeChaseEye: does not mutate its inputs', () =>
{
    const offset = V(- 4.5, 2.2, 0.8)
    const position = V(1, 2, 3)
    computeChaseEye(offset, position, 0.9, 1.2)
    assert.ok(vecNear(offset, V(- 4.5, 2.2, 0.8), 0))
    assert.ok(vecNear(position, V(1, 2, 3), 0))
})

// ---------------------------------------------------------------------------
// computeChaseLookTarget
// ---------------------------------------------------------------------------

test('computeChaseLookTarget: yaw=0 sits ahead at the requested height', () =>
{
    const target = computeChaseLookTarget(V(1, 2, 3), 0, 1.0, 0.2)
    assert.ok(vecNear(target, V(2, 2.2, 3)))
})

test('computeChaseLookTarget: yaw=pi/2 points along +Z (azimuth convention)', () =>
{
    const target = computeChaseLookTarget(V(1, 2, 3), Math.PI / 2, 1.0, 0.2)
    assert.ok(vecNear(target, V(1, 2.2, 4)), `got ${target.toArray()}`)
})

test('computeChaseLookTarget: agrees with THREE R_y(-yaw)', () =>
{
    for(const yaw of [0.2, - 1.1, 2.0])
    {
        const position = V(4, 1, - 2)
        const q = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), - yaw)
        const expected = V(1, 0, 0).applyQuaternion(q).multiplyScalar(1.0)
            .add(V(0, 0.2, 0)).add(position)
        const target = computeChaseLookTarget(position, yaw, 1.0, 0.2)
        assert.ok(vecNear(target, expected, 1e-6), `yaw=${yaw} got ${target.toArray()} want ${expected.toArray()}`)
    }
})

// ---------------------------------------------------------------------------
// Combination lock: extractYaw -> computeChaseEye/computeChaseLookTarget
//
// T3 found that the two sides were unit-tested separately but never together,
// which let the mirrored conventions ship. These assertions pin the composed
// geometry: after followYaw converges, the eye must sit at the car-frame
// offset azimuth (atan2(offset.z, offset.x)) relative to the heading, and the
// look target must sit exactly on the heading.
// ---------------------------------------------------------------------------

test('combination: extractYaw + computeChaseEye keeps the camera at the offset azimuth', () =>
{
    const offset = V(- 4.5, 2.2, 0.8)
    const offsetAzimuth = Math.atan2(offset.z, offset.x) // ~169.87 deg (behind, right)
    const position = V(11, 0.5, - 6)

    for(const phi of [0, Math.PI / 2, Math.PI, - 3 * Math.PI / 4])
    {
        // A forward vector whose azimuth is phi (what the physics body carries)
        const forward = V(Math.cos(phi), 0, Math.sin(phi))
        const yaw = extractYaw(forward, 0)
        assert.ok(near(wrapAngle(yaw - phi), 0, 1e-12), `extractYaw phi=${phi}`)

        const eye = computeChaseEye(offset, position, yaw, 1)
        const eyeAzimuth = Math.atan2(eye.z - position.z, eye.x - position.x)
        assert.ok(
            near(wrapAngle(eyeAzimuth - phi), wrapAngle(offsetAzimuth), 1e-9),
            `phi=${phi} eye azimuth diff=${wrapAngle(eyeAzimuth - phi)} want ${wrapAngle(offsetAzimuth)}`
        )
    }
})

test('combination: eye hand-checks at the four cardinals', () =>
{
    const offset = V(- 4.5, 2.2, 0.8)
    const position = V(11, 0.5, - 6)
    const s = Math.SQRT1_2

    // phi = 0: identity rotation
    assert.ok(vecNear(computeChaseEye(offset, position, 0), V(6.5, 2.7, - 5.2), 1e-9))
    // phi = pi/2: (+X -> +Z, +Z -> -X)
    assert.ok(vecNear(computeChaseEye(offset, position, Math.PI / 2), V(10.2, 2.7, - 10.5), 1e-9))
    // phi = pi: both axes negated
    assert.ok(vecNear(computeChaseEye(offset, position, Math.PI), V(15.5, 2.7, - 6.8), 1e-9))
    // phi = -3pi/4: x' = (4.5+0.8)*s, z' = (4.5-0.8)*s
    assert.ok(vecNear(computeChaseEye(offset, position, - 3 * Math.PI / 4), V(11 + 5.3 * s, 2.7, - 6 + 3.7 * s), 1e-9))
})

test('combination: look target stays on the heading for every cardinal', () =>
{
    const position = V(4, 1, - 2)
    for(const phi of [0, Math.PI / 2, Math.PI, - 3 * Math.PI / 4])
    {
        const target = computeChaseLookTarget(position, phi, 1.0, 0.2)
        const targetAzimuth = Math.atan2(target.z - position.z, target.x - position.x)
        assert.ok(near(wrapAngle(targetAzimuth - phi), 0, 1e-9), `phi=${phi} target azimuth off heading`)
        assert.ok(near(target.y - position.y, 0.2, 1e-9))
        assert.ok(near(Math.hypot(target.x - position.x, target.z - position.z), 1.0, 1e-9))
    }
})

// ---------------------------------------------------------------------------
// chaseDistanceScale
// ---------------------------------------------------------------------------

test('chaseDistanceScale: nominal, closest and farthest values', () =>
{
    assert.ok(near(chaseDistanceScale(0.5), 1.0, 1e-12))
    assert.ok(near(chaseDistanceScale(0), 1.4, 1e-12))
    assert.ok(near(chaseDistanceScale(1), 0.6, 1e-12))
})

test('chaseDistanceScale: clamps outside the ratio range', () =>
{
    for(const ratio of [- 10, - 1, 0])
        assert.ok(near(chaseDistanceScale(ratio), 1.4, 1e-12), `ratio=${ratio}`)

    for(const ratio of [1, 2, 10])
        assert.ok(near(chaseDistanceScale(ratio), 0.6, 1e-12), `ratio=${ratio}`)
})

test('chaseDistanceScale: monotonically decreasing and bounded in [0.6, 1.4]', () =>
{
    let previous = Infinity
    for(let i = 0; i <= 100; i++)
    {
        const scale = chaseDistanceScale(i / 100)
        assert.ok(scale <= previous + 1e-12, `regressed at ratio=${i / 100}`)
        assert.ok(scale >= 0.6 && scale <= 1.4, `out of range: ${scale}`)
        previous = scale
    }
})

// ---------------------------------------------------------------------------
// evaluateTransition
// ---------------------------------------------------------------------------

const fromPos = V(0, 2, 0)
const toPos = V(6, 5, - 4)
const fromQuat = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), 0.2)
const toQuat = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), 0.9)

test('evaluateTransition: t=0 equals the start pose', () =>
{
    const r = evaluateTransition(0, fromPos, fromQuat, toPos, toQuat, 1.8)
    assert.ok(vecNear(r.position, fromPos, 1e-6))
    assert.ok(quatNear(r.quaternion, fromQuat, 1e-6))
})

test('evaluateTransition: t=1 equals the end pose', () =>
{
    const r = evaluateTransition(1, fromPos, fromQuat, toPos, toQuat, 1.8)
    assert.ok(vecNear(r.position, toPos, 1e-6))
    assert.ok(quatNear(r.quaternion, toQuat, 1e-6))
})

test('evaluateTransition: midpoint does not dip below both endpoints', () =>
{
    const r = evaluateTransition(0.5, fromPos, fromQuat, toPos, toQuat, 1.8)
    const minimum = Math.min(fromPos.y, toPos.y)
    assert.ok(r.position.y >= minimum - 1e-6, `mid y=${r.position.y} min=${minimum}`)
    assert.ok(near(r.position.y, (fromPos.y + toPos.y) / 2 + 1.8, 1e-6), `y=${r.position.y}`)
})

test('evaluateTransition: zero arc height gives a straight lerp', () =>
{
    const r = evaluateTransition(0.5, fromPos, fromQuat, toPos, toQuat, 0)
    assert.ok(vecNear(r.position, fromPos.clone().lerp(toPos, 0.5), 1e-6))
})

test('evaluateTransition: quaternion stays unit length over the whole sweep', () =>
{
    for(let i = 0; i <= 20; i++)
    {
        const r = evaluateTransition(i / 20, fromPos, fromQuat, toPos, toQuat, 1.8)
        assert.ok(near(r.quaternion.length(), 1, 1e-6), `t=${i / 20} len=${r.quaternion.length()}`)
    }
})

test('evaluateTransition: out-of-range t is clamped', () =>
{
    const lo = evaluateTransition(- 0.5, fromPos, fromQuat, toPos, toQuat, 1.8)
    const hi = evaluateTransition(1.5, fromPos, fromQuat, toPos, toQuat, 1.8)
    assert.ok(vecNear(lo.position, fromPos, 1e-6))
    assert.ok(vecNear(hi.position, toPos, 1e-6))
    assert.ok(quatNear(lo.quaternion, fromQuat, 1e-6))
    assert.ok(quatNear(hi.quaternion, toQuat, 1e-6))
})

test('evaluateTransition: does not mutate its inputs', () =>
{
    const fp = fromPos.clone()
    const fq = fromQuat.clone()
    const tp = toPos.clone()
    const tq = toQuat.clone()
    evaluateTransition(0.37, fp, fq, tp, tq, 1.8)
    assert.ok(vecNear(fp, fromPos, 0))
    assert.ok(quatNear(fq, fromQuat, 0))
    assert.ok(vecNear(tp, toPos, 0))
    assert.ok(quatNear(tq, toQuat, 0))
})

// ---------------------------------------------------------------------------
// clampAboveGround
// ---------------------------------------------------------------------------

test('clampAboveGround: lifts an eye below ground+margin', () =>
{
    const out = clampAboveGround(V(1, 0.2, - 1), 0, 0.4)
    assert.ok(near(out.y, 0.4, 1e-12))
    assert.ok(near(out.x, 1) && near(out.z, - 1))
})

test('clampAboveGround: leaves an eye at/above the limit untouched', () =>
{
    for(const y of [0.4, 0.41, 5])
    {
        const out = clampAboveGround(V(2, y, 3), 0, 0.4)
        assert.ok(near(out.y, y, 1e-12), `y=${y} -> ${out.y}`)
        assert.ok(near(out.x, 2) && near(out.z, 3))
    }
})

test('clampAboveGround: honours a non-zero ground level', () =>
{
    const out = clampAboveGround(V(0, 4.5, 0), 10, 0.5)
    assert.ok(near(out.y, 10.5, 1e-12))
})

test('clampAboveGround: does not mutate the input', () =>
{
    const eye = V(1, 0.1, 2)
    clampAboveGround(eye, 0, 0.4)
    assert.ok(near(eye.y, 0.1, 1e-12))
})
