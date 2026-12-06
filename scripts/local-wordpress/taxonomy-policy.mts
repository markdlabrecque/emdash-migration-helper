// Explicit read-only preflight. Run before a native content write, never after it.
export function assertNativeTaxonomyPlan(
 collection: string,
 memberships: ReadonlyMap<string, ReadonlyArray<string>>,
 plan: {
  collectionsByTaxonomy: ReadonlyMap<string, ReadonlySet<string>>;
  termIdByNameAndSlug: ReadonlyMap<string, ReadonlyMap<string, string>>;
 },
): void {
 const expected=[...memberships].flatMap(([name,slugs])=>slugs.map(slug=>({name:name==='post_tag'?'tag':name,slug})));
 assertTaxonomyPolicy(collection,expected,
  [...plan.collectionsByTaxonomy].map(([name,collections])=>({name,collections:[...collections]})),
  [...plan.termIdByNameAndSlug].flatMap(([name,bySlug])=>[...bySlug].map(([slug,id])=>({name,slug,id}))),
 );
}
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
export function assertTaxonomyPolicy(
 collection: string,
 expected: ReadonlyArray<ExpectedTaxonomyMembership>,
 definitions: ReadonlyArray<TaxonomyPolicyDefinition>,
 terms: ReadonlyArray<ExistingTaxonomyTerm>,
): void {
 if (!collection) { throw new Error('TAXONOMY_PREFLIGHT_COLLECTION_REQUIRED'); }
 for (const membership of expected) {
  const defs=definitions.filter(def=>def.name===membership.name);
  if(defs.length!==1){throw new Error('TAXONOMY_PREFLIGHT_DEFINITION_AMBIGUOUS_OR_MISSING');}
  const def=defs[0];
  if(!def || def.collections.some(value=>typeof value!=='string'||!value)) {throw new Error('TAXONOMY_PREFLIGHT_POLICY_INVALID');}
  if(def.collections.length && !def.collections.includes(collection)){throw new Error('TAXONOMY_PREFLIGHT_COLLECTION_DENIED');}
  const matches=terms.filter(term=>term.name===membership.name&&term.slug===membership.slug);
  if(matches.length!==1||!matches[0]?.id){throw new Error('TAXONOMY_PREFLIGHT_TERM_AMBIGUOUS_OR_MISSING');}
 }
}
