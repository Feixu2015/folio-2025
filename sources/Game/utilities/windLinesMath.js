// Spoiler wind lines — pure math (no browser / Game / three dependency).
//
// Tuning tables + helpers shared by SpeedWindLines.js (renderer) and
// tests/wind-lines-math.test.mjs. Kept dependency-free on purpose so node can
// import it without pulling three/webgpu or the whole Game bundle.
//
// Chassis local space follows vehicleSpoilerMath.js: +X front, +Y up, Z width.
// The rear of the car is -X. `xzSpeed` is the planar speed in m/s produced by
// PhysicsVehicle.updatePostPhysics().

// Speed where a normal (non-boosting) car starts showing wind lines.
export const WIND_LINE_SPEED_THRESHOLD = 16

// Boosting lowers the onset threshold so the effect reads while boosting.
export const WIND_LINE_BOOST_SPEED_THRESHOLD = 8

// Speed at which intensity reaches 1. Matches PhysicsVehicle.topSpeedBoost.
export const WIND_LINE_FULL_INTENSITY_SPEED = 40

// Subtlety cap: opacity never exceeds this, and it stays below the bloom
// threshold (Rendering.js bloomPass.threshold = 1), so lines never glow.
export const WIND_LINE_MAX_OPACITY = 0.35
export const WIND_LINE_BLOOM_THRESHOLD = 1

// Spawn cadence (milliseconds of game time). Higher intensity -> shorter gap.
export const WIND_LINE_SPAWN_INTERVAL_MAX_MS = 900
export const WIND_LINE_SPAWN_INTERVAL_MIN_MS = 120
export const WIND_LINE_SPAWN_INTERVAL_FLOOR_MS = 60

// Per-line lifetime (milliseconds of game time). Higher intensity -> shorter
// lived streaks so pool turnover keeps the tail readable instead of saturating.
export const WIND_LINE_LIFETIME_MAX_MS = 1200
export const WIND_LINE_LIFETIME_MIN_MS = 600

const clamp01 = (value) => Math.min(1, Math.max(0, value))

const lerp = (start, end, ratio) => start + (end - start) * ratio

const smoothstep = (value, min, max) =>
{
    const x = clamp01((value - min) / (max - min))
    return x * x * (3 - 2 * x)
}

const finiteOrZero = (value) => Number.isFinite(value) ? value : 0

/**
 * Map planar speed to a 0..1 intensity.
 *
 * Onset at 16 m/s; while boosting the onset drops to 8 m/s. Between the
 * threshold and WIND_LINE_FULL_INTENSITY_SPEED the value follows a smoothstep,
 * so the fade-in has no visible step at the threshold and no overshoot.
 */
export function intensityFromSpeed(xzSpeed, boosting)
{
    const speed = finiteOrZero(xzSpeed)
    const threshold = boosting ? WIND_LINE_BOOST_SPEED_THRESHOLD : WIND_LINE_SPEED_THRESHOLD

    if(speed <= threshold)
        return 0

    return smoothstep(speed, threshold, WIND_LINE_FULL_INTENSITY_SPEED)
}

/**
 * Milliseconds until the next line spawns at the given intensity.
 *
 * `rng` must return [0, 1); defaults to Math.random. The deterministic base
 * interval shrinks monotonically with intensity and is then jittered by
 * ±25% so successive lines are not metronomic.
 */
export function spawnIntervalMs(intensity, rng = Math.random)
{
    const i = clamp01(finiteOrZero(intensity))
    const base = lerp(WIND_LINE_SPAWN_INTERVAL_MAX_MS, WIND_LINE_SPAWN_INTERVAL_MIN_MS, i)
    const random = typeof rng === 'function' ? finiteOrZero(rng()) : 0
    const jitter = 0.75 + 0.5 * clamp01(random)

    return Math.min(
        WIND_LINE_SPAWN_INTERVAL_MAX_MS * 1.25,
        Math.max(WIND_LINE_SPAWN_INTERVAL_FLOOR_MS, base * jitter)
    )
}

