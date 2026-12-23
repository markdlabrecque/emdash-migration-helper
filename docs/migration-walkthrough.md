# WordPress → EmDash migration walkthrough

This is a generic, end-to-end outline of a migration using EmDash 1.4.0's native WordPress import plus this helper. Names are placeholders: source `https://wordpress.example.com`, local copy `http://wordpress.example.test`, collection `posts`, ACF repeater `gallery` with image subfield `gallery_image`.

The helper does not orchestrate the migration. You write a small migration script (or use the EmDash admin importer) and call the helper modules at the points shown. The CLI steps were run during documentation. The import steps describe the code paths in EmDash 1.4.0 and this helper, and they are covered by synthetic SQLite tests and have been run end to end many times in real WordPress → EmDash migrations (**verified end to end**).

## Ground rules for every write step

- **Back up first.** Copy the destination database (and media storage) before every step that writes. For SQLite, copy the file while the app is stopped, with no `-wal`/`-shm` files present.
- **Small batches.** Import at most **20 records per batch**. The development transport enforces 1–20 per request. Small batches keep failures reviewable.
- **No blind retries.** If a batch fails or verification disagrees, stop, diagnose and restore the backup if needed. Re-running a partially written batch can create duplicates or slug collisions. `skipExisting` only matches by slug.
- **Verify before moving on** (step 7).

## 1. Stand up the source WordPress locally

1. Take a copy of the source site (database export plus `wp-content/uploads`).
2. Run it locally, for example with DDEV:
   ```sh
   ddev config --project-type=wordpress --project-name=wordpress-source
   ddev start
   ddev import-db --file=source.sql.gz
   ddev wp search-replace 'https://wordpress.example.com' 'http://wordpress-source.ddev.site'
   ```
   (Standard DDEV usage; not exercised by this package.)
3. Install and activate the **EmDash Exporter** plugin (1.2.0 or later) and, if needed, **ACF Pro**.
4. Create an **Application Password** for a reader account. Keep the username and password out of any file in the repository. Build the token at runtime with EmDash's `createBasicAuthToken(username, password)`.

A local HTTPS origin can use EmDash's normal native path without the development transport, but EmDash's SSRF guard blocks hosts that resolve to private addresses. Most local copies therefore need step 2.

## 2. Configure the opt-in development transport

The transport is **disabled by default**. It needs two things.

**At apply time**, a reviewed config file kept outside the package:

```json
{
  "origin": "http://wordpress-source.ddev.site",
  "address": "127.0.0.1",
  "postType": "post",
  "mediaRoutes": [],
  "allowDraftContent": false
}
```

- `origin`: the exact origin, with scheme `http:`, no path, no credentials, and a hostname of `localhost` or ending in `.test`, `.invalid`, `.localhost` or `.ddev.site`. It must equal `new URL(origin).origin`, so include a port only if it isn't 80.
- `address`: the pinned IPv4 peer it must connect to (`127.x`, `10.x`, `172.16–31.x` or `192.168.x`). A response from any other peer is rejected.
- `postType`: the one WordPress post type that content requests may fetch. To migrate another post type, apply a different config (SDK reinstall + `apply`).
- `mediaRoutes`: up to 20 exact authenticated byte routes such as `/bounded/v1/media/1`. Media catalogs (`/wp/v2/media`) and `/wp-content/uploads/…` are never admitted. Leave this empty unless you serve media bytes through such a bounded route.
- `allowDraftContent`: optional, default off. With `true`, content requests may also use `status=any` (drafts, private, pending) for the configured post type.
- Unknown keys are rejected. Never put tokens in this file.

```sh
node node_modules/emdash-migration-helper/bin/emdash-migration-helper.mjs \
  apply --project "$PWD" --development-config /absolute/path/development.json
```

**At import runtime**, set both environment variables, with the origin matching the config exactly:

```sh
export NODE_ENV=development
export EMDASH_DEV_WORDPRESS_ORIGIN=http://wordpress-source.ddev.site
# Only if mediaRoutes is non-empty: base64(username:application-password) for those routes
export EMDASH_DEV_WORDPRESS_MEDIA_AUTH=...
```

If either variable is missing or different, the transport stays off and native SSRF rules apply.

Admitted requests: `GET`/`HEAD` to `/emdash/v1/{probe,analyze,taxonomies,content}` (pretty or `?rest_route=` form) and the listed media routes. Content requests must use `post_type=<postType>`, `per_page` 1–20 and `status=publish` (or `any` when opted in). Redirects, peer changes, other routes, request bodies and connection-level headers are refused. Responses are capped at **8 MiB** with a 10 s timeout.

Callers must pass a `limit` between 1 and 20 when fetching content through this transport. The EmDash admin's import route requests 50 items per page with drafts included, so it **cannot** run through this transport. Drive the import from a script instead (see [gotchas.md](gotchas.md#development-transport-size-and-scope-caps)).

## 3. Probe and analyze

Use EmDash's WordPress-plugin source (`wordpressPluginSource.probe` / `analyze`, or the admin's `POST /_emdash/api/import/wordpress-plugin/analyze` with `{ url, token }`, which needs `import:execute` permission). Review:

- `emdash_exporter` and `wordpress_version`.
- `capabilities` (`application_passwords`, `acf`, `yoast`, `rankmath`).
- Post types and counts, taxonomies, ACF field groups and the field types they map to.

Create or confirm destination collections and fields **before** importing. Image fields must be typed `image`, and galleries must be `repeater` fields with an `image` subfield.

## 4. Taxonomy preflight and provisioning

The native importer creates taxonomy definitions and terms **before** content (`buildTaxonomyPlan` / `ensureCustomTaxonomyDefs`). It also silently drops assignments whose taxonomy definition does not allow the target collection.

