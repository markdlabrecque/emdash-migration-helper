import test from 'node:test';
import assert from 'node:assert/strict';
import { restoreCachedNormalizedDates, assertNativeNormalizedDates } from '../lib/cached-normalized-dates.mjs';
await test('cached native Date regression restores exact instants and native getTime before any write', () => {
    const original = { date: new Date('2020-02-29T03:04:05.123Z'), modified: new Date('2021-06-30T00:00:00.000Z') };
    const receipt = JSON.stringify(original);
    const cached = JSON.parse(receipt);
    assert.throws(() => assertNativeNormalizedDates(cached), /REQUIRES_VALID_DATE_OBJECT/);
    const restored = restoreCachedNormalizedDates(cached);
    assertNativeNormalizedDates(restored);
    assert.equal(restored.date?.getTime(), original.date.getTime());
    assert.equal(restored.modified?.getTime(), original.modified.getTime());
    const roundTrip = JSON.stringify(restored);
    assert.deepEqual(JSON.parse(roundTrip), cached);
});
await test('absent and explicit undefined timestamps are not invented or conflated with null', () => {
    assert.deepEqual(restoreCachedNormalizedDates({}), {});
    const restored = restoreCachedNormalizedDates({ date: undefined });
    assert.deepEqual(restored, { date: undefined });
    assert.equal(Object.hasOwn(restored, 'modified'), false);
    assertNativeNormalizedDates({});
    assert.throws(() => restoreCachedNormalizedDates({ date: null }), /DATE_INVALID/);
});
await test('ambiguous timezone, missing milliseconds, coercible primitives and rolled dates fail closed', () => {
    for (const date of [null, false, 0, [], {}, '', ' 2020-02-29T03:04:05.123Z', '2020-02-29', '2020-02-29T03:04:05.123', '2020-02-29T03:04:05Z', '2020-02-29T03:04:05.123+00:00', '2020-02-30T03:04:05.123Z', 'invalid', new Date(Number.NaN)]) {
        assert.throws(() => restoreCachedNormalizedDates({ date }), /CACHED_NORMALIZED_DATE_/);
        assert.throws(() => assertNativeNormalizedDates({ modified: date }), /REQUIRES_VALID_DATE_OBJECT/);
    }
});
await test('restoration clones valid native Dates without changing source values or frozen cached input', () => {
    const date = new Date('2020-01-01T00:00:00.000Z');
    const native = Object.freeze({ date });
    const restored = restoreCachedNormalizedDates(native);
    assert.notEqual(restored.date, date);
    assert.equal(restored.date?.getTime(), date.getTime());
    const cached = Object.freeze({ date: date.toJSON() });
    const before = structuredClone(cached);
    restoreCachedNormalizedDates(cached);
    assert.deepEqual(cached, before);
});
await test('modified timestamp independently rejects invalid caches and canonical extended-year Date JSON round-trips', () => {
    assert.throws(() => restoreCachedNormalizedDates({ date: '2020-01-01T00:00:00.000Z', modified: 'not-a-date' }), /NOT_EXACT_SERIALIZATION/);
    const input = { date: '+010000-01-01T00:00:00.000Z' };
    const roundTrip = JSON.stringify(restoreCachedNormalizedDates(input));
    assert.deepEqual(JSON.parse(roundTrip), input);
});
