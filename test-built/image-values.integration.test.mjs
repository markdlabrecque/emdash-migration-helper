// Integration tier, one SQLite boundary, synthetic fixtures only: native local media provider ->
// imageFieldPatch -> native create -> repository/API read-back. Proves stored image values are
// native image objects bound to the same existing Media rows, never bare Media IDs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Kysely } from 'kysely';
import { createDialect } from 'emdash/db/sqlite';
import { runMigrations } from 'emdash/db';
import { SchemaRegistry, ContentRepository, MediaRepository, handleContentCreate, handleContentGet } from 'emdash';
import { createMediaProvider } from 'emdash/internal/media/local-runtime';
import { imageFieldPatch, imageFieldSpec, listImageRefs } from '../lib/image-values.mjs';
await test('migrated image references are stored as native image objects of the same existing Media, and bare IDs are detectable', async () => {
    const db = new Kysely({ dialect: createDialect({ url: ':memory:' }) });
    try {
        await runMigrations(db);
        const registry = new SchemaRegistry(db);
        await registry.createCollection({ slug: 'image_probe', label: 'Probe', labelSingular: 'Probe', supports: [], routable: false });
        await registry.createField('image_probe', { slug: 'featured_image', label: 'Featured', type: 'image', required: false });
        await registry.createField('image_probe', { slug: 'hero_image', label: 'Hero', type: 'image', required: false });
        await registry.createField('image_probe', { slug: 'gallery', label: 'Gallery', type: 'repeater', validation: { subFields: [{ slug: 'gallery_image', label: 'Image', type: 'image' }] } });
        const media = new MediaRepository(db);
        const first = await media.create({ filename: 'synthetic-a.jpeg', mimeType: 'image/jpeg', size: 1, storageKey: 'synthetic-a.jpeg', width: 4, height: 3 });
        const second = await media.create({ filename: 'synthetic-b.png', mimeType: 'image/png', size: 1, storageKey: 'synthetic-b.png' });
        const mediaBefore = await media.count();
        const schema = await registry.getCollectionWithFields('image_probe');
        assert.ok(schema);
        const spec = imageFieldSpec(schema.fields);
        assert.deepEqual(spec, { images: ['featured_image', 'hero_image'], files: [], repeaters: [{ field: 'gallery', imageKey: 'gallery_image', kind: 'image' }] });
        const provider = createMediaProvider({ db });
        const getProvider = (id) => (id === 'local' ? provider : undefined);
        // The shape the importer seam produces: bare native Media IDs.
        const bare = { featured_image: first.id, hero_image: second.id, gallery: [{ gallery_image: first.id }, { gallery_image: false }, { gallery_image: second.id }] };
        assert.deepEqual(listImageRefs(bare, spec).map(ref => ref.shape), ['bare', 'bare', 'bare', 'empty', 'bare']);
        const data = { ...bare, ...(await imageFieldPatch(bare, spec, getProvider)) };
        const created = await handleContentCreate(db, 'image_probe', { data, slug: 'synthetic', status: 'draft' });
        assert.ok(created.success);
        const id = created.data.item.id;
        const stored = await new ContentRepository(db).findById('image_probe', id);
        const api = await handleContentGet(db, 'image_probe', id);
        assert.ok(stored);
        assert.ok(api.success);
        for (const item of [stored.data, api.data.item.data]) {
            assert.deepEqual(listImageRefs(item, spec).map(ref => [ref.shape, ref.id]), [['object', first.id], ['object', second.id], ['object', first.id], ['empty', undefined], ['object', second.id]]);
            assert.deepEqual(item.hero_image, { provider: 'local', id: second.id, filename: 'synthetic-b.png', mimeType: 'image/png', meta: { storageKey: 'synthetic-b.png', caption: null, blurhash: null, dominantColor: null } });
            // The native local provider's own meta shape; caption stays null (no caption text is introduced).
            assert.deepEqual(item.featured_image, { provider: 'local', id: first.id, filename: 'synthetic-a.jpeg', mimeType: 'image/jpeg', width: 4, height: 3, meta: { storageKey: 'synthetic-a.jpeg', caption: null, blurhash: null, dominantColor: null } });
        }
        assert.equal(await media.count(), mediaBefore);
        // A forged ID with no Media row fails before any write.
        await assert.rejects(imageFieldPatch({ featured_image: '01AAAAAAAAAAAAAAAAAAAAAAAA' }, spec, getProvider), /NATIVE_IMAGE_MEDIA_ROW_UNRESOLVED/);
    }
    finally {
        await db.destroy();
    }
});
