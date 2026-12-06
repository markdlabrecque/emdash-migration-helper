// Unit tier: pure normalization with an injected media-provider double; no database or network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { imageFieldPatch, imageFieldSpec, imageRefShape, listImageRefs } from '../lib/image-values.mjs';
const IMAGE_A = '01AAAAAAAAAAAAAAAAAAAAAAAA';
const IMAGE_B = '01BBBBBBBBBBBBBBBBBBBBBBBB';
const PDF = '01CCCCCCCCCCCCCCCCCCCCCCCC';
const MISSING = '01DDDDDDDDDDDDDDDDDDDDDDDD';
const rows = new Map([
    [IMAGE_A, { id: IMAGE_A, filename: 'a.jpeg', mimeType: 'image/jpeg', width: 4, height: 3, meta: { storageKey: 'a-key.jpeg' } }],
    [IMAGE_B, { id: IMAGE_B, filename: 'b.png', mimeType: 'image/png', width: 2, height: 2, meta: { storageKey: 'b-key.png' } }],
    [PDF, { id: PDF, filename: 'c.pdf', mimeType: 'application/pdf', meta: { storageKey: 'c-key.pdf' } }],
]);
const local = {
    list: async () => ({ items: [] }),
    get: async (id) => rows.get(id) ?? null,
    getEmbed: () => ({ type: 'image', src: '' }),
};
const getProvider = (id) => (id === 'local' ? local : undefined);
const spec = { images: ['featured_image'], repeaters: [{ field: 'gallery', imageKey: 'gallery_image' }] };
await test('bare Media IDs become native local image objects that keep the same ID; empties, siblings and order survive', async () => {
    const data = {
        title: 'Synthetic',
        featured_image: IMAGE_A,
        gallery: [{ gallery_image: IMAGE_A, note: 'x' }, { gallery_image: false }, { gallery_image: IMAGE_B }, {}],
    };
    const original = structuredClone(data);
    const patch = await imageFieldPatch(data, spec, getProvider);
    assert.deepEqual(data, original);
    // Only listed image fields are in the patch; other fields stay with the caller.
    assert.deepEqual(Object.keys(patch).sort(), ['featured_image', 'gallery']);
    const result = { ...data, ...patch };
    assert.equal(result.title, 'Synthetic');
    // The shape the importer used to store, and the verifiers accepted, must now be rejected as unnormalized.
    assert.equal(imageRefShape(original.featured_image), 'bare');
    assert.equal(imageRefShape(result.featured_image), 'object');
    assert.deepEqual(result.featured_image, { provider: 'local', id: IMAGE_A, filename: 'a.jpeg', mimeType: 'image/jpeg', width: 4, height: 3, meta: { storageKey: 'a-key.jpeg' } });
    assert.deepEqual(listImageRefs(result, spec).map(ref => [ref.path, ref.shape, ref.id]), [
        ['featured_image', 'object', IMAGE_A],
        ['gallery[0].gallery_image', 'object', IMAGE_A],
        ['gallery[1].gallery_image', 'empty', undefined],
        ['gallery[2].gallery_image', 'object', IMAGE_B],
    ]);
    assert.ok(Array.isArray(result.gallery));
    assert.deepEqual(result.gallery[0], { gallery_image: result.featured_image, note: 'x' });
    assert.deepEqual(result.gallery[3], {});
    // Idempotent: normalizing a normalized value changes nothing.
    assert.deepEqual({ ...result, ...(await imageFieldPatch(result, spec, getProvider)) }, result);
    // Literal empty gallery and absent fields are left alone.
    assert.deepEqual(await imageFieldPatch({ gallery: false }, spec, getProvider), {});
    // Non-JSON sibling fields (Portable Text with undefined properties) are never parsed or changed.
    const body = [{ _type: 'block', markDefs: undefined }];
    const withBody = await imageFieldPatch({ content: body, featured_image: IMAGE_B }, spec, getProvider);
    assert.deepEqual(Object.keys(withBody), ['featured_image']);
});
await test('the spec covers every image or file field and every image or file repeater subfield of the schema, and nothing else', async () => {
    const fields = [
        { slug: 'title', type: 'string' },
        { slug: 'featured_image', type: 'image' },
        { slug: 'hero_image', type: 'image' },
        { slug: 'brochure', type: 'file' },
        { slug: 'layout', type: 'json' },
        { slug: 'gallery', type: 'repeater', validation: { subFields: [{ slug: 'gallery_image', type: 'image' }, { slug: 'caption', type: 'string' }, { slug: 'thumb', type: 'image' }] } },
        { slug: 'links', type: 'repeater', validation: { subFields: [{ slug: 'url', type: 'url' }] } },
        { slug: 'empty_repeater', type: 'repeater', validation: null },
        { slug: 'attachments', type: 'repeater', validation: { subFields: [{ slug: 'attachment_file', type: 'file' }] } },
    ];
    const derived = imageFieldSpec(fields);
    assert.deepEqual(derived, {
        images: ['featured_image', 'hero_image'],
        files: ['brochure'],
        repeaters: [{ field: 'gallery', imageKey: 'gallery_image', kind: 'image' }, { field: 'gallery', imageKey: 'thumb', kind: 'image' }, { field: 'attachments', imageKey: 'attachment_file', kind: 'file' }],
    });
    // A new top-level image field gets a native object, not a bare ID, and both image subfields of one row are normalized.
    const data = { hero_image: IMAGE_B, gallery: [{ gallery_image: IMAGE_A, caption: 'c', thumb: IMAGE_B }] };
    const result = { ...data, ...(await imageFieldPatch(data, derived, getProvider)) };
    assert.deepEqual(listImageRefs(result, derived).map(ref => [ref.path, ref.shape, ref.id]), [
        ['hero_image', 'object', IMAGE_B],
        ['gallery[0].gallery_image', 'object', IMAGE_A],
        ['gallery[0].thumb', 'object', IMAGE_B],
    ]);
    const nativeA = { provider: 'local', id: IMAGE_A, filename: 'a.jpeg', mimeType: 'image/jpeg', width: 4, height: 3, meta: { storageKey: 'a-key.jpeg' } };
    const nativeB = { provider: 'local', id: IMAGE_B, filename: 'b.png', mimeType: 'image/png', width: 2, height: 2, meta: { storageKey: 'b-key.png' } };
    assert.deepEqual(result.hero_image, nativeB);
    assert.deepEqual(result.gallery, [{ gallery_image: nativeA, caption: 'c', thumb: nativeB }]);
    // A bare ID or unknown shape in a file field is reported, so verifiers fail closed on it.
    assert.deepEqual(listImageRefs({ brochure: IMAGE_A }, derived).map(ref => ref.shape), ['bare']);
    assert.deepEqual(listImageRefs({ brochure: { url: 'x' } }, derived).map(ref => ref.shape), ['other']);
    // File fields and file subfields accept a non-image local Media row and keep its ID.
    const nativePdf = { provider: 'local', id: PDF, filename: 'c.pdf', mimeType: 'application/pdf', meta: { storageKey: 'c-key.pdf' } };
    const files = await imageFieldPatch({ brochure: PDF, attachments: [{ attachment_file: PDF }] }, derived, getProvider);
    assert.deepEqual(files, { brochure: nativePdf, attachments: [{ attachment_file: nativePdf }] });
    // Image fields and image subfields still refuse non-image Media.
    await assert.rejects(imageFieldPatch({ hero_image: PDF }, derived, getProvider), /NATIVE_IMAGE_MEDIA_ROW_UNRESOLVED/);
    await assert.rejects(imageFieldPatch({ gallery: [{ thumb: PDF }] }, derived, getProvider), /NATIVE_IMAGE_MEDIA_ROW_UNRESOLVED/);
    // Unresolved, malformed or unknown-provider file references still fail closed.
    await assert.rejects(imageFieldPatch({ brochure: MISSING }, derived, getProvider), /NATIVE_IMAGE_MEDIA_ROW_UNRESOLVED/);
    await assert.rejects(imageFieldPatch({ attachments: [{ attachment_file: MISSING }] }, derived, getProvider), /NATIVE_IMAGE_MEDIA_ROW_UNRESOLVED/);
    await assert.rejects(imageFieldPatch({ brochure: 'not-a-media-id' }, derived, getProvider), /NATIVE_IMAGE_REF_SHAPE_INVALID/);
    await assert.rejects(imageFieldPatch({ brochure: PDF }, derived, () => undefined), /NATIVE_IMAGE_MEDIA_ROW_UNRESOLVED/);
    assert.throws(() => imageFieldSpec([{ slug: 'Bad-Slug', type: 'image' }]), /NATIVE_IMAGE_SPEC_INVALID/);
});
await test('unresolved, non-image, malformed or unknown-provider references fail closed instead of becoming external URLs', async () => {
    for (const value of [MISSING, PDF, 'not-a-media-id', 42]) {
        await assert.rejects(imageFieldPatch({ featured_image: value }, spec, getProvider), /NATIVE_IMAGE_/);
        await assert.rejects(imageFieldPatch({ gallery: [{ gallery_image: value }] }, spec, getProvider), /NATIVE_IMAGE_/);
    }
    await assert.rejects(imageFieldPatch({ featured_image: IMAGE_A }, spec, () => undefined), /NATIVE_IMAGE_MEDIA_ROW_UNRESOLVED/);
    await assert.rejects(imageFieldPatch({}, { images: ['Bad-Slug'], repeaters: [] }, getProvider), /NATIVE_IMAGE_SPEC_INVALID/);
});
