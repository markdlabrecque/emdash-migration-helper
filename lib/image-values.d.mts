import type { MediaProvider } from 'emdash/media';
export type GetMediaProvider = (id: string) => MediaProvider | undefined;
export type MediaKind = 'image' | 'file';
export interface ImageFieldSpec {
    images: ReadonlyArray<string>;
    files?: ReadonlyArray<string>;
    repeaters: ReadonlyArray<{
        field: string;
        imageKey: string;
        kind?: MediaKind;
    }>;
}
/** One collection field as returned by the native SchemaRegistry (getCollectionWithFields). */
export interface SchemaField {
    readonly slug: string;
    readonly type: string;
    readonly validation?: {
        readonly subFields?: ReadonlyArray<{
            readonly slug: string;
            readonly type: string;
        }> | undefined;
    } | null | undefined;
}
export type ImageRefShape = 'empty' | 'bare' | 'object' | 'other';
export interface ImageRef {
    path: string;
    shape: ImageRefShape;
    id: string | undefined;
}
export type JsonValue = string | number | boolean | null | Array<JsonValue> | {
    [key: string]: JsonValue;
};
export type ContentData = {
    [key: string]: JsonValue;
};
/** Classify one stored image reference without resolving it. */
export declare function imageRefShape(value: JsonValue | undefined): ImageRefShape;
/** The native Media ID a stored reference points at, for either shape. */
export declare function imageRefId(value: JsonValue | undefined): string | undefined;
/**
 * The media spec of a collection, derived from its schema: every top-level image field, every
 * top-level file field, and every image or file subfield of every repeater field (one entry per
 * subfield, with its kind). Image entries require image Media; file entries accept any Media.
 */
export declare function imageFieldSpec(fields: ReadonlyArray<SchemaField>): ImageFieldSpec;
/**
 * The replacement values for every listed image field and image repeater subfield in `input`,
 * with each bare native Media ID converted to the native stored image value. Merge the patch
 * over the original data. Empty forms, sibling values, row order and already-normalized values
 * are preserved; fields that are absent or not arrays (for example a literal false gallery)
 * are left out of the patch. `input` is not mutated.
 */
export declare function imageFieldPatch(input: unknown, spec: ImageFieldSpec, getProvider: GetMediaProvider): Promise<ContentData>;
/** Every listed reference in `input`, in field then row order, with its shape and Media ID. */
export declare function listImageRefs(input: unknown, spec: ImageFieldSpec): Array<ImageRef>;
