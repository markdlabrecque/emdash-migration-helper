// Native stored image values for migrated image references, EmDash 1.4.0.
// The WordPress importer seam binds image fields and image repeater subfields to bare native
// Media IDs. The admin and public renderers expect EmDash's stored image object instead
// ({ provider, id, filename, mimeType, dimensions, meta.storageKey, ... }); a bare ID renders
// as "Image not found" in the editor and as an unusable <img src> on public pages.
// This module resolves each bare ID through native normalizeMediaValue and the supplied
// media provider (the native local provider in practice). It reuses existing Media rows only,
// never creates Media, and fails closed when an ID does not resolve to the same local Media row
// (an image Media row for image fields, any Media row for file fields).
import { z } from 'zod';
import { normalizeMediaValue } from 'emdash/media';
const ULID = /^[0-9A-HJKMNP-TV-Z]{26}$/;
const SLUG = /^[a-z][a-z0-9_]*$/;
const storedImageSchema = z.object({
    provider: z.literal('local'),
    id: z.string().regex(ULID),
    mimeType: z.string(),
    meta: z.object({ storageKey: z.string() }).loose(),
}).loose();
// Content storage is JSON: undefined properties are dropped on write. Produce that stored form.
function storedJson(value) {
    if (value === null || typeof value === 'string' || typeof value === 'boolean') {
        return value;
    }
    if (typeof value === 'number' && Number.isFinite(value)) {
        return value;
    }
    if (Array.isArray(value)) {
        const items = value;
        return items.map(item => (item === undefined ? null : storedJson(item)));
    }
    if (typeof value === 'object') {
        return Object.fromEntries(Object.entries(value).flatMap(([key, item]) => (item === undefined ? [] : [[key, storedJson(item)]])));
    }
    throw new Error('NATIVE_IMAGE_VALUE_NOT_JSON');
}
function isEmpty(value) {
    // Same empty forms as gallery-bindings.mts: ACF stores an empty slot as false, '', 0 or '0'.
    return value === undefined || value === null || value === false || value === '' || value === 0 || value === '0';
}
/** Classify one stored image reference without resolving it. */
export function imageRefShape(value) {
    if (isEmpty(value)) {
        return 'empty';
    }
    if (typeof value === 'string' && ULID.test(value)) {
        return 'bare';
    }
    if (storedImageSchema.safeParse(value).success) {
        return 'object';
    }
    return 'other';
}
/** The native Media ID a stored reference points at, for either shape. */
export function imageRefId(value) {
    if (typeof value === 'string' && ULID.test(value)) {
        return value;
    }
    const parsed = storedImageSchema.safeParse(value);
    return parsed.success ? parsed.data.id : undefined;
}
function isMediaKind(type) {
    return type === 'image' || type === 'file';
}
function topLevel(spec) {
    return [...spec.images.map((field) => [field, 'image']), ...(spec.files ?? []).map((field) => [field, 'file'])];
}
function assertSpec(spec) {
    const slugs = [...topLevel(spec).map(([field]) => field), ...spec.repeaters.flatMap(r => [r.field, r.imageKey])];
    if (slugs.some(slug => !SLUG.test(slug))) {
        throw new Error('NATIVE_IMAGE_SPEC_INVALID');
    }
}
/**
 * The media spec of a collection, derived from its schema: every top-level image field, every
 * top-level file field, and every image or file subfield of every repeater field (one entry per
 * subfield, with its kind). Image entries require image Media; file entries accept any Media.
 */
export function imageFieldSpec(fields) {
    const spec = {
        images: fields.flatMap(field => (field.type === 'image' ? [field.slug] : [])),
        files: fields.flatMap(field => (field.type === 'file' ? [field.slug] : [])),
        repeaters: fields.flatMap(field => (field.type === 'repeater' ? field.validation?.subFields ?? [] : [])
            .flatMap(sub => (isMediaKind(sub.type) ? [{ field: field.slug, imageKey: sub.slug, kind: sub.type }] : []))),
    };
    assertSpec(spec);
    return spec;
}
function acceptsMime(kind, mimeType) {
    return typeof mimeType === 'string' && mimeType.length > 0 && (kind === 'file' || mimeType.startsWith('image/'));
}
async function normalizeRef(value, kind, getProvider) {
    const shape = imageRefShape(value);
    if (shape === 'empty' || shape === 'object') {
        return value;
    }
    if (shape !== 'bare' || typeof value !== 'string') {
        throw new Error('NATIVE_IMAGE_REF_SHAPE_INVALID');
    }
    const normalized = await normalizeMediaValue(value, getProvider);
    // An unresolved ID would otherwise become an "external" URL value; refuse it.
    if (!normalized || normalized.provider !== 'local' || normalized.id !== value || !acceptsMime(kind, normalized.mimeType)) {
        throw new Error('NATIVE_IMAGE_MEDIA_ROW_UNRESOLVED');
    }
    const stored = storedJson(normalized);
    if (imageRefShape(stored) !== 'object') {
        throw new Error('NATIVE_IMAGE_MEDIA_ROW_UNRESOLVED');
    }
    return stored;
}
function rowsOf(value) {
    return Array.isArray(value) ? value : undefined;
}
function recordOf(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? value : undefined;
}
// Read one field in its stored JSON form. Only listed image fields are parsed, so other
// field values (for example Portable Text with undefined properties) are never touched.
function fieldOf(input, field) {
    if (typeof input !== 'object' || input === null || !Object.hasOwn(input, field)) {
        return undefined;
    }
    const entries = Object.entries(input);
    const value = entries.find(([key]) => key === field)?.[1];
    return value === undefined ? undefined : storedJson(value);
}
/**
 * The replacement values for every listed image field and image repeater subfield in `input`,
 * with each bare native Media ID converted to the native stored image value. Merge the patch
 * over the original data. Empty forms, sibling values, row order and already-normalized values
 * are preserved; fields that are absent or not arrays (for example a literal false gallery)
 * are left out of the patch. `input` is not mutated.
 */
export async function imageFieldPatch(input, spec, getProvider) {
    assertSpec(spec);
    const patch = {};
    for (const [field, kind] of topLevel(spec)) {
        const value = fieldOf(input, field);
        if (value !== undefined) {
            patch[field] = await normalizeRef(value, kind, getProvider);
        }
    }
    for (const { field, imageKey, kind = 'image' } of spec.repeaters) {
        const rows = rowsOf(Object.hasOwn(patch, field) ? patch[field] : fieldOf(input, field));
        if (!rows) {
            continue;
        }
        patch[field] = await Promise.all(rows.map(async (row) => {
            const record = recordOf(row);
            const value = record?.[imageKey];
            if (!record || value === undefined) {
                return row;
            }
            return { ...record, [imageKey]: await normalizeRef(value, kind, getProvider) };
        }));
    }
    return patch;
}
/** Every listed reference in `input`, in field then row order, with its shape and Media ID. */
export function listImageRefs(input, spec) {
    assertSpec(spec);
    const refs = [];
    for (const [field] of topLevel(spec)) {
        const value = fieldOf(input, field);
        if (value !== undefined) {
            refs.push({ path: field, shape: imageRefShape(value), id: imageRefId(value) });
        }
    }
    for (const { field, imageKey } of spec.repeaters) {
        (rowsOf(fieldOf(input, field)) ?? []).forEach((row, index) => {
            const value = recordOf(row)?.[imageKey];
            if (value !== undefined) {
                refs.push({ path: `${field}[${index}].${imageKey}`, shape: imageRefShape(value), id: imageRefId(value) });
            }
        });
    }
    return refs;
}
