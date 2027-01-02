// Node module-resolution hook for the VehicleDecoration unit test.
//
// VehicleDecoration.js -> Materials/MeshDefaultMaterial.js -> Game.js drags in
// the whole browser bundle (View / seedrandom CJS interop / DOM), which cannot
// load under plain `node --test` (see tests/vehicle-decoration-math.test.mjs
// header). The decoration logic itself only needs a handful of game services,
// so this hook redirects that single import to tests/helpers/decoration-game-stub.mjs.
// Everything else — three/webgpu, three/tsl, materialSideMath,
// vehicleDecorationMath, VehicleDecoration.js — is the real production module.

const STUB_URL = new URL('./decoration-game-stub.mjs', import.meta.url).href

export async function resolve(specifier, context, nextResolve)
{
    if(specifier === '../Game.js'
        && typeof context.parentURL === 'string'
        && context.parentURL.includes(`${'/Materials/'}MeshDefaultMaterial.js`))
    {
        return { url: STUB_URL, shortCircuit: true }
    }

    return nextResolve(specifier, context)
}
