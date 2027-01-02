// Versioned storage wrapper — task G1 foundation.
//
// Run:  npm test
//       node --test tests/storage.test.mjs
//
// The module must stay importable in plain node (no DOM/WebGL), so the
// backend is injected through options.backend or installed lazily on
// globalThis.localStorage.

import { test } from 'node:test'
import assert from 'node:assert/strict'

import { Storage, storage as defaultStorage } from '../sources/Game/utilities/storage.js'

class MemoryStore
{
    constructor()
    {
        this.map = new Map()
    }

    getItem(key)
    {
        return this.map.has(key) ? this.map.get(key) : null
    }

    setItem(key, value)
    {
        this.map.set(key, String(value))
    }

    removeItem(key)
    {
        this.map.delete(key)
    }
}

const makeStorage = (options = {}) =>
{
    const backend = new MemoryStore()
    const instance = new Storage({ backend, ...options })
    return { backend, instance }
}

test('set/get round-trip stores an envelope under the namespace prefix', () =>
{
    const { backend, instance } = makeStorage()

    assert.equal(instance.set('fishing:catalog', { species: [ 'carp' ] }), true)

    // Key is namespaced exactly once: folio:fishing:catalog
    const rawKeys = [ ...backend.map.keys() ]
    assert.deepEqual(rawKeys, [ 'folio:fishing:catalog' ])

    const raw = JSON.parse(backend.map.get('folio:fishing:catalog'))
    assert.equal(raw.v, 1)
    assert.deepEqual(raw.data, { species: [ 'carp' ] })

    assert.deepEqual(instance.get('fishing:catalog'), { species: [ 'carp' ] })
})

test('get returns fallback for missing keys without writing anything', () =>
{
    const { backend, instance } = makeStorage()
    const fallback = { empty: true }

    assert.equal(instance.get('weather:preset', 'none'), 'none')
    assert.equal(instance.get('weather:preset'), null)
    assert.equal(instance.get('weather:preset', fallback), fallback)
    assert.equal(backend.map.size, 0)
})

test('corrupt JSON falls back instead of throwing', () =>
{
    const { backend, instance } = makeStorage()
    backend.map.set('folio:kidmode:enabled', '{ this is not json')

    assert.doesNotThrow(() => instance.get('kidmode:enabled', false))
    assert.equal(instance.get('kidmode:enabled', false), false)
})

test('envelope carries the configured schema version', () =>
{
    const { backend, instance } = makeStorage({ version: 7 })

    instance.set('decoration:parts', [ 'spoiler' ])
    const raw = JSON.parse(backend.map.get('folio:decoration:parts'))

    assert.equal(raw.v, 7)
    assert.equal(instance.get('decoration:parts')[ 0 ], 'spoiler')
})

test('remove deletes the namespaced key', () =>
{
    const { backend, instance } = makeStorage()

    instance.set('playlist:custom', [ 'track-a' ])
    assert.equal(instance.remove('playlist:custom'), true)

    assert.equal(backend.map.has('folio:playlist:custom'), false)
    assert.equal(instance.get('playlist:custom', null), null)
    assert.equal(instance.remove('playlist:custom'), true)
})

test('prefix is applied idempotently and reject empty keys', () =>
{
    const { instance } = makeStorage({ prefix: 'folio:' })

    assert.equal(instance.fullKey('music:volume'), 'folio:music:volume')
    assert.equal(instance.fullKey('folio:music:volume'), 'folio:music:volume')
    assert.throws(() => instance.fullKey(''), TypeError)
})

test('migrate hook upgrades old payloads and persists the new envelope', () =>
{
    const calls = []
    const { backend, instance } = makeStorage({
        version: 2,
        migrate: (fromVersion, data) =>
        {
            calls.push(fromVersion)
            return { ...data, upgraded: true }
        },
    })

    // Simulate a legacy unversioned write.
    backend.map.set('folio:legacy:key', JSON.stringify({ old: true }))

    const result = instance.get('legacy:key')
    assert.deepEqual(calls, [ 0 ])
    assert.deepEqual(result, { old: true, upgraded: true })

    const raw = JSON.parse(backend.map.get('folio:legacy:key'))
    assert.equal(raw.v, 2)
    assert.deepEqual(raw.data, { old: true, upgraded: true })

    // Second read no longer migrates.
    instance.get('legacy:key')
    assert.deepEqual(calls, [ 0 ])
})

test('falls back quietly when no storage backend exists', () =>
{
    const globals = globalThis
    const original = globals.localStorage
    delete globals.localStorage

    try
    {
        const offline = new Storage({ prefix: 'folio:' })
        assert.equal(offline.get('anything', 'fallback'), 'fallback')
        assert.equal(offline.set('anything', 1), false)
        assert.equal(offline.remove('anything'), false)
    }
    finally
    {
        if(typeof original !== 'undefined')
            globals.localStorage = original
    }
})

test('default export is a ready-to-use shared instance', () =>
{
    assert.ok(defaultStorage instanceof Storage)
    assert.equal(defaultStorage.prefix, 'folio:')
    assert.equal(defaultStorage.version, 1)
})
