// Native normalized dates are Date objects; JSON receipts retain only canonical
// Date serialization. Restore that representation exactly, before ANY writes.
import { isDate } from 'node:util/types';
export interface CachedNormalizedDates { date?: unknown; modified?: unknown; }
export interface NativeNormalizedDates { date?: Date; modified?: Date; }
const fields: Array<'date' | 'modified'> = ['date', 'modified'];
function restore(value: unknown): Date | undefined {
 if (value === undefined) { return undefined; }
 if (isDate(value)) {
  const time = Date.prototype.getTime.call(value);
  if (!Number.isFinite(time)) { throw new Error('CACHED_NORMALIZED_DATE_INVALID'); }
  return new Date(time);
 }
 if (typeof value !== 'string') { throw new Error('CACHED_NORMALIZED_DATE_INVALID'); }
 const date = new Date(value);
 if (!Number.isFinite(date.getTime()) || date.toISOString() !== value) {
  throw new Error('CACHED_NORMALIZED_DATE_NOT_EXACT_SERIALIZATION');
 }
 return date;
}
export function restoreCachedNormalizedDates(input: CachedNormalizedDates): NativeNormalizedDates {
 if (!input || typeof input !== 'object' || Array.isArray(input)) { throw new Error('CACHED_NORMALIZED_DATE_INPUT_INVALID'); }
 const result: NativeNormalizedDates = {};
 for (const field of fields) {
  if (Object.hasOwn(input, field)) { result[field] = restore(input[field]); }
 }
 assertNativeNormalizedDates(result);
 return result;
}
export function assertNativeNormalizedDates(input: CachedNormalizedDates): void {
 if (!input || typeof input !== 'object' || Array.isArray(input)) { throw new Error('NATIVE_NORMALIZED_DATE_INPUT_INVALID'); }
 for (const field of fields) {
  const value = input[field];
  if (value !== undefined && (!isDate(value) || !Number.isFinite(Date.prototype.getTime.call(value)))) {
   throw new Error('NATIVE_NORMALIZED_DATE_REQUIRES_VALID_DATE_OBJECT');
  }
 }
}
