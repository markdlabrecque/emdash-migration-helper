// One SQLite boundary, synthetic fixtures only: native importer -> repository/API.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Kysely } from 'kysely';
import { createDialect } from 'emdash/db/sqlite';
import { runMigrations } from 'emdash/db';
import { SchemaRegistry, ContentRepository, MediaRepository, handleContentCreate, handleContentGet, handleContentSchedule, generateManifest } from 'emdash';
import { importContent } from 'emdash/internal/routes/api/import/wordpress-plugin/execute';
import { bindNativeGallery } from '../lib/gallery-bindings.mjs';
await test('native ordered gallery binding preserves empty provenance, shares/duplicates, and rejects unresolved or forged media before content writes', async () => {
    const db = new Kysely({ dialect: createDialect({ url: ':memory:' }) });
    try {
        await runMigrations(db);
        const registry = new SchemaRegistry(db);
        await registry.createCollection({ slug: 'gallery_probe', label: 'Probe', labelSingular: 'Probe', supports: [], routable: false });
        await registry.createField('gallery_probe', { slug: 'gallery', label: 'Gallery', type: 'repeater', validation: { subFields: [{ slug: 'image', label: 'Image', type: 'image' }] } });
        const media = new MediaRepository(db);
        // Real repository-created fixture identities, never WP IDs masquerading as refs.
        const first = await media.create({ filename: 'synthetic-a.jpeg', mimeType: 'image/jpeg', size: 1, storageKey: 'synthetic-a.jpeg' });
        const second = await media.create({ filename: 'synthetic-b.jpeg', mimeType: 'image/jpeg', size: 1, storageKey: 'synthetic-b.jpeg' });
        const options = { field: 'gallery', imageKey: 'image', imported: [{ wpId: 12, mediaId: first.id }, { wpId: 13, mediaId: second.id }, { wpId: 14, mediaId: first.id }, { wpId: 12, mediaId: first.id }] };
        const raw = [{ image: false }, { image: '13', caption: 'synthetic' }, { image: 12 }, { image: 12 }, { image: 14 }, { image: null }, {}, { image: '' }];
        const original = structuredClone(raw);
        const projection = bindNativeGallery(raw, options, new Set([first.id, second.id]));
        assert.deepEqual(raw, original);
        assert.deepEqual(projection.slots.map(slot => slot.empty), [true, false, false, false, false, true, true, true]);
        const expected = [{ image: false }, { image: second.id, caption: 'synthetic' }, { image: first.id }, { image: first.id }, { image: first.id }, { image: null }, {}, { image: '' }];
        const base = { sourceId: '1', postType: 'probe', title: 'Synthetic', slug: 'synthetic', status: 'draft', date: new Date('2026-01-01T00:00:00Z'), content: [], meta: { _acf: { gallery: raw } } };
        const handlers = { db, handleContentCreate: (collection, body) => handleContentCreate(db, collection, body), handleContentSchedule: (collection, id, at) => handleContentSchedule(db, collection, id, at) };
        const manifest = await generateManifest({}, {}, { db });
        const config = { postTypeMappings: { probe: { enabled: true, collection: 'gallery_probe' } }, skipExisting: false, nativeGallery: options };
        const imported = await importContent([base], config, handlers, manifest, undefined);
        assert.equal(imported.result.errors.length, 0);
        assert.equal(imported.result.imported, 1);
        const id = imported.contentIdMap.get(1);
        assert.ok(id);
        const stored = await new ContentRepository(db).findById('gallery_probe', id);
        const api = await handleContentGet(db, 'gallery_probe', id);
        assert.ok(stored);
        assert.ok(api.success);
        for (const data of [stored.data, api.data.item.data]) {
            assert.deepEqual(data.gallery, expected);
            assert.equal(data.featured_image, second.id);
        }
        assert.deepEqual(raw, original);
        for (const value of [undefined, false, null, '', 0, '0', []]) {
            const projected = bindNativeGallery(value, options, new Set([first.id, second.id]));
            assert.deepEqual(projected.value, value);
            assert.equal(projected.featured, undefined);
        }
        const badItems = [
            { ...base, sourceId: '2', slug: 'unresolved', meta: { _acf: { gallery: [{ image: 99 }] } } },
            { ...base, sourceId: '3', slug: 'malformed', meta: { _acf: { gallery: [{ image: '12garbage' }] } } },
        ];
        for (const item of badItems) {
            const failed = await importContent([item], config, handlers, manifest, undefined);
            assert.equal(failed.result.imported, 0);
            assert.equal(failed.result.errors.length, 1);
        }
        const conflict = { ...options, imported: [{ wpId: 12, mediaId: first.id }, { wpId: 12, mediaId: second.id }] };
        assert.throws(() => bindNativeGallery(raw, conflict, new Set([first.id, second.id])), /CONFLICTING_IMPORT_RESULTS/);
        const forged = { ...options, imported: [{ wpId: 12, mediaId: '01AAAAAAAAAAAAAAAAAAAAAAAA' }] };
        const failed = await importContent([{ ...base, sourceId: '4', slug: 'missing-row' }], { ...config, nativeGallery: forged }, handlers, manifest, undefined);
        assert.equal(failed.result.imported, 0);
        assert.equal(failed.result.errors.length, 1);
        assert.throws(() => bindNativeGallery([{ image: 12 }], { ...options, imported: [{ wpId: 12, mediaId: '12' }] }, new Set(['12'])), /IMPORT_RESULT_INVALID/);
        const shared = await importContent([{ ...base, sourceId: '5', slug: 'shared-media' }], config, handlers, manifest, undefined);
        assert.equal(shared.result.imported, 1);
        assert.equal(await new ContentRepository(db).count('gallery_probe'), 2);
        assert.equal(await media.count(), 2);
    }
    finally {
        await db.destroy();
    }
});
