// Generic opt-in binding for native WordPress ACF image repeaters, EmDash 1.4.0.
// Imported entries must come directly from the native media importer. The caller
// verifies their IDs against actual image rows before any content write.
import { z } from 'zod';
const importedSchema = z.array(z.object({wpId:z.number().int().positive().max(Number.MAX_SAFE_INTEGER),mediaId:z.string().regex(/^[0-9A-HJKMNP-TV-Z]{26}$/)}));
const rowsSchema = z.array(z.record(z.string(),z.json()));
export interface NativeGalleryOptions {
 field: string;
 imageKey: string;
 imported: ReadonlyArray<{ wpId: number; mediaId: string }>;
}
export interface GalleryBinding {
 value: unknown;
 featured: string | undefined;
 slots: Array<{ index: number; empty: boolean; sourceId?: number; nativeId?: string }>;
}
function empty(value: unknown): boolean {
 return value === undefined || value === null || value === false || value === '' || value === 0 || value === '0';
}
export function galleryMediaIds(options: NativeGalleryOptions): Array<string> {
 if (!/^[a-z][a-z0-9_]*$/.test(options.field) || !/^[a-z][a-z0-9_]*$/.test(options.imageKey)) { throw new Error('NATIVE_GALLERY_OPTIONS_INVALID'); }
 const parsed = importedSchema.safeParse(options.imported);
 if (!parsed.success) { throw new Error('NATIVE_GALLERY_IMPORT_RESULT_INVALID'); }
 const seen = new Map<number,string>();
 for (const entry of parsed.data) {
  if (seen.has(entry.wpId) && seen.get(entry.wpId) !== entry.mediaId) { throw new Error('NATIVE_GALLERY_CONFLICTING_IMPORT_RESULTS'); }
  seen.set(entry.wpId,entry.mediaId);
 }
 return [...new Set(seen.values())];
}
export function bindNativeGallery(value: unknown, options: NativeGalleryOptions, nativeImageIds: ReadonlySet<string>): GalleryBinding {
 const ids = galleryMediaIds(options);
 if (ids.some(id => !nativeImageIds.has(id))) { throw new Error('NATIVE_GALLERY_MEDIA_ROW_MISSING'); }
 const mapping = new Map(options.imported.map(entry => [entry.wpId,entry.mediaId]));
 if (empty(value)) { return {value,featured:undefined,slots:[]}; }
 const parsed = rowsSchema.safeParse(value);
 if (!parsed.success) { throw new Error('NATIVE_GALLERY_SOURCE_SHAPE_INVALID'); }
 const slots: GalleryBinding['slots'] = [];
 let featured: string | undefined;
 const bound = parsed.data.map((row,index) => {
  const source = row[options.imageKey];
  if (empty(source)) { slots.push({index,empty:true}); return {...row}; }
  const id = typeof source === 'number' ? source : typeof source === 'string' && /^[1-9][0-9]*$/.test(source) ? Number(source) : Number.NaN;
  if (!Number.isSafeInteger(id) || id <= 0) { throw new Error('NATIVE_GALLERY_SOURCE_ID_INVALID'); }
  const nativeId = mapping.get(id);
  if (!nativeId) { throw new Error('NATIVE_GALLERY_ATTACHMENT_UNRESOLVED'); }
  featured ??= nativeId;
  slots.push({index,empty:false,sourceId:id,nativeId});
  return {...row,[options.imageKey]:nativeId};
 });
 return {value:bound,featured,slots};
}