1. **Read-only definition check, before any taxonomy write.** For every source taxonomy, confirm a destination definition exists and its `collections` allowlist admits the target collection (empty = unrestricted). Missing custom definitions are a schema decision. Make it deliberately; don't let a batch create them implicitly.
2. Provision the reviewed definitions and terms (native `ensureCustomTaxonomyDefs`, the EmDash admin, or the taxonomy API).
3. **Per-batch preflight, immediately before content writes,** with a fresh plan from the same database:

```js
import { assertNativeTaxonomyPlan } from 'emdash-migration-helper/taxonomy-policy';
// loadTaxonomyPlanFromDb is EmDash's own (src/import/wxr-taxonomies.ts)
const plan = await loadTaxonomyPlanFromDb(db);
assertNativeTaxonomyPlan('posts', new Map([['category', ['news']], ['post_tag', ['blue']]]), plan);
```

If it throws (`TAXONOMY_PREFLIGHT_*`), stop. Do not broaden policy or create terms to make it pass without a deliberate decision.

## 5. Media import

Import attachments with EmDash's native media import (`POST /_emdash/api/import/wordpress/media` with `{ attachments }`, or the equivalent native function). It returns:

```js
{ imported: [{ wpId, originalUrl, newUrl, mediaId }], failed: [{ wpId, originalUrl, error }], urlMap }
```

Keep the `imported` array exactly as returned. It is the only valid input for gallery binding. Do not reconstruct it from filenames or source IDs. Resolve every `failed` entry before importing content that references it.

Verify bytes for each imported item (see step 7).

## 6. Content import

Fetch, normalize and import one batch (≤ 20 items) at a time.

1. **Cached items:** if normalized items were cached as JSON between steps, restore their dates first:
   ```js
   import { restoreCachedNormalizedDates, assertNativeNormalizedDates } from 'emdash-migration-helper/cached-normalized-dates';
   const item = { ...cached, ...restoreCachedNormalizedDates(cached) };
   assertNativeNormalizedDates(item);
   ```
2. **Run the taxonomy preflight** (step 4).
3. **Call the native importer** with the helper's opt-ins:
   ```js
   import { importContent } from 'emdash/internal/routes/api/import/wordpress-plugin/execute';
   const config = {
     postTypeMappings: { post: { enabled: true, collection: 'posts' } },
     skipExisting: false,
     excludeAuthors: true,                       // optional: transfer no WP authors/bylines
     nativeGallery: { field: 'gallery', imageKey: 'gallery_image', imported: mediaResult.imported },
   };
   const { result, contentIdMap } = await importContent(items, config, handlers, manifest, plan);
   ```
   - `nativeGallery` maps ACF repeater rows from WordPress attachment IDs to native Media IDs before creation, keeping order and empty slots. The first image becomes `featured_image`.
   - `excludeAuthors: true` drops author mapping and bylines. `authorMappings: null` is **not** an opt-out.
4. **Store native image objects, not bare Media IDs.** Gallery binding and the importer produce bare Media ID strings, which the EmDash editor and public pages cannot render. Before creating content yourself (or when correcting the create body), patch every image field:
   ```js
   import { imageFieldSpec, imageFieldPatch, listImageRefs } from 'emdash-migration-helper/image-values';
   const schema = await new SchemaRegistry(db).getCollectionWithFields('posts');
   const spec = imageFieldSpec(schema.fields);
   const provider = createMediaProvider({ db });            // emdash/internal/media/local-runtime
   const getProvider = id => (id === 'local' ? provider : undefined);
   const data = { ...body.data, ...(await imageFieldPatch(body.data, spec, getProvider)) };
   ```
   The stock `importContent` seam does not call `imageFieldPatch` itself. To store native objects, either create content through your own script calling `handleContentCreate` with patched data, or run a validated update afterwards. Then check that `listImageRefs` reports only `empty` or `object`.
5. Inspect `result.errors` and `result.skipped`. Any error stops the run. Restore and investigate instead of retrying.

Status mapping: WordPress `publish` → `published`; `draft`, `pending`, **`private`** and anything else → `draft`. `future` items are scheduled.

## 7. Verify

For every batch, read each record back **through both the repository and the API** and compare with the source:

```js
const stored = await new ContentRepository(db).findById('posts', id);
const api = await handleContentGet(db, 'posts', id);
```

- Compare fields structurally while keeping exact scalar types (`false` is not `0`, `''` is not `null`).
- Images: `listImageRefs(data, spec)` must report only `empty`/`object`, each pointing at an existing image Media row.
- Taxonomies: read back assignments, term definitions and parents. Term presence alone is not enough.
- Media bytes: check **both** hashes:
  ```js
  import { verifyMediaIntegrity } from 'emdash-migration-helper/media-integrity';
  const r = await verifyMediaIntegrity(bytes, sourceSha256Hex, mediaRow.contentHash);
  // r.canonicalSha256Matches && r.nativeContentHashMatches
  ```
  `sourceSha256Hex` is the plain hex SHA-256 of the original file, computed independently from the source. EmDash's `contentHash` is **SHA-1** with a prefix (`sha1:<hex>`) and is used for deduplication. It is not a substitute for the SHA-256.

## 8. Redirects and links

EmDash 1.4.0 rewrites internal links to root-relative paths but keeps WordPress path shapes (for example `/2024/05/slug/`). If the new site's URL patterns differ, create redirects explicitly via `POST /_emdash/api/redirects` with `{ "source": "/2024/05/old-slug/", "destination": "/posts/old-slug", "type": 301 }`. Changing a slug later through the native update handler creates its own slug-change redirect (see [gotchas.md](gotchas.md#slug-change-redirects)).
