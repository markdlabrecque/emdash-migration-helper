import type { z } from 'zod';
declare const json: ReturnType<typeof z.json>;
export type JsonValue = z.infer<typeof json>;
export declare function encodeJsonColumn(value: unknown): string | null;
export declare function decodeJsonColumn(value: unknown): JsonValue;
export declare function shouldImportMetaValue(value: unknown, fieldType: string): boolean;
export {};
