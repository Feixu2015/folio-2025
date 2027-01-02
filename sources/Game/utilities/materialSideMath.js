// ---------------------------------------------------------------------------
// Material side helpers — shared by Materials.js factories and its
// createFromMaterial() conversion.
//
// Extracted so unit tests can import them in plain node without pulling in
// Game.js -> View.js -> seedrandom (whose CJS/ESM named-export interop breaks
// outside vite). No behaviour change: same THREE constants, same fallback.
//
// Semantics:
//   * Built-in materials (palette / gradients / emissive) are always
//     double-sided: every source GLB material name they shadow declares
//     doubleSided=true, and the runtime paint gradients inherit the same
//     intent.
//   * Runtime conversions restore the source material's own side when it has
//     one, falling back to DoubleSide (never FrontSide) when it does not.
// ---------------------------------------------------------------------------

import * as THREE from 'three/webgpu'

/** Side used by every built-in material factory in Materials.js. */
export const BUILTIN_MATERIAL_SIDE = THREE.DoubleSide

/** True while the built-in side renders both faces (guard against silent drift). */
export const BUILTIN_DOUBLE_SIDED = BUILTIN_MATERIAL_SIDE !== THREE.FrontSide

/**
 * Resolve the side for a converted material.
 * `baseSide` is the source material's side; null/undefined falls back to
 * DoubleSide so the original double-sided intent survives the swap to
 * MeshDefaultMaterial. Any explicit side (including FrontSide = 0) passes
// through untouched.
 */
export function resolveMaterialSide(baseSide)
{
    return baseSide ?? THREE.DoubleSide
}
