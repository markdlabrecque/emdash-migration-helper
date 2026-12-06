// One in-memory SQLite importer/repository/API boundary; identities synthetic only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Kysely } from 'kysely';
import { createDialect } from 'emdash/db/sqlite';
import { runMigrations } from 'emdash/db';
import { SchemaRegistry, ContentRepository, handleContentCreate, handleContentGet, handleContentSchedule, generateManifest } from 'emdash';
import { importContent } from 'emdash/internal/routes/api/import/wordpress-plugin/execute';
await test('explicit author exclusion transfers no identity or guest byline; omitted/false options retain native default behavior', async () => {
    const db = new Kysely({ dialect: createDialect({ url: ':memory:' }) });
    try {
        await runMigrations(db);
        await new SchemaRegistry(db).createCollection({ slug: 'author_probe', label: 'Probe', labelSingular: 'Probe', supports: [], routable: false });
        const handlers = { db, handleContentCreate: (collection, body) => handleContentCreate(db, collection, body), handleContentSchedule: (collection, id, at) => handleContentSchedule(db, collection, id, at) };
        const manifest = await generateManifest({}, {}, { db });
        const base = { sourceId: '1', postType: 'probe', title: 'Synthetic', slug: 'excluded', status: 'draft', date: new Date('2026-01-01T00:00:00Z'), content: [], author: 'synthetic_source_login' };
        const before = structuredClone(base);
        const config = { postTypeMappings: { probe: { enabled: true, collection: 'author_probe' } }, skipExisting: false };
        const excluded = await importContent([base], { ...config, excludeAuthors: true, authorMappings: { synthetic_source_login: 'synthetic_account_must_not_transfer' } }, handlers, manifest, undefined);
        assert.equal(excluded.result.errors.length, 0);
        assert.equal(excluded.result.imported, 1);
        const id = excluded.contentIdMap.get(1);
        assert.ok(id);
        const stored = await new ContentRepository(db).findById('author_probe', id);
        const api = await handleContentGet(db, 'author_probe', id);
        assert.ok(stored);
        assert.ok(api.success);
        for (const item of [stored, api.data.item]) {
            assert.equal(item.authorId, null);
            assert.equal(item.primaryBylineId, null);
            assert.equal(JSON.stringify(item).includes('synthetic_source_login'), false);
            assert.equal(JSON.stringify(item).includes('synthetic_account_must_not_transfer'), false);
        }
        assert.equal((await db.selectFrom('_emdash_bylines').select('id').execute()).length, 0);
        assert.equal((await db.selectFrom('_emdash_content_bylines').select('byline_id').execute()).length, 0);
        assert.deepEqual(base, before);
        for (const [sourceId, excludeAuthors] of new Map([[2, undefined], [3, false]])) {
            const login = `synthetic_default_${sourceId}`;
            const activeConfig = { ...config };
            if (excludeAuthors !== undefined) {
                activeConfig.excludeAuthors = excludeAuthors;
            }
            const result = await importContent([{ ...base, sourceId: String(sourceId), slug: `default-${sourceId}`, author: login }], activeConfig, handlers, manifest, undefined);
            assert.equal(result.result.errors.length, 0);
            assert.equal(result.result.imported, 1);
            const nativeId = result.contentIdMap.get(Number(sourceId));
            assert.ok(nativeId);
            const native = await new ContentRepository(db).findById('author_probe', nativeId);
            const response = await handleContentGet(db, 'author_probe', nativeId);
            assert.ok(native);
            assert.ok(response.success);
            assert.ok(native.primaryBylineId);
            assert.equal(response.data.item.primaryBylineId, native.primaryBylineId);
            const byline = await db.selectFrom('_emdash_bylines').select(['display_name', 'user_id', 'is_guest']).where('id', '=', native.primaryBylineId).executeTakeFirstOrThrow();
            assert.equal(byline.display_name, login);
            assert.equal(byline.user_id, null);
            assert.equal(Boolean(byline.is_guest), true);
        }
        assert.equal((await db.selectFrom('_emdash_bylines').select('id').execute()).length, 2);
        assert.equal((await db.selectFrom('_emdash_content_bylines').select('byline_id').execute()).length, 2);
    }
    finally {
        await db.destroy();
    }
});
