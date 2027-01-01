// ---------------------------------------------------------------------------
// Chase (behind-the-car) camera — pure math helpers.
//
// Extracted from sources/Game/View.js so unit tests can import them without
// pulling in the browser-only dependencies of that module (camera-controls
// install, gsap, seedrandom, DOM). No behaviour change: same THREE classes,
// same formulas, same mode values.
//
// All rotation helpers are yaw-only (about world +Y): pitch/roll never enter
// the camera, so the view cannot tumble when the car flips.
//
// YAW = AZIMUTH CONVENTION (single source of truth for this module):
// every angle here is an azimuth in the world XZ plane,
//
//     azimuth = atan2(z, x)
//
// so 0 points along +X, +pi/2 along +Z, pi along -X. extractYaw() already
// produces this convention, which means followYaw()'s damped yaw can be fed
// straight into computeChaseEye()/computeChaseLookTarget().
//
// Rotating a vehicle-local vector by azimuth phi (local +X = front,
// local +Z = right) therefore maps:
//     local +X -> (cos phi, 0, sin phi)
//     local +Z -> (-sin phi, 0, cos phi)
//
// That mapping is THREE's R_y(-phi), NOT R_y(+phi). The explicit cos/sin
// formulas below deliberately avoid THREE's rotation-angle sign convention so
// the two sides of the follow chain can never drift apart again.
// ---------------------------------------------------------------------------

import * as THREE from 'three/webgpu'
import { clamp } from './maths.js'

export const MODE_DEFAULT = 1
export const MODE_FREE = 2
export const MODE_CHASE = 3

const TWO_PI = Math.PI * 2
const YAW_EPSILON = 1e-6

// Normalize an angle to (-PI, PI]. Keeps every follow step on the shortest arc
// (a 180 deg turn never winds the long way around).
export function wrapAngle(angle)
{
    let result = angle % TWO_PI
    if(result <= - Math.PI)
        result += TWO_PI
    else if(result > Math.PI)
        result -= TWO_PI
    return result
}

// Frame-rate independent first-order damping coefficient, always within [0, 1].
export function dampAlpha(k, delta)
{
    return 1 - Math.exp(- k * delta)
}

// Head-frame azimuth (world) of a forward vector: atan2(z, x). This is the
// module-wide azimuth convention (see header); consumers must use the same one.
// A forward vector without a meaningful XZ projection (car nearly vertical)
// yields no usable heading, so the previous yaw is kept instead.
export function extractYaw(forward, fallback)
{
    if(Math.hypot(forward.x, forward.z) < YAW_EPSILON)
        return fallback

    return Math.atan2(forward.z, forward.x)
}

// One damped yaw step towards targetYaw. Never overshoots because
// dampAlpha(k, delta) <= 1; wrapAngle keeps the step on the shortest arc.
export function followYaw(current, target, k, delta)
{
    return current + wrapAngle(target - current) * dampAlpha(k, delta)
}

// Eye position: offset scaled by `scale` and rotated by the azimuth `yaw`
// (see module header), then translated by the vehicle position. Yaw only —
// no pitch/roll. local +X maps onto the world heading (cos yaw, 0, sin yaw).
export function computeChaseEye(offset, position, yaw, scale = 1)
{
    const cos = Math.cos(yaw)
    const sin = Math.sin(yaw)
    const x = offset.x * scale
    const y = offset.y * scale
    const z = offset.z * scale

    return new THREE.Vector3(
        position.x + x * cos - z * sin,
        position.y + y,
        position.z + x * sin + z * cos
    )
}

// Look target ahead of the anchor along the azimuth `yaw` (see module header):
// local +X maps onto (cos yaw, 0, sin yaw).
export function computeChaseLookTarget(position, yaw, forwardDist, heightOffset)
{
    return new THREE.Vector3(
        position.x + forwardDist * Math.cos(yaw),
        position.y + heightOffset,
        position.z + forwardDist * Math.sin(yaw)
    )
}

// Maps the zoom ratio (0..1, larger = closer) onto a distance multiplier for
// the chase offset. baseRatio 0.5 -> 1.0 (nominal); clamped to [0.6, 1.4].
export function chaseDistanceScale(ratio)
{
    return clamp(1 + (0.5 - ratio) * 0.8, 0.6, 1.4)
}

export function evaluateTransition(t, fromPos, fromQuat, toPos, toQuat, arcHeight)
{
    const clampedT = clamp(t, 0, 1)
    // easeInOutCubic
    const eased = clampedT < 0.5
        ? 4 * clampedT * clampedT * clampedT
        : 1 - Math.pow(- 2 * clampedT + 2, 3) / 2

    const position = fromPos.clone().lerp(toPos, eased)
    position.y += Math.sin(Math.PI * clampedT) * arcHeight
    const quaternion = fromQuat.clone().slerp(toQuat, eased)

    return { position, quaternion }
}

export function clampAboveGround(eye, groundY, margin)
{
    const result = eye.clone()
    const minimum = groundY + margin
    if(result.y < minimum)
        result.y = minimum
    return result
}
