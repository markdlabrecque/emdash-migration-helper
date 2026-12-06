# Gotchas

Lessons from real WordPress → EmDash 1.4.0 migrations, stated generically.

## Image fields must hold native image objects, not bare Media IDs

EmDash's importer and the `nativeGallery` binding write bare Media ID strings (`"01J…"`) into `image` fields and image repeater subfields. Validation accepts them, but the admin editor shows "Image not found" and public pages get an unusable `<img src>`. Run `imageFieldPatch` before creating content (see [api.md](api.md#emdash-migration-helperimage-values)), then check with `listImageRefs` that every reference is `empty` or `object`. Content already stored with bare IDs needs a deliberate, validated update per record. Back up first and confirm that only image fields change.

## Empty-slug generated slug collisions

The importer uses `item.slug || slugify(item.title || 'post-<id>')`. WordPress drafts and some private items have an empty `post_name`. Several of them with the same title, or with no title, generate the **same** slug. Depending on `skipExisting`, the later ones fail with `SLUG_CONFLICT` (slugs are unique per collection and locale) or, with `skipExisting: true`, are silently **skipped** as if already imported. Before importing, list source items with an empty slug and give them unique slugs on the source copy, or handle them deliberately. Check `result.skipped`, not just `result.errors`.

## Repeater JSON: `false` vs `0`

In unpatched EmDash 1.4.0 (and in this helper's earlier "storage predecessor" profile), the JSON codec covered only `json` fields. Inside `repeater` fields, ACF's `false` (an empty image slot, an unchecked toggle) was stored as `0`. The current profile stores `false` as `false`. Content imported with the old profile keeps its `0`. Applying the patch does not rewrite data, and `0` cannot automatically be assumed to mean `false`. If affected content exists, compare it with the source and repair only reviewed fields. Verifiers must compare exact types.

## Private → draft

EmDash's plugin importer maps WordPress `private` (and `pending`, unknown statuses) to **`draft`**. Only `publish` becomes `published`. Private items are therefore not lost, but they don't stay private either. They become unpublished drafts. Review them after import. The development transport fetches only `status=publish` unless `allowDraftContent: true` is set, so private items are not fetched at all by default.

## Redirects when URL paths change

Imported links are made root-relative but keep WordPress's path shape (`/2024/05/slug/`, `/category/news/`). EmDash 1.4.0 does not generate a permalink-to-route redirect map. If the new URL patterns differ, build the mapping from the source permalinks and create redirects through `/_emdash/api/redirects` (`source`, `destination`, `type`: 301 by default). Then test a sample of old URLs.

## Slug-change redirects

Changing a slug through the native update handler (`handleContentUpdate`, used by the admin and API) automatically creates a redirect from the old URL to the new one, unless another row still holds the old slug. This is useful after go-live, but slug clean-ups made during migration then leave redirect rows behind. Fix slugs on the source copy, or before the first import, when possible, and review the redirect list before launch.

## Development transport size and scope caps

- Responses over **8 MiB** fail with `LOCAL_WORDPRESS_RESPONSE_TOO_LARGE`. Large pages of content with big rendered HTML can hit this, so lower `per_page`.
- Content requests must use `per_page` 1–20 and the configured post type, and `status=publish` unless `allowDraftContent` is set.
- EmDash's admin import route requests 50 items per page with drafts included, so it is **refused** by the transport (`LOCAL_WORDPRESS_CONTENT_SCOPE_EXCEEDED`). EmDash's `fetchContent` also requires an explicit `limit` of 1–20 when the transport is active. Use a scripted import that passes `limit`, and set `allowDraftContent` only if you intend to migrate non-published items.
- Media catalogs and `/wp-content/uploads/…` are refused. Media bytes need explicitly listed bounded routes plus `EMDASH_DEV_WORDPRESS_MEDIA_AUTH`.

## Taxonomy assignments can silently vanish

If a taxonomy definition's `collections` allowlist does not include the target collection, the native importer drops those assignments without an error. Always run the taxonomy preflight and read assignments back.

## Author identities

`authorMappings: null` does not disable author handling: EmDash can still create a guest byline from the WordPress login. Use `excludeAuthors: true` if no author identity should transfer. Custom fields can still contain personal data, so review them separately.

## Cached items lose `Date` types

If normalized items are saved as JSON between steps, `date`/`modified` come back as strings. Restore them with `cached-normalized-dates` before importing. Otherwise dates are wrong or the import fails.
