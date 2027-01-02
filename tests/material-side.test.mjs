// Material side restoration — docs/plans/2027-01-02-material-side-restore/task-book.md.
//
// Run:  npm test                              (node --test tests/*.test.mjs)
//       node --test tests/material-side.test.mjs
//
// The helpers live in sources/Game/utilities/materialSideMath.js so they can be
// imported in plain node without pulling Game.js -> View.js -> seedrandom
// (whose CJS/ESM named-export interop breaks outside vite). Materials.js wires
// the same symbols; a wiring guard at the bottom keeps the connection visible.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import * as THREE from 'three/webgpu'

import {
    BUILTIN_MATERIAL_SIDE,
    BUILTIN_DOUBLE_SIDED,
    resolveMaterialSide,
} from '../sources/Game/utilities/materialSideMath.js'

// ---------------------------------------------------------------------------
// Locked THREE semantics
// ---------------------------------------------------------------------------

test('THREE side constants keep their numeric values', () =>
{
    assert.equal(THREE.FrontSide, 0)
    assert.equal(THREE.BackSide, 1)
    assert.equal(THREE.DoubleSide, 2)
})

// ---------------------------------------------------------------------------
// resolveMaterialSide — source double-sided intent survives the conversion
// ---------------------------------------------------------------------------

test('resolveMaterialSide: nullish side falls back to DoubleSide', () =>
{
    assert.equal(resolveMaterialSide(undefined), THREE.DoubleSide)
    assert.equal(resolveMaterialSide(undefined), 2)
    assert.equal(resolveMaterialSide(null), THREE.DoubleSide)
    assert.equal(resolveMaterialSide(null), 2)
})

test('resolveMaterialSide: explicit source sides pass through untouched', () =>
{
    assert.equal(resolveMaterialSide(THREE.FrontSide), THREE.FrontSide)
    assert.equal(resolveMaterialSide(THREE.FrontSide), 0)
    assert.equal(resolveMaterialSide(THREE.BackSide), THREE.BackSide)
    assert.equal(resolveMaterialSide(THREE.BackSide), 1)
    assert.equal(resolveMaterialSide(THREE.DoubleSide), THREE.DoubleSide)
    assert.equal(resolveMaterialSide(THREE.DoubleSide), 2)
})

test('resolveMaterialSide: never coerces FrontSide (0) into the fallback', () =>
{
    // ?? only catches null/undefined, so a deliberate single-sided source stays single-sided.
    assert.notEqual(resolveMaterialSide(THREE.FrontSide), THREE.DoubleSide)
    assert.equal(resolveMaterialSide(0), 0)
})

// ---------------------------------------------------------------------------
// Built-in materials are double-sided
// ---------------------------------------------------------------------------

test('built-in material side is DoubleSide', () =>
{
    assert.equal(BUILTIN_MATERIAL_SIDE, THREE.DoubleSide)
    assert.equal(BUILTIN_MATERIAL_SIDE, 2)
    assert.notEqual(BUILTIN_MATERIAL_SIDE, THREE.FrontSide)
})

test('BUILTIN_DOUBLE_SIDED matches the built-in side', () =>
{
    assert.equal(BUILTIN_DOUBLE_SIDED, true)
    assert.equal(BUILTIN_DOUBLE_SIDED, BUILTIN_MATERIAL_SIDE !== THREE.FrontSide)
})

// ---------------------------------------------------------------------------
// Wiring guard — Materials.js must consume the shared helpers
// ---------------------------------------------------------------------------

test('Materials.js consumes the shared side helpers', async () =>
{
    const source = await readFile(new URL('../sources/Game/Materials.js', import.meta.url), 'utf8')

    assert.match(source, /resolveMaterialSide\(baseMaterial\.side\)/,
        'createFromMaterial must resolve the side through the helper')
    assert.match(source, /side:\s*BUILTIN_MATERIAL_SIDE/,
        'built-in factories must take their side from the helper constant')
})

test('Foliage.js consumes the shared side helper', async () =>
{
    const source = await readFile(new URL('../sources/Game/World/Foliage.js', import.meta.url), 'utf8')

    assert.match(source, /side:\s*BUILTIN_MATERIAL_SIDE/,
        'foliage leaf-cluster material must take its side from the helper constant')
    assert.match(source, /import\s*\{\s*BUILTIN_MATERIAL_SIDE\s*\}\s*from\s*'[^']*materialSideMath\.js'/,
        'foliage material must import the shared side helper')
})
