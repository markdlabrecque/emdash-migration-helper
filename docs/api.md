# API reference

Every export in `package.json` `exports`, plus the CLI. Errors are thrown as `Error` with an uppercase, value-free code as the message (zod schema failures throw `ZodError`). Examples marked **(verified)** were run against the installed package on 2026-12-06.

## CLI: `emdash-migration-helper`

```
emdash-migration-helper check --project <dir> [--development-config <file.json>]
emdash-migration-helper apply --project <dir> [--development-config <file.json>]
```

- `--project` (required): the EmDash project root, containing a real `node_modules/emdash` 1.4.0 directory.
- `--development-config`: enables the local-development transport profile (see [migration-walkthrough.md](migration-walkthrough.md#2-configure-the-opt-in-development-transport)). It must be supplied identically to every later `check`/`apply`.
- stdout: `{"version":"1.4.0","state":"supported-pristine"|"supported-storage-predecessor"|"applied","developmentConfigured":bool,"writes":n}`.
- stderr: one error code, exit code 1. See [install.md](install.md#errors-all-write-nothing).

The CLI reads and writes only SDK files under `node_modules/emdash`. It makes no network, database or source-site access.

### Individual patch controllers

For maintenance only. Prefer the CLI. Each one accepts `--sdk-dir /absolute/project/node_modules/emdash`, and the reversible ones accept `--revert`. Apply in this order, and revert in reverse (author → gallery → empty-values):

1. `scripts/apply-native-import-seam-patch.mjs`
2. `scripts/apply-empty-values-patch.mjs`
3. `scripts/apply-gallery-binding-patch.mjs`
4. `scripts/apply-author-exclusion-patch.mjs`
5. `scripts/apply-local-wordpress-patch.mjs --development-config <file>` (optional)

Their `*-v1` output/marker tokens are historical byte-compatibility tokens baked into the pinned SDK bytes, not configuration or project identifiers.

### What the patches change in EmDash 1.4.0

| Patch | Effect |
|---|---|
| native-import-seam | Redacts titles/objects from import diagnostics; exposes the native WordPress normalizer, term-plan and taxonomy verification functions (`dist/native-*.mjs`) |
| empty-values | The repository JSON codec covers `json` **and** `repeater` fields, so `false`/`0`/`''`/`null` round-trip exactly; empty text/URL meta values are imported |
| gallery-binding | Adds the `nativeGallery` option to `importContent` |
| author-exclusion | Adds the `excludeAuthors` option to `importContent` |
| local-wordpress (optional) | Adds the development transport to EmDash's SSRF layer and caps content page size |

---

## `emdash-migration-helper/cached-normalized-dates`

```ts
restoreCachedNormalizedDates(input: { date?: unknown; modified?: unknown }): { date?: Date; modified?: Date }
assertNativeNormalizedDates(input: { date?: unknown; modified?: unknown }): void
```

Restores `date`/`modified` after a JSON round-trip. A string is accepted only if `new Date(s).toISOString() === s`. Absent values stay absent, and the input is not mutated.

```js
const cached = { title: 'x', date: '2024-05-01T12:00:00.000Z' };
const item = { ...cached, ...restoreCachedNormalizedDates(cached) };
assertNativeNormalizedDates(item);            // item.date instanceof Date
restoreCachedNormalizedDates({ date: '2024-05-01 12:00' });
// throws CACHED_NORMALIZED_DATE_NOT_EXACT_SERIALIZATION
```
**(verified)**

## `emdash-migration-helper/taxonomy-policy`

```ts
assertNativeTaxonomyPlan(collection: string,
  memberships: ReadonlyMap<string, ReadonlyArray<string>>,   // taxonomy name -> term slugs
  plan: { collectionsByTaxonomy: ReadonlyMap<string, ReadonlySet<string>>;
          termIdByNameAndSlug: ReadonlyMap<string, ReadonlyMap<string, string>> }): void
assertTaxonomyPolicy(collection: string,
  expected: ReadonlyArray<{ name: string; slug: string }>,
  definitions: ReadonlyArray<{ name: string; collections: ReadonlyArray<string> }>,
  terms: ReadonlyArray<{ name: string; slug: string; id: string }>): void
```

A read-only preflight. It throws when any expected assignment would be silently filtered or omitted by the native importer: a missing or duplicate definition, a collection not on a non-empty allowlist, or a missing or ambiguous term. `assertNativeTaxonomyPlan` maps `post_tag` → `tag`. `assertTaxonomyPolicy` expects native names already.

```js
assertTaxonomyPolicy('posts', [{ name: 'category', slug: 'news' }],
  [{ name: 'category', collections: ['posts'] }], [{ name: 'category', slug: 'news', id: 't1' }]);   // ok
assertTaxonomyPolicy('pages', /* same */ …);   // throws TAXONOMY_PREFLIGHT_COLLECTION_DENIED
assertNativeTaxonomyPlan('posts', new Map([['post_tag', ['blue']]]), {
  collectionsByTaxonomy: new Map([['tag', new Set()]]),          // empty = unrestricted
  termIdByNameAndSlug: new Map([['tag', new Map([['blue', 't2']])]]),
});                                                              // ok
```
**(verified)**

## `emdash-migration-helper/empty-values`

```ts
encodeJsonColumn(value: unknown): string | null     // undefined -> null (absence), else canonical JSON
decodeJsonColumn(value: unknown): JsonValue
shouldImportMetaValue(value: unknown, fieldType: string): boolean
```

The same codec the empty-values patch installs into EmDash. Useful in verifiers.

```js
encodeJsonColumn(false)   // 'false'      encodeJsonColumn(0) // '0'     encodeJsonColumn(undefined) // null
decodeJsonColumn('false') // false
shouldImportMetaValue('', 'text')   // true   ('' admitted for json/string/text/url)
shouldImportMetaValue('', 'number') // false  (never coerced into 0)
shouldImportMetaValue(null, 'json') // true
```
**(verified)**

## `emdash-migration-helper/gallery-bindings`

```ts
interface NativeGalleryOptions { field: string; imageKey: string; imported: ReadonlyArray<{ wpId: number; mediaId: string }> }
galleryMediaIds(options): string[]
bindNativeGallery(value: unknown, options, nativeImageIds: ReadonlySet<string>): {
  value: unknown; featured: string | undefined;
  slots: Array<{ index: number; empty: boolean; sourceId?: number; nativeId?: string }> }
```

This is what `importContent`'s `nativeGallery` option calls. It maps each row's `imageKey` from a WordPress attachment ID to the native Media ID, keeping order, sibling keys, duplicates and empty slots (`false`, `''`, `0`, `'0'`, `null`, missing). `nativeImageIds` must be the IDs of actual `image/*` Media rows.

```js
const opts = { field: 'gallery', imageKey: 'gallery_image',
  imported: [{ wpId: 11, mediaId: A }, { wpId: 12, mediaId: B }] };
bindNativeGallery([{ gallery_image: 11, caption: 'a' }, { gallery_image: false }, { gallery_image: 12 }], opts, new Set([A, B]));
// value: [{gallery_image:A,caption:'a'},{gallery_image:false},{gallery_image:B}], featured: A
bindNativeGallery([{ gallery_image: 99 }], opts, new Set([A, B]));  // throws NATIVE_GALLERY_ATTACHMENT_UNRESOLVED
```
**(verified)** Other codes: `NATIVE_GALLERY_OPTIONS_INVALID`, `NATIVE_GALLERY_IMPORT_RESULT_INVALID`, `NATIVE_GALLERY_CONFLICTING_IMPORT_RESULTS`, `NATIVE_GALLERY_MEDIA_ROW_MISSING`. Inside `importContent`: `NATIVE_GALLERY_SCHEMA_NOT_TYPED`, `NATIVE_GALLERY_FEATURED_SCHEMA_INVALID`.

`importContent` config example:

```js
{ postTypeMappings: { post: { enabled: true, collection: 'posts' } },
  nativeGallery: { field: 'gallery', imageKey: 'gallery_image', imported: mediaResult.imported },
  excludeAuthors: true }
```

## `emdash-migration-helper/image-values`

```ts
imageFieldSpec(fields: ReadonlyArray<SchemaField>): { images: string[]; files?: string[];
  repeaters: Array<{ field: string; imageKey: string; kind?: 'image' | 'file' }> }
imageFieldPatch(input: unknown, spec, getProvider: (id: string) => MediaProvider | undefined): Promise<ContentData>
listImageRefs(input: unknown, spec): Array<{ path: string; shape: 'empty'|'bare'|'object'|'other'; id?: string }>
imageRefShape(value): 'empty'|'bare'|'object'|'other'
imageRefId(value): string | undefined
```

Converts bare Media IDs in every image/file field and repeater subfield into EmDash's stored media object (`{ provider: 'local', id, filename, mimeType, meta: { storageKey }, … }`) through native `normalizeMediaValue`. It never creates Media. Unresolved IDs, non-image Media in image fields, malformed values and unknown providers throw (for example `NATIVE_IMAGE_MEDIA_ROW_UNRESOLVED`).

```js
import { SchemaRegistry } from 'emdash';
import { createMediaProvider } from 'emdash/internal/media/local-runtime';
const spec = imageFieldSpec((await new SchemaRegistry(db).getCollectionWithFields('posts')).fields);
const provider = createMediaProvider({ db });
const data = { ...bare, ...(await imageFieldPatch(bare, spec, id => (id === 'local' ? provider : undefined))) };
listImageRefs(data, spec).every(r => r.shape === 'empty' || r.shape === 'object');  // must be true
```
This import needs EmDash's full runtime dependency tree. It is covered by `test-built/image-values*.test.mjs`. A smoke import in a stripped scratch project failed only because EmDash's own dependencies (`blurhash`) were absent.

## `emdash-migration-helper/media-integrity`

```ts
verifyMediaIntegrity(bytes: ArrayBuffer, canonicalSha256: string, storedNativeHash: string | null | undefined):
  Promise<{ canonicalSha256Matches: boolean; nativeContentHashMatches: boolean }>
```

`canonicalSha256` is the lowercase hex SHA-256 of the original source bytes. `storedNativeHash` is the Media row's `contentHash`, EmDash's `sha1:<hex>`. Require both to be `true`.

```js
const r = await verifyMediaIntegrity(bytes.buffer, sourceSha256, media.contentHash);
```
Imports `emdash` at runtime (`computeContentHash`). Covered by `test-built/media-integrity.test.mjs`.

## `emdash-migration-helper/development-transport`

```ts
validateDevelopmentConfiguration(input: unknown): DevelopmentConfiguration
createDevelopmentTransport(input: unknown): DevelopmentTransport
```

Validates and builds the transport that the CLI compiles into the SDK. Call `validateDevelopmentConfiguration` to lint a config before `apply`.

```js
validateDevelopmentConfiguration({ origin: 'http://wordpress.example.test', address: '127.0.0.1', postType: 'post', mediaRoutes: [] }); // ok
// also ok: http://localhost:8080, http://site.ddev.site
// https://… or http://….com -> LOCAL_WORDPRESS_EXPLICIT_DEVELOPMENT_CONFIG_REQUIRED; unknown key -> ZodError
const t = createDevelopmentTransport(cfg);
t.MAX_RESPONSE_BYTES;                                    // 8388608
t.selectedDevelopmentSource(cfg.origin + '/wp-json/emdash/v1/probe', {});   // undefined (disabled)
t.selectedDevelopmentSource(cfg.origin + '/wp-json/emdash/v1/probe',
  { NODE_ENV: 'development', EMDASH_DEV_WORDPRESS_ORIGIN: cfg.origin });    // URL
```
**(verified)** Runtime codes: `LOCAL_WORDPRESS_POLICY_DISABLED_OR_UNRELATED`, `…_ROUTE_NOT_ADMITTED`, `…_MEDIA_NOT_ADMITTED`, `…_CONTENT_SCOPE_EXCEEDED`, `…_MEDIA_AUTH_REQUIRED`, `…_METHOD_DENIED`, `…_HOST_DENIED`, `…_CONNECTION_HEADER_DENIED`, `…_PEER_MISMATCH`, `…_REDIRECT_DENIED`, `…_RESPONSE_TOO_LARGE`, `…_TIMEOUT`, `…_REQUEST_FAILED`, `…_RESPONSE_FAILED`. Inside EmDash these surface as `SsrfError`.
