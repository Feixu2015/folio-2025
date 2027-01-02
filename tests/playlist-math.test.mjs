// F6 自选歌单 — pure playlist math + default data table.
//
// Run:  npm test
//       node --test tests/playlist-math.test.mjs

import { test } from 'node:test'
import assert from 'node:assert/strict'

import { DEFAULT_PLAYLIST } from '../sources/data/playlist.js'
import {
    CUSTOM_ENTRY_NON_PERSISTED,
    isPlayable,
    normalizeEntries,
    resolveNextIndex,
    sanitizeCustomEntries,
} from '../sources/Game/utilities/playlistMath.js'

const builtin = (overrides = {}) => ({
    id: 'sudo',
    title: 'Sudo',
    artist: 'Kounine',
    path: 'sounds/musics/Sudo.mp3',
    license: 'CC0',
    ...overrides,
})

const custom = (overrides = {}) => ({
    id: 'local-abc',
    title: 'My Song',
    artist: 'Me',
    sourceKey: 'my-song',
    objectUrl: 'blob:https://example.test/abc',
    ...overrides,
})

// ---------------------------------------------------------------- data table

test('default playlist keeps the three CC0 tracks and their original paths', () =>
{
    const cc0 = DEFAULT_PLAYLIST.filter(entry => entry.license === 'CC0')
    assert.equal(cc0.length, 3)
    assert.deepEqual(cc0.map(entry => entry.path), [
        'sounds/musics/Sudo.mp3',
        'sounds/musics/Boy.mp3',
        'sounds/musics/Baguira.mp3',
    ])
    assert.ok(cc0.every(entry => entry.id && entry.title && entry.artist))
})

test('We Will Rock You exists as a non-playable copyright placeholder', () =>
{
    const entry = DEFAULT_PLAYLIST.find(item => item.id === 'we-will-rock-you')
    assert.ok(entry)
    assert.equal(entry.title, 'We Will Rock You')
    assert.equal(entry.artist, 'Queen')
    assert.equal(entry.path, null)
    assert.equal(entry.available, false)
    assert.match(entry.reason, /copyright/)
    assert.equal(isPlayable(entry), false)
})

// --------------------------------------------------------------- isPlayable

test('isPlayable accepts built-ins and local imports with a source', () =>
{
    assert.equal(isPlayable(builtin()), true)
    assert.equal(isPlayable(custom()), true)
    assert.equal(isPlayable(builtin({ path: '' })), false)
    assert.equal(isPlayable(builtin({ path: null, objectUrl: 'blob:x' })), true)
})

test('isPlayable rejects placeholders, re-import flags and bad input', () =>
{
    assert.equal(isPlayable(builtin({ path: null, available: false })), false)
    assert.equal(isPlayable(custom({ objectUrl: undefined, needsReimport: true })), false)
    assert.equal(isPlayable(null), false)
    assert.equal(isPlayable(undefined), false)
    assert.equal(isPlayable('sounds/musics/Sudo.mp3'), false)
    assert.equal(isPlayable([]), false)
})

// ----------------------------------------------------------- normalizeEntries

test('normalizeEntries drops unplayable rows and preserves order', () =>
{
    const raw = [
        builtin({ id: 'a' }),
        builtin({ id: 'b', available: false }),
        custom({ id: 'c' }),
        null,
        'junk',
        builtin({ id: 'd' }),
    ]

    const result = normalizeEntries(raw)
    assert.deepEqual(result.map(entry => entry.id), [ 'a', 'c', 'd' ])
    assert.ok(result.every(entry => entry.available === true))
})

test('normalizeEntries returns copies and tolerates non-array input', () =>
{
    const source = builtin()
    const [ result ] = normalizeEntries([ source ])
    result.title = 'mutated'
    assert.equal(source.title, 'Sudo')

    assert.deepEqual(normalizeEntries(null), [])
    assert.deepEqual(normalizeEntries('nope'), [])
})

// --------------------------------------------------------- resolveNextIndex

test('resolveNextIndex skips unavailable entries sequentially', () =>
{
    const entries = [
        builtin({ id: 'a' }),
        builtin({ id: 'b', available: false }),
        builtin({ id: 'c' }),
    ]
    assert.equal(resolveNextIndex(entries, 0), 2)
    assert.equal(resolveNextIndex(entries, 2, { repeat: 'all' }), 0)
})

test('resolveNextIndex reports -1 when nothing is playable', () =>
{
    const entries = [ builtin({ available: false }), builtin({ path: null }) ]
    assert.equal(resolveNextIndex(entries, 0, { repeat: 'all' }), -1)
    assert.equal(resolveNextIndex([], 0), -1)
    assert.equal(resolveNextIndex(null, 0), -1)
})

test('repeat=off stops after the last playable entry', () =>
{
    const entries = [ builtin(), builtin({ id: 'b' }), builtin({ id: 'c' }) ]
    assert.equal(resolveNextIndex(entries, 2, { repeat: 'off' }), -1)
    assert.equal(resolveNextIndex(entries, 1, { repeat: 'off' }), 2)
})

test('repeat=all wraps around like the legacy player', () =>
{
    const entries = [ builtin(), builtin({ id: 'b' }), builtin({ id: 'c' }) ]
    assert.equal(resolveNextIndex(entries, 2, { repeat: 'all' }), 0)
    assert.equal(resolveNextIndex(entries, 0, { repeat: 'all' }), 1)
})

