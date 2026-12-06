import { createHash } from 'node:crypto';
import { computeContentHash } from 'emdash';
// Independent canonical byte identity AND native deduplication identity.
export async function verifyMediaIntegrity(bytes, canonicalSha256, storedNativeHash) {
    return { canonicalSha256Matches: createHash('sha256').update(new Uint8Array(bytes)).digest('hex') === canonicalSha256, nativeContentHashMatches: await computeContentHash(bytes) === storedNativeHash };
}
