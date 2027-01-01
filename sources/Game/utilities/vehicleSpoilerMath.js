// Vehicle spoiler — pure math (no browser / Game dependency).
//
// Variant table + mount derivation shared by VehicleSpoiler.js (visuals) and
// tests/vehicle-spoiler.test.mjs. Kept dependency-free on purpose so node can
// import it without pulling three/webgpu or the whole Game bundle.
//
// Chassis local space: +X front, +Y up, Z width. The rear of the car is -X.

export const SPOILER_VARIANTS = [
    { id: 'none', name: 'No spoiler', label: 'No spoiler' },
    { id: 'ducktail', name: 'Ducktail', label: 'Ducktail' },
    { id: 'gt', name: 'GT wing', label: 'GT wing' },
    { id: 'rally', name: 'Rally wing', label: 'Rally wing' },
]

// Cycle through variants. `step` may be negative (reverse direction).
export function nextVariantIndex(current, step = 1)
{
    const count = SPOILER_VARIANTS.length
    return ((current + step) % count + count) % count
}

const clamp = (value, min, max) => Math.min(max, Math.max(min, value))

// Derive a spoiler mounting frame from a chassis-local body bounding box.
// `box` only needs { min: {x,y,z}, max: {x,y,z} } (a THREE.Box3 works too).
export function computeMount(box)
{
    const length = box.max.x - box.min.x
    const height = box.max.y - box.min.y
    const width = box.max.z - box.min.z

    const rearX = box.min.x + 0.06 * length
    const deckY = box.max.y - 0.28 * height
    const halfSpan = clamp(0.42 * width, 0.55, 0.85)

    return {
        rearX,
        deckY,
        halfSpan,
        roofY: box.max.y,
        length,
        height,
        width,
    }
}