test('repeat=one repeats the current entry', () =>
{
    const entries = [ builtin(), builtin({ id: 'b' }), builtin({ id: 'c' }) ]
    assert.equal(resolveNextIndex(entries, 0, { repeat: 'one' }), 0)
    assert.equal(resolveNextIndex(entries, 1, { repeat: 'one' }), 1)
    assert.equal(resolveNextIndex(entries, 2, { repeat: 'one' }), 2)
})

test('repeat=one falls back to the first playable entry on a bad cursor', () =>
{
    const entries = [ builtin(), builtin({ id: 'b' }), builtin({ id: 'c' }) ]
    assert.equal(resolveNextIndex(entries, 99, { repeat: 'one' }), 0)
    assert.equal(resolveNextIndex(entries, null, { repeat: 'one' }), 0)
})

test('a single playable entry always resolves to itself', () =>
{
    const entries = [ builtin({ available: false }), builtin({ id: 'only' }), builtin({ available: false }) ]
    assert.equal(resolveNextIndex(entries, 0, { repeat: 'off' }), 1)
    assert.equal(resolveNextIndex(entries, 2, { repeat: 'one' }), 1)
})

test('invalid cursors start at the first playable entry', () =>
{
    const entries = [ builtin({ available: false }), builtin({ id: 'b' }), builtin({ id: 'c' }) ]
    assert.equal(resolveNextIndex(entries, -1), 1)
    assert.equal(resolveNextIndex(entries, null), 1)
    assert.equal(resolveNextIndex(entries, undefined), 1)
    assert.equal(resolveNextIndex(entries, 42), 1)
})

test('unknown repeat values fall back to off', () =>
{
    const entries = [ builtin(), builtin({ id: 'b' }), builtin({ id: 'c' }) ]
    assert.equal(resolveNextIndex(entries, 2, { repeat: 'nonsense' }), -1)
    assert.equal(resolveNextIndex(entries, 2, {}), -1)
})

test('shuffle only picks playable entries and avoids the current one', () =>
{
    const entries = [
        builtin(),
        builtin({ id: 'b', available: false }),
        builtin({ id: 'c' }),
        builtin({ id: 'd' }),
    ]

    for(let attempt = 0; attempt < 50; attempt++)
    {
        const next = resolveNextIndex(entries, 0, { shuffle: true })
        assert.ok(next === 2 || next === 3, `unexpected shuffle target ${next}`)
        assert.equal(isPlayable(entries[next]), true)
    }
})

test('shuffle with a broken current entry still lands on a playable one', () =>
{
    const entries = [
        builtin({ available: false }),
        builtin({ id: 'b' }),
        builtin({ id: 'c' }),
    ]

    for(let attempt = 0; attempt < 50; attempt++)
    {
        const next = resolveNextIndex(entries, 0, { shuffle: true })
        assert.equal(isPlayable(entries[next]), true)
    }
})

test('shuffle works with more than two candidates', () =>
{
    const entries = [ builtin(), builtin({ id: 'b' }), builtin({ id: 'c' }), builtin({ id: 'd' }) ]
    const seen = new Set()

    for(let attempt = 0; attempt < 100; attempt++)
    {
        const next = resolveNextIndex(entries, 0, { shuffle: true, repeat: 'all' })
        assert.ok(next >= 0 && next <= 3)
        assert.notEqual(next, 0)
        seen.add(next)
    }

    assert.ok(seen.has(1) && seen.has(2) && seen.has(3))
})

// ------------------------------------------------------ sanitizeCustomEntries

test('sanitizeCustomEntries keeps the documented shape and strips extras', () =>
{
    const [ entry ] = sanitizeCustomEntries([
        {
            id: 'local-1',
            title: '  My Song  ',
            artist: '  Me ',
            sourceKey: 'my-song',
            objectUrl: 'blob:https://example.test/abc',
            format: 'mp3',
            path: 'should-be-dropped',
            evil: '<script>',
        },
    ])

    assert.deepEqual(entry, {
        id: 'local-1',
        title: 'My Song',
        artist: 'Me',
        sourceKey: 'my-song',
        objectUrl: 'blob:https://example.test/abc',
        format: 'mp3',
    })
    assert.equal('objectUrl' in entry && entry.objectUrl !== undefined, true)
    assert.ok(CUSTOM_ENTRY_NON_PERSISTED.includes('objectUrl'))
})

test('sanitizeCustomEntries derives an id from sourceKey when missing', () =>
{
    const [ entry ] = sanitizeCustomEntries([{ title: 'Song', sourceKey: 'song-key' }])
    assert.equal(entry.id, 'custom:song-key')
    assert.equal(entry.artist, '')
})

test('sanitizeCustomEntries drops invalid rows but preserves order', () =>
{
    const result = sanitizeCustomEntries([
        null,
        'junk',
        [],
        { title: '', sourceKey: 'x' },
        { title: 'No key' },
        { title: 'First', sourceKey: 'first' },
        { title: 'Second', sourceKey: 'second', objectUrl: '   ' },
        { title: 'Third', sourceKey: 'third' },
    ])

    assert.deepEqual(result.map(entry => entry.title), [ 'First', 'Second', 'Third' ])
    assert.equal('objectUrl' in result[1], false)
    assert.deepEqual(sanitizeCustomEntries(null), [])
    assert.deepEqual(sanitizeCustomEntries({}), [])
})