/**
 * Peak opacity for an intensity. Linear from 0 to WIND_LINE_MAX_OPACITY so the
 * effect stays "subtle" and under the bloom threshold at every speed.
 */
export function opacityForIntensity(intensity)
{
    return clamp01(finiteOrZero(intensity)) * WIND_LINE_MAX_OPACITY
}

/**
 * Lifetime of a single streak in milliseconds. Faster -> shorter lived lines,
 * which pairs with the shorter spawn interval to keep density proportional.
 */
export function lifetimeMs(intensity)
{
    const i = clamp01(finiteOrZero(intensity))
    return lerp(WIND_LINE_LIFETIME_MAX_MS, WIND_LINE_LIFETIME_MIN_MS, i)
}

/**
 * Left/right anchor offsets relative to a variant's wing tip, in chassis-local
 * meters. Index matches SPOILER_VARIANTS: 0 none, 1 ducktail, 2 gt, 3 rally.
 *
 * Offsets push each anchor to the trailing edge of the wing and a few
 * centimeters outboard, so streaks leave from where the airflow separates.
 * `none` has no spoiler and therefore no anchors.
 *
 * Returns fresh objects; mutating the result cannot corrupt the table.
 */
const ANCHOR_OFFSETS = [
    [], // none
    [ // ducktail: chord 0.26 centered at rearX + 0.13 -> trailing edge at rearX
        { side: -1, dx: -0.13, dy: -0.005, dz: -0.01 },
        { side: 1, dx: -0.13, dy: -0.005, dz: 0.01 },
    ],
    [ // GT wing: chord 0.34 centered at rearX + 0.12
        { side: -1, dx: -0.17, dy: 0, dz: -0.02 },
        { side: 1, dx: -0.17, dy: 0, dz: 0.02 },
    ],
    [ // Rally wing: chord 0.40 centered at rearX + 0.14
        { side: -1, dx: -0.20, dy: 0.02, dz: -0.02 },
        { side: 1, dx: -0.20, dy: 0.02, dz: 0.02 },
    ],
]

export function anchorOffsets(variantIndex)
{
    const table = ANCHOR_OFFSETS[variantIndex]
    if(!Array.isArray(table))
        return []

    return table.map((offset) => ({ ...offset }))
}

// Wing-tip geometry per variant, expressed against the mount frame returned
// by computeMount(). These constants mirror VehicleSpoiler.buildDucktail /
// buildGtWing / buildRallyWing (chord / post height / span ratios); update them
// together if that file changes.
const VARIANT_TIP_SPEC = [
    null, // none
    { x: 0.13, y: 0.025, zRatio: 0.80 }, // ducktail: deck lip
    { x: 0.12, y: 0.34, zRatio: 1.00 },  // GT wing: posts 0.34 high
    { x: 0.14, y: 0.50, zRatio: 1.06 },  // Rally wing: posts 0.50 high
]

/**
 * Wing tips in chassis-local coordinates for a mount + variant.
 * `mount` only needs { rearX, deckY, halfSpan } (computeMount output).
 */
export function spoilerTips(mount, variantIndex)
{
    const spec = VARIANT_TIP_SPEC[variantIndex]
    if(!spec || !mount)
        return []

    return [ -1, 1 ].map((side) => ({
        side,
        x: mount.rearX + spec.x,
        y: mount.deckY + spec.y,
        z: side * mount.halfSpan * spec.zRatio,
    }))
}

/**
 * Resolved left/right anchors in chassis-local coordinates: wing tip plus the
 * variant's trailing-edge offset. Empty for `none` or invalid input.
 */
export function resolveAnchors(mount, variantIndex)
{
    const offsets = anchorOffsets(variantIndex)
    if(offsets.length === 0)
        return []

    return spoilerTips(mount, variantIndex).map((tip) =>
    {
        const offset = offsets.find((entry) => entry.side === tip.side)
        return {
            side: tip.side,
            x: tip.x + offset.dx,
            y: tip.y + offset.dy,
            z: tip.z + offset.dz,
        }
    })
}
