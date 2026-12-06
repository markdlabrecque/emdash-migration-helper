export declare function assertNativeTaxonomyPlan(collection: string, memberships: ReadonlyMap<string, ReadonlyArray<string>>, plan: {
    collectionsByTaxonomy: ReadonlyMap<string, ReadonlySet<string>>;
    termIdByNameAndSlug: ReadonlyMap<string, ReadonlyMap<string, string>>;
}): void;
export interface TaxonomyPolicyDefinition {
    name: string;
    collections: ReadonlyArray<string>;
}
export interface ExpectedTaxonomyMembership {
    name: string;
    slug: string;
}
export interface ExistingTaxonomyTerm extends ExpectedTaxonomyMembership {
    id: string;
}
/** Reject every assignment the native importer would silently filter or omit.
 * Names must already use native taxonomy names (e.g. tag, not post_tag).
 * Empty collection allowlists have native unrestricted semantics. No mutation,
 * policy expansion, term creation or network access is performed.
 */
export declare function assertTaxonomyPolicy(collection: string, expected: ReadonlyArray<ExpectedTaxonomyMembership>, definitions: ReadonlyArray<TaxonomyPolicyDefinition>, terms: ReadonlyArray<ExistingTaxonomyTerm>): void;
