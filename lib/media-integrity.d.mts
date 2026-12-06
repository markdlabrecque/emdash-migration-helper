export declare function verifyMediaIntegrity(bytes: ArrayBuffer, canonicalSha256: string, storedNativeHash: string | null | undefined): Promise<{
    canonicalSha256Matches: boolean;
    nativeContentHashMatches: boolean;
}>;
