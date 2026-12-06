// One real SQLite boundary: standard importer -> repository -> native API.
// Synthetic values only; no HTTP, source fixtures, offline adapter or target files.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Kysely, sql } from 'kysely';
import { createDialect } from 'emdash/db/sqlite';
import { runMigrations } from 'emdash/db';
import { z } from 'zod';
import { SchemaRegistry, ContentRepository, MediaRepository, handleContentCreate, handleContentUpdate, handleContentGet, handleContentSchedule, generateManifest } from 'emdash';
import { importContent } from 'emdash/internal/routes/api/import/wordpress-plugin/execute';
await test('standard native import round-trips JSON scalars and empty text without altering legitimate zero/nonempty/absent data', async () => {
    const db = new Kysely({ dialect: createDialect({ url: ':memory:' }) });
    try {
        await runMigrations(db);
        const registry = new SchemaRegistry(db);
        await registry.createCollection({ slug: 'empty_probe', label: 'Probe', labelSingular: 'Probe', supports: [], routable: false });
        await registry.createField('empty_probe', { slug: 'title', label: 'Title', type: 'string' });
        const json = { jfalse: false, jtrue: true, jzero: 0, jone: 1, jempty: '', jstringzero: '0', jstringfalse: 'false', jtext: 'ordinary', jnull: null, jarray: [], jobject: { nested: false } };
        for (const slug of [...Object.keys(json), 'jabsent']) {
            await registry.createField('empty_probe', { slug, label: slug, type: 'json' });
        }
        for (const slug of ['empty_social', 'ordinary_text', 'text_zero', 'absent_text']) {
            await registry.createField('empty_probe', { slug, label: slug, type: 'string' });
        }
        await registry.createField('empty_probe', { slug: 'numeric_zero', label: 'Zero', type: 'integer' });
        const acf = { ...json, empty_social: '', ordinary_text: 'synthetic', text_zero: '0', numeric_zero: 0 };
        const item = { sourceId: '1', postType: 'probe', title: 'Synthetic', slug: 'synthetic', status: 'draft', date: new Date('2026-01-01T00:00:00Z'), content: [], meta: { _acf: acf } };
        const handlers = { db, handleContentCreate: (collection, body) => handleContentCreate(db, collection, body), handleContentSchedule: (collection, id, at) => handleContentSchedule(db, collection, id, at) };
        const manifest = await generateManifest({}, {}, { db });
        const result = await importContent([item], { postTypeMappings: { probe: { enabled: true, collection: 'empty_probe' } }, skipExisting: false }, handlers, manifest, undefined);
        assert.equal(result.result.imported, 1);
        const id = result.contentIdMap.get(1);
        assert.ok(id);
        const stored = await new ContentRepository(db).findById('empty_probe', id);
        const response = await handleContentGet(db, 'empty_probe', id);
        assert.ok(stored);
        assert.ok(response.success);
        for (const [field, value] of Object.entries(acf)) {
            assert.deepStrictEqual(stored.data[field], value, field);
            assert.deepStrictEqual(response.data.item.data[field], value, field);
        }
        for (const field of ['jabsent', 'absent_text']) {
            assert.equal(Object.hasOwn(stored.data, field), false);
            assert.equal(Object.hasOwn(response.data.item.data, field), false);
        }
    }
    finally {
        await db.destroy();
    }
});
await test('native validated repeater create/update preserves false versus zero, JSON empties, absence and populated rows with only normal audit deltas', async () => {
    const db = new Kysely({ dialect: createDialect({ url: ':memory:' }) });
    try {
        await runMigrations(db);
        const registry = new SchemaRegistry(db);
        await registry.createCollection({ slug: 'repeater_probe', label: 'Probe', labelSingular: 'Probe', supports: [], routable: true });
        await registry.createField('repeater_probe', { slug: 'title', label: 'Title', type: 'string' });
        const media = await new MediaRepository(db).create({ filename: 'synthetic.jpeg', mimeType: 'image/jpeg', size: 1, storageKey: 'synthetic.jpeg' });
        const populated = [{ image: media.id, caption: 'first' }, { image: media.id, caption: 'second' }];
        const initial = { rfalse: false, rzero: 0, rempty: '', rnull: null, rpopulated: populated };
        for (const slug of [...Object.keys(initial), 'rabsent']) {
            await registry.createField('repeater_probe', { slug, label: slug, type: 'repeater', validation: { subFields: [{ slug: 'image', label: 'Image', type: 'image' }, { slug: 'caption', label: 'Caption', type: 'string' }] } });
        }
        const date = '2026-01-01T00:00:00.000Z';
        const created = await handleContentCreate(db, 'repeater_probe', { slug: 'synthetic', status: 'published', createdAt: date, publishedAt: date, data: { title: 'Synthetic', ...initial } });
        assert.ok(created.success);
        const id = created.data.item.id;
        const rowSchema = z.record(z.string(), z.union([z.string(), z.number(), z.null()]));
        const raw = async () => rowSchema.parse((await sql `select * from ${sql.table('ec_repeater_probe')} where id = ${id}`.execute(db)).rows[0]);
        async function verify(expected, absent) {
            const stored = await new ContentRepository(db).findById('repeater_probe', id);
            const response = await handleContentGet(db, 'repeater_probe', id);
            assert.ok(stored);
            assert.ok(response.success);
            assert.deepEqual(response.data.item, { ...stored, bylines: [], byline: null });
            for (const data of [stored.data, response.data.item.data]) {
                for (const [field, value] of Object.entries(expected)) {
                    assert.deepEqual(data[field], value, field);
                }
                assert.equal(Object.hasOwn(data, 'rabsent'), !absent);
                assert.deepEqual(data.rpopulated, populated);
                assert.equal(data.title, 'Synthetic');
            }
            assert.equal(stored.slug, 'synthetic');
            assert.equal(stored.status, 'published');
            assert.equal(stored.createdAt, date);
            assert.equal(stored.publishedAt, date);
            assert.equal(stored.authorId, null);
            assert.equal(stored.primaryBylineId, null);
            return response.data._rev;
        }
        let rev = await verify(initial, true);
        for (const [data, expected, absent] of [
            [{ rfalse: 0, rzero: false, rempty: null, rnull: '', rabsent: [] }, { rfalse: 0, rzero: false, rempty: null, rnull: '', rabsent: [] }, false],
            [{ rfalse: false, rzero: 0, rempty: '', rnull: null, rabsent: undefined }, initial, true],
        ]) {
            const before = await raw();
            const start = Date.now();
            const updated = await handleContentUpdate(db, 'repeater_probe', id, { _rev: rev, data });
            assert.ok(updated.success);
            const end = Date.now();
            const after = await raw();
            for (const key of Object.keys(before)) {
                if (!Object.hasOwn(data, key) && !['version', 'updated_at'].includes(key)) {
                    assert.deepEqual(after[key], before[key], key);
                }
            }
            assert.ok(typeof before.version === 'number');
            assert.equal(after.version, before.version + 1);
            assert.ok(typeof after.updated_at === 'string');
            assert.ok(Date.parse(after.updated_at) >= start && Date.parse(after.updated_at) <= end);
            rev = await verify(expected, absent);
        }
        assert.equal(await new MediaRepository(db).count(), 1);
        assert.equal(await new ContentRepository(db).count('repeater_probe'), 1);
    }
    finally {
        await db.destroy();
    }
});
