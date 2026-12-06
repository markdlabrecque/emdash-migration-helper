import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeJsonColumn, decodeJsonColumn, shouldImportMetaValue } from '../lib/empty-values.mjs';
await test('JSON codec preserves scalar/container kinds and absence without bool-number conflation', () => {
    for (const value of [false, true, 0, 1, '', '0', 'false', 'ordinary', null, [], {}, { nested: false }]) {
        assert.deepStrictEqual(decodeJsonColumn(encodeJsonColumn(value)), value);
    }
    assert.equal(encodeJsonColumn(undefined), null);
});
await test('meta admission preserves representable empties without converting empty numerics to zero', () => {
    for (const type of ['json', 'string', 'text', 'url']) {
        assert.equal(shouldImportMetaValue('', type), true);
    }
    for (const type of ['integer', 'number', 'boolean', 'datetime', 'reference', 'image']) {
        assert.equal(shouldImportMetaValue('', type), false);
    }
    assert.equal(shouldImportMetaValue(null, 'json'), true);
    assert.equal(shouldImportMetaValue(null, 'string'), false);
    assert.equal(shouldImportMetaValue(undefined, 'json'), false);
    for (const value of [false, 0, '0', 'ordinary']) {
        assert.equal(shouldImportMetaValue(value, 'json'), true);
    }
});
