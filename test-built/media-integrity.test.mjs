import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { verifyMediaIntegrity } from '../lib/media-integrity.mjs';
await test('original byte SHA-256 and native prefixed SHA-1 are independently required', async () => {
    const bytes = new TextEncoder().encode('synthetic original').buffer;
    const changed = new TextEncoder().encode('synthetic changed').buffer;
    const canonical = createHash('sha256').update(new Uint8Array(bytes)).digest('hex');
    const native = 'sha1:' + createHash('sha1').update(new Uint8Array(bytes)).digest('hex');
    const changedNative = 'sha1:' + createHash('sha1').update(new Uint8Array(changed)).digest('hex');
    assert.deepEqual(await verifyMediaIntegrity(bytes, canonical, native), { canonicalSha256Matches: true, nativeContentHashMatches: true });
    assert.deepEqual(await verifyMediaIntegrity(bytes, canonical, canonical), { canonicalSha256Matches: true, nativeContentHashMatches: false });
    assert.deepEqual(await verifyMediaIntegrity(changed, canonical, changedNative), { canonicalSha256Matches: false, nativeContentHashMatches: true });
    assert.deepEqual(await verifyMediaIntegrity(changed, canonical, native), { canonicalSha256Matches: false, nativeContentHashMatches: false });
});
