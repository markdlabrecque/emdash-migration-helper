// Canonical JSON columns in NEW allocations; no retrospective legacy-row repair.
import { z } from 'zod';
const json: ReturnType<typeof z.json> = z.json();
export type JsonValue = z.infer<typeof json>;
export function encodeJsonColumn(value: unknown): string | null {
 return value === undefined ? null : JSON.stringify(json.parse(value));
}
export function decodeJsonColumn(value: unknown): JsonValue {
 return json.parse(typeof value === 'string' ? JSON.parse(value) : value);
}
export function shouldImportMetaValue(value: unknown, fieldType: string): boolean {
 if (value === undefined) { return false; }
 if (value === null) { return fieldType === 'json'; }
 if (value === '') { return ['json','string','text','url'].includes(fieldType); }
 return true;
}
